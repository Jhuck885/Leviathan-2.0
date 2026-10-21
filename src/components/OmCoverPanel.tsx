'use client';

import { displayDocNumber, isPlaceholderDocNumber } from '@/lib/om-unnumbered';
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
  revisionExtraColumns,
  revisionHeaderSize,
  REVISION_HEADER_SIZES,
  hiddenRevisionColumns,
  visibleRevisionColumns,
  revisionHeaderText,
  defaultIssueLegend,
  type IssueLegendData,
  type RevisionColumnKey,
} from '@/lib/om-front-matter';
import { DEFAULT_COVER_BANNER } from '@/lib/om-cover-banner';
import { clampFigureWidth, FIGURE_WIDTH_MIN, FIGURE_WIDTH_MAX, compressImageToDataUrl } from '@/lib/om-media';
import {
  brandLogoDataUrl,
  brandTableBlue,
  brandingFromProjectType,
} from '@/lib/brand-logos';
import { resolveDivisionProjectType } from '@/lib/om-cover-panel-brand';
import { resolvedTableWidth, TABLE_WIDTH_MIN, TABLE_WIDTH_MAX } from '@/lib/om-table-col-widths';
import { SectionMediaControls } from './SectionMediaControls';
import { TablePrintContext } from './om-table-print-context';
import { emptyMedia, type SectionTable } from '@/lib/om-media';
import { isWrappedBold, toggleWrappedBold, unwrapBold, wrapBoldIf } from '@/lib/om-rich-text';
import { COVER_NUMBER_EXAMPLE } from '@/lib/om-number-target';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';

/** Extra tables on the revision page print without a caption. */
const REVISION_TABLE_PRINT = { page: true } as const;

function BoldCell({
  value,
  onChange,
  align,
}: {
  value: string;
  onChange: (next: string) => void;
  align?: 'left' | 'center';
}) {
  const bold = isWrappedBold(value);
  return (
    <div className="flex items-center">
      <input
        type="text"
        value={unwrapBold(value)}
        onChange={(e) => onChange(wrapBoldIf(e.target.value, bold))}
        style={{ textAlign: align === 'center' ? 'center' : 'left' }}
        className={`min-w-0 flex-1 px-2 py-1.5 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50 ${bold ? 'font-bold' : ''}`}
      />
      <button
        type="button"
        title="Bold"
        onClick={() => onChange(toggleWrappedBold(value))}
        className={`shrink-0 text-[10px] font-bold px-1 ${bold ? 'text-[#1565A3]' : 'text-gray-400'}`}
      >
        B
      </button>
    </div>
  );
}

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
}: Props) {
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

  function addColumn() {
    const id = 'c' + Date.now();
    onCoverChange({
      ...cover,
      revisionExtraColumns: [...revisionExtraColumns(cover), { id, label: 'Column' }],
    });
    onRevisionChange(
      revisionRows.map((row) => ({ ...row, extra: { ...(row.extra || {}), [id]: '' } }))
    );
  }

  function renameStandardHeader(key: RevisionColumnKey, label: string) {
    const next = { ...(cover.revisionHeaderLabels || {}) };
    const standard = visibleRevisionColumns({}).find((col) => col.key === key);
    if (standard && label === standard.print) delete next[key];
    else next[key] = label;
    onCoverChange({ ...cover, revisionHeaderLabels: next });
  }

  function renameColumn(id: string, label: string) {
    onCoverChange({
      ...cover,
      revisionExtraColumns: revisionExtraColumns(cover).map((col) => (col.id === id ? { ...col, label } : col)),
    });
  }

  function removeColumn(id: string) {
    const extras = revisionExtraColumns(cover);
    const visible = visibleRevisionColumns(cover);
    if (visible.length + extras.length <= 1) return;
    onCoverChange({
      ...cover,
      revisionExtraColumns: extras.filter((col) => col.id !== id),
    });
    onRevisionChange(
      revisionRows.map((row) => {
        if (!row.extra || !(id in row.extra)) return row;
        const extra = { ...row.extra };
        delete extra[id];
        return { ...row, extra };
      })
    );
  }

  function hideStandardColumn(key: RevisionColumnKey) {
    const extras = revisionExtraColumns(cover);
    const visible = visibleRevisionColumns(cover);
    if (visible.length + extras.length <= 1) return;
    const hidden = hiddenRevisionColumns(cover);
    if (hidden.includes(key)) return;
    onCoverChange({ ...cover, revisionHiddenColumns: [...hidden, key] });
  }

  function stepHeaderSize(dir: -1 | 1) {
    const sizes = REVISION_HEADER_SIZES as readonly number[];
    const current = revisionHeaderSize(cover) ?? 9;
    const at = Math.max(0, sizes.indexOf(current));
    const next = sizes[Math.min(sizes.length - 1, Math.max(0, at + dir))];
    onCoverChange({ ...cover, revisionHeaderSize: next === 9 ? undefined : next });
  }

  const legend = cover.issueLegend === null ? null : cover.issueLegend || defaultIssueLegend();

  function editLegend(next: IssueLegendData) {
    onCoverChange({ ...cover, issueLegend: next });
  }

  function legendHeaderSize(dir: -1 | 1) {
    if (!legend) return;
    const sizes = REVISION_HEADER_SIZES as readonly number[];
    const current = legend.headerSize && legend.headerSize !== 9 ? legend.headerSize : 9;
    const at = Math.max(0, sizes.indexOf(current));
    const next = sizes[Math.min(sizes.length - 1, Math.max(0, at + dir))];
    editLegend({ ...legend, headerSize: next === 9 ? undefined : next });
  }

  const imgW = clampFigureWidth(cover.systemImageWidthPercent);
  const logoW = clampLogoWidth(cover.logoWidthPercent ?? DEFAULT_LOGO_WIDTH_PCT);
  const logoSrc = brandLogoDataUrl(type);
  const label = brandLabel(type);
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
              className="w-full text-[13px] font-mono px-2.5 py-2 border border-mci-border rounded bg-gray-50 text-gray-800"
              placeholder={isPlaceholderDocNumber(documentNumber) ? 'Unnumbered. Use Assign number above when you have one.' : COVER_NUMBER_EXAMPLE}
            />
            <p className="text-[10px] text-gray-400 mt-1">
              {isPlaceholderDocNumber(documentNumber)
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
              className="w-full text-[15px] font-bold uppercase tracking-wide px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red"
            />
            <p className="text-[10px] text-gray-400 mt-1">
              You own this line. Backspace works. Empty field prints TITLE.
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

      <div id="om-sec-revision" className="bg-white border border-mci-border rounded-md overflow-hidden">
        <div className="bg-mci-charcoal text-white px-3.5 py-2.5 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-wide uppercase">
            Revision History (Page 2)
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepHeaderSize(-1)}
              className="text-[11px] font-semibold px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10"
              title="Smaller heading"
            >
              A−
            </button>
            <button
              type="button"
              onClick={() => stepHeaderSize(1)}
              className="text-[11px] font-semibold px-1.5 py-0.5 rounded border border-white/30 hover:bg-white/10"
              title="Larger heading"
            >
              A+
            </button>
            <button
              type="button"
              onClick={addColumn}
              className="text-[11px] font-semibold px-2 py-0.5 rounded border border-white/30 hover:bg-white/10"
            >
              + Column
            </button>
            <button
              type="button"
              onClick={addRow}
              className="text-[11px] font-semibold px-2 py-0.5 rounded border border-white/30 hover:bg-white/10"
            >
              + Row
            </button>
          </div>
        </div>
        <div className="px-3.5 py-3 overflow-x-auto">
          <p className="text-[11px] text-gray-500 mb-2">
            Appears on page 2 with Issue Legend. A new document still starts with the five standard columns.
          </p>
          <div className="flex items-center gap-2 mb-2">
            <span className="w-28 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500">
              Table width
            </span>
            <input
              type="range"
              min={TABLE_WIDTH_MIN}
              max={TABLE_WIDTH_MAX}
              step={1}
              value={resolvedTableWidth(cover.revisionTableWidth)}
              onChange={(e) => {
                const next = resolvedTableWidth(Number(e.target.value));
                onCoverChange({ ...cover, revisionTableWidth: next >= 100 ? undefined : next });
              }}
              className="flex-1 min-w-0 accent-[#00468B]"
            />
            <span className="w-10 text-right text-[10px] font-mono text-gray-700">
              {resolvedTableWidth(cover.revisionTableWidth)}%
            </span>
          </div>
          <table
            className="text-[11px] border-collapse"
            style={{
              width: `${resolvedTableWidth(cover.revisionTableWidth)}%`,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            <thead>
              <tr style={{ background: tableBlue, fontSize: revisionHeaderSize(cover) || undefined }} className="text-white">
                {visibleRevisionColumns(cover).map((col) => (
                  <th key={col.key} className="px-2 py-1.5 text-center font-semibold">
                    <input
                      value={revisionHeaderText(cover, col.key, col.print)}
                      onChange={(e) => renameStandardHeader(col.key, e.target.value)}
                      className="w-full bg-transparent text-white text-center font-semibold focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => hideStandardColumn(col.key)}
                      className="mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-red-600"
                    >
                      Remove
                    </button>
                  </th>
                ))}
                {revisionExtraColumns(cover).map((col) => (
                  <th key={col.id} className="px-1 py-1 text-center font-semibold">
                    <input
                      value={col.label}
                      onChange={(e) => renameColumn(col.id, e.target.value)}
                      className="w-full bg-transparent text-white text-center font-semibold placeholder:text-white/70 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => removeColumn(col.id)}
                      className="mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-red-600"
                    >
                      Remove
                    </button>
                  </th>
                ))}
                <th className="px-1 py-1.5 w-8" />
              </tr>
            </thead>
            <tbody>
              {revisionRows.map((r, i) => (
                <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  {visibleRevisionColumns(cover).map((col) => (
                    <td key={col.key} className="border border-gray-200 p-0">
                      <BoldCell
                        value={r[col.key]}
                        align={r.rowAlign === 'center' ? 'center' : 'left'}
                        onChange={(next) => setRow(i, { [col.key]: next })}
                      />
                    </td>
                  ))}
                  {revisionExtraColumns(cover).map((col) => (
                    <td key={col.id} className="border border-gray-200 p-0">
                      <BoldCell
                        value={(r.extra || {})[col.id] || ''}
                        align={r.rowAlign === 'center' ? 'center' : 'left'}
                        onChange={(next) => setRow(i, { extra: { ...(r.extra || {}), [col.id]: next } })}
                      />
                    </td>
                  ))}
                  <td className="border border-gray-200 text-center">
                    <button
                      type="button"
                      onClick={() => setRow(i, { rowAlign: r.rowAlign === 'center' ? undefined : 'center' })}
                      className={`text-[10px] font-semibold px-1 ${r.rowAlign === 'center' ? 'text-[#1565A3]' : 'text-gray-500'}`}
                      title="Center this row"
                    >
                      Center
                    </button>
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
          {legend && (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <input
                  value={legend.title}
                  onChange={(e) => editLegend({ ...legend, title: e.target.value })}
                  className="text-[13px] font-bold bg-transparent border-b border-transparent focus:border-gray-300 focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => legendHeaderSize(-1)} className="text-[11px] font-semibold px-1.5 py-0.5 rounded border border-gray-300">A−</button>
                  <button type="button" onClick={() => legendHeaderSize(1)} className="text-[11px] font-semibold px-1.5 py-0.5 rounded border border-gray-300">A+</button>
                  <button
                    type="button"
                    onClick={() => editLegend({ ...legend, headers: [...legend.headers, 'Column'], rows: legend.rows.map((row) => [...row, '']) })}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded border border-gray-300"
                  >
                    + Column
                  </button>
                  <button
                    type="button"
                    onClick={() => editLegend({ ...legend, rows: [...legend.rows, legend.headers.map(() => '')] })}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded border border-gray-300"
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    onClick={() => onCoverChange({ ...cover, issueLegend: null })}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded border border-red-200 text-red-600"
                  >
                    Delete table
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-28 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500">Table width</span>
                <input
                  type="range"
                  min={TABLE_WIDTH_MIN}
                  max={TABLE_WIDTH_MAX}
                  step={1}
                  value={resolvedTableWidth(legend.width)}
                  onChange={(e) => {
                    const next = resolvedTableWidth(Number(e.target.value));
                    editLegend({ ...legend, width: next >= 100 ? undefined : next });
                  }}
                  className="flex-1 min-w-0 accent-[#00468B]"
                />
                <span className="w-10 text-right text-[10px] font-mono text-gray-700">{resolvedTableWidth(legend.width)}%</span>
              </div>
              <table
                className="text-[11px] border-collapse"
                style={{ width: `${resolvedTableWidth(legend.width)}%`, marginLeft: 'auto', marginRight: 'auto' }}
              >
                <thead>
                  <tr style={{ background: tableBlue, fontSize: legend.headerSize && legend.headerSize !== 9 ? legend.headerSize : undefined }} className="text-white">
                    {legend.headers.map((header, ci) => (
                      <th key={ci} className="px-2 py-1.5 text-center font-semibold">
                        <input
                          value={header}
                          onChange={(e) => editLegend({ ...legend, headers: legend.headers.map((h, i) => (i === ci ? e.target.value : h)) })}
                          className="w-full bg-transparent text-white text-center font-semibold focus:outline-none"
                        />
                        {legend.headers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              editLegend({
                                ...legend,
                                headers: legend.headers.filter((_, i) => i !== ci),
                                rows: legend.rows.map((row) => row.filter((_, i) => i !== ci)),
                              })
                            }
                            className="mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-red-600"
                          >
                            Remove
                          </button>
                        )}
                      </th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {legend.rows.map((row, ri) => (
                    <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      {legend.headers.map((_, ci) => (
                        <td key={ci} className="border border-gray-200 p-0">
                          <BoldCell
                            value={row[ci] || ''}
                            align={legend.rowAlign?.[ri] === 'center' ? 'center' : 'left'}
                            onChange={(next) =>
                              editLegend({
                                ...legend,
                                rows: legend.rows.map((r, i) =>
                                  i === ri ? legend.headers.map((_, c) => (c === ci ? next : r[c] || '')) : r
                                ),
                              })
                            }
                          />
                        </td>
                      ))}
                      <td className="border border-gray-200 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            const align = (legend.rowAlign || []).slice();
                            while (align.length < legend.rows.length) align.push('left');
                            align[ri] = align[ri] === 'center' ? 'left' : 'center';
                            editLegend({
                              ...legend,
                              rowAlign: align.some((a) => a === 'center') ? align : undefined,
                            });
                          }}
                          className={`text-[10px] font-semibold px-1 ${legend.rowAlign?.[ri] === 'center' ? 'text-[#1565A3]' : 'text-gray-500'}`}
                          title="Center this row"
                        >
                          Center
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (legend.rows.length <= 1) return;
                            const align = (legend.rowAlign || []).filter((_, i) => i !== ri);
                            editLegend({
                              ...legend,
                              rows: legend.rows.filter((_, i) => i !== ri),
                              rowAlign: align.some((a) => a === 'center') ? align : undefined,
                            });
                          }}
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
          )}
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
