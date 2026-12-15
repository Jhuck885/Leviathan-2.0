/**
 * Writes the print outline of every book:
 *   vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- <--synthetic | drafts.json> <out.json> [--exclude print-gate.excluded.json]
 * drafts.json is an array of OmManualDraft rows. With --exclude, books on the list are left out before
 * anything is rendered; the run stops if the list is missing, incomplete, or leaves no book.
 * Errors print a fixed message and the error type only, never the file's content.
 */
import fs from 'node:fs';
import { isExcludedBook, outlineOfBook, syntheticBooks } from '@/lib/print-outline';
import { exclusionListProblem } from './print-gate-exclusion.mjs';

const fail = (message: string): never => {
  console.error('print outline: ' + message);
  process.exit(1);
};

const args = process.argv.slice(2).filter((a) => a !== '--');
const ex = args.indexOf('--exclude');
const excludePath = ex >= 0 ? args[ex + 1] : undefined;
const [input, out] = ex >= 0 ? args.filter((_, i) => i !== ex && i !== ex + 1) : args;
if (!input || !out) throw new Error('usage: print-outline-snapshot.ts <--synthetic | drafts.json> <out.json> [--exclude list.json]');

let rows: Record<string, unknown>[];
if (input === '--synthetic') rows = syntheticBooks();
else {
  try {
    rows = JSON.parse(fs.readFileSync(input, 'utf8'));
  } catch (e) {
    fail('drafts file unreadable (' + (e instanceof Error ? e.name : typeof e) + ')');
  }
  if (!Array.isArray(rows!)) fail('drafts file is not a list');
  if (rows!.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) fail('drafts file has a row that is not a book');
}
let excluded = 0;
if (excludePath !== undefined) {
  let list: unknown;
  try {
    list = JSON.parse(fs.readFileSync(excludePath, 'utf8'));
  } catch {
    fail('exclusion list missing or unreadable: nothing rendered');
  }
  const problem = exclusionListProblem(list);
  if (problem) fail(problem + ': nothing rendered');
  const before = rows!.length;
  rows = rows!.filter((r) => !isExcludedBook(r, list as never));
  excluded = before - rows.length;
  if (rows.length === 0) fail('no books left to check');
}
const result: Record<string, unknown> = {};
for (const row of rows!) result[String(row.id)] = outlineOfBook(row);
fs.writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`print outline: ${rows!.length} books${excludePath !== undefined ? `, ${excluded} excluded` : ''} -> ${out}`);
