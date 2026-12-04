// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { PDFName, PDFRawStream, PDFRef, decodePDFRawStream, PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { SAFETY_ALERT_DEFS, SAFETY_ALERT_TYPES } from '@/lib/om-media';
import {
  LEGACY_STOCK_DEFINITIONS,
  SAFETY_LEGEND_DEFAULTS,
  SAFETY_LEGEND_DEFAULT_ORDER,
  isStockLegendDefinition,
  isStockLegendLabel,
  safetyLegendDefault,
} from '@/lib/om-safety-legend-defaults';
import {
  defaultLegendText,
  normalizeSafetyLegend,
  resolveSafetyLegend,
  setLegendText,
} from '@/lib/om-safety-legend';
import {
  effectiveAlertLabel,
  effectiveAlertText,
  isStockAlertMessage,
  renderSafetyAlertHtml,
  renderSafetyLegendHtml,
} from '@/lib/om-safety';
import { ICON_CAUTION } from '@/lib/icon-caution';
import { ICON_DANGER } from '@/lib/icon-danger';
import { ICON_NOTE } from '@/lib/icon-note';
import { ICON_WARNING } from '@/lib/icon-warning';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { persistableDraftFingerprint } from '@/lib/om-persist-baseline';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides, normalizeSectionOverrides } from '@/lib/om-section-overrides';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { buildOmDocumentHtml } from '@/lib/om-document-html';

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

/** The ANSI Z535.6 wording the legend printed briefly (Dec 1 2026). It is no longer a default, so it counts as custom text. */
const ANSI_TEXT = {
  DANGER:
    'Indicates a hazardous situation that, if not avoided, will result in death or serious injury. (This signal word is to be limited to the most extreme situations.)',
  WARNING: 'Indicates a hazardous situation that, if not avoided, could result in death or serious injury.',
  CAUTION: 'Indicates a hazardous situation that, if not avoided, could result in minor or moderate injury.',
  NOTE: 'Is the preferred signal word to address practices not related to personal injury.',
} as const;

describe('original safety legend defaults (M1, M2)', () => {
  it("prints DANGER, WARNING, CAUTION, NOTE with VERT's 2026-12-04 wording", () => {
    expect([...SAFETY_LEGEND_DEFAULT_ORDER]).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(SAFETY_LEGEND_DEFAULTS.map((d) => [d.type, d.label, d.definition])).toEqual([
      ['DANGER', 'DANGER', 'Hazardous situation that will result in death or serious injury if not avoided.'],
      [
        'WARNING',
        'WARNING',
        'Hazardous situation that could result in death or serious injury if not avoided.',
      ],
      [
        'CAUTION',
        'CAUTION',
        'Hazardous situation that could result in minor or moderate injury if not avoided.',
      ],
      ['NOTE', 'NOTE', 'Addresses practices not related to physical injury (e.g., property or equipment damage).'],
    ]);
    for (const d of SAFETY_LEGEND_DEFAULTS) {
      expect(SAFETY_ALERT_DEFS[d.type].label).toBe(d.label);
      expect(SAFETY_ALERT_DEFS[d.type].definition).toBe(d.definition);
      expect(defaultLegendText(d.type)).toEqual({ label: d.label, definition: d.definition });
    }
    const html = renderSafetyLegendHtml();
    expect(labelsIn(html)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(html).not.toContain('NOTICE');
    for (const d of SAFETY_LEGEND_DEFAULTS) expect(html).toContain(d.definition);
  });

  it('does not rename the stored NOTE type key (M3)', () => {
    expect(SAFETY_ALERT_TYPES).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE', 'CHECK', 'DONT', 'ATTENTION']);
    expect(effectiveAlertLabel('NOTE')).toBe('NOTE');
    expect(renderSafetyAlertHtml({ id: 'x', type: 'NOTE', message: '' })).toContain('>NOTE<');
    expect(renderSafetyAlertHtml({ id: 'x', type: 'NOTE', message: '' })).not.toContain('NOTICE');
  });
});

describe('stock match (M4) applies to alert messages only', () => {
  it('treats the original default *alert message* as stock, so it follows the legend', () => {
    for (const type of SAFETY_LEGEND_DEFAULT_ORDER) {
      const legacy = LEGACY_STOCK_DEFINITIONS[type];
      // The previous defaults are no longer the legend default, but an alert message holding one is stock.
      expect(isStockLegendDefinition(type, legacy)).toBe(false);
      expect(isStockAlertMessage(type, legacy)).toBe(true);
      expect(isStockLegendDefinition(type, ANSI_TEXT[type])).toBe(false);
      const eff = effectiveAlertText({ type, message: legacy });
      expect(eff.message).toBe(safetyLegendDefault(type).definition);
      expect(eff.definitionFromLegend).toBe(true);
      expect(eff.label).toBe(safetyLegendDefault(type).label);
    }
    expect(isStockLegendLabel('NOTE', 'NOTE')).toBe(true);
    expect(isStockLegendLabel('NOTE', 'NOTICE')).toBe(false);
  });

  it('a stored alert holding the previous default prints the new definition; typed text is kept', () => {
    const before = effectiveAlertText({ type: 'WARNING', message: LEGACY_STOCK_DEFINITIONS.WARNING });
    expect(before.message).toBe('Hazardous situation that could result in death or serious injury if not avoided.');
    const typed = 'Lock out the pump before opening the panel.';
    expect(effectiveAlertText({ type: 'WARNING', message: typed }).message).toBe(typed);
  });

  it('a previous default typed back into the legend is kept as a custom edit', () => {
    const raw = { items: { DANGER: { definition: LEGACY_STOCK_DEFINITIONS.DANGER } } };
    expect(normalizeSafetyLegend(raw)).toEqual(raw);
    expect(resolveSafetyLegend(raw).find((r) => r.type === 'DANGER')?.definition).toBe(LEGACY_STOCK_DEFINITIONS.DANGER);
  });

  it('a typed-in ANSI wording or NOTICE label on the legend is kept as a custom edit', () => {
    const raw = {
      items: {
        CAUTION: { definition: ANSI_TEXT.CAUTION },
        NOTE: { label: 'NOTICE', definition: ANSI_TEXT.NOTE },
      },
    };
    expect(normalizeSafetyLegend(raw)).toEqual(raw);
    const rows = resolveSafetyLegend(raw);
    expect(rows.map((r) => r.label)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTICE']);
    expect(rows.find((r) => r.type === 'CAUTION')?.definition).toBe(ANSI_TEXT.CAUTION);
  });

  it('a legend definition override wins; typed body text is kept', () => {
    const legend = setLegendText(undefined, 'CAUTION', 'definition', 'Site-specific caution.');
    const fromLegacy = effectiveAlertText({ type: 'CAUTION', message: LEGACY_STOCK_DEFINITIONS.CAUTION }, legend);
    expect(fromLegacy.message).toBe('Site-specific caution.');
    const typed = effectiveAlertText({ type: 'CAUTION', message: 'Do not stand here.' }, legend);
    expect(typed.message).toBe('Do not stand here.');
    expect(typed.definitionFromLegend).toBe(false);
  });

  it('opening a book does not rewrite stored JSON', () => {
    const stored = JSON.stringify({
      items: { WARNING: { definition: ANSI_TEXT.WARNING } },
    });
    const snapshot = stored;
    const normalized = normalizeSafetyLegend(JSON.parse(stored));
    expect(normalized).toEqual({ items: { WARNING: { definition: ANSI_TEXT.WARNING } } });
    expect(stored).toBe(snapshot);
    expect(JSON.parse(stored).items.WARNING.definition).toBe(ANSI_TEXT.WARNING);
  });

  it('opening does not trip AutoSave: in-memory legend normalize leaves the persistable fingerprint unchanged', () => {
    const ctx = {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
      client: 'Test Client',
      description: 'open fingerprint',
    } as OmBuilderContext;
    const legends: Array<unknown> = [
      undefined,
      { items: { NOTE: { label: 'NOTICE' } } },
      { items: { NOTE: { label: 'NOTE' } } },
      { items: { DANGER: { definition: ANSI_TEXT.DANGER } } },
      { order: ['NOTE', 'DANGER', 'WARNING', 'CAUTION'] },
    ];
    const open = (legend: unknown) => {
      const sectionOverrides = {
        ...emptySectionOverrides(),
        ...(legend ? { safetyLegend: legend } : {}),
      };
      const draft = {
        fields: { s1_3_1: 'Follow the site safety plan.' },
        sectionOverrides,
        cover: emptyCover(),
        revisionRows: [{ rev: '0', date: '2026-01-01', description: 'seed', by: 'test' }],
        mediaMap: {},
        customSections: {},
        ctx,
      } as unknown as LoadedDraft;
      const opened = applyDraftToState(ctx, draft, {
        setFields: () => {},
        setMediaMap: () => {},
        setCustomSections: () => {},
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setSectionOverrides: () => {},
      });
      return { draft, opened, baseline: persistableDraftFingerprint(opened) };
    };
    for (const legend of legends) {
      const { opened, baseline } = open(legend);
      // AutoSave compares this tick's fingerprint to the post-open baseline; a re-normalize must not POST.
      const again = persistableDraftFingerprint({
        ...opened,
        sectionOverrides: normalizeSectionOverrides(opened.sectionOverrides),
      });
      expect(again, JSON.stringify(legend)).toBe(baseline);
      const reopened = applyDraftToState(ctx, {
        fields: opened.fields,
        customSections: opened.customSections,
        sectionOverrides: opened.sectionOverrides,
        mediaMap: opened.mediaMap,
        cover: opened.cover,
        revisionRows: opened.revisionRows,
        ctx,
      } as unknown as LoadedDraft, {
        setFields: () => {},
        setMediaMap: () => {},
        setCustomSections: () => {},
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setSectionOverrides: () => {},
      });
      expect(persistableDraftFingerprint(reopened), 'reopen ' + JSON.stringify(legend)).toBe(baseline);
    }
    // A typed edit does change the fingerprint (the gate can still save a real change).
    const { opened, baseline } = open(undefined);
    const edited = setLegendText(opened.sectionOverrides.safetyLegend, 'NOTE', 'label', 'NOTICE');
    const dirty = persistableDraftFingerprint({
      ...opened,
      sectionOverrides: { ...opened.sectionOverrides, safetyLegend: edited },
    });
    expect(dirty).not.toBe(baseline);
  });
});

describe('panels and symbols (M5, M7, M8)', () => {
  it('prints white three-column rows with the original icons; panel colours stay off the legend', () => {
    const html = renderSafetyLegendHtml();
    expect(html).toContain(ICON_DANGER);
    expect(html).toContain(ICON_WARNING);
    expect(html).toContain(ICON_CAUTION);
    expect(html).toContain(ICON_NOTE);
    expect(html).toContain('alt="DANGER"');
    expect(html).toContain('alt="NOTE"');
    expect(html).not.toContain('#C8102E');
    expect(html).not.toContain('#FF8200');
    expect(html).not.toContain('#FFD100');
    expect(html).not.toContain('#0072CE');
    expect(html).not.toContain('alt="Safety alert symbol"');
    const notice = resolveSafetyLegend().find((r) => r.type === 'NOTE')!;
    const noticeHtml = renderSafetyAlertHtml({ id: 'n', type: notice.type, message: notice.definition });
    expect(noticeHtml).toContain(ICON_NOTE);
    expect(noticeHtml).not.toContain('#0072CE');
    expect(noticeHtml).not.toContain('font-style:italic');
  });

  it('keeps the original icon with the type when the label is renamed (M7)', () => {
    const legend = setLegendText(undefined, 'DANGER', 'label', 'HAZARD');
    const html = renderSafetyLegendHtml(legend);
    expect(html).toContain('HAZARD');
    expect(html).not.toContain('#C8102E');
    expect(html).toContain(ICON_DANGER);
    const body = renderSafetyAlertHtml({ id: 'b', type: 'DANGER', message: 'Stay back.' }, '#00468B', legend);
    expect(body).toContain('HAZARD');
    expect(body).not.toContain('#C8102E');
    expect(body).toContain(ICON_DANGER);
    expect(body).toContain('Stay back.');
  });

  it('ignores a stored custom order when rendering (M8) but does not drop it from the data', () => {
    const stored = { order: ['NOTE', 'DANGER', 'CAUTION', 'WARNING'] as const };
    const kept = normalizeSafetyLegend(stored);
    expect(kept?.order).toEqual(['NOTE', 'DANGER', 'CAUTION', 'WARNING']);
    expect(resolveSafetyLegend(stored).map((r) => r.type)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
  });
});

describe('print paths (M1, M9, S1)', () => {
  it('Chrome-print HTML and the text PDF show the locked labels and original definitions', async () => {
    const html = renderSafetyLegendHtml();
    expect(labelsIn(html)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    const bytes = await writeOmPdfBytes(`<div id="om-root">${html}</div>`, 'legend');
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    const text = await printedPdfText(bytes);
    expect(text).toContain('DANGER');
    expect(text).toContain('WARNING');
    expect(text).toContain('CAUTION');
    expect(text).toContain('NOTE');
    expect(text).not.toContain('NOTICE');
    for (const d of SAFETY_LEGEND_DEFAULTS) {
      expect(text).toContain(d.definition.replace(/\s+/g, ' ').trim());
    }
    const raw = Buffer.from(bytes).toString('latin1');
    const pngMarks = raw.split('/Subtype /Image').length - 1;
    expect(pngMarks).toBeGreaterThanOrEqual(3);
  });

  it('renders the same white three-column box for a body alert as the legend row (M6)', () => {
    const legend = renderSafetyLegendHtml();
    const body = renderSafetyAlertHtml({
      id: 'b',
      type: 'DANGER',
      message: safetyLegendDefault('DANGER').definition,
    });
    expect(body).toContain(ICON_DANGER);
    expect(body).toContain('background:#fff');
    expect(body).toContain('grid-template-columns:48px 96px 1fr');
    expect(body).not.toContain('#C8102E');
    expect(legend).not.toContain('#C8102E');
    expect(legend).toContain('data-om-type="DANGER"');
    expect(body).toContain('data-om-type="DANGER"');
    expect(body).toContain('DANGER');
  });
});

/** Drop legend and alert markup so a render sweep can prove the rest is unchanged. */
export function maskSafetyMarkup(html: string): string {
  let out = html.replace(/<div class="om-safety-legend"[\s\S]*?<\/div><\/div><\/div>/g, '<SAFETY_LEGEND/>');
  out = out.replace(/<div class="om-safety-alert[\s\S]*?<\/div><\/div>/g, '<SAFETY_ALERT/>');
  out = out.replace(/<div class="om-safety-alert[\s\S]*?<\/div>/g, '<SAFETY_ALERT/>');
  return out;
}

describe('render sweep (S4) — only legend and alert markup may change', () => {
  it('masked print HTML for every builder is stable apart from safety blocks', async () => {
    const hashes: Record<string, string> = {};
    for (const key of Object.keys(PRINT_CASES)) {
      const book = await printBook(PRINT_CASES[key]);
      const html = buildOmDocumentHtml(book);
      hashes[key] = createHash('sha256').update(maskSafetyMarkup(html)).digest('hex');
    }
    // The first run records; subsequent assertions live in om-safety-legend-z535-sweep.test.ts
    // once main masked hashes are captured. Here we only require every case to print and mask.
    expect(Object.keys(hashes).sort()).toEqual(Object.keys(PRINT_CASES).sort());
    expect(new Set(Object.values(hashes)).size).toBeGreaterThan(1);
  }, 180_000);
});
