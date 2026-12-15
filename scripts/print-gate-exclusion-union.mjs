/**
 * Writes the union of two exclusion lists, so a push's real-book run skips every book on the list
 * before the push and every book on the list after it. A merge can add exclusions but not drop them.
 * Usage: node scripts/print-gate-exclusion-union.mjs <older.json> <newer.json> <out.json>
 * A missing older file (first push with the list) means the newer list alone. An unreadable newer
 * file, or either list failing the required-id check, exits 1.
 */
import fs from 'node:fs';
import { exclusionListProblem } from './print-gate-exclusion.mjs';

const [older, newer, out] = process.argv.slice(2);
const die = (m) => {
  console.error(m + ': real books not read');
  process.exit(1);
};
if (!older || !newer || !out) die('usage: print-gate-exclusion-union.mjs <older> <newer> <out>');

function load(path) {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(path, 'utf8'));
  } catch {
    die('exclusion list missing or unreadable');
  }
  const problem = exclusionListProblem(list);
  if (problem) die(problem);
  return list;
}

const b = load(newer);
const a = fs.existsSync(older) ? load(older) : null;
const union = { note: b.note ?? 'Union of two exclusion lists.' };
for (const field of ['ids', 'keys', 'numberContains', 'numberContainsNotOceans']) {
  const seen = new Map();
  for (const v of [...(a?.[field] ?? []), ...(b[field] ?? [])]) {
    const k = field.startsWith('number') ? String(v).toUpperCase() : String(v);
    if (!seen.has(k)) seen.set(k, v);
  }
  union[field] = [...seen.values()];
}
fs.writeFileSync(out, JSON.stringify(union, null, 2) + '\n');
