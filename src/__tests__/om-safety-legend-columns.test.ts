// @vitest-environment jsdom
/**
 * The printed legend and section alerts are four separate white boxes:
 * icon | signal word | definition, thin black rules, original icons.
 * Order is WARNING, CAUTION, NOTE, DANGER, with the original wording and the label NOTE.
 * Canvas preview, the Chrome print document, and the text PDF all use that HTML.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { SafetyLegendPreview } from '@/components/SafetyLegendPreview';
import { OmSafetyAlertRow } from '@/components/OmSafetyAlertRow';
import { ICON_CAUTION } from '@/lib/icon-caution';
import { ICON_DANGER } from '@/lib/icon-danger';
import { ICON_NOTE } from '@/lib/icon-note';
import { ICON_WARNING } from '@/lib/icon-warning';
import { SAFETY_LEGEND_DEFAULTS, SAFETY_LEGEND_DEFAULT_ORDER } from '@/lib/om-safety-legend-defaults';
import { renderSafetyAlertHtml, renderSafetyLegendHtml } from '@/lib/om-safety';
import { blocksFromHtmlForTests, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { exportOmPdf } from '@/lib/om-pdf-export';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ICONS: Record<(typeof SAFETY_LEGEND_DEFAULT_ORDER)[number], string> = {
  DANGER: ICON_DANGER,
  WARNING: ICON_WARNING,
  CAUTION: ICON_CAUTION,
  NOTE: ICON_NOTE,
};

/** Panel fills that must not paint the boxed legend or a section alert. */
const PANEL_RGB: Array<[number, number, number]> = [
  [0xc8 / 255, 0x10 / 255, 0x2e / 255],
  [0xff / 255, 0x82 / 255, 0x00 / 255],
  [0xff / 255, 0xd1 / 255, 0x00 / 255],
  [0x00 / 255, 0x72 / 255, 0xce / 255],
];

const BODY_MESSAGE = 'Stay clear of the coupling while it is turning.';

function parse(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
}

function expectWhiteThreeColumn(box: Element, type: (typeof SAFETY_LEGEND_DEFAULT_ORDER)[number], label: string, definition: string) {
  const style = box.getAttribute('style') || '';
  expect(style).toContain('display:grid');
  expect(style).toContain('grid-template-columns:48px 96px 1fr');
  expect(style).toContain('border:1px solid #111');
  expect(style).toContain('background:#fff');
  expect(style).toContain('margin:12px 0 14px');
  expect(style).not.toMatch(/#(?:C8102E|FF8200|FFD100|0072CE)/i);
  expect(box.getAttribute('data-om-panel')).toBeNull();

  const kids = [...box.children];
  expect(kids.map((el) => el.className)).toEqual(['om-safety-icon', 'om-safety-label', 'om-safety-msg']);

  const iconStyle = kids[0].getAttribute('style') || '';
  const labelStyle = kids[1].getAttribute('style') || '';
  expect(iconStyle).toContain('border-right:1px solid #111');
  expect(labelStyle).toContain('border-right:1px solid #111');
  expect(iconStyle).not.toContain('background:');
  expect(labelStyle).not.toContain('background:');
  expect(labelStyle).not.toContain('font-style:italic');

  const img = kids[0].querySelector('img');
  expect(img).toBeTruthy();
  expect(img!.getAttribute('src')).toBe(ICONS[type]);
  expect(img!.getAttribute('alt')).toBe(type);
  expect(img!.getAttribute('width')).toBe('26');
  expect(img!.getAttribute('height')).toBe('26');
  expect(kids[1].textContent).toBe(label);
  expect(kids[2].textContent).toBe(definition);
}

function expectLegend(root: ParentNode) {
  const rows = [...root.querySelectorAll('.om-safety-legend > .om-safety-alert')];
  expect(rows).toHaveLength(4);
  rows.forEach((row, i) => {
    const def = SAFETY_LEGEND_DEFAULTS[i];
    expect(row.getAttribute('data-om-type')).toBe(def.type);
    expectWhiteThreeColumn(row, def.type, def.label, def.definition);
  });
  expect(rows.map((row) => row.querySelector('.om-safety-label')!.textContent)).toEqual([
    'WARNING',
    'CAUTION',
    'NOTE',
    'DANGER',
  ]);
  expect([...SAFETY_LEGEND_DEFAULT_ORDER]).toEqual(['WARNING', 'CAUTION', 'NOTE', 'DANGER']);
}

function legendAndBodyHtml(): string {
  return (
    renderSafetyLegendHtml() +
    renderSafetyAlertHtml({ id: 'body-1', type: 'WARNING', message: BODY_MESSAGE })
  );
}

async function printedText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const parts: string[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs =
      contents instanceof PDFRef
        ? [contents]
        : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
        parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
      }
    });
  });
  return parts.join(' ').replace(/\s+/g, ' ');
}

async function pdfFills(bytes: Uint8Array): Promise<Array<[number, number, number]>> {
  const pdf = await PDFDocument.load(bytes);
  const fills: Array<[number, number, number]> = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs =
      contents instanceof PDFRef
        ? [contents]
        : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)) {
        fills.push([Number(m[1]), Number(m[2]), Number(m[3])]);
      }
    });
  });
  return fills;
}

function nearPanel(rgb: [number, number, number]): boolean {
  return PANEL_RGB.some((p) => p.every((n, i) => Math.abs(n - rgb[i]) < 0.02));
}

async function imageSizes(bytes: Uint8Array): Promise<Array<[number, number]>> {
  const pdf = await PDFDocument.load(bytes);
  const sizes: Array<[number, number]> = [];
  pdf.context.enumerateIndirectObjects().forEach(([, obj]) => {
    if (!(obj instanceof PDFRawStream)) return;
    if (String(obj.dict.get(PDFName.of('Subtype'))) !== '/Image') return;
    // A PNG with transparency is a colour image plus a soft-mask image of the same size.
    if (!obj.dict.get(PDFName.of('SMask'))) return;
    const w = obj.dict.get(PDFName.of('Width'));
    const h = obj.dict.get(PDFName.of('Height'));
    if (w instanceof PDFNumber && h instanceof PDFNumber) sizes.push([w.asNumber(), h.asNumber()]);
  });
  return sizes.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
}

describe('safety legend columns', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('canvas: legend preview and a body alert are white three-column rows with the original icons', async () => {
    await act(async () => {
      root.render(
        createElement(
          'div',
          null,
          createElement(SafetyLegendPreview, { legend: undefined }),
          createElement(OmSafetyAlertRow, {
            alert: { id: 'body-1', type: 'WARNING', message: BODY_MESSAGE },
            onRemove: () => {},
          })
        )
      );
    });
    expectLegend(host);
    const row = host.querySelector('select[aria-label="Safety alert type"]')!.closest('.grid') as HTMLElement;
    expect(row.style.gridTemplateColumns).toBe('auto 48px 96px 1fr auto');
    const img = row.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(ICON_WARNING);
    expect(img.getAttribute('alt')).toBe('WARNING');
    expect(img.getAttribute('width')).toBe('26');
    const iconCell = img.parentElement as HTMLElement;
    const labelCell = host.querySelector('select[aria-label="Safety alert type"]')!.parentElement as HTMLElement;
    expect(iconCell.className).toContain('bg-white');
    expect(iconCell.className).toContain('border-r');
    expect(labelCell.className).toContain('bg-white');
    expect(labelCell.className).toContain('border-[#111]');
    expect(iconCell.getAttribute('style') || '').not.toMatch(/background/i);
    expect(labelCell.getAttribute('style') || '').not.toMatch(/background/i);
    expect((host.querySelector('textarea') as HTMLTextAreaElement).value).toBe(BODY_MESSAGE);

    const printed = parse(renderSafetyAlertHtml({ id: 'body-1', type: 'WARNING', message: BODY_MESSAGE }));
    expectWhiteThreeColumn(printed.querySelector('.om-safety-alert')!, 'WARNING', 'WARNING', BODY_MESSAGE);
  });

  it('Chrome print document: legend and body alert keep the white columns, icons, order and original wording', async () => {
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, _ms?: number, ...rest: unknown[]) =>
      real(fn, 0, ...rest)) as never);
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const doc = frame.contentDocument as Document;
    const print = vi.fn();
    const fake = { document: doc, print, focus: () => {}, close: () => {}, alert: () => {} };
    vi.spyOn(window, 'open').mockReturnValue(fake as unknown as Window);
    const html = legendAndBodyHtml();
    await exportOmPdf(html, 'legend.pdf', undefined, 'PS');
    expect(print).toHaveBeenCalledTimes(1);
    const rootEl = doc.getElementById('om-root')!;
    expectLegend(rootEl);
    const body = [...rootEl.querySelectorAll('.om-safety-alert')].find((el) => el.getAttribute('data-om-type') === 'WARNING' && !el.closest('.om-safety-legend'))!;
    expectWhiteThreeColumn(body, 'WARNING', 'WARNING', BODY_MESSAGE);
    expect(doc.documentElement.outerHTML).toContain('Save as PDF');
    frame.remove();
  });

  it('text PDF: same HTML, legend order and original wording, original PNG icons, no panel fill', async () => {
    const html = legendAndBodyHtml();
    const doc = parse(html);
    expectLegend(doc);
    const boxes = [...doc.querySelectorAll('.om-safety-alert')];
    expect(boxes).toHaveLength(5);
    expectWhiteThreeColumn(boxes[4], 'WARNING', 'WARNING', BODY_MESSAGE);

    const labels = blocksFromHtmlForTests(html).filter((b) => b.kind === 'label');
    expect(labels.map((b) => ('text' in b ? b.text : ''))).toEqual(['WARNING', 'CAUTION', 'NOTE', 'DANGER', 'WARNING']);
    labels.forEach((b) => {
      expect('panel' in b ? b.panel : undefined).toBeFalsy();
      expect('italic' in b ? b.italic : undefined).toBeFalsy();
    });

    const bytes = await writeOmPdfBytes(`<div id="om-root">${html}</div>`, 'legend');
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    const text = await printedText(bytes);
    let at = 0;
    for (const def of SAFETY_LEGEND_DEFAULTS) {
      const labelAt = text.indexOf(def.label, at);
      const defAt = text.indexOf(def.definition.replace(/\s+/g, ' ').trim(), labelAt);
      expect(labelAt, def.label).toBeGreaterThanOrEqual(0);
      expect(defAt, def.definition).toBeGreaterThan(labelAt);
      at = defAt;
    }
    expect(text.indexOf(BODY_MESSAGE, at)).toBeGreaterThan(at);
    const fills = await pdfFills(bytes);
    expect(fills.filter(nearPanel)).toEqual([]);
    // DANGER is 48px; WARNING and CAUTION are 40px. NOTE is SVG and is not embedded.
    // The body alert adds a second WARNING icon. Sizes are listed in PDF object order, not print order.
    expect(await imageSizes(bytes)).toEqual([
      [48, 48],
      [40, 40],
      [40, 40],
      [40, 40],
    ]);
  });
});
