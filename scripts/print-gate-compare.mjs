/**
 * Compares two print outline snapshots (base branch, PR head). Exits 1 when any book's front matter,
 * TOC, body headings, order or section text changed and the change is not waived, and when a book
 * fails to render or prints no outline on either side.
 * Output names books by id only, with line positions and hashes, never document numbers or titles.
 * Usage: node scripts/print-gate-compare.mjs <base.json> <head.json> [print-gate.expected.json] [head-sha]
 * Expected file: { "books": { "<book id>": { "outline": "<sha256 of that book's head outline>", "why": "..." } } }
 * A waiver holds only while the book's head outline hashes to "outline"; any further change fails.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const h = (v) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');
const short = (v) => (v === undefined ? '(none)' : h(v).slice(0, 8));
const PARTS = ['front', 'text', 'toc', 'body'];

function problem(o) {
  if (!o) return 'missing on one side';
  if (o.error !== undefined) return 'did not render';
  if (!(o.toc?.length || o.body?.length)) return 'printed no outline';
  return null;
}

export function compareOutlines(base, head, expected = {}) {
  const report = [];
  let same = 0;
  for (const id of [...new Set([...Object.keys(base), ...Object.keys(head)])].sort()) {
    const a = base[id];
    const b = head[id];
    const bad = problem(a) || problem(b);
    if (!bad && JSON.stringify(a) === JSON.stringify(b)) {
      same++;
      continue;
    }
    const lines = [];
    if (bad) lines.push(`  ${bad}${a?.error !== undefined && b?.error !== undefined ? ' on both sides' : ''}`);
    else
      for (const part of PARTS) {
        const x = a?.[part];
        const y = b?.[part];
        if (!Array.isArray(x) && !Array.isArray(y)) {
          if (x !== y) lines.push(`  ${part}: ${short(x)} -> ${short(y)}`);
          continue;
        }
        const xa = x ?? [];
        const ya = y ?? [];
        const n = Math.max(xa.length, ya.length);
        for (let i = 0; i < n; i++) if (xa[i] !== ya[i]) lines.push(`  ${part}[${i}]: ${short(xa[i])} -> ${short(ya[i])}`);
      }
    const waiver = expected[id];
    const waived = !bad && waiver && typeof waiver === 'object' && waiver.outline === h(b);
    report.push({ id, waived: Boolean(waived), staleWaiver: Boolean(waiver) && !waived, lines });
  }
  return { same, changed: report, unexpected: report.filter((r) => !r.waived) };
}

const [basePath, headPath, expectedPath] = process.argv.slice(2);
if (basePath && headPath) {
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const expected = expectedPath && fs.existsSync(expectedPath) ? read(expectedPath).books ?? {} : {};
  const { same, changed, unexpected } = compareOutlines(read(basePath), read(headPath), expected);
  for (const r of changed) {
    console.log(`${r.waived ? 'WAIVED' : 'CHANGED'} ${r.id}${r.staleWaiver ? ' (waiver does not match this outline)' : ''}`);
    for (const l of r.lines.slice(0, 40)) console.log(l);
    if (r.lines.length > 40) console.log(`  ... ${r.lines.length - 40} more`);
  }
  console.log(`print gate: ${same} books print the same, ${changed.length} changed, ${unexpected.length} not waived`);
  if (unexpected.length) process.exit(1);
}
