'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { BULLET_OPTIONS } from '@/lib/om-rich-text';
import { OM_SYMBOL_GROUPS, OM_SYMBOLS } from '@/lib/om-symbols';
import {
  FORMAT_FLYOUT_CLOSE_MS,
  FORMAT_FLYOUT_OPEN_MS,
  formatFlyoutScrolledToEnd,
  placeFormatFlyout,
  placeFormatMenu,
  type FlyoutPlacement,
  pointerInFlyoutSafeTriangle,
  stickyChromeCeiling,
} from '@/lib/format-menu-placement';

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
  | { bullet: string }
  | { symbol: string };

/** full: body/title editors. script-symbols: table cells/titles and captions (Sub/Sup + Symbols). symbols-only: Attachment Index / TOC (Symbols only). */
export type FormatMenuMode = 'full' | 'script-symbols' | 'symbols-only';

type FlyoutId = 'lists' | 'align' | 'symbols';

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
      submenu?: FlyoutId;
    };

const ALIGN_OPTIONS: { id: FormatAlign; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
  { id: 'justify', label: 'Justify' },
];

/** One consistent line-style set for Align (no emoji/arrow mix). */
function AlignGlyph({ align }: { align: FormatAlign }) {
  const lines: [number, number][] =
    align === 'left'
      ? [
          [2, 12],
          [2, 8],
          [2, 10],
        ]
      : align === 'center'
        ? [
            [2, 12],
            [4, 8],
            [3, 10],
          ]
        : align === 'right'
          ? [
              [2, 12],
              [6, 8],
              [4, 10],
            ]
          : [
              [2, 12],
              [2, 12],
              [2, 12],
            ];
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" className="text-[#1C1C1C]">
      {lines.map(([x, w], i) => (
        <rect key={i} x={x} y={3 + i * 4} width={w} height="1.75" rx="0.5" fill="currentColor" />
      ))}
    </svg>
  );
}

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

function scriptRows(active: FormatActive): Row[] {
  return [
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
  ];
}

function symbolsRow(): Row {
  return { kind: 'submenu', id: 'symbols', label: 'Symbols', glyph: '\u00B0', submenu: 'symbols' };
}

function buildRows(active: FormatActive, mode: FormatMenuMode): Row[] {
  if (mode === 'symbols-only') return [symbolsRow()];
  if (mode === 'script-symbols') {
    return [{ kind: 'header', label: 'Text style' }, ...scriptRows(active), { kind: 'sep' }, symbolsRow()];
  }
  return [
    { kind: 'header', label: 'Text style' },
    { kind: 'check', id: 'bold', label: 'Bold', glyph: 'B', shortcut: 'Ctrl+B', checked: active.bold },
    {
      kind: 'check',
      id: 'underline',
      label: 'Underline',
      glyph: <span className="underline underline-offset-2">U</span>,
      shortcut: 'Ctrl+U',
      checked: active.underline,
    },
    {
      kind: 'check',
      id: 'italic',
      label: 'Italic',
      glyph: <span className="italic font-semibold">I</span>,
      shortcut: 'Ctrl+I',
      checked: active.italic,
    },
    ...scriptRows(active),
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
    { kind: 'submenu', id: 'lists', label: 'Lists', glyph: '\u2022', submenu: 'lists' },
    { kind: 'sep' },
    { kind: 'header', label: 'Indent' },
    { kind: 'action', id: 'indent', label: 'Indent', glyph: '⇥', shortcut: 'Tab' },
    { kind: 'action', id: 'outdent', label: 'Outdent', glyph: '⇤', shortcut: 'Shift+Tab' },
    { kind: 'sep' },
    { kind: 'header', label: 'Size' },
    { kind: 'action', id: 'smaller', label: 'Smaller', glyph: 'A−' },
    { kind: 'action', id: 'larger', label: 'Larger', glyph: 'A+' },
    { kind: 'sep' },
    { kind: 'submenu', id: 'align', label: 'Align', glyph: <AlignGlyph align="justify" />, submenu: 'align' },
    { kind: 'sep' },
    symbolsRow(),
  ];
}

function focusRow(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus({ preventScroll: true });
  // jsdom has no scrollIntoView; real browsers scroll the focused row into a capped menu.
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
}

/**
 * Format ▾ — TableMenu-style panel that replaces the native Format `<select>`.
 * Lists, Align, and Symbols open as flyouts on hover-intent and ArrowRight / Enter / Space;
 * ArrowLeft / Escape close one level.
 */
function isFocusableControl(node: EventTarget | null): boolean {
  const el = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
  if (!el) return false;
  return !!el.closest(
    'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
  );
}

function rowDisabled(mode: FormatMenuMode, reason: string | null, row: Row): boolean {
  if (!reason) return false;
  if (row.kind === 'header' || row.kind === 'sep') return false;
  if (mode === 'full') return row.submenu === 'symbols';
  return true;
}

export function FormatMenu({
  active,
  onRemember,
  onAction,
  onDismiss,
  compact = false,
  mode = 'full',
  disabledReason = null,
}: {
  active: FormatActive;
  onRemember: () => void;
  onAction: (action: FormatAction) => void;
  /** Outside-click dismiss: return focus to the editor unless the click hit another focusable. */
  onDismiss?: () => void;
  compact?: boolean;
  mode?: FormatMenuMode;
  /** When set, applicable items stay focusable, show this reason, and do nothing. */
  disabledReason?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [flyout, setFlyout] = useState<FlyoutId | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number; side: 'below' | 'above' } | null>(
    null
  );
  const [flyPos, setFlyPos] = useState<FlyoutPlacement | null>(null);
  const [capped, setCapped] = useState(false);
  const [flyCapped, setFlyCapped] = useState(false);
  const [flyAtEnd, setFlyAtEnd] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<FlyoutId | null>(null);
  const flyPosRef = useRef(flyPos);
  const groupId = useId();
  const menuId = `${groupId}-menu`;
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOpenRef = useRef<FlyoutId | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const leaveOriginRef = useRef<{ x: number; y: number } | null>(null);
  const focusFirstRef = useRef(false);
  const wasOpen = useRef(false);
  const frozenActive = useRef(active);

  flyoutRef.current = flyout;
  flyPosRef.current = flyPos;
  if (open && !wasOpen.current) frozenActive.current = active;
  if (!open) frozenActive.current = active;
  wasOpen.current = open;

  const clearOpen = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    pendingOpenRef.current = null;
  };
  const clearClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  // Stable: only touches refs + setState, so the dismiss effect can list it
  // without re-binding (and without closing/reopening) on every render.
  const close = useCallback((refocusBtn: boolean) => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    pendingOpenRef.current = null;
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setFlyout(null);
    setOpen(false);
    setPos(null);
    setFlyPos(null);
    setCapped(false);
    setFlyCapped(false);
    setFlyAtEnd(false);
    if (refocusBtn) btnRef.current?.focus();
  }, []);

  const run = (action: FormatAction) => {
    close(false);
    onAction(action);
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    menuRef.current.style.maxHeight = 'none';
    const natural = menuRef.current.scrollHeight;
    const width = menuRef.current.offsetWidth || 268;
    const placed = placeFormatMenu({
      trigger: { top: b.top, bottom: b.bottom, left: b.left, width: b.width },
      menuSize: { width, height: natural },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      ceiling: stickyChromeCeiling(),
    });
    setPos(placed);
    setCapped(natural > placed.maxHeight);
    menuRef.current.style.maxHeight = `${placed.maxHeight}px`;
    const first = menuRef.current.querySelector<HTMLButtonElement>('button:not([disabled])');
    focusRow(first);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t) || flyRef.current?.contains(t)) {
        return;
      }
      const hitFocusable = isFocusableControl(e.target);
      close(false);
      // Outside click: return focus to the editor unless the click landed on another focusable.
      if (!hitFocusable) onDismiss?.();
    };
    const onResize = () => close(false);
    // Scroll events do not bubble; capture on document so nested overflow ancestors close us.
    // Ignore scrolls inside the menu / flyout themselves (capped menu must stay open while scrolling).
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t === menuRef.current || t === flyRef.current) return;
      if (t instanceof Node && (menuRef.current?.contains(t) || flyRef.current?.contains(t))) return;
      close(false);
    };
    const onMove = (e: MouseEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY };
      const which = flyoutRef.current;
      const placed = flyPosRef.current;
      const origin = leaveOriginRef.current;
      if (!which || !placed || !origin || !flyRef.current) return;
      const fr = flyRef.current.getBoundingClientRect();
      if (pointerInFlyoutSafeTriangle(pointerRef.current, origin, fr, placed.side)) {
        clearClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('mousemove', onMove);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('mousemove', onMove);
    };
  }, [open, onDismiss, close]);

  useEffect(
    () => () => {
      clearOpen();
      clearClose();
    },
    []
  );

  const focusableMain = () =>
    [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[data-format-row]') || [])];

  const openFlyout = (which: FlyoutId, focusFirst = false) => {
    clearOpen();
    clearClose();
    leaveOriginRef.current = null;
    focusFirstRef.current = focusFirst;
    setFlyout((prev) => {
      if (prev === which && focusFirst) {
        queueMicrotask(() => {
          focusRow(flyRef.current?.querySelector<HTMLButtonElement>('button'));
          focusFirstRef.current = false;
        });
      }
      return which;
    });
  };

  const inSafeTriangle = () => {
    const which = flyoutRef.current;
    const placed = flyPosRef.current;
    const origin = leaveOriginRef.current;
    if (!which || !placed || !origin || !flyRef.current) return false;
    const fr = flyRef.current.getBoundingClientRect();
    return pointerInFlyoutSafeTriangle(pointerRef.current, origin, fr, placed.side);
  };

  const scheduleOpen = (which: FlyoutId) => {
    if (flyoutRef.current && flyoutRef.current !== which && inSafeTriangle()) return;
    clearClose();
    if (flyoutRef.current === which) return;
    if (pendingOpenRef.current === which && openTimer.current) return;
    clearOpen();
    pendingOpenRef.current = which;
    openTimer.current = setTimeout(() => {
      pendingOpenRef.current = null;
      openFlyout(which);
    }, FORMAT_FLYOUT_OPEN_MS);
  };

  const scheduleClose = () => {
    clearOpen();
    clearClose();
    leaveOriginRef.current = { ...pointerRef.current };
    closeTimer.current = setTimeout(() => setFlyout(null), FORMAT_FLYOUT_CLOSE_MS);
  };

  useLayoutEffect(() => {
    if (!flyout || !open || !flyRef.current || !menuRef.current) {
      setFlyPos(null);
      setFlyCapped(false);
      setFlyAtEnd(false);
      return;
    }
    const anchor = menuRef.current.querySelector<HTMLElement>(`button[data-submenu="${flyout}"]`);
    if (!anchor) return;
    flyRef.current.style.maxHeight = 'none';
    const natural = flyRef.current.scrollHeight;
    const width = flyRef.current.offsetWidth || 200;
    const ar = anchor.getBoundingClientRect();
    const placed = placeFormatFlyout({
      anchor: { top: ar.top, bottom: ar.bottom, left: ar.left, right: ar.right },
      menuSize: { width, height: natural },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      ceiling: stickyChromeCeiling(),
    });
    setFlyPos(placed);
    const capped = placed.maxHeight != null;
    setFlyCapped(capped);
    // Only constrain when capped. Applying maxHeight=scrollHeight clips the
    // 2px border (border-box) and would show a hairline scrollbar.
    flyRef.current.style.maxHeight = capped ? `${placed.maxHeight}px` : '';
    setFlyAtEnd(capped && formatFlyoutScrolledToEnd(flyRef.current));
    if (focusFirstRef.current) {
      focusFirstRef.current = false;
      focusRow(flyRef.current.querySelector<HTMLButtonElement>('button'));
    }
  }, [flyout, open]);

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
        focusRow(parent);
      } else {
        close(true);
      }
      return;
    }
    if (e.key === 'ArrowLeft' && flyout) {
      e.preventDefault();
      setFlyout(null);
      focusRow(
        menuRef.current?.querySelector<HTMLButtonElement>(`button[data-submenu="${flyout}"]`)
      );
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
        if (!n) return;
        focusRow(list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]);
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        focusRow(list[e.key === 'Home' ? 0 : list.length - 1]);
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
    const sub = cur?.dataset.submenu as FlyoutId | undefined;
    const blocked = cur?.getAttribute('aria-disabled') === 'true';
    if (sub && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') && !blocked) {
      e.preventDefault();
      if (cur && document.activeElement !== cur) focusRow(cur);
      openFlyout(sub, true);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      if (!n) return;
      focusRow(list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]);
      if (flyout) setFlyout(null);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      focusRow(list[e.key === 'Home' ? 0 : list.length - 1]);
      if (flyout) setFlyout(null);
    }
  };

  const rows = buildRows(open ? frozenActive.current : active, mode);
  const itemClass =
    'flex w-full min-h-[24px] items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#1C1C1C] hover:bg-[#EEF4FA] focus:bg-[#EEF4FA] focus:outline-none focus-visible:bg-[#EEF4FA] focus-visible:shadow-[inset_3px_0_0_#1565A3]';
  const disabledClass = 'cursor-not-allowed text-gray-400 hover:bg-transparent focus:bg-transparent focus-visible:bg-transparent focus-visible:shadow-[inset_3px_0_0_#9CA3AF]';

  const renderFlyout = () => {
    if (!flyout || !open) return null;
    if (flyout === 'symbols') {
      return (
        <div
          ref={flyRef}
          role="menu"
          aria-label="Symbols"
          data-testid="format-symbols-flyout"
          data-placement={flyPos?.side}
          className={`fixed z-[80] min-w-[200px] rounded-md border border-gray-200 bg-white py-1 shadow-lg${
            flyCapped ? ' overflow-y-auto [scrollbar-width:thin]' : ''
          }`}
          style={{
            top: flyPos?.top ?? -9999,
            left: flyPos?.left ?? -9999,
            ...(flyCapped && flyPos?.maxHeight != null ? { maxHeight: flyPos.maxHeight } : {}),
          }}
          data-capped={flyCapped ? 'true' : undefined}
          onKeyDown={onMenuKey}
          onScroll={(e) => setFlyAtEnd(formatFlyoutScrolledToEnd(e.currentTarget))}
          onMouseEnter={() => {
            clearClose();
            leaveOriginRef.current = null;
          }}
          onMouseLeave={scheduleClose}
        >
          {OM_SYMBOL_GROUPS.map((group) => {
            const hid = `${groupId}-sym-${group.id}`;
            return (
              <div key={group.id} role="group" aria-labelledby={hid}>
                <div
                  id={hid}
                  role="presentation"
                  className="px-3 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] select-none"
                >
                  {group.label}
                </div>
                {OM_SYMBOLS.filter((s) => s.category === group.id).map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    role="menuitem"
                    aria-label={s.name}
                    className={itemClass}
                    onClick={() => run({ symbol: s.value })}
                  >
                    <span aria-hidden className="w-3.5 shrink-0" />
                    <span aria-hidden className="w-[18px] shrink-0 text-center font-bold text-[#1C1C1C]">
                      {s.value}
                    </span>
                    <span className="flex-1 min-w-0">{s.name}</span>
                  </button>
                ))}
              </div>
            );
          })}
          {flyCapped && !flyAtEnd ? (
            <div
              aria-hidden
              data-testid="format-flyout-scroll-hint"
              className="pointer-events-none sticky bottom-0 -mb-1 h-6 bg-gradient-to-t from-white via-white/90 to-transparent"
            />
          ) : null}
        </div>
      );
    }
    const items =
      flyout === 'lists'
        ? BULLET_OPTIONS.map((opt) => ({
            key: opt.mark,
            label: opt.label,
            // Designer: Bullet glyph is • (U+2022).
            glyph: (opt.label === 'Bullet' ? '\u2022' : opt.mark) as ReactNode,
            checked: frozenActive.current.listMark === opt.mark,
            onSelect: () => run({ bullet: opt.mark }),
          }))
        : ALIGN_OPTIONS.map((opt) => ({
            key: opt.id,
            label: opt.label,
            glyph: (<AlignGlyph align={opt.id} />) as ReactNode,
            checked: frozenActive.current.align === opt.id,
            onSelect: () => run(opt.id),
          }));
    return (
      <div
        ref={flyRef}
        role="menu"
        aria-label={flyout === 'lists' ? 'Lists' : 'Align'}
        data-testid={`format-${flyout}-flyout`}
        data-placement={flyPos?.side}
        className={`fixed z-[80] min-w-[200px] rounded-md border border-gray-200 bg-white py-1 shadow-lg${
          flyCapped ? ' overflow-y-auto [scrollbar-width:thin]' : ''
        }`}
        style={{
          top: flyPos?.top ?? -9999,
          left: flyPos?.left ?? -9999,
          ...(flyCapped && flyPos?.maxHeight != null ? { maxHeight: flyPos.maxHeight } : {}),
        }}
        data-capped={flyCapped ? 'true' : undefined}
        onKeyDown={onMenuKey}
        onScroll={(e) => setFlyAtEnd(formatFlyoutScrolledToEnd(e.currentTarget))}
        onMouseEnter={() => {
          clearClose();
          leaveOriginRef.current = null;
        }}
        onMouseLeave={scheduleClose}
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
          {flyCapped && !flyAtEnd ? (
            <div
              aria-hidden
              data-testid="format-flyout-scroll-hint"
              className="pointer-events-none sticky bottom-0 -mb-1 h-6 bg-gradient-to-t from-white via-white/90 to-transparent"
            />
          ) : null}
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
          data-placement={pos?.side}
          data-mode={mode}
          onKeyDown={onMenuKey}
          data-capped={capped ? 'true' : undefined}
          className="fixed z-[70] w-[268px] overflow-y-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg text-[12px] text-[#1C1C1C] [scrollbar-width:thin]"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, maxHeight: pos?.maxHeight }}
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
            const off = rowDisabled(mode, disabledReason, row);
            if (row.kind === 'submenu') {
              return (
                <button
                  key={k}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={flyout === row.submenu}
                  aria-disabled={off ? true : undefined}
                  title={off ? disabledReason || undefined : undefined}
                  data-format-row=""
                  data-submenu={row.submenu}
                  className={`${itemClass} ${off ? disabledClass : ''} ${
                    !off && flyout === row.submenu ? 'bg-[#EEF4FA] shadow-[inset_3px_0_0_#1565A3]' : ''
                  }`}
                  onMouseEnter={() => {
                    if (off) return;
                    scheduleOpen(row.submenu!);
                  }}
                  onMouseOver={() => {
                    if (off) return;
                    scheduleOpen(row.submenu!);
                  }}
                  onMouseMove={(e) => {
                    pointerRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onMouseLeave={() => {
                    if (off) return;
                    scheduleClose();
                  }}
                  onClick={() => {
                    if (off) return;
                    if (flyout === row.submenu) setFlyout(null);
                    else openFlyout(row.submenu!, true);
                  }}
                >
                  <span aria-hidden className="w-3.5 shrink-0" />
                  <span aria-hidden className="w-[18px] shrink-0 text-center font-bold">
                    {row.glyph}
                  </span>
                  {off && disabledReason ? (
                    <span className="flex flex-1 min-w-0 flex-col">
                      <span>{row.label}</span>
                      <span className="text-[10px] leading-tight text-gray-500">{disabledReason}</span>
                    </span>
                  ) : (
                    <span className="flex-1 min-w-0">{row.label}</span>
                  )}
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
                aria-disabled={off ? true : undefined}
                title={off ? disabledReason || undefined : undefined}
                data-format-row=""
                data-format-id={row.id}
                className={`${itemClass} ${off ? disabledClass : ''}`}
                onClick={() => {
                  if (off) return;
                  run(row.id as FormatAction);
                }}
              >
                <span aria-hidden className="w-3.5 shrink-0 text-[12px] font-bold text-[#1565A3]">
                  {isCheck && row.checked ? '✓' : ''}
                </span>
                <span aria-hidden className="w-[18px] shrink-0 text-center font-bold text-[#1C1C1C]">
                  {row.glyph}
                </span>
                {off && disabledReason ? (
                  <span className="flex flex-1 min-w-0 flex-col">
                    <span>{row.label}</span>
                    <span className="text-[10px] leading-tight text-gray-500">{disabledReason}</span>
                  </span>
                ) : (
                  <span className="flex-1 min-w-0">{row.label}</span>
                )}
                {row.shortcut && !off ? (
                  <span className="ml-4 shrink-0 font-mono text-[11px] text-[#4A4A4A] whitespace-nowrap">
                    {row.shortcut}
                  </span>
                ) : null}
              </button>
            );
          })}
          {capped ? (
            <div
              aria-hidden
              data-testid="format-menu-scroll-hint"
              className="pointer-events-none sticky bottom-0 -mb-1 h-6 bg-gradient-to-t from-white via-white/90 to-transparent"
            />
          ) : null}
        </div>
      ) : null}
      {renderFlyout()}
    </>
  );
}
