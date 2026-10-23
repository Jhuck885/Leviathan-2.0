import { Prisma } from '@prisma/client';
import { LOOSE_DASHES, LOOSE_HYPHENS, LOOSE_SPACES } from './loose-number';

/** SQL for looseNumberKey(column): dashes folded, white-space runs as one space, trimmed, upper case. */
export function looseNumberSql(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`upper(btrim(regexp_replace(translate(${column}, ${LOOSE_DASHES}, ${LOOSE_HYPHENS}), ${`[${LOOSE_SPACES}]+`}, ' ', 'g')))`;
}
