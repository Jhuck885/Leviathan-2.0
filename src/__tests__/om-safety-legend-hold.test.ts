// @vitest-environment jsdom
/**
 * Hold-gate tests for PR #241 (Designer REVIEW.md):
 * Must 1 — legend overrides keep typed NOTE and typed-back old definitions.
 * Must 2 — empty is not stock; CHECK/DONT/ATTENTION stay byte-identical to main 08de0f1.
 */
import { createHash } from 'node:crypto';
import { PDFName, PDFRawStream, PDFRef, decodePDFRawStream, PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { SAFETY_ALERT_DEFS } from '@/lib/om-media';
import {
  SAFETY_LEGEND_DEFAULTS,
  isStockLegendLabel,
} from '@/lib/om-safety-legend-defaults';
import {
  legendEditText,
  normalizeSafetyLegend,
  resetLegendAll,
  resolveSafetyLegend,
  setLegendText,
} from '@/lib/om-safety-legend';
import { effectiveAlertText, renderSafetyAlertHtml, renderSafetyLegendHtml } from '@/lib/om-safety';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import type { SectionSafetyAlert } from '@/lib/om-media';

const labelsIn = (html: string) =>
  [...html.matchAll(/class="om-safety-label"[^>]*>([^<]*)</g)].map((m) => m[1]);

async function printedPdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const parts: string[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs =
      contents instanceof PDFRef
        ? [contents]
        : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString(
        'latin1'
      );
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
        parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
      }
    });
  });
  return parts.join(' ').replace(/\s+/g, ' ');
}

function sha(s: string | Uint8Array) {
  return createHash('sha256').update(s).digest('hex');
}

/** Isolated CHECK/DONT/ATTENTION print HTML and decoded text-PDF content from main 08de0f1.
 * Raw PDF bytes are not compared: /ID and compressed metadata are not deterministic across writes.
 */
const MAIN_CDA = {
  'CHECK:empty': {
    htmlSha: 'adc7b34589e3733888df92eb3d07651e5a400409b6e239ecfd734a2fa1c28c00',
    pdfText: "SAFETY CHECK ITEM \x97",
  },
  'CHECK:stock': {
    htmlSha: '7ca91779fbdd842c548dadeb562361f50c0720ab3049419a5e35e99cb9b027f9',
    pdfText: "SAFETY CHECK ITEM An item that must be checked and confirmed before continuing.",
  },
  'DONT:empty': {
    htmlSha: '432891f966e5ceaf12cebc89d134d4d595c9908a4028765484551611539eb95b',
    pdfText: "DON'T DO THIS \x97",
  },
  'DONT:stock': {
    htmlSha: '4a4c0d2c59c0b02674c614fb10cd002b10604caf81ddb32eb50f1e94ab8be58d',
    pdfText: "DON'T DO THIS An action that must not be performed.",
  },
  'ATTENTION:empty': {
    htmlSha: '7a6226a724efd8a574a8b102cab5c6db78c010b5fe32c15bcf01aa54b447d11c',
    pdfText: "SPECIAL ATTENTION \x97",
  },
  'ATTENTION:stock': {
    htmlSha: 'f00c85ac772d82d6c07106c983b5dc5b0e22f92115c0a08a7677fd8d95376038',
    pdfText: "SPECIAL ATTENTION An item that requires special attention.",
  },
} as const;

const CDA = ['CHECK', 'DONT', 'ATTENTION'] as const;
const Z535 = ['DANGER', 'WARNING', 'CAUTION', 'NOTE'] as const;
const CDA_LABELS = new Set(CDA.map((t) => SAFETY_ALERT_DEFS[t].label));

function extractCdaBoxes(html: string): string[] {
  const rest = html.replace(/<div class="om-safety-legend"[\s\S]*?<\/div><\/div><\/div>/g, '');
  return [...rest.matchAll(/<div class="om-safety-alert[\s\S]*?<\/div><\/div>(?:<\/div>)?/g)]
    .map((m) => m[0])
    .filter((blk) => {
      const label = blk.match(/class="om-safety-label"[^>]*>([^<]*)</)?.[1];
      return !!label && CDA_LABELS.has(label);
    });
}

describe('Must 1: legend label and definition edits persist', () => {
  it("setLegendText(_, 'NOTE', 'label', 'NOTICE') persists and prints NOTICE in HTML and the text PDF", async () => {
    const v = setLegendText(undefined, 'NOTE', 'label', 'NOTICE');
    expect(v).toEqual({ items: { NOTE: { label: 'NOTICE' } } });
    expect(legendEditText(v, 'NOTE').label).toBe('NOTICE');
    expect(isStockLegendLabel('NOTE', 'NOTICE')).toBe(false);
    expect(isStockLegendLabel('NOTE', 'NOTE')).toBe(true);
    expect(resolveSafetyLegend(v).find((r) => r.type === 'NOTE')?.label).toBe('NOTICE');
    const html = renderSafetyLegendHtml(v);
    expect(labelsIn(html)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTICE']);
    const bytes = await writeOmPdfBytes(`<div id="om-root">${html}</div>`, 'legend');
    const text = await printedPdfText(bytes);
    expect(text).toMatch(/\bNOTICE\b/);
    expect(text).toContain(SAFETY_LEGEND_DEFAULTS.find((d) => d.type === 'NOTE')!.definition.replace(/\s+/g, ' ').trim());
  });

  it('typing the ANSI DANGER definition back persists and prints that text', async () => {
    const ansi =
      'Indicates a hazardous situation that, if not avoided, will result in death or serious injury. (This signal word is to be limited to the most extreme situations.)';
    const v = setLegendText(undefined, 'DANGER', 'definition', ansi);
    expect(v?.items?.DANGER?.definition).toBe(ansi);
    expect(legendEditText(v, 'DANGER').definition).toBe(ansi);
    expect(resolveSafetyLegend(v).find((r) => r.type === 'DANGER')?.definition).toBe(ansi);
    expect(normalizeSafetyLegend({ items: { DANGER: { definition: ansi } } })?.items?.DANGER?.definition).toBe(ansi);
    const html = renderSafetyLegendHtml(v);
    expect(html).toContain(ansi);
    const text = await printedPdfText(await writeOmPdfBytes(`<div id="om-root">${html}</div>`, 'legend'));
    expect(text).toContain(ansi);
    expect(text).not.toContain(SAFETY_LEGEND_DEFAULTS.find((d) => d.type === 'DANGER')!.definition.replace(/\s+/g, ' ').trim());
  });
});

describe('Must 2: empty is not stock; CHECK/DONT/ATTENTION match main', () => {
  it('a cleared DANGER, WARNING, CAUTION or NOTE alert stays blank and prints an em dash', () => {
    for (const type of Z535) {
      const eff = effectiveAlertText({ type, message: '' });
      expect(eff.message, type).toBe('');
      expect(eff.definitionFromLegend, type).toBe(false);
      const html = renderSafetyAlertHtml({ id: 'x', type, message: '' });
      expect(html, type).toContain('\u2014');
      expect(html, type).not.toContain(SAFETY_ALERT_DEFS[type].definition);
    }
  });

  it('empty CHECK, DONT and ATTENTION print the main em dash; stock text is not from the legend', () => {
    for (const type of CDA) {
      const empty = effectiveAlertText({ type, message: '' });
      expect(empty.message, type).toBe('');
      expect(empty.definitionFromLegend, type).toBe(false);
      const html = renderSafetyAlertHtml({ id: 'x', type, message: '' });
      expect(html, type).toContain('\u2014');
      expect(html, type).not.toContain(SAFETY_ALERT_DEFS[type].definition);

      const stock = effectiveAlertText({ type, message: SAFETY_ALERT_DEFS[type].definition });
      expect(stock.definitionFromLegend, type).toBe(false);
      expect(stock.message, type).toBe(SAFETY_ALERT_DEFS[type].definition);
    }
  });

  it('isolated CHECK/DONT/ATTENTION print HTML and text PDF are byte-identical to main 08de0f1', async () => {
    for (const type of CDA) {
      for (const kind of ['empty', 'stock'] as const) {
        const message = kind === 'empty' ? '' : SAFETY_ALERT_DEFS[type].definition;
        const html = renderSafetyAlertHtml({ id: 'x', type, message });
        const bytes = await writeOmPdfBytes(`<div id="om-root">${html}</div>`, 'cda');
        const key = `${type}:${kind}` as keyof typeof MAIN_CDA;
        expect(sha(html), `${key} html`).toBe(MAIN_CDA[key].htmlSha);
        expect(await printedPdfText(bytes), `${key} pdf text`).toBe(MAIN_CDA[key].pdfText);
      }
    }
  });

  it('every builder prints injected CHECK/DONT/ATTENTION boxes identical to main', async () => {
    const alerts: SectionSafetyAlert[] = CDA.flatMap((type) => [
      { id: `${type}-empty`, type, message: '' },
      { id: `${type}-stock`, type, message: SAFETY_ALERT_DEFS[type].definition },
    ]);
    const expectedHtml = CDA.flatMap((type) =>
      (['empty', 'stock'] as const).map((kind) =>
        renderSafetyAlertHtml({
          id: 'x',
          type,
          message: kind === 'empty' ? '' : SAFETY_ALERT_DEFS[type].definition,
        })
      )
    );
    // After the fix these equal main; use the frozen shas so a local render can't self-match a regression.
    for (let i = 0; i < expectedHtml.length; i++) {
      const type = CDA[Math.floor(i / 2)];
      const kind = i % 2 === 0 ? 'empty' : 'stock';
      expect(sha(expectedHtml[i]), `local ${type}:${kind}`).toBe(MAIN_CDA[`${type}:${kind}`].htmlSha);
    }
    for (const key of Object.keys(PRINT_CASES)) {
      const book = await printBook(PRINT_CASES[key]);
      const sid =
        Object.keys(book.fields || {}).find((k) => k.startsWith('s')) ||
        Object.keys(book.fields || {})[0] ||
        's1_3_1';
      const prev = book.mediaMap?.[sid] || { images: [], tables: [], alerts: [] };
      const next = {
        ...book,
        mediaMap: {
          ...book.mediaMap,
          [sid]: { ...prev, alerts: [...(prev.alerts || []), ...alerts] },
        },
      };
      const html = buildOmDocumentHtml(next);
      const boxes = extractCdaBoxes(html);
      expect(boxes.length, `${key} CDA box count`).toBeGreaterThanOrEqual(6);
      const injected = boxes.slice(-6);
      expect(
        injected.map(sha),
        `${key} CDA html`
      ).toEqual(expectedHtml.map(sha));
    }
  }, 180_000);
});

describe('Should: Reset all keeps the stored order', () => {
  it('drops custom labels and definitions but keeps a stored custom order', () => {
    const raw = {
      order: ['NOTE', 'DANGER', 'WARNING', 'CAUTION'] as const,
      items: { WARNING: { label: 'HAZ' } },
    };
    expect(resetLegendAll(raw)).toEqual({ order: ['NOTE', 'DANGER', 'WARNING', 'CAUTION'] });
    expect(resolveSafetyLegend(resetLegendAll(raw)).map((r) => r.label)).toEqual([
      'DANGER',
      'WARNING',
      'CAUTION',
      'NOTE',
    ]);
  });
});
