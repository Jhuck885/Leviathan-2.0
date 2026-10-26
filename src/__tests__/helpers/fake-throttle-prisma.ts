// In-memory stand-in for the AuthThrottle queries. $transaction runs one at a
// time, which is what row locks (SELECT ... FOR UPDATE) give on the same keys.
const d = (v: unknown) => (v == null ? null : new Date(String(v).replace(' ', 'T') + 'Z'));
type Row = { key: string; failures: number; windowStart: Date; lockedUntil: Date | null };

export function makeFakeThrottlePrisma() {
  const rows = new Map<string, Row>();
  let chain: Promise<unknown> = Promise.resolve();
  const tx = {
    async $executeRaw(strings: TemplateStringsArray, ...v: unknown[]) {
      const sql = strings.join('?');
      if (sql.includes('INSERT INTO "AuthThrottle"')) {
        const key = v[0] as string;
        if (!rows.has(key)) rows.set(key, { key, failures: 0, windowStart: d(v[1])!, lockedUntil: null });
      } else if (sql.includes('UPDATE "AuthThrottle"')) {
        const key = v[v.length - 1] as string;
        const r = rows.get(key);
        if (r) Object.assign(r, { failures: v[0] as number, windowStart: d(v[1])!, lockedUntil: d(v[2]) });
      } else throw new Error('unexpected SQL ' + sql);
      await new Promise((r) => setTimeout(r, 1));
      return 1;
    },
    async $queryRaw(_s: TemplateStringsArray, keys: string[]) {
      await new Promise((r) => setTimeout(r, 1));
      return keys.filter((k) => rows.has(k)).map((k) => ({ ...rows.get(k)! }));
    },
  };
  const prisma = {
    $transaction<T>(fn: (t: typeof tx) => Promise<T>): Promise<T> {
      const run = chain.then(() => fn(tx));
      chain = run.catch(() => undefined);
      return run;
    },
    authThrottle: {
      async deleteMany({ where }: { where: { key: { in: string[] } } }) {
        let count = 0;
        for (const k of where.key.in) if (rows.delete(k)) count++;
        return { count };
      },
    },
  };
  return { prisma, rows };
}
