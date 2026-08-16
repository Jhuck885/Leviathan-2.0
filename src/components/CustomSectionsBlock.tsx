'use client';

import { useState } from 'react';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { SectionMediaControls } from './SectionMediaControls';
import { RichTextArea } from './RichTextArea';
import {
  deleteAndRenumber,
  compareSectionNums,
  parentOf,
  depthOf as depthOfNum,
} from '@/lib/om-section-numbering';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  tableHeaderBlue,
  WET_TABLE_BLUE,
  FLOWTRONEX_TABLE_BLUE,
} from '@/lib/om-media';

// depthOf may not be exported — local fallback
function sectionDepth(num: string): number {
  return String(num || '')
    .split('.')
    .filter(Boolean).length;
}

interface Props {
  major: number;
  fixedNums: string[];
  sections: CustomSection[];
  onChange: (next: CustomSection[]) => void;
  onDeleteCustom?: (id: string) => void;
  mediaMap: MediaMap;
  onMediaChange: (sectionId: string, media: SectionMedia) => void;
  projectType: string;
  onAddSection: (data: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
}

export function CustomSectionsBlock({
  major,
  fixedNums,
  sections,
  onChange,
  onDeleteCustom,
  mediaMap,
  onMediaChange,
  projectType,
  onAddSection,
}: Props) {
  const headerBlue = tableHeaderBlue(projectType);
  const majorBlue =
    (projectType || '').toUpperCase() === 'TRT' ? WET_TABLE_BLUE : FLOWTRONEX_TABLE_BLUE;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');

  function handleDelete(id: string) {
    const target = sections.find((s) => s.id === id);
    if (!target) return;

    const childCount =
      target.level === 2
        ? sections.filter((s) => s.sectionNum.startsWith(target.sectionNum + '.')).length
        : 0;

    const msg =
      childCount > 0
        ? `Delete section ${target.sectionNum} "${target.title}" and ${childCount} subsection(s)? TOC and numbering will update.`
        : `Delete section ${target.sectionNum} "${target.title}"? TOC and numbering will update.`;

    if (!window.confirm(msg)) return;

    if (onDeleteCustom) {
      onDeleteCustom(id);
    } else {
      onChange(deleteAndRenumber(major, fixedNums, sections, id));
    }
  }

  function handleContent(id: string, content: string) {
    onChange(sections.map((s) => (s.id === id ? { ...s, content } : s)));
  }

  function commitRename(id: string) {
    const next = titleDraft.trim() || 'Untitled';
    onChange(sections.map((s) => (s.id === id ? { ...s, title: next } : s)));
    setEditingId(null);
    setTitleDraft('');
  }

  /** Same parent + same level only — swap section numbers (TOC updates). */
  function moveSection(id: string, dir: -1 | 1) {
    const target = sections.find((s) => s.id === id);
    if (!target) return;

    const parent = parentOf(target.sectionNum);
    const depth = sectionDepth(target.sectionNum);

    const siblings = sections
      .filter(
        (s) =>
          s.level === target.level &&
          sectionDepth(s.sectionNum) === depth &&
          parentOf(s.sectionNum) === parent
      )
      .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));

    const idx = siblings.findIndex((s) => s.id === id);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= siblings.length) return;

    const a = siblings[idx];
    const b = siblings[j];
    const numA = a.sectionNum;
    const numB = b.sectionNum;

    // Swap numbers; cascade level-2 children if moving level-2 parents
    const next = sections.map((s) => {
      if (s.id === a.id) return { ...s, sectionNum: numB };
      if (s.id === b.id) return { ...s, sectionNum: numA };
      if (target.level === 2) {
        if (s.sectionNum.startsWith(numA + '.')) {
          return { ...s, sectionNum: numB + s.sectionNum.slice(numA.length) };
        }
        if (s.sectionNum.startsWith(numB + '.')) {
          return { ...s, sectionNum: numA + s.sectionNum.slice(numB.length) };
        }
      }
      return s;
    });
    onChange(next);
  }

  function canMove(id: string, dir: -1 | 1): boolean {
    const target = sections.find((s) => s.id === id);
    if (!target) return false;
    const parent = parentOf(target.sectionNum);
    const depth = sectionDepth(target.sectionNum);
    const siblings = sections
      .filter(
        (s) =>
          s.level === target.level &&
          sectionDepth(s.sectionNum) === depth &&
          parentOf(s.sectionNum) === parent
      )
      .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
    const idx = siblings.findIndex((s) => s.id === id);
    const j = idx + dir;
    return idx >= 0 && j >= 0 && j < siblings.length;
  }

  if (!sections.length) return null;

  const ordered = [...sections].sort((a, b) =>
    compareSectionNums(a.sectionNum, b.sectionNum)
  );

  return (
    <>
      {ordered.map((s) => {
        const isMajor = s.level === 1;
        const barBg = isMajor ? majorBlue : '#1565A3';
        const isEditing = editingId === s.id;
        return (
          <div
            key={s.id}
            className={`bg-white border rounded-md mb-2.5 overflow-hidden ${
              isMajor ? 'border-2' : 'border-blue-300'
            }`}
            style={isMajor ? { borderColor: majorBlue } : undefined}
          >
            <div
              className="text-white px-3.5 py-2.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: barBg }}
            >
              <h2 className="text-[13px] font-bold tracking-wide uppercase flex items-center gap-2 min-w-0 flex-1">
                {isEditing ? (
                  <>
                    <span className="font-mono shrink-0">{s.sectionNum}</span>
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={() => commitRename(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(s.id);
                        if (e.key === 'Escape') {
                          setEditingId(null);
                          setTitleDraft('');
                        }
                      }}
                      autoFocus
                      className="flex-1 min-w-0 text-[12px] font-semibold px-2 py-0.5 rounded text-gray-900"
                      onClick={(e) => e.stopPropagation()}
                    />
                  </>
                ) : isMajor ? (
                  <>
                    <span className="font-mono shrink-0">SECTION {s.sectionNum}</span>
                    <span className="truncate">— {s.title}</span>
                  </>
                ) : (
                  <>
                    <span className="font-mono shrink-0">{s.sectionNum}</span>
                    <span className="truncate">{s.title}</span>
                  </>
                )}
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => moveSection(s.id, -1)}
                  disabled={!canMove(s.id, -1)}
                  className="text-[10px] px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10 disabled:opacity-30"
                  title="Move up (updates TOC)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveSection(s.id, 1)}
                  disabled={!canMove(s.id, 1)}
                  className="text-[10px] px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10 disabled:opacity-30"
                  title="Move down (updates TOC)"
                >
                  ↓
                </button>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(s.id);
                      setTitleDraft(s.title);
                    }}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded border border-white/30 hover:bg-white/10"
                    title="Rename (updates TOC)"
                  >
                    Rename
                  </button>
                )}
                {isMajor && (
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/20">
                    Level 1
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-[11px] text-red-200 border border-white/30 px-2 py-0.5 rounded hover:bg-white/10"
                >
                  Delete
                </button>
              </div>
            </div>
            <div className="px-3.5 py-3">
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                {isMajor ? `Section ${s.sectionNum} — ${s.title}` : `${s.sectionNum} ${s.title}`}
              </label>
              <RichTextArea
                value={s.content}
                onChange={(content) => handleContent(s.id, content)}
                rows={isMajor ? 5 : 4}
                placeholder="Optional — leave blank for an empty structural section"
              />
              <SectionMediaControls
                media={getMedia(mediaMap, s.id)}
                headerBlue={headerBlue}
                onChange={(m) => onMediaChange(s.id, m)}
              />
              <div className="mt-1.5">
                <OmSectionInsert
                  variant="inline"
                  major={major}
                  contextNum={s.sectionNum}
                  fixedNums={fixedNums}
                  existing={sections}
                  onAdd={onAddSection}
                />
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}
