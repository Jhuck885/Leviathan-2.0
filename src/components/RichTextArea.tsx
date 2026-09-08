'use client';

import { useRef, useCallback } from 'react';
import {
  wrapTextareaSelection,
  selectionOffsetsAfterWrap,
  indentTextareaLines,
  indentLevelOf,
  INDENT_UNIT,
  INDENT_PX,
  isSafeHttpUrl,
} from '@/lib/om-rich-text';

type Props = {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  compact?: boolean;
};

function lineAt(value: string, offset: number): { start: number; end: number; text: string } {
  const start = value.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const nl = value.indexOf('\n', offset);
  const end = nl === -1 ? value.length : nl;
  return { start, end, text: value.slice(start, end) };
}

export function RichTextArea({
  value,
  onChange,
  rows = 3,
  placeholder,
  className,
  compact = false,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const singlePara = !value.includes('\n');
  const fieldLevel = indentLevelOf(value);
  const prefixLen = singlePara ? fieldLevel * INDENT_UNIT.length : 0;
  const displayValue = singlePara ? value.slice(prefixLen) : value;

  const applyWrap = useCallback(
    (open: string, close: string) => {
      const el = ref.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const hadSelection = start !== end;
      const nextDisplay = wrapTextareaSelection(el, open, close);
      onChange(singlePara ? INDENT_UNIT.repeat(fieldLevel) + nextDisplay : nextDisplay);

      requestAnimationFrame(() => {
        const ta = ref.current;
        if (!ta) return;
        const offs = selectionOffsetsAfterWrap(start, end, open, close, hadSelection);
        ta.focus();
        ta.setSelectionRange(offs.start, offs.end);
      });
    },
    [onChange, singlePara, fieldLevel]
  );

  const applyIndent = useCallback(
    (outdent: boolean) => {
      const el = ref.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const { next } = indentTextareaLines(value, start + prefixLen, end + prefixLen, outdent);
      onChange(next);
      requestAnimationFrame(() => {
        const ta = ref.current;
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(start, end);
      });
    },
    [onChange, value, prefixLen]
  );

  const applyLink = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = displayValue.slice(start, end).trim();

    const url = window.prompt(
      'Enter URL (https://\u2026)',
      selected.startsWith('http') ? selected : 'https://'
    );
    if (!url || !url.trim()) return;
    if (!isSafeHttpUrl(url.trim())) {
      alert('Only http:// or https:// links are allowed.');
      return;
    }

    const label =
      selected && !selected.startsWith('http')
        ? selected
        : window.prompt('Link text (what the reader sees)', selected || 'link') || 'link';

    const nextDisplay =
      displayValue.slice(0, start) + `[${label}](${url.trim()})` + displayValue.slice(end);
    onChange(singlePara ? INDENT_UNIT.repeat(fieldLevel) + nextDisplay : nextDisplay);

    requestAnimationFrame(() => {
      const ta = ref.current;
      if (!ta) return;
      ta.focus();
      const len = `[${label}](${url.trim()})`.length;
      ta.setSelectionRange(start, start + len);
    });
  }, [onChange, displayValue, singlePara, fieldLevel]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      applyIndent(e.shiftKey);
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyWrap('**', '**');
    } else if (key === 'i') {
      e.preventDefault();
      applyWrap('*', '*');
    } else if (key === 'k') {
      e.preventDefault();
      applyLink();
    }
  };

  const caret = ref.current?.selectionStart ?? 0;
  const caretLine = lineAt(value, caret + prefixLen);
  const padLevel = singlePara ? fieldLevel : indentLevelOf(caretLine.text);

  const onTextChange = (raw: string) => {
    if (singlePara) {
      onChange(INDENT_UNIT.repeat(fieldLevel) + raw);
      return;
    }
    onChange(raw);
  };

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';

  return (
    <div className="w-full">
      <div className={compact ? 'flex items-center gap-1 mb-0.5' : 'flex items-center gap-1.5 mb-1'}>
        <button
          type="button"
          title="Bold (Ctrl+B)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyWrap('**', '**')}
          className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}
        >
          <span className="font-bold">B</span>
        </button>
        <button
          type="button"
          title="Italic (Ctrl+I)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyWrap('*', '*')}
          className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}
        >
          <span className="italic font-serif">I</span>
        </button>
        <button
          type="button"
          title="Hyperlink (Ctrl+K)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyLink}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          <span className="underline font-bold text-[#1565A3]">Link</span>
        </button>
        <button
          type="button"
          title="Indent (Tab) — whole paragraph, including wrap"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyIndent(false)}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          ⇥
        </button>
        <button
          type="button"
          title="Outdent (Shift+Tab)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyIndent(true)}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          ⇤
        </button>
      </div>
      <textarea
        ref={ref}
        value={displayValue}
        onChange={(e) => onTextChange(e.target.value)}
        onKeyDown={onKeyDown}
        rows={rows}
        placeholder={placeholder}
        spellCheck
        lang="en"
        style={{ paddingLeft: 10 + padLevel * INDENT_PX }}
        className={
          className ||
          'w-full text-[13px] pr-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red resize-y min-h-[70px]'
        }
      />
    </div>
  );
}
