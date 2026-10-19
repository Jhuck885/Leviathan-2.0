'use client';

import { createContext, useContext } from 'react';
import type { XrefResolved, XrefTarget } from '@/lib/om-xref';

export type XrefContextValue = {
  targets: XrefTarget[];
  resolve: (id: string) => XrefResolved;
};

/** Provided once by the O&M Builder; editors without it show no cross-reference picker. */
export const XrefContext = createContext<XrefContextValue | null>(null);

export function useXrefContext(): XrefContextValue | null {
  return useContext(XrefContext);
}
