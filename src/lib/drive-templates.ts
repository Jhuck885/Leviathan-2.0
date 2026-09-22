import { createSign } from 'crypto';
import { DRIVE_FOLDERS } from './drive-cabinet';

export const DRIVE_TEMPLATES_FOLDER_ID =
  process.env.LEVIATHAN_DRIVE_TEMPLATES_FOLDER_ID || DRIVE_FOLDERS.templates;

export const DRIVE_TEMPLATES_FOLDER_URL =
  'https://drive.google.com/drive/folders/' + DRIVE_TEMPLATES_FOLDER_ID;

type ServiceAccount = {
  client_email?: string;
  private_key?: string;
};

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

export function driveTemplatesConfigured(): boolean {
  return !!readServiceAccount();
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

export function templateFileName(name: string, documentNumber?: string): string {
  const base = String(name || documentNumber || 'TEMPLATE')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^A-Za-z0-9._\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  return `${base || 'TEMPLATE'}-TEMPLATE-SNAPSHOT.json`;
}

export type DriveTemplateSummary = {
  id: string;
  name: string;
  fileName: string;
  kind: string;
  division: string;
  sourceDocumentNumber: string;
  updatedAt: string;
  createdBy: string | null;
};

type DriveFile = { id: string; name: string; modifiedTime?: string };

async function listTemplateFiles(token: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(
    `'${DRIVE_TEMPLATES_FOLDER_ID}' in parents and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=100&orderBy=modifiedTime desc`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = (await res.json()) as { files?: DriveFile[]; error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Drive list failed');
  }
  return (data.files || []).filter((f) => /TEMPLATE-SNAPSHOT\.json$/i.test(f.name));
}

async function findTemplateFile(token: string, fileName: string): Promise<DriveFile | null> {
  const files = await listTemplateFiles(token);
  return files.find((f) => f.name === fileName) || null;
}

export async function saveTemplateToDrive(payload: {
  fileName: string;
  body: unknown;
}): Promise<{ fileId: string; name: string; folderId: string; folderUrl: string }> {
  const token = await accessToken();
  const name = payload.fileName;
  const json = JSON.stringify(payload.body, null, 2);
  const existing = await findTemplateFile(token, name);
  const meta = {
    name,
    mimeType: 'application/json',
    parents: existing ? undefined : [DRIVE_TEMPLATES_FOLDER_ID],
  };
  const boundary = 'leviathan_template_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${json}\r\n` +
    `--${boundary}--`;
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=multipart`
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
    throw new Error(data.error?.message || 'Drive template upload failed');
  }
  return {
    fileId: data.id,
    name,
    folderId: DRIVE_TEMPLATES_FOLDER_ID,
    folderUrl: DRIVE_TEMPLATES_FOLDER_URL,
  };
}

export async function listTemplatesFromDrive(): Promise<DriveTemplateSummary[]> {
  const token = await accessToken();
  const files = await listTemplateFiles(token);
  return files.map((f) => ({
    id: f.id,
    name: f.name.replace(/-TEMPLATE-SNAPSHOT\.json$/i, '').replace(/_/g, ' '),
    fileName: f.name,
    kind: /WSP/i.test(f.name) ? 'WSP' : 'OMM',
    division: /TRT|WET/i.test(f.name) ? 'TRT' : /CP/i.test(f.name) ? 'CP' : 'PS',
    sourceDocumentNumber: '',
    updatedAt: f.modifiedTime || '',
    createdBy: null,
  }));
}
