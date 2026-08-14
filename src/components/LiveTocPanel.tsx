'use client';

import { useMemo, useState } from 'react';
import { buildEffectiveToc, type SectionOverrides } from '@/lib/om-section-overrides';
import type { FixedSection, TocEntry } from '@/lib/om-template';

type CustomLike = {
  sectionNum: string;
  title: string;
  level: 1 | 2 | 3;
};

interface Props {
  officialToc: readonly TocEntry[];
  fixed: FixedSection[];
  sectionOverrides: SectionOverrides;
  customSections: Record<number, CustomLike[]>;
  isPackMajor: (m: number) => boolean;
  brandBlue?: string;
}

/**
 * Always-visible TOC that rebuilds from the same function as PDF/Preview.
 * Add / delete / rename / renumber → this list updates immediately.
 */
export function LiveTocPanel({
  officialToc,
  fixed,
  sectionOverrides,
  customSections,
  isPackMajor,
  brandBlue = '#00468B',
}: Props) {
  const [open, setOpen] = useState(true);

  const entries = useMemo(
    () =>
      buildEffectiveToc(
        officialToc,
        fixed,
        sectionOverrides,
        customSections,
        isPackMajor
      ),
    [officialToc, fixed, sectionOverrides, customSections, isPackMajor]
  );

  return (
    <div className="mb-4 rounded-md border border-gray-300 bg-white overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-gray-50 border-b border-gray-200 text-left"
      >
        <div>
          <div className="text-[12px] font-bold uppercase tracking-wide text-mci-charcoal">
            Table of Contents (live)
          </div>
          <div className="text-[10px] text-gray-500 mt-0.5">
            Updates when you add, delete, rename, or move sections · {entries.length} entries
          </div>
        </div>
        <span className="text-sm text-gray-400">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <div className="px-3.5 py-3 max-h-[320px] overflow-y-auto">
          {entries.length === 0 ? (
            <p className="text-[11px] text-gray-400">No sections in TOC yet.</p>
          ) : (
            <div className="space-y-0.5">
              {entries.map((e, i) => {
                const pad =
                  e.level === 1 ? '0px' : e.level === 2 ? '14px' : '28px';
                const weight = e.level === 1 ? 700 : 500;
                const color = e.level === 1 ? brandBlue : '#222';
                const page =
                  isPackMajor(parseInt(e.num.split('.')[0], 10)) || e.page === 0
                    ? 'X'
                    : e.page || 'X';
                return (
                  <div
                    key={`${e.num}-${e.title}-${i}`}
                    className="flex items-baseline gap-1 text-[11px] leading-snug"
                    style={{ paddingLeft: pad, fontWeight: weight, color }}
                  >
                    <span className="font-mono shrink-0">{e.num}</span>
                    <span className="truncate">{e.title}</span>
                    <span className="flex-1 border-b border-dotted border-gray-400 min-w-[12px] mx-1 relative top-[-2px]" />
                    <span className="font-mono text-gray-500 shrink-0">{page}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
