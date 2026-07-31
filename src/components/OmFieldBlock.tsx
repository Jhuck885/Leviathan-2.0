'use client';

import { SectionMediaControls } from './SectionMediaControls';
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
}: Props) {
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
        media={getMedia(mediaMap, id)}
        headerBlue={tableHeaderBlue(projectType)}
        onChange={(m) => onMediaChange(id, m)}
      />
    </div>
  );
}
