'use client';

import { useMemo, useState } from 'react';

export interface CustomSection {
  id: string;
  /** e.g. "1.3" or "1.2.8" */
  sectionNum: string;
  /** Display title without number */
  title: string;
  content: string;
  /** 2 = two-decimal (1.3), 3 = three-decimal (1.2.8) */
  level: 2 | 3;
}

interface Props {
  major: number;
  /** Fixed section numbers already in this major */
  fixedNums: string[];
  /** Existing custom sections for this major */
  existing: CustomSection[];
  onAdd: (section: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
}

/** Parse "1.2.7" → [1, 2, 7] */
function parseNum(s: string): number[] {
  return s
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !isNaN(n));
}

/**
 * Next TWO-decimal number past the last used under this major.
 * Counts the second digit from both X.Y and X.Y.Z (so after 1.2.7 → 1.3).
 */
function nextTwoDecimal(major: number, allNums: string[]): string {
  let maxSecond = 0;
  allNums.forEach((n) => {
    const p = parseNum(n);
    if (p.length >= 2 && p[0] === major) {
      maxSecond = Math.max(maxSecond, p[1]);
    }
  });
  return `${major}.${maxSecond + 1}`;
}

/**
 * Next THREE-decimal number under the last (highest) two-decimal parent.
 * After 1.2.7 → parent 1.2, next 1.2.8.
 * If that parent has no tertiary yet → 1.2.1.
 */
function nextThreeDecimal(
  major: number,
  allNums: string[]
): { parent: string; next: string } | null {
  let maxSecond = 0;
  allNums.forEach((n) => {
    const p = parseNum(n);
    if (p.length >= 2 && p[0] === major) {
      maxSecond = Math.max(maxSecond, p[1]);
    }
  });

  if (maxSecond === 0) {
    // Nothing under this major yet — start at major.1.1
    return { parent: `${major}.1`, next: `${major}.1.1` };
  }

  const parent = `${major}.${maxSecond}`;
  let maxThird = 0;
  allNums.forEach((n) => {
    const p = parseNum(n);
    if (p.length >= 3 && p[0] === major && p[1] === maxSecond) {
      maxThird = Math.max(maxThird, p[2]);
    }
  });

  return {
    parent,
    next: `${parent}.${maxThird + 1}`,
  };
}

type Mode = 'two' | 'three' | 'custom';

export function OmSectionInsert({ major, fixedNums, existing, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('two');
  const [title, setTitle] = useState('');
  const [customNum, setCustomNum] = useState('');

  const allNums = useMemo(() => {
    return [...fixedNums, ...existing.map((s) => s.sectionNum)];
  }, [fixedNums, existing]);

  const twoDecimal = useMemo(() => nextTwoDecimal(major, allNums), [major, allNums]);
  const threeDecimal = useMemo(() => nextThreeDecimal(major, allNums), [major, allNums]);

  function handleAdd() {
    const name = title.trim();
    if (!name) {
      alert('Enter a section title.');
      return;
    }

    if (mode === 'two') {
      onAdd({ sectionNum: twoDecimal, title: name, level: 2 });
    } else if (mode === 'three' && threeDecimal) {
      onAdd({ sectionNum: threeDecimal.next, title: name, level: 3 });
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
    setMode('two');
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

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setMode('two')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border font-mono ${
                mode === 'two'
                  ? 'bg-[#1565A3] text-white border-[#1565A3]'
                  : 'bg-white text-gray-600 border-gray-300'
              }`}
            >
              2-level → {twoDecimal}
            </button>
            {threeDecimal && (
              <button
                type="button"
                onClick={() => setMode('three')}
                className={`text-[11px] font-semibold px-3 py-1.5 rounded border font-mono ${
                  mode === 'three'
                    ? 'bg-[#1565A3] text-white border-[#1565A3]'
                    : 'bg-white text-gray-600 border-gray-300'
                }`}
              >
                3-level → {threeDecimal.next}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
                mode === 'custom'
                  ? 'bg-[#1565A3] text-white border-[#1565A3]'
                  : 'bg-white text-gray-600 border-gray-300'
              }`}
            >
              Customize…
            </button>
          </div>

          <p className="text-[11px] text-gray-500">
            {mode === 'two' && (
              <>
                Next <strong>two-decimal</strong> past the last used number:{' '}
                <strong className="font-mono">{twoDecimal}</strong>
              </>
            )}
            {mode === 'three' && threeDecimal && (
              <>
                Next <strong>three-decimal</strong> under{' '}
                <strong className="font-mono">{threeDecimal.parent}</strong>:{' '}
                <strong className="font-mono">{threeDecimal.next}</strong>
              </>
            )}
            {mode === 'custom' && <>Enter any section number (2-level or 3-level) and a title.</>}
          </p>

          {mode === 'custom' && (
            <div>
              <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">
                Section number
              </label>
              <input
                type="text"
                value={customNum}
                onChange={(e) => setCustomNum(e.target.value)}
                placeholder={`e.g. ${twoDecimal} or ${threeDecimal?.next || major + '.1.1'}`}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded font-mono"
              />
            </div>
          )}

          <div>
            <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">
              Section title
            </label>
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
              className="text-[11px] font-semibold px-3 py-1.5 rounded bg-[#1565A3] text-white font-mono"
            >
              Add{' '}
              {mode === 'two'
                ? twoDecimal
                : mode === 'three' && threeDecimal
                  ? threeDecimal.next
                  : customNum || '…'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTitle('');
                setCustomNum('');
                setMode('two');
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
