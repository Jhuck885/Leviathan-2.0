/**
 * Writes the print outline of every book: vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- <drafts.json | --synthetic> <out.json>
 * drafts.json is an array of OmManualDraft rows (a nightly backup's OmManualDraft.json).
 */
import fs from 'node:fs';
import { outlineOfBook, syntheticBooks } from '@/lib/print-outline';

const [input, out] = process.argv.slice(2).filter((a) => a !== '--');
if (!input || !out) throw new Error('usage: print-outline-snapshot.ts <drafts.json | --synthetic> <out.json>');
const rows = (input === '--synthetic' ? syntheticBooks() : JSON.parse(fs.readFileSync(input, 'utf8'))) as Record<string, unknown>[];
const result: Record<string, unknown> = {};
for (const row of rows) result[String(row.id)] = outlineOfBook(row);
fs.writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`print outline: ${rows.length} books -> ${out}`);
