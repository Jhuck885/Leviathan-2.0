import { createSign } from 'crypto';
import { DRIVE_DRAFTS_FOLDER_ID, draftFileName } from './drive-cabinet';

type ServiceAccount = {
  client_email?: string;
  private_key?: string;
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

async function findDraftFile(token: string, name: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name='${name.replace(/'/g, "\\'")}' and '${DRIVE_DRAFTS_FOLDER_ID}' in parents and trashed=false`
  );
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id || null;
}

export async function saveDraftToDrive(payload: {
  documentNumber: string;
  body: unknown;
}): Promise<{ fileId: string; name: string; folderId: string }> {
  const token = await accessToken();
  const name = draftFileName(payload.documentNumber);
  const json = JSON.stringify(payload.body, null, 2);
  const existing = await findDraftFile(token, name);
  const meta = {
    name,
    mimeType: 'application/json',
    parents: existing ? undefined : [DRIVE_DRAFTS_FOLDER_ID],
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
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${existing}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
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
  const name = draftFileName(documentNumber);
  const id = await findDraftFile(token, name);
  if (!id) return null;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  if (!data || typeof data !== 'object') return null;
  return data;
}
