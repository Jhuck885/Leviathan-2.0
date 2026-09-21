import type { FixedSection } from './om-template';
import { sessionSkipsPsPacks } from './om-session-division';

function firstDigit(num: string): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) ? n : 0;
}

export function readHiddenSectionIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const fromWin = (window as unknown as { __mciHiddenIds?: string[] }).__mciHiddenIds;
    if (Array.isArray(fromWin) && fromWin.length) return fromWin;
  } catch {
    /* ignore */
  }
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}') as {
      documentNumber?: string;
    };
    const n = String(ctx.documentNumber || '');
    if (!n) return [];
    const draft = JSON.parse(localStorage.getItem('mci_om_draft_' + n) || '{}') as {
      sectionOverrides?: { hidden?: string[] };
      ctx?: { sectionOverrides?: { hidden?: string[] } };
    };
    const hidden =
      draft.sectionOverrides?.hidden || draft.ctx?.sectionOverrides?.hidden || [];
    return Array.isArray(hidden) ? hidden : [];
  } catch {
    return [];
  }
}

export function setHiddenSectionIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  (window as unknown as { __mciHiddenIds?: string[] }).__mciHiddenIds = ids;
}

export function usedVisibleMajors(
  fixed: FixedSection[],
  hiddenIds: string[],
  extraUsed: number[]
): Set<number> {
  const hidden = new Set(hiddenIds || []);
  const used = new Set<number>(extraUsed.filter((n) => n > 0));
  const skipPacks = sessionSkipsPsPacks();
  fixed.forEach(([id, lvl, num]) => {
    if (lvl !== 1) return;
    const maj = firstDigit(num);
    if (!maj) return;
    if (skipPacks && maj >= 6 && maj <= 11) return;
    if (hidden.has(id) || hidden.has('s' + maj)) return;
    used.add(maj);
  });
  return used;
}

export function nextVisibleMajor(
  fixed: FixedSection[],
  hiddenIds: string[],
  extraUsed: number[],
  after: number
): number {
  const used = usedVisibleMajors(fixed, hiddenIds, extraUsed);
  let next = Math.max(1, after) + 1;
  while (used.has(next)) next += 1;
  return next;
}
