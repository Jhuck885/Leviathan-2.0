'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type TableMenuItem =
  /**
   * With `reason`, a disabled item stays focusable (aria-disabled), says why under its label and in its
   * title, and does nothing when chosen; without one it is a plain disabled button.
   */
  | ({ kind?: 'action'; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean; title?: string; reason?: string; hint?: string } & ItemExtras)
  | ({ kind: 'check'; label: string; checked: boolean; onSelect: () => void; disabled?: boolean } & ItemExtras)
  | { kind: 'separator' }
  /** A muted line of text (say, what the next items apply to): not an item, never focused; the menu's description. */
  | { kind: 'note'; label: string }
  /** A group label: not an item, never focused; the items after it (to the next header) are its group. */
  | { kind: 'header'; label: string };

type ItemExtras = {
  /** The key that does the same, shown on the right (also aria-keyshortcuts when `keys` is set). */
  shortcut?: string;
  keys?: string;
  /** Drawn before the label (a colour swatch). */
  icon?: ReactNode;
  /** The accessible name when it says more than the label ("Text color, Deep blue"). */
  ariaLabel?: string;
};

type ChoiceItem = Exclude<TableMenuItem, { kind: 'separator' } | { kind: 'header' } | { kind: 'note' }>;

/** The event a table dispatches on a menu's button to open it from the keyboard or a right-click. */
export const OPEN_TABLE_MENU = 'om-open-table-menu';
export type OpenTableMenuDetail = {
  /** Open at the pointer (a right-click); without it the menu opens under its button. */
  at?: { x: number; y: number };
  /** Where focus goes when the menu closes (the field the menu was opened from). */
  returnTo?: HTMLElement | null;
};

/** Open the table menu whose button is `btn` (see OPEN_TABLE_MENU). */
export function openTableMenu(btn: Element, detail: OpenTableMenuDetail = {}) {
  btn.dispatchEvent(new CustomEvent<OpenTableMenuDetail>(OPEN_TABLE_MENU, { detail }));
}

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
  cell,
}: {
  label: string;
  /** A function is called each time the open menu renders, so items can read state when it opens (a field's selection). */
  items: TableMenuItem[] | (() => TableMenuItem[]);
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
  /**
   * A table cell, row or column control: a 24x24 button. While `hidden` (and not open) it is invisible,
   * aria-hidden and out of the Tab order, but it stays in the page so the table can open it (OPEN_TABLE_MENU).
   * `tabbable: false` keeps it out of the Tab order when shown too. `describe` goes in aria-describedby;
   * `tooltip` replaces the label as the title. `returnFocus` is where focus goes when the menu closes.
   */
  cell?: {
    hidden: boolean;
    tabbable?: boolean;
    tooltip?: string;
    describe?: string;
    returnFocus?: (btn: HTMLButtonElement) => HTMLElement | null | undefined;
  };
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width?: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const groupId = useId();
  const menuId = `${groupId}-menu`;
  const focusLast = useRef(false);
  // A keyboard or right-click open: the pointer to open at, and the field to return focus to.
  const opened = useRef<OpenTableMenuDetail>({});
  const [openSeq, setOpenSeq] = useState(0);
  const list = typeof items === 'function' ? (open ? items() : []) : items;

  const close = (refocus: boolean) => {
    setOpen(false);
    const back = opened.current.returnTo;
    opened.current = {};
    if (!refocus) return;
    const btn = btnRef.current;
    const target = (btn && cell?.returnFocus?.(btn)) || (back?.isConnected ? back : null) || btn;
    target?.focus();
  };

  useEffect(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const onOpen = (e: Event) => {
      opened.current = (e as CustomEvent<OpenTableMenuDetail>).detail || {};
      setOpen(true);
      // Already open: place it again (at the new pointer) and refocus its first item.
      setOpenSeq((n) => n + 1);
    };
    btn.addEventListener(OPEN_TABLE_MENU, onOpen);
    return () => btn.removeEventListener(OPEN_TABLE_MENU, onOpen);
  }, []);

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
    const at = opened.current.at;
    if (at) {
      // Right-click: at the pointer, flipped left or up to stay on screen.
      const left = at.x + m.width > window.innerWidth - 4 ? Math.max(4, at.x - m.width) : at.x;
      const top = at.y + m.height > window.innerHeight - 4 ? Math.max(4, at.y - m.height) : at.y;
      setPos({ top, left });
    } else {
      const left = Math.max(4, Math.min(text ? b.left : b.right - m.width, window.innerWidth - m.width - 4));
      const below = b.bottom + 2;
      const top = below + m.height > window.innerHeight - 4 ? Math.max(4, b.top - m.height - 2) : below;
      setPos({ top, left });
    }
    menuRef.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open, text, openSeq]); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- close(false) never refocuses, so a stale `cell` is harmless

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

  // The ▾ menus (table, row, column and cell options): 12px items in 28px rows, at least 200px wide.
  const plain = !text && !bar;
  const renderItem = (it: ChoiceItem, k: number) => {
    const reason = it.kind !== 'check' && it.disabled ? it.reason : undefined;
    return (
      <button
        key={k}
        type="button"
        role={it.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={it.kind === 'check' ? it.checked : undefined}
        aria-label={it.ariaLabel}
        aria-keyshortcuts={it.keys}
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
        }` : plain ? `flex w-full min-h-[28px] items-center pl-1 pr-3 text-left hover:bg-[#F2F2F2] focus:outline-none focus-visible:bg-[#EEF4FA] focus-visible:shadow-[inset_0_0_0_2px_#1565A3] disabled:opacity-40 disabled:hover:bg-transparent ${
          reason ? 'cursor-not-allowed opacity-40' : ''
        } ${it.kind !== 'check' && it.danger ? 'text-[#C41230]' : ''}` : `flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${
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
        {text || bar ? null : (
          <span aria-hidden className="w-4 shrink-0 text-center text-[#1565A3]">
            {it.kind === 'check' && it.checked ? '✓' : ''}
          </span>
        )}
        {plain && it.icon ? <span aria-hidden className="mr-1.5 inline-flex shrink-0 items-center">{it.icon}</span> : null}
        {reason && plain ? (
          <>
            <span className="flex-1">{it.label}</span>
            <span className="ml-3 text-[11px] text-[#6B7280]">{reason}</span>
          </>
        ) : plain && it.shortcut ? (
          <>
            <span className="flex-1">{it.label}</span>
            <span aria-hidden className="ml-4 text-[11px] text-[#4A4A4A]">{it.shortcut}</span>
          </>
        ) : reason ? (
          <span className="flex flex-col">
            {it.label}
            <span className="text-[10px] leading-tight text-gray-500">{reason}</span>
          </span>
        ) : bar && it.kind === 'check' ? (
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
  list.forEach((it, k) => {
    if (it.kind === 'header') groups.push({ header: it.label, items: [] });
    else groups[groups.length - 1].items.push({ it, k });
  });
  const noteAt = list.findIndex((it) => it.kind === 'note');
  const renderPlain = ({ it, k }: { it: TableMenuItem; k: number }) =>
    it.kind === 'note' ? (
      <div key={k} id={k === noteAt ? `${groupId}-note` : undefined} role="none" className="select-none px-3 pb-0.5 pt-1 text-[11px] text-[#6B7280]">
        {it.label}
      </div>
    ) : it.kind === 'separator' ? (
      <div key={k} role="separator" className={`my-1 border-t ${plain ? 'border-[#E5E7EB]' : 'border-gray-200'}`} />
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
      ) : cell ? (
        <>
          <button
            ref={btnRef}
            type="button"
            aria-label={label}
            title={cell.tooltip ?? label}
            data-row-menu={rowMenuKey}
            data-col-menu={colMenuKey}
            data-table-control=""
            aria-haspopup="menu"
            aria-expanded={open}
            aria-hidden={cell.hidden && !open ? true : undefined}
            aria-describedby={cell.describe ? `${groupId}-at` : undefined}
            tabIndex={(cell.hidden && !open) || cell.tabbable === false ? -1 : 0}
            onClick={() => {
              opened.current = {};
              setOpen((v) => !v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !open) {
                e.preventDefault();
                setOpen(true);
              }
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded border text-[14px] leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] ${
              tone === 'dark'
                ? `bg-transparent border-white/40 hover:text-white ${open ? 'text-white' : 'text-white/[.85]'}`
                : `border-[#D1D5DB] hover:bg-[#EEF4FA] hover:text-[#1565A3] ${open ? 'bg-[#EEF4FA] text-[#1565A3]' : 'bg-white text-[#4A4A4A]'}`
            } ${cell.hidden && !open ? 'opacity-0 pointer-events-none' : ''} ${className}`}
          >
            ▾
          </button>
          {cell.describe ? (
            <span id={`${groupId}-at`} className="sr-only">
              {cell.describe}
            </span>
          ) : null}
        </>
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
          onClick={() => {
            opened.current = {};
            setOpen((v) => !v);
          }}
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
      )}
      {open ? (
        <div
          ref={menuRef}
          id={bar ? menuId : undefined}
          role="menu"
          aria-label={label}
          aria-describedby={noteAt >= 0 ? `${groupId}-note` : undefined}
          onKeyDown={onMenuKey}
          // With text (the section menu): one fixed width, that of its widest state (an item off with its
          // reason), so the menu does not change width between states; a longer reason wraps.
          className={
            bar
              ? 'fixed z-[70] min-w-[240px] rounded-md border border-gray-200 bg-white py-1 shadow-lg'
              : text
                ? 'fixed z-[70] w-[290px] rounded border border-gray-300 bg-white py-1 shadow-lg text-[11px] text-gray-800'
                : 'fixed z-[70] min-w-[200px] rounded-md border border-[#E5E7EB] bg-white py-1 shadow-[0_4px_12px_rgba(0,0,0,0.12)] text-[12px] text-[#1C1C1C]'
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
