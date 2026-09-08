'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { OmSectionInsert, type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock } from './OmFieldBlock';
import { OmCoverPanel } from './OmCoverPanel';
import { DraftsList } from './DraftsList';
import { DocumentContextBar } from './DocumentContextBar';
import { OmBuilderToolsSlot } from './OmBuilderToolsSlot';
import { OmStripToIntro } from './OmStripToIntro';
import {
  type MediaMap,
  type SectionMedia,
  OM_FONT_STACK,
  mediaMapForDraftSave,
} from '@/lib/om-media';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { getOmTemplate, emptyFieldMap, majorBodyFieldId } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import {
  type SectionOverrides,
  emptySectionOverrides,
  normalizeSectionOverrides,
  isHidden,
  resolveSectionTitle,
  resolveSectionNum,
} from '@/lib/om-section-overrides';
import {
  insertCustomAfter,
  moveCustomSibling,
  deleteCustomAndResequence,
  canMoveCustomSibling,
} from '@/lib/om-section-numbering';
import { rebucketCustomSections, standaloneCustomMajors } from '@/lib/om-custom-buckets';
import { getWetTemplateMeta } from '@/lib/om-wet-templates';
import { resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { bootDocumentNumberFromWindow } from '@/lib/om-draft-boot';
import { applyLocalMediaMirror, saveLocalMediaMirror } from '@/lib/om-local-media';
import { idsForMajor, idsExceptIntroduction, mergeHidden } from '@/lib/om-hide-sections';
import { setHiddenSectionIds } from '@/lib/om-visible-majors';

export type OmBuilderContext = {
  documentNumber: string;
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
  wetTemplateId?: string;
};

export function OmBuilder() {
  return null;
}
