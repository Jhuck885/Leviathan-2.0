/**
 * When reopening a draft, Neon may have an older/stripped row while this browser
 * still has a fuller local mirror. NEVER let an empty primary wipe filled secondary.
 */

import type { MediaMap } from './om-media';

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

/** Count non-empty text fields — used to prefer the richer draft. */
function fieldFillScore(fields: Record<string, string> | undefined): number {
  if (!fields || typeof fields !== 'object') return 0;
  let n = 0;
  Object.values(fields).forEach((v) => {
    if (typeof v === 'string' && v.trim().length > 0) n += 1;
  });
  return n;
}

/** Count images + tables + alerts across mediaMap. */
function mediaFillScore(map: MediaMap | undefined): number {
  if (!map || typeof map !== 'object') return 0;
  let n = 0;
  Object.values(map).forEach((m) => {
    if (!m) return;
    n += (m.images || []).filter((i) => hasPayload(i.dataUrl)).length;
    n += (m.tables || []).length;
    n += (m.alerts || []).length;
    n += (m.hmiPlates || []).filter((p) => hasPayload(p.dataUrl)).length;
  });
  return n;
}

function customFillScore(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  let n = 0;
  Object.values(raw as Record<string, unknown[]>).forEach((list) => {
    if (Array.isArray(list)) n += list.length;
  });
  return n;
}

/** Merge text fields key-by-key — never replace non-empty with empty. */
export function mergeFields(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined
): Record<string, string> {
  const out: Record<string, string> = { ...(a || {}) };
  if (!b) return out;
  Object.entries(b).forEach(([k, v]) => {
    const bv = typeof v === 'string' ? v : '';
    const av = typeof out[k] === 'string' ? out[k] : '';
    // Prefer longer non-empty content; if equal length keep primary (a)
    if (!av.trim() && bv.trim()) {
      out[k] = bv;
    } else if (av.trim() && bv.trim() && bv.trim().length > av.trim().length) {
      out[k] = bv;
    } else if (!av && bv) {
      out[k] = bv;
    }
  });
  return out;
}

/** Fill empty dataUrls on `base` from `fill` (same section keys / image ids). */
export function mergeMediaMaps(base: MediaMap | undefined, fill: MediaMap | undefined): MediaMap {
  const out: MediaMap = { ...(base || {}) };
  if (!fill) return out;

  // Union of all section keys
  const keys = new Set([...Object.keys(out), ...Object.keys(fill)]);

  keys.forEach((key) => {
    const f = fill[key];
    const b = out[key] || {
      images: [],
      tables: [],
      alerts: [],
      pdfs: [],
      hmiPlates: [],
    };
    if (!f) {
      out[key] = b;
      return;
    }

    const images = (b.images || []).map((img) => {
      if (hasPayload(img.dataUrl)) return img;
      const match = (f.images || []).find((x) => x.id === img.id);
      if (match && hasPayload(match.dataUrl)) {
        return { ...img, dataUrl: match.dataUrl };
      }
      return img;
    });

    (f.images || []).forEach((img) => {
      if (!images.some((x) => x.id === img.id) && hasPayload(img.dataUrl)) {
        images.push(img);
      }
    });

    const hmiPlates = (b.hmiPlates || []).map((p) => {
      if (hasPayload(p.dataUrl)) return p;
      const match = (f.hmiPlates || []).find((x) => x.id === p.id);
      if (match && hasPayload(match.dataUrl)) {
        return { ...p, dataUrl: match.dataUrl };
      }
      return p;
    });
    (f.hmiPlates || []).forEach((p) => {
      if (!hmiPlates.some((x) => x.id === p.id) && hasPayload(p.dataUrl)) {
        hmiPlates.push(p);
      }
    });

    // Prefer side with more tables if one is empty
    const tables =
      (b.tables && b.tables.length ? b.tables : null) ||
      (f.tables && f.tables.length ? f.tables : null) ||
      [];
    const alerts =
      (b.alerts && b.alerts.length ? b.alerts : null) ||
      (f.alerts && f.alerts.length ? f.alerts : null) ||
      [];

    out[key] = {
      images,
      tables,
      alerts,
      pdfs: (b.pdfs && b.pdfs.length ? b.pdfs : f.pdfs) || [],
      hmiPlates,
    };
  });

  return out;
}

function mergeCustoms(a: unknown, b: unknown): unknown {
  if (!a && b) return b;
  if (a && !b) return a;
  if (!a && !b) return {};
  // Prefer the side with more custom sections
  if (customFillScore(b) > customFillScore(a)) return b;
  return a;
}

/**
 * Choose the richer draft between server and localStorage mirror.
 * Richness (filled fields + media + customs) beats timestamp alone.
 * Fields always merge key-by-key so empty never wipes filled.
 */
export function resolveDraftForLoad(
  server: DraftLike | null,
  local: DraftLike | null
): DraftLike | null {
  if (!server && !local) return null;
  if (!server) return local;
  if (!local) return server;

  const serverScore =
    fieldFillScore(server.fields) * 10 +
    mediaFillScore(server.mediaMap) * 5 +
    customFillScore(server.customSections) * 3;
  const localScore =
    fieldFillScore(local.fields) * 10 +
    mediaFillScore(local.mediaMap) * 5 +
    customFillScore(local.customSections) * 3;

  // Prefer richer content; only use timestamp when scores are equal
  let primary: DraftLike;
  let secondary: DraftLike;
  if (localScore > serverScore) {
    primary = local;
    secondary = server;
  } else if (serverScore > localScore) {
    primary = server;
    secondary = local;
  } else if (ts(local) > ts(server)) {
    primary = local;
    secondary = server;
  } else {
    primary = server;
    secondary = local;
  }

  return {
    ...primary,
    fields: mergeFields(primary.fields, secondary.fields),
    mediaMap: mergeMediaMaps(primary.mediaMap, secondary.mediaMap),
    customSections: mergeCustoms(primary.customSections, secondary.customSections),
    cover: primary.cover && Object.keys(primary.cover).length
      ? primary.cover
      : secondary.cover ?? primary.cover,
    revisionRows:
      Array.isArray(primary.revisionRows) && primary.revisionRows.length
        ? primary.revisionRows
        : secondary.revisionRows ?? primary.revisionRows,
    sectionOverrides: primary.sectionOverrides ?? secondary.sectionOverrides,
    ctx: primary.ctx ?? secondary.ctx,
    savedAt: primary.savedAt || secondary.savedAt,
    updatedAt: primary.updatedAt || secondary.updatedAt,
  };
}
