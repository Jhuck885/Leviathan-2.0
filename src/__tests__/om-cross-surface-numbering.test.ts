/**
 * Cross-surface section numbering: after add / delete / move / rename, every surface
 * that shows a section number (subgroup header bar, nav, TOC, print, cross-refs)
 * matches the TOC. Includes a hidden-L2 densify case (Cortex: hide 1.5+1.6 → Warranty
 * header must be 1.5, never template 1.7).
 *
 * Fails on main pre-#155: OmBuilderCanvas rendered raw sub.label ("1.7 Warranty…")
 * while TOC densified to 1.5. Fails on main #155: leaf gray bars used parentSlotId-only
 * lookup (fallback to template num) so Temporary Storage stayed 1.6 after deleting 1.5
 * while TOC/nav/print showed 1.5. Pins resolveParentNum + displaySubGroupLabel. Also pins search/spell entries
 * (buildSectionTextEntries) to the same densify map — reserved parents must not keep
 * the raw template key after mid-fixed hide.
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
  resolveParentNum,
  isHidden,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover } from '@/lib/om-front-matter';
import { listXrefTargets, type XrefModel } from '@/lib/om-xref';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { displaySubGroupLabel } from '@/lib/om-subgroup-label';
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
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import { searchParentHeadings } from '@/lib/om-section-search';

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
  {
    name: 'RO',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'ro-template',
    },
  },
  {
    name: 'WSP',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    },
  },
  {
    name: 'PCN',
    ctx: {
      documentNumber: 'MCI-PCN-9999997-OMM-REV0',
      projectType: 'PCN',
      docType: 'OMM',
    },
  },
  {
    name: 'ENG',
    ctx: {
      documentNumber: 'MCI-ENG-9999997-OMM-REV0',
      projectType: 'ENG',
      docType: 'OMM',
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
    resolveParentNum(templateNum, tpl.fixed, densOverrides);

  const headerBars: { key: string; label: string; leadingNum: string; title: string }[] = [];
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
      const titleOnly = label.replace(/^\d+(?:\.\d+)*(?:\s*[–—−-]\s*\d+(?:\.\d+)*)?\s+/, '').trim();
      headerBars.push({ key: sub.key, label, leadingNum: leading, title: titleOnly });
    }
  }

  // Search/spell entries (OmNavPane + OmDocToolsBar) — same densify rule as bars.
  // Keys from searchParentHeadings (prod); titles from tpl.parentHeadings when present.
  const searchParents = searchParentHeadings(tpl.fixed, tpl.sectionGroups);
  const parentHeadings = Object.fromEntries(
    Object.keys(searchParents).map((k) => [k, (tpl.parentHeadings || {})[k] || searchParents[k]])
  );
  const searchEntries = buildSectionTextEntries({
    fixed: tpl.fixed,
    fields,
    customSections: densified.customSections,
    sectionOverrides: densOverrides,
    parentHeadings,
  });

  return { tpl, toc, nav, print, densOverrides, headerBars, densified, searchEntries };
}

function tocNums(toc: { num: string }[]): Set<string> {
  return new Set(toc.map((e) => norm(e.num)));
}


/**
 * Every gray bar's densified number must agree with the TOC.
 * - Leaf / single-section bars: exact densified number AND title match (catches
 *   stale "1.6 Temporary Storage" when TOC has Temporary Storage at 1.5).
 * - Range bars: leading densified num ∈ TOC.
 * - Major chapter bars (key N.0): leading densified num ∈ TOC. Template sub.label
 *   titles often collide with a child leaf (e.g. bar "5.0 Trouble Shooting Guide"
 *   vs TOC major "5 Troubleshooting" + leaf "5.1 Trouble Shooting Guide"), so
 *   title match is not required for majors — only the densified chapter number.
 */
function assertBarsMatchToc(
  headerBars: { key: string; label: string; leadingNum: string; title: string }[],
  toc: { num: string; title: string }[],
  label: string
) {
  for (const h of headerBars) {
    if (!h.leadingNum) continue;
    const isRange = /[–—−-]/.test(h.label);
    // Template major keys are '5' (or '5.0'); displayed leading may be '5.0'.
    const isMajor = /^\d+(\.0)?$/.test(h.key);
    if (isRange || isMajor) {
      expect(
        toc.some((e) => norm(e.num) === norm(h.leadingNum)),
        `${label}: ${isMajor ? 'major' : 'range'} bar "${h.label}" leading ${h.leadingNum} not on TOC`
      ).toBe(true);
      continue;
    }
    const titleLc = h.title.trim().toLowerCase();
    const candidates = toc.filter((e) => e.title.trim().toLowerCase() === titleLc);
    expect(
      candidates.length,
      `${label}: bar "${h.label}" title "${h.title}" not on TOC`
    ).toBeGreaterThan(0);
    const hit = candidates.find((e) => norm(e.num) === norm(h.leadingNum));
    expect(
      hit,
      `${label}: bar "${h.label}" — TOC has "${h.title}" at ${candidates
        .map((c) => c.num)
        .join(',')} but bar shows ${h.leadingNum}`
    ).toBeTruthy();
  }
}

/**
 * Search/spell entries (useSectionSearchEntries → OmNavPane / OmDocToolsBar) must
 * agree with TOC the same way gray bars do. Catches reserved-parent rows that still
 * pushed sectionNum: raw template key (SEARCH_STALE: parent 1.7 after hide 1.5 while
 * TOC Warranty is 1.6). Fails on main for those parent entries.
 */
function assertSearchEntriesMatchToc(
  searchEntries: { key: string; sectionNum: string; title: string }[],
  toc: { num: string; title: string }[],
  label: string
) {
  const tocSet = new Set(toc.map((e) => norm(e.num)));
  for (const e of searchEntries) {
    const n = String(e.sectionNum || '').trim();
    if (!n || n === 'Cover' || n === 'Rev') continue;
    if (!/^\d/.test(n)) continue;
    // Parent/reserved rows often use the template key as title ("1.7") when sourced
    // from searchParentHeadings — match by densified number ∈ TOC, and when the title
    // is a real heading string, require num+title identity like leaf bars.
    const titleLc = e.title.trim().toLowerCase();
    const titleIsRawNum = titleLc === n.toLowerCase() || /^\d+(\.\d+)*$/.test(titleLc);
    if (titleIsRawNum) {
      expect(
        tocSet.has(norm(n)),
        `${label}: search entry ${e.key} sectionNum=${n} (raw-title) not on TOC`
      ).toBe(true);
      continue;
    }
    const candidates = toc.filter((t) => t.title.trim().toLowerCase() === titleLc);
    if (!candidates.length) {
      // Title may be a field title that TOC shortens — still require densified num ∈ TOC.
      expect(
        tocSet.has(norm(n)),
        `${label}: search entry ${e.key} "${e.title}" sectionNum=${n} not on TOC`
      ).toBe(true);
      continue;
    }
    const hit = candidates.find((t) => norm(t.num) === norm(n));
    expect(
      hit,
      `${label}: search "${e.title}" — TOC at ${candidates.map((c) => c.num).join(',')} but search shows ${n}`
    ).toBeTruthy();
  }
}

describe('source contract: canvas never renders raw sub.label', () => {
  it('OmBuilderCanvas uses displaySubGroupLabel + the shared display map (no parentSlotId bar path)', () => {
    const src = readFileSync(join(ROOT, 'components/OmBuilderCanvas.tsx'), 'utf8');
    expect(src).toContain("from '@/lib/om-subgroup-label'");
    expect(src).toContain('displaySubGroupLabel(');
    expect(src).toContain('displayDensifiedFromState(');
    expect(src).toContain('shownNumOf(');
    expect(src).not.toMatch(/\{\s*sub\.label\s*\}/);
    // Deleted path: gray bars must not resolve via parentSlotId(...) alone.
    expect(src).not.toMatch(/resolveSectionNum\(\s*parentSlotId\s*\(/);
  });

  it('search/spell entries densify parent + id-derived nums (no raw template sectionNum)', () => {
    const src = readFileSync(join(ROOT, 'components/om-builder-section-entries.ts'), 'utf8');
    expect(src).toContain('resolveParentNum');
    expect(src).toContain('resolveSectionNum');
    // Deleted path: parent-heading rows must not push sectionNum: num (raw template key).
    expect(src).not.toMatch(/parentHeadings[\s\S]*?sectionNum:\s*num\b/);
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


describe('mid fixed delete densifies EVERY gray bar (why #155 missed Temporary Storage)', () => {
  /**
   * #155's om-cross-surface-numbering test missed the prod finding because:
   * 1) The Warranty densify case hid BOTH 1.5 and 1.6, so the Temporary Storage bar
   *    was gone and never asserted.
   * 2) The mutation suite only deleted CUSTOMS, never a mid FIXED template section alone.
   * 3) Header checks were leadingNum ∈ tocNums — stale "1.6 Temporary Storage" still
   *    matched Warranty's densified TOC number 1.6, so it passed without a title match.
   *
   * This suite deletes one mid fixed L2 (keep the next leaf visible), then requires
   * every gray bar to match TOC by number AND title, in every template. Also covers add.
   */
  for (const b of BUILDERS) {
    it(`${b.name}: hide mid fixed L2 → every bar/nav/print agrees with TOC; add then delete custom keeps agreement`, () => {
      const tpl = selectOmTemplate(b.ctx as never);
      // Prefer a mid depth-2 fixed whose template num is itself a leaf subgroup key
      // (FB/PS: 1.5 Receiving) so the next leaf (Temporary Storage) stays visible.
      // Prefer hiding template 1.5 (Receiving) when present — leaves Temporary Storage
      // visible so a stale leaf bar (1.6) is observable against TOC 1.5.
      const receiving = tpl.fixed.find(([, , n]) => n === '1.5');
      let hideTarget: string[] = [];
      if (receiving) {
        hideTarget = [receiving[0]];
      } else {
        const leafSubs = tpl.sectionGroups
          .flatMap((g) => g.subs)
          .filter((s) =>
            s.fields.some(([id]) => {
              const f = tpl.fixed.find(([fid]) => fid === id);
              return !!f && f[2] === s.key;
            })
          );
        const midLeaf =
          leafSubs.find((s) => {
            const parts = s.key.split('.').map(Number);
            return parts.length === 2 && parts[1] >= 2 && parts[1] <= 6;
          }) || leafSubs[0];
        expect(midLeaf, `${b.name} must have a leaf subgroup to hide`).toBeTruthy();
        hideTarget = midLeaf!.fields
          .filter(([id]) => {
            const f = tpl.fixed.find(([fid]) => fid === id);
            return !!f && f[2] === midLeaf!.key;
          })
          .map(([id]) => id)
          .slice(0, 1);
        if (!hideTarget.length) {
          const l2s = tpl.fixed.filter(([, lvl, n]) => lvl === 2 && String(n).includes('.'));
          const mid = l2s[Math.min(1, Math.max(0, l2s.length - 1))];
          if (mid) hideTarget = [mid[0]];
        }
      }
      expect(hideTarget.length).toBeGreaterThan(0);

      let st = applyHide(tpl, emptySt(), hideTarget);
      let surfaces = surfacesFor(b, st);
      assertBarsMatchToc(surfaces.headerBars, surfaces.toc, `${b.name} after hide ${hideTarget.join(',')}`);
      assertSearchEntriesMatchToc(surfaces.searchEntries, surfaces.toc, `${b.name} search after hide ${hideTarget.join(',')}`);

      const tocSet = tocNums(surfaces.toc);
      for (const t of surfaces.nav) {
        expect(tocSet.has(norm(t.num)), `nav ${t.num} ${t.title}`).toBe(true);
      }
      const navSet = new Set(surfaces.nav.map((t) => norm(t.num)));
      for (const p of surfaces.print) {
        if (!navSet.has(norm(p.num))) continue;
        expect(tocSet.has(norm(p.num)), `print ${p.num} ${p.title}`).toBe(true);
      }

      // FB/PS smoking gun: Temporary Storage bar must equal TOC, not stale template.
      const tempBar = surfaces.headerBars.find((h) => /Temporary Storage/i.test(h.label));
      const tempToc = surfaces.toc.find((e) => /Temporary Storage/i.test(e.title));
      if (tempBar && tempToc) {
        expect(norm(tempBar.leadingNum)).toBe(norm(tempToc.num));
        expect(tempBar.label).toContain(tempToc.title);
      }

      // Add a custom L2, assert again; delete it, assert again.
      st = applyAdd(tpl, st, {
        major: 1,
        contextNum: '1',
        level: 2,
        title: 'Bar densify probe',
      });
      surfaces = surfacesFor(b, st);
      assertBarsMatchToc(surfaces.headerBars, surfaces.toc, `${b.name} after add`);
      assertSearchEntriesMatchToc(surfaces.searchEntries, surfaces.toc, `${b.name} search after add`);

      const doomed = Object.values(st.customs)
        .flat()
        .find((s) => !s.box && s.title === 'Bar densify probe');
      if (doomed) {
        const maj = parseInt(String(doomed.sectionNum).split('.')[0], 10) || 1;
        st = applyDelete(tpl, st, maj, doomed.id);
        surfaces = surfacesFor(b, st);
        assertBarsMatchToc(surfaces.headerBars, surfaces.toc, `${b.name} after delete custom`);
        assertSearchEntriesMatchToc(surfaces.searchEntries, surfaces.toc, `${b.name} search after delete custom`);
      }
    });
  }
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

      const { toc, nav, print, headerBars, densified, searchEntries } = surfacesFor(b, st);
      const tocSet = tocNums(toc);

      for (const t of nav) {
        expect(tocSet.has(norm(t.num)), `nav ${t.num} ${t.title} missing from TOC`).toBe(true);
      }
      const navSet = new Set(nav.map((t) => norm(t.num)));
      for (const p of print) {
        if (!navSet.has(norm(p.num))) continue; // print-only pack rows (pre-existing)
        expect(tocSet.has(norm(p.num)), `print ${p.num} ${p.title} missing from TOC`).toBe(true);
      }
      assertBarsMatchToc(headerBars, toc, `${b.name} after mutations`);
      assertSearchEntriesMatchToc(searchEntries, toc, `${b.name} search after mutations`);
      for (const h of headerBars) {
        if (!h.leadingNum) continue;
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
