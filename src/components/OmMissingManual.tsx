'use client';

import { useState } from 'react';
import Link from 'next/link';
import { missingManualMessage } from '@/lib/om-open-context';
import { MISSING_ON_SERVER_MESSAGE } from '@/lib/om-save-command';
import {
  countText,
  downloadOfficialSnapshot,
  EXPORT_WORKING_COPY_LABEL,
  EXPORT_WORKING_COPY_TITLE,
  readLiveCartaDraft,
  type LiveCartaDraft,
} from '@/lib/om-official-snapshot';
import { omBuilderHref } from '@/lib/om-draft-boot';

export const NO_LOCAL_COPY_REASON = "There's no copy of this manual in this browser.";

export type WorkingUnavailable = {
  owner: string;
  masterNumber?: string;
};

type Props = {
  documentNumber: string;
  /** The manual still loaded in the builder (missing mid-session); null when it went missing at boot. */
  live: LiveCartaDraft | null;
  /** Non-owner open of someone else's Working (Designer #131 follow-up 3). */
  workingUnavailable?: WorkingUnavailable | null;
};

/**
 * "Manual not found": the builder (and its bar) is gone, so Export working copy is offered here.
 * Mid-session it exports the manual still in memory; at boot, this browser's copy of it. With no
 * copy that has section text, Export is not offered, Dashboard is the primary action and the
 * "saved here" line is left out.
 * When workingUnavailable is set, show the belongs-to message and Open Master instead (no Export).
 */
export function OmMissingManual({ documentNumber, live, workingUnavailable = null }: Props) {
  const [msg, setMsg] = useState('');
  const [source] = useState<LiveCartaDraft | null>(() => (live?.documentNumber ? live : readLiveCartaDraft(documentNumber)));
  const canExport = !workingUnavailable && !!source?.documentNumber && countText(source.fields) > 0;

  const onExport = () => {
    void downloadOfficialSnapshot(source).then(setMsg);
  };

  if (workingUnavailable) {
    const owner = workingUnavailable.owner || 'the owner';
    const master = String(workingUnavailable.masterNumber || '').trim();
    return (
      <main className="max-w-[960px] mx-auto p-6">
        <div
          className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center"
          data-testid="om-working-unavailable"
        >
          <h1 className="text-lg font-semibold text-mci-charcoal mb-2" style={{ fontWeight: 600 }}>Working copy unavailable</h1>
          <p className="text-sm text-gray-600 mb-6">
            This Working copy belongs to {owner}. Open the Master instead.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {master ? (
              <Link
                href={omBuilderHref(master)}
                className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82]"
                data-testid="om-open-master"
              >
                Open Master
              </Link>
            ) : null}
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50"
            >
              ← Dashboard
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[960px] mx-auto p-6">
      <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center" data-testid="om-missing-manual">
        <h1 className="text-lg font-bold text-mci-charcoal mb-2">Manual not found</h1>
        <p className="text-sm text-gray-600 mb-2">{missingManualMessage(documentNumber)}</p>
        {canExport ? <p className="text-sm text-gray-600 mb-6">{MISSING_ON_SERVER_MESSAGE}</p> : <div className="mb-4" />}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {canExport ? (
            <button
              type="button"
              onClick={onExport}
              title={EXPORT_WORKING_COPY_TITLE}
              className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82]"
            >
              {EXPORT_WORKING_COPY_LABEL}
            </button>
          ) : null}
          <Link
            href="/dashboard"
            className={
              canExport
                ? 'inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded border border-gray-300 bg-white text-mci-charcoal hover:bg-gray-50'
                : 'inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82]'
            }
          >
            ← Dashboard
          </Link>
        </div>
        {canExport ? null : <p className="text-xs text-gray-600 mt-3">{NO_LOCAL_COPY_REASON}</p>}
        {msg ? (
          <p role="status" className="text-xs text-gray-600 mt-3">
            {msg}
          </p>
        ) : null}
      </div>
    </main>
  );
}
