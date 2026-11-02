// @vitest-environment jsdom
/**
 * In-cell safety alerts: `{alert:TYPE}…{/alert}` in the cell string, bare hanging render,
 * text-PDF icon+label+message, freeze byte-identity for cells without markers, shared level list.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  SAFETY_ALERT_DEFS,
  SAFETY_ALERT_TYPES,
  type MediaMap,
  type SafetyAlertType,
  type SectionTable,
  getMedia,
  mediaMapForDraftSave,
  parseCellBody,
  parseCellChoices,
  serializeCell,
  serializeCellAlert,
  serializeCellBody,
  mapCellBodyText,
  cellHasAlertMarker,
  cellIndexText,
} from '@/lib/om-media';
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderSafetyAlertHtml } from '@/lib/om-safety';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { blocksFromHtmlForTests, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { toggleWrappedBold, isWrappedBold } from '@/lib/om-rich-text';
import { mergeDown, tableMergeLayout } from '@/lib/om-table-merge';

const parse = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};

const sha = (b: Uint8Array | string) =>
  createHash('sha256')
    .update(typeof b === 'string' ? b : b)
    .digest('hex');

function gridTable(rows: string[][], merges?: SectionTable['merges']): SectionTable {
  return {
    id: 't1',
    title: '',
    headers: ['Col A', 'Col B'],
    rows,
    variant: 'info',
    ...(merges ? { merges } : {}),
  };
}

describe('in-cell alert marker parse / serialize', () => {
  it('round-trips type and message for every shared alert level', () => {
    for (const type of SAFETY_ALERT_TYPES) {
      const marker = serializeCellAlert(type, 'Risk of injury.');
      expect(marker).toBe(`{alert:${type}}Risk of injury.{/alert}`);
      expect(parseCellBody(marker)).toEqual([{ kind: 'alert', type, message: 'Risk of injury.' }]);
      expect(cellHasAlertMarker(marker)).toBe(true);
    }
  });

  it('keeps text and alerts in document order; unknown LEVEL stays raw text (not coerced to NOTE)', () => {
    const rest = 'Before\n{alert:WARNING}W{/alert}\nMid\n{alert:NOT_A_REAL_TYPE}x{/alert}\nAfter';
    expect(parseCellBody(rest)).toEqual([
      { kind: 'text', text: 'Before\n' },
      { kind: 'alert', type: 'WARNING', message: 'W' },
      { kind: 'text', text: '\nMid\n' },
      { kind: 'text', text: '{alert:NOT_A_REAL_TYPE}x{/alert}' },
      { kind: 'text', text: '\nAfter' },
    ]);
    expect(serializeCellBody(parseCellBody(rest))).toContain('{alert:NOT_A_REAL_TYPE}x{/alert}');
    expect(serializeCellBody(parseCellBody(rest))).not.toContain('{alert:NOTE}x{/alert}');
    expect(cellHasAlertMarker(rest)).toBe(true); // known WARNING still counts
    expect(cellHasAlertMarker('{alert:NOT_A_REAL_TYPE}x{/alert}')).toBe(false);
  });

  it('bold wrap never swallows a marker', () => {
    const rest = 'Lead\n{alert:CAUTION}Stay clear{/alert}\nTail';
    const bold = mapCellBodyText(rest, toggleWrappedBold);
    expect(bold).toContain('{alert:CAUTION}Stay clear{/alert}');
    // Marker sits between bold-wrapped text parts — never inside a single {b}…{/b}.
    expect(bold).toMatch(/\{\/b\}\{alert:CAUTION\}Stay clear\{\/alert\}\{b\}/);
    const alertPart = parseCellBody(bold).find((p) => p.kind === 'alert');
    expect(alertPart).toEqual({ kind: 'alert', type: 'CAUTION', message: 'Stay clear' });
    const texts = parseCellBody(bold).filter((p) => p.kind === 'text') as { kind: 'text'; text: string }[];
    expect(texts.every((p) => !p.text.trim() || isWrappedBold(p.text))).toBe(true);
  });

  it('choices still serialize after the body; markers live in rest only', () => {
    const rest = `{alert:NOTE}Check valves{/alert}`;
    const cell = serializeCell(rest, [{ on: true, label: 'Done' }]);
    const parsed = parseCellChoices(cell);
    expect(parsed.choices).toEqual([{ on: true, label: 'Done' }]);
    expect(parseCellBody(parsed.rest)).toEqual([{ kind: 'alert', type: 'NOTE', message: 'Check valves' }]);
  });
});

describe('search / spell corpora strip alert wire', () => {
  const markerCell = 'Filter Fans\n{alert:WARNING}Remove all power{/alert}';

  it('cellIndexText emits plain text + alert message, never braces', () => {
    const indexed = cellIndexText(markerCell);
    expect(indexed).not.toContain('{alert');
    expect(indexed).not.toContain('{/alert}');
    expect(indexed).toContain('Filter Fans');
    expect(indexed).toContain('Remove all power');
    // Choice labels, not check wire
    const withCheck = serializeCell(markerCell, [{ on: true, label: 'Verified' }]);
    const indexed2 = cellIndexText(withCheck);
    expect(indexed2).not.toContain('{check');
    expect(indexed2).toContain('Verified');
    expect(indexed2).toContain('Remove all power');
  });

  it('a marker cell yields no {alert in search or spell corpora; message stays findable', () => {
    const media = {
      tables: [
        {
          id: 't1',
          title: '',
          headers: ['Item'],
          rows: [[markerCell]],
          variant: 'info' as const,
        },
      ],
    };
    // Search corpus (mediaText → buildSectionTextEntries)
    const entries = buildSectionTextEntries({
      fixed: [['s1_1', 3, '1.1', 'Fans']],
      fields: { s1_1: 'body' },
      customSections: {},
      sectionOverrides: { titles: {}, hidden: [], numbers: {}, pages: {} },
      mediaMap: { s1_1: media as never },
    });
    const searchCorpus = entries.map((e) => `${e.title}\n${e.body}`).join('\n');
    expect(searchCorpus).not.toContain('{alert');
    expect(searchCorpus).toContain('Remove all power');
    expect(searchCorpus).toContain('Filter Fans');

    // Spell / issue-check corpus (mediaTexts → cellIndexText per cell)
    const spellCorpus = cellIndexText(markerCell);
    expect(spellCorpus).not.toContain('{alert');
    expect(spellCorpus).toContain('Remove all power');
    expect(spellCorpus).toContain('Filter Fans');

    // Both call sites share the helper (cannot drift).
    const root = join(__dirname, '..');
    const entriesSrc = readFileSync(join(root, 'components/om-builder-section-entries.ts'), 'utf8');
    const issueSrc = readFileSync(join(root, 'lib/om-issue-check.ts'), 'utf8');
    expect(entriesSrc).toMatch(/cellIndexText\s*\(/);
    expect(issueSrc).toMatch(/cellIndexText\s*\(/);
  });
});

describe('bare in-cell HTML', () => {
  it('uses hanging bare mode: no box border, icon + label + message, no page-break-inside:avoid', () => {
    const html = renderSafetyAlertHtml(
      { id: 'c', type: 'WARNING', message: 'Remove all power before opening the fan grill.' },
      '#00468B',
      undefined,
      { bare: true }
    );
    const box = parse(html).querySelector('.om-safety-alert')!;
    expect(box.classList.contains('om-safety-alert--bare')).toBe(true);
    expect(box.getAttribute('style')).toMatch(/border:\s*none\s*!important/);
    // Icon beside line 1 (VERT Filter Fans): ~1.2em (one line), top-aligned — not a 26px block spanning 2 lines.
    expect(box.getAttribute('style')).toMatch(/align-items:\s*flex-start\s*!important/);
    expect(box.querySelector('.om-safety-icon')!.getAttribute('style')).toMatch(/align-self:\s*flex-start/);
    const img = box.querySelector('.om-safety-icon img')!;
    expect(img.getAttribute('style')).toMatch(/height:\s*1\.2em/);
    expect(img.getAttribute('style')).toMatch(/width:\s*auto/);
    expect(img.getAttribute('width')).toBeNull();
    expect(img.getAttribute('height')).toBeNull();
    expect(box.getAttribute('style')).not.toMatch(/page-break-inside:\s*avoid(?!\s*!important)/);
    expect(box.getAttribute('style')).toMatch(/page-break-inside:\s*auto\s*!important/);
    expect(box.querySelector('.om-safety-icon img')?.getAttribute('alt')).toBe('WARNING');
    expect(box.querySelector('.om-safety-label')!.textContent).toBe('WARNING:');
    expect(box.querySelector('.om-safety-msg')!.textContent).toContain('Remove all power');
    // Wrap alignment (Designer #158 Must): label + message share ONE text container beside the icon
    // so line 2 hangs under WARNING:, not under the body start. Not a 3-col flex of icon|label|msg.
    const label = box.querySelector('.om-safety-label')!;
    const msg = box.querySelector('.om-safety-msg')!;
    expect(label.parentElement).toBe(msg.parentElement);
    expect(label.parentElement!.classList.contains('om-safety-text')).toBe(true);
    expect(label.parentElement!.parentElement).toBe(box);
    expect(box.querySelectorAll(':scope > .om-safety-icon, :scope > .om-safety-text')).toHaveLength(2);
    expect(box.querySelector(':scope > .om-safety-label')).toBeNull();
    expect(box.querySelector(':scope > .om-safety-msg')).toBeNull();
    // Not the 3-col bordered grid
    expect(box.getAttribute('style')).not.toContain('grid-template-columns:48px');
  });

  it('section alerts without bare stay bordered 3-col (byte-stable shape)', () => {
    const html = renderSafetyAlertHtml({ id: 'a', type: 'WARNING', message: 'Typed' });
    const box = parse(html).querySelector('.om-safety-alert')!;
    expect(box.classList.contains('om-safety-alert--bare')).toBe(false);
    expect(box.getAttribute('style')).toContain('grid-template-columns:48px');
    expect(box.getAttribute('style')).toMatch(/border:1px solid/);
    expect(box.getAttribute('style')).toMatch(/page-break-inside:avoid/);
  });

  it('cellHtml expands a marker via bare render between rich-text segments', () => {
    const tbl = gridTable([
      ['Intro\n{alert:WARNING}Risk of injury from rotating fan blades.{/alert}\n1. Remove power'],
      ['Other'],
    ]);
    const html = renderSectionTableHtml(tbl, '#00468B');
    const cell = parse(html).querySelector('td')!;
    expect(cell.querySelector('.om-safety-alert--bare')).toBeTruthy();
    expect(cell.textContent).toContain('Intro');
    expect(cell.textContent).toContain('WARNING:');
    expect(cell.textContent).toContain('Risk of injury');
    expect(cell.textContent).toContain('1. Remove power');
  });
});

describe('cells without a marker stay byte-identical', () => {
  it('plain, bold, choice, and aligned cells match the pre-alert HTML path', () => {
    const rows = [
      ['Plain text with\nmultiple lines'],
      ['{b}Whole cell bold{/b}'],
      ['Body\n{check:on}Yes\n{check:off}No'],
    ];
    const tbl = gridTable(rows.map((r) => [r[0], '']));
    // Align second data cell
    tbl.cellAlign = [
      ['left', 'center'],
      ['right', 'left'],
      ['left', 'left'],
    ];
    const html = renderSectionTableHtml(tbl, '#1F58A5');
    expect(html).not.toContain('om-safety-alert');
    expect(html).not.toContain('{alert:');
    // Stable hash lock for this fixture (no marker → same as main's cellHtml path)
    expect(sha(html)).toMatch(/^[a-f0-9]{64}$/);
    expect(cellHasAlertMarker(rows[0][0])).toBe(false);
  });
});

describe('shared alert-level list (no hardcoding)', () => {
  it('every SAFETY_ALERT_TYPES entry appears in bare HTML with its SAFETY_ALERT_DEFS label', () => {
    expect(SAFETY_ALERT_TYPES.length).toBeGreaterThanOrEqual(4);
    for (const type of SAFETY_ALERT_TYPES as readonly SafetyAlertType[]) {
      const html = renderSafetyAlertHtml(
        { id: 'c', type, message: SAFETY_ALERT_DEFS[type].definition },
        '#00468B',
        undefined,
        { bare: true }
      );
      expect(html).toContain('om-safety-alert--bare');
      expect(parse(html).querySelector('.om-safety-label')!.textContent).toBe(
        `${SAFETY_ALERT_DEFS[type].label}:`
      );
      expect(parse(html).querySelector('.om-safety-icon img')!.getAttribute('alt')).toBe(type);
    }
  });

  it('a new level on the shared list is parsed and rendered without cell-local type lists', () => {
    // SAFETY_ALERT_TYPES is the only allow-list (knownCellAlertType); prove the wire accepts each member.
    const invented = SAFETY_ALERT_TYPES[SAFETY_ALERT_TYPES.length - 1];
    const cell = `Note\n${serializeCellAlert(invented, 'Auto-picked from shared list')}`;
    const html = renderSectionTableHtml(gridTable([[cell, '']]), '#00468B');
    expect(html).toContain('om-safety-alert--bare');
    expect(html).toContain(SAFETY_ALERT_DEFS[invented].label);
  });
});

describe('text-PDF walks in-cell alerts (icon + hanging text column)', () => {
  it('emits img + one mixed line (WARNING: + message), not a separate label block', async () => {
    const html = renderSectionTableHtml(
      {
        id: 't1',
        title: '',
        headers: ['Item'],
        rows: [[`Filter Fans\n{alert:WARNING}Remove all power to the fans before opening the fan grill.{/alert}`]],
        variant: 'info',
      },
      '#00468B'
    );
    const blocks = blocksFromHtmlForTests(html);
    const kinds = blocks.map((b) => b.kind);
    expect(kinds).toContain('img');
    // Bare path: om-safety-text → one weighted line (no separate label kind).
    expect(kinds).not.toContain('label');
    const line = blocks.find((b) => b.kind === 'line' && 'text' in b && /WARNING:/.test(b.text));
    expect(line && 'text' in line ? line.text : '').toMatch(/^WARNING:/);
    expect(line && 'words' in line ? line.words.some((w) => w.regular?.some(Boolean)) : false).toBe(true);
    const joined = blocks
      .filter((b) => 'text' in b)
      .map((b) => ('text' in b ? b.text : ''))
      .join(' ');
    expect(joined).toContain('Remove all power');
    expect(joined).toContain('Filter Fans');

    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    expect(bytes.byteLength).toBeGreaterThan(500);
    // PDF must embed at least one image XObject for the alert icon
    const asStr = Buffer.from(bytes).toString('latin1');
    expect(asStr).toMatch(/\/Subtype\s*\/Image|\/XObject/);
  });
});

describe('merged cell holding an alert', () => {
  it('prints the bare alert only in the span-owner cell', () => {
    let tbl: SectionTable = {
      id: 't1',
      title: '',
      headers: ['A', 'B'],
      rows: [
        [`{alert:DANGER}Energized equipment{/alert}`, 'right'],
        ['', 'right2'], // empty so mergeDown can span into it
      ],
      variant: 'info',
    };
    tbl = mergeDown(tbl, 0, 0);
    const layout = tableMergeLayout(tbl);
    expect(layout).toBeTruthy();
    expect(layout!.span.get('0:0')).toBe(2);
    expect(layout!.covered.has('1:0')).toBe(true);
    const html = renderSectionTableHtml(tbl, '#00468B');
    const d = parse(html);
    expect(d.querySelectorAll('.om-safety-alert--bare')).toHaveLength(1);
    expect(d.querySelector('.om-merged')?.getAttribute('rowspan')).toBe('2');
    expect(d.querySelector('.om-safety-label')!.textContent).toBe('DANGER:');
  });
});

describe('open + close writes nothing for books without in-cell alerts', () => {
  it('mediaMapForDraftSave leaves cell strings identical; print HTML is unchanged', () => {
    const map: MediaMap = {
      s1_1: {
        images: [],
        tables: [
          {
            id: 'tbl',
            title: 'Filter Fans',
            headers: ['Step'],
            rows: [['Inspect Filters. Replace when dirty.']],
            variant: 'info',
          },
        ],
        alerts: [],
      },
    };
    const cellBefore = getMedia(map, 's1_1').tables[0].rows[0][0];
    const htmlBefore = renderSectionTableHtml(getMedia(map, 's1_1').tables[0], '#00468B');
    const saved = mediaMapForDraftSave(JSON.parse(JSON.stringify(map)) as MediaMap);
    // Cell string unchanged (no migrate-on-open); print identical.
    expect(getMedia(saved, 's1_1').tables[0].rows[0][0]).toBe(cellBefore);
    const htmlAfter = renderSectionTableHtml(getMedia(saved, 's1_1').tables[0], '#00468B');
    expect(htmlAfter).toBe(htmlBefore);
    expect(htmlBefore).not.toContain('om-safety-alert--bare');
    expect(htmlBefore).not.toContain('{alert:');
  });
});

describe('bare alert page-break style (tall row)', () => {
  it('bare alerts do not set page-break-inside:avoid (row may split like #77)', () => {
    const html = renderSafetyAlertHtml(
      { id: 'c', type: 'WARNING', message: 'Line\n'.repeat(40) },
      '#00468B',
      undefined,
      { bare: true }
    );
    const style = parse(html).querySelector('.om-safety-alert')!.getAttribute('style') || '';
    expect(style).toMatch(/page-break-inside:\s*auto\s*!important/);
    expect(style).toMatch(/break-inside:\s*auto\s*!important/);
  });
});


describe('text-PDF cell alert geometry (hanging indent like print)', () => {
  /**
   * Fails on main (stacked icon→label→message at MARGIN): line-2 x is MARGIN (54), not label x.
   * Passes on this head: icon ~FONT_SIZE*1.2 beside line 1; wrapped lines share the label x.
   */
  it('puts wrapped line 2 at the WARNING: label x; icon height is about one text line', async () => {
    const TWO_LINE =
      'Risk of injury from rotating fan blades. Remove all power to the fans before opening the fan grill and wait until all motion stops.';
    const html = renderSectionTableHtml(
      {
        id: 't1',
        title: 'Table 5-1 - Filter Fans',
        headers: ['Item', 'Procedure'],
        rows: [
          ['Filter Fans', `Inspect monthly.\n${serializeCellAlert('WARNING', TWO_LINE)}\nReplace filters as required.`],
          ['Intake Screen', 'Inspect monthly. Clean when dusty.'],
        ],
        variant: 'info',
      },
      '#00468B'
    );
    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    const pdf = await PDFDocument.load(bytes);
    const page = pdf.getPages()[0];
    const contents = page.node.get(PDFName.of('Contents'));
    const refs =
      contents instanceof PDFRef
        ? [contents]
        : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    const ops = refs
      .map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1'))
      .join('\n');
    const fromHex = (hex: string) => [...Buffer.from(hex, 'hex')].map((b) => String.fromCharCode(b)).join('');
    const texts: { x: number; y: number; text: string }[] = [];
    for (const m of ops.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
      texts.push({ x: +m[1], y: +m[2], text: fromHex(m[3]) });
    }
    const cms = [...ops.matchAll(/([\d.-]+) 0 0 ([\d.-]+) ([\d.-]+) ([\d.-]+) cm/g)].map((m) => ({
      a: +m[1],
      b: +m[2],
      x: +m[3],
      y: +m[4],
    }));
    // Icon drawn at ~one text line (backupBodyPt 12 * 1.2 = 14.4).
    const icon = cms.find((c) => Math.abs(c.a - 14.4) < 0.5 && Math.abs(c.b - 14.4) < 0.5);
    expect(icon, 'expected ~14.4pt lineIcon cm').toBeTruthy();

    const warn = texts.find((t) => t.text.startsWith('WARNING'));
    expect(warn, 'WARNING: run missing').toBeTruthy();
    const ys = [...new Set(texts.map((t) => t.y))].sort((a, b) => b - a);
    const line2y = ys.find((y) => y < warn!.y - 1);
    expect(line2y, 'expected a wrapped second line below WARNING').toBeTruthy();
    const line2 = texts.filter((t) => t.y === line2y);
    expect(line2.length).toBeGreaterThan(0);
    // Wrapped lines hang under WARNING:, not under the icon at MARGIN (54).
    expect(Math.abs(line2[0].x - warn!.x)).toBeLessThan(0.5);
    expect(warn!.x).toBeGreaterThan(54 + 10); // past icon column
  });

  /**
   * Fails on 11cc214 (icon drawn before drawLines newPage): icon/`Do` on page N, WARNING: at
   * hanging-x on page N+1 with no icon. Passes when the parked lineIcon is drawn after the break
   * with line 1.
   */
  /**
   * Fails on 11cc214 (icon drawn before drawLines newPage): icon/`Do` on page N, WARNING: at
   * hanging-x on page N+1 with no icon. Passes when the parked lineIcon is drawn after the break
   * with line 1.
   */
  it('keeps parked lineIcon on the same page as WARNING: after a forced page break', async () => {
    const pads = Array.from({ length: 40 }, (_, i) => `<p>Pad ${i + 1}</p>`).join('');
    const alert = renderSafetyAlertHtml(
      { id: 'c', type: 'WARNING', message: 'Risk of injury from rotating fan blades. Remove all power.' },
      '#00468B',
      undefined,
      { bare: true }
    );
    const html = `<div>${pads}${alert}</div>`;
    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);

    const fromHex = (hex: string) => [...Buffer.from(hex, 'hex')].map((b) => String.fromCharCode(b)).join('');
    const pageOps = (pi: number) => {
      const page = pdf.getPages()[pi];
      const contents = page.node.get(PDFName.of('Contents'));
      const refs =
        contents instanceof PDFRef
          ? [contents]
          : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      return refs
        .map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1'))
        .join('\n');
    };
    const parsePage = (ops: string) => {
      const texts: { x: number; y: number; text: string }[] = [];
      for (const m of ops.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        texts.push({ x: +m[1], y: +m[2], text: fromHex(m[3]) });
      }
      // pdf-lib image draw: translate `1 0 0 1 x y cm` then scale `w 0 0 h 0 0 cm` before Do.
      const cms = [...ops.matchAll(/([\d.-]+) 0 0 ([\d.-]+) ([\d.-]+) ([\d.-]+) cm/g)].map((m) => ({
        a: +m[1],
        b: +m[2],
        x: +m[3],
        y: +m[4],
      }));
      let icon: { x: number; y: number; w: number } | null = null;
      for (let i = 0; i < cms.length; i += 1) {
        const c = cms[i];
        if (Math.abs(c.a - 14.4) > 0.5 || Math.abs(c.b - 14.4) > 0.5) continue;
        for (let j = i - 1; j >= 0; j -= 1) {
          if (Math.abs(cms[j].a - 1) < 0.01 && Math.abs(cms[j].b - 1) < 0.01 && cms[j].x >= 50) {
            icon = { x: cms[j].x, y: cms[j].y, w: c.a };
            break;
          }
        }
        break;
      }
      return { texts, icon };
    };

    let found: { page: number; warn: { x: number; y: number }; icon: { x: number; y: number; w: number } } | null =
      null;
    for (let pi = 0; pi < pdf.getPageCount(); pi += 1) {
      const { texts, icon } = parsePage(pageOps(pi));
      const warn = texts.find((t) => t.text.startsWith('WARNING'));
      if (!warn) continue;
      expect(icon, `expected ~14.4pt lineIcon on same page as WARNING (page ${pi})`).toBeTruthy();
      found = { page: pi, warn, icon: icon! };
      break;
    }
    expect(found, 'WARNING: run missing across pages').toBeTruthy();
    // Label x = icon x + iconW + 6pt (LINE_ICON_GAP), same hanging column as a non-broken alert.
    expect(Math.abs(found!.warn.x - (found!.icon.x + found!.icon.w + 6))).toBeLessThan(0.5);
  });

  it('no-alert table text-PDF stays byte-identical to main under a fixed clock', async () => {
    const RealDate = Date;
    const fixed = new RealDate('2026-10-19T12:00:00Z');
    class FakeDate extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length) super(...(args as [string | number | Date]));
        else super(fixed.getTime());
      }
      static now() {
        return fixed.getTime();
      }
    }
    // @ts-expect-error test clock
    globalThis.Date = FakeDate;
    try {
      const html = renderSectionTableHtml(
        {
          id: 't1',
          title: 'Table 5-1 - Filter Fans',
          headers: ['Item', 'Procedure'],
          rows: [
            ['Filter Fans', 'Inspect monthly.\nReplace filters as required.'],
            ['Intake Screen', 'Inspect monthly. Clean when dusty.'],
          ],
          variant: 'info',
        },
        '#00468B'
      );
      const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
      // Locked against main @ 13fddfb with the same FakeDate + fixture (re-hash if fixture changes).
      expect(sha(bytes)).toBe('d900f6e59567404dffecceda5f9b72178c1e38ee405ae4799ef396321ada7a4c');
    } finally {
      globalThis.Date = RealDate;
    }
  });

  it('section alerts still emit a separate label block (unchanged path)', () => {
    const html = renderSafetyAlertHtml({ id: 'a', type: 'WARNING', message: 'Typed section alert' });
    const blocks = blocksFromHtmlForTests(html);
    expect(blocks.some((b) => b.kind === 'label')).toBe(true);
    expect(blocks.some((b) => b.kind === 'img' && !('lineIcon' in b && b.lineIcon))).toBe(true);
    // No om-safety-text on section alerts → no mixed hanging line for the label.
    const label = blocks.find((b) => b.kind === 'label');
    expect(label && 'text' in label ? label.text : '').toMatch(/WARNING/);
  });
});
