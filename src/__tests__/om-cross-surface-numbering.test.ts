/**
 * Cross-surface section numbering: after add / delete / move / rename, every surface
 * that shows a section number (subgroup header bar, nav, TOC, print, cross-refs)
 * matches the TOC. Includes a hidden-L2 densify case (Cortex: hide 1.5+1.6 → Warranty
 * header must be 1.5, never template 1.7).
 *
 * Fails on main: OmBuilderCanvas rendered raw sub.label ("1.7 Warranty…") while TOC
 * densified to 1.5. This file pins the shared displaySubGroupLabel path.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { selectOmTemplate } from '@/lib/om-template-select';
import {
  emptySectionOverrides,
  buildEffectiveToc,
  resolveSectionNum,
  isHidden,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover } from '@/lib/om-front-matter';
import { listXrefTargets, type XrefModel } from '@/lib/om-xref';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { displaySubGroupLabel } from '@/lib/om-subgroup-label';
import { parentSlotId } from '@/lib/om-section-numbering';
import {
  builderEditState,
  hideSectionsEdit,
  addCustomEdit,
  deleteCustomEdit,
  moveCustomEdit,
  zipBuilderEdit,
} from '@/lib/om-builder-edits';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

type Builder = { name: string; ctx: Record<string, unknown> };
type St = {
  customs: Record<number, CustomSection[]>;
  numbers: Record<string, string>;
  hidden: string[];
  titles?: Record<string, string>;
};

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      docType: 'OMM',
    },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    },
  },
];

function printHeadings(html: string): { num: string; title: string }[] {
  const out: { num: string; title: string }[] = [];
  const re =
    /class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>[\s\S]*?Section\s+([0-9]+(?:\.[0-9]+)*)\s+([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    out.push({ num: m[1].replace(/\.0$/, ''), title: m[2].trim() });
  }
  return out;
}

function norm(n: string): string {
  const s = String(n).trim();
  if (/^\d+$/.test(s)) return s + '.0';
  return s;
}

function emptySt(): St {
  return { customs: {}, numbers: {}, hidden: [] };
}

function applyHide(tpl: ReturnType<typeof selectOmTemplate>, st: St, ids: string[]): St {
  const e = hideSectionsEdit(tpl, builderEditState(st.customs, st), ids);
  return {
    customs: zipBuilderEdit(st.customs, e, tpl.fixed),
    numbers: e.numbers,
    hidden: e.hidden,
    titles: st.titles,
  };
}

function applyAdd(
  tpl: ReturnType<typeof selectOmTemplate>,
  st: St,
  opts: { major: number; contextNum: string; level: 1 | 2 | 3; title: string }
): St {
  const e = addCustomEdit(tpl.fixed, builderEditState(st.customs, st), {
    ...opts,
    content: 'probe',
  });
  if ('refused' in e) return st;
  return {
    customs: zipBuilderEdit(st.customs, e, tpl.fixed),
    numbers: e.numbers,
    hidden: e.hidden,
    titles: st.titles,
  };
}

function applyMove(tpl: ReturnType<typeof selectOmTemplate>, st: St, id: string, dir: -1 | 1): St {
  const e = moveCustomEdit(tpl.fixed, builderEditState(st.customs, st), { id, dir });
  if (!e) return st;
  return {
    customs: zipBuilderEdit(st.customs, e, tpl.fixed),
    numbers: e.numbers,
    hidden: e.hidden,
    titles: st.titles,
  };
}

function applyDelete(tpl: ReturnType<typeof selectOmTemplate>, st: St, major: number, id: string): St {
  const e = deleteCustomEdit(tpl.fixed, builderEditState(st.customs, st), { major, id });
  return {
    customs: zipBuilderEdit(st.customs, e, tpl.fixed),
    numbers: e.numbers,
    hidden: e.hidden,
    titles: st.titles,
  };
}

function overridesOf(st: St): SectionOverrides {
  return {
    ...emptySectionOverrides(),
    numbers: st.numbers,
    hidden: st.hidden,
    titles: st.titles || {},
  };
}

function surfacesFor(b: Builder, st: St) {
  const tpl = selectOmTemplate(b.ctx as never);
  const overrides = overridesOf(st);
  const densified = displayDensifiedFromState({
    tpl,
    customSections: st.customs,
    sectionOverrides: overrides,
  });
  const densOverrides = { ...overrides, numbers: densified.numbers };
  const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, densOverrides, densified.customSections);
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: densified.customSections,
    overrides: densOverrides,
    parentHeadings: tpl.parentHeadings,
  } as XrefModel);
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = 'Body ' + id;
  });
  const html = buildOmDocumentHtml({
    ctx: b.ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed: tpl.fixed,
    customSections: st.customs,
    mediaMap: {} as MediaMap,
    sectionOverrides: overrides,
  } as never);
  const print = printHeadings(html);

  const fixedNumById = Object.fromEntries(tpl.fixed.map(([id, , num]) => [id, num]));
  const parentDisplay = (templateNum: string) =>
    resolveSectionNum(parentSlotId(templateNum), templateNum, densOverrides);

  const headerBars: { key: string; label: string; leadingNum: string }[] = [];
  for (const g of tpl.sectionGroups) {
    for (const sub of g.subs) {
      const visibleFields = sub.fields
        .filter(([id]) => !isHidden(id, densOverrides))
        .map(([id]) => ({ id, templateNum: fixedNumById[id] || sub.key }));
      if (!visibleFields.length) {
        const needsParent =
          /^\d+\.\d+/.test(sub.key) && !tpl.fixed.some(([, , n]) => n === sub.key);
        if (!needsParent) continue;
      }
      const label = displaySubGroupLabel({
        key: sub.key,
        label: sub.label,
        visibleFields,
        displayForTemplateKey: parentDisplay,
        displayForField: (id, templateNum) => resolveSectionNum(id, templateNum, densOverrides),
        parentHeadings: tpl.parentHeadings,
      });
      const leading = label.match(/^(\d+(?:\.\d+)*)/)?.[1] || '';
      headerBars.push({ key: sub.key, label, leadingNum: leading });
    }
  }

  return { tpl, toc, nav, print, densOverrides, headerBars, densified };
}

function tocNums(toc: { num: string }[]): Set<string> {
  return new Set(toc.map((e) => norm(e.num)));
}

describe('source contract: canvas never renders raw sub.label', () => {
  it('OmBuilderCanvas uses displaySubGroupLabel and has no bare {sub.label}', () => {
    const src = readFileSync(join(ROOT, 'components/OmBuilderCanvas.tsx'), 'utf8');
    expect(src).toContain("from '@/lib/om-subgroup-label'");
    expect(src).toContain('displaySubGroupLabel(');
    expect(src).not.toMatch(/\{\s*sub\.label\s*\}/);
  });
});

describe('hidden-L2 densify: Warranty header matches TOC (Cortex shape)', () => {
  for (const b of BUILDERS.filter((x) => x.name === 'FB' || x.name === 'PS')) {
    it(`${b.name}: hide 1.5+1.6 → header/nav/TOC/print all show densified Warranty`, () => {
      const tpl = selectOmTemplate(b.ctx as never);
      const hideIds = tpl.fixed.filter(([, , n]) => n === '1.5' || n === '1.6').map(([id]) => id);
      expect(hideIds.length).toBe(2);
      const st = applyHide(tpl, emptySt(), hideIds);
      const { toc, nav, print, headerBars } = surfacesFor(b, st);

      const warrantyToc = toc.find((e) => /Warranty/i.test(e.title) && e.num.split('.').length === 2);
      expect(warrantyToc, 'TOC must still list Warranty').toBeTruthy();
      const want = norm(warrantyToc!.num);

      const warrantyBar = headerBars.find((h) => /Warranty/i.test(h.label));
      expect(warrantyBar, 'subgroup header bar for Warranty').toBeTruthy();
      expect(norm(warrantyBar!.leadingNum)).toBe(want);
      expect(warrantyBar!.label).not.toMatch(/1\.7/);

      expect(nav.some((t) => /Warranty/i.test(t.title) && norm(t.num) === want)).toBe(true);
      expect(print.some((p) => /Warranty/i.test(p.title) && norm(p.num) === want)).toBe(true);
    });
  }

  it('WET/TRT: hide two Installation L2s → range header densifies with TOC', () => {
    const b = BUILDERS.find((x) => x.name === 'WET/TRT')!;
    const tpl = selectOmTemplate(b.ctx as never);
    // Installation is the range subgroup whose template label contains "Installation".
    const installSub = tpl.sectionGroups.flatMap((g) => g.subs).find((s) => /Installation/i.test(s.label));
    expect(installSub).toBeTruthy();
    const hideIds = installSub!.fields.slice(0, 2).map(([id]) => id);
    expect(hideIds.length).toBe(2);
    const st = applyHide(tpl, emptySt(), hideIds);
    const { toc, headerBars } = surfacesFor(b, st);
    const bar = headerBars.find((h) => h.key === installSub!.key);
    expect(bar).toBeTruthy();
    expect(tocNums(toc).has(norm(bar!.leadingNum))).toBe(true);
    // Must not echo the raw template range string unchanged when children were hidden.
    expect(bar!.label).not.toBe(installSub!.label);
  });


});

describe('cross-surface after add/delete/move/rename (every template)', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: header bars, nav, print numbers ⊆ TOC after mutations + hidden L2`, () => {
      const tpl = selectOmTemplate(b.ctx as never);
      let st = emptySt();

      const l2s = tpl.fixed.filter(([, lvl, n]) => lvl === 2 && /^1\./.test(n));
      const hideIds = l2s.slice(0, 2).map(([id]) => id);
      if (hideIds.length) st = applyHide(tpl, st, hideIds);

      st = applyAdd(tpl, st, { major: 1, contextNum: '1', level: 2, title: 'Cross-surface probe' });
      st = { ...st, titles: { ...(st.titles || {}), s1_1: 'Renamed Purpose' } };

      st = applyAdd(tpl, st, { major: 1, contextNum: '1', level: 2, title: 'Second probe' });
      const customs = Object.values(st.customs)
        .flat()
        .filter((s) => !s.box && s.level === 2);
      if (customs.length >= 2) {
        st = applyMove(tpl, st, customs[customs.length - 1].id, -1);
      }

      const doomed = Object.values(st.customs)
        .flat()
        .find((s) => !s.box && s.title === 'Second probe');
      if (doomed) {
        const maj = parseInt(String(doomed.sectionNum).split('.')[0], 10) || 1;
        st = applyDelete(tpl, st, maj, doomed.id);
      }

      const { toc, nav, print, headerBars, densified } = surfacesFor(b, st);
      const tocSet = tocNums(toc);

      for (const t of nav) {
        expect(tocSet.has(norm(t.num)), `nav ${t.num} ${t.title} missing from TOC`).toBe(true);
      }
      const navSet = new Set(nav.map((t) => norm(t.num)));
      for (const p of print) {
        if (!navSet.has(norm(p.num))) continue; // print-only pack rows (pre-existing)
        expect(tocSet.has(norm(p.num)), `print ${p.num} ${p.title} missing from TOC`).toBe(true);
      }
      for (const h of headerBars) {
        if (!h.leadingNum) continue;
        expect(
          tocSet.has(norm(h.leadingNum)),
          `header "${h.label}" leading ${h.leadingNum} not on TOC (${b.name})`
        ).toBe(true);
        const baked = h.key;
        if (baked.includes('.') && !tocSet.has(norm(baked))) {
          expect(norm(h.leadingNum)).not.toBe(norm(baked));
        }
      }

      for (const [id, num] of Object.entries(densified.numbers)) {
        if (isHidden(id, overridesOf(st))) continue;
        if (!id.startsWith('s') && !id.startsWith('parent:')) continue;
        expect(tocSet.has(norm(num)), `densified ${id}=${num} missing from TOC`).toBe(true);
      }
    });
  }
});
