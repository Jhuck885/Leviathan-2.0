'use client';

import { useLayoutEffect, useRef } from 'react';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { bareRevision, parseDocumentNumber } from '@/domain/document-number';
import { supersededBarText, type SupersededInfo } from '@/lib/om-save-state';
import { useCopyBook } from './OmCopyBookButton';
import {
  EXPORT_REFUSED_PREFIX,
  UNSENT_EXPORTED_TEXT,
  UNSENT_TEXT,
  exportUnsent,
  guardLeave,
  useUnsentState,
} from '@/lib/om-unsent-guard';

/**
 * A superseded revision opens read-only (Designer D-P0-2): a full-width info bar above the canvas,
 * not over the nav pane. [Open REV x] is the primary action and [Copy to new number] the secondary.
 * Same bar for every builder and book type. Editor only; nothing here prints.
 *
 * Sticky under the app header, with the document strip sticky right under it (--om-ro-bar-h), so
 * the read-only reason stays in view and the chrome below never moves while scrolling (S3).
 */
export const RO_BAR_HEIGHT_VAR = '--om-ro-bar-h';
const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1565A3] focus-visible:outline-offset-2';
/** Shown when the revision was superseded while this page had edits that never reached the server (S9). */
export const SUPERSEDED_UNSENT_TEXT = UNSENT_TEXT;
const PRIMARY = 'border-[#1565A3] bg-[#1565A3] text-white hover:bg-[#0D3D66] focus-visible:shadow-[inset_0_0_0_2px_#fff]';
const OUTLINE = 'border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50';
const BTN = 'inline-flex items-center text-[12px] font-semibold px-3 py-1.5 rounded border shrink-0 disabled:opacity-40';
/**
 * With edits this page could not save (useUnsentState, M2): Export working copy is the primary, and Open
 * REV and Copy ask first (the Leave dialog). Once exported, the line says so and Open is primary again.
 */
export function OmSupersededBar({ documentNumber, info }: { documentNumber: string; info: SupersededInfo }) {
  const unsent = useUnsentState();
  // Leaving now would lose the edits: Export leads, the rest ask first.
  const atRisk = unsent.unsent && !unsent.exported;
  const refused = unsent.msg.startsWith(EXPORT_REFUSED_PREFIX) || unsent.msg === 'Export failed.';
  const thisRevision = bareRevision(parseDocumentNumber(documentNumber)?.revision || '');
  const copy = useCopyBook(documentNumber);
  const openLabel = info.currentRevision ? `Open REV ${info.currentRevision}` : 'Open current revision';
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement.style;
    const measure = () => root.setProperty(RO_BAR_HEIGHT_VAR, `${el.getBoundingClientRect().height}px`);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.removeProperty(RO_BAR_HEIGHT_VAR);
    };
  }, []);
  return (
    <div
      ref={bar}
      role="status"
      data-testid="om-superseded-readonly"
      className="print:hidden border-b border-[#D5E0EC] sticky z-40"
      style={{ top: 'var(--appnav-h, 0px)', borderLeft: '3px solid #1565A3', background: '#EEF4FA' }}
    >
      <div className="mx-auto flex flex-wrap items-center gap-3 px-3 py-2 text-[13px] text-[#1C1C1C]">
        <p className="min-w-0 flex-1 m-0">
          <strong>{supersededBarText(thisRevision, info)}</strong> This revision is read-only.
          {unsent.unsent ? (
            <span data-testid="om-superseded-unsent" className={atRisk ? 'font-semibold' : undefined}>
              {' '}
              {atRisk ? UNSENT_TEXT : UNSENT_EXPORTED_TEXT}
            </span>
          ) : null}
          {copy.msg ? <span className={copy.failed ? 'ml-2 text-[#C41230]' : 'ml-2 text-[#4A4A4A]'}>{copy.msg}</span> : null}
          {unsent.unsent && (unsent.busy || unsent.msg) ? (
            <span data-testid="om-superseded-export-msg" role={refused ? 'alert' : undefined} className={refused ? 'ml-2 text-[#C41230]' : 'ml-2 text-[#4A4A4A]'}>
              {unsent.busy ? 'Exporting\u2026' : unsent.msg}
            </span>
          ) : null}
        </p>
        {unsent.unsent ? (
          <button
            type="button"
            data-testid="om-superseded-export"
            data-primary={atRisk ? '' : undefined}
            onClick={() => void exportUnsent()}
            disabled={unsent.busy}
            className={
              atRisk
                ? `${BTN} ${PRIMARY} ${FOCUS}`
                : `text-[12px] font-semibold text-[#1565A3] underline underline-offset-2 hover:text-[#0D3D66] shrink-0 rounded-sm ${FOCUS}`
            }
          >
            {unsent.busy ? 'Exporting\u2026' : 'Export working copy'}
          </button>
        ) : null}
        <button
          type="button"
          data-testid="om-superseded-copy"
          onClick={() => guardLeave(() => void copy.run())}
          disabled={copy.busy}
          className={`${BTN} ${OUTLINE} ${FOCUS}`}
        >
          {copy.busy ? 'Copying\u2026' : 'Copy to new number'}
        </button>
        {info.currentNumber ? (
          <a
            href={omBuilderHref(info.currentNumber)}
            data-testid="om-superseded-open-current"
            data-primary={atRisk ? undefined : ''}
            onClick={(e) => {
              const href = e.currentTarget.href;
              if (guardLeave(() => window.location.assign(href))) e.preventDefault();
            }}
            className={`${BTN} ${atRisk ? OUTLINE : PRIMARY} ${FOCUS}`}
          >
            {openLabel}
          </a>
        ) : null}
      </div>
    </div>
  );
}
