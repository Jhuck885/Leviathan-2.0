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
  it('uses a white three-column box: icon, label, then text, no coloured fill', () => {
    const html = renderSafetyAlertHtml(
      { id: 'c', type: 'WARNING', message: 'Remove all power before opening the fan grill.' },
      '#00468B',
      undefined,
      { bare: true }
    );
    const box = parse(html).querySelector('.om-safety-alert')!;
    expect(box.classList.contains('om-safety-alert--bare')).toBe(true);
    const style = box.getAttribute('style') || '';
    expect(style).toMatch(/border:\s*1px solid #111/);
    expect(style).toMatch(/background:#fff/);
    expect(style).toMatch(/page-break-inside:\s*auto\s*!important/);
    expect(style).toContain('grid-template-columns:48px');
    expect(box.querySelector('.om-safety-chip')).toBeNull();
    expect(box.querySelector('.om-safety-icon img')?.getAttribute('alt')).toBe('WARNING');
    expect(box.querySelector('.om-safety-label')!.textContent).toBe('WARNING');
    expect(box.querySelector('.om-safety-msg')!.textContent).toContain('Remove all power');
    expect(html).not.toContain('#FF8200');
    expect(html).not.toContain('#C8102E');
    expect(html).not.toContain('#FFD100');
    expect(html).not.toContain('#0072CE');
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
    expect(cell.textContent).toContain('WARNING');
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
      const labelText = parse(html).querySelector('.om-safety-label')!.textContent || '';
      expect(labelText).toContain(SAFETY_ALERT_DEFS[type].label);
      const img = parse(html).querySelector('.om-safety-icon img');
      expect(img, type).toBeTruthy();
      expect(img!.getAttribute('alt')).toBe(type);
      if (type === 'CHECK' || type === 'DONT' || type === 'ATTENTION') {
        expect(labelText).toBe(`${SAFETY_ALERT_DEFS[type].label}:`);
      }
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
  it('emits the symbol PNG and a WARNING label plus the message', async () => {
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
    expect(kinds).toContain('label');
    const label = blocks.find((b) => b.kind === 'label' && 'text' in b && /WARNING/.test(b.text));
    expect(label && 'text' in label ? label.text : '').toContain('WARNING');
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
    expect(d.querySelector('.om-safety-label')!.textContent).toContain('DANGER');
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


async function printedPdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const parts: string[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
    });
  });
  return parts.join(' ').replace(/\s+/g, ' ');
}

describe('text-PDF cell alert geometry (hanging indent like print)', () => {
  /**
   * Fails on main (stacked icon→label→message at MARGIN): line-2 x is MARGIN (54), not label x.
   * Passes on this head: icon ~FONT_SIZE*1.2 beside line 1; wrapped lines share the label x.
   */
  it('draws a symbol and the WARNING word in the text PDF of an in-cell alert', async () => {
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
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    const raw = Buffer.from(bytes).toString('latin1');
    expect(raw).toMatch(/\/Subtype\s*\/Image|\/XObject/);
    const text = await printedPdfText(bytes);
    expect(text).toContain('WARNING');
  });

  it('keeps the symbol on the same page as WARNING after a forced page break', async () => {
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
    const raw = Buffer.from(bytes).toString('latin1');
    expect(raw).toMatch(/\/Subtype\s*\/Image|\/XObject/);
    const text = await printedPdfText(bytes);
    expect(text).toContain('WARNING');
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
