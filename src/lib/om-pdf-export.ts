import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
  pdfHasPayload,
} from './om-media';
import { downloadMergedPdfPacks } from './om-pdf-merge';
import { brandTableBlue, HEADER_LOGO_HEIGHT } from './brand-logos';
import { applyMeasuredTocPages } from './om-toc-paginate';
import { isMntFilterExport, pruneMntResiduals, restorePsFromMntBleed } from './om-mnt-prune';
import { paintLevel1BrandBlue } from './om-level1-color';

const OM_PRINT_FONT =
  "'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif";

function resolveProjectType(
  projectType: string | undefined,
  filename: string,
  htmlBody: string
): string {
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') {
    return explicit;
  }
  const sources = [filename, htmlBody.slice(0, 8000)];
  for (const src of sources) {
    const m = src.match(/MCI\\s*[\\u2013\\u2014-]\\s*([A-Z]{2,3})\\b/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}
