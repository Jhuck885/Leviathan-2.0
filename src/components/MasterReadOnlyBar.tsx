'use client';

import Link from 'next/link';
import { formatPublishedOnYmd } from '@/lib/master-public-view';

type Props = {
  masterNumber: string;
  /** YYYY-MM-DD America/Chicago, or empty when unknown. */
  publishedOn?: string;
  /** Division / project type of the Master book. FB Cortex hides Create-from-Master. */
  projectType?: string;
};

/**
 * Non-owner Master info bar (Designer spec-rev3 §5): under the strip, Create document from Master.
 */
export function MasterReadOnlyBar({ masterNumber, publishedOn = '', projectType = '' }: Props) {
  const dateLabel = formatPublishedOnYmd(publishedOn);
  return (
    <div
      data-testid="master-readonly-bar"
      className="print:hidden border-b border-[#D5E0EC]"
      style={{ borderLeft: '3px solid #1565A3', background: '#EEF3F8' }}
    >
      <div className="mx-auto flex flex-wrap items-center gap-3 px-3 py-2 text-[13px] text-[#1C1C1C]">
        <p className="min-w-0 flex-1 m-0">
          <strong>Master:</strong> read-only.
          {dateLabel ? <> Published {dateLabel}.</> : null}
        </p>
        {String(projectType).toUpperCase() === 'FB' ? (
          <p className="m-0 text-[12px] text-[#4A4A4A] shrink-0" data-testid="master-no-create-fb">
            FloBoy Cortex is one packaged doc — Open Current or Revise; do not mint a new number.
          </p>
        ) : (
          <Link
            href={`/?fromMaster=${encodeURIComponent(masterNumber)}`}
            className="inline-flex items-center text-[12px] font-semibold px-3 py-1.5 rounded bg-[#1565A3] text-white hover:bg-[#0F4F82] shrink-0"
          >
            Create document from Master
          </Link>
        )}
      </div>
    </div>
  );
}
