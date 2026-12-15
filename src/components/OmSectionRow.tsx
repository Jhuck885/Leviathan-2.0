'use client';

import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { OmLandscapeBadge, landscapeToggleTitle } from './OmLandscapeBadge';
import { TableMenu, type TableMenuItem } from './TableMenu';
import type { SectionLevel } from '@/lib/om-template';

/** Why a fixed (template) section's order and level controls are off. Shown as their tooltip. */
export const FIXED_MOVE_REASON = 'Template sections keep their place in the book';
export const FIXED_LEVEL_REASON = 'Template sections keep their level';

const SECTION_LEVEL_TITLES: Record<SectionLevel, string> = {
  1: 'Major section',
  2: 'Next section: 2.2 then 2.3',
  3: 'Part of the section above: 2.2.1 then 2.2.2',
  4: 'Part of the level-3 section above: 2.2.1.1 then 2.2.1.2',
};

type SectionRowMove =
  | { canUp: boolean; canDown: boolean; onMove: (dir: -1 | 1) => void }
  | { reason: string };
type SectionRowLevels =
  | { current: SectionLevel; onLevel: (level: SectionLevel) => void }
  | { current: SectionLevel; reason: string };

const CTL = 'h-6 min-w-6 inline-flex items-center justify-center text-[10px] font-semibold px-1.5 rounded border focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-1';
const OFF = 'border-white/30 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent';
const ON = 'bg-white text-gray-900 border-white';

/**
 * One section row for every section, fixed (template) or custom, in every builder and book type
 * (Designer D-P0-3, WET is the reference): the number and title, then ↑↓, the level, Landscape, and a
 * ⋯ menu with Rename and Delete (D-P1-6). A control the section can't use is shown disabled with the
 * reason as its tooltip, never left out. Brand shows only in the bar colour the caller passes.
 * Editor only: nothing here prints.
 */
export function OmSectionRow({
  num,
  title,
  major = false,
  barColor,
  move,
  levels,
  showLevel4 = false,
  landscape,
  onRename,
  onUnlock,
  onDelete,
  deleteLabel = 'Delete section\u2026',
  trailing,
  rootProps,
  className = '',
}: {
  /** The number as shown (displaySectionNum). */
  num: string;
  title: string;
  /** A level 1 section: "SECTION n — title". */
  major?: boolean;
  barColor?: string;
  move: SectionRowMove;
  levels: SectionRowLevels;
  /** L4 shows only from level 3 down (it nests under a level-3 section). */
  showLevel4?: boolean;
  landscape?: { own: boolean; from: string | null; onToggle: () => void };
  /** The trimmed new title (may be ''; the caller decides what an empty title means). */
  onRename?: (title: string) => void;
  /** A template section only: turns it into an added section that can move and change level. */
  onUnlock?: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
  /** After the controls (a major's collapse chevron). */
  trailing?: ReactNode;
  /** On the bar element: data attributes, onClick (a major's collapse), className extras. */
  rootProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  useEffect(() => {
    if (!editing) setDraft(title);
  }, [title, editing]);
  // One rename ends once: Enter, Escape (cancelled) or blur, whichever comes first; the blur the
  // input's unmount can fire after Enter or Escape does nothing.
  const done = useRef(false);
  const controls = useRef<HTMLDivElement>(null);
  const backToMenu = () =>
    requestAnimationFrame(() => controls.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus());
  const startRename = () => {
    done.current = false;
    setEditing(true);
  };
  // Focus goes back to ⋯ only on Enter / Escape; a blur means focus already went somewhere (a click
  // into the section text), and it stays there.
  const finish = (save: boolean, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    const next = draft.trim();
    // An empty title keeps the old one, for every section type.
    if (save && next && next !== title) onRename?.(next);
    if (refocus) backToMenu();
  };
  const shownLandscape = !!landscape && (landscape.own || !!landscape.from);
  const levelList: SectionLevel[] = showLevel4 || levels.current >= 3 ? [1, 2, 3, 4] : [1, 2, 3];
  const levelsOff = 'reason' in levels ? levels.reason : '';
  const moveOff = 'reason' in move ? move.reason : '';
  const menu: TableMenuItem[] = [
    onRename
      ? { label: 'Rename', onSelect: startRename }
      : { label: 'Rename', onSelect: () => undefined, disabled: true, reason: 'This section has no title to rename' },
    ...(onUnlock ? [{ label: 'Make movable', onSelect: onUnlock, title: 'Lets you move this section and change its level' }] : []),
    onDelete
      ? { label: deleteLabel, onSelect: onDelete, danger: true }
      : { label: deleteLabel, onSelect: () => undefined, disabled: true, reason: 'This section can\u2019t be deleted' },
  ];
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div
      data-om-section-row=""
      {...rootProps}
      className={`text-white px-3.5 py-2.5 flex items-center justify-between gap-2 ${className} ${rootProps?.className || ''}`}
      style={{ backgroundColor: barColor, ...rootProps?.style }}
    >
      <h2 className="text-[13px] font-bold tracking-wide uppercase flex items-center gap-2 min-w-0 flex-1">
        {editing ? (
          <>
            <span className="font-mono shrink-0">{major ? `SECTION ${num}` : num}</span>
            <input
              type="text"
              aria-label={`New title for section ${num}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => finish(true, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finish(true, true);
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  finish(false, true);
                }
              }}
              autoFocus
              className="flex-1 min-w-0 text-[12px] font-semibold px-2 py-0.5 rounded text-gray-900 normal-case"
              onClick={stop}
            />
          </>
        ) : major ? (
          <>
            <span className="font-mono shrink-0">SECTION {num}</span>
            {/* The dash is its own item, so the row's gap spaces it evenly on both sides. */}
            <span aria-hidden className="shrink-0">{'\u2014'}</span>
            <span className="truncate" title={`Section ${num} \u2014 ${title}`}>
              {title}
            </span>
          </>
        ) : (
          <>
            <span className="font-mono shrink-0">{num}</span>
            <span className="truncate" title={title}>
              {title}
            </span>
          </>
        )}
        {!editing && shownLandscape ? <OmLandscapeBadge dark from={landscape!.own ? null : landscape!.from} /> : null}
      </h2>
      <div ref={controls} className="flex items-center gap-1 shrink-0" onClick={stop} data-om-section-controls="">
        {(['up', 'down'] as const).map((d) => {
          const dir = d === 'up' ? -1 : 1;
          const can = !moveOff && (d === 'up' ? (move as { canUp: boolean }).canUp : (move as { canDown: boolean }).canDown);
          return (
            <button
              key={d}
              type="button"
              title={moveOff || (d === 'up' ? 'Move up' : 'Move down')}
              aria-label={d === 'up' ? 'Move up' : 'Move down'}
              disabled={!can}
              onClick={() => !moveOff && (move as { onMove: (dir: -1 | 1) => void }).onMove(dir)}
              className={`${CTL} ${OFF}`}
            >
              {d === 'up' ? '\u2191' : '\u2193'}
            </button>
          );
        })}
        {levelList.map((lvl) => {
          const current = levels.current === lvl;
          return (
            <button
              key={lvl}
              type="button"
              aria-pressed={current}
              title={levelsOff && !current ? levelsOff : SECTION_LEVEL_TITLES[lvl]}
              disabled={!!levelsOff && !current}
              onClick={() => !levelsOff && !current && (levels as { onLevel: (l: SectionLevel) => void }).onLevel(lvl)}
              className={`${CTL} font-bold ${current ? ON : OFF}`}
            >
              L{lvl}
            </button>
          );
        })}
        {landscape ? (
          <button
            type="button"
            aria-pressed={shownLandscape}
            data-om-inherited={landscape.from && !landscape.own ? landscape.from : undefined}
            disabled={!landscape.own && !!landscape.from}
            title={landscapeToggleTitle(landscape.own, landscape.from)}
            onClick={landscape.onToggle}
            className={`${CTL} font-bold ${
              landscape.own ? ON : landscape.from ? 'bg-white/25 border-white/40 cursor-default' : OFF
            }`}
          >
            Landscape
          </button>
        ) : (
          <button type="button" disabled title={'This section can\u2019t print landscape'} className={`${CTL} font-bold ${OFF}`}>
            Landscape
          </button>
        )}
        <TableMenu label={`More actions for section ${num}`} items={menu} tone="dark" glyph={'\u22EF'} />
        {trailing}
      </div>
    </div>
  );
}
