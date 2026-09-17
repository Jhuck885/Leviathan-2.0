'use client';

import { useEffect, useRef, useState } from 'react';
import { SectionMediaControls } from './SectionMediaControls';
import { SectionFigureCards } from './SectionFigureCards';
import { SectionPdfAttach } from './SectionPdfAttach';
import { HmiPlateEditor, appendEmptyHmiPlate } from './HmiPlateEditor';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { RichTextArea } from './RichTextArea';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  tableHeaderBlue,
  emptyMedia,
} from '@/lib/om-media';
import { nextTableCaptionForMajor } from '@/lib/om-table-numbering';
import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { isFlowtronexFamily } from '@/lib/om-presets/hmi-touchscreen';
import { isWetBoilerplate } from '@/lib/om-replace-wet-leak';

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
  major: number;
  sectionNum: string;
  fixedNums: string[];
  existingCustoms: CustomSection[];
  onAddSection: (data: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
  projectDescription?: string;
  client?: string;
  sectionTitle?: string;
  onRename?: (title: string) => void;
  onDelete?: () => void;
  isFixed?: boolean;
}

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
  major,
  sectionNum,
  fixedNums,
  existingCustoms,
  onAddSection,
  projectDescription,
  client,
  sectionTitle,
  onRename,
  onDelete,
  isFixed = false,
}: Props) {
  const media = getMedia(mediaMap, id);
  const seededRef = useRef(false);
  const isHmiSection = id === 's3_5' && isFlowtronexFamily(projectType);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(sectionTitle || '');
  const nextTableTitle = nextTableCaptionForMajor(major, mediaMap, existingCustoms || [], id);

  useEffect(() => {
    setTitleDraft(sectionTitle || '');
  }, [sectionTitle]);

  useEffect(() => {
    if ((projectType || '').toUpperCase() !== 'PS') {
      seededRef.current = true;
      return;
    }
    const wetLeak = isWetBoilerplate(value);
    const empty = !String(value || '').trim();
    if (!wetLeak && !empty) {
      seededRef.current = true;
      return;
    }
    let text = FTX_STANDARD_VERBIAGE[id] || '';
    if (id === 's1_1' && text) {
      text = resolvePurposeText(text, { description: projectDescription, client });
    }
    if (text) onChange(text);
    seededRef.current = true;
    if (id === 's1_4') {
      const m = getMedia(mediaMap, id);
      const hasOverview = (m.tables || []).some((t) =>
        (t.title || '').toLowerCase().includes('table 1-1')
      );
      if (!hasOverview) {
        const table = createOverviewSpecsTable();
        onMediaChange(id, {
          ...emptyMedia(),
          images: m.images || [],
          alerts: m.alerts || [],
          pdfs: m.pdfs || [],
          hmiPlates: m.hmiPlates || [],
          tables: [...(m.tables || []), table],
        });
      }
    }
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

  const displayLabel = sectionTitle ? `${sectionNum} ${sectionTitle}` : label;

  const commitMedia = (m: SectionMedia) =>
    onMediaChange(id, {
      ...m,
      images: m.images && m.images.length ? m.images : media.images,
    });

  return (
    <div id={`om-sec-${id}`} data-om-section={id}>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        {isFixed && onRename && editingTitle ? (
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <span className="text-[11px] font-mono text-gray-500 shrink-0">{sectionNum}</span>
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
        {isFixed && (
          <div className="flex items-center gap-1 shrink-0">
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
                className="text-[10px] font-semibold px-2 py-0.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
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
      <SectionFigureCards media={media} side="before" onChange={(m) => onMediaChange(id, m)} />
      <RichTextArea
        value={value ?? ''}
        onChange={onChange}
        rows={id === 's1_4' ? 2 : isHmiSection ? 4 : rows}
        placeholder={
          isHmiSection
            ? 'Intro / notes above the HMI plates (optional). Plates are managed below.'
            : placeholder
        }
      />
      {isHmiSection && (
        <HmiPlateEditor
          plates={media.hmiPlates || []}
          hideAddButton
          onChange={(hmiPlates) => onMediaChange(id, { ...media, hmiPlates })}
        />
      )}
      <SectionFigureCards media={media} side="after" onChange={(m) => onMediaChange(id, m)} />
      <SectionMediaControls
        media={{ ...media, images: [] }}
        headerBlue={tableHeaderBlue(projectType)}
        nextTableTitle={nextTableTitle}
        onChange={(m) =>
          onMediaChange(id, {
            ...m,
            images: [...media.images, ...(m.images || [])],
          })
        }
        showHmiPlateAdd={isHmiSection}
        onAddHmiPlate={
          isHmiSection
            ? () => onMediaChange(id, { ...media, hmiPlates: appendEmptyHmiPlate(media.hmiPlates || []) })
            : undefined
        }
      />
      <SectionPdfAttach sectionId={id} media={media} onChange={commitMedia} />
      <div className="mt-1.5">
        <OmSectionInsert
          variant="inline"
          major={major}
          contextNum={sectionNum}
          fixedNums={fixedNums}
          existing={existingCustoms}
          onAdd={onAddSection}
        />
      </div>
    </div>
  );
}
