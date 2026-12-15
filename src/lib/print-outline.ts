/**
 * Print outline: what a book prints, reduced to the front matter (cover, Revision History, TOC page),
 * the TOC lines and the body headings in order, each heading with a short hash of the text printed
 * under it. The print gate (scripts/print-gate.sh, .github/workflows/print-gate.yml) compares outlines
 * from the base branch and the PR head.
 */
import { createHash } from 'node:crypto';
import { renderLoadedBook } from '@/lib/drafts-import/open-render';

export type PrintOutline =
  | { documentNumber: string; front: string; text: string; toc: string[]; body: string[] }
  | { documentNumber: string; error: string };

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
const text = (s: string) =>
  decode(s.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
const hash = (s: string) => createHash('md5').update(s).digest('hex').slice(0, 8);

export function printOutline(html: string): { front: string; text: string; toc: string[]; body: string[] } {
  const toc = [...html.matchAll(/class="toc-num"[^>]*>([^<]*)<\/span><span class="toc-title"[^>]*>([\s\S]*?)<\/span>/g)].map(
    (m) => `${text(m[1])} ${text(m[2])}`
  );
  const first = html.search(/<h[1-6][^>]*data-sec="/);
  const front = text(first < 0 ? html : html.slice(0, first));
  const parts = html.split(/(<h[1-6][^>]*data-sec="[^"]*"[^>]*>[\s\S]*?<\/h[1-6]>)/);
  const body: string[] = [];
  for (let i = 1; i < parts.length; i += 2) body.push(`${text(parts[i])} #${hash(text(parts[i + 1] || ''))}`);
  return { front: hash(front), text: hash(text(html)), toc, body };
}

/** One stored book row (as the nightly backup or the gate's SELECT writes it). */
export function outlineOfBook(row: Record<string, unknown>): PrintOutline {
  const documentNumber = String(row.documentNumber ?? '');
  const ctx = (row.ctx && typeof row.ctx === 'object' ? row.ctx : {}) as Record<string, unknown>;
  try {
    return { documentNumber, ...printOutline(renderLoadedBook({ ...row, sectionOverrides: ctx.sectionOverrides } as never)) };
  } catch (e) {
    return { documentNumber, error: String(e) };
  }
}

type Exclusion = { ids?: string[]; keys?: string[]; numberContains?: string[]; numberContainsNotOceans?: string[] };

/** True when a real book is on the gate's exclusion list (print-gate.excluded.json). */
export function isExcludedBook(row: Record<string, unknown>, list: Exclusion): boolean {
  const id = String(row.id ?? '');
  const number = String(row.documentNumber ?? '').toUpperCase();
  if ((list.ids ?? []).includes(id) || (list.keys ?? []).some((k) => k === id || k === row.documentNumber)) return true;
  if ((list.numberContains ?? []).some((p) => number.includes(p.toUpperCase()))) return true;
  return (list.numberContainsNotOceans ?? []).some((p) => number.includes(p.toUpperCase()) && !number.includes('OCEANS CLUB'));
}

const SYNTHETIC: [string, Record<string, unknown>, Record<string, unknown>?][] = [
  ['MCI-PS-9999997-GATE-OMM-REV0', { projectType: 'PS' }],
  ['MCI-PS-9999997-GATE GOBY-OMM-REV0', { projectType: 'PS', psTemplateId: 'ps-go-by' }],
  ['MCI-FB-9999997-GATE-OMM-REV0', { projectType: 'FB' }],
  ['MCI-CP-9999997-GATE-OMM-REV0', { projectType: 'CP' }],
  ['MCI-TRT-9999997-GATE-OMM-REV0', { projectType: 'TRT' }],
  ['MCI-TRT-9999997-GATE RO-OMM-REV0', { projectType: 'TRT', wetTemplateId: 'ro-template' }],
  ['MCI-TRT-9999997-GATE PLH-OMM-REV0', { projectType: 'TRT', wetTemplateId: 'plh-goby' }],
  // A renamed title that prints: 1.1 Purpose shows as "Gate Renamed Purpose".
  [
    'MCI-TRT-9999997-GATE RENAMED-OMM-REV0',
    {
      projectType: 'TRT',
      wetTemplateId: 'plh-goby',
      sectionOverrides: { hidden: [], titles: { s1_1: 'Gate Renamed Purpose' }, numbers: {}, removedAfter: {}, pages: {} },
    },
  ],
  // Stored on the WET plh-goby outline under a packaged FloBoy number, with hidden and renamed
  // sections: the shape of the revision that printed out of order on 2026-12-15.
  [
    'FLOBOY-GATE-XDIV-OMM-REV0.3',
    {
      projectType: 'TRT',
      wetTemplateId: 'plh-goby',
      sectionOverrides: {
        hidden: ['s1_5', 's1_6'],
        titles: { s1_3: 'Safety Information', s1_3_1: 'Personal Protective Equipment (PPE)', s1_4: 'Standard System Components' },
        numbers: { 'parent:1.3': '1.4', s1_3_1: '1.4.1', s1_3_2: '1.4.2' },
        removedAfter: {},
        pages: {},
      },
    },
  ],
];

/** Books with no customer data, one per outline family, for CI runs without the real books. */
export function syntheticBooks(): Record<string, unknown>[] {
  return SYNTHETIC.map(([documentNumber, ctx], i) => ({
    id: `gate-synthetic-${i}`,
    documentNumber,
    ctx: { docType: 'OMM', ...ctx, documentNumber },
    fields: { s1: 'Gate body text.' },
    customSections: { 1: [{ id: 'c-gate', level: '3', title: 'Gate Notes', content: 'Gate custom text.', sectionNum: '1.1.1', insertAfter: '1.1' }] },
    mediaMap: {},
    cover: {},
    revisionRows: [{ issue: 'IFR', revision: '0.1', date: '01.01.2026', revisedSections: 'ALL', description: 'Gate revision row' }],
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
  }));
}
