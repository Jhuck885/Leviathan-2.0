import { prisma, isDatabaseConfigured } from './prisma';
import { collectReferencedPathnames } from './pdf-blob-sweep';

const PAGE = 200;

/** Every saved book row (drafts and templates), only the fields that can name a PDF. */
export async function loadDraftsForBlobScan(): Promise<unknown[]> {
  if (!isDatabaseConfigured()) throw new Error('Database is not configured');
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.omManualDraft.findMany({
      select: { id: true, ctx: true, fields: true, customSections: true, mediaMap: true, cover: true, revisionRows: true },
      orderBy: { id: 'asc' },
      take: PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    out.push(...rows);
    if (rows.length < PAGE) return out;
    cursor = rows[rows.length - 1].id;
  }
}

/** True when any saved book names this PDF (same matching the sweep uses to keep a blob). */
export async function isPdfReferenced(pathname: string): Promise<boolean> {
  return collectReferencedPathnames(await loadDraftsForBlobScan()).has(pathname);
}
