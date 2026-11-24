import { prisma, isDatabaseConfigured } from './prisma';
import { CLIENT_ERROR_KEEP, CLIENT_ERROR_PER_MINUTE, type ClientErrorReport } from './client-error';

/** Whether ClientErrorLog exists, rechecked every 5 minutes (it is created by a reviewed SQL step). */
const READY_TTL_MS = 5 * 60_000;
let ready: { ok: boolean; at: number } | null = null;

export function resetClientErrorStore() {
  ready = null;
  seen.clear();
}

export async function clientErrorTableReady(now = Date.now()): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  if (ready && now - ready.at < READY_TTL_MS) return ready.ok;
  let ok = false;
  try {
    const rows = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public."ClientErrorLog"') IS NOT NULL AS ok`;
    ok = !!rows[0]?.ok;
  } catch {
    ok = false;
  }
  ready = { ok, at: now };
  return ok;
}

const seen = new Map<string, number[]>();

/** At most CLIENT_ERROR_PER_MINUTE reports per person per minute on this server instance. */
export function allowClientError(email: string, now = Date.now()): boolean {
  const recent = (seen.get(email) || []).filter((t) => now - t < 60_000);
  if (recent.length >= CLIENT_ERROR_PER_MINUTE) {
    seen.set(email, recent);
    return false;
  }
  recent.push(now);
  seen.set(email, recent);
  return true;
}

/** Stores one report and drops rows past the newest CLIENT_ERROR_KEEP. false when not stored. */
export async function storeClientError(report: ClientErrorReport, email: string): Promise<boolean> {
  if (!(await clientErrorTableReady())) return false;
  try {
    await prisma.clientErrorLog.create({ data: { ...report, email } });
    await prisma.$executeRaw`
      DELETE FROM "ClientErrorLog" WHERE "id" IN (
        SELECT "id" FROM "ClientErrorLog" ORDER BY "createdAt" DESC, "id" DESC OFFSET ${CLIENT_ERROR_KEEP}
      )`;
    return true;
  } catch {
    return false;
  }
}

export type ClientErrorRow = ClientErrorReport & { id: string; email: string; createdAt: Date };

/** Newest first. null when the table is not set up. */
export async function listClientErrors(limit = 200): Promise<ClientErrorRow[] | null> {
  if (!(await clientErrorTableReady())) return null;
  return prisma.clientErrorLog.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
}
