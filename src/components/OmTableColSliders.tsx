'use client';

import {
  COL_WIDTH_MIN,
  resolvedColWidths,
  setColWidthAt,
} from '@/lib/om-table-col-widths';

export function OmTableColSliders({
  headers,
  colWidths,
  onChange,
}: {
  headers: string[];
  colWidths?: number[];
  onChange: (next: number[]) => void;
}) {
  if (headers.length < 2) return null;
  const widths = resolvedColWidths(headers, colWidths);
  const maxOne = 100 - COL_WIDTH_MIN * (headers.length - 1);

  return (
    <div className="px-2 py-2 bg-white border-b border-gray-200 space-y-1.5">
      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">
        Column width
      </div>
      {headers.map((h, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-[10px] text-gray-600 truncate" title={h || `Column ${i + 1}`}>
            {h.trim() || `Column ${i + 1}`}
          </span>
          <input
            type="range"
            min={COL_WIDTH_MIN}
            max={maxOne}
            step={1}
            value={Math.round(widths[i])}
            onChange={(e) => onChange(setColWidthAt(widths, i, Number(e.target.value)))}
            className="flex-1 min-w-0 accent-[#00468B]"
          />
          <span className="w-10 text-right text-[10px] font-mono text-gray-700">
            {Math.round(widths[i])}%
          </span>
        </div>
      ))}
    </div>
  );
}
