'use client';

import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { SectionMediaControls } from './SectionMediaControls';
import { RichTextArea } from './RichTextArea';
import { deleteAndRenumber } from '@/lib/om-section-numbering';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  tableHeaderBlue,
  WET_TABLE_BLUE,
  FLOWTRONEX_TABLE_BLUE,
} from '@/lib/om-media';

interface Props {
  major: number;
  fixedNums: string[];
  sections: CustomSection[];
  onChange: (next: CustomSection[]) => void;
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
  mediaMap,
  onMediaChange,
  projectType,
  onAddSection,
}: Props) {
  const headerBlue = tableHeaderBlue(projectType);
  // Level 1 major heading uses full brand blue (WET Pantone 306 / Flowtronex)
  const majorBlue =
    (projectType || '').toUpperCase() === 'TRT' ? WET_TABLE_BLUE : FLOWTRONEX_TABLE_BLUE;

  function handleDelete(id: string) {
    const target = sections.find((s) => s.id === id);
    if (!target) return;

    const childCount =
      target.level === 2
        ? sections.filter((s) => s.sectionNum.startsWith(target.sectionNum + '.')).length
        : 0;

    const msg =
      childCount > 0
        ? `Delete section ${target.sectionNum} "${target.title}" and ${childCount} subsection(s)? Numbering will adjust.`
        : `Delete section ${target.sectionNum} "${target.title}"? Numbering will adjust.`;

    if (!window.confirm(msg)) return;

    onChange(deleteAndRenumber(major, fixedNums, sections, id));
  }

  function handleContent(id: string, content: string) {
    onChange(sections.map((s) => (s.id === id ? { ...s, content } : s)));
  }

  if (!sections.length) return null;

  return (
    <>
      {sections.map((s) => {
        const isMajor = s.level === 1;
        const barBg = isMajor ? majorBlue : '#1565A3';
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
              <h2 className="text-[13px] font-bold tracking-wide uppercase flex items-center gap-2 min-w-0">
                {isMajor ? (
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
              <div className="flex items-center gap-1.5 shrink-0">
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
