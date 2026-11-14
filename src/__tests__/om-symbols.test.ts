import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { insertSymbolText, OM_SYMBOL_GROUPS, OM_SYMBOLS } from '@/lib/om-symbols';
import { getMedia, mediaMapForDraftSave, parseCellChoices, serializeCell, type MediaMap } from '@/lib/om-media';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const ARROWS = ['\u2190', '\u2192', '\u2191', '\u2193', '\u2197', '\u2198'];

describe('Symbol list', () => {
  it('groups units, then arrow pairs, then marks, without changing glyphs', () => {
    expect(OM_SYMBOL_GROUPS.map((g) => g.id)).toEqual(['units', 'arrows', 'marks']);
    expect(OM_SYMBOLS.map((s) => `${s.category}:${s.name} ${s.value}`)).toEqual([
      'units:Degree °',
      'units:Micron µm',
      'units:Diameter Ø',
      'units:Delta (change) Δ',
      'arrows:Left ←',
      'arrows:Right →',
      'arrows:Up ↑',
      'arrows:Down ↓',
      'arrows:Up-right ↗',
      'arrows:Down-right ↘',
      'marks:Check ✓',
      'marks:Copyright ©',
      'marks:Trademark ™',
    ]);
    expect(OM_SYMBOLS.filter((s) => s.category === 'arrows').map((s) => s.value)).toEqual(ARROWS);
  });

  it('Format menu, table toolbar, and captions share the same list', () => {
    const format = readFileSync('src/components/FormatMenu.tsx', 'utf8');
    expect(format).toMatch(/OM_SYMBOLS/);
    expect(format).toMatch(/from '@\/lib\/om-symbols'/);
    for (const f of [
      'src/components/RichTextArea.tsx',
      'src/components/SectionMediaControls.tsx',
      'src/components/OmScriptButtons.tsx',
    ]) {
      const src = readFileSync(f, 'utf8');
      expect(src).toMatch(/FormatMenu/);
      expect(src).not.toMatch(/aria-label="Symbol"/);
    }
  });

  it('inserts at the caret or over a selection', () => {
    expect(insertSymbolText('Pump  on', 5, 5, '\u2192')).toEqual({ text: 'Pump \u2192 on', caret: 6 });
    expect(insertSymbolText('Flow XX', 5, 7, '\u2197')).toEqual({ text: 'Flow \u2197', caret: 6 });
    expect(insertSymbolText('', 9, 9, '\u00B5m')).toEqual({ text: '\u00B5m', caret: 2 });
  });
});

describe('table cell with symbols round-trips through save', () => {
  it('keeps the inserted symbols through save, reload and render', () => {
    let cell = 'Valve {b}A{/b} open';
    for (const sym of ARROWS) cell = insertSymbolText(cell, cell.length, cell.length, ' ' + sym).text;
    const parsed = parseCellChoices(cell);
    const stored = serializeCell(parsed.rest, parsed.choices);
    const map: MediaMap = {
      s6: { images: [], alerts: [], tables: [{ id: 't1', title: 'Table 6-2', headers: ['Item', 'Direction'], colWidths: [50, 50], rows: [['Flow', stored]], variant: 'grid' }] },
    } as unknown as MediaMap;
    const reloaded = JSON.parse(JSON.stringify(mediaMapForDraftSave(map))) as MediaMap;
    expect(getMedia(reloaded, 's6').tables[0].rows[0][1]).toBe('Valve {b}A{/b} open \u2190 \u2192 \u2191 \u2193 \u2197 \u2198');

    const ctx = { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
    const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
    const html = buildOmDocumentHtml({ ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx), fields: {}, fixed: tpl.fixed, customSections: {}, mediaMap: reloaded, sectionOverrides: emptySectionOverrides() });
    expect(html).toContain('\u2190 \u2192 \u2191 \u2193 \u2197 \u2198');
  });
});

describe('delta and diameter round-trip through save', () => {
  it('keeps \u0394 and \u00D8 in a cell and in body text through save, reload and render', () => {
    let cell = 'Pipe';
    for (const sym of ['\u0394', '\u00D8']) cell = insertSymbolText(cell, cell.length, cell.length, ' ' + sym).text;
    expect(cell).toBe('Pipe \u0394 \u00D8');
    const map: MediaMap = {
      s6: { images: [], alerts: [], tables: [{ id: 't1', title: 'Table 6-2', headers: ['Item', 'Value'], colWidths: [50, 50], rows: [['Pipe', cell]], variant: 'grid' }] },
    } as unknown as MediaMap;
    const reloaded = JSON.parse(JSON.stringify(mediaMapForDraftSave(map))) as MediaMap;
    expect(getMedia(reloaded, 's6').tables[0].rows[0][1]).toBe('Pipe \u0394 \u00D8');
    const ctx = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
    const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
    const html = buildOmDocumentHtml({ ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx), fields: {}, fixed: tpl.fixed, customSections: {}, mediaMap: reloaded, sectionOverrides: emptySectionOverrides() });
    expect(html).toContain('Pipe \u0394 \u00D8');
  });
});
