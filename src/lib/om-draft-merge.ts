/** Newest saved book wins. Never restore longer template text over a user deletion. */

import type { MediaMap } from './om-media';
import { mergeSectionOverrides } from './om-overrides-merge';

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

function fieldFillScore(fields: Record<string, string> | undefined): number {
  if (!fields || typeof fields !== 'object') return 0;
  let n = 0;
  Object.values(fields).forEach((v) => {
    if (typeof v === 'string' && v.trim().length > 0) n += 1;
  });
  return n;
}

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

function draftScore(d: DraftLike | null | undefined): number {
  if (!d) return 0;
  return (
    fieldFillScore(d.fields) * 10 +
    mediaFillScore(d.mediaMap) * 5 +
    customFillScore(d.customSections) * 3
  );
}

function overridesOf(d: DraftLike | null | undefined): unknown {
  if (!d) return undefined;
  if (d.sectionOverrides) return d.sectionOverrides;
  if (d.ctx && typeof d.ctx === 'object') return (d.ctx as { sectionOverrides?: unknown }).sectionOverrides;
  return undefined;
}

function isBlankCtx(ctx: Record<string, unknown> | undefined): boolean {
  if (!ctx) return false;
  return !!(ctx.blankDocument || ctx.wetTemplateId === 'blank' || ctx.psTemplateId === 'blank');
}

/** Primary (`a`) wins on every key it owns, including empty / shorter text. */
export function mergeFields(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined
): Record<string, string> {
  return { ...(b || {}), ...(a || {}) };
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
  if (customFillScore(b) > customFillScore(a)) return b;
  return a;
}

function stripBlankFlags(ctx: Record<string, unknown> | undefined): Record<string, unknown> {
  const next = { ...(ctx || {}) };
  delete next.blankDocument;
  if (next.wetTemplateId === 'blank') delete next.wetTemplateId;
  if (next.psTemplateId === 'blank') delete next.psTemplateId;
  return next;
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
      ).length
    );
  }, 0);
}

export function mergeRevisionRows(primary: unknown, secondary: unknown): unknown {
  if (revisionFill(primary) > 0) return primary;
  if (revisionFill(secondary) > 0) return secondary;
  return primary ?? secondary;
}

function assemble(primary: DraftLike, secondary: DraftLike | null): DraftLike {
  const sectionOverrides = mergeSectionOverrides(overridesOf(primary), overridesOf(secondary));
  return {
    ...primary,
    fields: mergeFields(primary.fields, secondary?.fields),
    mediaMap: mergeMediaMaps(primary.mediaMap, secondary?.mediaMap),
    customSections: mergeCustoms(primary.customSections, secondary?.customSections),
    cover: mergeCoverRecords(primary.cover, secondary?.cover),
    revisionRows: mergeRevisionRows(primary.revisionRows, secondary?.revisionRows) as unknown[],
    sectionOverrides,
    ctx: { ...(secondary?.ctx || {}), ...(primary.ctx || {}), sectionOverrides },
    savedAt: primary.savedAt || secondary?.savedAt,
    updatedAt: primary.updatedAt || secondary?.updatedAt,
  };
}

export function resolveDraftForLoad(
  server: DraftLike | null,
  local: DraftLike | null
): DraftLike | null {
  if (!server && !local) return null;

  const localBlank = isBlankCtx(local?.ctx);
  const serverBlank = isBlankCtx(server?.ctx);
  const serverScore = draftScore(server);
  const localScore = draftScore(local);

  if (serverScore > 0 && localScore === 0) return assemble(server as DraftLike, local);
  if (localScore > 0 && serverScore === 0) return assemble(local as DraftLike, server);

  if (localBlank && server && serverScore > 0 && !serverBlank) {
    const sectionOverrides = mergeSectionOverrides(overridesOf(server), overridesOf(local));
    const newestLocal = ts(local) >= ts(server);
    return {
      ...server,
      fields: newestLocal && local?.fields ? mergeFields(local.fields, server.fields) : server.fields,
      mediaMap: mergeMediaMaps(server.mediaMap, local?.mediaMap),
      customSections: mergeCustoms(server.customSections, local?.customSections),
      cover: mergeCoverRecords(server.cover, local?.cover),
      revisionRows: mergeRevisionRows(server.revisionRows, local?.revisionRows) as unknown[],
      sectionOverrides,
      ctx: { ...stripBlankFlags(local?.ctx), ...stripBlankFlags(server.ctx), sectionOverrides },
      savedAt: newestLocal ? local?.savedAt || server.savedAt : server.savedAt || local?.savedAt,
      updatedAt: newestLocal ? local?.updatedAt || server.updatedAt : server.updatedAt || local?.updatedAt,
    };
  }

  if (localBlank && (!server || serverScore === 0 || serverBlank)) return local;
  if (serverBlank && !local) return server;

  if (!server) return local;
  if (!local) return server;

  let primary: DraftLike;
  let secondary: DraftLike;
  if (localScore > 0 && serverScore > 0 && localScore !== serverScore) {
    if (localScore > serverScore) {
      primary = local;
      secondary = server;
    } else {
      primary = server;
      secondary = local;
    }
  } else if (ts(local) > ts(server)) {
    primary = local;
    secondary = server;
  } else if (ts(server) > ts(local)) {
    primary = server;
    secondary = local;
  } else if (localScore > serverScore) {
    primary = local;
    secondary = server;
  } else {
    primary = server;
    secondary = local;
  }

  return assemble(primary, secondary);
}
