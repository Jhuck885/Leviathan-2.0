// Check reads what prints: the revision page, titles and title overrides (headings and contents),
// the job details, and the body. ABC is flagged only in the phrases the templates seed, XYZ and
// SET-LINK only as whole words, and a cross-reference to a hidden section blocks.
import { describe, expect, it } from 'vitest';
import { checkBook, checkPasses, type CheckableBook } from '@/lib/om-issue-check';
import { selectOmTemplate } from '@/lib/om-template-select';
import { loadRoTemplate, roTemplateDraft } from '@/lib/om-ro-template';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';

const N = 'MCI\u2013TRT-9999997\u2013E2E GATE3P\u2013PLANT\u2013OMM\u2013REV0.1';
const tpl = selectOmTemplate('TRT', {});
const [A, B] = tpl.fixed.filter(([, level]) => level >= 2).map(([id]) => id);
const ctx = { documentNumber: N, projectType: 'TRT', client: 'Acme Water', description: 'RO plant', projectNumber: '9999997' };
const clean = (over: Partial<CheckableBook> = {}): CheckableBook => ({
  ctx,
  fields: { [A]: 'Flow is 120 GPM at 60 PSI.' },
  customSections: {},
  mediaMap: {},
  cover: { bannerTitle: 'OPERATIONS & MAINTENANCE MANUAL', systemSpecs: '120 GPM @ 60 PSI' },
  sectionOverrides: {},
  revisionRows: [],
  ...over,
});
// Loaded per test, so each test reports on its own against a build without the module.
const placeholders = () => import('@/lib/om-template-placeholders');
const phrases = () => placeholders().then((m) => m.seededAbcPhrases(), () => undefined);
const run = async (b: CheckableBook) => checkBook(b, { abcPhrases: await phrases() });
const tokensAt = (f: Awaited<ReturnType<typeof run>>, target: string) => f.filter((x) => x.target === target).map((x) => x.token).sort();

describe('Check: ABC, XYZ and SET-LINK', () => {
  it('does not flag ABC used as a word', async () => {
    const f = await run(clean({ fields: { [A]: 'Check the ABC rotation. Keep an ABC extinguisher nearby.' } }));
    expect(f).toEqual([]);
  });

  it('flags the ABC phrase the RO Template seeds, even after the other value is filled in', async () => {
    const f = await run(clean({ cover: { bannerTitle: 'O&M', systemSpecs: '500 GPM @ABC PSI' } }));
    expect(f).toEqual([expect.objectContaining({ kind: 'placeholder', target: 'cover', token: 'ABC', count: 1, blocking: true })]);
  });

  it('reads the ABC phrases from the RO and WET template sources', async () => {
    const { abcPhrasesIn, seededAbcPhrases, wetTemplateTexts } = await placeholders();
    const phrases = await seededAbcPhrases();
    expect(phrases).toContain('@ABC PSI');
    const texts = await wetTemplateTexts();
    phrases.forEach((p) => expect(texts.some((t) => t.includes(p))).toBe(true));
    expect(abcPhrasesIn(['Rated XYZ GPM @ABC PSI', 'ABC'])).toEqual(['@ABC PSI']);
  });

  it('flags XYZ and SET-LINK only as whole words', async () => {
    expect(await run(clean({ fields: { [A]: 'The XYZZY valve and SET-LINKS list.' } }))).toEqual([]);
    expect(tokensAt(await run(clean({ fields: { [A]: 'XYZ GPM, see https://SET-LINK-x' } })), A)).toEqual(['SET-LINK', 'XYZ']);
  });
});

describe('Check: text that prints outside the section bodies', () => {
  it('flags a placeholder in a revision row', async () => {
    const rows = [{ issue: 'IFR', revision: '0.1', date: '10.26.2026', revisedSections: 'ALL', description: 'Issued for XX review' }];
    const f = await run(clean({ revisionRows: rows }));
    expect(f).toEqual([expect.objectContaining({ kind: 'placeholder', target: 'revision', token: 'XX' })]);
  });

  it('keeps the default revision row a fresh book prints clean, and reads it', async () => {
    const snap = await loadRoTemplate();
    const fresh = roTemplateDraft(N, ctx, snap) as CheckableBook;
    expect(fresh.revisionRows ?? []).toEqual([]);
    const f = await run(fresh);
    expect(f.filter((x) => x.target === 'revision')).toEqual([]);
    // The default row prints the revision label, so a placeholder there is read.
    const labelled = await run(clean({ ctx: { ...ctx, revisionLabel: 'Draft XX' } }));
    expect(labelled).toEqual([expect.objectContaining({ target: 'revision', token: 'XX' })]);
  });

  it('flags a placeholder in a title override, in the heading and the table of contents', async () => {
    const f = await run(clean({ sectionOverrides: { titles: { [B]: 'Pumps XX' } } }));
    expect(f.map((x) => `${x.target}:${x.token}`).sort()).toEqual([`${B}:XX`, 'toc:XX']);
  });

  it('flags a placeholder in a template section title', async () => {
    const t = selectOmTemplate('TRT', {}).fixed.find(([id]) => id === B);
    expect(t).toBeTruthy();
    const f = await run(clean({ sectionOverrides: { titles: { [B]: `${t![3]} XXX` } } }));
    expect(tokensAt(f, B)).toEqual(['XXX']);
  });

  it('flags a placeholder in the job details that print on the cover', async () => {
    const f = await run(clean({ ctx: { ...ctx, description: 'Plant XX' } }));
    expect(f.map((x) => `${x.target}:${x.where}:${x.token}`)).toEqual(
      expect.arrayContaining(['context:Description:XX', 'cover:Cover:XX'])
    );
    const c = await run(clean({ ctx: { ...ctx, client: 'XXX Water' } }));
    expect(c).toEqual(expect.arrayContaining([expect.objectContaining({ target: 'context', where: 'Client', token: 'XXX' })]));
  });
});

describe('Check: cross-references', () => {
  it('blocks on a cross-reference to a hidden section', async () => {
    const f = await run(clean({ fields: { [A]: `See {xref:${B}}.` }, sectionOverrides: { hidden: [B] } }));
    expect(f).toEqual([expect.objectContaining({ kind: 'xref', target: A, blocking: true })]);
    expect(checkPasses(f)).toBe(false);
    expect(checkPasses(await run(clean({ fields: { [A]: `See {xref:${B}}.` } })))).toBe(true);
    // As the builder saves it: the overrides ride in ctx.
    const saved = await run(clean({ ctx: { ...ctx, sectionOverrides: { hidden: [B] } }, sectionOverrides: undefined, fields: { [A]: `See {xref:${B}}.` } }));
    expect(saved).toEqual([expect.objectContaining({ kind: 'xref', target: A, blocking: true })]);
  });
});

describe('Check: cross-references in intros', () => {
  it('blocks on a cross-reference to a hidden section in a parent section intro', async () => {
    const parentNum = Object.keys(tpl.parentHeadings).find((n) => tpl.fixed.some(([id, , num]) => id !== B && num.startsWith(n + '.')))!;
    const P = fieldIdFromSectionNum(parentNum);
    const f = await run(clean({ fields: { [A]: 'Flow is 120 GPM.', [P]: `Intro. See {xref:${B}}.` }, sectionOverrides: { hidden: [B] } }));
    expect(f).toEqual([expect.objectContaining({ kind: 'xref', target: P, blocking: true })]);
    // Named by the heading it prints under, not by its field id.
    expect(f[0].where).toMatch(new RegExp(`^Section [\\d.]+ ${tpl.parentHeadings[parentNum]}$`));
  });
});

describe('Check: what print prints, as print prints it', () => {
  it('blocks on a cross-reference in a custom section listed as hidden, since it still prints', async () => {
    const major = A.replace(/^s/, '').split('_')[0];
    const custom = { id: 'c9', sectionNum: `${major}.9`, title: 'Extra', content: `See {xref:${B}}.`, level: 2, insertAfter: A };
    const f = await run(clean({ customSections: { [major]: [custom] }, sectionOverrides: { hidden: [B, 'c9'] } }));
    expect(f).toEqual([expect.objectContaining({ kind: 'xref', target: 'c9', blocking: true })]);
  });

  it('flags a placeholder split by formatting, as it reads on the page', async () => {
    const f = await run(clean({ fields: { [A]: 'Flow is 120 GPM at **@ABC** PSI. Set to X**X** now.' } }));
    expect(tokensAt(f, A)).toEqual(['ABC', 'XX']);
  });

  it('reads an image caption once: the alt text repeats it but does not print', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const mediaMap = { [A]: { images: [{ id: 'img1', dataUrl: png, caption: 'Pump XX', widthPercent: 50 }] } };
    const f = await run(clean({ mediaMap } as Partial<CheckableBook>));
    expect(f).toEqual([expect.objectContaining({ kind: 'placeholder', target: A, token: 'XX', count: 1 })]);
  });

  it('names an intro by its section number and title when its heading is not found, never by its id', async () => {
    const mod: Record<string, unknown> = await import('@/lib/om-issue-check');
    const introLabel = mod.introLabel as (id: string, printed: { target: string; where: string }[], h: Record<string, string>, o: object) => string;
    expect(typeof introLabel).toBe('function');
    const parentNum = Object.keys(tpl.parentHeadings)[0];
    const P = fieldIdFromSectionNum(parentNum);
    expect(introLabel(P, [], tpl.parentHeadings, {})).toBe(`Section ${parentNum} ${tpl.parentHeadings[parentNum]}`);
    expect(introLabel(P, [{ target: `parent:${parentNum}`, where: 'Section 9.9 Shown' }], tpl.parentHeadings, {})).toBe('Section 9.9 Shown');
    expect(introLabel('s7', [], {}, {})).toBe('Section 7 introduction');
  });
});

describe('Check: fresh RO Template book', () => {
  it('counts every placeholder that prints and passes once they are filled', async () => {
    const snap = await loadRoTemplate();
    const fresh = roTemplateDraft(N, ctx, snap) as CheckableBook;
    const f = await run(fresh);
    const total = (tok: string) => f.filter((x) => x.token === tok).reduce((n, x) => n + (x.count || 0), 0);
    expect([total('XX'), total('XXX'), total('XYZ'), total('ABC'), total('SET-LINK')]).toEqual([83, 63, 1, 1, 2]);
    expect(f.every((x) => x.blocking)).toBe(true);
    const filled = JSON.parse(
      JSON.stringify(fresh).replace(/\bX{2,3}\b/g, '12').replace(/\bXYZ\b/g, '120').replace(/@ABC PSI/g, '@60 PSI').replace(/SET-LINK/g, 'motorcontrols.com')
    ) as CheckableBook;
    expect(await run(filled)).toEqual([]);
  });
});
