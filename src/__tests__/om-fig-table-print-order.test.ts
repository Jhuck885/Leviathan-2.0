/**
 * Figure (global) and table (M-N) numbers follow PRINT order:
 * before-body first, then after-body in blockOrder when imagesJoined, else array order.
 * Caption "Figure – N" strip is render-only; open never rewrites images[]/tables[]/captions.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import {
  assignFigureNumbers,
  assignFigureNumbersByArrayOrder,
  getMedia,
  imagesInPrintOrder,
  joinAfterImagesForOrder,
  mediaMapForDraftSave,
  moveMediaBlock,
  type MediaMap,
  type SectionMedia,
} from '@/lib/om-media';
import { buildFigureMap, buildPrintTableCaptionMap } from '@/lib/om-preview-media';
import { buildTableCaptionMap, stripTableNumberPrefix, tablesInPrintOrder } from '@/lib/om-table-numbering';
import { renderFiguresHtml, renderOneFigureHtml, stripFigureNumberPrefix } from '@/lib/om-figure-html';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { persistableDraftFingerprint, persistableDraftsEqual } from '@/lib/om-persist-baseline';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream, type PDFRawStream } from 'pdf-lib';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];

const TINY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const blankCtx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0',
  projectType: 'TRT',
  projectNumber: '9999997',
  client: 'Fig order test',
  description: '9999997',
  docType: 'OMM',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

function blankManual(mediaMap: MediaMap): string {
  const tpl = getOmTemplate('TRT', {
    wetTemplateId: 'blank',
    blankDocument: true,
    documentNumber: blankCtx.documentNumber,
    docType: 'OMM',
  });
  return buildOmDocumentHtml({
    ctx: blankCtx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(blankCtx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: [{ id: 'c11', sectionNum: '1.1', title: 'Purpose', content: 'Body text here', level: 2 }],
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides: emptySectionOverrides(),
  });
}

function figNums(html: string): { n: number; caption: string; at: number }[] {
  const out: { n: number; caption: string; at: number }[] = [];
  const re = /Figure – (\d+)\s+([^<]*)</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    out.push({ n: parseInt(m[1], 10), caption: m[2].trim(), at: m.index });
  }
  return out;
}

function tableCaps(html: string): { label: string; at: number }[] {
  const out: { label: string; at: number }[] = [];
  const re = /Table (\d+-\d+)(?:\s*[–-]\s*([^<]*))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    out.push({ label: `Table ${m[1]}${m[2] ? ' – ' + m[2].trim() : ''}`, at: m.index });
  }
  return out;
}

function captionTexts(html: string): string[] {
  const out: string[] = [];
  const re = /class="om-figure-caption"[^>]*>Figure – (\d+)\s+([^<]*)</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(`Figure – ${m[1]} ${m[2].trim()}`.trim());
  return out;
}

async function pdfDrawnText(html: string): Promise<string> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  try {
    const bytes = await writeOmPdfBytes(html, 'T', {
      loadSymbolFont: () => Promise.resolve(null),
    });
    const pdf = await PDFDocument.load(bytes);
    let text = '';
    pdf.getPages().forEach((page) => {
      const c = page.node.Contents();
      const refs = c instanceof PDFArray ? c.asArray() : [page.node.get(PDFName.of('Contents'))];
      refs.forEach((r) => {
        const ops = Buffer.from(
          decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()
        ).toString('latin1');
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
          text += Buffer.from(m[1], 'hex').toString('latin1');
        }
        text += '\n';
      });
    });
    return text;
  } finally {
    vi.useRealTimers();
  }
}

describe('imagesInPrintOrder / assignFigureNumbers', () => {
  it('before-body figures number before after-body, even when images[] lists after first', () => {
    const media: SectionMedia = {
      images: [
        { id: 'a', dataUrl: TINY, caption: 'After first in array', placement: 'after' },
        { id: 'b', dataUrl: TINY, caption: 'Before', placement: 'before' },
        { id: 'c', dataUrl: TINY, caption: 'After second', placement: 'after' },
      ],
      tables: [],
      alerts: [],
    };
    expect(imagesInPrintOrder(media).map((i) => i.id)).toEqual(['b', 'a', 'c']);
    const map = assignFigureNumbers(['s1'], { s1: media });
    expect(map.get('s1::b')).toBe(1);
    expect(map.get('s1::a')).toBe(2);
    expect(map.get('s1::c')).toBe(3);
  });

  it('moveBlock swap of two after-body figures renumbers to match visual/print order', () => {
    const media: SectionMedia = {
      images: [
        { id: 'lift', dataUrl: TINY, caption: 'Lift Assembly', placement: 'after' },
        { id: 'boost', dataUrl: TINY, caption: 'Booster Assembly', placement: 'after' },
      ],
      tables: [],
      alerts: [],
    };
    // Array order still lift then boost, but blockOrder swaps them (Cortex bug).
    const joined = joinAfterImagesForOrder(media);
    const swapped = moveMediaBlock(joined, 0, 1); // boost, lift
    expect(swapped.map((r) => r.id)).toEqual(['boost', 'lift']);
    const moved: SectionMedia = { ...media, imagesJoined: true, blockOrder: swapped };

    // images[] unchanged (open never rewrites)
    expect(moved.images!.map((i) => i.id)).toEqual(['lift', 'boost']);
    expect(imagesInPrintOrder(moved).map((i) => i.id)).toEqual(['boost', 'lift']);

    const figs = buildFigureMap({ c11: moved }, [], { 1: [{ id: 'c11' }] }).figureNums;
    expect(figs.get('c11::boost')).toBe(1);
    expect(figs.get('c11::lift')).toBe(2);

    const html = blankManual({ c11: moved });
    const nums = figNums(html);
    expect(nums.map((f) => f.caption)).toEqual(['Booster Assembly', 'Lift Assembly']);
    expect(nums.map((f) => f.n)).toEqual([1, 2]);
    expect(nums[0].at).toBeLessThan(nums[1].at);
  });

  it('without imagesJoined, after-body numbers follow images[] (byte-identical path)', () => {
    const media: SectionMedia = {
      images: [
        { id: 'lift', dataUrl: TINY, caption: 'Lift', placement: 'after' },
        { id: 'boost', dataUrl: TINY, caption: 'Booster', placement: 'after' },
      ],
      tables: [],
      alerts: [],
      // Legacy image refs present but imagesJoined not set — print ignores them for order.
      blockOrder: [
        { kind: 'image', id: 'boost' },
        { kind: 'image', id: 'lift' },
      ],
    };
    expect(imagesInPrintOrder(media).map((i) => i.id)).toEqual(['lift', 'boost']);
    const figs = assignFigureNumbers(['c11'], { c11: media });
    expect(figs.get('c11::lift')).toBe(1);
    expect(figs.get('c11::boost')).toBe(2);
  });
});

describe('tablesInPrintOrder / buildTableCaptionMap', () => {
  it('moveBlock swap of two tables renumbers M-N to match visual order', () => {
    const media: SectionMedia = {
      images: [],
      alerts: [],
      tables: [
        {
          id: 'tA',
          title: 'Alpha',
          headers: ['A'],
          rows: [['1']],
          colWidths: [100],
          variant: 'grid',
        },
        {
          id: 'tB',
          title: 'Bravo',
          headers: ['B'],
          rows: [['2']],
          colWidths: [100],
          variant: 'grid',
        },
      ],
      blockOrder: [
        { kind: 'table', id: 'tB' },
        { kind: 'table', id: 'tA' },
      ],
    };
    expect(tablesInPrintOrder(media).map((t) => t.id)).toEqual(['tB', 'tA']);
    // tables[] still Alpha then Bravo
    expect(media.tables!.map((t) => t.id)).toEqual(['tA', 'tB']);

    const caps = buildTableCaptionMap({ c11: media }, ['c11'], { 1: [{ id: 'c11' }] });
    expect(caps.get('c11::tB')).toMatch(/^Table 1-1\b/);
    expect(caps.get('c11::tA')).toMatch(/^Table 1-2\b/);
    expect(caps.get('c11::tB')).toContain('Bravo');
    expect(caps.get('c11::tA')).toContain('Alpha');

    const html = blankManual({ c11: media });
    const printed = tableCaps(html).filter((t) => t.label.includes('Alpha') || t.label.includes('Bravo'));
    expect(printed[0].label).toMatch(/Table 1-1/);
    expect(printed[0].label).toContain('Bravo');
    expect(printed[1].label).toMatch(/Table 1-2/);
    expect(printed[1].label).toContain('Alpha');
    expect(printed[0].at).toBeLessThan(printed[1].at);
  });

  it('when blockOrder matches tables[] order, captions match array-order numbering', () => {
    const media: SectionMedia = {
      images: [],
      alerts: [],
      tables: [
        { id: 'tA', title: 'Alpha', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' },
        { id: 'tB', title: 'Bravo', headers: ['B'], rows: [['2']], colWidths: [100], variant: 'grid' },
      ],
      blockOrder: [
        { kind: 'table', id: 'tA' },
        { kind: 'table', id: 'tB' },
      ],
    };
    const caps = buildPrintTableCaptionMap({ c11: media }, [], { 1: [{ id: 'c11' }] });
    expect(caps.get('c11::tA')).toMatch(/^Table 1-1/);
    expect(caps.get('c11::tB')).toMatch(/^Table 1-2/);
  });
});


describe('orphans missing from blockOrder still number and are never dropped', () => {
  it('imagesJoined: after-image absent from blockOrder numbers last and still prints', () => {
    const media: SectionMedia = {
      images: [
        { id: 'inOrder', dataUrl: TINY, caption: 'In blockOrder', placement: 'after' },
        { id: 'orphan', dataUrl: TINY, caption: 'Missing from blockOrder', placement: 'after' },
      ],
      tables: [],
      alerts: [],
      imagesJoined: true,
      // Only one image joined; orphan stays in images[] only.
      blockOrder: [{ kind: 'image', id: 'inOrder' }],
    };
    expect(imagesInPrintOrder(media).map((i) => i.id)).toEqual(['inOrder', 'orphan']);
    const figs = assignFigureNumbers(['c11'], { c11: media });
    expect(figs.get('c11::inOrder')).toBe(1);
    expect(figs.get('c11::orphan')).toBe(2);
    expect(figs.size).toBe(2);

    const html = blankManual({ c11: media });
    const nums = figNums(html);
    expect(nums.map((f) => [f.n, f.caption])).toEqual([
      [1, 'In blockOrder'],
      [2, 'Missing from blockOrder'],
    ]);
  });

  it('table absent from blockOrder numbers last (M-N) and is never dropped', () => {
    const media: SectionMedia = {
      images: [],
      alerts: [],
      tables: [
        { id: 'listed', title: 'Listed', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' },
        { id: 'orphan', title: 'Orphan', headers: ['B'], rows: [['2']], colWidths: [100], variant: 'grid' },
      ],
      // ensureBlockOrder will also append missing tables; pin listed first explicitly.
      blockOrder: [{ kind: 'table', id: 'listed' }],
    };
    expect(tablesInPrintOrder(media).map((t) => t.id)).toEqual(['listed', 'orphan']);
    const caps = buildTableCaptionMap({ c11: media }, ['c11'], { 1: [{ id: 'c11' }] });
    expect(caps.get('c11::listed')).toMatch(/^Table 1-1\b/);
    expect(caps.get('c11::orphan')).toMatch(/^Table 1-2\b/);
    expect(caps.get('c11::listed')).toContain('Listed');
    expect(caps.get('c11::orphan')).toContain('Orphan');
    expect(caps.size).toBe(2);

    const html = blankManual({ c11: media });
    const printed = tableCaps(html).filter((t) => t.label.includes('Listed') || t.label.includes('Orphan'));
    expect(printed).toHaveLength(2);
    expect(printed[0].label).toMatch(/Table 1-1/);
    expect(printed[0].label).toContain('Listed');
    expect(printed[1].label).toMatch(/Table 1-2/);
    expect(printed[1].label).toContain('Orphan');
  });
});

describe('stripFigureNumberPrefix is render-only', () => {
  it('strips a leading Figure – N only when N matches assigned or prior; leaves stored string alone', () => {
    // No assigned/prior → keep (range fallback removed).
    expect(stripFigureNumberPrefix('Figure – 4 Lift Assembly')).toBe('Figure – 4 Lift Assembly');
    expect(stripFigureNumberPrefix('Figure - 3 Booster')).toBe('Figure - 3 Booster');
    expect(stripFigureNumberPrefix('Lift Assembly')).toBe('Lift Assembly');
    expect(stripTableNumberPrefix('Table 1-2 – Alpha')).toBe('Alpha');

    // Assigned match strips.
    expect(stripFigureNumberPrefix('Figure – 4 Lift Assembly', 4)).toBe('Lift Assembly');
    // Prior (stale array-order) match strips when assigned differs.
    expect(stripFigureNumberPrefix('Figure – 4 Lift Assembly', 1, 4)).toBe('Lift Assembly');

    const stored = 'Figure – 4 Lift Assembly';
    const prior = new Map([['c11::x', 4]]);
    const html = renderOneFigureHtml(
      'c11',
      { id: 'x', dataUrl: TINY, caption: stored },
      new Map([['c11::x', 1]]),
      prior,
    );
    expect(html).toContain('Figure – 1 Lift Assembly');
    expect(html).not.toContain('Figure – 1 Figure – 4');
    expect(stored).toBe('Figure – 4 Lift Assembly'); // unchanged
  });

  it('keeps year-like / non-matching captions; strips on assigned or prior only', () => {
    expect(stripFigureNumberPrefix('Figure – 2020 Catalog')).toBe('Figure – 2020 Catalog');
    expect(stripFigureNumberPrefix('Figure - 2024 Release Notes')).toBe('Figure - 2024 Release Notes');
    // Non-matching N keeps text.
    expect(stripFigureNumberPrefix('Figure – 9 Other', 1, 2)).toBe('Figure – 9 Other');
    // Assigned match still strips even if large (defensive; real books stay << 1000).
    expect(stripFigureNumberPrefix('Figure – 2020 Catalog', 2020)).toBe('Catalog');
    expect(stripFigureNumberPrefix('Figure – 1 Overview', 1)).toBe('Overview');
  });

  it("Figure – 3 Booster strips when 3 is assigned or prior array-order number", () => {
    expect(stripFigureNumberPrefix('Figure – 3 Booster', 3)).toBe('Booster');
    expect(stripFigureNumberPrefix('Figure - 3 Booster', 1, 3)).toBe('Booster');
    expect(stripFigureNumberPrefix('Figure – 3 Booster', 1, 2)).toBe('Figure – 3 Booster');
  });

  it('refuses to strip when a unit/measurement follows the number (valve case)', () => {
    expect(stripFigureNumberPrefix('Figure – 12 inch valve', 5)).toBe('Figure – 12 inch valve');
    expect(stripFigureNumberPrefix('Figure – 12 inch valve', 12)).toBe('Figure – 12 inch valve');
    expect(stripFigureNumberPrefix('Figure – 12 inch valve', 12, 12)).toBe('Figure – 12 inch valve');
    expect(stripFigureNumberPrefix('Figure – 6 in flange', 6)).toBe('Figure – 6 in flange');
    expect(stripFigureNumberPrefix('Figure – 90° elbow', 90)).toBe('Figure – 90° elbow');
    expect(stripFigureNumberPrefix('Figure – 5 psi relief', 5)).toBe('Figure – 5 psi relief');
    expect(stripFigureNumberPrefix('Figure – 2 gpm orifice', 2)).toBe('Figure – 2 gpm orifice');
    expect(stripFigureNumberPrefix('Figure – 10 hp motor', 10)).toBe('Figure – 10 hp motor');
    expect(stripFigureNumberPrefix('Figure – 24 V supply', 24)).toBe('Figure – 24 V supply');
    expect(stripFigureNumberPrefix('Figure – 5 A fuse', 5)).toBe('Figure – 5 A fuse');
    expect(stripFigureNumberPrefix('Figure – 50 % open', 50)).toBe('Figure – 50 % open');
    expect(stripFigureNumberPrefix('Figure – 3" valve', 3)).toBe('Figure – 3" valve');
    expect(stripFigureNumberPrefix('Figure – 100 mm pipe', 100)).toBe('Figure – 100 mm pipe');
    expect(stripFigureNumberPrefix('Figure – 2 ft riser', 2)).toBe('Figure – 2 ft riser');
  });

  it('does not strip Figure followed by real words, other dashes, or odd spacing', () => {
    expect(stripFigureNumberPrefix('Figure Lift Assembly')).toBe('Figure Lift Assembly');
    expect(stripFigureNumberPrefix('Figure: Overview')).toBe('Figure: Overview');
    expect(stripFigureNumberPrefix('Fig. – 1 Title')).toBe('Fig. – 1 Title');
    expect(stripFigureNumberPrefix('figure — Overview')).toBe('figure — Overview'); // em dash, no digits
    expect(stripFigureNumberPrefix('FIGURE  3  Title')).toBe('FIGURE  3  Title'); // spaces, no dash
    // No spaces: strips only when assigned/prior matches.
    expect(stripFigureNumberPrefix('Figure–4 Lift')).toBe('Figure–4 Lift');
    expect(stripFigureNumberPrefix('Figure–4 Lift', 4)).toBe('Lift');
  });
});


describe('prior figure nums are per-render, not module ambient', () => {
  it('sequential books: book 2 strips only from its own assigned/prior (no leak from book 1)', () => {
    // Book 1: four figures so image `d` has prior index 4; stale "Figure – 4 Lift" strips.
    const book1: MediaMap = {
      c11: {
        images: [
          { id: 'a', dataUrl: TINY, caption: 'A', placement: 'after' },
          { id: 'b', dataUrl: TINY, caption: 'B', placement: 'after' },
          { id: 'c', dataUrl: TINY, caption: 'C', placement: 'after' },
          { id: 'd', dataUrl: TINY, caption: 'Figure – 4 Lift', placement: 'after' },
        ],
        tables: [],
        alerts: [],
      },
    };
    const html1 = blankManual(book1);
    expect(captionTexts(html1)).toEqual([
      'Figure – 1 A',
      'Figure – 2 B',
      'Figure – 3 C',
      'Figure – 4 Lift',
    ]);

    // Book 2: same image id `d`, caption still carries "Figure – 4 Other", but only one
    // image so book 2's own prior is 1 (not 4). Must not strip via book 1 leftovers.
    const book2: MediaMap = {
      c11: {
        images: [
          { id: 'd', dataUrl: TINY, caption: 'Figure – 4 Other', placement: 'after' },
        ],
        tables: [],
        alerts: [],
      },
    };

    // Full document path (production): passes book 2's own prior explicitly.
    const html2 = blankManual(book2);
    expect(captionTexts(html2)).toEqual(['Figure – 1 Figure – 4 Other']);

    // Production-shaped call that omits priorNums (as 15d8101 did). After book 1, the
    // old module ambient prior for `d` was 4 and wrongly stripped to "Other". With no
    // ambient state, omitting priorNums must keep the caption intact.
    const assigned2 = assignFigureNumbers(['c11'], book2);
    const leaked = renderFiguresHtml('c11', book2, assigned2, 'after');
    expect(captionTexts(leaked)).toEqual(['Figure – 1 Figure – 4 Other']);
    expect(renderOneFigureHtml('c11', book2.c11!.images![0], assigned2)).toContain(
      'Figure – 1 Figure – 4 Other',
    );

    // Book 2's own prior still strips when explicitly passed (stale array-order 1).
    const book2Stale: MediaMap = {
      c11: {
        images: [
          { id: 'd', dataUrl: TINY, caption: 'Figure – 1 Overview', placement: 'after' },
        ],
        tables: [],
        alerts: [],
      },
    };
    const assignedStale = assignFigureNumbers(['c11'], book2Stale);
    const priorStale = assignFigureNumbersByArrayOrder(['c11'], book2Stale);
    expect(priorStale.get('c11::d')).toBe(1);
    const ok = renderOneFigureHtml(
      'c11',
      book2Stale.c11!.images![0],
      assignedStale,
      priorStale,
    );
    expect(captionTexts(ok)).toEqual(['Figure – 1 Overview']);
  });
});

describe('open never rewrites media order or captions', () => {
  it('opening a book with imagesJoined + swapped blockOrder leaves fingerprint identical', () => {
    const media: SectionMedia = {
      images: [
        { id: 'lift', dataUrl: TINY, caption: 'Lift', placement: 'after' },
        { id: 'boost', dataUrl: TINY, caption: 'Booster', placement: 'after' },
      ],
      tables: [],
      alerts: [],
      imagesJoined: true,
      blockOrder: [
        { kind: 'image', id: 'boost' },
        { kind: 'image', id: 'lift' },
      ],
    };
    const ctx = {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'blank',
      blankDocument: true,
      client: 'E2E',
      description: 'open-clean-fig-order',
    } as OmBuilderContext;
    let mediaMap: MediaMap = {};
    const slice = applyDraftToState(
      ctx,
      {
        fields: { s1: 'x' },
        customSections: {},
        mediaMap: { c11: media },
        cover: emptyCover(),
        revisionRows: defaultRevisionRows(ctx as never),
        ctx,
      } as unknown as LoadedDraft,
      {
        setFields: () => {},
        setMediaMap: (v) => {
          mediaMap = v;
        },
        setCustomSections: () => {},
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setSectionOverrides: () => {},
      }
    );
    expect(persistableDraftsEqual(slice, { ...slice, mediaMap })).toBe(true);
    expect(persistableDraftFingerprint(slice)).toBe(
      persistableDraftFingerprint({ ...slice, mediaMap: slice.mediaMap })
    );
    const opened = getMedia(mediaMap, 'c11');
    expect(opened.images.map((i) => i.id)).toEqual(['lift', 'boost']);
    expect(opened.images[0].caption).toBe('Lift');
    expect(opened.imagesJoined).toBe(true);
    expect(opened.blockOrder?.map((r) => r.id)).toEqual(['boost', 'lift']);
    const saved = mediaMapForDraftSave({ c11: opened });
    expect(saved.c11?.images?.map((i) => i.id)).toEqual(['lift', 'boost']);
    expect(saved.c11?.images?.[0].caption).toBe('Lift');
  });
});

describe('print HTML and text PDF share the renumbered order', () => {
  it('swapped after-body figures: PDF text shows Figure 1 Booster before Figure 2 Lift', async () => {
    const media: SectionMedia = {
      images: [
        { id: 'lift', dataUrl: TINY, caption: 'Lift Assembly', placement: 'after' },
        { id: 'boost', dataUrl: TINY, caption: 'Booster Assembly', placement: 'after' },
      ],
      tables: [],
      alerts: [],
      imagesJoined: true,
      blockOrder: [
        { kind: 'image', id: 'boost' },
        { kind: 'image', id: 'lift' },
      ],
    };
    const html = blankManual({ c11: media });
    const nums = figNums(html);
    expect(nums.map((f) => [f.n, f.caption])).toEqual([
      [1, 'Booster Assembly'],
      [2, 'Lift Assembly'],
    ]);
    const pdfText = await pdfDrawnText(html);
    const i1 = pdfText.indexOf('Figure');
    expect(i1).toBeGreaterThan(-1);
    // Prefer matching the caption order in the PDF stream
    const boostAt = pdfText.indexOf('Booster Assembly');
    const liftAt = pdfText.indexOf('Lift Assembly');
    expect(boostAt).toBeGreaterThan(-1);
    expect(liftAt).toBeGreaterThan(-1);
    expect(boostAt).toBeLessThan(liftAt);
  }, 60000);
});
