// Check (gate step 4): the saved book is checked for empty job details, the TITLE banner,
// placeholders and broken cross-references; hidden sections do not count.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { checkBook, sameSaveStamp, SAVE_FIRST_MESSAGE, type CheckableBook } from '@/lib/om-issue-check';
import { selectOmTemplate } from '@/lib/om-template-select';
import { loadRoTemplate, roTemplateDraft } from '@/lib/om-ro-template';
import { OmCheckPanel, requestCheck } from '@/components/OmCheckPanel';

const N = 'MCI\u2013TRT-9999997\u2013E2E GATE3\u2013PLANT\u2013OMM\u2013REV0.1';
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
  ...over,
});
const kinds = (b: CheckableBook) => checkBook(b).map((f) => `${f.kind}:${f.target}:${f.token ?? f.where}`);

describe('checkBook', () => {
  it('passes a filled-in book with zero findings', () => {
    expect(checkBook(clean())).toEqual([]);
  });

  it.each(['XX', 'XXX', 'XYZ', 'SET-LINK'])('finds the placeholder %s', (tok) => {
    const f = checkBook(clean({ fields: { [A]: `Pump rated ${tok} units.` } }));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: 'placeholder', target: A, token: tok, count: 1 });
    expect(f[0].excerpt).toContain(tok);
  });

  it('finds placeholders in custom sections, tables, captions, alerts, cover text and link targets', () => {
    const custom = { id: 'c1', sectionNum: '2.9', title: 'Valve XX', content: 'See [factory](https://SET-LINK-x)', level: 3, insertAfter: A };
    const f = kinds(
      clean({
        customSections: { 2: [custom] },
        mediaMap: {
          [A]: { tables: [{ title: 'Specs', headers: ['Item'], rows: [['XXX psi']] }], images: [{ caption: 'Tag XX' }], alerts: [{ message: 'XYZ' }] },
        },
        cover: { bannerTitle: 'O&M', systemSpecs: 'XYZ GPM @ABC PSI' },
      })
    );
    expect(f).toEqual(
      expect.arrayContaining([
        'placeholder:c1:XX', 'placeholder:c1:SET-LINK',
        `placeholder:${A}:XXX`, `placeholder:${A}:XX`, `placeholder:${A}:XYZ`,
        'placeholder:cover:XYZ',
      ])
    );
  });

  it('does not flag longer words or editor markers', () => {
    expect(checkBook(clean({ fields: { [A]: '{color:#ABCDEF}XXXX ABCD AXX{/color} TEXT' } }))).toEqual([]);
  });

  it('ignores a hidden section and its tables, but not a visible one with the same text', () => {
    const book = clean({
      fields: { [A]: 'Rated XX', [B]: 'Rated XX' },
      mediaMap: { [A]: { tables: [{ title: 'T', headers: [], rows: [['XXX']] }] } },
      sectionOverrides: { hidden: [A] },
    });
    expect(kinds(book)).toEqual([`placeholder:${B}:XX`]);
  });

  it('reads a custom section listed as hidden, since print still prints it (only template sections hide)', () => {
    const custom = { id: 'c2', sectionNum: '2.9', title: 'XX', content: 'XXX', level: 3, insertAfter: A };
    const f = checkBook(clean({ customSections: { 2: [custom] }, sectionOverrides: { hidden: ['c2'] } }));
    expect(f.filter((x) => x.target === 'c2').map((x) => x.token).sort()).toEqual(['XX', 'XXX']);
  });

  it.each([['client', 'Client'], ['description', 'Description'], ['projectNumber', 'Project number']])(
    'needs %s',
    (key, label) => {
      const f = checkBook(clean({ ctx: { ...ctx, [key]: '   ' } }));
      expect(f).toEqual([expect.objectContaining({ kind: 'required', target: 'context', where: label })]);
    }
  );

  it.each([undefined, '', 'TITLE', 'title'])('flags the cover banner %j', (bannerTitle) => {
    const f = checkBook(clean({ cover: { bannerTitle } }));
    expect(f).toEqual([expect.objectContaining({ kind: 'banner', target: 'cover' })]);
  });

  it('flags a cross-reference to a deleted section and to a hidden one, not to a shown one', () => {
    expect(checkBook(clean({ fields: { [A]: `See {xref:${B}}.` } }))).toEqual([]);
    expect(kinds(clean({ fields: { [A]: 'See {xref:gone123}.' } }))).toEqual([`xref:${A}:{xref:gone123}`]);
    const hidden = checkBook(clean({ fields: { [A]: `See {xref:${B}}.` }, sectionOverrides: { hidden: [B] } }));
    expect(hidden).toEqual([expect.objectContaining({ kind: 'xref', target: A, token: `{xref:${B}}` })]);
    expect(hidden[0].message).toMatch(/hidden/);
  });

  it('a cross-reference to an added section hidden with a deleted major says it comes back on Restore; a truly deleted one keeps the old text', () => {
    const s2 = tpl.fixed.find(([id]) => id === 's2')!;
    const stash = { with: 's2', bucket: 2, section: { id: 'c17955001', sectionNum: '2.9', title: 'Site Notes A', content: 'x', level: 2, insertAfter: B } };
    const f = checkBook(clean({ fields: { [A]: 'See {xref:c17955001} and {xref:c17955099}.' }, sectionOverrides: { hidden: ['s2'], hiddenCustoms: [stash] } as never }));
    expect(f.map((x) => x.token)).toEqual(['{xref:c17955001}', '{xref:c17955099}']);
    expect(f[0].message).toBe(
      `A cross-reference points to "Site Notes A", which is hidden with the deleted Section 2.0 ${s2[3]}. Restore that section to bring it back, or remove the reference.`
    );
    expect(f[0].blocking).toBe(true);
    expect(f[1].message).toBe('A cross-reference points to a section that was deleted. Remove it or point it at another section.');
  });

  it('fails a fresh RO Template book on its XX/XXX placeholders and passes once they are filled', async () => {
    const snap = await loadRoTemplate();
    const fresh = roTemplateDraft(N, { documentNumber: N, projectType: 'TRT' }, snap) as CheckableBook;
    const f = checkBook(fresh);
    const total = (tok: string) => f.filter((x) => x.token === tok).reduce((n, x) => n + (x.count || 0), 0);
    expect(total('XX')).toBe(83);
    expect(total('XXX')).toBe(63);
    expect(total('SET-LINK')).toBe(2);
    expect(f.filter((x) => x.kind === 'required').map((x) => x.where)).toEqual(['Client', 'Description', 'Project number']);

    const filled = JSON.parse(
      JSON.stringify(fresh).replace(/\bX{2,3}\b/g, '12').replace(/XYZ/g, '120').replace(/\bABC\b/g, '60').replace(/SET-LINK/g, 'motorcontrols.com')
    ) as CheckableBook;
    filled.ctx = { ...(filled.ctx as object), client: 'Acme', description: 'RO', projectNumber: '9999997' };
    expect(checkBook(filled)).toEqual([]);
  });

  it('compares save stamps by instant', () => {
    expect(sameSaveStamp('2026-10-26T21:00:00.000Z', '2026-10-26T21:00:00Z')).toBe(true);
    expect(sameSaveStamp('2026-10-26T21:00:00.000Z', '2026-10-26T21:00:00.001Z')).toBe(false);
    expect(sameSaveStamp('', '')).toBe(false);
  });
});

describe('Check panel', () => {
  it('stops at Save Draft first when the page has unsaved changes, without asking the server', async () => {
    let called = false;
    const r = await requestCheck({ documentNumber: N, savedAt: 's', unsaved: true, fetcher: (async () => { called = true; return new Response('{}'); }) as typeof fetch });
    expect(r).toEqual({ kind: 'error', message: SAVE_FIRST_MESSAGE });
    expect(called).toBe(false);
  });

  it('sends the number and the page save, and shows the server refusal', async () => {
    let url = '';
    const r = await requestCheck({
      documentNumber: N,
      savedAt: '2026-10-26T21:00:00.000Z',
      fetcher: (async (u: string) => { url = u; return new Response(JSON.stringify({ error: SAVE_FIRST_MESSAGE, code: 'SAVE_FIRST' }), { status: 409 }); }) as unknown as typeof fetch,
    });
    const q = new URL('http://x' + url).searchParams;
    expect(q.get('n')).toBe(N);
    expect(q.get('savedAt')).toBe('2026-10-26T21:00:00.000Z');
    expect(r).toEqual({ kind: 'error', message: SAVE_FIRST_MESSAGE });
  });

  it('renders a Check button for a numbered book and a note for an unnumbered one', () => {
    const props = { savedAt: () => '', onJump: () => {} };
    expect(renderToStaticMarkup(createElement(OmCheckPanel, { ...props, documentNumber: N }))).toContain('data-testid="om-check-run"');
    const un = renderToStaticMarkup(createElement(OmCheckPanel, { ...props, documentNumber: 'UNNUMBERED-abcdefghij0123456789' }));
    expect(un).not.toContain('om-check-run');
    expect(un).toContain('numbered books only');
  });
});
