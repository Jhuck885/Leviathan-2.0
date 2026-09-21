import type { CustomSection } from '@/components/OmSectionInsert';

export function majorOfSectionNum(num: string, fallback: number): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function isStandaloneMajorCustom(
  s: { level: 1 | 2 | 3; sectionNum: string },
  templateMajorCount: number
): boolean {
  const maj = majorOfSectionNum(s.sectionNum, 0);
  if (s.level === 1) return maj > 0;
  return String(s.sectionNum).indexOf('.') === -1 && maj > templateMajorCount;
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

function remapMajorPrefix(num: string, from: number, to: number): string {
  const parts = String(num || '').split('.');
  if (parseInt(parts[0], 10) !== from) return num;
  parts[0] = String(to);
  return parts.join('.');
}

/** CP/FB only: 12, 13… were PS pack leftovers. Slide them to 6, 7, 8… */
export function collapseSkippedPackMajors(
  map: Record<number, CustomSection[]>,
  projectType?: string
): Record<number, CustomSection[]> {
  const type = String(projectType || sessionProjectType()).toUpperCase();
  if (type !== 'CP' && type !== 'FB') return map;

  const list: CustomSection[] = [];
  Object.values(map || {}).forEach((rows) => {
    (rows || []).forEach((s) => {
      if (!list.some((x) => x.id === s.id)) list.push(s);
    });
  });

  const occupied = new Set<number>();
  list.forEach((s) => {
    const n = majorOfSectionNum(s.sectionNum, 0);
    if (n >= 2 && n <= 11) occupied.add(n);
  });

  const orphans = [
    ...new Set(
      list
        .filter((s) => s.level === 1 || String(s.sectionNum || '').indexOf('.') === -1)
        .map((s) => majorOfSectionNum(s.sectionNum, 0))
        .filter((n) => n >= 12)
    ),
  ].sort((a, b) => a - b);

  if (!orphans.length) return map;

  const nextList = list.map((s) => ({ ...s }));
  orphans.forEach((from) => {
    let to = 6;
    while (occupied.has(to) || to === from) to += 1;
    nextList.forEach((s, i) => {
      if (majorOfSectionNum(s.sectionNum, 0) !== from) return;
      nextList[i] = {
        ...s,
        sectionNum: remapMajorPrefix(s.sectionNum, from, to),
        insertAfter: s.insertAfter ? remapMajorPrefix(s.insertAfter, from, to) : s.insertAfter,
      };
    });
    occupied.add(to);
  });

  const out: Record<number, CustomSection[]> = {};
  nextList.forEach((s) => {
    const dest = majorOfSectionNum(s.sectionNum, 0);
    if (!out[dest]) out[dest] = [];
    out[dest].push(s);
  });
  return out;
}

export function rebucketCustomSections(
  map: Record<number, CustomSection[]>
): Record<number, CustomSection[]> {
  const out: Record<number, CustomSection[]> = {};
  Object.entries(map || {}).forEach(([k, list]) => {
    const fallback = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      const dest = majorOfSectionNum(s.sectionNum, fallback);
      if (!out[dest]) out[dest] = [];
      if (!out[dest].some((x) => x.id === s.id)) out[dest].push(s);
    });
  });
  return collapseSkippedPackMajors(out);
}

function hiddenMajorSet(hiddenIds: string[] | undefined): Set<number> {
  const set = new Set<number>();
  (hiddenIds || []).forEach((id) => {
    const exact = /^s(\d+)$/.exec(String(id));
    if (exact) set.add(parseInt(exact[1], 10));
    const dotted = /^s(\d+)_/.exec(String(id));
    if (dotted) set.add(parseInt(dotted[1], 10));
  });
  return set;
}

/**
 * Custom Level 1 blocks that must render because their template major
 * is hidden/removed, or they sit past the template.
 */
export function standaloneCustomMajors(
  customSections: Record<number, CustomSection[]>,
  templateMajorCount: number,
  hiddenIds?: string[]
): number[] {
  const hiddenMajors = hiddenMajorSet(hiddenIds);
  const stripped = (hiddenIds || []).length >= 20 || hiddenMajors.size >= 8;
  const out = new Set<number>();
  const type = sessionProjectType();
  const cpBook = type === 'CP' || type === 'FB';
  const cap = cpBook ? Math.min(templateMajorCount, 5) : templateMajorCount;

  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      const standalone =
        s.level === 1 || String(s.sectionNum || '').indexOf('.') === -1;
      if (!standalone) return;
      const n = majorOfSectionNum(s.sectionNum, 0);
      if (n <= 1) return;
      if (n > cap) {
        out.add(n);
        return;
      }
      if (hiddenMajors.has(n) || stripped) out.add(n);
    });
  });

  Object.keys(customSections || {}).forEach((k) => {
    const n = parseInt(k, 10);
    if (!n || n <= 1) return;
    const list = customSections[n] || [];
    if (!list.some((s) => s.level === 1)) return;
    if (n > cap || hiddenMajors.has(n) || stripped) out.add(n);
  });

  return [...out].sort((a, b) => a - b);
}
