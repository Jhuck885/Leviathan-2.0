'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export type TableMenuItem =
  /**
   * With `reason`, a disabled item stays focusable (aria-disabled), says why under its label and in its
   * title, and does nothing when chosen; without one it is a plain disabled button.
   */
  | { kind?: 'action'; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean; title?: string; reason?: string }
  | { kind: 'check'; label: string; checked: boolean; onSelect: () => void; disabled?: boolean }
  | { kind: 'separator' }
  /** A group label: not an item, never focused; the items after it (to the next header) are its group. */
  | { kind: 'header'; label: string };

type ChoiceItem = Exclude<TableMenuItem, { kind: 'separator' } | { kind: 'header' }>;

/**
 * Small ▾ button that opens a menu of table actions. Keyboard: Enter/Space/ArrowDown opens with focus
 * on the first item, ArrowUp/ArrowDown/Home/End move, Enter/Space choose, Escape closes and returns
 * focus to the button, Tab closes. The menu is fixed-positioned so the table's scroll box never clips it.
 * With `text`, the button shows that text and a chevron in the blue outline style (left-aligned menu).
 */
export function TableMenu({
  label,
  items,
  tone = 'light',
  className = '',
  rowMenuKey,
  colMenuKey,
  text,
}: {
  label: string;
  items: TableMenuItem[];
  tone?: 'light' | 'dark';
  className?: string;
  /** Marks a row's menu button so focus can follow the row after it moves. */
  rowMenuKey?: string;
  /** Marks a column's menu button so focus can move to a neighbour after the column is removed. */
  colMenuKey?: string;
  /** Visible button text (the label then names the menu); without it the button is a small ▾. */
  text?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const groupId = useId();

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const m = menuRef.current.getBoundingClientRect();
    const left = Math.max(4, Math.min(text ? b.left : b.right - m.width, window.innerWidth - m.width - 4));
    const below = b.bottom + 2;
    const top = below + m.height > window.innerHeight - 4 ? Math.max(4, b.top - m.height - 2) : below;
    setPos({ top, left });
    menuRef.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, text]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) close(false);
    };
    const onMove = () => close(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      if (n) list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
    }
  };

  const renderItem = (it: ChoiceItem, k: number) => {
    const reason = it.kind !== 'check' && it.disabled ? it.reason : undefined;
    return (
      <button
        key={k}
        type="button"
        role={it.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={it.kind === 'check' ? it.checked : undefined}
        disabled={it.disabled && !reason}
        aria-disabled={reason ? true : undefined}
        title={reason || (it.kind !== 'check' ? it.title : undefined)}
        onClick={() => {
          if (reason) return;
          close(true);
          it.onSelect();
        }}
        className={`flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${
          reason ? 'cursor-not-allowed text-gray-400' : ''
        } ${it.kind !== 'check' && it.danger ? 'text-red-600' : ''} ${
          // the section menu has no check items: no check column, and a clear keyboard focus mark:
          // blue bar and tint on an item that works, a gray bar and no tint on one that is off
          text
            ? reason
              ? 'focus-visible:shadow-[inset_3px_0_0_#9CA3AF]'
              : 'focus-visible:bg-blue-50 focus-visible:shadow-[inset_3px_0_0_#1565A3]'
            : ''
        }`}
      >
        {text ? null : (
          <span aria-hidden className="w-3 text-[#1565A3]">
            {it.kind === 'check' && it.checked ? '✓' : ''}
          </span>
        )}
        {reason ? (
          <span className="flex flex-col">
            {it.label}
            <span className="text-[10px] leading-tight text-gray-500">{reason}</span>
          </span>
        ) : (
          it.label
        )}
      </button>
    );
  };

  // Items after a header are a labelled group (role=group); headers are text, not items.
  const groups: { header?: string; items: { it: TableMenuItem; k: number }[] }[] = [{ items: [] }];
  items.forEach((it, k) => {
    if (it.kind === 'header') groups.push({ header: it.label, items: [] });
    else groups[groups.length - 1].items.push({ it, k });
  });
  const renderPlain = ({ it, k }: { it: TableMenuItem; k: number }) =>
    it.kind === 'separator' ? (
      <div key={k} role="separator" className="my-1 border-t border-gray-200" />
    ) : it.kind === 'header' ? null : (
      renderItem(it, k)
    );

  // With text: the section toolbar's secondary button (the classes the section buttons used).
  const trigger = text
    ? 'px-2.5 py-1 text-[11px] font-semibold border-[#1565A3] text-[#1565A3] bg-white hover:bg-blue-50'
    : tone === 'dark'
      ? 'text-white hover:bg-white/20 border-white/40'
      : 'text-gray-600 hover:bg-gray-100 border-gray-300 bg-white';

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={text ? undefined : label}
        title={text ? undefined : label}
        data-row-menu={rowMenuKey}
        data-col-menu={colMenuKey}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex items-center justify-center ${text ? 'gap-1' : 'h-5 min-w-5 px-1 text-[10px] leading-none'} rounded border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] ${trigger} ${className}`}
      >
        {text ? (
          <>
            {text}
            <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" className={open ? 'rotate-180' : undefined}>
              <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </>
        ) : (
          '▾'
        )}
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          // With text (the section menu): one fixed width, that of its widest state (an item off with its
          // reason), so the menu does not change width between states; a longer reason wraps.
          className={`fixed z-[70] ${text ? 'w-[290px]' : 'min-w-[150px]'} rounded border border-gray-300 bg-white py-1 shadow-lg text-[11px] text-gray-800`}
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
        >
          {groups.map((g, gi) =>
            g.header === undefined ? (
              g.items.map(renderPlain)
            ) : (
              <div
                key={`g${gi}`}
                role="group"
                aria-labelledby={`${groupId}-${gi}`}
                // A thin divider above every group but the first.
                className={gi > 1 || groups[0].items.length ? 'mt-1 border-t border-gray-200 pt-1' : undefined}
              >
                <div id={`${groupId}-${gi}`} role="presentation" className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-gray-500 select-none">
                  {g.header}
                </div>
                {g.items.map(renderPlain)}
              </div>
            )
          )}
        </div>
      ) : null}
    </>
  );
}
