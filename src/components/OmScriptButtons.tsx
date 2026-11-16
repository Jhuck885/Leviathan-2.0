'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { fieldScriptAt, scriptForKey, toggleFieldScript, type RichScript } from '@/lib/om-rich-text';
import { insertSymbolText } from '@/lib/om-symbols';
import { FormatMenu, type FormatAction, type FormatActive } from './FormatMenu';

type Field = HTMLInputElement | HTMLTextAreaElement;

/** Writes a field's new text the way typing does, so the field's own onChange saves it. */
export function typeIntoField(el: Field, text: string, start: number, end: number) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  el.setSelectionRange(start, end);
}

/** Subscript or superscript on a field's selection (or caret). */
export function toggleScriptInField(el: Field, kind: RichScript) {
  const next = toggleFieldScript(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, kind);
  typeIntoField(el, next.text, next.start, next.end);
}

const idleActive = (): FormatActive => ({
  bold: false,
  italic: false,
  underline: false,
  sub: false,
  sup: false,
  listMark: null,
  align: 'left',
});

/** A one-line text field (figure caption) with compact Format (Text style + Symbols) beside it. */
export function ScriptTextInput({
  value,
  onChange,
  placeholder,
  className,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className: string;
  ariaLabel?: string;
}) {
  const ref = useRef<Field | null>(null);
  const selRef = useRef<{ start: number; end: number } | null>(null);
  const [on, setOn] = useState<RichScript | null>(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      selRef.current = { start, end };
      setOn(fieldScriptAt(el.value, start, end));
    };
    const key = (e: Event) => {
      const kind = scriptForKey(e as KeyboardEvent);
      if (!kind) return;
      e.preventDefault();
      toggleScriptInField(el, kind);
      read();
    };
    const events = ['select', 'keyup', 'mouseup', 'focus', 'input'] as const;
    events.forEach((name) => el.addEventListener(name, read));
    el.addEventListener('keydown', key);
    return () => {
      events.forEach((name) => el.removeEventListener(name, read));
      el.removeEventListener('keydown', key);
    };
  }, []);

  const applyAtSel = (fn: (el: Field, start: number, end: number) => void) => {
    const el = ref.current;
    if (!el) return;
    const snap = selRef.current;
    const start = snap?.start ?? el.selectionStart ?? el.value.length;
    const end = snap?.end ?? el.selectionEnd ?? start;
    el.focus();
    el.setSelectionRange(start, end);
    fn(el, start, end);
    selRef.current = { start: el.selectionStart ?? start, end: el.selectionEnd ?? end };
    setOn(fieldScriptAt(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0));
  };

  return (
    <span
      className="flex items-center gap-1"
      onFocus={(e) => {
        // Arm only when the caption/title field itself is focused — not when Format is opened from a cold start.
        const t = e.target as HTMLElement;
        if (t === ref.current || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') setArmed(true);
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (to && e.currentTarget.contains(to)) return;
        setArmed(false);
      }}
    >
      <input
        ref={ref as RefObject<HTMLInputElement | null>}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={className}
      />
      <FormatMenu
        compact
        mode="script-symbols"
        disabledReason={armed ? null : 'Click in the text first'}
        active={{ ...idleActive(), sub: on === 'sub', sup: on === 'sup' }}
        onRemember={() => {
          const el = ref.current;
          if (!el) return;
          selRef.current = {
            start: el.selectionStart ?? el.value.length,
            end: el.selectionEnd ?? el.value.length,
          };
        }}
        onDismiss={() => {
          const el = ref.current;
          if (!el) return;
          el.focus();
          const snap = selRef.current;
          if (snap) el.setSelectionRange(snap.start, snap.end);
        }}
        onAction={(action: FormatAction) => {
          if (action === 'sub' || action === 'sup') {
            applyAtSel((el, start, end) => {
              const next = toggleFieldScript(el.value, start, end, action);
              typeIntoField(el, next.text, next.start, next.end);
            });
            return;
          }
          if (typeof action === 'object' && 'symbol' in action) {
            applyAtSel((el, start, end) => {
              const next = insertSymbolText(el.value, start, end, action.symbol);
              typeIntoField(el, next.text, next.caret, next.caret);
            });
          }
        }}
      />
    </span>
  );
}
