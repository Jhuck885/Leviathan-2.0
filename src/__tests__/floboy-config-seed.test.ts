import { describe, expect, it } from 'vitest';
import { registerOmContext } from '@/lib/om-register-launch';
import { DEFAULT_PS_TEMPLATE_ID } from '@/lib/om-ps-templates';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { coverJobTitle } from '@/lib/om-cover-title';
import { selectOmTemplate } from '@/lib/om-template-select';
import { FLOBOY_LOGO_PATH, brandLogoDataUrl } from '@/lib/brand-logos';
import type { DocumentRegisterEntry } from '@/domain/types';

function row(over: Partial<DocumentRegisterEntry> = {}): DocumentRegisterEntry {
  return {
    id: '1',
    documentNumber: 'MCI-FB-9999997-TEST-OMM-REV0',
    baseKey: 'FB|9999997|OMM',
    projectType: 'FB',
    projectTypeName: 'FloBoy',
    projectNumber: '9999997',
    client: 'Test',
    description: 'FloBoy seed',
    category: 'om',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionType: 'final',
    revisionLabel: 'REV0',
    status: 'Current',
    createdAt: '2026-10-28T00:00:00.000Z',
    ...over,
  } as DocumentRegisterEntry;
}

describe('FloBoy config seed (PR1)', () => {
  it('register launch FB gets DEFAULT_PS_TEMPLATE_ID', () => {
    const ctx = registerOmContext(row());
    expect(ctx.psTemplateId).toBe(DEFAULT_PS_TEMPLATE_ID);
    expect(ctx.projectType).toBe('FB');
    expect(ctx.wetTemplateId).toBeUndefined();
  });

  it('PS / CP / TRT register launch unchanged', () => {
    expect(registerOmContext(row({ projectType: 'PS', documentNumber: 'MCI-PS-1-OMM-REV0' })).psTemplateId).toBe(
      DEFAULT_PS_TEMPLATE_ID
    );
    expect(registerOmContext(row({ projectType: 'CP', documentNumber: 'MCI-CP-1-OMM-REV0' })).psTemplateId).toBeTruthy();
    expect(registerOmContext(row({ projectType: 'TRT', documentNumber: 'MCI-TRT-1-OMM-REV0' })).psTemplateId).toBeUndefined();
    expect(registerOmContext(row({ projectType: 'TRT', documentNumber: 'MCI-TRT-1-OMM-REV0' })).wetTemplateId).toBeTruthy();
  });

  it('FB initialOmFields match PS stock with FloBoy branding, not Flowtronex', () => {
    const fb = initialOmFields({
      projectType: 'FB',
      psTemplateId: DEFAULT_PS_TEMPLATE_ID,
      description: '',
      client: '',
    });
    const ps = initialOmFields({
      projectType: 'PS',
      psTemplateId: DEFAULT_PS_TEMPLATE_ID,
      description: '',
      client: '',
    });
    expect(String(fb.s1_1 || '').trim().length).toBeGreaterThan(40);
    expect(fb.s1_1).toContain('FloBoy');
    expect(fb.s1_1).not.toContain('Flowtronex');
    expect(fb.s1_1).toContain('FloBoy system');
    expect(fb.s1_1).not.toMatch(/Master Pump Control \(MPC\)/);
    // PS still says Flowtronex
    expect(ps.s1_1).toContain('Flowtronex');
    expect(ps.s1_1).not.toContain('FloBoy');
    // Same field keys
    expect(Object.keys(fb).sort()).toEqual(Object.keys(ps).sort());
    // Disclaimer swapped
    expect(fb.s1_2).toContain('FloBoy');
    expect(fb.s1_2).not.toContain('Flowtronex');
    expect(ps.s1_2).toContain('Flowtronex');
  });

  it('FB initialOmMedia gets overview and standard tables like PS', () => {
    const fb = initialOmMedia('FB', null, false, DEFAULT_PS_TEMPLATE_ID);
    const ps = initialOmMedia('PS', null, false, DEFAULT_PS_TEMPLATE_ID);
    expect((fb.s1_4?.tables || []).length).toBeGreaterThan(0);
    expect((ps.s1_4?.tables || []).length).toBeGreaterThan(0);
    const fbTitles = Object.values(fb)
      .flatMap((m) => (m?.tables || []).map((t) => t.title || ''))
      .filter(Boolean)
      .sort();
    const psTitles = Object.values(ps)
      .flatMap((m) => (m?.tables || []).map((t) => t.title || ''))
      .filter(Boolean)
      .sort();
    expect(fbTitles).toEqual(psTitles);
  });

  it('cover title is FloBoy-branded; PS title unchanged', () => {
    expect(coverJobTitle({ projectType: 'FB' })).toBe('FloBoy Standard Turf System');
    expect(coverJobTitle({ projectType: 'PS' })).toBe('FTX Standard Turf MPC System');
    expect(coverJobTitle({ projectType: 'FB', description: 'Custom Site' })).toBe('Custom Site');
  });

  it('Pump Station section titles stay identical to PS TOC', () => {
    const fbTpl = selectOmTemplate('FB', { psTemplateId: DEFAULT_PS_TEMPLATE_ID });
    const psTpl = selectOmTemplate('PS', { psTemplateId: DEFAULT_PS_TEMPLATE_ID });
    const fbTitles = fbTpl.fixed.map(([, , , title]) => title);
    const psTitles = psTpl.fixed.map(([, , , title]) => title);
    expect(fbTitles).toEqual(psTitles);
    expect(fbTitles.some((t) => /Pump Station/i.test(t))).toBe(true);
  });

  it('logo slot path is ready; runtime still uses wordmark until PNG lands', () => {
    expect(FLOBOY_LOGO_PATH).toBe('/branding/MCI_FLOBOY_Primary_Logo.png');
    const url = brandLogoDataUrl('FB');
    expect(url.startsWith('data:image/svg+xml')).toBe(true);
    expect(url).toContain('FloBoy');
  });

  it('new FB book seeds FloBoy body text and keeps Pump Station titles', () => {
    const fb = initialOmFields({
      projectType: 'FB',
      psTemplateId: DEFAULT_PS_TEMPLATE_ID,
      description: '',
      client: '',
    });
    expect(fb.s1_1).toContain('FloBoy');
    expect(fb.s1_1).not.toContain('Flowtronex');
    expect(fb.s1_2).toContain('FloBoy');
    expect(fb.s1_2).not.toContain('Flowtronex');
    const titles = selectOmTemplate('FB', { psTemplateId: DEFAULT_PS_TEMPLATE_ID }).fixed.map(([, , , title]) => title);
    expect(titles.some((t) => /Pump Station/i.test(t))).toBe(true);
  });

  it('saved FB draft with Flowtronex reopens unchanged (brand swap is seed-only)', () => {
    const intentional =
      'Custom note referencing Flowtronex equipment for this site. MCI Flowtronex spare kits listed below.';
    const reopened = initialOmFields(
      {
        projectType: 'FB',
        psTemplateId: DEFAULT_PS_TEMPLATE_ID,
        description: 'Saved Job',
        client: 'Saved Client',
      },
      {
        s1_1: intentional,
        s1_2: 'Keep Flowtronex wording in the disclaimer field.',
        s2_1: 'Install per Flowtronex guidance.',
      }
    );
    expect(reopened.s1_1).toBe(intentional);
    expect(reopened.s1_1).toContain('Flowtronex');
    expect(reopened.s1_1).not.toContain('FloBoy');
    expect(reopened.s1_2).toBe('Keep Flowtronex wording in the disclaimer field.');
    expect(reopened.s1_2).toContain('Flowtronex');
    expect(reopened.s2_1).toBe('Install per Flowtronex guidance.');
  });

  it('empty draft object still gets FloBoy stock seed (new book)', () => {
    const fb = initialOmFields(
      {
        projectType: 'FB',
        psTemplateId: DEFAULT_PS_TEMPLATE_ID,
        description: '',
        client: '',
      },
      {}
    );
    expect(fb.s1_1).toContain('FloBoy');
    expect(fb.s1_1).not.toContain('Flowtronex');
  });

  it('sparse FB draft: omitted keys resolve to FloBoy-sanitized stock', () => {
    const sparse = initialOmFields(
      {
        projectType: 'FB',
        psTemplateId: DEFAULT_PS_TEMPLATE_ID,
        description: 'Sparse Job',
        client: 'Sparse Client',
      },
      {
        // only one key saved — others come from stock
        s2_1: 'Author note about Flowtronex spare parts on this job.',
      }
    );
    expect(sparse.s2_1).toBe('Author note about Flowtronex spare parts on this job.');
    expect(sparse.s2_1).toContain('Flowtronex');
    expect(sparse.s2_1).not.toContain('FloBoy');
    // omitted stock keys must be FloBoy, not leftover Flowtronex
    expect(String(sparse.s1_1 || '').trim().length).toBeGreaterThan(40);
    expect(sparse.s1_1).toContain('FloBoy');
    expect(sparse.s1_1).not.toContain('Flowtronex');
    expect(sparse.s1_2).toContain('FloBoy');
    expect(sparse.s1_2).not.toContain('Flowtronex');
  });

  it("sparse FB draft: explicitly saved Flowtronex stays untouched", () => {
    const intentional = 'Keep saying Flowtronex here on purpose.';
    const sparse = initialOmFields(
      {
        projectType: 'FB',
        psTemplateId: DEFAULT_PS_TEMPLATE_ID,
        description: '',
        client: '',
      },
      {
        s1_1: intentional,
      }
    );
    expect(sparse.s1_1).toBe(intentional);
    expect(sparse.s1_1).toContain('Flowtronex');
    expect(sparse.s1_1).not.toContain('FloBoy');
    // sibling omitted key still FloBoy
    expect(sparse.s1_2).toContain('FloBoy');
    expect(sparse.s1_2).not.toContain('Flowtronex');
  });
});
