'use client';

import { equalColWidths, type SectionTable } from '@/lib/om-media';

type Draft = Omit<SectionTable, 'id'>;

export function resizeTableDraft(d: Draft, headers: string[]): Draft {
  const cols = Math.max(headers.length, 1);
  return {
    ...d,
    headers,
    colWidths: equalColWidths(cols),
    rows: (d.rows.length ? d.rows : [['']]).map((r) => {
      const next = r.slice(0, cols);
      while (next.length < cols) next.push('');
      return next;
    }),
  };
}

export function OmNewTableHeaders({
  headers,
  onChange,
}: {
  headers: string[];
  onChange: (headers: string[]) => void;
}) {
  const cols = headers.length ? headers : [''];

  return (
    <div>
      <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
        Column headers
      </label>
      <p className="text-[10px] text-gray-500 mb-1">
        Type each header in its own box. Spaces are allowed (Flow GPM, Motor Amps).
      </p>
      <div className="space-y-1.5">
        {cols.map((h, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="text-[10px] text-gray-400 w-5 text-right">{i + 1}.</span>
            <input
              type="text"
              value={h}
              onChange={(e) => {
                const next = cols.map((x, xi) => (xi === i ? e.target.value : x));
                onChange(next);
              }}
              placeholder={`Column ${i + 1}`}
              className="flex-1 text-xs px-2 py-1 border border-gray-300 rounded bg-white"
            />
            <button
              type="button"
              onClick={() => {
                if (cols.length <= 1) return;
                onChange(cols.filter((_, xi) => xi !== i));
              }}
              disabled={cols.length <= 1}
              className="text-[10px] text-red-600 px-1.5 py-0.5 disabled:opacity-30"
              title="Remove column"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...cols, ''])}
        className="mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3] bg-white hover:bg-blue-50"
      >
        + Column
      </button>
    </div>
  );
}
