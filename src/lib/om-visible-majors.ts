import type { FixedSection } from './om-template';

function firstDigit(num: string): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) ? n : 0;
}

function sessionProjectType(): string {
  if (typeof window === 'undefined') return '';
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}') as {
      projectType?: string;
      documentNumber?: string;
    };
    const t = String(ctx.projectType || '').toUpperCase();
    if (t) return t;
    const n = String(ctx.documentNumber || '').toUpperCase();
    const m = n.match(/MCI[-\u2013\u2014]([A-Z]+)/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/** PS packs 6–11 are real. On CP they are leftover FTX slots and must not steal 6–11. */
function skipPackReservation(maj: number): boolean {
  if (maj < 6 || maj > 11) return false;
  const t = sessionProjectType();
  return t === 'CP' || t === 'FB';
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
  fixed.forEach(([id, lvl, num]) => {
    if (lvl !== 1) return;
    const maj = firstDigit(num);
    if (!maj) return;
    if (skipPackReservation(maj)) return;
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
