'use client';

import { useRef, useState } from 'react';
import {
  type SectionImage,
  type SectionTable,
  type SectionMedia,
  type SafetyAlertType,
  type SectionSafetyAlert,
  FLOWTRONEX_TABLE_BLUE,
  SAFETY_ALERT_TYPES,
  SAFETY_ALERT_DEFS,
  newImageId,
  newTableId,
  newAlertId,
  defaultTable,
  defaultAttachmentIndexTable,
  equalColWidths,
  clampFigureWidth,
  DEFAULT_FIGURE_WIDTH_PCT,
  FIGURE_SIZE_PRESETS,
  FIGURE_WIDTH_MIN,
  FIGURE_WIDTH_MAX,
  compressImageToDataUrl,
} from '@/lib/om-media';
import { OmNewTableHeaders, resizeTableDraft } from './OmNewTableHeaders';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  showHmiPlateAdd?: boolean;
  onAddHmiPlate?: () => void;
  nextTableTitle?: string;
}

export function SectionMediaControls(props: Props) {
  return null;
}
