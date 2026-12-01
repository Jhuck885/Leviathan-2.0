

import type { MediaMap, SectionPdfAttachment, SectionTable } from './om-media';
import { sectionTextBoxes, withCellImages } from './om-media';
import { localCopyIdentityDiffers } from './om-book-identity';

export type DraftLike = {
  fields?: Record<string, string>;
  customSections?: unknown;
  mediaMap?: MediaMap;
  cover?: Record<string, unknown>;
  revisionRows?: unknown[];
  ctx?: Record<string, unknown>;
  sectionOverrides?: unknown;
  savedAt?: string;
  updatedAt?: string;
  createdAt?: string;
};

function ts(d: DraftLike | null | undefined): number {
  if (!d) return 0;
  const raw = d.savedAt || d.updatedAt || '';
  const n = Date.parse(raw);
  return Number.isFinite(n) ? n : 0;
}

function hasPayload(dataUrl: string | undefined): boolean {
  return !!(dataUrl && dataUrl.length > 32);
}

export function mergeMediaMaps(base: MediaMap | undefined, fill: MediaMap | undefined): MediaMap {
  const out: MediaMap = { ...(base || {}) };
  if (!fill) return out;
  const keys = new Set([...Object.keys(out), ...Object.keys(fill)]);
  keys.forEach((key) => {
    const f = fill[key];
    const b = out[key] || { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
    if (!f) {
      out[key] = b;
      return;
    }
    const images = (b.images || []).map((img) => {
      if (hasPayload(img.dataUrl)) return img;
      const match = (f.images || []).find((x) => x.id === img.id);
      if (match && hasPayload(match.dataUrl)) return { ...img, dataUrl: match.dataUrl };
      return img;
    });
    (f.images || []).forEach((img) => {
      if (!images.some((x) => x.id === img.id) && hasPayload(img.dataUrl)) images.push(img);
    });
    const hmiPlates = (b.hmiPlates || []).map((p) => {
      if (hasPayload(p.dataUrl)) return p;
      const match = (f.hmiPlates || []).find((x) => x.id === p.id);
      if (match && hasPayload(match.dataUrl)) return { ...p, dataUrl: match.dataUrl };
      return p;
    });
    (f.hmiPlates || []).forEach((p) => {
      if (!hmiPlates.some((x) => x.id === p.id) && hasPayload(p.dataUrl)) hmiPlates.push(p);
    });
    const tables = fillTableCellImages(
      (b.tables && b.tables.length ? b.tables : null) ||
        (f.tables && f.tables.length ? f.tables : null) ||
        [],
      f.tables
    );
    const alerts =
      (b.alerts && b.alerts.length ? b.alerts : null) ||
      (f.alerts && f.alerts.length ? f.alerts : null) ||
      [];
    out[key] = {
      images,
      tables,
      alerts,
      pdfs: fillPdfBytes(b.pdfs && b.pdfs.length ? b.pdfs : f.pdfs, f.pdfs),
      hmiPlates,
      ...(sectionTextBoxes(b).length || sectionTextBoxes(f).length
        ? { textBoxes: sectionTextBoxes(b).length ? sectionTextBoxes(b) : sectionTextBoxes(f) }
        : {}),
      ...(b.bodyAlign || f.bodyAlign ? { bodyAlign: b.bodyAlign || f.bodyAlign } : {}),
      ...(Array.isArray(b.pageFlow) && b.pageFlow.length
        ? { pageFlow: b.pageFlow }
        : Array.isArray(f.pageFlow) && f.pageFlow.length
          ? { pageFlow: f.pageFlow }
          : {}),
      ...((out[key] ? b.safetyLegend : f.safetyLegend) === true ? { safetyLegend: true } : {}),
      ...((out[key] ? b.startOnNewPage : f.startOnNewPage) === true ? { startOnNewPage: true } : {}),
      ...(() => {
        const order = out[key] ? b.blockOrder : f.blockOrder;
        return Array.isArray(order) ? { blockOrder: order } : {};
      })(),
      ...((out[key] ? b.imagesJoined : f.imagesJoined) === true ? { imagesJoined: true } : {}),
    };
  });
  return out;
}

/**
 * Keep local PDF bytes when the chosen entry was stripped (draft storage drops PDF bodies).
 * Only session-only PDFs (no storage key) get bytes back; a stored PDF stays a reference,
 * so an older local copy that still holds its bytes never puts them back in memory.
 */
function fillPdfBytes(
  current: SectionPdfAttachment[] | undefined,
  previous: SectionPdfAttachment[] | undefined
): SectionPdfAttachment[] {
  return (current || []).map((p) => {
    if (hasPayload(p.dataUrl) || p.blob?.pathname) return p;
    const match = (previous || []).find((item) => item.id === p.id);
    return match && hasPayload(match.dataUrl) ? { ...p, dataUrl: match.dataUrl } : p;
  });
}

function tableRowKey(row: string[] | undefined): string {
  return (row || []).join('\0');
}

function fillTableCellImages(current: SectionTable[], previous: SectionTable[] | undefined): SectionTable[] {
  return (current || []).map((t) => {
    // Legacy tables with no cellImages field stay unchanged (no backfill on open).
    if (!t.cellImages) return t;
    const match = (previous || []).find((x) => x.id === t.id);
    if (!match?.cellImages) return t;
    const prevKeys = (match.rows || []).map(tableRowKey);
    const curKeys = (t.rows || []).map(tableRowKey);
    const prevCounts = new Map<string, number>();
    prevKeys.forEach((k) => prevCounts.set(k, (prevCounts.get(k) || 0) + 1));
    const sameShape = curKeys.length === prevKeys.length && curKeys.every((k, i) => k === prevKeys[i]);
    const cols = Math.max(t.headers.length, 1);
    const grid = t.rows.map((_, ri) => {
      let prevRow: (string | null)[] | undefined;
      if (sameShape) {
        prevRow = match.cellImages?.[ri];
      } else {
        const key = curKeys[ri];
        if (key && prevCounts.get(key) === 1) {
          prevRow = match.cellImages?.[prevKeys.indexOf(key)];
        }
      }
      return Array.from({ length: cols }, (_, ci) => {
        const cur = t.cellImages?.[ri]?.[ci];
        if (typeof cur === 'string' && cur.length) return cur;
        if (cur === null) return null;
        if (!prevRow) return cur ?? '';
        const prev = prevRow[ci];
        return typeof prev === 'string' && prev.length ? prev : cur ?? '';
      });
    });
    return withCellImages(t, grid);
  });
}

function fillMissingPictureBytes(newer: MediaMap | undefined, older: MediaMap | undefined): MediaMap {

  const out: MediaMap = { ...(newer || {}) };
  if (!older) return out;
  Object.keys(out).forEach((key) => {
    const current = out[key];
    const previous = older[key];
    if (!current || !previous) return;
    out[key] = {
      ...current,
      images: (current.images || []).map((img) => {
        if (hasPayload(img.dataUrl)) return img;
        const match = (previous.images || []).find((item) => item.id === img.id);
        return match && hasPayload(match.dataUrl) ? { ...img, dataUrl: match.dataUrl } : img;
      }),
      ...(current.pdfs ? { pdfs: fillPdfBytes(current.pdfs, previous.pdfs) } : {}),
      hmiPlates: (current.hmiPlates || []).map((plate) => {
        if (hasPayload(plate.dataUrl)) return plate;
        const match = (previous.hmiPlates || []).find((item) => item.id === plate.id);
        return match && hasPayload(match.dataUrl) ? { ...plate, dataUrl: match.dataUrl } : plate;
      }),
      ...(current.tables ? { tables: fillTableCellImages(current.tables, previous.tables) } : {}),
    };
  });
  return out;
}


/**
 * The load keeps this browser's copy (no server copy, or this browser's is as new or newer).
 * `localShiftMs` moves this browser's savedAt into server time when its clock is clearly off
 * (see loadClockShift); 0 compares them as they are.
 *
 * A copy whose template identity differs from the server copy's never wins, however new: it was
 * made under another division's or template's context (see om-book-identity). Only an explicit
 * identity change (`identityChange`: a Blank Doc not saved yet) lets it.
 */
export function localCopyWins(
  server: DraftLike | null,
  local: DraftLike | null,
  localShiftMs = 0,
  opts: { identityChange?: boolean } = {}
): boolean {
  if (!local) return false;
  if (!server) return true;
  if (!opts.identityChange && localCopyIdentityDiffers(server.ctx, local.ctx, docOfDraft(server, local))) return false;
  const l = ts(local);
  return (l ? l + localShiftMs : 0) >= ts(server);
}

function docOfDraft(server: DraftLike, local: DraftLike): string {
  for (const d of [server, local]) {
    const c = d.ctx;
    const n = c && typeof c === 'object' ? String(c.documentNumber || c.num || '').trim() : '';
    if (n) return n;
  }
  return '';
}

export function resolveDraftForLoad(
  server: DraftLike | null,
  local: DraftLike | null,
  localShiftMs = 0
): DraftLike | null {
  if (!server && !local) return null;
  if (!server) return local;
  if (!local) return server;
  // A local copy with another identity is set aside by the caller; it fills nothing in here either.
  if (localCopyIdentityDiffers(server.ctx, local.ctx, docOfDraft(server, local))) return server;

  const newer = localCopyWins(server, local, localShiftMs) ? local : server;
  const older = newer === local ? server : local;
  return {
    ...newer,
    mediaMap: fillMissingPictureBytes(newer.mediaMap, older.mediaMap),
    cover: mergeCoverRecords(newer.cover, older.cover),
    savedAt: newer.savedAt || older.savedAt,
    updatedAt: newer.updatedAt || older.updatedAt,
    createdAt: server.createdAt || local.createdAt,
  };
}
function coverImage(cover: Record<string, unknown> | undefined): string {
  const img = String(cover?.systemImageDataUrl || '');
  return img.length > 32 ? img : '';
}

export function mergeCoverRecords(
  primary: Record<string, unknown> | undefined,
  secondary: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const p = primary && typeof primary === 'object' ? primary : undefined;
  const s = secondary && typeof secondary === 'object' ? secondary : undefined;
  if (!p && !s) return undefined;
  const base = { ...(s || {}), ...(p || {}) };
  const img = coverImage(p) || coverImage(s);
  if (img) base.systemImageDataUrl = img;
  return base;
}

function revisionFill(rows: unknown): number {
  if (!Array.isArray(rows)) return 0;
  return rows.reduce((n, row) => {
    if (!row || typeof row !== 'object') return n;
    const rec = row as Record<string, unknown>;
    return (
      n +
      ['issue', 'revision', 'date', 'revisedSections', 'description'].filter((k) =>
        String(rec[k] || '').trim()
      ).length +
      Object.values((rec.extra as Record<string, unknown>) || {}).filter((v) => String(v || '').trim()).length
    );
  }, 0);
}

export function mergeRevisionRows(primary: unknown, secondary: unknown): unknown {
  if (revisionFill(primary) > 0) return primary;
  if (revisionFill(secondary) > 0) return secondary;
  return primary ?? secondary;
}
