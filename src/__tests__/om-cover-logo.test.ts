// Cover logo: a per-book upload with Replace / Remove, in every builder, through one shared path.
// No upload (or after Remove) prints the brand default byte for byte; the size % applies to both.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PDFDocument } from 'pdf-lib';
import { OmCoverPanel } from '@/components/OmCoverPanel';
import { brandLogoDataUrl } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, newCover, renderCoverPageHtml, type OmCoverData } from '@/lib/om-front-matter';
import { coverLogoSrc, withCoverLogo, withoutCoverLogo } from '@/lib/om-cover-logo';
import { sanitizeBookImages } from '@/lib/om-media';
import { mergeCoverRecords } from '@/lib/om-draft-merge';
import { persistableDraftFingerprint } from '@/lib/om-persist-baseline';
import { draftHasPayload } from '@/lib/om-builder-model';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const ctx = (projectType: string) => ({
  documentNumber: `MCI-${projectType}-9999997-OMM-REV0`,
  projectType,
  projectNumber: '9999997',
  client: 'Test Client',
  description: 'Cover logo',
  docType: 'OMM',
});

/** The cover's logo <img> tag only. */
function logoTag(html: string): string {
  const m = /<div class="om-cover-logo"[^>]*>(<img [^>]*\/>)<\/div>/.exec(html);
  if (!m) throw new Error('no cover logo');
  return m[1];
}

const TYPES = ['PS', 'FB', 'CP', 'TRT', 'ENG'];

describe('cover logo: no upload is the brand default, unchanged', () => {
  it('a new or empty cover carries no logo key, so opening a book adds nothing', () => {
    expect('logoDataUrl' in emptyCover()).toBe(false);
    expect('logoDataUrl' in newCover()).toBe(false);
  });

  it.each(TYPES)('%s: no upload prints the brand logo', (t) => {
    const c = ctx(t);
    const tag = logoTag(renderCoverPageHtml(c, emptyCover()));
    expect(tag).toContain(`src="${brandLogoDataUrl(brandProjectType(c))}"`);
  });

  it.each(TYPES)('%s: a cleared upload prints exactly what no upload prints', (t) => {
    const c = ctx(t);
    const none = renderCoverPageHtml(c, emptyCover());
    expect(renderCoverPageHtml(c, { ...emptyCover(), logoDataUrl: '' })).toBe(none);
    expect(renderCoverPageHtml(c, withoutCoverLogo(withCoverLogo(emptyCover(), PNG)))).toBe(none);
  });
});

describe('cover logo: an upload prints at the size %', () => {
  it.each(TYPES)('%s: upload replaces the brand logo', (t) => {
    const c = ctx(t);
    const tag = logoTag(renderCoverPageHtml(c, withCoverLogo(emptyCover(), PNG)));
    expect(tag).toContain(`src="${PNG}"`);
    expect(tag).not.toContain(brandLogoDataUrl(brandProjectType(c)));
  });

  it.each([20, 35, 48, 75, 90])('size %i%% applies to the uploaded logo and the default alike', (pct) => {
    const c = ctx('FB');
    const up = logoTag(renderCoverPageHtml(c, { ...withCoverLogo(emptyCover(), PNG), logoWidthPercent: pct }));
    const def = logoTag(renderCoverPageHtml(c, { ...emptyCover(), logoWidthPercent: pct }));
    expect(up).toContain(`width:${pct}%;`);
    expect(def).toContain(`width:${pct}%;`);
    // Same tag apart from the source: one sizing path for both.
    expect(up.replace(`src="${PNG}"`, 'src=""')).toBe(def.replace(/src="[^"]*"/, 'src=""'));
  });

  it('size % is kept through Replace and Remove', () => {
    const sized = { ...emptyCover(), logoWidthPercent: 33 };
    expect(withCoverLogo(sized, PNG).logoWidthPercent).toBe(33);
    expect(withoutCoverLogo(withCoverLogo(sized, PNG)).logoWidthPercent).toBe(33);
  });

  it('a stored logo that cannot be shown prints the stand-in, never a script source', () => {
    const html = renderCoverPageHtml(ctx('FB'), { ...emptyCover(), logoDataUrl: 'javascript:alert(1)' });
    expect(html).not.toContain('javascript:');
    expect(html).toContain('Image could not be displayed');
  });

  it('coverLogoSrc says which logo the cover shows', () => {
    expect(coverLogoSrc(emptyCover(), 'FB')).toEqual({ src: brandLogoDataUrl('FB'), uploaded: false, broken: false });
    expect(coverLogoSrc(withCoverLogo(emptyCover(), PNG), 'FB')).toEqual({ src: PNG, uploaded: true, broken: false });
  });
});

describe('cover logo: Remove goes back to the brand default', () => {
  it('Remove stores an empty upload (so a merge with an older copy cannot bring it back)', () => {
    const removed = withoutCoverLogo(withCoverLogo(emptyCover(), PNG));
    expect(removed.logoDataUrl).toBe('');
    const older = withCoverLogo(emptyCover(), PNG) as unknown as Record<string, unknown>;
    const merged = mergeCoverRecords(removed as unknown as Record<string, unknown>, older);
    expect(merged?.logoDataUrl).toBe('');
  });
});

describe('cover logo: save and reload', () => {
  it('the upload survives the save sanitiser and a JSON round trip', () => {
    const cover = { ...withCoverLogo(emptyCover(), PNG), logoWidthPercent: 62 };
    const saved = JSON.parse(JSON.stringify(sanitizeBookImages({ cover }))) as { cover: OmCoverData };
    expect(saved.cover.logoDataUrl).toBe(PNG);
    expect(saved.cover.logoWidthPercent).toBe(62);
    expect(renderCoverPageHtml(ctx('FB'), saved.cover)).toBe(renderCoverPageHtml(ctx('FB'), cover));
  });

  it('the save sanitiser drops a logo that is not an upload image', () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
    const out = sanitizeBookImages({ cover: { ...emptyCover(), logoDataUrl: svg } }) as { cover: OmCoverData };
    expect(out.cover.logoDataUrl).toBe('');
  });

  it('a book without a logo key fingerprints the same as before (no AutoSave on open)', () => {
    const slice = {
      fields: {},
      customSections: {},
      mediaMap: {},
      revisionRows: [],
      sectionOverrides: { numbers: {} },
    } as never as Parameters<typeof persistableDraftFingerprint>[0];
    const a = persistableDraftFingerprint({ ...slice, cover: emptyCover() } as never);
    const b = persistableDraftFingerprint({ ...slice, cover: withCoverLogo(emptyCover(), PNG) } as never);
    expect(a).not.toBe(b);
    expect(persistableDraftFingerprint({ ...slice, cover: emptyCover() } as never)).toBe(a);
  });

  it('an uploaded logo counts as book content', () => {
    expect(draftHasPayload({ cover: withCoverLogo(emptyCover(), PNG) } as never)).toBe(true);
  });

  it('text PDF: an uploaded logo is embedded and the cover stays one page', async () => {
    const html = renderCoverPageHtml(ctx('FB'), { ...withCoverLogo(emptyCover(), PNG), logoWidthPercent: 30 });
    const bytes = await writeOmPdfBytes(html, 'CoverLogo', { loadSymbolFont: () => Promise.resolve(null) });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
  });
});

describe('cover logo: parity across every builder and template', () => {
  it.each(Object.keys(PRINT_CASES))('%s: upload prints on the cover; none prints the default', async (key) => {
    const book = await printBook(PRINT_CASES[key]);
    const def = brandLogoDataUrl(brandProjectType(book.ctx as never));
    const plain = buildOmDocumentHtml(book as never);
    expect(logoTag(plain)).toContain(`src="${def}"`);
    const up = buildOmDocumentHtml({ ...book, cover: { ...withCoverLogo(book.cover, PNG), logoWidthPercent: 40 } } as never);
    const tag = logoTag(up);
    expect(tag).toContain(`src="${PNG}"`);
    expect(tag).toContain('width:40%;');
  });
});

describe('cover logo: builder control', () => {
  const panel = (cover: OmCoverData, readOnly = false) =>
    renderToStaticMarkup(
      createElement(OmCoverPanel, {
        cover,
        onCoverChange: () => {},
        revisionRows: [],
        onRevisionChange: () => {},
        documentNumber: 'MCI-FB-9999997-OMM-REV0',
        projectType: 'FB',
        readOnly,
      })
    );

  it('no upload: shows the default logo, Replace Logo, no Remove, and the size %', () => {
    const html = panel(emptyCover());
    expect(html).toContain(`src="${brandLogoDataUrl('FB')}"`);
    expect(html).toContain('Replace Logo');
    expect(html).not.toContain('data-testid="cover-logo-remove"');
    expect(html).toContain('data-testid="cover-logo-size"');
  });

  it('upload: shows the upload, Replace Logo, Remove and the size %', () => {
    const html = panel({ ...withCoverLogo(emptyCover(), PNG), logoWidthPercent: 35 });
    expect(html).toContain(`src="${PNG}"`);
    expect(html).toContain('Replace Logo');
    expect(html).toContain('data-testid="cover-logo-remove"');
    expect(html).toMatch(/data-testid="cover-logo-size"[^>]*value="35"|value="35"[^>]*data-testid="cover-logo-size"/);
  });

  it('read-only: no Replace or Remove', () => {
    const html = panel(withCoverLogo(emptyCover(), PNG), true);
    expect(html).not.toContain('Replace Logo');
    expect(html).not.toContain('data-testid="cover-logo-remove"');
  });
});
