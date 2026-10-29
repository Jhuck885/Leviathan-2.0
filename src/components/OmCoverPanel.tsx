'use client';

import { displayDocNumber, isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { bookRole } from '@/lib/om-book-role';
import { useRef } from 'react';
import {
  type OmCoverData,
  type RevisionRow,
  clampLogoWidth,
  clampCoverGap,
  LOGO_WIDTH_MIN,
  LOGO_WIDTH_MAX,
  DEFAULT_LOGO_WIDTH_PCT,
  coverProjectNumberLine,
  issueLegendTable,
  revisionHistoryTable,
  withRevisionTable,
} from '@/lib/om-front-matter';
import { DEFAULT_COVER_BANNER } from '@/lib/om-cover-banner';
import { clampFigureWidth, FIGURE_WIDTH_MIN, FIGURE_WIDTH_MAX, compressImageToDataUrl } from '@/lib/om-media';
import {
  brandLogoDataUrl,
  brandTableBlue,
  brandingFromProjectType,
} from '@/lib/brand-logos';
import { resolveDivisionProjectType } from '@/lib/om-cover-panel-brand';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { SectionMediaControls } from './SectionMediaControls';
import { TablePrintContext } from './om-table-print-context';
import { emptyMedia, type SectionTable } from '@/lib/om-media';
import { COVER_NUMBER_EXAMPLE } from '@/lib/om-number-target';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { RO_FIELD_CLASS } from './om-builder-readonly-context';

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
  projectNumber?: string;
  onDocumentNumberChange?: (next: string) => void;
  /** When Master, Document number hint explains Masters stay unnumbered. */
  manualStatus?: unknown;
  /** Redacted Master GET carries role after the label was stripped. */
  role?: unknown;
  /** Non-owner Master or Superseded: fields look read-only (#1C1C1C on #F5F6F7), no steppers. */
  readOnly?: boolean;
  /** Superseded: replace the Change number helper with "Open REV N.M to edit." */
  openRevHint?: string;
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

function GapStepper({
  label,
  value,
  onChange,
  readOnly = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  readOnly?: boolean;
}) {
  const n = clampCoverGap(value);
  if (readOnly) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-600">{label}</span>
        <span className="w-10 text-center text-[12px] font-mono font-semibold px-2 py-1 rounded border border-gray-200 bg-[#F5F6F7] text-[#1C1C1C]">
          {n}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-gray-600">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(clampCoverGap(n - 1))}
          className="w-6 h-6 text-[13px] font-bold border border-gray-300 rounded bg-white hover:border-mci-red"
          aria-label={`Remove blank line ${label}`}
        >
          −
        </button>
        <span className="w-6 text-center text-[12px] font-mono font-semibold">{n}</span>
        <button
          type="button"
          onClick={() => onChange(clampCoverGap(n + 1))}
          className="w-6 h-6 text-[13px] font-bold border border-gray-300 rounded bg-white hover:border-mci-red"
          aria-label={`Add blank line ${label}`}
        >
          +
        </button>
      </div>
    </div>
  );
}

const RO_FIELD = RO_FIELD_CLASS;

export function OmCoverPanel({
  cover,
  onCoverChange,
  revisionRows,
  documentNumber,
  projectType,
  wetTemplateId,
  projectNumber,
  manualStatus,
  role,
  readOnly = false,
  openRevHint,
}: Props) {
  const isMaster = bookRole(documentNumber, { manualStatus, role }) === 'master';
  const fileRef = useRef<HTMLInputElement>(null);
  const type = resolveDivisionProjectType(projectType, documentNumber);
  const autoNumber = coverProjectNumberLine({
    projectType: type,
    projectNumber: projectNumber || '',
    documentNumber,
  });

  async function onImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      alert('Image is larger than 25MB. Please use a smaller file.');
      return;
    }
    try {
      const dataUrl = await uploadImageDataUrl(
        await compressImageToDataUrl(file, { maxEdge: 1600, quality: 0.8 })
      );
      if (!dataUrl) {
        alert(UPLOAD_IMAGE_UNREADABLE);
        return;
      }
      onCoverChange({
        ...cover,
        systemImageDataUrl: dataUrl,
      });
    } catch {
      alert('Could not read that image.');
    }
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
  const logoBrand = brandProjectType({ projectType, documentNumber, wetTemplateId });
  const logoSrc = brandLogoDataUrl(logoBrand);
  const label = brandLabel(logoBrand);
  const tableBlue = brandTableBlue(type);

  return (
    <div className="space-y-3">
      <div id="om-sec-cover" className="bg-white border border-mci-border rounded-md overflow-hidden">
        <div className="bg-mci-charcoal text-white px-3.5 py-2.5">
          <h2 className="text-[13px] font-bold tracking-wide uppercase">Cover Page</h2>
        </div>
        <div className="px-3.5 py-3 space-y-3">
          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              Document number
            </label>
            <input
              type="text"
              value={displayDocNumber(documentNumber)}
              readOnly
              className={
                isMaster || readOnly
                  ? 'w-full text-[13px] font-mono px-2.5 py-2 border border-gray-200 rounded bg-[#F5F6F7] text-[#1C1C1C]'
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
            <p className="text-[10px] text-gray-400 mt-1" data-testid="om-cover-doc-hint">
              {isMaster
                ? 'Masters stay unnumbered. Each document made from it gets its own number.'
                : readOnly && openRevHint
                  ? openRevHint
                  : isPlaceholderDocNumber(documentNumber)
                    ? 'Prints on the cover and in the header of every page once assigned. Use Assign number to give this manual its number.'
                    : 'Prints on the cover and in the header of every page. Use Change number to correct a draft or issue the next revision.'}
            </p>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              Cover title (banner)
            </label>
            <input
              type="text"
              value={cover.bannerTitle ?? DEFAULT_COVER_BANNER}
              onChange={(e) => onCoverChange({ ...cover, bannerTitle: e.target.value })}
              placeholder={DEFAULT_COVER_BANNER}
              autoComplete="off"
              readOnly={readOnly}
              disabled={readOnly}
              className={
                readOnly
                  ? 'w-full text-[15px] font-bold uppercase tracking-wide px-2.5 py-2 border border-gray-200 rounded bg-[#F5F6F7] text-[#1C1C1C]'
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
              Cover logo size (%)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoSrc}
                alt={`${label} logo preview`}
                className="object-contain border border-gray-200 bg-white rounded p-1"
                style={{ width: Math.min(180, logoW * 2.4), height: 'auto', maxHeight: 52 }}
              />
              {readOnly ? (
                <span className="w-16 text-[13px] font-mono px-2 py-1.5 border border-gray-200 rounded text-right bg-[#F5F6F7] text-[#1C1C1C]">
                  {logoW}%
                </span>
              ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={LOGO_WIDTH_MIN}
                  max={LOGO_WIDTH_MAX}
                  value={logoW}
                  onChange={(e) =>
                    onCoverChange({
                      ...cover,
                      logoWidthPercent: clampLogoWidth(Number(e.target.value)),
                    })
                  }
                  className="w-16 text-[13px] font-mono px-2 py-1.5 border border-gray-300 rounded text-right"
                />
                <span className="text-[11px] text-gray-500">%</span>
              </div>
              )}
            </div>
            {readOnly ? null : (
            <p className="text-[10px] text-gray-400 mt-1">
              Official {label} logo. Enter width as percent of the page (20–90).
            </p>
            )}
          </div>

          <div className="rounded border border-gray-200 bg-gray-50 px-3 py-3 space-y-2">
            <p className="text-[11px] font-semibold text-gray-600">Cover spacing</p>
            {readOnly ? null : (
            <p className="text-[10px] text-gray-400">
              Each click adds or removes one blank line. Cluster stays together.
            </p>
            )}
            <GapStepper
              label="Above cover banner"
              value={cover.gapBeforeBanner ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeBanner: n })}
              readOnly={readOnly}
            />
            <GapStepper
              label="Above system image"
              value={cover.gapBeforeImage ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeImage: n })}
              readOnly={readOnly}
            />
            <GapStepper
              label="Above project / client block"
              value={cover.gapBeforeTitle ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeTitle: n })}
              readOnly={readOnly}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              Project / site title
            </label>
            <input
              type="text"
              value={cover.projectTitle}
              onChange={(e) => onCoverChange({ ...cover, projectTitle: e.target.value })}
              placeholder="e.g. City of Manvel WRF Pump Station"
              readOnly={readOnly}
              disabled={readOnly}
              className={readOnly ? RO_FIELD : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red'}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              System specs line
            </label>
            <input
              type="text"
              value={cover.systemSpecs}
              onChange={(e) => onCoverChange({ ...cover, systemSpecs: e.target.value })}
              placeholder="e.g. 340 GPM @ 85 PSI"
              readOnly={readOnly}
              disabled={readOnly}
              className={readOnly ? RO_FIELD : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red'}
            />
          </div>

          <div className="rounded border border-gray-200 bg-gray-50 px-3 py-3 space-y-2">
            <p className="text-[11px] font-semibold text-gray-600">
              Project number block (cover)
            </p>
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 block mb-1">
                Line(s) above project number
              </label>
              <textarea
                value={cover.numberLineAbove || ''}
                onChange={(e) => onCoverChange({ ...cover, numberLineAbove: e.target.value })}
                rows={2}
                placeholder="Optional — prints above the auto project number"
                readOnly={readOnly}
                disabled={readOnly}
                className={readOnly ? RO_FIELD + ' bg-[#F5F5F5]' : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white'}
              />
            </div>
            <div className="rounded border border-dashed border-gray-300 bg-white px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                Project number (automatic)
              </div>
              <div className="text-[13px] font-bold text-mci-charcoal mt-0.5">{autoNumber}</div>
            </div>
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 block mb-1">
                Line(s) below project number
              </label>
              <textarea
                value={cover.numberLineBelow || ''}
                onChange={(e) => onCoverChange({ ...cover, numberLineBelow: e.target.value })}
                rows={2}
                placeholder="Optional — prints below the auto project number"
                readOnly={readOnly}
                disabled={readOnly}
                className={readOnly ? RO_FIELD + ' bg-[#F5F5F5]' : 'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white'}
              />
            </div>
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
                <span className="text-[10px] text-gray-500">Image size</span>
                <input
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
                      ? 'w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-200 rounded text-right bg-[#F5F6F7] text-[#1C1C1C]'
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
