/**
 * Connection URL handling for the register import. Values come only from env and are never
 * printed; error text is redacted before it is shown.
 */

export const ENV_LEV1 = 'LEV1_DATABASE_URL';
export const ENV_LEV2_RO = 'LEV2_RO_DATABASE_URL';
export const ENV_LEV2_ADMIN = 'LEV2_ADMIN_DATABASE_URL';

/**
 * Pooler-safe Prisma URL: sslmode=require unless set; pgbouncer=true (no prepared-statement cache,
 * which Supabase's pooler and Neon's -pooler endpoints need in transaction mode and tolerate in
 * session mode); one connection, since every read and write runs in one transaction.
 */
export function poolerSafeUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('connection string is not a valid URL (value not shown)');
  }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') throw new Error('connection string must be postgres:// or postgresql:// (value not shown)');
  if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
  if (!u.searchParams.has('pgbouncer')) u.searchParams.set('pgbouncer', 'true');
  if (!u.searchParams.has('connection_limit')) u.searchParams.set('connection_limit', '1');
  return u.toString();
}

/** Host and database only, for "are these the same database" checks; never printed. */
export function dbIdentity(raw: string): string {
  const u = new URL(raw);
  return `${u.hostname.toLowerCase()}:${u.port || '5432'}${u.pathname}`;
}

/** Removes connection strings and each secret URL's password, host and user from a message. */
export function redact(message: string, secrets: (string | undefined)[]): string {
  let out = message.replace(/postgres(?:ql)?:\/\/[^\s'"`]+/gi, '[redacted-url]');
  for (const s of secrets) {
    if (!s) continue;
    out = out.split(s).join('[redacted]');
    try {
      const u = new URL(s);
      if (u.password) out = out.split(decodeURIComponent(u.password)).join('[redacted]').split(u.password).join('[redacted]');
      if (u.hostname) out = out.split(u.hostname).join('[redacted-host]');
      if (u.username.length >= 4) out = out.split(decodeURIComponent(u.username)).join('[redacted-user]');
    } catch {
      /* not a URL */
    }
  }
  return out;
}
