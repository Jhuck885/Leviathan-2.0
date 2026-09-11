import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
  pdfHasPayload,
} from './om-media';
import { downloadMergedPdfPacks } from './om-pdf-merge';
import { writeOmPdfBytes, downloadPdfBytes } from './om-pdf-write';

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
    const m = src.match(/MCI[\u2013\u2014-]([A-Z]{2,3})/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap,
  projectType?: string
): Promise<{ packsMerged: boolean; packPages: number; packErrors: string[] }> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  resolveProjectType(projectType, filename, htmlBody);

  const attachments: SectionPdfAttachment[] = mediaMap ? collectOrderedPdfAttachments(mediaMap) : [];
  const ready = attachments.filter(pdfHasPayload);
  const baseName = (filename || 'O&M').replace(/\.pdf$/i, '');
  let packsMerged = false;
  let packPages = 0;
  let packErrors: string[] = [];

  if (ready.length) {
    try {
      const result = await downloadMergedPdfPacks(ready, `${baseName}-SECTION-PACKS.pdf`);
      packsMerged = result.ok;
      packPages = result.pageCount;
      packErrors = result.errors;
    } catch (err) {
      packErrors.push(err instanceof Error ? err.message : String(err));
    }
  } else if (attachments.length) {
    packErrors.push('PDF packs are listed but have no file data in this session. Re-attach them.');
  }

  const bytes = await writeOmPdfBytes(htmlBody, baseName);
  downloadPdfBytes(bytes, `${baseName}.pdf`);

  if (packsMerged) {
    window.alert(`Section packs downloaded: ${baseName}-SECTION-PACKS.pdf (${packPages} pages).`);
  } else if (packErrors.length) {
    window.alert('Section packs could not be merged:\n\n' + packErrors.join('\n'));
  }

  return { packsMerged, packPages, packErrors };
}
