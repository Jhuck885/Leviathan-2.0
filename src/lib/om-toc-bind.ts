import type { TocEntry, FixedSection } from './om-template';
import { type MediaMap, getMedia } from './om-media';
import { estimateSectionCost, stampLiveTocPages } from './om-toc-live-pages';

type CustomLike = { sectionNum: string; content?: string; id?: string };

export function bindLiveTocPages(opts: {
  entries: TocEntry[];
  isPackMajor: (m: number) => boolean;
  fixed: FixedSection[];
  fields: Record<string, string>;
  mediaMap: MediaMap;
  customSections: Record<number, CustomLike[]>;
  getVal: (id: string) => string;
}): TocEntry[] {
  const { entries, isPackMajor, fixed, mediaMap, customSections, getVal } = opts;

  const byNum: Record<string, { chars: number; images: number; tables: number; alerts: number; plates: number }> =
    {};

  const bump = (num: string, chars: number, key?: string) => {
    if (!byNum[num]) byNum[num] = { chars: 0, images: 0, tables: 0, alerts: 0, plates: 0 };
    byNum[num].chars += chars;
    if (key) {
      const m = getMedia(mediaMap, key);
      byNum[num].images += m.images.length;
      byNum[num].tables += m.tables.length;
      byNum[num].alerts += m.alerts.length;
      byNum[num].plates += (m.hmiPlates || []).length;
    }
  };

  fixed.forEach(([id, , num]) => {
    bump(num, (getVal(id) || '').length, id);
  });

  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      bump(s.sectionNum, (s.content || '').length, s.id);
    });
  });

  return stampLiveTocPages(entries, isPackMajor, (num) => {
    const b = byNum[num];
    if (!b) return 0.08;
    return estimateSectionCost(b);
  });
}
