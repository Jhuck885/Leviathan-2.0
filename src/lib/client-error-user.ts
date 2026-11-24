import { prisma, isDatabaseConfigured } from './prisma';

/** Signed-in email → User.id, read once per server instance. The log carries the id, never the email. */
const ids = new Map<string, string>();

export function resetClientErrorUsers() {
  ids.clear();
}

export async function userIdFor(email: string): Promise<string> {
  const key = email.trim().toLowerCase();
  const known = ids.get(key);
  if (known) return known;
  let id = 'unknown';
  if (isDatabaseConfigured()) {
    try {
      id = (await prisma.user.findUnique({ where: { email: key }, select: { id: true } }))?.id || 'unknown';
    } catch {
      id = 'unknown';
    }
  }
  if (id !== 'unknown') ids.set(key, id);
  return id;
}

const seen = new Map<string, number[]>();

export function resetClientErrorRate() {
  seen.clear();
}

/** At most `perMinute` reports per person per minute on this server instance. */
export function allowClientError(key: string, perMinute: number, now = Date.now()): boolean {
  const recent = (seen.get(key) || []).filter((t) => now - t < 60_000);
  const ok = recent.length < perMinute;
  if (ok) recent.push(now);
  seen.set(key, recent);
  return ok;
}
