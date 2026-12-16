// @vitest-environment node
// ↑ ↓ and the level buttons work on template sections in every builder, the same as on added sections: one click
// makes the section movable and applies the action as one change. Print is unchanged until then, and a major whose
// chapter only the template can place (Section 1 with Safety Information) says so instead of printing wrong.
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate, type SectionLevel } from '@/lib/om-template';
import { actOnTemplateSection, unlockTemplateSection, type SectionAction, type Unlocked, type UnlockInput } from '@/lib/om-unlock-template-section';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { printHeadings } from './fixtures/number-surfaces';
import { atRevisionDate } from './fixtures/revision-date';

const mk = (fid: string) => 'u' + fid;
const tplOf = (ctx: Record<string, unknown>) =>
  getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber,
    docType: ctx.docType, wspTemplateId: ctx.wspTemplateId, blankDocument: ctx.blankDocument,
  } as never);
const inputOf = (b: PrintBook): UnlockInput => ({
  tpl: tplOf(b.ctx as unknown as Record<string, unknown>),
  customSections: b.customSections as Record<number, CustomSection[]>,
  sectionOverrides: b.sectionOverrides!,
  fields: b.fields as Record<string, string>,
  mediaMap: b.mediaMap!,
});
const print = (b: PrintBook) => atRevisionDate(() => buildOmDocumentHtml(b));
const withState = (b: PrintBook, s: Unlocked): PrintBook => ({ ...b, customSections: s.customSections as never, mediaMap: s.mediaMap, sectionOverrides: s.sectionOverrides });
const heads = (h: string) => printHeadings(h).map((x) => `${x.num} ${x.title}`);
// The builder's click: the same function, with print as its check.
const click = (b: PrintBook, id: string, action: SectionAction) => actOnTemplateSection(inputOf(b), id, action, mk, (s) => print(withState(b, s)));
const ACTIONS: SectionAction[] = [
  { kind: 'move', dir: -1 },
  { kind: 'move', dir: 1 },
  ...([1, 2, 3, 4] as SectionLevel[]).map((level) => ({ kind: 'level', level }) as SectionAction),
];

describe('template sections: ↑ ↓ and levels in every builder', () => {
  it.each(Object.keys(PRINT_CASES))('%s: each level, first and last section, every button', async (key) => {
    const b = await printBook(PRINT_CASES[key]);
    const base = print(b);
    const input = inputOf(b);
    const hidden = new Set(b.sectionOverrides?.hidden || []);
    const shown = input.tpl.fixed.filter(([id]) => !hidden.has(id));
    const refusedMajors: string[] = [];
    const refusedOther: string[] = [];
    for (const lvl of [1, 2, 3, 4]) {
      const at = shown.filter(([, l]) => l === lvl);
      for (const [id] of [...new Set([at[0], at[at.length - 1]].filter(Boolean))]) {
        // Making it movable alone never changes print, except a major the template must place (checked below).
        const u = unlockTemplateSection(input, id, mk);
        if ('refused' in u) continue; // doesn't print
        const unlockedSame = print(withState(b, u)) === base;
        if (lvl >= 2) expect(unlockedSame, id).toBe(true);
        for (const action of ACTIONS) {
          const r = click(b, id, action);
          if (r === null) continue; // nothing to do: ↑ on the first section, its own level
          if ('refused' in r) {
            // A major the template must place, a level an added section is refused too, or a heading that would drop.
            if (lvl === 1 && !unlockedSame) refusedMajors.push(id);
            else refusedOther.push(`${id} ${JSON.stringify(action)}: ${r.refused}`);
            continue;
          }
          const after = print(withState(b, r));
          expect(after, `${id} ${JSON.stringify(action)} changes print`).not.toBe(base);
          const copy = Object.values(r.customSections).flat().find((s) => s.id === mk(id));
          expect(copy, id).toBeTruthy();
          expect(copy!.unlockedFrom).toBe(id);
          if (action.kind === 'level' && !r.confirm?.includes('capped')) expect(copy!.level, `${id} -> L${action.level}`).toBeLessThanOrEqual(Math.max(action.level, 1));
          // Nothing else is lost: every heading still prints, at its new place.
          const titles = (h: string) => heads(h).map((x) => x.replace(/^[\d.]+ /, '')).sort();
          { const a = titles(after), z = titles(base); const lost = z.filter((x) => !a.includes(x)); const extra = a.filter((x) => !z.includes(x)); expect({ lost, extra, n: a.length - z.length }, `${id} ${JSON.stringify(action)} keeps every heading`).toEqual({ lost: [], extra: [], n: 0 }); }
        }
      }
    }
    if (refusedOther.length) console.log(key, 'refused:', refusedOther.join(' | '));
    if (refusedMajors.length) console.log(key, 'majors kept in place:', [...new Set(refusedMajors)].join(' '));
    // A major is refused only when making it movable would change print by itself.
    for (const id of refusedMajors) {
      const u = unlockTemplateSection(input, id, mk) as Unlocked;
      expect(print(withState(b, u)), id).not.toBe(base);
    }
  });
});

describe('VTMS (CP VMS): the sections VERT could not move', () => {
  it('5.0 Sensor Placement: ↑ makes it Section 4, L2 puts it under Section 4 with its sections one level down', async () => {
    const b = await printBook(PRINT_CASES['cp-vms-omm']);
    const up = click(b, 's5', { kind: 'move', dir: -1 });
    if (!up || 'refused' in up) throw new Error('expected a move: ' + JSON.stringify(up));
    const h = heads(print(withState(b, up)));
    expect(h).toContain('4 Sensor Placement (per Pump Assembly)');
    const l2 = click(b, 's5', { kind: 'level', level: 2 });
    if (!l2 || 'refused' in l2) throw new Error('expected a level change: ' + JSON.stringify(l2));
    const h2 = heads(print(withState(b, l2)));
    expect(h2.find((x) => x.endsWith('Sensor Placement (per Pump Assembly)'))).toMatch(/^4\.\d+ /);
  });

  it('a level-3 section: ↑ ↓ L1 L2 L4 all act in one click', async () => {
    const b = await printBook(PRINT_CASES['cp-vms-omm']);
    const input = inputOf(b);
    const l3 = input.tpl.fixed.filter(([, l]) => l === 3);
    expect(l3.length).toBeGreaterThan(1);
    const id = l3[1][0];
    for (const action of ACTIONS.filter((a) => !(a.kind === 'level' && a.level === 3))) {
      const r = click(b, id, action);
      expect(r && !('refused' in r), `${id} ${JSON.stringify(action)}: ${JSON.stringify(r && 'refused' in r ? r : '')}`).toBe(true);
    }
  });
});
