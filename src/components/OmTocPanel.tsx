'use client';

import { displaySectionNum } from '@/lib/om-section-numbering';
import { resolveTocPage } from '@/lib/om-section-overrides';
import type { SectionLevel } from '@/lib/om-template';

export type TocPanelEntry = {
  num: string;
  title: string;
  level: SectionLevel;
  /** Section id for page overrides (stable across renumber). */
  id?: string;
};

function countedPage(map: Record<string, number> | null, num: string): number | null {
  if (!map) return null;
  if (map[num]) return map[num];
  const bare = num.replace(/\.0$/, '');
  if (map[bare]) return map[bare];
  if (map[bare + '.0']) return map[bare + '.0'];
  return null;
}

type Props = {
  entries: TocPanelEntry[];
  counted: Record<string, number> | null;
  pdfBefore: Record<string, number>;
  pdfOn: Record<string, number>;
  pages: Record<string, string>;
  onPage: (sectionId: string, value: string) => void;
  onClear: () => void;
  onUpdate: () => void;
  counting: boolean;
  omitted?: boolean;
  onOmit: (omit: boolean) => void;
};

export function OmTocPanel({
  entries,
  counted,
  pdfBefore,
  pdfOn,
  pages,
  onPage,
  onClear,
  onUpdate,
  counting,
  omitted = false,
  onOmit,
}: Props) {
  const edited = Object.keys(pages).length;
  if (omitted) {
    return (
      <div id="om-sec-toc" className="mb-4 rounded border border-[#1565A3]/40 bg-white">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div className="text-[12px] font-bold text-[#0d3d66]">Table of Contents</div>
          <span className="text-[10px] text-gray-500">Off for this document. It is not printed.</span>
          <button
            type="button"
            onClick={() => onOmit(false)}
            className="text-[10px] font-semibold px-2.5 py-0.5 rounded bg-[#1565A3] text-white"
          >
            Include table of contents
          </button>
        </div>
      </div>
    );
  }
  return (
    <div id="om-sec-toc" className="mb-4 rounded border border-[#1565A3]/40 bg-white">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b bg-[#f4f8fb]">
        <div className="text-[12px] font-bold text-[#0d3d66]">Table of Contents</div>
        <button
          type="button"
          onClick={onUpdate}
          disabled={counting}
          className="text-[10px] font-semibold px-2.5 py-0.5 rounded bg-[#1565A3] text-white disabled:opacity-50"
        >
          {counting ? 'Counting…' : 'Update count'}
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={!edited}
          className="text-[10px] font-semibold px-2.5 py-0.5 rounded border border-gray-300 text-gray-600 disabled:opacity-40"
        >
          Use counted pages
        </button>
        <button
          type="button"
          onClick={() => onOmit(true)}
          className="text-[10px] font-semibold px-2.5 py-0.5 rounded border border-red-200 text-red-700"
        >
          Remove from this document
        </button>
        <span className="text-[10px] text-gray-500">
          Count is automatic. Cutsheet PDFs are added after that section. Type a page to override it.
        </span>
      </div>
      <div className="max-h-[320px] overflow-auto">
        <table className="w-full text-[11px]">
          <thead className="sticky top-0 bg-white">
            <tr className="text-center text-[10px] uppercase text-gray-600">
              <th className="px-3 py-1 font-bold text-center">Section</th>
              <th className="px-2 py-1 font-bold text-center">Counted</th>
              <th className="px-2 py-1 font-bold text-center">Prints</th>
              <th className="px-2 py-1 font-bold text-center w-[72px]">Page</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const raw = countedPage(counted, entry.num);
              const before = pdfBefore[entry.num] || 0;
              const own = pdfOn[entry.num] || 0;
              const pageKey = entry.id || entry.num;
              const manual = resolveTocPage(pages, entry);
              const prints = /^\d+$/.test(manual)
                ? manual
                : raw
                  ? String(raw + before)
                  : '—';
              const pad = entry.level === 1 ? 0 : entry.level === 2 ? 12 : entry.level === 3 ? 24 : 36;
              return (
                <tr key={pageKey} className="border-t border-gray-100">
                  <td className="px-3 py-1" style={{ paddingLeft: 12 + pad }}>
                    <span className={entry.level === 1 ? 'font-bold text-[#1565A3]' : 'text-gray-800'}>
                      {displaySectionNum(entry.num)} {entry.title}
                    </span>
                    {own > 0 ? (
                      <span className="ml-2 text-[10px] text-[#1565A3]">+{own} cutsheet pp after</span>
                    ) : null}
                  </td>
                  <td className="px-2 py-1 font-mono text-gray-500">{raw ?? '—'}</td>
                  <td className="px-2 py-1 font-mono">{prints}</td>
                  <td className="px-2 py-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={manual}
                      placeholder="auto"
                      onChange={(e) => onPage(pageKey, e.target.value.replace(/[^\d]/g, ''))}
                      aria-label={`Page for ${displaySectionNum(entry.num)} ${entry.title}`.replace(/\s+/g, ' ').trim()}
                      className="w-14 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
