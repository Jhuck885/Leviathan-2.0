/**
 * Automated checks on a finished attach-publish PDF (pdfjs text per page).
 * Asserts section-local pack placement, TOC digits, Index digits, and no logo alt text.
 */
import { pdfTextByPage } from './om-pdf-sec-starts';

export type AttachmentExpect = {
  /** Substring unique to the attachment's first page. */
  firstPageNeedle: string;
  /** data-sec / OMSEC key, e.g. "8" — preferred over heading text for placement. */
  sectionKey: string;
  /** Following section's data-sec key (must start on the page after the pack's last page). */
  nextSectionKey: string;
  /** Optional: Attachment Index label for this file. */
  indexLabel?: string;
};

export type TocExpect = {
  /** TOC label as printed (e.g. "1.0 Introduction"). */
  label: string;
  /** data-sec key for the real heading page (e.g. "1"). */
  sectionKey: string;
};

export type PublishPageMapExpect = {
  attachments: AttachmentExpect[];
  toc: TocExpect[];
  forbidText?: string[];
};

export type PageMapIssue = { kind: string; detail: string };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Page (1-based) of first [[OMSEC:key]] marker. */
export function omsecPage(pages: string[], sectionKey: string): number {
  const token = `[[OMSEC:${sectionKey}]]`;
  const dotted = sectionKey.includes('.')
    ? `[[OMSEC:${sectionKey.replace(/\./g, '_')}]]`
    : '';
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].includes(token) || (dotted && pages[i].includes(dotted))) return i + 1;
  }
  return -1;
}

function pageOf(pages: string[], needle: string, from = 0): number {
  const n = needle.toLowerCase();
  for (let i = from; i < pages.length; i++) {
    if (pages[i].toLowerCase().includes(n)) return i + 1;
  }
  return -1;
}

/**
 * TOC page digit for a label. Chromium often glues the digit to the next
 * "N.0 Title" (`Introduction 18.0 Drawings`), so require the capture to sit
 * immediately before another section number, an Index label, or end.
 */
export function tocPrintedPage(tocText: string, label: string): number | null {
  const flat = tocText.replace(/\s+/g, ' ').trim();
  const idx = flat.toLowerCase().indexOf(label.toLowerCase());
  if (idx < 0) return null;
  const after = flat.slice(idx + label.length);
  const m = after.match(/^\s+(\d{1,3})/);
  if (!m) return null;
  const digits = m[1];
  const restBase = after.slice(m[0].length);
  // Shortest digit run whose remainder is the next "N.0" title, Index label, or end.
  // Handles Chromium glue: "Datasheets 511.0 APPENDIX" → page 5, not 51.
  for (let len = 1; len <= digits.length; len++) {
    const n = digits.slice(0, len);
    const rest = digits.slice(len) + restBase;
    if (/^(?:\d{1,2}\.\d+|[A-Z\[]|$)/.test(rest)) return parseInt(n, 10);
  }
  return parseInt(digits, 10);
}

export function indexPrintedPage(indexText: string, label: string): number | null {
  const flat = indexText.replace(/\s+/g, ' ');
  const re = new RegExp(escapeRe(label) + String.raw`\s+(\d{1,3}|\?)(?=\s|[A-Z\[\d]|$)`, 'i');
  const m = flat.match(re);
  if (!m) return null;
  if (m[1] === '?') return -1;
  return parseInt(m[1], 10);
}

export async function assertPublishedPdfPageMap(
  pdfBytes: Uint8Array,
  expect: PublishPageMapExpect
): Promise<PageMapIssue[]> {
  const pages = await pdfTextByPage(pdfBytes);
  const all = pages.join('\n');
  const issues: PageMapIssue[] = [];
  const tocBlob = pages.slice(0, Math.min(8, pages.length)).join('\n');

  for (const bad of expect.forbidText ?? ['Logo']) {
    if (new RegExp(`(^|\\s)${escapeRe(bad)}(\\s|$)`).test(all)) {
      issues.push({ kind: 'alt-text', detail: `Extracted text contains image alt '${bad}'.` });
    }
  }

  for (const t of expect.toc) {
    const headingPage = omsecPage(pages, t.sectionKey);
    if (headingPage < 0) {
      issues.push({
        kind: 'heading-missing',
        detail: `OMSEC marker for '${t.sectionKey}' ('${t.label}') not found.`,
      });
      continue;
    }
    const printed = tocPrintedPage(tocBlob, t.label);
    if (printed == null) {
      issues.push({ kind: 'toc-missing', detail: `TOC entry not found for '${t.label}'.` });
      continue;
    }
    if (printed !== headingPage) {
      issues.push({
        kind: 'toc-page',
        detail: `TOC '${t.label}' prints ${printed} but heading (OMSEC:${t.sectionKey}) is on page ${headingPage}.`,
      });
    }
  }

  for (const att of expect.attachments) {
    const packStart = pageOf(pages, att.firstPageNeedle);
    if (packStart < 0) {
      issues.push({
        kind: 'pack-missing',
        detail: `Attachment needle '${att.firstPageNeedle}' not found.`,
      });
      continue;
    }

    const sectionStart = omsecPage(pages, att.sectionKey);
    if (sectionStart < 0) {
      issues.push({
        kind: 'section-missing',
        detail: `OMSEC:${att.sectionKey} not found.`,
      });
      continue;
    }
    if (!(sectionStart < packStart)) {
      issues.push({
        kind: 'placement-order',
        detail: `Section ${att.sectionKey} (p${sectionStart}) must precede pack '${att.firstPageNeedle}' (p${packStart}).`,
      });
      continue;
    }

    // Attachment must directly follow the section's last body page.
    if (packStart !== sectionStart + 1 && packStart - 1 < sectionStart) {
      issues.push({
        kind: 'placement',
        detail: `Pack '${att.firstPageNeedle}' at p${packStart} does not follow section ${att.sectionKey} (p${sectionStart}).`,
      });
    }
    // Prefer: no later section OMSEC between sectionStart and packStart.
    const nextBeforePack = omsecPage(pages, att.nextSectionKey);
    // Find if next section marker appears before pack
    let nextKeyTooEarly = false;
    for (let i = sectionStart; i < packStart - 1; i++) {
      if (pages[i].includes(`[[OMSEC:${att.nextSectionKey}]]`)) {
        nextKeyTooEarly = true;
        break;
      }
    }
    if (nextKeyTooEarly || (nextBeforePack > 0 && nextBeforePack < packStart)) {
      issues.push({
        kind: 'placement-before-next',
        detail:
          `Next section ${att.nextSectionKey} appears before pack '${att.firstPageNeedle}' at p${packStart} — ` +
          `packs were appended after later sections.`,
      });
      continue;
    }

    const nextStart = omsecPage(
      pages.map((t, i) => (i + 1 >= packStart ? t : '')),
      att.nextSectionKey
    );
    // omsecPage on sliced strings: rebuild from packStart
    let nextAfterPack = -1;
    for (let i = packStart - 1; i < pages.length; i++) {
      if (pages[i].includes(`[[OMSEC:${att.nextSectionKey}]]`)) {
        nextAfterPack = i + 1;
        break;
      }
    }
    if (nextAfterPack < 0) {
      issues.push({
        kind: 'next-section-missing',
        detail: `OMSEC:${att.nextSectionKey} not found after pack start ${packStart}.`,
      });
      continue;
    }
    const packLast = nextAfterPack - 1;
    if (nextAfterPack !== packLast + 1) {
      issues.push({
        kind: 'next-section-page',
        detail: `Next section ${att.nextSectionKey} at p${nextAfterPack}; expected p${packLast + 1}.`,
      });
    }
    // Also: pack must start on the page after section body ends.
    // With page-break after section, section last body == packStart - 1.
    if (packStart - 1 < sectionStart) {
      issues.push({
        kind: 'placement-gap',
        detail: `No body page between section ${att.sectionKey} (p${sectionStart}) and pack at p${packStart}.`,
      });
    }

    if (att.indexLabel) {
      const idxPage = indexPrintedPage(all, att.indexLabel);
      if (idxPage == null) {
        issues.push({ kind: 'index-missing', detail: `Index row '${att.indexLabel}' not found.` });
      } else if (idxPage > 0 && idxPage !== packStart) {
        issues.push({
          kind: 'index-page',
          detail: `Index '${att.indexLabel}' prints ${idxPage} but attachment starts at ${packStart}.`,
        });
      }
    }

    void nextStart;
  }

  return issues;
}
