'use client';

import { useMemo, useState } from 'react';

export interface CustomSection {
  id: string;
  /** e.g. "12" (level 1), "1.3" (level 2), or "1.2.8" (level 3) */
  sectionNum: string;
  /** Display title without number */
  title: string;
  content: string;
  /** 1 = major (brand blue), 2 = subsection, 3 = sub-subsection */
  level: 1 | 2 | 3;
  /** Section number this was inserted after (controls placement) */
  insertAfter?: string;
}

export type AddSectionPayload = Omit<CustomSection, 'id' | 'content'> & {
  content?: string;
  /** Prefer inserting after this number (from the + Add Section control) */
  insertAfter?: string;
};

interface Props {
  major: number;
  fixedNums: string[];
  existing: CustomSection[];
  onAdd: (section: AddSectionPayload) => void;
  /** Section number of the field this control sits under (e.g. "4.1.5") */
  contextNum?: string;
  variant?: 'block' | 'inline';
}

function parseNum(s: string): number[] {
  return s
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}

/** Preview only — real number assigned by insertCustomAfter on add. */
function previewLevel3(contextNum: string | undefined, major: number): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 3) {
      return `${p[0]}.${p[1]}.${p[2] + 1}`;
    }
    if (p.length === 2) return `${p[0]}.${p[1]}.1`;
  }
  return `${major}.1.1`;
}

function previewLevel2(contextNum: string | undefined, major: number): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 2) return `${p[0]}.${p[1] + 1}`;
    if (p.length === 1) return `${major}.1`;
  }
  return `${major}.1`;
}

/** Level 1 major — next whole section number after context major */
function previewLevel1(contextNum: string | undefined, major: number): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 1) return String(p[0] + 1);
  }
  return String(major + 1);
}

type Mode = 'one' | 'two' | 'three' | 'custom';

export function OmSectionInsert({
  major,
  fixedNums: _fixedNums,
  existing: _existing,
  onAdd,
  contextNum,
  variant = 'block',
}: Props) {
  const [open, setOpen] = useState(false);
  const defaultMode: Mode =
    contextNum && parseNum(contextNum).length >= 2 ? 'three' : 'two';
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [title, setTitle] = useState('');
  const [customNum, setCustomNum] = useState('');

  const level1Preview = useMemo(
    () => previewLevel1(contextNum, major),
    [contextNum, major]
  );
  const level2Preview = useMemo(
    () => previewLevel2(contextNum, major),
    [contextNum, major]
  );
  const level3Preview = useMemo(
    () => previewLevel3(contextNum, major),
    [contextNum, major]
  );

  function handleAdd() {
    const name = title.trim() || 'Untitled';
    const after = (contextNum || String(major)).trim();

    if (mode === 'one') {
      onAdd({
        sectionNum: level1Preview,
        title: name,
        level: 1,
        content: '',
        insertAfter: after,
      });
    } else if (mode === 'two') {
      onAdd({
        sectionNum: level2Preview,
        title: name,
        level: 2,
        content: '',
        insertAfter: after,
      });
    } else if (mode === 'three') {
      onAdd({
        sectionNum: level3Preview,
        title: name,
        level: 3,
        content: '',
        insertAfter: after,
      });
    } else if (mode === 'custom') {
      const num = customNum.trim();
      if (!num) {
        alert('Enter a section number (e.g. 12, 1.8 or 1.3.7).');
        return;
      }
      const parts = parseNum(num);
      if (!parts.length) {
        alert('Enter a valid section number.');
        return;
      }
      // Whole number only → Level 1 major (brand blue)
      if (parts.length === 1) {
        onAdd({
          sectionNum: num,
          title: name,
          level: 1,
          content: '',
          insertAfter: after,
        });
      } else {
        if (parts[0] !== major && parts.length > 1) {
          // Allow custom under other majors only for level 1 whole numbers above
          alert(
            `Subsection numbers must stay under Section ${major} (e.g. ${major}.x or ${major}.x.y). Use Level 1 for a new major section.`
          );
          return;
        }
        const level: 2 | 3 = parts.length >= 3 ? 3 : 2;
        onAdd({
          sectionNum: num,
          title: name,
          level,
          content: '',
          insertAfter: after,
        });
      }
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
    mode === 'one'
      ? level1Preview
      : mode === 'two'
        ? level2Preview
        : mode === 'three'
          ? level3Preview
          : customNum.trim() || '…';

  const panel = (
    <div className="bg-white border border-[#1565A3] rounded-md p-3.5 space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#1565A3]">
        Add section{contextNum ? ` after ${contextNum}` : ` under Section ${major}`}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMode('one')}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
            mode === 'one'
              ? 'bg-[#17B0E6] text-white border-[#17B0E6]'
              : 'bg-white text-gray-600 border-gray-300'
          }`}
          title="Major section — brand blue heading (WET / Flowtronex)"
        >
          Level 1 (Major)
        </button>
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
        {mode === 'one' && (
          <>
            Inserts a <strong>Level 1 major section</strong> (brand blue heading in the PDF — WET
            Pantone 306 / Flowtronex blue). Preview slot:{' '}
            <strong className="font-mono text-[#17B0E6]">{level1Preview}</strong>
          </>
        )}
        {mode === 'two' && (
          <>
            Inserts a <strong>Level 2</strong> after{' '}
            <strong className="font-mono">{contextNum || major}</strong> and shifts later
            numbers. Preview slot:{' '}
            <strong className="font-mono text-[#1565A3]">{level2Preview}</strong>
          </>
        )}
        {mode === 'three' && (
          <>
            Inserts a <strong>Level 3</strong> right after{' '}
            <strong className="font-mono">{contextNum || major}</strong> and renumbers what
            follows (e.g. 4.1.6 → 4.1.7). Preview slot:{' '}
            <strong className="font-mono text-[#1565A3]">{level3Preview}</strong>
          </>
        )}
        {mode === 'custom' && (
          <>
            Whole number (e.g. 12) = Level 1 major. Under Section {major}: {major}.x or{' '}
            {major}.x.y for Level 2 / 3.
          </>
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
            placeholder={`e.g. ${level1Preview}, ${level2Preview}, or ${level3Preview}`}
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
          className={`text-[11px] font-semibold px-3 py-1.5 rounded text-white font-mono ${
            mode === 'one' ? 'bg-[#17B0E6]' : 'bg-[#1565A3]'
          }`}
        >
          Add after {contextNum || major} → {assignedNum}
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
