// @vitest-environment jsdom
// The running header shows the logo the cover shows, in every builder: the book's own upload when
// it has one, otherwise the brand default (WET keeps its header cut of the same mark). Books with
// no upload print their headers exactly as before.
import { describe, expect, it } from 'vitest';
import { brandHeaderLogoDataUrl } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, pageHeaderHtml, renderCoverPageHtml, renderRevisionPageHtml, renderTocPageStart, type OmCoverData } from '@/lib/om-front-matter';
import { coverLogoSrc, withCoverLogo } from '@/lib/om-cover-logo';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { bookLogos, publicPng } from './fixtures/one-logo';

const UPLOAD = {
  floboy: publicPng('/branding/MCI_FLOBOY_Primary_Logo.png'),
  flowtronex: publicPng('/branding/MCI_FLOWTRONEX_Primary_Logo.png'),
  mci: publicPng('/branding/MCI_Primary_Red_Logo.png'),
  wet: publicPng('/branding/WET_Primary_Logo_2026.png'),
};
type Upload = keyof typeof UPLOAD;

const ctx = (projectType: string) => ({
  documentNumber: `MCI-${projectType}-9999997-OMM-REV0`,
  projectType,
  projectNumber: '9999997',
  client: 'Test Client',
  description: 'Header logo',
  docType: 'OMM',
});

/** Cover src, and the header srcs of the revision page, TOC and a body page. */
function logosFor(c: ReturnType<typeof ctx>, cover: OmCoverData) {
  const coverLogos = bookLogos(renderCoverPageHtml(c, cover)).cover;
  const headers = [
    ...bookLogos(renderRevisionPageHtml(c, [], cover)).headers,
    ...bookLogos(renderTocPageStart(c.projectType, '', c.documentNumber, null, null, cover)).headers,
    ...bookLogos(pageHeaderHtml(c.projectType, c.documentNumber, null, null, cover)).headers,
  ];
  return { coverLogos, headers };
}

const DIVISIONS = ['CP', 'PS', 'FB', 'TRT', 'ENG'];

describe('header logo = cover logo, every division', () => {
  it.each(DIVISIONS)('%s with no upload: the brand header, exactly as before', (t) => {
    const c = ctx(t);
    const { coverLogos, headers } = logosFor(c, emptyCover());
    expect(coverLogos).toEqual([coverLogoSrc(emptyCover(), brandProjectType(c)).src]);
    expect(headers).toEqual(Array(3).fill(brandHeaderLogoDataUrl(brandProjectType(c))));
    expect(pageHeaderHtml(t, c.documentNumber, null, null, emptyCover())).toBe(pageHeaderHtml(t, c.documentNumber));
    expect(pageHeaderHtml(t, c.documentNumber, null, null, { logoDataUrl: '' })).toBe(pageHeaderHtml(t, c.documentNumber));
  });

  it.each(DIVISIONS.flatMap((t) => (Object.keys(UPLOAD) as Upload[]).map((u) => [t, u] as const)))(
    '%s with a %s upload: every header shows the cover upload',
    (t, u) => {
      const { coverLogos, headers } = logosFor(ctx(t), withCoverLogo(emptyCover(), UPLOAD[u]));
      expect(coverLogos).toEqual([UPLOAD[u]]);
      expect(headers).toEqual(Array(3).fill(UPLOAD[u]));
    }
  );

  it('the reported case: a FloBoy book branded Flowtronex, with the FloBoy logo uploaded', () => {
    const c = { ...ctx('PS'), documentNumber: 'FB-CTX-9999997-OMM-REV0.1' };
    const { coverLogos, headers } = logosFor(c, withCoverLogo(emptyCover(), UPLOAD.floboy));
    expect(coverLogos).toEqual([UPLOAD.floboy]);
    expect(headers).toEqual(Array(3).fill(UPLOAD.floboy));
    expect(headers).not.toContain(brandHeaderLogoDataUrl('PS'));
  });

  it('an upload is contained in the same 34px header box', () => {
    expect(pageHeaderHtml('PS', 'MCI-PS-9999997-OMM-REV0', null, null, withCoverLogo(emptyCover(), UPLOAD.floboy))).toContain(
      'height:34px;width:auto;max-width:40%;object-fit:contain;'
    );
  });

  it('a stored logo that cannot be shown prints no header logo rather than a different one', () => {
    const cover = withCoverLogo(emptyCover(), 'javascript:alert(1)');
    const h = pageHeaderHtml('PS', 'MCI-PS-9999997-OMM-REV0', null, null, cover);
    expect(h).not.toContain('<img');
    expect(h).not.toContain('javascript:');
  });
});

describe('header logo = cover logo, every builder and template (print HTML)', () => {
  it.each(Object.keys(PRINT_CASES))('%s', async (key) => {
    const book = await printBook(PRINT_CASES[key]);
    const def = bookLogos(buildOmDocumentHtml(book as never));
    expect(new Set(def.headers)).toEqual(new Set([brandHeaderLogoDataUrl(brandProjectType(book.ctx))]));
    const up = bookLogos(buildOmDocumentHtml({ ...book, cover: withCoverLogo(book.cover, UPLOAD.floboy) } as never));
    expect(up.cover).toEqual([UPLOAD.floboy]);
    expect(up.headers.length).toBeGreaterThanOrEqual(2);
    expect(new Set(up.headers)).toEqual(new Set([UPLOAD.floboy]));
  });
});
