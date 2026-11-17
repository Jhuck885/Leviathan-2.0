import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftFileName } from '@/lib/drive-cabinet';
import { driveQueryString, findDraftFileId, listDraftsFromDrive, loadDraftFromDrive } from '@/lib/drive-drafts';

type F = { id: string; name: string; modifiedTime: string };

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
const SA = JSON.stringify({
  client_email: 'test@example.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
});

let folder: F[] = [];
let listCalls: URL[] = [];
let reads = 0;
let inFlight = 0;
let maxInFlight = 0;

function fakeDrive(pageSize: number) {
  return vi.fn(async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.host === 'oauth2.googleapis.com') return Response.json({ access_token: 't' });
    if (url.pathname === '/drive/v3/files') {
      listCalls.push(url);
      const q = url.searchParams.get('q') || '';
      const named = /name = '([^']+)'/.exec(q)?.[1];
      const matching = named ? folder.filter((f) => f.name === named) : folder;
      const start = Number(url.searchParams.get('pageToken') || 0);
      const page = matching.slice(start, start + pageSize);
      const next = start + pageSize < matching.length ? String(start + pageSize) : undefined;
      return Response.json({ files: page, ...(next ? { nextPageToken: next } : {}) });
    }
    const m = /^\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname);
    if (m && url.searchParams.get('alt') === 'media') {
      reads++;
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      const f = folder.find((x) => x.id === m[1])!;
      return Response.json({ documentNumber: f.name.replace(/-DRAFT\.json$/, ''), ctx: { client: 'c-' + f.id } });
    }
    return new Response('not found', { status: 404 });
  });
}

const book = (i: number): F => ({
  id: 'f' + i,
  name: draftFileName(`MCI-PS-9999997-P${i}-OMM-REV0`),
  modifiedTime: new Date(Date.UTC(2026, 0, 1) - i * 1000).toISOString(),
});

beforeEach(() => {
  vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', SA);
  folder = Array.from({ length: 25 }, (_, i) => book(i));
  listCalls = [];
  reads = 0;
  inFlight = 0;
  maxInFlight = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Drive cabinet listing', () => {
  it('reads every page, not only the first', async () => {
    vi.stubGlobal('fetch', fakeDrive(10));
    const list = await listDraftsFromDrive();
    expect(list).toHaveLength(25);
    expect(listCalls).toHaveLength(3);
    expect(listCalls[1].searchParams.get('pageToken')).toBe('10');
    expect(listCalls[0].searchParams.get('fields')).toContain('nextPageToken');
  });

  it('reads the files a few at a time and keeps their order', async () => {
    vi.stubGlobal('fetch', fakeDrive(1000));
    const list = await listDraftsFromDrive();
    expect(reads).toBe(25);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(maxInFlight).toBeLessThanOrEqual(8);
    expect(list.map((d) => d.id)).toEqual(folder.map((f) => f.id));
    expect(list[3].client).toBe('c-f3');
  });

  it('finds a book by its exact file name with one query', async () => {
    vi.stubGlobal('fetch', fakeDrive(10));
    expect(await findDraftFileId('MCI-PS-9999997-P22-OMM-REV0')).toBe('f22');
    expect(listCalls).toHaveLength(1);
    expect(listCalls[0].searchParams.get('q')).toContain("name = 'MCI-PS-9999997-P22-OMM-REV0-DRAFT.json'");
  });

  it('a loosely spelled number still finds a file past the first page', async () => {
    vi.stubGlobal('fetch', fakeDrive(10));
    const loaded = await loadDraftFromDrive('mci ps 9999997 p24 omm rev0');
    expect(loaded?.documentNumber).toBe('MCI-PS-9999997-P24-OMM-REV0');
  });

  it('quotes query values safely', () => {
    expect(driveQueryString("a'b\\c")).toBe("'a\\'b\\\\c'");
  });
});
