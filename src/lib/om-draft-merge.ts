/**
 * When reopening a draft, Neon may have an older row (or stripped dataUrls)
 * while this browser still has a newer local mirror with figures intact.
 * Prefer the newer payload and fill empty image/HMI dataUrls from local.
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

/** Fill empty dataUrls on `base` from `fill` (same section keys / image ids). */
export function mergeMediaMaps(base: MediaMap | undefined, fill: MediaMap | undefined): MediaMap {
  const out: MediaMap = { ...(base || {}) };
  if (!fill) return out;

  Object.keys(fill).forEach((key) => {
    const f = fill[key];
    if (!f) return;
    const b = out[key] || {
      images: [],
      tables: [],
      alerts: [],
      pdfs: [],
      hmiPlates: [],
    };

    const images = (b.images || []).map((img) => {
      if (hasPayload(img.dataUrl)) return img;
      const match = (f.images || []).find((x) => x.id === img.id);
      if (match && hasPayload(match.dataUrl)) {
        return { ...img, dataUrl: match.dataUrl };
      }
      return img;
    });

    // Local-only images not yet on server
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

    out[key] = {
      images,
      tables: (b.tables && b.tables.length ? b.tables : f.tables) || [],
      alerts: (b.alerts && b.alerts.length ? b.alerts : f.alerts) || [],
      pdfs: b.pdfs || f.pdfs || [],
      hmiPlates,
    };
  });

  return out;
}

/**
 * Choose the richer draft between server and localStorage mirror.
 * Newer timestamp wins for fields/customs; media always merges both ways.
 */
export function resolveDraftForLoad(
  server: DraftLike | null,
  local: DraftLike | null
): DraftLike | null {
  if (!server && !local) return null;
  if (!server) return local;
  if (!local) return server;

  const useLocalAsPrimary = ts(local) > ts(server);
  const primary = useLocalAsPrimary ? local : server;
  const secondary = useLocalAsPrimary ? server : local;

  return {
    ...primary,
    mediaMap: mergeMediaMaps(primary.mediaMap, secondary.mediaMap),
    // Prefer non-empty custom sections from primary, fall back secondary
    customSections: primary.customSections ?? secondary.customSections,
    fields: primary.fields ?? secondary.fields,
    cover: primary.cover ?? secondary.cover,
    revisionRows: primary.revisionRows ?? secondary.revisionRows,
    sectionOverrides: primary.sectionOverrides ?? secondary.sectionOverrides,
    ctx: primary.ctx ?? secondary.ctx,
  };
}
