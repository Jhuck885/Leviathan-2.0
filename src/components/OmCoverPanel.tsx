'use client';

import { displayDocNumber, isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { bookRole } from '@/lib/om-book-role';
import { useId, useRef } from 'react';
import {
  type OmCoverData,
  type RevisionRow,
  clampLogoWidth,
  LOGO_WIDTH_MIN,
  LOGO_WIDTH_MAX,
  DEFAULT_LOGO_WIDTH_PCT,
  issueLegendTable,
  revisionHistoryTable,
  withRevisionTable,
} from '@/lib/om-front-matter';
import { DEFAULT_COVER_BANNER } from '@/lib/om-cover-banner';
import { clampFigureWidth, FIGURE_WIDTH_MIN, FIGURE_WIDTH_MAX, compressImageToDataUrl } from '@/lib/om-media';
import { brandTableBlue, brandingFromProjectType } from '@/lib/brand-logos';
import { coverLogoSrc, withCoverLogo, withoutCoverLogo } from '@/lib/om-cover-logo';
import { resolveDivisionProjectType } from '@/lib/om-cover-panel-brand';
import { defaultCoverJobTitleFor } from '@/domain/config/project-types';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { SectionMediaControls } from './SectionMediaControls';
import { TablePrintContext } from './om-table-print-context';
import { emptyMedia, type SectionTable } from '@/lib/om-media';
import { COVER_NUMBER_EXAMPLE } from '@/lib/om-number-target';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';

/** Extra tables on the revision page print without a caption. */
const REVISION_TABLE_PRINT = { page: true } as const;

/** One table as a section's media, for the regular table editor. */
function pageTableMedia(tbl: SectionTable) {
  return { ...emptyMedia(), tables: [tbl], blockOrder: [{ kind: 'table' as const, id: tbl.id }] };
}

interface Props {
  cover: OmCoverData;
  onCoverChange: (next: OmCoverData) => void;
  revisionRows: RevisionRow[];
  /** Not called: the Revision History table is edited as a table (cover.revisionTable); stored rows are kept as they are. */
  onRevisionChange: (rows: RevisionRow[]) => void;
  documentNumber: string;
  projectType?: string;
  /** The saved WET template, so the logo agrees with print for a WET book with no saved type. */
  wetTemplateId?: string;
  /** The Master a Working copy was made from: the brand follows it (read only). */
  workingOf?: string;
  projectNumber?: string;
  onDocumentNumberChange?: (next: string) => void;
  /** When Master, Document number hint explains Masters stay unnumbered. */
  manualStatus?: unknown;
  /** Redacted Master GET carries role after the label was stripped. */
  role?: unknown;
  /** Non-owner Master: fields look disabled (#4A4A4A on #F5F5F5), no steppers. */
  readOnly?: boolean;
}

function brandLabel(projectType: string): string {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return 'Flowtronex';
    case 'wet':
      return 'WET';
    case 'floboy':
      return 'FloBoy';
    default:
      return 'MCI';
  }
}

const RO_FIELD =
  'w-full text-[13px] px-2.5 py-2 border border-gray-200 rounded bg-[#F5F5F5] text-[#4A4A4A]';

export function OmCoverPanel({
  cover,
  onCoverChange,
  revisionRows,
  documentNumber,
  projectType,
  wetTemplateId,
  workingOf,
  manualStatus,
  role,
  readOnly = false,
}: Props) {
  const fieldId = useId();
  const isMaster = bookRole(documentNumber, { manualStatus, role }) === 'master';
  const fileRef = useRef<HTMLInputElement>(null);
  const defaultJobTitle = defaultCoverJobTitleFor(resolveDivisionProjectType(projectType, documentNumber));
  const projectTitleValue =
    cover.projectTitle === null ? '' : cover.projectTitle || defaultJobTitle;

  const logoFileRef = useRef<HTMLInputElement>(null);

  /** One upload path for the system image and the cover logo: checks, compresses, keeps upload formats. */
  async function readPickedImage(e: React.ChangeEvent<HTMLInputElement>): Promise<string> {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return '';
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return '';
    }
    if (file.size > 25 * 1024 * 1024) {
      alert('Image is larger than 25MB. Please use a smaller file.');
      return '';
    }
    try {
      const dataUrl = await uploadImageDataUrl(
        await compressImageToDataUrl(file, { maxEdge: 1600, quality: 0.8 })
      );
      if (!dataUrl) alert(UPLOAD_IMAGE_UNREADABLE);
      return dataUrl;
    } catch {
      alert('Could not read that image.');
      return '';
    }
  }

  async function onImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const dataUrl = await readPickedImage(e);
    if (dataUrl) onCoverChange({ ...cover, systemImageDataUrl: dataUrl });
  }

  async function onLogoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const dataUrl = await readPickedImage(e);
    if (dataUrl) onCoverChange(withCoverLogo(cover, dataUrl));
  }

  const revisionTable = revisionHistoryTable(revisionRows, cover);
  const legendTable = issueLegendTable(cover);

  function deleteLegend() {
    const next = { ...cover, issueLegend: null };
    delete next.issueLegendTable;
    onCoverChange(next);
  }

  const imgW = clampFigureWidth(cover.systemImageWidthPercent);
  const logoW = clampLogoWidth(cover.logoWidthPercent ?? DEFAULT_LOGO_WIDTH_PCT);
  const logoBrand = brandProjectType({ projectType, documentNumber, wetTemplateId, workingOf });
  const logo = coverLogoSrc(cover, logoBrand);
  const label = brandLabel(logoBrand);
  const tableBlue = brandTableBlue(logoBrand);

  return (
    <div className="space-y-3">
      <div id="om-sec-cover" className="bg-white border border-mci-border rounded-md overflow-hidden">
        <div className="bg-mci-charcoal text-white px-3.5 py-2.5">
          <h2 className="text-[13px] font-bold tracking-wide uppercase">Cover Page</h2>
        </div>
        <div className="px-3.5 py-3 space-y-3">
          <div>
            <label htmlFor={`${fieldId}-docnum`} className="text-[11px] font-semibold text-gray-600 block mb-1">
              Document number
            </label>
            <input
              id={`${fieldId}-docnum`}
              type="text"
              value={displayDocNumber(documentNumber)}
              readOnly
              className={
                isMaster || readOnly
                  ? 'w-full text-[13px] font-mono px-2.5 py-2 border border-gray-200 rounded bg-[#F5F5F5] text-[#4A4A4A]'
                  : 'w-full text-[13px] font-mono px-2.5 py-2 border border-mci-border rounded bg-gray-50 text-gray-800'
              }
              placeholder={
                isMaster
                  ? 'Masters stay unnumbered'
                  : isPlaceholderDocNumber(documentNumber)
                    ? 'Unnumbered. Use Assign number above when you have one.'
                    : COVER_NUMBER_EXAMPLE
              }
            />
            <p className="text-[10px] text-gray-400 mt-1">
              {isMaster
                ? 'Masters stay unnumbered. Each document made from it gets its own number.'
                : isPlaceholderDocNumber(documentNumber)
                  ? 'Prints on the cover and in the header of every page once assigned. Use Assign number to give this manual its number.'
                  : 'Prints on the cover and in the header of every page. Use Change number to correct a draft or issue the next revision.'}
            </p>
          </div>

          <div>
            <label htmlFor={`${fieldId}-banner`} className="text-[11px] font-semibold text-gray-600 block mb-1">
              Cover title (banner)
            </label>
            <input
              id={`${fieldId}-banner`}
              type="text"
              value={cover.bannerTitle ?? DEFAULT_COVER_BANNER}
              onChange={(e) => onCoverChange({ ...cover, bannerTitle: e.target.value })}
              placeholder={DEFAULT_COVER_BANNER}
              autoComplete="off"
              readOnly={readOnly}
              disabled={readOnly}
              className={
                readOnly
                  ? 'w-full text-[15px] font-bold uppercase tracking-wide px-2.5 py-2 border border-gray-200 rounded bg-[#F5F5F5] text-[#4A4A4A]'
                  : 'w-full text-[15px] font-bold uppercase tracking-wide px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red'
              }
            />
            {readOnly ? null : (
            <p className="text-[10px] text-gray-400 mt-1">
              You own this line. Backspace works. Empty field prints TITLE.
            </p>
            )}
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              Cover logo
            </label>
            <div className="flex flex-wrap items-start gap-3">
              {logo.broken ? (
                <div
                  className="flex items-center justify-center border border-dashed border-gray-400 bg-gray-100 text-[10px] font-bold text-gray-600 rounded px-3"
                  style={{ width: 180, height: 52 }}
                >
                  {IMAGE_UNAVAILABLE_TEXT}
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logo.src}
                  alt={logo.uploaded ? 'Cover logo preview' : `${label} logo preview`}
                  className="object-contain border border-gray-200 bg-white rounded p-1"
                  style={{ width: Math.min(180, logoW * 2.4), height: 'auto', maxHeight: 52 }}
                />
              )}
              {readOnly ? null : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  data-testid="cover-logo-replace"
                  onClick={() => logoFileRef.current?.click()}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#00468B]"
                >
                  Replace Logo
                </button>
                {logo.uploaded && (
                  <button
                    type="button"
                    data-testid="cover-logo-remove"
                    onClick={() => onCoverChange(withoutCoverLogo(cover))}
                    className="text-[11px] px-2.5 py-1 rounded border border-red-200 text-red-600"
                  >
                    Remove
                  </button>
                )}
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onLogoPick}
                />
              </div>
              )}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label htmlFor={`${fieldId}-logo-size`} className="text-[10px] text-gray-500">Logo size</label>
              <input
                id={`${fieldId}-logo-size`}
                type="number"
                data-testid="cover-logo-size"
                min={LOGO_WIDTH_MIN}
                max={LOGO_WIDTH_MAX}
                value={logoW}
                onChange={(e) =>
                  onCoverChange({
                    ...cover,
                    logoWidthPercent: clampLogoWidth(Number(e.target.value)),
                  })
                }
                readOnly={readOnly}
                disabled={readOnly}
                className={
                  readOnly
                    ? 'w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-200 rounded text-right bg-[#F5F5F5] text-[#4A4A4A]'
                    : 'w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right'
                }
              />
              <span className="text-[10px] text-gray-500">%</span>
            </div>
            {readOnly ? null : (
            <p className="text-[10px] text-gray-400 mt-1">
              {logo.uploaded
                ? `This book's own logo. Remove goes back to the official ${label} logo.`
                : `Official ${label} logo. Replace Logo to use this book's own.`}{' '}
              Enter width as percent of the page (20–90).
            </p>
            )}
          </div>

          <div>
            <label htmlFor={`${fieldId}-project-title`} className="text-[11px] font-semibold text-gray-600 block mb-1">
              Project / site title
            </label>
            <input
              id={`${fieldId}-project-title`}
              type="text"
              value={projectTitleValue}
              onChange={(e) =>
                onCoverChange({
                  ...cover,
                  projectTitle: e.target.value === '' ? null : e.target.value,
                })
              }
              placeholder={defaultJobTitle || 'e.g. City of Manvel WRF Pump Station'}
              readOnly={readOnly}
              disabled={readOnly}
              className={readOnly ? RO_FIELD : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red'}
            />
            {readOnly ? null : (
            <p className="text-[10px] text-gray-400 mt-1">
              Template default shows when unset. Clear the field to print nothing on the cover.
            </p>
            )}
          </div>

          <div>
            <label htmlFor={`${fieldId}-specs`} className="text-[11px] font-semibold text-gray-600 block mb-1">
              System specs line
            </label>
            <input
              id={`${fieldId}-specs`}
              type="text"
              value={cover.systemSpecs}
              onChange={(e) => onCoverChange({ ...cover, systemSpecs: e.target.value })}
              placeholder="e.g. 340 GPM @ 85 PSI"
              readOnly={readOnly}
              disabled={readOnly}
              className={readOnly ? RO_FIELD : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red'}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              System image (cover)
            </label>
            <div className="flex flex-wrap items-start gap-3">
              {cover.systemImageDataUrl && !safeImageSrc(cover.systemImageDataUrl) ? (
                <div
                  className="flex items-center justify-center border border-dashed border-gray-400 bg-gray-100 text-[10px] font-bold text-gray-600 rounded px-3"
                  style={{ width: 180, height: 80 }}
                >
                  {IMAGE_UNAVAILABLE_TEXT}
                </div>
              ) : cover.systemImageDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safeImageSrc(cover.systemImageDataUrl)}
                  alt="System"
                  className="object-contain border border-gray-200 bg-white rounded"
                  style={{ maxWidth: 180, maxHeight: 120 }}
                />
              ) : (
                <div className="w-[180px] h-[100px] border border-dashed border-gray-300 rounded flex items-center justify-center text-[11px] text-gray-400">
                  No image
                </div>
              )}
              {readOnly ? null : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#00468B]"
                >
                  {cover.systemImageDataUrl ? 'Replace Image' : '+ Add System Image'}
                </button>
                {cover.systemImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => onCoverChange({ ...cover, systemImageDataUrl: '' })}
                    className="text-[11px] px-2.5 py-1 rounded border border-red-200 text-red-600"
                  >
                    Remove
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onImagePick}
                />
              </div>
              )}
            </div>
            {cover.systemImageDataUrl && (
              <div className="mt-2 flex items-center gap-2">
                <label htmlFor={`${fieldId}-image-size`} className="text-[10px] text-gray-500">Image size</label>
                <input
                id={`${fieldId}-image-size`}
                  type="number"
                  min={FIGURE_WIDTH_MIN}
                  max={FIGURE_WIDTH_MAX}
                  value={imgW}
                  onChange={(e) =>
                    onCoverChange({
                      ...cover,
                      systemImageWidthPercent: clampFigureWidth(Number(e.target.value)),
                    })
                  }
                  readOnly={readOnly}
                  disabled={readOnly}
                  className={
                    readOnly
                      ? 'w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-200 rounded text-right bg-[#F5F5F5] text-[#4A4A4A]'
                      : 'w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right'
                  }
                />
                <span className="text-[10px] text-gray-500">%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div id="om-sec-revision" className="bg-white border border-mci-border rounded-md overflow-hidden">
        <div className="bg-mci-charcoal text-white px-3.5 py-2.5 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-wide uppercase">
            Revision History (Page 2)
          </h2>
        </div>
        <div className="px-3.5 py-3 overflow-x-auto">
          <p className="text-[11px] text-gray-500 mb-2">
            Appears on page 2 with Issue Legend. A new document still starts with the five standard columns.
          </p>
          <TablePrintContext.Provider value={REVISION_TABLE_PRINT}>
            {/* Same table editor as every other table; the table is stored once it is edited. */}
            <SectionMediaControls
              editorOnly
              tablesOnly
              keepTable
              keepColumnHeaders
              headerBlue={tableBlue}
              media={pageTableMedia(revisionTable)}
              onChange={(next) => {
                const tbl = next.tables.find((t) => t.id === revisionTable.id);
                if (tbl) onCoverChange(withRevisionTable(cover, tbl));
              }}
            />
            {legendTable ? (
              <SectionMediaControls
                editorOnly
                tablesOnly
                keepColumnHeaders
                headerBlue={tableBlue}
                media={pageTableMedia(legendTable)}
                onChange={(next) => {
                  const tbl = next.tables.find((t) => t.id === legendTable.id);
                  if (tbl) onCoverChange({ ...cover, issueLegendTable: tbl });
                  else deleteLegend();
                }}
              />
            ) : null}
          </TablePrintContext.Provider>
          <p className="text-[11px] text-gray-500 mt-4 mb-1">
            Extra tables on this page. They are not numbered and are not in the table count.
          </p>
          <TablePrintContext.Provider value={REVISION_TABLE_PRINT}>
          <SectionMediaControls
            tablesOnly
            headerBlue={tableBlue}
            media={{ ...emptyMedia(), tables: cover.revisionTables || [] }}
            onChange={(next) => {
              const byId = new Map((next.tables || []).map((tbl) => [tbl.id, tbl]));
              const ordered: SectionTable[] = [];
              (next.blockOrder || []).forEach((ref) => {
                if (ref.kind !== 'table') return;
                const tbl = byId.get(ref.id);
                if (!tbl) return;
                ordered.push(tbl);
                byId.delete(ref.id);
              });
              byId.forEach((tbl) => ordered.push(tbl));
              onCoverChange({ ...cover, revisionTables: ordered });
            }}
          />
          </TablePrintContext.Provider>
        </div>
      </div>
    </div>
  );
}
