'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeHex } from '@/lib/om-rich-text';
import { contrastLabel, isLowContrast, TEXT_PALETTES, type TextPaletteBrand } from '@/lib/om-text-palette';

export const CELL_TOO_LIGHT = 'Too light for table text';
export const CELL_BW_NOTE = 'Colors print as gray in black and white. Use bold for anything that must stand out.';
export const LOW_CONTRAST_NOTE = 'Hard to read on screen and in print.';

/**
 * The focus ring for the picker's rows, drawn from React state (`data-focus-ring`), not :focus-visible:
 * focus moves to the first swatch by script when the picker opens, and after a mouse press Chrome
 * doesn't treat that as visible focus (WCAG 2.4.7).
 */
const RING = 'bg-[#EEF4FA] shadow-[inset_0_0_0_2px_#1565A3]';

/**
 * VERT's font colour picker as a popover: the brand swatches (named), the colour field, R G B with
 * Enter, HEX, and "Default (ink)", which removes the colour mark and never writes a hex. Fixed under
 * `anchor`, flipped up or left to stay on screen. Focus starts on the first swatch; the arrow keys
 * move between swatches. Esc closes with no change. From a table cell (`context: 'cell'`) the swatches
 * that fail AA for text are shown but off, and a black-and-white print note sits at the bottom.
 */
export function OmTextColorPicker({
  anchor,
  brand,
  context,
  current,
  onApply,
  onClose,
}: {
  anchor: HTMLElement;
  brand: TextPaletteBrand;
  context: 'cell' | 'body';
  current: string | null | undefined;
  onApply: (hex: string | null) => void;
  /** `refocus` is false when a press outside closed it (focus goes where the press went). */
  onClose: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const swatches = TEXT_PALETTES[brand];
  // Ink, the first swatch of every palette.
  const start = normalizeHex(current || '') || swatches[0].hex;
  const [hexText, setHexText] = useState(start);
  const draft = normalizeHex(hexText);
  const rgb = (draft || start).slice(1).match(/../g)!.map((h) => parseInt(h, 16));
  const cell = context === 'cell';
  // The row that has focus: a swatch index, 'default' for Default (ink), or null.
  const [focused, setFocused] = useState<number | 'default' | null>(null);
  const ringProps = (key: number | 'default') => ({
    onFocus: () => setFocused(key),
    onBlur: () => setFocused((f) => (f === key ? null : f)),
    'data-focus-ring': focused === key ? '' : undefined,
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = anchor.getBoundingClientRect();
    const m = el.getBoundingClientRect();
    const left = Math.max(4, Math.min(a.left, window.innerWidth - m.width - 4));
    const below = a.bottom + 2;
    const top = below + m.height > window.innerHeight - 4 ? Math.max(4, a.top - m.height - 2) : below;
    setPos({ top, left });
    el.querySelector<HTMLButtonElement>('[data-swatch]')?.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);

  const apply = (hex: string | null) => {
    if (hex !== null && !normalizeHex(hex)) return;
    onApply(hex === null ? null : normalizeHex(hex));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
      return;
    }
    const all = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[data-swatch]') || [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (step) {
      e.preventDefault();
      all[(i + step + all.length) % all.length].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      all[e.key === 'Home' ? 0 : all.length - 1].focus();
    }
  };

  const setChannel = (n: number, v: string) => {
    const next = [...rgb];
    next[n] = Math.max(0, Math.min(255, parseInt(v, 10) || 0));
    setHexText('#' + next.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase());
  };
  const enterApplies = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      apply(draft);
    }
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Text color"
      data-om-color-picker=""
      onKeyDown={onKey}
      className="fixed z-[70] w-[236px] rounded-md border border-[#E5E7EB] bg-white py-1 text-[12px] text-[#1C1C1C] shadow-[0_4px_12px_rgba(0,0,0,0.12)]"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
    >
      <div role="group" aria-label="Brand colors">
        {swatches.map((s, n) => {
          const low = isLowContrast(s.hex);
          const off = cell && low;
          return (
            <button
              key={s.hex}
              type="button"
              data-swatch=""
              aria-label={s.name}
              aria-disabled={off ? true : undefined}
              aria-pressed={!!current && normalizeHex(current) === s.hex}
              title={off ? CELL_TOO_LIGHT : `${s.name} ${s.hex}`}
              {...ringProps(n)}
              onClick={() => {
                if (!off) apply(s.hex);
              }}
              className={`flex w-full min-h-[28px] items-center gap-2 px-3 text-left hover:bg-[#F2F2F2] focus:outline-none focus-visible:bg-[#EEF4FA] focus-visible:shadow-[inset_0_0_0_2px_#1565A3] ${
                focused === n ? RING : ''
              } ${off ? 'cursor-not-allowed text-[#9CA3AF]' : ''}`}
            >
              <span aria-hidden className={`h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10 ${off ? 'opacity-50' : ''}`} style={{ backgroundColor: s.hex }} />
              <span className="flex-1">{s.name}</span>
              {off ? (
                <span className="text-[11px] text-[#6B7280]">{CELL_TOO_LIGHT}</span>
              ) : low ? (
                <span className="text-[11px] text-[#6B7280]">low contrast</span>
              ) : (
                <span aria-hidden className="text-[11px] text-[#6B7280]">{s.hex}</span>
              )}
            </button>
          );
        })}
      </div>
      <div role="separator" className="my-1 border-t border-[#E5E7EB]" />
      <div className="space-y-1.5 px-3 py-1">
        <label className="flex items-center gap-2">
          <span className="w-9 text-[11px] text-[#4A4A4A]">Color</span>
          <input
            type="color"
            aria-label="Color field"
            value={draft || start}
            onChange={(e) => setHexText(e.currentTarget.value.toUpperCase())}
            className="h-6 w-full cursor-pointer border border-[#D1D5DB] bg-white p-0"
          />
        </label>
        <div className="flex items-center gap-1">
          {(['R', 'G', 'B'] as const).map((c, n) => (
            <label key={c} className="flex items-center gap-0.5">
              <span className="text-[11px] text-[#4A4A4A]">{c}</span>
              <input
                type="number"
                min={0}
                max={255}
                aria-label={c === 'R' ? 'Red' : c === 'G' ? 'Green' : 'Blue'}
                value={rgb[n]}
                onChange={(e) => setChannel(n, e.currentTarget.value)}
                onKeyDown={enterApplies}
                className="w-[42px] border border-[#D1D5DB] px-1 py-0.5 text-[11px]"
              />
            </label>
          ))}
          <button
            type="button"
            onClick={() => apply(draft)}
            className="ml-auto rounded border border-[#D1D5DB] px-2 py-0.5 text-[11px] hover:bg-[#EEF4FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]"
          >
            Enter
          </button>
        </div>
        <label className="flex items-center gap-2">
          <span className="w-9 text-[11px] text-[#4A4A4A]">HEX</span>
          <input
            type="text"
            aria-label="HEX"
            value={hexText}
            onChange={(e) => setHexText(e.currentTarget.value)}
            onKeyDown={enterApplies}
            spellCheck={false}
            className="w-full border border-[#D1D5DB] px-1 py-0.5 font-mono text-[11px]"
          />
        </label>
        {draft && isLowContrast(draft) ? (
          <div role="status" data-low-contrast="" className="text-[11px] text-[#9A4A00]">
            <span aria-hidden>⚠ </span>
            Low contrast ({contrastLabel(draft)}). {LOW_CONTRAST_NOTE}
          </div>
        ) : null}
      </div>
      <div role="separator" className="my-1 border-t border-[#E5E7EB]" />
      <button
        type="button"
        onClick={() => apply(null)}
        aria-pressed={!current}
        {...ringProps('default')}
        className={`flex w-full min-h-[28px] items-center gap-2 px-3 text-left hover:bg-[#F2F2F2] focus:outline-none focus-visible:bg-[#EEF4FA] focus-visible:shadow-[inset_0_0_0_2px_#1565A3] ${
          focused === 'default' ? RING : ''
        }`}
      >
        <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full border border-[#4A4A4A]" />
        Default (ink)
      </button>
      {cell ? <p className="select-none px-3 pb-1 pt-1 text-[11px] leading-snug text-[#6B7280]">{CELL_BW_NOTE}</p> : null}
    </div>
  );
}
