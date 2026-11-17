'use client';

import { useContext, useEffect, useState, type ReactNode } from 'react';
import { SectionMediaControls } from './SectionMediaControls';
import { SectionFigureCards } from './SectionFigureCards';
import { SectionPdfAttach } from './SectionPdfAttach';
import { HmiPlateEditor, appendEmptyHmiPlate } from './HmiPlateEditor';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { RichTextArea } from './RichTextArea';
import { OmPageBreakMarker } from './OmPageBreakMarker';
import { LandscapeCanvasContext, OmLandscapeBadge, landscapeCanvasStyle, landscapeToggleTitle } from './OmLandscapeBadge';
import {
  type MediaMap,
  type SectionMedia,
  type SectionTextBox,
  getMedia,
  totalAttachedPdfBytes,
  appendOrderedTextBox,
  orderedTextBoxIds,
  sectionTextBoxes,
  tableHeaderBlue,
  withStartOnNewPage,
} from '@/lib/om-media';
import { nextTableCaptionForMajor } from '@/lib/om-table-numbering';
import { useTablePrintContext } from './om-table-print-context';
import { resolvedTableWidth, TABLE_WIDTH_MAX, TABLE_WIDTH_MIN } from '@/lib/om-table-col-widths';
import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { isFlowtronexFamily } from '@/lib/om-presets/hmi-touchscreen';
import { isWetBoilerplate } from '@/lib/om-replace-wet-leak';
import { displaySectionNum } from '@/lib/om-section-numbering';
import { isPackMajor } from '@/lib/om-template';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  mediaMap: MediaMap;
  onMediaChange: (key: string, media: SectionMedia) => void;
  projectType: string;
  /** Brand for colours (brandProjectType); defaults to projectType. */
  brandType?: string;
  major: number;
  sectionNum: string;
  /** What Page before / Page after store; defaults to sectionNum. A major card passes its template number. */
  pageAnchor?: string;
  fixedNums: string[];
  existingCustoms: CustomSection[];
  onAddSection: (data: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
  previewFrom?: {
    fixed: import('@/lib/om-template').FixedSection[];
    customs: CustomSection[];
    numberOverrides: Record<string, string>;
    hiddenIds?: string[];
  };
  projectDescription?: string;
  client?: string;
  sectionTitle?: string;
  onRename?: (title: string) => void;
  onDelete?: () => void;
  /** Prints on landscape pages (with its subsections); shown as a toggle with Rename and Delete. */
  landscape?: boolean;
  onToggleLandscape?: () => void;
  /** Number of the landscape section this one prints landscape with (a parent's setting), or null. */
  landscapeFrom?: string | null;
  isFixed?: boolean;
  /** The template already prints the safety legend in this section. */
  templateLegend?: boolean;
  /** This section never prints, so a legend flag here never prints (legendPlacement). */
  legendDropped?: boolean;
  /** Shown under the section heading, before its text (the 1.3 safety legend, where print puts it). */
  legendSlot?: ReactNode;
}

export function TextBoxEditor({
  box,
  onChange,
  leading,
}: {
  box: SectionTextBox;
  onChange: (next: SectionTextBox | undefined) => void;
  /** MoveButtons (or similar) rendered inline at the left of Border / Remove box. */
  leading?: ReactNode;
}) {
  const width = resolvedTableWidth(box.widthPct);
  return (
    <div className="mt-2" style={{ width: `${width}%`, marginLeft: 'auto', marginRight: 'auto' }}>
      <div className="flex flex-wrap items-center gap-1 mb-1">
        {leading}
        <button
          type="button"
          onClick={() => onChange({ ...box, border: box.border === false })}
          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
            box.border === false ? 'border-gray-300 text-gray-600' : 'bg-[#1565A3] text-white border-[#1565A3]'
          }`}
        >
          Border
        </button>
        <button
          type="button"
          onClick={() => onChange(undefined)}
          className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-red-200 text-red-700"
        >
          Remove box
        </button>
      </div>
      <div className="flex items-center gap-2 mb-1">
        <span className="w-16 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500">Width</span>
        <input
          type="range"
          min={TABLE_WIDTH_MIN}
          max={TABLE_WIDTH_MAX}
          step={1}
          value={width}
          onChange={(e) => onChange({ ...box, widthPct: resolvedTableWidth(Number(e.target.value)) })}
          aria-label="Box width"
          className="flex-1 min-w-0 accent-[#00468B]"
        />
        <span className="w-10 text-right text-[10px] font-mono text-gray-700">{width}%</span>
      </div>
      <div
        style={{
          border: box.border === false ? undefined : '1px solid #111',
          padding: box.border === false ? undefined : '8px 10px',
        }}
      >
        <RichTextArea
          value={box.content || ''}
          onChange={(content) => onChange({ ...box, content })}
          alignButtons
          rows={4}
          placeholder="Type in the box. Highlight the lines, then use Left, Center, Right, or Justify."
        />
      </div>
    </div>
  );
}

/** Border + side padding of a landscape fixed section's frame, set outside its text (OmBuilderCanvas pads sections 14px). */
const LANDSCAPE_FRAME_PX = 14;

export function OmFieldBlock({
  id,
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  mediaMap,
  onMediaChange,
  projectType,
  brandType,
  major,
  sectionNum,
  pageAnchor,
  fixedNums,
  existingCustoms,
  onAddSection,
  previewFrom,
  projectDescription,
  client,
  sectionTitle,
  onRename,
  onDelete,
  isFixed = false,
  landscape = false,
  onToggleLandscape,
  landscapeFrom = null,
  templateLegend = false,
  legendDropped = false,
  legendSlot,
}: Props) {
  const media = getMedia(mediaMap, id);
  // Prints on landscape pages: framed and as wide as that page on the canvas (not again inside a widened card).
  // The frame (1px border + 13px padding) sits in the 14px padding beside the section, so it takes no text width.
  const inWide = useContext(LandscapeCanvasContext);
  const wide = !inWide && (landscape || !!landscapeFrom);
  const boxes = sectionTextBoxes(media);
  const orderedBoxes = orderedTextBoxIds(media);
  const renderBoxEditor = (box: SectionTextBox, leading?: ReactNode) => (
    <TextBoxEditor
      key={box.id}
      box={box}
      leading={leading}
      onChange={(next) =>
        onMediaChange(id, {
          ...media,
          textBox: undefined,
          textBoxes: next
            ? boxes.map((row) => (row.id === box.id ? next : row))
            : boxes.filter((row) => row.id !== box.id),
        })
      }
    />
  );

  const addTextBox = (border = true) => {
    const box = {
      id: 'tb' + Date.now() + Math.floor(Math.random() * 1000),
      content: '',
      align: 'left' as const,
      border,
    };
    onMediaChange(id, appendOrderedTextBox(media, box));
  };
  const isHmiSection = id === 's3_5' && isFlowtronexFamily(projectType);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(sectionTitle || '');
  const shownMajor = parseInt(String(sectionNum || '').split('.')[0], 10) || major;
  const nextCaptionFor = useTablePrintContext()?.nextCaptionFor;
  // Print numbers new tables when the builder provides it; the bucket count is the fallback off the builder.
  const nextTableTitle = nextCaptionFor
    ? () => nextCaptionFor(id)
    : nextTableCaptionForMajor(major, mediaMap, existingCustoms || [], id, shownMajor);

  useEffect(() => {
    setTitleDraft(sectionTitle || '');
  }, [sectionTitle]);

  useEffect(() => {
    if ((projectType || '').toUpperCase() !== 'PS') return;
    if (!isWetBoilerplate(value)) return;
    let text = FTX_STANDARD_VERBIAGE[id] || '';
    if (id === 's1_1' && text) {
      text = resolvePurposeText(text, { description: projectDescription, client });
    }
    if (text && text !== value) onChange(text);
    
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, projectType]);

  const commitTitle = () => {
    setEditingTitle(false);
    const next = titleDraft.trim();
    if (onRename && next) onRename(next);
  };

  const handleDelete = () => {
    if (!onDelete) return;
    const name = sectionTitle || label || sectionNum;
    if (
      !window.confirm(
        `Remove section ${sectionNum} "${name}" from this manual?\n\nIt will drop from the body and the Table of Contents. You can restore it later from the section list.`
      )
    ) {
      return;
    }
    onDelete();
  };

  const shownNum = displaySectionNum(sectionNum);
  // A level 1 section always starts a new page, so its Page break is shown on and locked.
  const isMajorCard = !String(sectionNum || '').includes('.');
  const displayLabel = sectionTitle ? `${shownNum} ${sectionTitle}` : label;

  const commitMedia = (m: SectionMedia) =>
    onMediaChange(id, {
      ...m,
      images: m.images && m.images.length ? m.images : media.images,
    });

  return (
    <div
      id={`om-sec-${id}`}
      data-om-section={id}
      data-om-landscape-canvas={wide ? '' : undefined}
      className={wide ? 'rounded-md border border-blue-300 bg-white px-[13px] py-3' : undefined}
      style={wide ? landscapeCanvasStyle(LANDSCAPE_FRAME_PX) : undefined}
    >
      {media.startOnNewPage === true && !isMajorCard ? (
        <OmPageBreakMarker onClear={() => onMediaChange(id, withStartOnNewPage(media, false))} />
      ) : null}
      <div className="flex flex-wrap items-center gap-2 mb-1">
        {isFixed && onRename && editingTitle ? (
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <span className="text-[11px] font-mono text-gray-500 shrink-0">{shownNum}</span>
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(sectionTitle || '');
                  setEditingTitle(false);
                }
              }}
              autoFocus
              className="flex-1 min-w-0 text-[12px] font-semibold px-2 py-1 border border-[#1565A3] rounded focus:outline-none"
            />
            <button type="button" onClick={commitTitle} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1565A3] text-white">
              Save
            </button>
          </div>
        ) : (
          <label className="text-[11px] font-semibold text-gray-600 block flex-1 min-w-0">{displayLabel}</label>
        )}
        {(landscape || landscapeFrom) && !editingTitle && <OmLandscapeBadge from={landscape ? null : landscapeFrom} />}
        {isFixed && (
          <div className="flex items-center gap-1 shrink-0">
            {onToggleLandscape && !editingTitle && (
              <button
                type="button"
                aria-pressed={landscape || !!landscapeFrom}
                data-om-inherited={!landscape && landscapeFrom ? landscapeFrom : undefined}
                disabled={!landscape && !!landscapeFrom}
                title={landscapeToggleTitle(landscape, landscapeFrom)}
                onClick={onToggleLandscape}
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  landscape
                    ? 'bg-[#1565A3] border-[#1565A3] text-white'
                    : landscapeFrom
                      ? 'bg-[#1565A3]/15 border-[#1565A3]/40 text-[#1565A3] cursor-default'
                      : 'border-gray-300 text-gray-600 hover:border-[#1565A3] hover:text-[#1565A3]'
                }`}
              >
                Landscape
              </button>
            )}
            {onRename && !editingTitle && (
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(sectionTitle || label.replace(/^\d+(\.\d+)*\s*/, '') || '');
                  setEditingTitle(true);
                }}
                className="text-[10px] font-semibold px-2 py-0.5 rounded border border-gray-300 text-gray-600 hover:border-[#1565A3] hover:text-[#1565A3]"
              >
                Rename
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                className="text-[10px] font-semibold px-2 py-0.5 rounded border border-red-200 text-red-700 hover:bg-red-50"
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>
      {id === 's1_4' && (
        <p className="text-[11px] text-[#00468B] mb-1.5">
          <strong>Dynamic:</strong> fill the <em>Specifications</em> column in Table 1-1 below for this project.
        </p>
      )}
      {legendSlot}
      <SectionFigureCards media={media} side="before" onChange={(m) => onMediaChange(id, m)} />
      <RichTextArea
        value={value ?? ''}
        onChange={onChange}
        alignButtons
        rows={id === 's1_4' ? 2 : isHmiSection ? 4 : rows}
        placeholder={
          isHmiSection
            ? 'Intro / notes above the HMI plates (optional). Plates are managed below.'
            : placeholder
        }
      />
      {boxes.filter((box) => !orderedBoxes.has(box.id)).map((box) => renderBoxEditor(box))}
      {isHmiSection && (
        <HmiPlateEditor
          plates={media.hmiPlates || []}
          hideAddButton
          onChange={(hmiPlates) => onMediaChange(id, { ...media, hmiPlates })}
        />
      )}
      {/* After-body figures use MoveButtons in SectionMediaControls (blockOrder); hide the
          duplicate figure-card ↑↓ so one control owns order. Before-body figures stay here. */}
      <SectionMediaControls
        media={media}
        headerBlue={tableHeaderBlue(brandType || projectType)}
        nextTableTitle={nextTableTitle}
        onChange={(m) => onMediaChange(id, m)}
        renderTextBox={renderBoxEditor}
        sectionBreak={{ locked: isMajorCard }}
        sectionItems={[
          {
            label: 'Page before',
            onSelect: () =>
              onAddSection({
                sectionNum: '0',
                title: '',
                level: 1,
                content: '',
                page: true,
                insertBefore: pageAnchor ?? sectionNum,
              }),
          },
          { label: 'Text box', onSelect: () => addTextBox(true) },
          {
            label: 'Page after',
            onSelect: () =>
              onAddSection({
                sectionNum: '0',
                title: '',
                level: 1,
                content: '',
                page: true,
                insertAfter: pageAnchor ?? sectionNum,
              }),
          },
          { label: 'Add section', onSelect: () => setAddSectionOpen(true) },
        ]}
        showHmiPlateAdd={isHmiSection}
        templateLegend={templateLegend}
        legendDropped={legendDropped}
        onAddHmiPlate={
          isHmiSection
            ? () => onMediaChange(id, { ...media, hmiPlates: appendEmptyHmiPlate(media.hmiPlates || []) })
            : undefined
        }
      />
      {isPackMajor(major, projectType) && (
        <SectionPdfAttach
          sectionId={id}
          media={media}
          onChange={commitMedia}
          bookPdfBytes={totalAttachedPdfBytes(mediaMap)}
        />
      )}
      {addSectionOpen ? (
      <div className="mt-1.5 flex flex-wrap gap-2">
        <OmSectionInsert
          variant="inline"
          open
          onOpenChange={setAddSectionOpen}
          major={major}
          contextNum={sectionNum}
          fixedNums={fixedNums}
          existing={existingCustoms}
          previewFrom={previewFrom}
          onAdd={(data) => {
            if (data.box) {
              addTextBox(data.border !== false);
              return;
            }
            onAddSection(data);
          }}
        />
      </div>
      ) : null}
    </div>
  );
}
