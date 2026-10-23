'use client';

import { createContext, useContext } from 'react';
import type { XrefResolved, XrefTarget } from '@/lib/om-xref';

export type XrefContextValue = {
  targets: XrefTarget[];
  resolve: (id: string) => XrefResolved;
  /** Ctrl/Cmd+click or Alt/Option+Enter on a reference: go to its section on the canvas. */
  /** opts.outline false: scroll only, without the brief outline (the navigation pane's heading clicks).
   *  opts.bar true: a major's own section lands its "Section n" bar under the strip (level-1 headings). */
  jump?: (id: string, opts?: { outline?: boolean; bar?: boolean }) => void;
  /** The full page a reference points at, when its section was turned into one. */
  fullPage?: (id: string) => { title: string } | null;
};

/** Provided once by the O&M Builder; editors without it show no cross-reference picker. */
export const XrefContext = createContext<XrefContextValue | null>(null);

export function useXrefContext(): XrefContextValue | null {
  return useContext(XrefContext);
}
