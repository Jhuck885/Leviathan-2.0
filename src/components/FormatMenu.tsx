'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { BULLET_OPTIONS } from '@/lib/om-rich-text';

export type FormatAlign = 'left' | 'center' | 'right' | 'justify';

export type FormatActive = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  sub: boolean;
  sup: boolean;
  listMark: string | null;
  align: FormatAlign;
};

export type FormatAction =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'sub'
  | 'sup'
  | 'link'
  | 'unlink'
  | 'indent'
  | 'outdent'
  | 'smaller'
  | 'larger'
  | FormatAlign
  | { bullet: string };

type Row =
  | { kind: 'header'; label: string }
  | { kind: 'sep' }
  | {
      kind: 'check' | 'action' | 'submenu';
      id: string;
      label: string;
      glyph?: ReactNode;
      shortcut?: string;
      checked?: boolean;
      submenu?: 'lists' | 'align';
    };

const ALIGN_OPTIONS: { id: FormatAlign; label: string; glyph: string }[] = [
  { id: 'left', label: 'Left', glyph: '⬅' },
  { id: 'center', label: 'Center', glyph: '☰' },
  { id: 'right', label: 'Right', glyph: '➡' },
  { id: 'justify', label: 'Justify', glyph: '≡' },
];

function LinkGlyph() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-[#1C1C1C]">
      <path
        d="M6.5 9.5a3 3 0 0 0 4.24.2l1.76-1.76a3 3 0 0 0-4.24-4.24L7.5 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M9.5 6.5a3 3 0 0 0-4.24-.2L3.5 8.06a3 3 0 0 0 4.24 4.24L8.5 11.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function buildRows(active: FormatActive): Row[] {
  return [
    { kind: 'header', label: 'Text style' },
    { kind: 'check', id: 'bold', label: 'Bold', glyph: 'B', shortcut: 'Ctrl+B', checked: active.bold },
    {
      kind: 'check',
      id: 'italic',
      label: 'Italic',
      glyph: <span className="italic font-semibold">I</span>,
      shortcut: 'Ctrl+I',
      checked: active.italic,
    },
    {
      kind: 'check',
      id: 'underline',
      label: 'Underline',
      glyph: <span className="underline underline-offset-2">U</span>,
      shortcut: 'Ctrl+U',
      checked: active.underline,
    },
    { kind: 'sep' },
    { kind: 'header', label: 'Script' },
    {
      kind: 'check',
      id: 'sub',
      label: 'Subscript',
      glyph: (
        <span className="text-[11px]">
          x<sub className="text-[9px]">2</sub>
        </span>
      ),
      shortcut: 'Ctrl+,',
      checked: active.sub,
    },
    {
      kind: 'check',
      id: 'sup',
      label: 'Superscript',
      glyph: (
        <span className="text-[11px]">
          x<sup className="text-[9px]">2</sup>
        </span>
      ),
      shortcut: 'Ctrl+.',
      checked: active.sup,
    },
    { kind: 'sep' },
    { kind: 'header', label: 'Link' },
    {
      kind: 'action',
      id: 'link',
      label: 'Link (add or edit)',
      glyph: <LinkGlyph />,
      shortcut: 'Ctrl+K',
    },
    { kind: 'action', id: 'unlink', label: 'Remove link', glyph: '' },
    { kind: 'sep' },
    { kind: 'submenu', id: 'lists', label: 'Lists', glyph: '•', submenu: 'lists' },
    { kind: 'sep' },
    { kind: 'header', label: 'Indent' },
    { kind: 'action', id: 'indent', label: 'Indent', glyph: '⇥', shortcut: 'Tab' },
    { kind: 'action', id: 'outdent', label: 'Outdent', glyph: '⇤', shortcut: 'Shift+Tab' },
    { kind: 'sep' },
    { kind: 'header', label: 'Size' },
    { kind: 'action', id: 'smaller', label: 'Smaller', glyph: 'A−' },
    { kind: 'action', id: 'larger', label: 'Larger', glyph: 'A+' },
    { kind: 'sep' },
    { kind: 'submenu', id: 'align', label: 'Align', glyph: '≡', submenu: 'align' },
  ];
}

/**
 * Format ▾ — TableMenu-style panel that replaces the native Format `<select>`.
 * Lists and Align open as flyouts on hover and ArrowRight; ArrowLeft / Escape close one level.
 */
export function FormatMenu({
  active,
  onRemember,
  onAction,
  compact = false,
}: {
  active: FormatActive;
  onRemember: () => void;
  onAction: (action: FormatAction) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [flyout, setFlyout] = useState<'lists' | 'align' | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const groupId = useId();
  const menuId = `${groupId}-menu`;
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusFirstRef = useRef(false);

  const close = (refocusBtn: boolean) => {
    setFlyout(null);
    setOpen(false);
    if (refocusBtn) btnRef.current?.focus();
  };

  const run = (action: FormatAction) => {
    close(false);
    onAction(action);
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const m = menuRef.current.getBoundingClientRect();
    const left = Math.max(4, Math.min(b.left, window.innerWidth - m.width - 4));
    const below = b.bottom + 2;
    const top = below + m.height > window.innerHeight - 4 ? Math.max(4, b.top - m.height - 2) : below;
    setPos({ top, left });
    const first = menuRef.current.querySelector<HTMLButtonElement>('button:not([disabled])');
    first?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t) && !flyRef.current?.contains(t)) {
        close(false);
      }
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

  useEffect(() => () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  const focusableMain = () =>
    [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[data-format-row]') || [])];

  const openFlyout = (which: 'lists' | 'align', focusFirst = false) => {
    focusFirstRef.current = focusFirst;
    setFlyout((prev) => {
      if (prev === which && focusFirst) {
        // Already open — focus now (layout effect won't re-fire).
        queueMicrotask(() => {
          flyRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
          focusFirstRef.current = false;
        });
      }
      return which;
    });
  };

  useLayoutEffect(() => {
    if (!flyout || !focusFirstRef.current) return;
    focusFirstRef.current = false;
    flyRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [flyout]);

  const onMenuKey = (e: KeyboardEvent) => {
    const inFly = flyRef.current?.contains(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (flyout) {
        setFlyout(null);
        const parent = menuRef.current?.querySelector<HTMLButtonElement>(
          `button[data-submenu="${flyout}"]`
        );
        parent?.focus({ preventScroll: true });
      } else {
        close(true);
      }
      return;
    }
    if (e.key === 'ArrowLeft' && flyout) {
      e.preventDefault();
      setFlyout(null);
      menuRef.current
        ?.querySelector<HTMLButtonElement>(`button[data-submenu="${flyout}"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (inFly) {
      const list = [...(flyRef.current?.querySelectorAll<HTMLButtonElement>('button') || [])];
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = list.length;
        if (n) list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
      }
      return;
    }
    const list = focusableMain();
    const fromTarget = (e.target as HTMLElement | null)?.closest?.('button[data-format-row]') as
      | HTMLButtonElement
      | null;
    let i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 && fromTarget) i = list.indexOf(fromTarget);
    const cur = list[i] || fromTarget;
    const sub = cur?.dataset.submenu as 'lists' | 'align' | undefined;
    if (e.key === 'ArrowRight' && sub) {
      e.preventDefault();
      if (cur && document.activeElement !== cur) cur.focus({ preventScroll: true });
      openFlyout(sub, true);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      if (!n) return;
      const next = list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n];
      next?.focus();
      // Arrow keys alone do not open flyouts (Cheaky: hover + ArrowRight only).
      if (flyout) setFlyout(null);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
      if (flyout) setFlyout(null);
    }
  };

  const rows = buildRows(active);
  const itemClass =
    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#1C1C1C] hover:bg-[#EEF4FA] focus:bg-[#EEF4FA] focus:outline-none focus-visible:bg-[#EEF4FA] focus-visible:shadow-[inset_3px_0_0_#1565A3]';

  const renderFlyout = () => {
    if (!flyout || !open) return null;
    const anchor = menuRef.current?.querySelector<HTMLElement>(`button[data-submenu="${flyout}"]`);
    const ar = anchor?.getBoundingClientRect();
    const mr = menuRef.current?.getBoundingClientRect();
    const top = ar?.top ?? pos?.top ?? 0;
    const left = (mr?.right ?? 0) + 2;
    const items =
      flyout === 'lists'
        ? BULLET_OPTIONS.map((opt) => ({
            key: opt.mark,
            label: opt.label,
            glyph: opt.mark,
            checked: active.listMark === opt.mark,
            onSelect: () => run({ bullet: opt.mark }),
          }))
        : ALIGN_OPTIONS.map((opt) => ({
            key: opt.id,
            label: opt.label,
            glyph: opt.glyph,
            checked: active.align === opt.id,
            onSelect: () => run(opt.id),
          }));
    return (
      <div
        ref={flyRef}
        role="menu"
        aria-label={flyout === 'lists' ? 'Lists' : 'Align'}
        data-testid={`format-${flyout}-flyout`}
        className="fixed z-[80] min-w-[200px] rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        style={{ top, left }}
        onKeyDown={onMenuKey}
        onMouseEnter={() => {
          if (hoverTimer.current) clearTimeout(hoverTimer.current);
        }}
        onMouseLeave={() => {
          hoverTimer.current = setTimeout(() => setFlyout(null), 150);
        }}
      >
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            role="menuitemcheckbox"
            aria-checked={it.checked}
            className={itemClass}
            onClick={it.onSelect}
          >
            <span aria-hidden className="w-3.5 shrink-0 text-[12px] font-bold text-[#1565A3]">
              {it.checked ? '✓' : ''}
            </span>
            <span aria-hidden className="w-[18px] shrink-0 text-center font-bold text-[#1C1C1C]">
              {it.glyph}
            </span>
            <span className="flex-1 min-w-0">{it.label}</span>
          </button>
        ))}
      </div>
    );
  };

  let gi = 0;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid="format-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Format"
        className={`inline-flex items-center gap-1 rounded border font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2 ${
          compact ? 'h-6 px-1.5 text-[10px]' : 'h-7 px-2 text-[11px]'
        } ${
          open
            ? 'border-[#1565A3] bg-[#EEF4FA] text-[#1565A3] ring-2 ring-[#1565A3] ring-offset-2'
            : 'border-gray-300 bg-white text-[#1565A3] hover:border-[#1565A3]'
        }`}
        onMouseDown={(e) => {
          e.preventDefault();
          onRemember();
        }}
        onClick={() => {
          onRemember();
          setOpen((v) => {
            if (v) setFlyout(null);
            return !v;
          });
        }}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !open) {
            e.preventDefault();
            onRemember();
            setOpen(true);
          }
        }}
      >
        Format
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" className={open ? 'rotate-180' : undefined}>
          <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Format"
          data-testid="format-menu"
          onKeyDown={onMenuKey}
          className="fixed z-[70] w-[268px] rounded-md border border-gray-200 bg-white py-1 shadow-lg text-[12px] text-[#1C1C1C]"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
        >
          {rows.map((row, k) => {
            if (row.kind === 'header') {
              gi += 1;
              const hid = `${groupId}-h${gi}`;
              return (
                <div
                  key={k}
                  id={hid}
                  role="presentation"
                  className="px-3 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] select-none"
                >
                  {row.label}
                </div>
              );
            }
            if (row.kind === 'sep') {
              return <div key={k} role="separator" className="my-1 border-t border-gray-200" />;
            }
            if (row.kind === 'submenu') {
              return (
                <button
                  key={k}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={flyout === row.submenu}
                  data-format-row=""
                  data-submenu={row.submenu}
                  className={`${itemClass} ${flyout === row.submenu ? 'bg-[#EEF4FA] shadow-[inset_3px_0_0_#1565A3]' : ''}`}
                  onMouseEnter={() => {
                    if (hoverTimer.current) clearTimeout(hoverTimer.current);
                    openFlyout(row.submenu!);
                  }}
                  onMouseOver={() => {
                    if (hoverTimer.current) clearTimeout(hoverTimer.current);
                    openFlyout(row.submenu!);
                  }}
                  onMouseLeave={() => {
                    hoverTimer.current = setTimeout(() => setFlyout(null), 200);
                  }}
                  onClick={() => openFlyout(row.submenu!, true)}
                >
                  <span aria-hidden className="w-3.5 shrink-0" />
                  <span aria-hidden className="w-[18px] shrink-0 text-center font-bold">
                    {row.glyph}
                  </span>
                  <span className="flex-1 min-w-0">{row.label}</span>
                  <span aria-hidden className="pl-3 text-[11px] text-[#6B7280]">
                    ▸
                  </span>
                </button>
              );
            }
            const isCheck = row.kind === 'check';
            return (
              <button
                key={k}
                type="button"
                role={isCheck ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={isCheck ? !!row.checked : undefined}
                data-format-row=""
                data-format-id={row.id}
                className={itemClass}
                onClick={() => run(row.id as FormatAction)}
              >
                <span aria-hidden className="w-3.5 shrink-0 text-[12px] font-bold text-[#1565A3]">
                  {isCheck && row.checked ? '✓' : ''}
                </span>
                <span aria-hidden className="w-[18px] shrink-0 text-center font-bold text-[#1C1C1C]">
                  {row.glyph}
                </span>
                <span className="flex-1 min-w-0">{row.label}</span>
                {row.shortcut ? (
                  <span className="ml-4 shrink-0 font-mono text-[11px] text-[#4A4A4A] whitespace-nowrap">
                    {row.shortcut}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
      {renderFlyout()}
    </>
  );
}
