/** Prisma-backed TxRunner for the register import CLI: one pinned connection per transaction. */
import { Prisma, PrismaClient } from '@prisma/client';
import type { SqlTx, TxRunner } from './apply';
import { poolerSafeUrl } from './db-url';

/**
 * Read transactions are SERIALIZABLE (one consistent snapshot); readOnly adds SET TRANSACTION READ ONLY
 * and is verified with current_setting, so a role or pooler that ignores it is refused rather than
 * trusted. A lockFirst transaction runs at READ COMMITTED with the lock as its first statement: the
 * pooler-mode DEALLOCATE ALL that Prisma sends first would fix a SERIALIZABLE snapshot before the lock,
 * while at READ COMMITTED each statement after the lock sees every row committed before it.
 */
export function isolationFor(opts: { lockFirst?: string }): 'read committed' | 'serializable' {
  return opts.lockFirst ? 'read committed' : 'serializable';
}

export function prismaRunner(url: string): TxRunner & { close(): Promise<void> } {
  const client = new PrismaClient({ datasourceUrl: poolerSafeUrl(url), log: [] });
  return {
    transaction: (fn, opts) =>
      client.$transaction(
        async (ptx) => {
          // The lock goes first, before the current_setting SELECT and every read.
          if (opts.lockFirst) await ptx.$executeRawUnsafe(opts.lockFirst);
          if (opts.readOnly) await ptx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
          const [st] = await ptx.$queryRawUnsafe<{ ro: string; iso: string }[]>(
            "SELECT current_setting('transaction_read_only') AS ro, current_setting('transaction_isolation') AS iso"
          );
          if (opts.readOnly && st.ro !== 'on') throw new Error('could not open a READ ONLY transaction');
          const want = isolationFor(opts);
          if (st.iso !== want) throw new Error(`transaction isolation is ${st.iso}, expected ${want}`);
          const tx: SqlTx = {
            query: (sql, params = []) => ptx.$queryRawUnsafe(sql, ...params),
            execute: (sql, params = []) => ptx.$executeRawUnsafe(sql, ...params),
          };
          return fn(tx);
        },
        {
          isolationLevel:
            isolationFor(opts) === 'read committed'
              ? Prisma.TransactionIsolationLevel.ReadCommitted
              : Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 15_000,
          timeout: 300_000,
        }
      ),
    close: () => client.$disconnect(),
  };
}
