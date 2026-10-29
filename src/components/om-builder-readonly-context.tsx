'use client';

import { createContext, useContext } from 'react';

/**
 * Builder-wide view mode: non-owner Master, or a Superseded register revision.
 * Consumers hide edit chrome and render fields as read-only text. Print HTML is unchanged.
 */
export const BuilderReadOnlyContext = createContext(false);

export function useBuilderReadOnly(): boolean {
  return useContext(BuilderReadOnlyContext);
}

/** Shared look for read-only inputs: gray fill, dark ink, no focus ring. */
export const RO_FIELD_CLASS =
  'w-full text-[13px] px-2.5 py-2 border border-gray-200 rounded bg-[#F5F6F7] text-[#1C1C1C]';

export const RO_FIELD_COMPACT_CLASS =
  'w-full text-[13px] font-medium px-2 py-1 rounded border border-gray-200 bg-[#F5F6F7] text-[#1C1C1C]';

/** Banner action: name only the destination revision (banner already says superseded). */
export function openCurrentRevLabel(supersededMsg: string): string {
  const m = String(supersededMsg || '').match(/REV\s+([A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*)/i);
  return m ? `Open REV ${m[1]}` : 'Open current revision';
}
