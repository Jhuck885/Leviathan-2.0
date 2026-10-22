/** Human-readable dry-run report for the O&M book import plan. */
import { draftBlockingCount, DISPOSITIONS, type DraftPlan, type DraftPlanItem } from './plan';

const esc = (s: string | number | null | undefined) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function owner(i: DraftPlanItem): string {
  const who = i.updatedBy && i.updatedBy !== i.createdBy ? `${i.createdBy ?? '-'} / ${i.updatedBy}` : (i.createdBy ?? '-');
  return `${who}, ${i.updatedAt}`;
}

/** Per-book note for section PDF entries without a stored file (neutral; the PDF is not part of this import). */
export function pdfNote(i: DraftPlanItem): string {
  const n = i.sectionPdfsWithoutFile ?? 0;
  if (!n) return '';
  return `${n} section PDF ${n === 1 ? 'entry has' : 'entries have'} no stored file; the PDF is not part of this import`;
}

const withPdfNote = (i: DraftPlanItem, parts: string[]) => [...parts, pdfNote(i)].filter(Boolean).join(', ');

function rulingCell(i: DraftPlanItem): string {
  if (i.ruling) return `${i.ruling} (VERT)`;
  if (i.proposedRuling) return `${i.proposedRuling} (proposed)`;
  if (i.warnings.includes('template-like-number')) return 'pending (VERT)';
  return '-';
}

/** Columns: number, title, size (bytes of the JSON payload), owner/updatedAt, ruling, plus id and reasons. */
function table(items: DraftPlanItem[], detail: (i: DraftPlanItem) => string): string {
  if (!items.length) return '_none_\n';
  const lines = ['| number | title | size (bytes) | owner / updatedAt | ruling | id | detail |', '|---|---|---:|---|---|---|---|'];
  for (const i of items) {
    lines.push(`| ${esc(i.documentNumber)} | ${esc(i.title || '-')} | ${i.payloadBytes} | ${esc(owner(i))} | ${esc(rulingCell(i))} | \`${esc(i.id)}\` | ${esc(detail(i))} |`);
  }
  return lines.join('\n') + '\n';
}

export function renderDraftReport(plan: DraftPlan, meta: { planSha: string; generatedAt: string }): string {
  const by = (d: DraftPlanItem['disposition']) => plan.items.filter((i) => i.disposition === d);
  const s = plan.summary;
  const out: string[] = [];
  out.push('# Lev1 -> Lev2 O&M book import: dry-run report', '');
  out.push(`Generated ${meta.generatedAt}. Nothing was written to either database. No Lev2 book content was read.`, '');
  out.push(`- Plan sha256: \`${meta.planSha}\``);
  out.push(`- Lev1 books read: ${plan.sources.lev1.rows} (sha256 ${plan.sources.lev1.sha256.slice(0, 12)})`);
  out.push(`- Lev2 books read (identity only): ${plan.sources.lev2.rows} (sha256 ${plan.sources.lev2.sha256.slice(0, 12)})`);
  out.push(`- Lev2 register numbers: ${plan.sources.lev2Register.count}`);
  out.push(`- Lev2 rows guarded (protected, WET master, templates; must be unchanged after apply): ${plan.lev2Guard.length}`);
  out.push(`- Rulings applied: ${Object.keys(plan.rulings).length}`);
  out.push(`- JSON payload to insert: ${s.payloadBytesToInsert} bytes`, '');
  if (plan.sameDatabaseSuspected) out.push('> **STOP: Lev1 and Lev2 hold identical books. They may be the same database. Do not apply.**', '');
  out.push('## Column mapping', '');
  out.push('Every column maps 1:1 by name (id, documentNumber, templateId, ctx, fields, customSections, mediaMap, cover, revisionRows, status, createdBy, updatedBy, createdAt, updatedAt). JSON is copied as the exact jsonb text; timestamps keep their UTC value. No defaults are filled in.', '');
  out.push(plan.columns.mismatches.length ? plan.columns.mismatches.map((m) => `- **${m}**`).join('\n') + '\n' : 'Both sides match the contract: no mismatches.\n');
  out.push('## Summary', '', '| Disposition | Books |', '|---|---|');
  for (const k of DISPOSITIONS) out.push(`| ${k} | ${s[k]} |`);
  out.push(`| warnings (non-blocking) | ${s.warnings} |`, '');
  if (plan.unmatchedRulings.length) out.push(`**Rulings for ids not in Lev1 (typo?):** ${plan.unmatchedRulings.join(', ')}`, '');
  const blocked = draftBlockingCount(plan);
  out.push(
    blocked
      ? `**Apply is blocked:** ${blocked} rows or problems need VERT's ruling or a fix (\`--rulings=<file>\`, \`{"<id>": "skip"|"insert"}\`; clashes can only be skipped).`
      : "**No blocking rows.** Apply still needs VERT's yes on this report and a fresh pg_dump of Lev2.",
    ''
  );
  out.push('## CONFLICT (number clashes; skip only)', '', table(by('CONFLICT'), (i) => i.reasons.join(', ')));
  out.push('## INVALID', '', table(by('INVALID'), (i) => i.reasons.join(', ')));
  out.push('## INSERT', '', table(by('INSERT'), (i) => withPdfNote(i, [i.status, ...i.warnings])));
  out.push('## SKIP_TEMPLATE (TEMPLATE:: records; proposed skip)', '', table(by('SKIP_TEMPLATE'), (i) => i.reasons.join(', ') || 'template'));
  out.push('## SKIP_PROTECTED (never written)', '', table(by('SKIP_PROTECTED'), (i) => i.reasons.join(', ')));
  out.push('## SKIP_TEST (9999997 test books)', '', table(by('SKIP_TEST'), (i) => i.reasons.join(', ')));
  out.push('## SKIP_RULED', '', table(by('SKIP_RULED'), (i) => i.reasons.join(', ') || 'ruled skip'));
  out.push('## SKIP_IDENTICAL (already in Lev2)', '', table(by('SKIP_IDENTICAL'), () => 'same id and content'));
  const pdfBooks = plan.items.filter((i) => (i.sectionPdfsWithoutFile ?? 0) > 0);
  out.push('## Section PDF entries without a stored file', '');
  out.push('Section PDFs (cutsheets) are merged into the PDF when it is generated; a saved book keeps only the entry (name, size, pages) unless a Blob reference was stored. These entries are copied as they are; the PDF is not part of this import.', '');
  out.push(pdfBooks.length ? table(pdfBooks, (i) => `${i.disposition}: ${pdfNote(i)}`) : '_none_\n');
  out.push('## Guarded Lev2 rows (read as id + fingerprint only)', '');
  out.push(plan.lev2Guard.length ? plan.lev2Guard.map((g) => `- \`${g.id}\` ${g.documentNumber}`).join('\n') + '\n' : '_none_\n');
  return out.join('\n');
}
