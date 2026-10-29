'use client';

import { useContext, useState, type ReactNode } from 'react';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { SectionMediaControls } from './SectionMediaControls';
import { SectionFigureCards } from './SectionFigureCards';
import { RichTextArea } from './RichTextArea';
import { TextBoxEditor } from './OmFieldBlock';
import { LandscapeCanvasContext, OmLandscapeBadge, landscapeCanvasStyle, landscapeToggleTitle } from './OmLandscapeBadge';
import { TableMenu } from './TableMenu';
import { OmPageBreakMarker } from './OmPageBreakMarker';
import { compareSectionNums, displaySectionNum } from '@/lib/om-section-numbering';
import { changeCustomLevel, customSubsections, levelChangeConfirmText } from '@/lib/om-change-level';
import { customHeadingBar } from '@/lib/om-heading-color';
import type { FixedSection, SectionLevel } from '@/lib/om-template';
import {
  type MediaMap,
  type SectionMedia,
  type SectionTextBox,
  getMedia,
  orderedTextBoxIds,
  sectionTextBoxes,
  tableHeaderBlue,
} from '@/lib/om-media';
import { nextTableCaptionForMajor } from '@/lib/om-table-numbering';
import { useBuilderReadOnly } from './om-builder-readonly-context';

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
  /** Sections that start on a new page (sectionOverrides.startOnNewPage). */
  startOnNewPageIds?: string[];
  onToggleStartOnNewPage?: (id: string) => void;
  mediaMap: MediaMap;
  onMediaChange: (sectionId: string, media: SectionMedia) => void;
  projectType: string;
  onAddSection: (data: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
  /** Pages placed after / before a section: its number, and its id (a page stores the id once the number changed). */
  afterSection?: (sectionNum: string, id: string) => ReactNode;
  beforeSection?: (sectionNum: string, id: string) => ReactNode;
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
  startOnNewPageIds,
  onToggleStartOnNewPage,
  mediaMap,
  onMediaChange,
  projectType,
  onAddSection,
  afterSection,
  beforeSection,
  templateLegendIds,
  legendDroppedIds,
}: Props) {
  const builderReadOnly = useBuilderReadOnly();
  const headerBlue = tableHeaderBlue(projectType);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addSectionFor, setAddSectionFor] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');

  const renderBoxEditor = (id: string, media: SectionMedia, box: SectionTextBox) => (
    <TextBoxEditor
      key={box.id}
      box={box}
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
    const childCount =
      target.level === 2 || target.level === 3
        ? sections.filter((s) => s.sectionNum.startsWith(target.sectionNum + '.')).length
        : 0;
    const msg =
      childCount > 0
        ? `Delete section ${target.sectionNum} "${target.title}" and ${childCount} subsection(s)? TOC and numbering will update.`
        : `Delete section ${target.sectionNum} "${target.title}"? TOC and numbering will update.`;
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
    if (!window.confirm(levelChangeConfirmText(target, level, customSubsections(target, sections).length))) return;
    if (result) onChange(result.customs);
    else onChange(sections.map((s) => (s.id === id ? { ...s, level } : s)));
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

  // Inside a card already widened for landscape (a landscape major), cards keep its width.
  const inWide = useContext(LandscapeCanvasContext);
  if (!sections.length) return null;

  const ordered = [...sections].sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));

  return (
    <>
      {ordered.map((s) => {
        const isMajor = s.level === 1;
        const shownNum = displaySectionNum(s.sectionNum);
        const ownLandscape = !s.box && !!landscapeIds?.includes(s.id);
        const parentLandscape = s.box || ownLandscape ? null : landscapeFrom?.(s.sectionNum) ?? null;
        // Prints on landscape pages: the card is as wide as that page on the canvas.
        const wide = !inWide && (ownLandscape || !!parentLandscape);
        const barBg = s.box ? '#5c6b7a' : customHeadingBar(s.level);
        const isEditing = editingId === s.id;
        const media = getMedia(mediaMap, s.id);
        const ownStart =
          s.box
            ? s.startOnNewPage === true
            : s.level > 1 && !!(startOnNewPageIds || []).includes(s.id);
        const clearStart = () => {
          if (s.box) {
            onChange(
              sections.map((row) => {
                if (row.id !== s.id) return row;
                const rest = { ...row }; delete (rest as { startOnNewPage?: unknown }).startOnNewPage;
                return rest;
              })
            );
          } else {
            onToggleStartOnNewPage?.(s.id);
          }
        };
        return (
          <div key={s.id}>
            {ownStart ? <OmPageBreakMarker onClear={clearStart} /> : null}
          <div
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
            <div
              className="text-white px-3.5 py-2.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: barBg }}
            >
              <h2 className="text-[13px] font-bold tracking-wide uppercase flex items-center gap-2 min-w-0 flex-1">
                {isEditing ? (
                  <>
                    <span className="font-mono shrink-0">{shownNum}</span>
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
                    <span className="font-mono shrink-0">SECTION {shownNum}</span>
                    <span className="truncate">{'\u2014'} {s.title}</span>
                  </>
                ) : s.box ? (
                  <span className="truncate">Text box</span>
                ) : (
                  <>
                    <span className="font-mono shrink-0">{shownNum}</span>
                    <span className="truncate">{s.title}</span>
                  </>
                )}
                {!isEditing && (ownLandscape || parentLandscape) ? <OmLandscapeBadge dark from={parentLandscape} /> : null}
              </h2>
              {builderReadOnly ? null : (
              <div className="flex items-center gap-1 shrink-0">
                {onMoveCustom && !s.box ? (
                  <>
                    <button
                      type="button"
                      title="Move up"
                      disabled={!canMoveCustom?.(s.id, -1)}
                      onClick={() => onMoveCustom(s.id, -1)}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      title="Move down"
                      disabled={!canMoveCustom?.(s.id, 1)}
                      onClick={() => onMoveCustom(s.id, 1)}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      ↓
                    </button>
                  </>
                ) : null}
                {s.box ? (
                  <TableMenu
                    label="Text box options"
                    text="Text box options"
                    tone="dark"
                    items={[
                      {
                        kind: 'check',
                        label: 'Border',
                        checked: s.border !== false,
                        onSelect: () =>
                          onChange(
                            sections.map((row) =>
                              row.id === s.id ? { ...row, border: row.border === false } : row
                            )
                          ),
                      },
                      {
                        kind: 'check',
                        label: 'Start on new page',
                        checked: s.startOnNewPage === true,
                        onSelect: () =>
                          onChange(
                            sections.map((row) => {
                              if (row.id !== s.id) return row;
                              if (row.startOnNewPage === true) {
                                const rest = { ...row }; delete (rest as { startOnNewPage?: unknown }).startOnNewPage;
                                return rest;
                              }
                              return { ...row, startOnNewPage: true as const };
                            })
                          ),
                      },
                    ]}
                  />
                ) : null}
                {!s.box && onToggleStartOnNewPage ? (
                  <TableMenu
                    label="Section options"
                    text="Section options"
                    tone="dark"
                    items={[
                      {
                        kind: 'check',
                        label: 'Start on new page',
                        checked: s.level === 1 ? true : !!(startOnNewPageIds || []).includes(s.id),
                        onSelect: () => {
                          if (s.level !== 1) onToggleStartOnNewPage(s.id);
                        },
                        disabled: s.level === 1,
                        reason:
                          s.level === 1 ? 'Level 1 sections always start on a new page.' : undefined,
                      },
                    ]}
                  />
                ) : null}
                {!s.box && onToggleLandscape ? (
                  <button
                    type="button"
                    aria-pressed={ownLandscape || !!parentLandscape}
                    data-om-inherited={parentLandscape || undefined}
                    disabled={!!parentLandscape}
                    title={landscapeToggleTitle(ownLandscape, parentLandscape)}
                    onClick={() => onToggleLandscape(s.id)}
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                      ownLandscape ? 'bg-white text-gray-900 border-white' : parentLandscape ? 'bg-white/25 border-white/40 cursor-default' : 'border-white/30 hover:bg-white/10'
                    }`}
                  >
                    Landscape
                  </button>
                ) : null}
                {!s.box ? ([1, 2, 3, 4] as const).filter((lvl) => lvl < 4 || s.level >= 3).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    title={
                      lvl === 1
                        ? 'Major section'
                        : lvl === 2
                          ? 'Next section: 2.2 then 2.3'
                          : lvl === 3
                            ? 'Part of the section above: 2.2.1 then 2.2.2'
                            : 'Part of the level-3 section above: 2.2.1.1 then 2.2.1.2'
                    }
                    onClick={() => handleLevel(s.id, lvl)}
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                      s.level === lvl
                        ? 'bg-white text-gray-900 border-white'
                        : 'border-white/30 hover:bg-white/10'
                    }`}
                  >
                    L{lvl}
                  </button>
                )) : null}
                {!isEditing && !s.box && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(s.id);
                      setTitleDraft(s.title);
                    }}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded border border-white/30 hover:bg-white/10"
                  >
                    Rename
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-[11px] text-red-200 border border-white/30 px-2 py-0.5 rounded hover:bg-white/10"
                >
                  Delete
                </button>
              </div>
              )}
            </div>
            <div className="px-3.5 py-3">
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                {s.box
                  ? 'Text box'
                  : isMajor
                    ? `Section ${shownNum} \u2014 ${s.title}`
                    : `${shownNum} ${s.title}`}
              </label>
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
                placeholder={s.box ? 'Type in the box. Use the font tools above.' : 'Optional — leave blank for an empty structural section'}
              />
              </div>
              {sectionTextBoxes(media)
                .filter((box) => !orderedTextBoxIds(media).has(box.id))
                .map((box) => renderBoxEditor(s.id, media, box))}
              <SectionFigureCards
                media={media}
                side="after"
                onChange={(m) => onMediaChange(s.id, m)}
              />
              <SectionMediaControls
                media={{ ...media, images: [] }}
                headerBlue={headerBlue}
                nextTableTitle={nextTableCaptionForMajor(major, mediaMap, sections || [], s.id)}
                templateLegend={!!templateLegendIds?.has(s.id)}
                legendDropped={!!legendDroppedIds?.has(s.id)}
                renderTextBox={(box) => renderBoxEditor(s.id, media, box)}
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
                      const boxes = sectionTextBoxes(media);
                      onMediaChange(s.id, {
                        ...media,
                        textBox: undefined,
                        textBoxes: [
                          ...boxes,
                          {
                            id: 'tb' + Date.now() + Math.floor(Math.random() * 1000),
                            content: '',
                            align: 'left',
                            border: true,
                          },
                        ],
                      });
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
                onChange={(m) =>
                  onMediaChange(s.id, {
                    ...m,
                    images: [...media.images, ...(m.images || [])],
                  })
                }
              />
              {addSectionFor === s.id ? (
              <div className="mt-1.5 flex flex-wrap gap-2">
                <OmSectionInsert
                  variant="inline"
                  open
                  onOpenChange={(open) => setAddSectionFor(open ? s.id : null)}
                  major={major}
                  contextNum={s.sectionNum}
                  fixedNums={fixedNums}
                  existing={sections}
                  onAdd={onAddSection}
                />
              </div>
              ) : null}
            </div>
            <LandscapeCanvasContext.Provider value={inWide || wide}>{afterSection?.(s.sectionNum, s.id)}</LandscapeCanvasContext.Provider>
          </div>
          </div>
        );
      })}
    </>
  );
}
