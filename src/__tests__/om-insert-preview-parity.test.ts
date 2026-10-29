// @vitest-environment node
// Invariant: the number the insert box previews MUST equal insertCustomAfter().newSectionNum.
// Both come from previewInsertSectionNum / insertCustomAfter (single planner).
import { describe, expect, it } from 'vitest';
import {
  insertCustomAfter,
  previewInsertSectionNum,
  moveCustomSibling,
  canMoveCustomSibling,
  displaySectionNum,
} from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import { reflowSectionNumbers } from '@/lib/om-section-numbering';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { SectionLevel } from '@/lib/om-template';

type Builder = { name: string; projectType: string; opts?: Parameters<typeof getOmTemplate>[1] };

const BUILDERS: Builder[] = [
  { name: 'PS/FloBoy', projectType: 'PS', opts: { psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0', docType: 'OMM' } },
  { name: 'WET/TRT', projectType: 'TRT', opts: { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' } },
  { name: 'WSP', projectType: 'PS', opts: { wspTemplateId: 'wsp-endurance', documentNumber: 'MCI-PS-9999997-WSP-REV0', docType: 'WSP' } },
  { name: 'FTX', projectType: 'PS', opts: { psTemplateId: 'ftx-standard', documentNumber: 'MCI-PS-9999997-OMM-REV0', docType: 'OMM' } },
  { name: 'MCI/CP', projectType: 'CP', opts: { psTemplateId: 'cp-vms-omm', documentNumber: 'MCI-CP-9999997-OMM-REV0', docType: 'OMM' } },
];

function tplOf(b: Builder) {
  return getOmTemplate(b.projectType, b.opts);
}

function majorNums(tpl: ReturnType<typeof getOmTemplate>, numbers: Record<string, string>, hidden: string[]): string[] {
  return tpl.fixed
    .filter(([id, lvl]) => lvl === 1 && /^s\d+$/.test(id) && !hidden.includes(id))
    .map(([id, , num]) => (numbers[id] || '').trim() || num)
    .sort((a, b) => Number(a) - Number(b));
}

function insert(
  tpl: ReturnType<typeof getOmTemplate>,
  customs: CustomSection[],
  numbers: Record<string, string>,
  hidden: string[],
  contextNum: string,
  level: SectionLevel,
  title: string
) {
  const major = Number(String(contextNum).split('.')[0]) || 1;
  return insertCustomAfter({
    major,
    contextNum,
    level,
    title,
    content: 'Body of ' + title,
    fixed: tpl.fixed,
    customs,
    numberOverrides: numbers,
    hiddenIds: hidden,
  });
}

describe('preview === insert result (single planner)', () => {
  for (const b of BUILDERS) {
    describe(b.name, () => {
      const tpl = tplOf(b);
      const majors = majorNums(tpl, {}, []);

      it('L1 after first major lands at 2 and shifts the rest', () => {
        const after = majors[0];
        const preview = previewInsertSectionNum({
          major: Number(after),
          contextNum: after,
          level: 1,
          fixed: tpl.fixed,
          customs: [],
          numberOverrides: {},
          hiddenIds: [],
        });
        const r = insert(tpl, [], {}, [], after, 1, 'TECHNICAL SPECIFICATIONS');
        expect(preview).toBe(r.newSectionNum);
        expect(r.newSectionNum).toBe('2');
        // Former major 2 is now shown as 3.
        const s2 = tpl.fixed.find(([id, lvl, num]) => lvl === 1 && num === '2' && /^s\d+$/.test(id));
        if (s2) expect((r.numberOverrides[s2[0]] || '').trim() || s2[2]).toBe('3');
      });

      it('L1 after last major appends as the next packed major', () => {
        const after = majors[majors.length - 1];
        const preview = previewInsertSectionNum({
          major: Number(after),
          contextNum: after,
          level: 1,
          fixed: tpl.fixed,
          customs: [],
          numberOverrides: {},
          hiddenIds: [],
        });
        const r = insert(tpl, [], {}, [], after, 1, 'Appendix major');
        expect(preview).toBe(r.newSectionNum);
        // Dense resequence: gaps in the template (e.g. WSP missing 7) mean this is
        // majors.length+1, which may be less than Number(after)+1.
        expect(Number(r.newSectionNum)).toBe(majors.length + 1);
        expect(Number(r.newSectionNum)).toBeGreaterThanOrEqual(Number(after));
      });

      it('property: every level × many positions (incl. hidden + existing customs)', () => {
        // Seed: one L2 custom under first major, one L1 custom after last (will be shifted).
        let customs: CustomSection[] = [];
        let numbers: Record<string, string> = {};
        const hidden: string[] = [];

        const seedL2 = insert(tpl, customs, numbers, hidden, majors[0], 2, 'Seed L2');
        customs = seedL2.customs;
        numbers = seedL2.numberOverrides;

        const last = majorNums(tpl, numbers, hidden).slice(-1)[0];
        const seedL1 = insert(tpl, customs, numbers, hidden, last, 1, 'Seed L1');
        customs = seedL1.customs;
        numbers = seedL1.numberOverrides;

        // Hide a middle major when there are enough.
        if (majors.length >= 4) {
          const mid = Number(majors[2]);
          const hid = mergeHidden(hidden, idsForMajor(tpl.fixed, mid));
          const flowed = reflowSectionNumbers(tpl.fixed, customs, numbers, hid);
          customs = flowed.customs;
          numbers = flowed.numberOverrides;
          hidden.push(...hid.filter((id) => !hidden.includes(id)));
        }

        const shownMajors = majorNums(tpl, numbers, hidden);
        const customL2 = customs.find((s) => s.title === 'Seed L2');
        const positions: { context: string; level: SectionLevel }[] = [];

        for (const m of shownMajors) {
          positions.push({ context: m, level: 1 });
          positions.push({ context: m, level: 2 });
        }
        // After last (again), and under the seeded L2 if present.
        positions.push({ context: shownMajors[shownMajors.length - 1], level: 1 });
        if (customL2) {
          positions.push({ context: customL2.sectionNum, level: 2 });
          positions.push({ context: customL2.sectionNum, level: 3 });
        }
        // Mid-book subsection if template has one under shown major 1.
        const sub = tpl.fixed.find(([, lvl, num]) => lvl === 2 && num.startsWith(shownMajors[0] + '.'));
        if (sub) {
          const shown = (numbers[sub[0]] || '').trim() || sub[2];
          positions.push({ context: shown, level: 2 });
          positions.push({ context: shown, level: 3 });
        }

        for (const { context, level } of positions) {
          const preview = previewInsertSectionNum({
            major: Number(String(context).split('.')[0]) || 1,
            contextNum: context,
            level,
            fixed: tpl.fixed,
            customs,
            numberOverrides: numbers,
            hiddenIds: hidden,
          });
          const r = insert(tpl, customs, numbers, hidden, context, level, `P-${level}-${context}`);
          expect(preview, `${b.name} L${level} after ${context}`).toBe(r.newSectionNum);
          expect(r.refused, `${b.name} L${level} after ${context} refused`).toBeFalsy();
          expect(r.newSectionNum.length).toBeGreaterThan(0);
        }
      });

      it('L1 ↑ from end can walk a custom major into slot 2 among template majors', () => {
        const after = majors[majors.length - 1];
        const r = insert(tpl, [], {}, [], after, 1, 'Walk me');
        expect(Number(r.newSectionNum)).toBe(majors.length + 1);
        const id = r.customs.find((c) => c.title === 'Walk me')!.id;
        expect(
          canMoveCustomSibling({
            id,
            dir: -1,
            fixed: tpl.fixed,
            customs: r.customs,
            numberOverrides: r.numberOverrides,
            hiddenIds: [],
          })
        ).toBe(true);

        let customs = r.customs;
        let numbers = r.numberOverrides;
        // Walk up until we land at 2 (after template major 1).
        for (let i = 0; i < 40; i++) {
          const cur = customs.find((c) => c.id === id)!.sectionNum;
          if (cur === '2') break;
          const moved = moveCustomSibling({
            id,
            dir: -1,
            fixed: tpl.fixed,
            customs,
            numberOverrides: numbers,
            hiddenIds: [],
          });
          expect(moved, `stuck at ${cur}`).not.toBeNull();
          customs = moved!.customs;
          numbers = moved!.numberOverrides;
        }
        expect(customs.find((c) => c.id === id)!.sectionNum).toBe('2');
      });
    });
  }
});

describe('L1 intercalate content travels with renumbered major', () => {
  it('PS: insert after 1 → custom is 2; former s2 body stays under shown 3', () => {
    const tpl = tplOf(BUILDERS[0]);
    const r = insert(tpl, [], {}, [], '1', 1, 'TECHNICAL SPECIFICATIONS');
    expect(r.newSectionNum).toBe('2');
    const buckets = zipCustomSections({}, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    });
    expect(Object.keys(buckets).map(Number).sort((a, b) => a - b)).toContain(2);
    const s2 = tpl.fixed.find(([id, , num]) => id === 's2' || (num === '2' && /^s\d+$/.test(id)));
    expect(s2).toBeTruthy();
    const shown = (r.numberOverrides[s2![0]] || '').trim() || s2![2];
    expect(shown.replace(/\.0$/, '')).toBe('3');
    expect(displaySectionNum(shown).replace(/\.0$/, '')).toBe('3');
  });
});
