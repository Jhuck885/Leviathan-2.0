'use client';

import { useMemo, useState } from 'react';

export interface CustomSection {
  id: string;
  /** e.g. "1.3" or "1.2.8" */
  sectionNum: string;
  /** Display title without number */
  title: string;
  content: string;
  /** 2 = under major (1.3), 3 = tertiary (1.2.8) */
  level: 2 | 3;
}

interface Props {
  major: number;
  /** Fixed section numbers already in this major, e.g. ["1.1","1.1.1","1.2","1.2.1",...] */
  fixedNums: string[];
  /** Existing custom sections for this major */
  existing: CustomSection[];
  onAdd: (section: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
}

/** Parse "1.2.7" → [1,2,7] */
function parseNum(s: string): number[] {
  return s.split('.').map((p) => parseInt(p, 10)).filter((n) => !isNaN(n));
}

/** Next sequential at level 2 under major: max of major.X + 1 */
function nextLevel2(major: number, allNums: string[]): string {
  let max = 0;
  allNums.forEach((n) => {
    const p = parseNum(n);
    if (p.length === 2 && p[0] === major) max = Math.max(max, p[1]);
  });
  return `${major}.${max + 1}`;
}

/** Last level-2 parent that has children, and next tertiary under it */
function nextExtend(major: number, allNums: string[]): { parent: string; next: string } | null {
  // Find highest level-2 that has tertiary children, or the highest level-2 overall
  let bestParent: string | null = null;
  let bestMaxChild = 0;

  const level2s = new Set<string>();
  allNums.forEach((n) => {
    const p = parseNum(n);
    if (p.length >= 2 && p[0] === major) {
      level2s.add(`${p[0]}.${p[1]}`);
    }
  });

  // Prefer extending the highest level-2 that already has children; else highest level-2
  const sorted = Array.from(level2s).sort((a, b) => {
    const pa = parseNum(a);
    const pb = parseNum(b);
    return pa[1] - pb[1];
  });

  if (!sorted.length) return null;

  // Find last level-2 that has tertiary kids
  for (let i = sorted.length - 1; i >= 0; i--) {
    const parent = sorted[i];
    let maxChild = 0;
    let hasKids = false;
    allNums.forEach((n) => {
      const p = parseNum(n);
      if (p.length === 3 && `${p[0]}.${p[1]}` === parent) {
        hasKids = true;
        maxChild = Math.max(maxChild, p[2]);
      }
    });
    if (hasKids) {
      bestParent = parent;
      bestMaxChild = maxChild;
      break;
    }
  }

  // If no parent has kids, use the last level-2 and start at .1
  if (!bestParent) {
    bestParent = sorted[sorted.length - 1];
    bestMaxChild = 0;
  }

  return {
    parent: bestParent,
    next: `${bestParent}.${bestMaxChild + 1}`,
  };
}

type Mode = 'next' | 'extend' | 'custom';

export function OmSectionInsert({ major, fixedNums, existing, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('next');
  const [title, setTitle] = useState('');
  const [customNum, setCustomNum] = useState('');

  const allNums = useMemo(() => {
    return [...fixedNums, ...existing.map((s) => s.sectionNum)];
  }, [fixedNums, existing]);

  const suggestedNext = useMemo(() => nextLevel2(major, allNums), [major, allNums]);
  const extendInfo = useMemo(() => nextExtend(major, allNums), [major, allNums]);

  function handleAdd() {
    const name = title.trim();
    if (!name) {
      alert('Enter a section title.');
      return;
    }

    if (mode === 'next') {
      onAdd({ sectionNum: suggestedNext, title: name, level: 2 });
    } else if (mode === 'extend' && extendInfo) {
      onAdd({ sectionNum: extendInfo.next, title: name, level: 3 });
    } else if (mode === 'custom') {
      const num = customNum.trim();
      if (!num) {
        alert('Enter a section number (e.g. 1.3 or 1.2.8).');
        return;
      }
      const parts = parseNum(num);
      const level: 2 | 3 = parts.length >= 3 ? 3 : 2;
      onAdd({ sectionNum: num, title: name, level });
    }

    setTitle('');
    setCustomNum('');
    setOpen(false);
    setMode('next');
  }

  return (
    <div className="mb-2.5">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 bg-gray-50 border border-dashed border-gray-300 rounded text-[11px] font-semibold text-[#1565A3] hover:bg-blue-50 hover:border-[#1565A3]"
        >
          + Add Section after Section {major}
        </button>
      ) : (
        <div className="bg-white border border-[#1565A3] rounded-md p-3.5 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1565A3]">
            Add section under Section {major}
          </div>

          {/* Mode selector */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setMode('next')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${mode === 'next' ? 'bg-[#1565A3] text-white border-[#1565A3]' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              Continue → {suggestedNext}
            </button>
            {extendInfo && (
              <button
                type="button"
                onClick={() => setMode('extend')}
                className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${mode === 'extend' ? 'bg-[#1565A3] text-white border-[#1565A3]' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                Extend {extendInfo.parent} → {extendInfo.next}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${mode === 'custom' ? 'bg-[#1565A3] text-white border-[#1565A3]' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              Customize…
            </button>
          </div>

          <p className="text-[11px] text-gray-500">
            {mode === 'next' && (
              <>Adds the next section at this level: <strong className="font-mono">{suggestedNext}</strong></>
            )}
            {mode === 'extend' && extendInfo && (
              <>Extends under <strong className="font-mono">{extendInfo.parent}</strong> as <strong className="font-mono">{extendInfo.next}</strong></>
            )}
            {mode === 'custom' && <>Enter any section number and title (e.g. 1.3 or 1.2.8).</>}
          </p>

          {mode === 'custom' && (
            <div>
              <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">Section number</label>
              <input
                type="text"
                value={customNum}
                onChange={(e) => setCustomNum(e.target.value)}
                placeholder={`e.g. ${suggestedNext} or ${extendInfo?.next || major + '.1.1'}`}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded font-mono"
              />
            </div>
          )}

          <div>
            <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">Section title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Additional Safety Notes"
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded"
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAdd();
              }}
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleAdd}
              className="text-[11px] font-semibold px-3 py-1.5 rounded bg-[#1565A3] text-white"
            >
              Add{' '}
              {mode === 'next'
                ? suggestedNext
                : mode === 'extend' && extendInfo
                  ? extendInfo.next
                  : customNum || '…'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTitle('');
                setCustomNum('');
                setMode('next');
              }}
              className="text-[11px] font-semibold px-3 py-1.5 rounded border border-gray-300 text-gray-500"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
