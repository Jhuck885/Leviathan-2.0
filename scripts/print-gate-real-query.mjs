/**
 * Prints the read-only SELECT for the real-books print gate, with the excluded books left out in the
 * database. Fails (exit 1) if print-gate.excluded.json is missing, unreadable or has no ids.
 * Usage: node scripts/print-gate-real-query.mjs [print-gate.excluded.json]
 */
import fs from 'node:fs';

const path = process.argv[2] || 'print-gate.excluded.json';
let list;
try {
  list = JSON.parse(fs.readFileSync(path, 'utf8'));
} catch {
  console.error('exclusion list missing or unreadable: real books not read');
  process.exit(1);
}
if (!Array.isArray(list.ids) || list.ids.length === 0) {
  console.error('exclusion list has no ids: real books not read');
  process.exit(1);
}
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const like = (s) => "'%" + String(s).toUpperCase().replace(/'/g, "''") + "%'";
const keys = [...list.ids, ...(list.keys ?? [])].map(q).join(', ');
let where = `id NOT IN (${keys}) AND "documentNumber" NOT IN (${keys})`;
for (const p of list.numberContains ?? []) where += ` AND upper("documentNumber") NOT LIKE ${like(p)}`;
for (const p of list.numberContainsNotOceans ?? [])
  where += ` AND NOT (upper("documentNumber") LIKE ${like(p)} AND upper("documentNumber") NOT LIKE '%OCEANS CLUB%')`;
process.stdout.write(
  'SET default_transaction_read_only = on; SELECT coalesce(json_agg(t), \'[]\') FROM (SELECT id, "documentNumber", ctx, fields, "customSections", "mediaMap", cover, "revisionRows", "createdAt", "updatedAt" FROM "OmManualDraft" WHERE ' +
    where +
    ' ORDER BY id) t'
);
