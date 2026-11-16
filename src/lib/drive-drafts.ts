import { createSign } from 'crypto';
import { DRIVE_DRAFTS_FOLDER_ID, draftFileName } from './drive-cabinet';
import { keptManualStatus } from '@/lib/om-unnumbered';

type ServiceAccount = {
  client_email?: string;
  private_key?: string;
};

export type DriveDraftSummary = {
  id: string;
  documentNumber: string;
  client: string;
  description: string;
  projectType: string;
  revision: string;
  status: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  sizeBytes?: number;
  /** Label only, for an unnumbered manual. */
  manualStatus?: string;
  /** Owner-set Master picker name (ctx.masterName). */
  masterName?: string;
  /** Working → Master key (ctx.workingOf), for Saved Drafts labels. */
  workingOf?: string;
  /** Redacted Master list/GET (PLAN §2c). */
  role?: 'master' | 'working' | 'document';
  publishedOn?: string;
  name?: string;
  division?: string;
  kind?: string;
};

export function driveDraftsConfigured(): boolean {
  return !!readServiceAccount();
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.LEVIATHAN_DRIVE_SA_JSON || '';
  if (!raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch {
    return null;
  }
}

function docKey(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase();
}

async function accessToken(): Promise<string> {
  const sa = readServiceAccount();
  if (!sa?.client_email || !sa.private_key) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not set');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/drive',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const sig = signer.sign(sa.private_key.replace(/\\n/g, '\n'), 'base64url');
  const jwt = `${header}.${claim}.${sig}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
  });
  const data = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error || 'Drive token failed');
  }
  return data.access_token;
}

type DriveFile = { id: string; name: string; modifiedTime?: string; size?: string };

/** Drive returns at most this many files per page. */
const DRIVE_PAGE_SIZE = 1000;
/** Upper bound on pages read for one listing (a runaway guard, far above the folder's size). */
const DRIVE_MAX_PAGES = 50;
/** How many draft files are read at once when the cabinet is listed. */
const DRIVE_READ_CONCURRENCY = 8;

function isDraftFile(f: DriveFile): boolean {
  return /-DRAFT\.json$/i.test(f.name) && !/TEMPLATE-SNAPSHOT/i.test(f.name);
}

/** A string literal for a Drive query: backslashes and single quotes escaped. */
export function driveQueryString(value: string): string {
  return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

/** Every file in the Drafts folder matching `extra`, newest first, across all result pages. */
async function listFolderFiles(token: string, extra = ''): Promise<DriveFile[]> {
  const q = encodeURIComponent(
    `${driveQueryString(DRIVE_DRAFTS_FOLDER_ID)} in parents and trashed=false${extra ? ` and ${extra}` : ''}`
  );
  const files: DriveFile[] = [];
  let pageToken = '';
  for (let page = 0; page < DRIVE_MAX_PAGES; page++) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,modifiedTime,size)` +
        `&pageSize=${DRIVE_PAGE_SIZE}&orderBy=modifiedTime desc` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''),
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const data = (await res.json()) as {
      files?: DriveFile[];
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data.error?.message || 'Drive list failed');
    }
    files.push(...(data.files || []));
    if (!data.nextPageToken) return files;
    pageToken = data.nextPageToken;
  }
  throw new Error('Drive list failed: too many pages');
}

async function listDraftFiles(token: string): Promise<DriveFile[]> {
  return (await listFolderFiles(token)).filter(isDraftFile);
}

/** Runs `fn` over `items` with at most `limit` running at once; results keep the input order. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function newestFile(files: DriveFile[]): DriveFile | null {
  if (!files.length) return null;
  return files.slice().sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')))[0];
}

async function findDraftFile(token: string, documentNumber: string): Promise<DriveFile | null> {
  const name = draftFileName(documentNumber);
  // The exact file name first, by query: no full listing for the usual case.
  const exactName = (await listFolderFiles(token, `name = ${driveQueryString(name)}`)).filter(
    (f) => f.name === name && isDraftFile(f)
  );
  if (exactName.length) return newestFile(exactName);
  const files = await listDraftFiles(token);
  const key = docKey(documentNumber);
  if (!key) return null;
  const exactKey = files.filter((f) => docKey(f.name.replace(/-DRAFT\.json$/i, '')) === key);
  return newestFile(exactKey);
}

async function readFileJson(token: string, id: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  if (!data || typeof data !== 'object') return null;
  return data;
}

export async function saveDraftToDrive(payload: {
  documentNumber: string;
  body: unknown;
  
  existingId?: string | null;
}): Promise<{ fileId: string; name: string; folderId: string }> {
  const token = await accessToken();
  const name = draftFileName(payload.documentNumber);
  const json = JSON.stringify(payload.body, null, 2);
  let existingId = payload.existingId;
  if (existingId === undefined) {
    const found = await findDraftFile(token, payload.documentNumber);
    existingId = found?.id || null;
  }
  const meta = {
    name,
    mimeType: 'application/json',
    parents: existingId ? undefined : [DRIVE_DRAFTS_FOLDER_ID],
  };
  const boundary = 'leviathan_draft_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${json}\r\n` +
    `--${boundary}--`;
  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const data = (await res.json()) as { id?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Drive upload failed');
  }
  return { fileId: data.id, name, folderId: DRIVE_DRAFTS_FOLDER_ID };
}

export async function loadDraftFromDrive(
  documentNumber: string
): Promise<Record<string, unknown> | null> {
  if (!driveDraftsConfigured()) return null;
  const token = await accessToken();
  const file = await findDraftFile(token, documentNumber);
  if (!file) return null;
  return readFileJson(token, file.id);
}

export async function listDraftsFromDrive(): Promise<DriveDraftSummary[]> {
  const token = await accessToken();
  const files = await listDraftFiles(token);
  const raws = await mapLimited(files, DRIVE_READ_CONCURRENCY, (f) => readFileJson(token, f.id));
  const out: DriveDraftSummary[] = [];
  for (const [i, f] of files.entries()) {
    const raw = raws[i];
    const ctx =
      raw && typeof raw.ctx === 'object' && raw.ctx
        ? (raw.ctx as Record<string, unknown>)
        : {};
    const documentNumber = String(
      raw?.documentNumber ||
        ctx.documentNumber ||
        raw?.sourceDocumentNumber ||
        f.name.replace(/-DRAFT\.json$/i, '')
    );
    out.push({
      id: f.id,
      documentNumber,
      client: String(ctx.client || raw?.client || ''),
      description: String(ctx.description || raw?.description || ''),
      projectType: String(ctx.projectType || ''),
      revision: String(ctx.revision || ''),
      ...(keptManualStatus(ctx, documentNumber) ? { manualStatus: keptManualStatus(ctx, documentNumber) } : {}),
      ...(typeof ctx.masterName === 'string' && ctx.masterName.trim()
        ? { masterName: String(ctx.masterName).trim() }
        : {}),
      ...(typeof ctx.workingOf === 'string' && ctx.workingOf.trim()
        ? { workingOf: String(ctx.workingOf).trim() }
        : {}),
      status: String(raw?.status || 'draft'),
      updatedAt: String(raw?.savedAt || raw?.updatedAt || f.modifiedTime || ''),
      createdBy: raw?.savedBy ? String(raw.savedBy) : null,
      updatedBy: raw?.savedBy ? String(raw.savedBy) : null,
      sizeBytes: f.size ? parseInt(f.size, 10) : undefined,
    });
  }
  return out;
}

/** Id of the Drive draft file that matches this number (same lookup as save/load/delete). Throws if Drive can't be read. */
export async function findDraftFileId(documentNumber: string): Promise<string | null> {
  const token = await accessToken();
  const file = await findDraftFile(token, documentNumber);
  return file?.id || null;
}

export async function deleteDraftFromDrive(
  documentNumber: string,
  opts: { keepFileId?: string } = {}
): Promise<boolean> {
  const token = await accessToken();
  const file = await findDraftFile(token, documentNumber);
  if (!file) return false;
  if (opts.keepFileId && file.id === opts.keepFileId) return false;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) {
    const data = (await res.json()) as { error?: { message?: string } };
    throw new Error(data.error?.message || 'Drive delete failed');
  }
  return true;
}

export async function renameDraftOnDrive(opts: {
  from: string;
  to: string;
  ctxPatch?: Record<string, unknown>;
  savedBy?: string;
}): Promise<{ fileId: string; name: string; folderId: string }> {
  const token = await accessToken();
  const existing = await findDraftFile(token, opts.from);
  if (!existing) {
    throw new Error(`No Drive draft found for ${opts.from}. Save Draft once, then rename.`);
  }
  const raw = (await readFileJson(token, existing.id)) || {};
  const prevCtx =
    raw.ctx && typeof raw.ctx === 'object' ? (raw.ctx as Record<string, unknown>) : {};
  const nextCtx: Record<string, unknown> = {
    ...prevCtx,
    ...(opts.ctxPatch || {}),
    documentNumber: opts.to,
    num: opts.to,
  };
  const body = {
    ...raw,
    documentNumber: opts.to,
    ctx: nextCtx,
    savedAt: new Date().toISOString(),
    savedBy: opts.savedBy || raw.savedBy,
    fileName: draftFileName(opts.to),
  };
  const saved = await saveDraftToDrive({
    documentNumber: opts.to,
    body,
    existingId: opts.from === opts.to ? existing.id : null,
  });
  if (opts.from !== opts.to) {
    await fetch(`https://www.googleapis.com/drive/v3/files/${existing.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    });
  }
  return saved;
}
