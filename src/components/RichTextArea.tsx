'use client';

import { useRef, useCallback } from 'react';
import {
  wrapTextareaSelection,
  selectionOffsetsAfterWrap,
  insertMarkdownLink,
  isSafeHttpUrl,
} from '@/lib/om-rich-text';

type Props = {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  /** Compact toolbar for tight spaces (alerts) */
  compact?: boolean;
};

export function RichTextArea({
  value,
  onChange,
  rows = 3,
  placeholder,
  className,
  compact = false,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const applyWrap = useCallback(
    (open: string, close: string) => {
      const el = ref.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const hadSelection = start !== end;
      const next = wrapTextareaSelection(el, open, close);
      onChange(next);

      requestAnimationFrame(() => {
        const ta = ref.current;
        if (!ta) return;
        const offs = selectionOffsetsAfterWrap(start, end, open, close, hadSelection);
        ta.focus();
        ta.setSelectionRange(offs.start, offs.end);
      });
    },
    [onChange]
  );

  const applyLink = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = value.slice(start, end).trim();

    const url = window.prompt(
      'Enter URL (https://…)',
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

    // If selection was the URL itself, use the prompted label with that URL
    const { next, selStart, selEnd } = insertMarkdownLink(
      value,
      start,
      end,
      url.trim(),
      label
    );
    // insertMarkdownLink uses selected text as label when present — override if we asked
    const forced = value.slice(0, start) + `[${label}](${url.trim()})` + value.slice(end);
    onChange(forced);

    requestAnimationFrame(() => {
      const ta = ref.current;
      if (!ta) return;
      ta.focus();
      const len = `[${label}](${url.trim()})`.length;
      ta.setSelectionRange(start, start + len);
    });
  }, [onChange, value]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';

  return (
    <div className="w-full">
      <div
        className={
          compact
            ? 'flex items-center gap-1 mb-0.5'
            : 'flex items-center gap-1.5 mb-1'
        }
      >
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
          title="Hyperlink (Ctrl+K) — bold brand-blue link in PDF"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyLink}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          <span className="underline font-bold text-[#1565A3]">Link</span>
        </button>
        {!compact ? (
          <span className="text-[10px] text-gray-400 ml-1">
            B / I / Link · or type{' '}
            <span className="font-mono">[text](https://…)</span>
          </span>
        ) : null}
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        rows={rows}
        placeholder={placeholder}
        className={
          className ||
          'w-full text-[13px] px-2.5 py-2 border border-mci-border rounded focus:outline-none focus:border-mci-red resize-y min-h-[70px]'
        }
      />
    </div>
  );
}
