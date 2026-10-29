'use client';

import Link from 'next/link';
import { formatPublishedOnYmd } from '@/lib/master-public-view';

type Props = {
  masterNumber: string;
  /** YYYY-MM-DD America/Chicago, or empty when unknown. */
  publishedOn?: string;
  /** Division / project type of the Master book. FB Cortex Create-from-Master opens Current / first packaged REV. */
  projectType?: string;
};

/**
 * Non-owner Master info bar (Designer spec-rev3 §5): under the strip, Create document from Master.
 * FloBoy Cortex: same button; generator opens Current or registers FloBoy-Cortex-OMM-REV… (no new numbers).
 */
export function MasterReadOnlyBar({ masterNumber, publishedOn = '', projectType = '' }: Props) {
  const dateLabel = formatPublishedOnYmd(publishedOn);
  const isFb = String(projectType).toUpperCase() === 'FB';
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
          {isFb ? (
            <> FloBoy Cortex is one packaged doc — Create opens Current or starts the first REV.</>
          ) : null}
        </p>
        <Link
          href={`/?fromMaster=${encodeURIComponent(masterNumber)}`}
          className="inline-flex items-center text-[12px] font-semibold px-3 py-1.5 rounded bg-[#1565A3] text-white hover:bg-[#0F4F82] shrink-0"
          data-testid={isFb ? 'master-create-fb' : undefined}
        >
          Create document from Master
        </Link>
      </div>
    </div>
  );
}
