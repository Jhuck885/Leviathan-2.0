'use client';

import { useRef, useState, useCallback } from 'react';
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
} from '@/lib/om-media';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
}

function normalizeMedia(m: SectionMedia): SectionMedia {
  return {
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
    pdfs: m.pdfs || [],
    hmiPlates: m.hmiPlates || [],
  };
}
