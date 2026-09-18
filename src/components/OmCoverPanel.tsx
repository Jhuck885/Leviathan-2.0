'use client';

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
} from '@/lib/om-front-matter';
import { DEFAULT_COVER_BANNER } from '@/lib/om-cover-banner';
import { clampFigureWidth, FIGURE_WIDTH_MIN, FIGURE_WIDTH_MAX } from '@/lib/om-media';
import {
  brandLogoDataUrl,
  brandTableBlue,
  brandingFromProjectType,
} from '@/lib/brand-logos';
import { resolveDivisionProjectType } from '@/lib/om-cover-panel-brand';

interface Props {
  cover: OmCoverData;
  onCoverChange: (next: OmCoverData) => void;
  revisionRows: RevisionRow[];
  onRevisionChange: (rows: RevisionRow[]) => void;
  documentNumber: string;
  projectType?: string;
  projectNumber?: string;
  onDocumentNumberChange?: (next: string) => void;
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
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const n = clampCoverGap(value);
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

export function OmCoverPanel({
  cover,
  onCoverChange,
  revisionRows,
  onRevisionChange,
  documentNumber,
  projectType,
  projectNumber,
  onDocumentNumberChange,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const type = resolveDivisionProjectType(projectType, documentNumber);
  const autoNumber = coverProjectNumberLine({
    projectType: type,
    projectNumber: projectNumber || '',
    documentNumber,
  });

  function onImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      alert('Image is larger than 6MB. Please use a smaller file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onCoverChange({
        ...cover,
        systemImageDataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function setRow(idx: number, patch: Partial<RevisionRow>) {
    onRevisionChange(revisionRows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function addRow() {
    onRevisionChange([
      ...revisionRows,
      { issue: '', revision: '', date: '', revisedSections: '', description: '' },
    ]);
  }

  function removeRow(idx: number) {
    if (revisionRows.length <= 1) return;
    onRevisionChange(revisionRows.filter((_, i) => i !== idx));
  }

  const imgW = clampFigureWidth(cover.systemImageWidthPercent);
  const logoW = clampLogoWidth(cover.logoWidthPercent ?? DEFAULT_LOGO_WIDTH_PCT);
  const logoSrc = brandLogoDataUrl(type);
  const label = brandLabel(type);
  const tableBlue = brandTableBlue(type);
  const banner = cover.bannerTitle == null || cover.bannerTitle === '' ? DEFAULT_COVER_BANNER : cover.bannerTitle;

  return (
    <div className="space-y-3">
      <div className="bg-white border border-mci-border rounded-md overflow-hidden">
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
              value={documentNumber}
              onChange={(e) => onDocumentNumberChange?.(e.target.value)}
              readOnly={!onDocumentNumberChange}
              className="w-full text-[13px] font-mono px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red"
              placeholder="MCI–PS–000001–CLIENT–DESC–OMM–REV0.1"
            />
            <p className="text-[10px] text-gray-400 mt-1">
              Prints on the cover and in the header of every page. Save Draft after changing it.
            </p>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              Cover title (banner)
            </label>
            <input
              type="text"
              value={banner}
              onChange={(e) => onCoverChange({ ...cover, bannerTitle: e.target.value })}
              placeholder={DEFAULT_COVER_BANNER}
              className="w-full text-[15px] font-bold uppercase tracking-wide px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red"
            />
            <p className="text-[10px] text-gray-400 mt-1">
              Prints under the logo. Type what this book is. Examples: OPERATION AND MAINTENANCE MANUAL · WRITTEN SPECIFICATIONS · PLANT MAINTENANCE PROCEDURE.
            </p>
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
            </div>
            <p className="text-[10px] text-gray-400 mt-1">
              Official {label} logo. Enter width as percent of the page (20–90).
            </p>
          </div>

          <div className="rounded border border-gray-200 bg-gray-50 px-3 py-3 space-y-2">
            <p className="text-[11px] font-semibold text-gray-600">Cover spacing</p>
            <p className="text-[10px] text-gray-400">
              Each click adds or removes one blank line. Cluster stays together.
            </p>
            <GapStepper
              label="Above cover banner"
              value={cover.gapBeforeBanner ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeBanner: n })}
            />
            <GapStepper
              label="Above system image"
              value={cover.gapBeforeImage ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeImage: n })}
            />
            <GapStepper
              label="Above project / client block"
              value={cover.gapBeforeTitle ?? 1}
              onChange={(n) => onCoverChange({ ...cover, gapBeforeTitle: n })}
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
              className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red"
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
              className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red"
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
                className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white"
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
                className="w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-600 block mb-1">
              System image (cover)
            </label>
            <div className="flex flex-wrap items-start gap-3">
              {cover.systemImageDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cover.systemImageDataUrl}
                  alt="System"
                  className="object-contain border border-gray-200 bg-white rounded"
                  style={{ maxWidth: 180, maxHeight: 120 }}
                />
              ) : (
                <div className="w-[180px] h-[100px] border border-dashed border-gray-300 rounded flex items-center justify-between text-[11px] text-gray-400">
                  No image
                </div>
              )}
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
                  className="w-16 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right"
                />
                <span className="text-[10px] text-gray-500">%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white border border-mci-border rounded-md overflow-hidden">
        <div className="bg-mci-charcoal text-white px-3.5 py-2.5 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-wide uppercase">
            Revision History (Page 2)
          </h2>
          <button
            type="button"
            onClick={addRow}
            className="text-[11px] font-semibold px-2 py-0.5 rounded border border-white/30 hover:bg-white/10"
          >
            + Row
          </button>
        </div>
        <div className="px-3.5 py-3 overflow-x-auto">
          <p className="text-[11px] text-gray-500 mb-2">
            Appears on page 2 with Issue Legend. Issue Legend is standard and not edited here.
          </p>
          <table className="w-full text-[11px] border-collapse min-w-[640px]">
            <thead>
              <tr style={{ background: tableBlue }} className="text-white">
                <th className="px-2 py-1.5 text-center font-semibold">Issue</th>
                <th className="px-2 py-1.5 text-center font-semibold">Revision</th>
                <th className="px-2 py-1.5 text-center font-semibold">Date</th>
                <th className="px-2 py-1.5 text-center font-semibold">Revised Sections</th>
                <th className="px-2 py-1.5 text-center font-semibold">
                  Amendment / Description
                </th>
                <th className="px-1 py-1.5 w-8" />
              </tr>
            </thead>
            <tbody>
              {revisionRows.map((r, i) => (
                <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  {(
                    ['issue', 'revision', 'date', 'revisedSections', 'description'] as const
                  ).map((key) => (
                    <td key={key} className="border border-gray-200 p-0">
                      <input
                        type="text"
                        value={r[key]}
                        onChange={(e) => setRow(i, { [key]: e.target.value })}
                        className="w-full px-2 py-1.5 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50"
                      />
                    </td>
                  ))}
                  <td className="border border-gray-200 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(i)}
                      className="text-[10px] text-red-500 px-1"
                      title="Remove row"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
