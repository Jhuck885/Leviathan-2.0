'use client';

import { useEffect, useRef, useState } from 'react';
import { reportClientError } from '@/lib/client-error';
import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';
import {
  countText,
  downloadOfficialSnapshot,
  EXPORT_WORKING_COPY_LABEL,
  EXPORT_WORKING_COPY_TITLE,
  readLiveCartaDraft,
  type LiveCartaDraft,
} from '@/lib/om-official-snapshot';

export const ERROR_SCREEN_TITLE = 'Something went wrong on this page.';
export const ERROR_SCREEN_KEPT = 'Your changes are kept in this browser. Reload to pick up where you left off.';
export const ERROR_SCREEN_PLAIN = 'Reload the page to try again.';

/** The export's result line, saying where the file went. */
export function exportedMessage(msg: string): string {
  return msg.replace(/^Working copy exported\./, 'Working copy exported to your Downloads folder.');
}

/** The builder's pages: the only place the crash screen offers Export and says changes are kept. */
export function onBuilderPath(pathname: string): boolean {
  return pathname === '/om-builder' || pathname.startsWith('/om-builder/');
}

const FOCUS_RING = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1565A3] focus-visible:outline-offset-2';

type Props = {
  error: Error & { digest?: string };
  /** Where it crashed, for the report: om-builder, page, global. */
  where: string;
  /**
   * Offer Export working copy from this browser's copy of the open book. 'builder-path': only when
   * the address is the builder's (global-error, which can catch a crash on any page).
   */
  offerExport?: boolean | 'builder-path';
};

/**
 * What a crashed page shows instead of a blank screen (audit P1-6). The crash is reported once
 * (POST /api/client-error). The header is a static logo strip: no nav, AutoSave or account menu, so
 * nothing that may have crashed runs again. Reload is the primary action; the builder also offers
 * Export working copy when this browser holds a copy of the book with section text.
 */
export function ErrorScreen({ error, where, offerExport = false }: Props) {
  const [msg, setMsg] = useState('');
  const [copy, setCopy] = useState<LiveCartaDraft | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    reportClientError(error, where);
  }, [error, where]);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const offer = offerExport === 'builder-path' ? onBuilderPath(window.location.pathname) : offerExport;
    if (!offer) return;
    const live = readLiveCartaDraft();
    setCopy(live && countText(live.fields) > 0 ? live : null);
  }, [offerExport]);

  const kept = !!copy;
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red" data-testid="error-screen-brand">
        <div className="max-w-[960px] mx-auto px-3.5 h-14 flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={MCI_LOGO_DATA} alt="MCI" style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }} className="object-contain shrink-0" />
        </div>
      </header>
      <main className="max-w-[960px] mx-auto px-6 pt-5 pb-6" data-testid="error-screen" data-where={where}>
        <div role="alert" className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center">
          <h1 ref={heading} tabIndex={-1} className="text-lg font-semibold text-mci-charcoal mb-2 focus:outline-none">
            {ERROR_SCREEN_TITLE}
          </h1>
          <p className="text-sm text-gray-600 mb-6">{kept ? ERROR_SCREEN_KEPT : ERROR_SCREEN_PLAIN}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={`inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82] ${FOCUS_RING}`}
            >
              Reload
            </button>
            {kept ? (
              <button
                type="button"
                title={EXPORT_WORKING_COPY_TITLE}
                onClick={() => void downloadOfficialSnapshot(copy).then((m) => setMsg(exportedMessage(m)))}
                className={`inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50 ${FOCUS_RING}`}
              >
                {EXPORT_WORKING_COPY_LABEL}
              </button>
            ) : null}
            {/* A plain link: the app's client router may be what failed. */}
            <a
              href="/dashboard"
              className={`inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50 ${FOCUS_RING}`}
            >
              Dashboard
            </a>
          </div>
          {msg ? (
            <p className="text-sm text-gray-600 mt-4" role="status">
              {msg}
            </p>
          ) : null}
          {error.digest ? <p className="text-xs text-gray-500 mt-4">Error reference: {error.digest}</p> : null}
        </div>
      </main>
    </div>
  );
}
