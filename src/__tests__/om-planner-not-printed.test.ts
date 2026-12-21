// @vitest-environment node
// Level change and Add section plan in the numbers the canvas shows. A Not-printed section (its text repeats a
// template section's) takes no number on the canvas, so "after 7.1" and "It becomes 7.1.1" must skip it too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { builderStateForBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit, changeLevelShownEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { levelChangeConfirmText } from '@/lib/om-change-level';
import { displayDensifiedFromState, notPrintedCustomIds } from '@/lib/om-major-headings';
import { compareSectionNums } from '@/lib/om-section-numbering';
import { getOmTemplate } from '@/lib/om-template';
import { loadedBook } from './fixtures/number-surfaces';

// Section 7 shows: MEDIA LOADING 7, then WATER CUSHION and GRAVEL INSTALL (Not printed), TURBIDEX INSTALL 7.1,
// EXTRA 7.2, LAST 7.3. Stored order counts the two Not-printed sections, so stored they are 7.1 to 7.5.
function book() {
  const d = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'number-position', 'mnt-repeated-text.json'), 'utf8'));
  d.customSections['4'].push(
    { id: 'fx-x', sectionNum: '4.4', title: 'EXTRA', content: 'Extra text that only this section has.', level: 2 },
    { id: 'fx-y', sectionNum: '4.5', title: 'LAST', content: 'Last text that only this section has.', level: 2 }
  );
  const s = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const tpl = getOmTemplate(String(s.ctx.projectType), s.ctx as never);
  const state = { tpl, customSections: s.customSections, sectionOverrides: s.sectionOverrides, fields: s.fields as Record<string, string> };
  return { ...state, notPrinted: notPrintedCustomIds(state) };
}

/** What the canvas shows for section 7's sections, in number order: "7.1 TURBIDEX INSTALL", "- WATER CUSHION" (no number). */
function canvasRows(b: ReturnType<typeof book>, customSections = b.customSections, numbers = b.sectionOverrides.numbers) {
  const d = displayDensifiedFromState({ ...b, customSections, sectionOverrides: { ...b.sectionOverrides, numbers } });
  return d.customs
    .filter((c) => /^7/.test(c.sectionNum))
    .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum))
    .map((c) => `${d.unnumbered.has(c.id) ? '-' : c.sectionNum} ${c.title}`);
}

describe('planning skips Not-printed sections like the canvas does', () => {
  it('starts as the canvas shows it', () => {
    const b = book();
    expect([...b.notPrinted].sort()).toEqual(['fx-gr', 'fx-wc']);
    expect(canvasRows(b)).toEqual(['7 MEDIA LOADING', '- WATER CUSHION', '- GRAVEL INSTALL', '7.1 TURBIDEX INSTALL', '7.2 EXTRA', '7.3 LAST']);
  });

  it('level change: the confirm text and the landing both say 7.1.1, under TURBIDEX INSTALL', () => {
    const b = book();
    const e = changeLevelShownEdit(b, { major: 7, id: 'fx-x', level: 3 });
    if (!e || 'refused' in e) throw new Error('expected an edit');
    const target = Object.values(b.customSections).flat().find((s) => s.id === 'fx-x')!;
    expect(levelChangeConfirmText(target, 3, 0, { level: e.placedLevel, num: e.placedNum })).toContain('It becomes 7.1.1.');
    const rows = canvasRows(b, zipBuilderEdit(b.customSections, e, b.tpl.fixed), e.numbers);
    expect(rows).toContain('7.1.1 EXTRA');
    expect(rows).toContain('7.1 TURBIDEX INSTALL');
    expect(rows).toContain('7.2 LAST');
  });

  it('add section after 7.1 (TURBIDEX INSTALL) lands right after it as 7.2', () => {
    const b = book();
    const e = addCustomShownEdit(b, { major: 7, contextNum: '7.1', level: 2, title: 'NEW' });
    if ('refused' in e) throw new Error(e.refused);
    expect(canvasRows(b, zipBuilderEdit(b.customSections, e, b.tpl.fixed), e.numbers)).toEqual([
      '7 MEDIA LOADING',
      '- WATER CUSHION',
      '- GRAVEL INSTALL',
      '7.1 TURBIDEX INSTALL',
      '7.2 NEW',
      '7.3 EXTRA',
      '7.4 LAST',
    ]);
  });
});
