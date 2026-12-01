// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  addTableColumn,
  appendTableRow,
  defaultImageTable,
  dropOversizedDraftImages,
  dropTableColumn,
  isImageColumn,
  mediaMapForDraftSave,
  moveTableRow,
  newTableId,
  removeTableRowAt,
  sanitizeBookImages,
  setTableCellImage,
  shrinkMediaMapForSave,
  type MediaMap,
  type SectionMedia,
  type SectionTable,
} from '@/lib/om-media';
import { pictureCount } from '@/lib/om-local-book-cache';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import { mergeMediaMaps, resolveDraftForLoad } from '@/lib/om-draft-merge';
import { applyTableNumber } from '@/lib/om-table-numbering';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function emptyMedia(tables: SectionTable[] = []): SectionMedia {
  return { images: [], tables, alerts: [], pdfs: [], hmiPlates: [] };
}

function imageTable(id = 'timg'): SectionTable {
  return { id, ...defaultImageTable(), title: 'HMI Screenshots' };
}

describe('image table model', () => {
  it('defaultImageTable is a numbered grid with the four columns and no cellImages', () => {
    const d = defaultImageTable();
    expect(d.variant).toBe('grid');
    expect(d.headers).toEqual(['No.', 'Screen', 'Image', 'Description']);
    expect(d.rows).toEqual([['1', '', '', '']]);
    expect(d).not.toHaveProperty('cellImages');
    expect(d.imageCols).toEqual([false, false, true, false]);
    expect(d.colWidths).toEqual([8, 18, 48, 26]);
  });

  it('row and column add/remove/move keep cellImages aligned; absent stays absent', () => {
    const plain: SectionTable = { id: 'plain', headers: ['A', 'B'], rows: [['1', '2'], ['3', '4']], variant: 'grid' };
    expect(appendTableRow(plain)).not.toHaveProperty('cellImages');
    expect(addTableColumn(plain)).not.toHaveProperty('cellImages');
    expect(dropTableColumn(plain, 0)).not.toHaveProperty('cellImages');
    expect(moveTableRow(plain, 0, 1)).not.toHaveProperty('cellImages');
    expect(removeTableRowAt(plain, 0)).not.toHaveProperty('cellImages');

    let t = setTableCellImage(imageTable(), 0, 2, PIXEL);
    expect(t.cellImages?.[0]?.[2]).toBe(PIXEL);
    t = appendTableRow(t);
    expect(t.rows).toHaveLength(2);
    expect(t.rows[1][0]).toBe('2');
    expect(t.cellImages).toHaveLength(2);
    expect(t.cellImages?.[1]?.[2]).toBeFalsy();
    expect(t.cellImages?.[0]?.[2]).toBe(PIXEL);

    t = setTableCellImage(t, 1, 2, PIXEL);
    const moved = moveTableRow(t, 0, 1);
    expect(moved.rows[0][0]).toBe('2');
    expect(moved.cellImages?.[0]?.[2]).toBe(PIXEL);
    expect(moved.rows[1][0]).toBe('1');
    expect(moved.cellImages?.[1]?.[2]).toBe(PIXEL);

    const dropped = dropTableColumn(moved, 2);
    expect(dropped.headers).toEqual(['No.', 'Screen', 'Description']);
    expect((dropped.cellImages || []).every((row) => (row || []).every((v) => !v))).toBe(true);

    t = setTableCellImage(imageTable(), 0, 2, PIXEL);
    t = addTableColumn(t, 'Notes');
    expect(t.headers.at(-1)).toBe('Notes');
    expect(t.cellImages?.[0]?.[2]).toBe(PIXEL);
    expect(t.cellImages?.[0]?.[4] ?? t.cellImages?.[0]?.[3]).toBeFalsy();
    expect((t.cellImages?.[0] || []).length).toBe(t.headers.length);

    const removed = removeTableRowAt(setTableCellImage(appendTableRow(imageTable()), 0, 2, PIXEL), 0);
    expect(removed.rows).toHaveLength(1);
    expect((removed.cellImages || []).every((row) => (row || []).every((v) => !v))).toBe(true);
  });

  it('setTableCellImage keeps an explicit null when the last image is cleared', () => {
    const t = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const cleared = setTableCellImage(t, 0, 2, null);
    expect(cleared.cellImages).toBeDefined();
    expect(cleared.cellImages?.[0]?.[2]).toBeNull();
  });
});

describe('image table persist and size budget', () => {
  it('mediaMapForDraftSave leaves a table without cellImages unchanged', () => {
    const tbl: SectionTable = { id: 't1', headers: ['A', 'B'], rows: [['x', 'y']], variant: 'grid', title: 'Pump data' };
    const map: MediaMap = { s1: emptyMedia([tbl]) };
    const saved = mediaMapForDraftSave(map);
    expect(saved.s1.tables[0]).not.toHaveProperty('cellImages');
    expect(saved.s1.tables[0]).toEqual(tbl);
  });

  it('mediaMapForDraftSave keeps a cell image and dropOversizedDraftImages can clear it', () => {
    const tbl = setTableCellImage({ id: newTableId(), ...defaultImageTable() }, 0, 2, PIXEL);
    const saved = mediaMapForDraftSave({ s1: emptyMedia([tbl]) });
    expect(saved.s1.tables[0].cellImages?.[0]?.[2]).toBe(PIXEL);

    const bulky = setTableCellImage(tbl, 0, 2, `data:image/png;base64,${'A'.repeat(4000)}`);
    const dropped = dropOversizedDraftImages({ s1: emptyMedia([bulky]) }, 100);
    expect(dropped.s1.tables[0].cellImages?.[0]?.[2]).toBeFalsy();
  });

  it('shrinkMediaMapForSave walks cell images without inventing the field on other tables', async () => {
    // JPEG under the server budget is kept as-is (no canvas decode), so this stays a unit test.
    const jpeg = 'data:image/jpeg;base64,AAAA';
    const withImg = setTableCellImage({ id: 'timg', ...defaultImageTable() }, 0, 2, jpeg);
    const plain: SectionTable = { id: 'tplain', headers: ['A'], rows: [['1']], variant: 'grid' };
    const out = await shrinkMediaMapForSave({ s1: emptyMedia([withImg, plain]) });
    expect(out.s1.tables[0].cellImages?.[0]?.[2]).toBe(jpeg);
    expect(out.s1.tables[1]).not.toHaveProperty('cellImages');
  });

  it('draft load fills missing cell image bytes from the older copy', () => {
    const withImg = setTableCellImage({ id: 'timg', ...defaultImageTable() }, 0, 2, PIXEL);
    const stripped = { ...withImg, cellImages: [['', '', '', '']] };
    const merged = mergeMediaMaps({ s1: emptyMedia([stripped]) }, { s1: emptyMedia([withImg]) });
    expect(merged.s1.tables[0].cellImages?.[0]?.[2]).toBe(PIXEL);

    const loaded = resolveDraftForLoad(
      { mediaMap: { s1: emptyMedia([stripped]) }, savedAt: '2026-11-11T12:00:00.000Z' },
      { mediaMap: { s1: emptyMedia([withImg]) }, savedAt: '2026-11-11T11:00:00.000Z' }
    );
    // The saved book opens as stored: a local copy is not merged in to fill picture bytes.
    expect(loaded?.mediaMap?.s1.tables[0].cellImages?.[0]?.[2]).toBe('');
  });
});

describe('image table render and text-PDF', () => {
  it('a table without cellImages prints the same HTML as it did before the field existed', () => {
    const tbl: SectionTable = {
      id: 't1',
      variant: 'grid',
      title: 'Pump data',
      headers: ['Item', 'Value'],
      rows: [['Flow', '100 gpm']],
    };
    const caption = applyTableNumber(tbl.title || '', 3, 1);
    const a = renderSectionTableHtml(tbl, '#00468B', caption);
    const b = renderSectionTableHtml({ ...tbl, cellImages: undefined }, '#00468B', caption);
    expect(a).toBe(b);
    expect(a).toContain('Table 3-1');
    expect(a).not.toContain('om-cell-image');
  });

  it('an image cell renders a capped img and keeps the Table M-N caption; text-PDF emits the image', () => {
    const tbl = setTableCellImage({ id: 'timg', ...defaultImageTable(), title: 'HMI Screenshots' }, 0, 2, PIXEL);
    const caption = applyTableNumber(tbl.title || '', 12, 1);
    const html = renderSectionTableHtml(tbl, '#00468B', caption);
    expect(html).toContain('Table 12-1');
    expect(html).toContain('HMI Screenshots');
    expect(html).toContain('class="om-cell-image"');
    expect(html).toContain('max-height:3.8in');
    expect(html).toContain(PIXEL);
    expect(html).toMatch(/<thead>[\s\S]*No\./);

    const blocks = blocksFromHtmlForTests(html);
    const imgs = blocks.filter((b) => b.kind === 'img');
    expect(imgs.length).toBe(1);
    expect(imgs[0]).toMatchObject({ kind: 'img', src: PIXEL });
  });
});

describe('M1 pictureCount includes cell images', () => {
  it('counts cell images and a size-budget drop is visible to pictureCount', () => {
    const fig: SectionMedia = {
      images: [{ id: 'f1', caption: '', dataUrl: PIXEL }],
      tables: [],
      alerts: [],
      pdfs: [],
      hmiPlates: [],
    };
    const tbl = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const map: MediaMap = { s1: { ...fig, tables: [tbl] } };
    expect(pictureCount(map)).toBe(2);
    expect(pictureCount({ s1: fig })).toBe(1);

    const bulky = setTableCellImage(tbl, 0, 2, `data:image/png;base64,${'A'.repeat(8000)}`);
    const live: MediaMap = { s1: emptyMedia([bulky]) };
    expect(pictureCount(live)).toBe(1);
    const sent = dropOversizedDraftImages(structuredClone(live), 100);
    expect(pictureCount(sent)).toBe(0);
    expect(pictureCount(sent) === pictureCount(live)).toBe(false);
  });
});

describe('M2 removed cell images stay removed', () => {
  it('keeps an explicit null after Remove and does not restore it on merge or load', () => {
    const withImg = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const removed = setTableCellImage(withImg, 0, 2, null);
    expect(removed.cellImages).toBeDefined();
    expect(removed.cellImages?.[0]?.[2]).toBeNull();

    const merged = mergeMediaMaps({ s1: emptyMedia([removed]) }, { s1: emptyMedia([withImg]) });
    expect(merged.s1.tables[0].cellImages?.[0]?.[2]).toBeNull();

    const loaded = resolveDraftForLoad(
      { mediaMap: { s1: emptyMedia([withImg]) }, savedAt: '2026-11-11T11:00:00.000Z' },
      { mediaMap: { s1: emptyMedia([removed]) }, savedAt: '2026-11-11T12:00:00.000Z' }
    );
    // A newer local remove is not applied automatically; the saved book keeps the stored image.
    expect(loaded?.mediaMap?.s1.tables[0].cellImages?.[0]?.[2]).toBe(PIXEL);
  });

  it('still fills a budget-stripped hole and leaves a legacy table without cellImages unchanged', () => {
    const withImg = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const stripped: SectionTable = { ...withImg, cellImages: [['', '', '', '']] };
    const merged = mergeMediaMaps({ s1: emptyMedia([stripped]) }, { s1: emptyMedia([withImg]) });
    expect(merged.s1.tables[0].cellImages?.[0]?.[2]).toBe(PIXEL);

    const plain: SectionTable = { id: 'plain', headers: ['A', 'B'], rows: [['1', '2']], variant: 'grid' };
    const olderWithImg: SectionTable = { ...plain, id: 'plain', cellImages: [[PIXEL, null]] };
    const left = mergeMediaMaps({ s1: emptyMedia([plain]) }, { s1: emptyMedia([olderWithImg]) });
    expect(left.s1.tables[0]).not.toHaveProperty('cellImages');
    expect(left.s1.tables[0].rows).toEqual([['1', '2']]);
  });
});

describe('S2 cell-image fill follows a stable row identity', () => {
  it('does not fill by index when row count differs and fills a uniquely matched moved row', () => {
    const base = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const older = appendTableRow(setTableCellImage(base, 0, 2, PIXEL));
    older.rows[1] = ['2', 'Alarms', '', 'Alarm list'];
    older.cellImages = [[null, null, PIXEL, null], [null, null, PIXEL, null]];
    older.cellImages[1][2] = `data:image/png;base64,BBB`;

    // Newer copy dropped the first row (now only Alarms) and budget-stripped the image.
    const newer: SectionTable = {
      ...older,
      rows: [['2', 'Alarms', '', 'Alarm list']],
      cellImages: [['', '', '', '']],
    };
    const merged = mergeMediaMaps({ s1: emptyMedia([newer]) }, { s1: emptyMedia([older]) });
    // Must not attach the Home/first-row image (PIXEL) to the Alarms row.
    expect(merged.s1.tables[0].cellImages?.[0]?.[2]).toBe(`data:image/png;base64,BBB`);
    expect(merged.s1.tables[0].rows).toHaveLength(1);

    // No unique row text match and different counts: do not fill.
    const unmatched: SectionTable = {
      ...older,
      rows: [['9', 'Other', '', '']],
      cellImages: [['', '', '', '']],
    };
    const skipped = mergeMediaMaps({ s1: emptyMedia([unmatched]) }, { s1: emptyMedia([older]) });
    expect(skipped.s1.tables[0].cellImages?.[0]?.[2]).toBeFalsy();
  });
});

describe('S3 image column identity', () => {
  it("keeps the upload column after a fresh table Image header is renamed to Photo", () => {
    const t = imageTable();
    expect(t.headers).toEqual(['No.', 'Screen', 'Image', 'Description']);
    expect(t.imageCols).toEqual([false, false, true, false]);
    expect(isImageColumn(t, 2)).toBe(true);
    expect(isImageColumn(t, 1)).toBe(false);
    // Fresh table: no cellImages yet. Identity must follow imageCols, not the header text.
    const renamed: SectionTable = { ...t, headers: ['No.', 'Screen', 'Photo', 'Description'] };
    expect(isImageColumn(renamed, 2)).toBe(true);
    expect(isImageColumn(renamed, 3)).toBe(false);
    const added = addTableColumn(renamed, 'Notes');
    expect(added.imageCols).toEqual([false, false, true, false, false]);
    expect(isImageColumn(added, 2)).toBe(true);
    expect(isImageColumn(added, added.headers.length - 1)).toBe(false);
    const dropped = dropTableColumn(added, 0);
    expect(dropped.headers[1]).toBe('Photo');
    expect(dropped.imageCols).toEqual([false, true, false, false]);
    expect(isImageColumn(dropped, 1)).toBe(true);
  });
});

describe('tighten image validation', () => {
  it('draft persist and book sanitize keep allowed pictures and drop disallowed data URLs', () => {
    const ok = setTableCellImage(imageTable(), 0, 2, PIXEL);
    const bad = setTableCellImage(imageTable('tbad'), 0, 2, 'data:image/svg+xml;base64,PHN2Zy8+');
    const saved = mediaMapForDraftSave({ s1: emptyMedia([ok, bad]) });
    expect(saved.s1.tables[0].cellImages?.[0]?.[2]).toBe(PIXEL);
    expect(saved.s1.tables[1].cellImages?.[0]?.[2]).toBeFalsy();

    const body = {
      mediaMap: {
        s1: emptyMedia([bad]),
      },
      cover: { systemImageDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' },
    };
    const clean = sanitizeBookImages(body);
    expect((clean.mediaMap as MediaMap).s1.tables[0].cellImages?.[0]?.[2]).toBeFalsy();
    expect((clean.cover as { systemImageDataUrl?: string }).systemImageDataUrl).toBeFalsy();
  });
});
