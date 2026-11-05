'use client';

import { useMemo, useState } from 'react';
import { isSoloPage } from '@/lib/om-custom-buckets';
import { previewInsertSectionNum } from '@/lib/om-section-numbering';
import type { FixedSection, SectionLevel } from '@/lib/om-template';

export interface CustomSection {
  id: string;
  
  sectionNum: string;
  
  title: string;
  content: string;
  
  level: SectionLevel;
  
  insertAfter?: string;
  
  insertBefore?: string;
  
  box?: boolean;
  
  page?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  border?: boolean;
  /** Page before the sections: the title with its rich-text markers; `title` keeps the visible text. */
  titleRich?: string;
  /** Part of that title is set regular: only its bold marks are bold. */
  titleBoldMarks?: boolean;
}

export type AddSectionPayload = Omit<CustomSection, 'id' | 'content'> & {
  content?: string;
  
  insertAfter?: string;
  insertBefore?: string;
  
  besideId?: string;
  beside?: 'before' | 'after';
};

interface Props {
  major: number;
  fixedNums: string[];
  existing: CustomSection[];
  onAdd: (section: AddSectionPayload) => void;
  
  contextNum?: string;
  /** Number shown in the button label when it differs from the stored contextNum. */
  contextLabel?: string;
  variant?: 'block' | 'inline';
  /**
   * Opened from outside (the Section / Data modifiers menu): the form shows while true and its own
   * "+ Add Section" button is not rendered; closing the form calls onOpenChange(false).
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Live numbering state so the preview slot is computed by the same planner as insertCustomAfter.
   * When omitted, naive local previews are shown (tests / stray call sites).
   */
  previewFrom?: {
    fixed: FixedSection[];
    customs: CustomSection[];
    numberOverrides: Record<string, string>;
    hiddenIds?: string[];
  };
}

function parseNum(s: string): number[] {
  return s
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}


function previewLevel4(contextNum: string | undefined, major: number): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 4) return `${p[0]}.${p[1]}.${p[2]}.${p[3] + 1}`;
    if (p.length === 3) return `${p[0]}.${p[1]}.${p[2]}.1`;
  }
  return `${major}.1.1.1`;
}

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

function previewLevel1(contextNum: string | undefined, major: number): string {
  if (contextNum) {
    const p = parseNum(contextNum);
    if (p.length >= 1) return String(p[0] + 1);
  }
  return String(major + 1);
}

type Mode = 'one' | 'two' | 'three' | 'four' | 'custom' | 'box' | 'page';

export function OmSectionInsert({
  major,
  onAdd,
  contextNum,
  contextLabel,
  variant = 'block',
  open: openProp,
  onOpenChange,
  previewFrom,
}: Props) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (v: boolean) => (openProp === undefined ? setOwnOpen(v) : onOpenChange?.(v));
  const defaultMode: Mode =
    contextNum && parseNum(contextNum).length >= 4 ? 'four' : contextNum && parseNum(contextNum).length >= 3 ? 'three' : 'two';
  // Level 4 goes under a level-3 section (2.2.1 -> 2.2.1.1) or after another level-4 section.
  const offersLevel4 = !!contextNum && parseNum(contextNum).length >= 3;
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [title, setTitle] = useState('');
  const [customNum, setCustomNum] = useState('');
  const [boxBorder, setBoxBorder] = useState(true);

  const after = (contextNum || String(major)).trim();
  const planned = (level: SectionLevel, fallback: string) => {
    if (!previewFrom) return fallback;
    return (
      previewInsertSectionNum({
        major,
        contextNum: after,
        level,
        fixed: previewFrom.fixed,
        customs: previewFrom.customs,
        numberOverrides: previewFrom.numberOverrides,
        hiddenIds: previewFrom.hiddenIds || [],
      }) || fallback
    );
  };
  const level1Preview = useMemo(
    () => planned(1, previewLevel1(contextNum, major)),
    // previewFrom identity changes with builder state; listed fields keep the slot honest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextNum, major, previewFrom]
  );
  const level2Preview = useMemo(
    () => planned(2, previewLevel2(contextNum, major)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextNum, major, previewFrom]
  );
  const level3Preview = useMemo(
    () => planned(3, previewLevel3(contextNum, major)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextNum, major, previewFrom]
  );
  const level4Preview = useMemo(
    () => planned(4, previewLevel4(contextNum, major)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextNum, major, previewFrom]
  );

  function handleAdd() {
    const name = title.trim() || 'Untitled';
    const after = (contextNum || String(major)).trim();

    if (mode === 'box') {
      onAdd({
        sectionNum: after,
        title: '',
        level: 2,
        content: '',
        insertAfter: after,
        box: true,
        border: boxBorder,
        align: 'left',
      });
      setTitle('');
      setCustomNum('');
      setOpen(false);
      setMode(defaultMode);
      setBoxBorder(true);
      return;
    }

    if (mode === 'page') {
      onAdd({
        sectionNum: '0',
        title: title.trim(),
        level: 1,
        content: '',
        insertAfter: contextNum ? after : 'front',
        page: true,
      });
      setTitle('');
      setCustomNum('');
      setOpen(false);
      setMode(defaultMode);
      return;
    }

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
    } else if (mode === 'four') {
      onAdd({
        sectionNum: level4Preview,
        title: name,
        level: 4,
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
      
      if (parts.length > 4) {
        alert('Section numbers have at most 4 parts (Level 4, e.g. 2.2.1.1).');
        return;
      }
      if (parts.length === 4 && !offersLevel4) {
        alert(
          `Level 4 (e.g. ${major}.1.1.1) goes under a level-3 section. Use + Add Section on a level-3 or level-4 section instead.`
        );
        return;
      }
      const level: SectionLevel =
        parts.length === 1 ? 1 : parts.length === 4 ? 4 : parts.length === 3 ? 3 : 2;
      if (level !== 1 && parts[0] !== major) {
        alert(
          `Section number must stay under Section ${major} (e.g. ${major}.x, ${major}.x.y or ${major}.x.y.z), or use a whole number for Level 1.`
        );
        return;
      }
      onAdd({
        sectionNum: num,
        title: name,
        level,
        content: '',
        insertAfter: after,
      });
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
        + Add Section{contextNum ? ` after ${contextLabel ?? contextNum}` : ` under Section ${major}`}
      </button>
    );

  if (!open) {
    if (openProp !== undefined) return null;
    return variant === 'inline' ? closedButton : <div className="mb-2.5">{closedButton}</div>;
  }

  const assignedNum =
    mode === 'one'
      ? level1Preview
      : mode === 'two'
        ? level2Preview
        : mode === 'three'
          ? level3Preview
          : mode === 'four'
            ? level4Preview
            : customNum.trim() || '…';

  const panel = (
    <div className="bg-white border border-[#1565A3] rounded-md p-3.5 space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#1565A3]">
        Add section{contextNum ? ` after ${contextLabel ?? contextNum}` : ` under Section ${major}`}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMode('one')}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
            mode === 'one'
              ? 'bg-[#1565A3] text-white border-[#1565A3]'
              : 'bg-white text-gray-600 border-gray-300'
          }`}
          title="Major section heading — brand blue (WET / Flowtronex)"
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
        {offersLevel4 && (
          <button
            type="button"
            onClick={() => setMode('four')}
            className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
              mode === 'four'
                ? 'bg-[#1565A3] text-white border-[#1565A3]'
                : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            Level 4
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
        {/* Opened from the Section / Data modifiers menu, which has its own Text box and Page items. */}
        {openProp === undefined ? (
          <>
            <button
              type="button"
              onClick={() => setMode('box')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
                mode === 'box'
                  ? 'bg-[#1565A3] text-white border-[#1565A3]'
                  : 'bg-white text-gray-600 border-gray-300'
              }`}
              title="A text box. Not a numbered section."
            >
              Text box
            </button>
            <button
              type="button"
              onClick={() => setMode('page')}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded border ${
                mode === 'page'
                  ? 'bg-[#1565A3] text-white border-[#1565A3]'
                  : 'bg-white text-gray-600 border-gray-300'
              }`}
              title="A full page by itself. Not a numbered section."
            >
              Page
            </button>
          </>
        ) : null}
      </div>

      <p className="text-[11px] text-gray-600">
        {mode === 'one' && (
          <>
            Inserts a <strong>Level 1 major</strong> section (brand blue heading in body + TOC).
            Preview slot:{' '}
            <strong className="font-mono text-[#1565A3]">{level1Preview}</strong>
          </>
        )}
        {mode === 'two' && (
          <>
            Inserts the <strong>next section</strong> after{' '}
            <strong className="font-mono">{contextNum || major}</strong>. Preview:{' '}
            <strong className="font-mono text-[#1565A3]">{level2Preview}</strong>
          </>
        )}
        {mode === 'three' && (
          <>
            Inserts a <strong>part under</strong>{' '}
            <strong className="font-mono">{contextNum || major}</strong>. Preview:{' '}
            <strong className="font-mono text-[#1565A3]">{level3Preview}</strong>
          </>
        )}
        {mode === 'four' && (
          <>
            Inserts a <strong>part under</strong>{' '}
            <strong className="font-mono">{contextNum || major}</strong>. Preview:{' '}
            <strong className="font-mono text-[#1565A3]">{level4Preview}</strong>
          </>
        )}
        {mode === 'custom' && (
          <>
            Enter a whole number for Level 1, or a number under Section {major} for Level 2 or 3
            {offersLevel4 ? ' or 4' : ''}.{offersLevel4 ? '' : ' Level 4 goes under a level-3 section.'}
            It will insert after {contextNum || major} and shift following numbers if needed.
          </>
        )}
        {mode === 'box' && (
          <>
            Inserts a text box after{' '}
            <strong className="font-mono">{contextNum || major}</strong>. It is not a section
            and does not change the TOC. Bold, italic, color, and the other font tools work
            inside the box.
          </>
        )}
        {mode === 'page' && (
          <>
            Inserts a <strong>page by itself</strong>{' '}
            {contextNum ? (
              <>
                after <strong className="font-mono">{contextNum}</strong>
              </>
            ) : (
              <>after the table of contents and before the sections</>
            )}
            . It is not a numbered section and it does not change the TOC.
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
            placeholder={`e.g. ${level1Preview}, ${level2Preview} or ${level3Preview}`}
            className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded font-mono"
          />
        </div>
      )}

      {mode === 'box' ? (
        <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-700">
          <input
            type="checkbox"
            checked={boxBorder}
            onChange={(e) => setBoxBorder(e.target.checked)}
          />
          Border
        </label>
      ) : (
        <div>
          <label className="text-[10px] font-semibold text-gray-500 uppercase block mb-1">
            {mode === 'page' ? 'Page title (optional)' : 'Section title (optional — blank allowed)'}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={mode === 'page' ? 'Leave blank if this page has no heading' : 'Leave blank for Untitled / empty section'}
            className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
            }}
          />
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleAdd}
          className="text-[11px] font-semibold px-3 py-1.5 rounded bg-[#1565A3] text-white font-mono"
        >
          {mode === 'box' ? 'Add text box' : mode === 'page' ? 'Add page' : `Add after ${contextNum || major} → ${assignedNum}`}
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

export function soloPagesOf(customSections: Record<number, CustomSection[]>): CustomSection[] {
  const out: CustomSection[] = [];
  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      if (isSoloPage(s)) out.push(s);
    });
  });
  return out;
}
