/** Prisma-backed TxRunner for the register import CLI: one pinned connection per transaction. */
import { Prisma, PrismaClient } from '@prisma/client';
import type { SqlTx, TxRunner } from './apply';
import { poolerSafeUrl } from './db-url';

/**
 * Every transaction is SERIALIZABLE; readOnly adds SET TRANSACTION READ ONLY and is verified with
 * current_setting, so a role or pooler that ignores it is refused rather than trusted. lockFirst runs
 * before anything else in the transaction.
 */
export function prismaRunner(url: string): TxRunner & { close(): Promise<void> } {
  const client = new PrismaClient({ datasourceUrl: poolerSafeUrl(url), log: [] });
  return {
    transaction: (fn, opts) =>
      client.$transaction(
        async (ptx) => {
          // The lock goes first: the current_setting SELECT below would fix the snapshot.
          if (opts.lockFirst) await ptx.$executeRawUnsafe(opts.lockFirst);
          if (opts.readOnly) await ptx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
          const [st] = await ptx.$queryRawUnsafe<{ ro: string; iso: string }[]>(
            "SELECT current_setting('transaction_read_only') AS ro, current_setting('transaction_isolation') AS iso"
          );
          if (opts.readOnly && st.ro !== 'on') throw new Error('could not open a READ ONLY transaction');
          if (st.iso !== 'serializable') throw new Error(`transaction isolation is ${st.iso}, expected serializable`);
          const tx: SqlTx = {
            query: (sql, params = []) => ptx.$queryRawUnsafe(sql, ...params),
            execute: (sql, params = []) => ptx.$executeRawUnsafe(sql, ...params),
          };
          return fn(tx);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 15_000, timeout: 300_000 }
      ),
    close: () => client.$disconnect(),
  };
}
