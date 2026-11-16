import type { ReactNode } from 'react';
import { isWrappedBold, visibleRichText } from '@/lib/om-rich-text';
import {
  COL_WIDTH_MIN,
  TABLE_WIDTH_MAX,
  TABLE_WIDTH_MIN,
  resolvedColWidths,
  resolvedTableWidth,
  setColWidthAt,
} from '@/lib/om-table-col-widths';

/** The header as the reader sees it (no style markers or link syntax), or "Column n" when blank. */
export function columnLabel(header: string, index: number): string {
  return visibleRichText(header || '').trim() || `Column ${index + 1}`;
}

/** Names a column's menu button (aria-label and tooltip): its header text, or its 1-based number when blank. */
export function columnMenuLabel(header: string, index: number): string {
  return `Options for column ${visibleRichText(header || '').trim() || index + 1}`;
}

export function OmTableColSliders({
  headers,
  colWidths,
  tableWidth,
  onChange,
  onTableWidth,
  onRemoveColumn,
  renderColumnMenu,
}: {
  headers: string[];
  colWidths?: number[];
  tableWidth?: number;
  onChange: (next: number[]) => void;
  onTableWidth?: (next: number) => void;
  onRemoveColumn?: (index: number) => void;
  /** Per-column menu (body-cell alignment, remove). Column headers carry no controls of their own. */
  renderColumnMenu?: (index: number) => ReactNode;
}) {
  const width = resolvedTableWidth(tableWidth);
  const widths = resolvedColWidths(headers, colWidths);
  const maxOne = 100 - COL_WIDTH_MIN * Math.max(headers.length - 1, 0);

  return (
    <div className="px-2 py-2 bg-white border-b border-gray-200 space-y-1.5">
      {onTableWidth ? (
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500">
            Table width
          </span>
          <input
            type="range"
            min={TABLE_WIDTH_MIN}
            max={TABLE_WIDTH_MAX}
            step={1}
            value={width}
            onChange={(e) => onTableWidth(Number(e.target.value))}
            aria-label="Table width"
            className="flex-1 min-w-0 accent-[#00468B]"
          />
          <span className="w-10 text-right text-[10px] font-mono text-gray-700">{width}%</span>
        </div>
      ) : null}
      {headers.length < 2 && !(renderColumnMenu && headers.length === 1) ? null : (
        <>
          <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">{headers.length < 2 ? 'Column' : 'Column width'}</div>
          {headers.map((h, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                className={`w-28 shrink-0 text-[10px] text-gray-600 truncate ${isWrappedBold(h) ? 'font-bold' : ''}`}
                title={columnLabel(h, i)}
              >
                {columnLabel(h, i)}
              </span>
              {headers.length < 2 ? (
                <span className="flex-1" />
              ) : (
                <>
                  <input
                    type="range"
                    min={COL_WIDTH_MIN}
                    max={maxOne}
                    step={1}
                    value={Math.round(widths[i])}
                    onChange={(e) => onChange(setColWidthAt(widths, i, Number(e.target.value)))}
                    aria-label={`Column: ${columnLabel(h, i)} width`}
                    className="flex-1 min-w-0 accent-[#00468B]"
                  />
                  <span className="w-10 text-right text-[10px] font-mono text-gray-700">{Math.round(widths[i])}%</span>
                </>
              )}
              {renderColumnMenu ? renderColumnMenu(i) : null}
              {onRemoveColumn ? (
                <button
                  type="button"
                  onClick={() => onRemoveColumn(i)}
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-red-200 text-red-700 bg-white"
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
        </>
      )}
    </div>
  );
}