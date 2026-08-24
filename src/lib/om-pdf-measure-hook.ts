import { applyMeasuredTocPages } from './om-toc-paginate';

/** Run before flattening the body into the print shell. */
export function stampTocThen(doc: Document, then: (d: Document) => void): void {
  try {
    applyMeasuredTocPages(doc);
  } catch (err) {
    console.warn('TOC page measure failed; leaving template pages', err);
  }
  then(doc);
}
