'use client';

import { SectionMediaControls } from './SectionMediaControls';
import { SectionPdfAttach } from './SectionPdfAttach';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  tableHeaderBlue,
} from '@/lib/om-media';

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
}: Props) {
  const media = getMedia(mediaMap, id);

  return (
    <div>
      <label className="text-[11px] font-semibold text-gray-600 block mb-1">{label}</label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red resize-y min-h-[70px]"
      />
      <SectionMediaControls
        media={media}
        headerBlue={tableHeaderBlue(projectType)}
        onChange={(m) => onMediaChange(id, m)}
      />
      <SectionPdfAttach
        sectionId={id}
        media={media}
        onChange={(m) => onMediaChange(id, m)}
      />
      {/* Add Section sits with media actions for every field; blank body allowed */}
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
