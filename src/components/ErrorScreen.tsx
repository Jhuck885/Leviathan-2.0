'use client';

import { useEffect, useState } from 'react';
import { reportClientError } from '@/lib/client-error';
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

type Props = {
  error: Error & { digest?: string };
  /** Where it crashed, for the report: om-builder, page, global. */
  where: string;
  /** The builder: offer Export working copy from this browser's copy of the open book. */
  offerExport?: boolean;
};

/**
 * What a crashed page shows instead of a blank screen (audit P1-6): the crash is reported once
 * (POST /api/client-error), Reload is the primary action, and the builder also offers Export
 * working copy when this browser holds a copy of the book with section text.
 */
export function ErrorScreen({ error, where, offerExport = false }: Props) {
  const [msg, setMsg] = useState('');
  const [copy, setCopy] = useState<LiveCartaDraft | null>(null);

  useEffect(() => {
    reportClientError(error, where);
  }, [error, where]);

  useEffect(() => {
    if (!offerExport) return;
    const live = readLiveCartaDraft();
    setCopy(live && countText(live.fields) > 0 ? live : null);
  }, [offerExport]);

  const kept = offerExport && !!copy;
  return (
    <main className="max-w-[960px] mx-auto p-6" data-testid="error-screen" data-where={where}>
      <div role="alert" className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center">
        <h1 className="text-lg font-semibold text-mci-charcoal mb-2">{ERROR_SCREEN_TITLE}</h1>
        <p className="text-sm text-gray-600 mb-6">{kept ? ERROR_SCREEN_KEPT : ERROR_SCREEN_PLAIN}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82]"
          >
            Reload
          </button>
          {kept ? (
            <button
              type="button"
              title={EXPORT_WORKING_COPY_TITLE}
              onClick={() => void downloadOfficialSnapshot(copy).then(setMsg)}
              className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50"
            >
              {EXPORT_WORKING_COPY_LABEL}
            </button>
          ) : null}
          {/* A plain link: the app's client router may be what failed. */}
          <a
            href="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50"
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
  );
}
