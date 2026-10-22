'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { fieldScriptAt, SCRIPT_TITLE, scriptForKey, toggleFieldScript, type RichScript } from '@/lib/om-rich-text';
import { OM_TOGGLE_IDLE, OM_TOGGLE_PRESSED } from './om-toggle-style';

/** Tooltip of a table's x₂ / x² while they are disabled (no cell or title of that table clicked yet). */
export const SCRIPT_CELL_HINT = 'Select text in a cell or the title of this table first.';

/** The x₂ / x² button face: an x with a small lowered or raised 2. */
export function ScriptGlyph({ kind }: { kind: RichScript }) {
  return (
    <span aria-hidden="true" className="font-serif italic leading-none">
      x
      <span
        className="not-italic font-sans"
        style={{ fontSize: '70%', position: 'relative', ...(kind === 'sub' ? { bottom: '-0.35em' } : { top: '-0.5em' }) }}
      >
        2
      </span>
    </span>
  );
}

type Field = HTMLInputElement | HTMLTextAreaElement;

/** Writes a field's new text the way typing does, so the field's own onChange saves it. */
export function typeIntoField(el: Field, text: string, start: number, end: number) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  el.setSelectionRange(start, end);
}

/** x₂ / x² on a field's selection (or caret). */
export function toggleScriptInField(el: Field, kind: RichScript) {
  const next = toggleFieldScript(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, kind);
  typeIntoField(el, next.text, next.start, next.end);
}

/** x₂ / x² buttons for one plain text field (a figure caption), with its Ctrl+, / Ctrl+. shortcut. */
export function FieldScriptButtons({ fieldRef }: { fieldRef: RefObject<Field | null> }) {
  const [on, setOn] = useState<RichScript | null>(null);
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const read = () => setOn(fieldScriptAt(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0));
    const off = () => setOn(null);
    const key = (e: Event) => {
      const kind = scriptForKey(e as KeyboardEvent);
      if (!kind) return;
      e.preventDefault();
      toggleScriptInField(el, kind);
      read();
    };
    const events = ['select', 'keyup', 'mouseup', 'focus', 'input'] as const;
    events.forEach((name) => el.addEventListener(name, read));
    el.addEventListener('blur', off);
    el.addEventListener('keydown', key);
    return () => {
      events.forEach((name) => el.removeEventListener(name, read));
      el.removeEventListener('blur', off);
      el.removeEventListener('keydown', key);
    };
  }, [fieldRef]);
  return (
    <span className="inline-flex items-center gap-1">
      {(['sub', 'sup'] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          data-field-script={kind}
          aria-pressed={on === kind}
          aria-label={kind === 'sub' ? 'Subscript' : 'Superscript'}
          title={SCRIPT_TITLE[kind]}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = fieldRef.current;
            if (!el) return;
            toggleScriptInField(el, kind);
            setOn(fieldScriptAt(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0));
          }}
          className={`inline-flex items-center justify-center h-6 w-6 text-[10px] rounded border ${
            on === kind ? OM_TOGGLE_PRESSED : OM_TOGGLE_IDLE
          }`}
        >
          <ScriptGlyph kind={kind} />
        </button>
      ))}
    </span>
  );
}

/** A one-line text field (figure caption) with its x₂ / x² buttons beside it. */
export function ScriptTextInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span className="flex items-center gap-1">
      <input
        ref={ref}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={className}
      />
      <FieldScriptButtons fieldRef={ref} />
    </span>
  );
}
