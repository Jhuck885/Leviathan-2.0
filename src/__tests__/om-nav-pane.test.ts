import { describe, expect, it } from 'vitest';
import {
  NAV_PANE_FLAG_KEY,
  OM_NAV_PANE_ENABLED,
  ancestorsOf,
  buildHeadingTree,
  canvasKeyFor,
  clampNavWidth,
  currentHeadingId,
  headingLabel,
  hitHeading,
  hitsInDocumentOrder,
  navPaneFlagOn,
  navPaneInitiallyOpen,
  navPaneMode,
  parentIds,
  splitSnippet,
  stepResult,
  treeKey,
  visibleRows,
} from '@/lib/om-nav-pane';
import { listXrefTargets, type XrefTarget } from '@/lib/om-xref';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import type { SectionSearchHit } from '@/lib/om-section-text';

const t = (id: string, num: string, title: string, level: number): XrefTarget => ({ id, num, title, level }) as XrefTarget;
const targets = [
  t('s1', '1', 'Introduction', 1),
  t('s1_1', '1.1', 'Scope', 2),
  t('s1_2', '1.2', 'Safety', 2),
  t('s1_2_1', '1.2.1', 'Lockout', 3),
  t('s2', '2', 'Equipment', 1),
  t('s2_1', '2.1', 'MMF Filter Tanks', 2),
];

const store = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe('feature flag', () => {
  it('is off by default', () => {
    expect(OM_NAV_PANE_ENABLED).toBe(false);
    expect(navPaneFlagOn(false, store(), '')).toBe(false);
    expect(navPaneFlagOn(false, null)).toBe(false);
  });
  it('turns on from the code constant or a remembered ?navpane=1, and ?navpane=0 turns the browser override off', () => {
    expect(navPaneFlagOn(true, store(), '')).toBe(true);
    const s = store();
    expect(navPaneFlagOn(false, s, '?navpane=1')).toBe(true);
    expect(s.m.get(NAV_PANE_FLAG_KEY)).toBe('1');
    expect(navPaneFlagOn(false, s, '')).toBe(true);
    expect(navPaneFlagOn(true, s, '?navpane=0')).toBe(false);
    expect(s.m.has(NAV_PANE_FLAG_KEY)).toBe(false);
    expect(navPaneFlagOn(false, s, '')).toBe(false);
  });
});

describe('layout', () => {
  it('docks at 1024 and up, overlays at 768-1023, drawers on phones', () => {
    expect(navPaneMode(1280)).toBe('docked');
    expect(navPaneMode(1024)).toBe('docked');
    expect(navPaneMode(1023)).toBe('overlay');
    expect(navPaneMode(768)).toBe('overlay');
    expect(navPaneMode(390)).toBe('drawer');
  });
  it('opens by default at 1280, closed below, remembered choice wins when docked, never on load below 1024', () => {
    expect(navPaneInitiallyOpen(1280, null)).toBe(true);
    expect(navPaneInitiallyOpen(1100, null)).toBe(false);
    expect(navPaneInitiallyOpen(1280, '0')).toBe(false);
    expect(navPaneInitiallyOpen(1100, '1')).toBe(true);
    expect(navPaneInitiallyOpen(900, '1')).toBe(false);
    expect(navPaneInitiallyOpen(390, '1')).toBe(false);
  });
  it('keeps the width between 240 and 400', () => {
    expect(clampNavWidth(100)).toBe(240);
    expect(clampNavWidth(999)).toBe(400);
    expect(clampNavWidth(301.4)).toBe(301);
    expect(clampNavWidth(NaN)).toBe(280);
  });
});

describe('heading tree', () => {
  it('nests by level and labels rows with the document numbering', () => {
    const tree = buildHeadingTree(targets);
    expect(tree.map((n) => n.label)).toEqual(['1.0 Introduction', '2.0 Equipment']);
    expect(tree[0].children.map((n) => n.label)).toEqual(['1.1 Scope', '1.2 Safety']);
    expect(tree[0].children[1].children[0]).toMatchObject({ label: '1.2.1 Lockout', parentId: 's1_2' });
    expect(tree[1].children[0].label).toBe('2.1 MMF Filter Tanks');
    expect(headingLabel({ num: '2.1.2', title: '' })).toBe('2.1.2');
    expect(parentIds(tree)).toEqual(['s1', 's1_2', 's2']);
    expect(ancestorsOf(tree, 's1_2_1')).toEqual(['s1_2', 's1']);
  });

  it('lists the visible rows and hides the children of collapsed rows', () => {
    const tree = buildHeadingTree(targets);
    expect(visibleRows(tree, new Set()).map((r) => [r.node.id, r.depth])).toEqual([
      ['s1', 0],
      ['s1_1', 1],
      ['s1_2', 1],
      ['s1_2_1', 2],
      ['s2', 0],
      ['s2_1', 1],
    ]);
    expect(visibleRows(tree, new Set(['s1'])).map((r) => r.node.id)).toEqual(['s1', 's2', 's2_1']);
  });

  it('builds from a real template outline without hidden sections', () => {
    const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
    const model = { fixed: tpl.fixed, customSections: {}, overrides: emptySectionOverrides(), parentHeadings: tpl.parentHeadings };
    const all = listXrefTargets(model);
    const tree = buildHeadingTree(all);
    expect(visibleRows(tree, new Set()).length).toBe(all.length);
    expect(tree.every((n) => n.level === 1)).toBe(true);
    const hide = all.find((x) => x.level === 2)!;
    const hidden = listXrefTargets({ ...model, overrides: { ...emptySectionOverrides(), hidden: [hide.id] } });
    expect(visibleRows(buildHeadingTree(hidden), new Set()).some((r) => r.node.id === hide.id)).toBe(false);
  });

  it('handles tree keys', () => {
    const tree = buildHeadingTree(targets);
    const none = new Set<string>();
    const rows = visibleRows(tree, none);
    expect(treeKey('ArrowDown', rows, 's1', none)).toEqual({ focus: 's1_1' });
    expect(treeKey('ArrowUp', rows, 's1_1', none)).toEqual({ focus: 's1' });
    expect(treeKey('ArrowUp', rows, 's1', none)).toBeNull();
    expect(treeKey('End', rows, 's1', none)).toEqual({ focus: 's2_1' });
    expect(treeKey('Home', rows, 's2_1', none)).toEqual({ focus: 's1' });
    expect(treeKey('ArrowRight', rows, 's1', none)).toEqual({ focus: 's1_1' });
    expect(treeKey('ArrowLeft', rows, 's1', none)).toEqual({ collapse: 's1' });
    expect(treeKey('ArrowLeft', rows, 's1_2_1', none)).toEqual({ focus: 's1_2' });
    expect(treeKey('ArrowRight', rows, 's1_1', none)).toBeNull();
    expect(treeKey('Enter', rows, 's2_1', none)).toEqual({ go: 's2_1' });
    const folded = new Set(['s1']);
    expect(treeKey('ArrowRight', visibleRows(tree, folded), 's1', folded)).toEqual({ expand: 's1' });
    expect(treeKey('ArrowDown', visibleRows(tree, folded), 's1', folded)).toEqual({ focus: 's2' });
  });

  it('maps rows to canvas blocks and picks the section in view', () => {
    expect(canvasKeyFor('s2_1')).toBe('s2_1');
    expect(canvasKeyFor('parent:1.3')).toBe('s1_3');
    const tops: Record<string, number | null> = { s1: -400, s1_1: -50, s1_2: 300, s2: null };
    const top = (id: string) => (id in tops ? tops[id] : null);
    expect(currentHeadingId(['s1', 's1_1', 's1_2', 's2'], top, 128)).toBe('s1_1');
    expect(currentHeadingId(['s1_2'], top, 128)).toBe('s1_2');
    expect(currentHeadingId(['s2'], top, 128)).toBeNull();
  });
});

const hit = (key: string, sectionNum: string, title: string, snippet = ''): SectionSearchHit =>
  ({ key, major: parseInt(sectionNum, 10) || 0, sectionNum, title, level: 2, where: 'body', snippet, matchStart: 0, matchLength: 0 }) as SectionSearchHit;

describe('results', () => {
  it('orders hits like the document: cover, revision history, then section numbers', () => {
    const hits = [hit('s10_1', '10.1', 'Ten'), hit('rev', 'Rev', 'Revision History'), hit('s2_1', '2.1', 'A'), hit('cover', 'Cover', 'Cover'), hit('s2_1', '2.1', 'B'), hit('s1', '1', 'One')];
    hits[1].key = 'revision';
    expect(hitsInDocumentOrder(hits).map((h) => `${h.key}:${h.title}`)).toEqual([
      'cover:Cover',
      'revision:Revision History',
      's1:One',
      's2_1:A',
      's2_1:B',
      's10_1:Ten',
    ]);
  });

  it('labels a hit with its section and bolds the match in the snippet', () => {
    expect(hitHeading(hit('s2_1_6', '2.1.6', 'Media'))).toBe('2.1.6 Media');
    expect(hitHeading(hit('s2', '2.1', '2.1'))).toBe('2.1');
    expect(splitSnippet('…the media bed filters', 'MEDIA')).toEqual({ before: '…the ', match: 'media', after: ' bed filters' });
    expect(splitSnippet('no match here', 'pump')).toEqual({ before: 'no match here', match: '', after: '' });
    expect(splitSnippet('pump a pump b pump', 'pump').before).toBe('pump a ');
  });

  it('steps through results and wraps', () => {
    expect(stepResult(0, 3, 1)).toBe(1);
    expect(stepResult(2, 3, 1)).toBe(0);
    expect(stepResult(0, 3, -1)).toBe(2);
    expect(stepResult(0, 0, 1)).toBe(0);
  });
});
