/**
 * Compares two print outline snapshots (base branch, PR head). Exits 1 when any book's TOC, body
 * headings, order or section text changed and the book is not listed in the expected file.
 * Usage: node scripts/print-gate-compare.mjs <base.json> <head.json> [print-gate.expected.json]
 * Expected file: { "books": { "<book id or document number>": "why this book's print changes" } }
 */
import fs from 'node:fs';

export function compareOutlines(base, head, expected = {}) {
  const report = [];
  let same = 0;
  for (const id of [...new Set([...Object.keys(base), ...Object.keys(head)])].sort()) {
    const a = base[id];
    const b = head[id];
    if (JSON.stringify(a) === JSON.stringify(b)) {
      same++;
      continue;
    }
    const number = (a || b).documentNumber;
    const why = expected[id] ?? expected[number];
    const lines = [];
    for (const part of ['error', 'toc', 'body']) {
      const x = a?.[part] ?? [];
      const y = b?.[part] ?? [];
      if (typeof x === 'string' || typeof y === 'string') {
        if (x !== y) lines.push(`  ${part}: ${String(x).slice(0, 200)} -> ${String(y).slice(0, 200)}`);
        continue;
      }
      const n = Math.max(x.length, y.length);
      for (let i = 0; i < n; i++) if (x[i] !== y[i]) lines.push(`  ${part}[${i}]: ${x[i] ?? '(none)'} -> ${y[i] ?? '(none)'}`);
    }
    report.push({ id, number, expected: why ?? null, lines });
  }
  return { same, changed: report, unexpected: report.filter((r) => !r.expected) };
}

const [basePath, headPath, expectedPath] = process.argv.slice(2);
if (basePath && headPath) {
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const expected = expectedPath && fs.existsSync(expectedPath) ? read(expectedPath).books ?? {} : {};
  const { same, changed, unexpected } = compareOutlines(read(basePath), read(headPath), expected);
  for (const r of changed) {
    console.log(`${r.expected ? 'EXPECTED' : 'CHANGED'} ${r.number} (${r.id})${r.expected ? ': ' + r.expected : ''}`);
    for (const l of r.lines.slice(0, 40)) console.log(l);
    if (r.lines.length > 40) console.log(`  ... ${r.lines.length - 40} more`);
  }
  console.log(`print gate: ${same} books print the same, ${changed.length} changed, ${unexpected.length} not expected`);
  if (unexpected.length) process.exit(1);
}
