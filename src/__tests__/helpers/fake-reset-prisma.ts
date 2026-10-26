// In-memory users + reset tokens + throttle rows for forgot-password tests.
import { makeFakeThrottlePrisma } from './fake-throttle-prisma';

type User = { id: string; email: string; passwordHash: string; passwordChangedAt: Date | null };
type Token = { id: string; tokenHash: string; userId: string; expiresAt: Date; usedAt: Date | null; createdAt: Date };
type Where = Record<string, unknown>;

function matches(t: Token, w: Where): boolean {
  for (const [k, v] of Object.entries(w)) {
    const val = (t as Record<string, unknown>)[k];
    if (v && typeof v === 'object' && !(v instanceof Date) && 'gt' in (v as object)) {
      if (!(val instanceof Date) || val.getTime() <= ((v as { gt: Date }).gt).getTime()) return false;
    } else if (v === null) {
      if (val !== null) return false;
    } else if (val !== v) return false;
  }
  return true;
}

export function makeFakeResetPrisma() {
  const throttle = makeFakeThrottlePrisma();
  const users = new Map<string, User>();
  const tokens: Token[] = [];
  let n = 0;
  /** The database clock (now() in SQL). Tests pin it. */
  const clock = { now: () => new Date() };
  const rawTokenSql = {
    async $executeRaw(strings: TemplateStringsArray, ...v: unknown[]) {
      const sql = strings.join('?');
      if (!sql.includes('UPDATE "PasswordResetToken"')) throw new Error('unexpected SQL ' + sql);
      // UPDATE ... SET usedAt = now() WHERE tokenHash = $1 AND usedAt IS NULL AND expiresAt > now()
      const now = clock.now();
      let count = 0;
      for (const t of tokens) {
        if (t.tokenHash === v[0] && t.usedAt === null && t.expiresAt.getTime() > now.getTime()) {
          t.usedAt = now;
          count++;
        }
      }
      await new Promise((r) => setTimeout(r, 1));
      return count;
    },
  };
  const api = {
    user: {
      async findUnique({ where }: { where: { email?: string; id?: string } }) {
        for (const u of users.values()) if (u.email === where.email || u.id === where.id) return { ...u };
        return null;
      },
      async update({ where, data }: { where: { id: string }; data: Partial<User> }) {
        const u = [...users.values()].find((x) => x.id === where.id);
        if (!u) throw new Error('P2025');
        Object.assign(u, data);
        return { ...u };
      },
    },
    passwordResetToken: {
      async create({ data }: { data: Omit<Token, 'id' | 'usedAt' | 'createdAt'> }) {
        const t = { id: `t${++n}`, usedAt: null, createdAt: new Date(), ...data };
        tokens.push(t);
        return { ...t };
      },
      async findUnique({ where }: { where: { tokenHash: string } }) {
        const t = tokens.find((x) => x.tokenHash === where.tokenHash);
        return t ? { ...t } : null;
      },
      async updateMany({ where, data }: { where: Where; data: Partial<Token> }) {
        let count = 0;
        for (const t of tokens) if (matches(t, where)) { Object.assign(t, data); count++; }
        return { count };
      },
    },
  };
  const prisma = {
    ...throttle.prisma,
    ...api,
    $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      return throttle.prisma.$transaction((tx) =>
        fn({
          ...tx,
          ...api,
          authThrottle: throttle.prisma.authThrottle,
          $executeRaw: (strings: TemplateStringsArray, ...v: unknown[]) =>
            strings.join('?').includes('"PasswordResetToken"') ? rawTokenSql.$executeRaw(strings, ...v) : tx.$executeRaw(strings, ...v),
        })
      );
    },
  };
  return { prisma, users, tokens, throttleRows: throttle.rows, clock };
}
