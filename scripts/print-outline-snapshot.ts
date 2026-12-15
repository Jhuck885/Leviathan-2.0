/**
 * Writes the print outline of every book:
 *   vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- <--synthetic | drafts.json> <out.json> [--exclude print-gate.excluded.json]
 * drafts.json is an array of OmManualDraft rows. With --exclude, books on the list are left out before
 * anything is rendered, and the run stops if the list is missing or empty.
 */
import fs from 'node:fs';
import { isExcludedBook, outlineOfBook, syntheticBooks } from '@/lib/print-outline';

const args = process.argv.slice(2).filter((a) => a !== '--');
const ex = args.indexOf('--exclude');
const excludePath = ex >= 0 ? args[ex + 1] : undefined;
const [input, out] = ex >= 0 ? args.filter((_, i) => i !== ex && i !== ex + 1) : args;
if (!input || !out) throw new Error('usage: print-outline-snapshot.ts <--synthetic | drafts.json> <out.json> [--exclude list.json]');

let rows = (input === '--synthetic' ? syntheticBooks() : JSON.parse(fs.readFileSync(input, 'utf8'))) as Record<string, unknown>[];
let excluded = 0;
if (excludePath !== undefined) {
  if (!fs.existsSync(excludePath)) throw new Error('exclusion list missing: nothing rendered');
  const list = JSON.parse(fs.readFileSync(excludePath, 'utf8'));
  if (!Array.isArray(list.ids) || list.ids.length === 0) throw new Error('exclusion list empty: nothing rendered');
  const before = rows.length;
  rows = rows.filter((r) => !isExcludedBook(r, list));
  excluded = before - rows.length;
}
const result: Record<string, unknown> = {};
for (const row of rows) result[String(row.id)] = outlineOfBook(row);
fs.writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`print outline: ${rows.length} books${excludePath !== undefined ? `, ${excluded} excluded` : ''} -> ${out}`);
