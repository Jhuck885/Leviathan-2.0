'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export type TableMenuItem =
  /**
   * With `reason`, a disabled item stays focusable (aria-disabled), says why under its label and in its
   * title, and does nothing when chosen; without one it is a plain disabled button.
   */
  | { kind?: 'action'; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean; title?: string; reason?: string; hint?: string }
  | { kind: 'check'; label: string; checked: boolean; onSelect: () => void; disabled?: boolean; reason?: string }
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
  bar,
  glyph = '▾',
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
  /**
   * The builder's document strip (File menu): the menu opens downward 4px below below() (the strip's
   * bottom), left-aligned to the button; under 768px it spans the screen less 8px each side. ArrowUp on
   * the button opens it at the last item, the button names its menu with aria-controls, rows are 44px on
   * phones and 36px from 768px up, and an item's hint shows on the right. While `busy` the button keeps its
   * label, shows a spinner for the chevron, and is aria-busy and aria-disabled (it stays focusable). Without `bar`,
   * nothing here changes.
   */
  bar?: { triggerClassName: string; busy?: boolean; below?: () => number };
  /** The small button's glyph without `text` (default ▾; the section row's overflow uses ⋯). */
  glyph?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width?: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const groupId = useId();
  const menuId = `${groupId}-menu`;
  const focusLast = useRef(false);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const m = menuRef.current.getBoundingClientRect();
    if (bar) {
      const phone = window.innerWidth < 768;
      const top = (bar.below?.() ?? b.bottom) + 4;
      setPos({ top, left: phone ? 8 : Math.max(4, b.left), width: phone ? window.innerWidth - 16 : undefined });
      const all = menuRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      (focusLast.current ? all[all.length - 1] : all[0])?.focus({ preventScroll: true });
      focusLast.current = false;
      return;
    }
    const left = Math.max(4, Math.min(text ? b.left : b.right - m.width, window.innerWidth - m.width - 4));
    const below = b.bottom + 2;
    const top = below + m.height > window.innerHeight - 4 ? Math.max(4, b.top - m.height - 2) : below;
    setPos({ top, left });
    menuRef.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, text]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const reason = it.disabled ? it.reason : undefined;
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
        className={bar ? `flex w-full min-h-[44px] md:min-h-[36px] items-center gap-4 px-3 text-left text-[14px] hover:bg-[#EEF4FA] focus:bg-[#EEF4FA] focus:outline-none focus-visible:shadow-[inset_0_0_0_2px_#1565A3] disabled:opacity-40 disabled:hover:bg-transparent ${
          it.kind !== 'check' && it.danger ? 'text-[#C41230]' : 'text-[#1C1C1C]'
        }` : `flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${
          reason ? 'cursor-not-allowed text-gray-400' : ''
        } ${it.kind !== 'check' && it.danger ? 'text-red-700' : ''} ${
          // the section menu has no check items: no check column, and a clear keyboard focus mark:
          // blue bar and tint on an item that works, a gray bar and no tint on one that is off
          text
            ? reason
              ? 'focus-visible:shadow-[inset_3px_0_0_#9CA3AF]'
              : 'focus-visible:bg-blue-50 focus-visible:shadow-[inset_3px_0_0_#1565A3]'
            : ''
        }`}
      >
        {text || bar ? null : (
          <span aria-hidden className="w-3 text-[#1565A3]">
            {it.kind === 'check' && it.checked ? '✓' : ''}
          </span>
        )}
        {reason ? (
          <span className="flex flex-col">
            {it.label}
            <span className="text-[10px] leading-tight text-gray-500">{reason}</span>
          </span>
        ) : (bar || text) && it.kind === 'check' ? (
          <>
            <span className="flex-1">{it.label}</span>
            <span aria-hidden className="text-[12px] text-[#1565A3]">{it.checked ? '✓' : ''}</span>
          </>
        ) : bar && it.kind !== 'check' && it.hint ? (
          <>
            <span className="flex-1">{it.label}</span>
            <span className="text-[12px] text-[#4A4A4A]">{it.hint}</span>
          </>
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

  const chevron = (
    <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" className={open ? 'rotate-180' : undefined}>
      <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <>
      {bar ? (
        <button
          ref={btnRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-disabled={bar.busy ? true : undefined}
          aria-busy={bar.busy ? true : undefined}
          onClick={() => {
            if (!bar.busy) setOpen((v) => !v);
          }}
          onKeyDown={(e) => {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open && !bar.busy) {
              e.preventDefault();
              focusLast.current = e.key === 'ArrowUp';
              setOpen(true);
            }
          }}
          className={`inline-flex items-center justify-start text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-1 ${bar.triggerClassName}`}
        >
          {/* The label stays "File"; while busy a small muted spinner replaces the chevron, 4px after the label. */}
          <span className="flex items-center gap-1">
            <span>{text ?? label}</span>
            {bar.busy ? (
              <svg
                aria-hidden
                data-busy-spinner
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                className="text-[#4A4A4A] animate-spin motion-reduce:animate-none"
              >
                <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" />
                <path d="M6 1.5a4.5 4.5 0 0 1 4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            ) : (
              chevron
            )}
          </span>
        </button>
      ) : (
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
          className={`inline-flex items-center justify-center ${text ? 'gap-1' : 'h-6 min-w-6 px-1 text-[10px] leading-none'} rounded border focus:outline-none ${tone === 'dark' && !text ? 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-1' : 'focus-visible:ring-2 focus-visible:ring-[#1565A3]'} ${trigger} ${className}`}
        >
          {text ? (
            <>
              {text}
              <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" className={open ? 'rotate-180' : undefined}>
                <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </>
          ) : (
            glyph
          )}
        </button>
      )}
      {open ? (
        <div
          ref={menuRef}
          id={bar ? menuId : undefined}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          // With text (the section menu): one fixed width, that of its widest state (an item off with its
          // reason), so the menu does not change width between states; a longer reason wraps.
          className={
            bar
              ? 'fixed z-[70] min-w-[240px] rounded-md border border-gray-200 bg-white py-1 shadow-lg'
              : `fixed z-[70] ${text ? 'w-[290px]' : 'min-w-[150px]'} rounded border border-gray-300 bg-white py-1 shadow-lg text-[11px] text-gray-800`
          }
          style={bar ? { top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width } : { top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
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
