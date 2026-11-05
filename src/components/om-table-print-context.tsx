'use client';

import { createContext, useContext } from 'react';

/**
 * How a locked table's print view is drawn. In a section body it carries the "Table M-N" caption the printed
 * manual gives it; on a full page or the revision page (`page`) it prints without one.
 */
export type TablePrintContextValue = {
  page?: boolean;
  captionFor?: (tableId: string) => string | undefined;
  /** The caption print would give a new grid table added at the end of `sectionKey` (print's own numbering). */
  nextCaptionFor?: (sectionKey: string) => string;
};

export const TablePrintContext = createContext<TablePrintContextValue | null>(null);

export function useTablePrintContext(): TablePrintContextValue | null {
  return useContext(TablePrintContext);
}

/** Table id -> caption from a `sectionKey::tableId` caption map; an id found in more than one section gets none. */
export function captionLookup(captions: Map<string, string>): (tableId: string) => string | undefined {
  const byId = new Map<string, string | null>();
  captions.forEach((caption, key) => {
    const id = key.slice(key.lastIndexOf('::') + 2);
    byId.set(id, byId.has(id) ? null : caption);
  });
  return (tableId) => byId.get(tableId) ?? undefined;
}
