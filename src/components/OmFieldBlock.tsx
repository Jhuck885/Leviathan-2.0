'use client';

import { useEffect, useRef } from 'react';
import { SectionMediaControls } from './SectionMediaControls';
import { SectionPdfAttach } from './SectionPdfAttach';
import { HmiPlateEditor, appendEmptyHmiPlate } from './HmiPlateEditor';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  tableHeaderBlue,
  emptyMedia,
} from '@/lib/om-media';
import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { isFlowtronexFamily } from '@/lib/om-presets/hmi-touchscreen';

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
}: Props) {
  const media = getMedia(mediaMap, id);
  const seededRef = useRef(false);
  const isHmiSection = id === 's3_5' && isFlowtronexFamily(projectType);

  useEffect(() => {
    if (seededRef.current) return;
    if ((projectType || '').toUpperCase() !== 'PS') return;

    if (!String(value || '').trim()) {
      let text = FTX_STANDARD_VERBIAGE[id] || '';
      if (id === 's1_1' && text) {
        text = resolvePurposeText(text, {
          description: projectDescription,
          client,
        });
      }
      if (text) {
        seededRef.current = true;
        onChange(text);
      }
    }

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
  }, [id, value, projectType, projectDescription, client, mediaMap, onChange, onMediaChange]);

  return (
    <div>
      <label className="text-[11px] font-semibold text-gray-600 block mb-1">{label}</label>
      {id === 's1_4' && (
        <p className="text-[11px] text-[#00468B] mb-1.5">
          <strong>Dynamic:</strong> fill the <em>Specifications</em> column in Table 1-1 below for this project.
          Section text is standard; add images or extra tables if needed.
        </p>
      )}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={id === 's1_4' ? 2 : isHmiSection ? 4 : rows}
        placeholder={
          isHmiSection
            ? 'Intro / notes above the HMI plates (optional). Plates are managed below.'
            : placeholder
        }
        className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red resize-y min-h-[70px]"
      />

      {isHmiSection && (
        <HmiPlateEditor
          plates={media.hmiPlates || []}
          hideAddButton
          onChange={(hmiPlates) =>
            onMediaChange(id, {
              ...media,
              hmiPlates,
            })
          }
        />
      )}

      <SectionMediaControls
        media={media}
        headerBlue={tableHeaderBlue(projectType)}
        onChange={(m) => onMediaChange(id, m)}
        showHmiPlateAdd={isHmiSection}
        onAddHmiPlate={
          isHmiSection
            ? () =>
                onMediaChange(id, {
                  ...media,
                  hmiPlates: appendEmptyHmiPlate(media.hmiPlates || []),
                })
            : undefined
        }
      />
      <SectionPdfAttach
        sectionId={id}
        media={media}
        onChange={(m) => onMediaChange(id, m)}
      />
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
