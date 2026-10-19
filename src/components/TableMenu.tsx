'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type TableMenuItem =
  | { kind?: 'action'; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean }
  | { kind: 'check'; label: string; checked: boolean; onSelect: () => void; disabled?: boolean }
  | { kind: 'separator' };

/**
 * Small ▾ button that opens a menu of table actions. Keyboard: Enter/Space/ArrowDown opens with focus
 * on the first item, ArrowUp/ArrowDown/Home/End move, Enter/Space choose, Escape closes and returns
 * focus to the button, Tab closes. The menu is fixed-positioned so the table's scroll box never clips it.
 */
export function TableMenu({
  label,
  items,
  tone = 'light',
  className = '',
  rowMenuKey,
  colMenuKey,
}: {
  label: string;
  items: TableMenuItem[];
  tone?: 'light' | 'dark';
  className?: string;
  /** Marks a row's menu button so focus can follow the row after it moves. */
  rowMenuKey?: string;
  /** Marks a column's menu button so focus can move to a neighbour after the column is removed. */
  colMenuKey?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const m = menuRef.current.getBoundingClientRect();
    const left = Math.max(4, Math.min(b.right - m.width, window.innerWidth - m.width - 4));
    const below = b.bottom + 2;
    const top = below + m.height > window.innerHeight - 4 ? Math.max(4, b.top - m.height - 2) : below;
    setPos({ top, left });
    menuRef.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open]);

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

  const trigger =
    tone === 'dark'
      ? 'text-white hover:bg-white/20 border-white/40'
      : 'text-gray-600 hover:bg-gray-100 border-gray-300 bg-white';

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        title={label}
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
        className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded border text-[10px] leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] ${trigger} ${className}`}
      >
        ▾
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="fixed z-[70] min-w-[150px] rounded border border-gray-300 bg-white py-1 shadow-lg text-[11px] text-gray-800"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
        >
          {items.map((it, k) =>
            it.kind === 'separator' ? (
              <div key={k} role="separator" className="my-1 border-t border-gray-200" />
            ) : (
              <button
                key={k}
                type="button"
                role={it.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={it.kind === 'check' ? it.checked : undefined}
                disabled={it.disabled}
                onClick={() => {
                  close(true);
                  it.onSelect();
                }}
                className={`flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${
                  it.kind !== 'check' && it.danger ? 'text-red-600' : ''
                }`}
              >
                <span aria-hidden className="w-3 text-[#1565A3]">
                  {it.kind === 'check' && it.checked ? '✓' : ''}
                </span>
                {it.label}
              </button>
            )
          )}
        </div>
      ) : null}
    </>
  );
}
