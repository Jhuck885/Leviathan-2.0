'use client';

import { useContext, useState, type ReactNode } from 'react';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { SectionMediaControls } from './SectionMediaControls';
import { SectionFigureCards } from './SectionFigureCards';
import { RichTextArea } from './RichTextArea';
import { OmPageBreakMarker } from './OmPageBreakMarker';
import { TextBoxEditor } from './OmFieldBlock';
import { OmSectionRow } from './OmSectionRow';
import { LandscapeCanvasContext, landscapeCanvasStyle } from './OmLandscapeBadge';
import { compareSectionNums, displaySectionNum } from '@/lib/om-section-numbering';
import { changeCustomLevel, customSubsections, deleteSectionConfirmText, levelChangeConfirmText } from '@/lib/om-change-level';
import { customHeadingBar } from '@/lib/om-heading-color';
import type { FixedSection, SectionLevel } from '@/lib/om-template';
import {
  type MediaMap,
  type SectionMedia,
  type SectionTextBox,
  getMedia,
  appendOrderedTextBox,
  orderedTextBoxIds,
  sectionTextBoxes,
  tableHeaderBlue,
  withStartOnNewPage,
} from '@/lib/om-media';
import { nextTableCaptionForMajor } from '@/lib/om-table-numbering';
import { useTablePrintContext } from './om-table-print-context';

interface Props {
  major: number;
  fixedNums: string[];
  fixed: FixedSection[];
  sections: CustomSection[];
  onChange: (next: CustomSection[]) => void;
  onDeleteCustom?: (id: string) => void;
  onChangeLevel?: (id: string, level: SectionLevel) => void;
  onMoveCustom?: (id: string, dir: -1 | 1) => void;
  canMoveCustom?: (id: string, dir: -1 | 1) => boolean;
  hiddenIds?: string[];
  /** Sections printed on landscape pages (sectionOverrides.landscape). */
  landscapeIds?: string[];
  onToggleLandscape?: (id: string) => void;
  /** The landscape section a section number prints landscape with (a parent's setting), or null. */
  landscapeFrom?: (sectionNum: string) => string | null;
  mediaMap: MediaMap;
  onMediaChange: (sectionId: string, media: SectionMedia) => void;
  projectType: string;
  /** Brand for colours (brandProjectType); defaults to projectType. */
  brandType?: string;
  onAddSection: (data: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
  previewFrom?: {
    fixed: FixedSection[];
    customs: CustomSection[];
    numberOverrides: Record<string, string>;
    hiddenIds?: string[];
  };
  /** Pages placed after / before a section: its number, and its id (a page stores the id once the number changed). */
  afterSection?: (sectionNum: string, id: string) => ReactNode;
  beforeSection?: (sectionNum: string, id: string) => ReactNode;
  /** Displayed number by custom id (same renumbered copy as nav/TOC). Display only; edits keep sectionNum. */
  displayNums?: Record<string, string>;
  /** Sections print leaves out (their text repeats a template section's): painted without a number. */
  unnumberedIds?: Set<string>;
  /** Sections where the template's 1.3 legend already prints (templateLegendCoverage). */
  templateLegendIds?: Set<string>;
  /** Sections that never print, so a legend flag there never prints (legendPlacement). */
  legendDroppedIds?: Set<string>;
}

export function CustomSectionsBlock({
  major,
  fixedNums,
  fixed,
  sections,
  onChange,
  onDeleteCustom,
  onChangeLevel,
  onMoveCustom,
  canMoveCustom,
  hiddenIds,
  landscapeIds,
  onToggleLandscape,
  landscapeFrom,
  mediaMap,
  onMediaChange,
  projectType,
  brandType,
  onAddSection,
  previewFrom,
  afterSection,
  beforeSection,
  displayNums,
  unnumberedIds,
  templateLegendIds,
  legendDroppedIds,
}: Props) {
  const headerBlue = tableHeaderBlue(brandType || projectType);
  const [addSectionFor, setAddSectionFor] = useState<string | null>(null);

  const renderBoxEditor = (id: string, media: SectionMedia, box: SectionTextBox, leading?: ReactNode) => (
    <TextBoxEditor
      key={box.id}
      box={box}
      leading={leading}
      onChange={(next) => {
        const boxes = sectionTextBoxes(media);
        onMediaChange(id, {
          ...media,
          textBox: undefined,
          textBoxes: next
            ? boxes.map((row) => (row.id === box.id ? next : row))
            : boxes.filter((row) => row.id !== box.id),
        });
      }}
    />
  );


  function handleDelete(id: string) {
    const target = sections.find((s) => s.id === id);
    if (!target) return;
    const under = target.level === 2 || target.level === 3 ? sections.filter((s) => s.sectionNum.startsWith(target.sectionNum + '.')) : [];
    const gone = target.unlockedFrom ? under.filter((s) => s.unlockedFrom) : under;
    const msg = deleteSectionConfirmText(numOf(target), target.title, gone.length, under.length - gone.length);
    if (!window.confirm(msg)) return;
    if (onDeleteCustom) onDeleteCustom(id);
    else onChange(sections.filter((s) => s.id !== id));
  }

  function handleLevel(id: string, level: SectionLevel) {
    const target = sections.find((s) => s.id === id);
    if (!target || target.level === level) return;
    if (onChangeLevel) {
      // The builder checks the whole manual, asks to confirm and keeps the subsections.
      onChangeLevel(id, level);
      return;
    }
    const result = changeCustomLevel({
      id,
      nextLevel: level,
      major,
      fixed,
      customs: sections,
      numberOverrides: {},
      hiddenIds,
    });
    if (result?.refused) {
      window.alert(result.refused);
      return;
    }
    if (!result?.placedLevel || !result.placedNum) return;
    const placed = { level: result.placedLevel, num: result.placedNum };
    if (!window.confirm(levelChangeConfirmText(target, level, customSubsections(target, sections).length, placed))) return;
    if (result) onChange(result.customs);
    else onChange(sections.map((s) => (s.id === id ? { ...s, level } : s)));
  }

  function handleContent(id: string, content: string) {
    onChange(sections.map((s) => (s.id === id ? { ...s, content } : s)));
  }

  // Shown numbers come from the one display map only; a section missing from it shows no number.
  const numOf = (s: { id: string; sectionNum: string }) => (displayNums ? displayNums[s.id] ?? '' : s.sectionNum);
  const nextCaptionFor = useTablePrintContext()?.nextCaptionFor;


  // Inside a card already widened for landscape (a landscape major), cards keep its width.
  const inWide = useContext(LandscapeCanvasContext);
  if (!sections.length) return null;

  const ordered = [...sections].sort((a, b) => compareSectionNums(numOf(a), numOf(b)));

  return (
    <>
      {ordered.map((s) => {
        const isMajor = s.level === 1;
        const notPrinted = !!unnumberedIds?.has(s.id);
        const shownNum = notPrinted || !numOf(s) ? '' : displaySectionNum(numOf(s));
        const ownLandscape = !s.box && !!landscapeIds?.includes(s.id);
        const parentLandscape = s.box || ownLandscape ? null : landscapeFrom?.(s.sectionNum) ?? null;
        // Prints on landscape pages: the card is as wide as that page on the canvas.
        const wide = !inWide && (ownLandscape || !!parentLandscape);
        const barBg = s.box ? '#5c6b7a' : customHeadingBar(s.level);
        const media = getMedia(mediaMap, s.id);
        return (
          <div
            key={s.id}
            id={`om-sec-${s.id}`}
            data-om-section={s.id}
            data-om-landscape-canvas={wide ? '' : undefined}
            className={`bg-white border rounded-md mb-2.5 overflow-hidden ${
              isMajor ? 'border-mci-border' : 'border-blue-300'
            }`}
            style={wide ? landscapeCanvasStyle() : undefined}
          >
            {/* Full pages around this section print portrait: inside a widened card they keep the portrait width. */}
            <LandscapeCanvasContext.Provider value={inWide || wide}>{beforeSection?.(s.sectionNum, s.id)}</LandscapeCanvasContext.Provider>
            {!s.box && !isMajor && media.startOnNewPage === true ? (
              <div className="px-3.5">
                <OmPageBreakMarker onClear={() => onMediaChange(s.id, withStartOnNewPage(media, false))} />
              </div>
            ) : null}
            {s.box ? (
              <div
                className="text-white px-3.5 py-2.5 flex items-center justify-between gap-2"
                style={{ backgroundColor: barBg }}
              >
                <h2 className="text-[13px] font-bold tracking-wide uppercase flex items-center gap-2 min-w-0 flex-1">
                  <span className="truncate">Text box</span>
                </h2>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onChange(
                        sections.map((row) =>
                          row.id === s.id ? { ...row, border: row.border === false } : row
                        )
                      )
                    }
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                      s.border === false ? 'border-white/30 hover:bg-white/10' : 'bg-white text-gray-900 border-white'
                    }`}
                  >
                    Border
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(s.id)}
                    className="text-[11px] text-red-200 border border-white/30 px-2 py-0.5 rounded hover:bg-white/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <OmSectionRow
                num={shownNum}
                title={s.title}
                major={isMajor}
                barColor={barBg}
                move={
                  onMoveCustom
                    ? { canUp: !!canMoveCustom?.(s.id, -1), canDown: !!canMoveCustom?.(s.id, 1), onMove: (dir) => onMoveCustom(s.id, dir) }
                    : { reason: 'This section can\u2019t move here' }
                }
                levels={{ current: s.level, onLevel: (lvl) => handleLevel(s.id, lvl) }}
                showLevel4={s.level >= 3}
                landscape={
                  onToggleLandscape ? { own: ownLandscape, from: parentLandscape, onToggle: () => onToggleLandscape(s.id) } : undefined
                }
                onRename={(t) => t && onChange(sections.map((row) => (row.id === s.id ? { ...row, title: t } : row)))}
                onDelete={() => handleDelete(s.id)}
              />
            )}
            {notPrinted ? (
              <p data-om-not-printed="" className="px-3.5 pt-2 text-[11px] text-amber-800">
                Not printed: its text repeats a template section, so it takes no number.
              </p>
            ) : null}
            <div className="px-3.5 py-3">
              <SectionFigureCards
                media={media}
                side="before"
                onChange={(m) => onMediaChange(s.id, m)}
              />
              <div
                className="mb-1"
                style={{
                  border: s.box && s.border !== false ? '1px solid #111' : undefined,
                  padding: s.box && s.border !== false ? '8px 10px' : undefined,
                }}
              >
              <RichTextArea
                value={s.content}
                onChange={(content) => handleContent(s.id, content)}
                alignButtons
                rows={isMajor ? 5 : 4}
                ariaLabel={s.box ? 'Text box' : `${[shownNum, s.title].filter(Boolean).join(' ')}${notPrinted ? ' (not printed)' : ''}`}
                placeholder={s.box ? 'Type in the box. Use the font tools above.' : 'Optional — leave blank for an empty structural section'}
              />
              </div>
              {sectionTextBoxes(media)
                .filter((box) => !orderedTextBoxIds(media).has(box.id))
                .map((box) => renderBoxEditor(s.id, media, box))}
              <SectionMediaControls
                media={media}
                headerBlue={headerBlue}
                nextTableTitle={
                  nextCaptionFor
                    ? () => nextCaptionFor(s.id)
                    : nextTableCaptionForMajor(
                        major,
                        mediaMap,
                        sections || [],
                        s.id,
                        parseInt(String(numOf(s) || '').split('.')[0], 10) || major
                      )
                }
                templateLegend={!!templateLegendIds?.has(s.id)}
                legendDropped={!!legendDroppedIds?.has(s.id)}
                renderTextBox={(box, leading) => renderBoxEditor(s.id, media, box, leading)}
                sectionBreak={{ locked: isMajor }}
                sectionItems={[
                  {
                    label: 'Page before',
                    onSelect: () =>
                      onAddSection({
                        sectionNum: '0',
                        title: '',
                        level: 1,
                        page: true,
                        // the custom's id: its number can equal a template section's (delete Section 1: custom 13 -> 12)
                        insertBefore: s.id,
                      }),
                  },
                  {
                    label: 'Text box',
                    onSelect: () => {
                      const box = {
                        id: 'tb' + Date.now() + Math.floor(Math.random() * 1000),
                        content: '',
                        align: 'left' as const,
                        border: true,
                      };
                      onMediaChange(s.id, appendOrderedTextBox(media, box));
                    },
                  },
                  {
                    label: 'Page after',
                    onSelect: () =>
                      onAddSection({
                        sectionNum: '0',
                        title: '',
                        level: 1,
                        page: true,
                        insertAfter: s.id,
                      }),
                  },
                  { label: 'Add section', onSelect: () => setAddSectionFor(s.id) },
                ]}
                onChange={(m) => onMediaChange(s.id, m)}
              />
              {addSectionFor === s.id ? (
              <div className="mt-1.5 flex flex-wrap gap-2">
                <OmSectionInsert
                  variant="inline"
                  open
                  onOpenChange={(open) => setAddSectionFor(open ? s.id : null)}
                  major={major}
                  contextNum={numOf(s)}
                  fixedNums={fixedNums}
                  existing={sections}
                  previewFrom={previewFrom}
                  onAdd={onAddSection}
                />
              </div>
              ) : null}
            </div>
            <LandscapeCanvasContext.Provider value={inWide || wide}>{afterSection?.(s.sectionNum, s.id)}</LandscapeCanvasContext.Provider>
          </div>
        );
      })}
    </>
  );
}
