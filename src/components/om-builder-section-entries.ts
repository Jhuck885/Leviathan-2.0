import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from '@/lib/om-template';
import {
  type SectionOverrides,
  isHidden,
  resolveSectionTitle,
  resolveSectionNum,
} from '@/lib/om-section-overrides';
import type { SectionTextEntry } from '@/lib/om-section-text';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';
import type { MediaMap, SectionMedia } from '@/lib/om-media';
import { revisionHistoryTable, type OmCoverData, type RevisionRow } from '@/lib/om-front-matter';

function levelOf(level: number): SectionLevel {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

function majorOf(num: string): number {
  return parseInt(String(num).split('.')[0], 10) || 0;
}

function mediaText(media: SectionMedia | undefined): string {
  if (!media) return '';
  const parts: string[] = [];
  (media.images || []).forEach((img) => {
    if (img.caption) parts.push(img.caption);
  });
  (media.tables || []).forEach((t) => {
    if (t.title) parts.push(t.title);
    (t.headers || []).forEach((h) => parts.push(h));
    (t.rows || []).forEach((row) => row.forEach((cell) => parts.push(cell)));
  });
  (media.alerts || []).forEach((a) => {
    if (a.message) parts.push(a.message);
  });
  (media.pdfs || []).forEach((p) => {
    if (p.fileName) parts.push(p.fileName);
  });
  (media.hmiPlates || []).forEach((p) => {
    if (p.title) parts.push(p.title);
    if (p.description) parts.push(p.description);
    (p.alerts || []).forEach((a) => {
      if (a.message) parts.push(a.message);
    });
  });
  return parts.filter((p) => String(p || '').trim()).join('\n');
}

export function buildSectionTextEntries(opts: {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  parentHeadings?: Record<string, string>;
  mediaMap?: MediaMap;
  cover?: OmCoverData | null;
  revisionRows?: RevisionRow[];
  documentNumber?: string;
}): SectionTextEntry[] {
  const { fixed, fields, customSections, sectionOverrides, mediaMap } = opts;
  const list: SectionTextEntry[] = [];
  const seen = new Set<string>();

  const push = (entry: SectionTextEntry) => {
    if (seen.has(entry.key)) return;
    if (isHidden(entry.key, sectionOverrides)) return;
    seen.add(entry.key);
    list.push(entry);
  };

  fixed.forEach(([id, level, num, title]) => {
    const resolvedNum = resolveSectionNum(id, num, sectionOverrides);
    const resolvedTitle = resolveSectionTitle(id, title, sectionOverrides);
    push({
      key: id,
      major: majorOf(resolvedNum),
      sectionNum: resolvedNum,
      title: resolvedTitle,
      level: levelOf(level),
      body: fields[id] || '',
    });
  });

  Object.entries(opts.parentHeadings || {}).forEach(([num, title]) => {
    const id = fieldIdFromSectionNum(num);
    push({
      key: id,
      major: majorOf(num),
      sectionNum: num,
      title,
      level: 2,
      body: fields[id] || '',
    });
  });

  Object.entries(fields).forEach(([id, body]) => {
    if (!String(body || '').trim()) return;
    const num = id.startsWith('s') ? id.slice(1).replace(/_/g, '.') : id;
    const dots = (num.match(/\./g) || []).length;
    push({
      key: id,
      major: majorOf(num),
      sectionNum: num,
      title: num,
      level: levelOf(dots + 1),
      body,
    });
  });

  Object.values(customSections).forEach((arr) => {
    (arr || []).forEach((s) => {
      push({
        key: s.id,
        major: majorOf(s.sectionNum),
        sectionNum: s.sectionNum,
        title: s.title || 'Untitled',
        level: levelOf(s.level),
        body: s.content || '',
      });
    });
  });

  if (mediaMap) {
    Object.entries(mediaMap).forEach(([id, media]) => {
      const extra = mediaText(media);
      if (!extra) return;
      const hit = list.find((e) => e.key === id);
      if (hit) {
        hit.body = hit.body ? hit.body + '\n' + extra : extra;
        return;
      }
      const num = id.startsWith('s') ? id.slice(1).replace(/_/g, '.') : id;
      push({
        key: id,
        major: majorOf(num),
        sectionNum: num,
        title: num,
        level: 2,
        body: extra,
      });
    });
  }

  let front = 0;
  const cover = opts.cover;
  if (cover) {
    const body = [
      opts.documentNumber || '',
      cover.bannerTitle || '',
      cover.projectTitle || '',
      cover.systemSpecs || '',
      cover.numberLineAbove || '',
      cover.numberLineBelow || '',
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n');
    if (body) {
      list.unshift({
        key: 'cover',
        major: 0,
        sectionNum: 'Cover',
        title: 'Cover page',
        level: 1,
        body,
      });
      front = 1;
    }
  }

  // An edited Revision History table is what shows and prints; otherwise the stored rows.
  const revLines = opts.cover?.revisionTable
    ? revisionHistoryTable(opts.revisionRows || [], opts.cover).rows.map((row) => row.filter((c) => String(c || '').trim()).join(' '))
    : (opts.revisionRows || []).map((r) => [r.issue, r.revision, r.date, r.revisedSections, r.description].filter(Boolean).join(' '));
  const revBody = revLines.filter(Boolean).join('\n');
  if (revBody) {
    list.splice(front, 0, {
      key: 'revision',
      major: 0,
      sectionNum: 'Rev',
      title: 'Revision history',
      level: 1,
      body: revBody,
    });
  }

  return list;
}