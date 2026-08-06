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
  fixedNums: string[];
  existing: CustomSection[];
  onAdd: (section: Omit<CustomSection, 'id' | 'content'> & { content?: string }) => void;
  /** Section number of the field this control sits under (e.g. "1.3.2") */
  contextNum?: string;
  /** inline = compact button in media row; block = full-width dashed bar */
  variant?: 'block' | 'inline';
}

function parseNum(s: string): number[] {
  return s
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}

/** Next X.Y under this major (past the highest second segment in use). */
function nextLevel2(major: number, allNums: string[]): string {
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
 * Parent for a new Level-3 number, derived from context.
 *   context 1.3.2 → parent 1.3
 *   context 1.3   → parent 1.3
 *   context 1     → parent 1.1 (first 2-level under major)
 */
function level3Parent(contextNum: string | undefined, major: number, allNums: string[]): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 2) return `${p[0]}.${p[1]}`;
    if (p.length === 1) {
      // under a major only — use highest existing 2-level or 1
      let maxSecond = 0;
      allNums.forEach((n) => {
        const parts = parseNum(n);
        if (parts.length >= 2 && parts[0] === major) {
          maxSecond = Math.max(maxSecond, parts[1]);
        }
      });
      return `${major}.${maxSecond || 1}`;
    }
  }
  // No context — nest under the last 2-level used in this major
  let maxSecond = 0;
  allNums.forEach((n) => {
    const parts = parseNum(n);
    if (parts.length >= 2 && parts[0] === major) {
      maxSecond = Math.max(maxSecond, parts[1]);
    }
  });
  return `${major}.${maxSecond || 1}`;
}

/** Next X.Y.Z under a given X.Y parent. */
function nextLevel3(parent: string, allNums: string[]): string {
  const pp = parseNum(parent);
  const major = pp[0];
  const second = pp[1];
  let maxThird = 0;
  allNums.forEach((n) => {
    const parts = parseNum(n);
    if (parts.length >= 3 && parts[0] === major && parts[1] === second) {
      maxThird = Math.max(maxThird, parts[2]);
    }
  });
  return `${parent}.${maxThird + 1}`;
}

type Mode = 'two' | 'three' | 'custom';

export function OmSectionInsert({
  major,
  fixedNums,
  existing,
  onAdd,
  contextNum,
  variant = 'block',
}: Props) {
  const [open, setOpen] = useState(false);
  // Default: Level 3 when we have a real subsection context (1.3.2, 1.3, etc.)
  const defaultMode: Mode =
    contextNum && parseNum(contextNum).length >= 2 ? 'three' : 'two';
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [title, setTitle] = useState('');
  const [customNum, setCustomNum] = useState('');

  const allNums = useMemo(() => {
    return [...fixedNums, ...existing.map((s) => s.sectionNum)];
  }, [fixedNums, existing]);

  const level2Num = useMemo(() => nextLevel2(major, allNums), [major, allNums]);

  const level3ParentNum = useMemo(
    () => level3Parent(contextNum, major, allNums),
    [contextNum, major, allNums]
  );

  const level3Num = useMemo(
    () => nextLevel3(level3ParentNum, allNums),
    [level3ParentNum, allNums]
  );

  function handleAdd() {
    const name = title.trim() || 'Untitled';

    if (mode === 'two') {
      onAdd({ sectionNum: level2Num, title: name, level: 2, content: '' });
    } else if (mode === 'three') {
      onAdd({ sectionNum: level3Num, title: name, level: 3, content: '' });
    } else if (mode === 'custom') {
      const num = customNum.trim();
      if (!num) {
        alert('Enter a section number (e.g. 1.8 or 1.3.7).');
        return;
      }
      const parts = parseNum(num);
      if (parts[0] !== major) {
        alert(`Section number must stay under Section ${major} (e.g. ${major}.x or ${major}.x.y).`);
        return;
      }
      const level: 2 | 3 = parts.length >= 3 ? 3 : 2;
      onAdd({ sectionNum: num, title: name, level, content: '' });
    }

    setTitle('');
    setCustomNum('');
    setOpen(false);
    setMode(defaultMode);
  }

  function close() {
    setOpen(false);
    setTitle('');
    setCustomNum('');
    setMode(defaultMode);
  }

  const closedButton =
    variant === 'inline' ? (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50"
      >
        + Add Section
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 px-3.5 py-2 bg-gray-50 border border-dashed border-gray-300 rounded text-[11px] font-semibold text-[#1565A3] hover:bg-blue-50 hover:border-[#1565A3]"
      >
        + Add Section{contextNum ? ` after ${contextNum}` : ` under Section ${major}`}
      </button>
    );

  if (!open) {
    return variant === 'inline' ? closedButton : <div className="mb-2.5">{closedButton}</div>;
  }

  const assignedNum =
    mode === 'two' ? level2Num : mode === 'three' ? level3Num : customNum.trim() || '…';

  const panel = (
    <div className="bg-white border border-[#1565A3] rounded-md p-3.5 space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#1565A3]">
        Add section{contextNum ? ` after ${contextNum}` : ` under Section ${major}`}
      </div>

      {/* Level 2 / Level 3 only — numbers shown below, not in the button labels */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMode('two')}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
            mode === 'two'
              ? 'bg-[#1565A3] text-white border-[#1565A3]'
              : 'bg-white text-gray-600 border-gray-300'
          }`}
        >
          Level 2
        </button>
        <button
          type="button"
          onClick={() => setMode('three')}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
            mode === 'three'
              ? 'bg-[#1565A3] text-white border-[#1565A3]'
              : 'bg-white text-gray-600 border-gray-300'
          }`}
        >
          Level 3
        </button>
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

      <p className="text-[11px] text-gray-600">
        {mode === 'two' && (
          <>
            New <strong>Level 2</strong> under Section {major}:{' '}
            <strong className="font-mono text-[#1565A3]">{level2Num}</strong>
            <span className="text-gray-400"> — next after the last used Level 2 in this section.</span>
          </>
        )}
        {mode === 'three' && (
          <>
            New <strong>Level 3</strong> under{' '}
            <strong className="font-mono">{level3ParentNum}</strong>:{' '}
            <strong className="font-mono text-[#1565A3]">{level3Num}</strong>
            <span className="text-gray-400"> — continues the current subsection only.</span>
          </>
        )}
        {mode === 'custom' && (
          <>Enter any number under Section {major}. Title optional — body may stay blank.</>
        )}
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
            placeholder={`e.g. ${level2Num} or ${level3Num}`}
            className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded font-mono"
          />
        </div>
      )}

      <div>
        <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">
          Section title (optional — blank allowed)
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Leave blank for Untitled / empty section"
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
          Add {assignedNum}
        </button>
        <button
          type="button"
          onClick={close}
          className="text-[11px] font-semibold px-3 py-1.5 rounded border border-gray-300 text-gray-500"
        >
          Cancel
        </button>
      </div>
    </div>
  );

  if (variant === 'inline') {
    return <div className="basis-full w-full mt-1">{panel}</div>;
  }

  return <div className="mb-2.5">{panel}</div>;
}
