/** Human-readable dry-run report for the register import plan. */
import { blockingCount, type Plan, type PlanItem } from './plan';

const esc = (s: string | null | undefined) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(items: PlanItem[], extra: (i: PlanItem) => string, header: string): string {
  if (!items.length) return '_none_\n';
  const lines = [`| id | documentNumber | ${header} |`, '|---|---|---|'];
  for (const i of items) lines.push(`| \`${esc(i.id)}\` | ${esc(i.documentNumber)} | ${esc(extra(i))} |`);
  return lines.join('\n') + '\n';
}

export function renderReport(plan: Plan, meta: { planSha: string; generatedAt: string }): string {
  const by = (d: PlanItem['disposition']) => plan.items.filter((i) => i.disposition === d);
  const s = plan.summary;
  const out: string[] = [];
  out.push('# Lev1 -> Lev2 document register import: dry-run report', '');
  out.push(`Generated ${meta.generatedAt}. Nothing was written to either database.`, '');
  out.push(`- Plan sha256: \`${meta.planSha}\``);
  out.push(`- Lev1 rows read: ${plan.sources.lev1.rows} (sha256 ${plan.sources.lev1.sha256.slice(0, 12)})`);
  out.push(`- Lev2 rows read: ${plan.sources.lev2.rows} (sha256 ${plan.sources.lev2.sha256.slice(0, 12)})`);
  out.push(`- Lev2 numbered books: ${plan.sources.lev2Books.count}`);
  out.push(`- Rulings applied: ${Object.keys(plan.rulings).length}`, '');
  if (plan.sameDatabaseSuspected) {
    out.push('> **STOP: Lev1 and Lev2 hold identical register rows. They may be the same database. Do not apply.**', '');
  }
  out.push('## Summary', '', '| Disposition | Rows |', '|---|---|');
  for (const k of ['INSERT', 'SKIP_IDENTICAL', 'SKIP_PROTECTED', 'SKIP_RULED', 'CONFLICT', 'INVALID'] as const) out.push(`| ${k} | ${s[k]} |`);
  out.push(`| warnings (non-blocking) | ${s.warnings} |`, '');
  const blocked = blockingCount(plan);
  out.push(
    blocked
      ? `**Apply is blocked:** ${blocked} CONFLICT/INVALID rows need VERT's ruling (\`--rulings=<file>\`, \`{"<id>": "skip"|"insert"}\`; clashes, twins and a second Current can only be skipped).`
      : '**No blocking rows.** Apply still needs VERT\'s yes on this report and a fresh pg_dump of Lev2.',
    ''
  );
  out.push('## CONFLICT', '', table(by('CONFLICT'), (i) => i.reasons.join(', '), 'reasons'));
  out.push('## INVALID', '', table(by('INVALID'), (i) => i.reasons.join(', '), 'reasons'));
  out.push('## SKIP_PROTECTED (never written)', '', table(by('SKIP_PROTECTED'), (i) => i.reasons.join(', '), 'why'));
  out.push('## SKIP_RULED', '', table(by('SKIP_RULED'), (i) => i.reasons.join(', '), 'reasons ruled out'));
  out.push('## SKIP_IDENTICAL (already in Lev2)', '', `${s.SKIP_IDENTICAL} rows.`, '');
  out.push(
    '## INSERT',
    '',
    table(by('INSERT'), (i) => `${i.row?.status ?? ''}; supersededBy ${i.row?.supersededBy ?? '-'}; created ${i.row?.createdAt ?? ''}${i.ruling ? '; ruled in' : ''}`, 'status / chain / created')
  );
  out.push('## Warnings', '', table(plan.items.filter((i) => i.warnings.length), (i) => `${i.disposition}: ${i.warnings.join(', ')}`, 'warnings'));
  return out.join('\n');
}
