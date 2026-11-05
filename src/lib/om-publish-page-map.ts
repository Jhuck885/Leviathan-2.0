/**
 * Automated checks on a finished attach-publish PDF (pdfjs text per page).
 * Asserts section-local pack placement, TOC digits, Index digits, and no logo alt text.
 * Deliverable PDFs have nonce markers stripped; section anchors use heading text.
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
  /** Optional visible heading label for this section (used when OMSEC is stripped). */
  sectionLabel?: string;
  /** Optional visible heading label for the next section. */
  nextSectionLabel?: string;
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
  /** When true (default) and `omsecNonce` is set, published text must not contain that nonce's markers. Wrong-nonce / bare user text is allowed. */
  requireOmsecStripped?: boolean;
  /** Real publish nonce for leak checks / marker anchors. Omit when unknown. */
  omsecNonce?: string;
};

export type PageMapIssue = { kind: string; detail: string };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Page (1-based) of first [[OMSEC:<nonce>:key]] for THIS publish nonce.
 * Without a nonce, returns -1 — never match arbitrary nonce-shaped user text.
 */
export function omsecPage(pages: string[], sectionKey: string, nonce?: string): number {
  const safeNonce = String(nonce ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeNonce) return -1;
  const safeKey = String(sectionKey).replace(/[^0-9A-Za-z._-]/g, '');
  if (!safeKey) return -1;
  const altKey = safeKey.includes('.') ? safeKey.replace(/\./g, '_') : '';
  const re = new RegExp(
    `\\[\\[OMSEC:${escapeRe(safeNonce)}:(${escapeRe(safeKey)}${altKey ? '|' + escapeRe(altKey) : ''})\\]\\]`
  );
  for (let i = 0; i < pages.length; i++) {
    if (re.test(pages[i])) return i + 1;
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

export type SectionAnchorOpts = {
  /** Real publish nonce — only then may OMSEC markers count. Omit when matching headings only. */
  nonce?: string;
  /**
   * 1-based floor: first match at or after this page (previous section start).
   * Used by deliverable asserts when walking sections in order.
   */
  afterPage?: number;
};

/**
 * Section start page for deliverable / evidence asserts (not the publish clean-pass gate).
 * Markers only when `opts.nonce` is the real publish nonce.
 * Prefers real print headings with a capitalized title; ignores "see Section N.0" /
 * "see N.0" cross-refs; falls back onto TOC-shared pages for mini books.
 */
export function sectionAnchorPage(
  pages: string[],
  sectionKey: string,
  label?: string,
  opts?: SectionAnchorOpts
): number {
  const marked = omsecPage(pages, sectionKey, opts?.nonce);
  if (marked > 0) return marked;

  const heading = sectionKey.includes('.') ? sectionKey : `${sectionKey}.0`;
  const afterIdx = Math.max(0, (opts?.afterPage ?? 1) - 1);

  function pageLooksLikeToc(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');
    const majors = flat.match(/(?:^|[^0-9.])(?:[1-9]|1[0-1])\.0\s+[A-Za-z\[]/g);
    const glued = flat.match(/\d(?:[1-9]|1[0-1])\.0\s+[A-Za-z\[]/g);
    return (majors?.length ?? 0) + (glued?.length ?? 0) >= 3;
  }

  /** True when match at `idx` sits in a "see / refer to …" cross-ref. */
  function isXrefBefore(flat: string, idx: number): boolean {
    const before = flat.slice(Math.max(0, idx - 36), idx).toLowerCase();
    // "see 9.0", "see Section 9.0", "refer to Section 9.0", …
    return /(?:\bsee|\brefer(?:\s+to)?)(?:\s+section)?\s+$/.test(before);
  }

  function matchesRealHeading(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');

    // Print majors: "Section 9.0 Datasheets" (capitalized title). Skips "… Section 9.0 below".
    const secRe = new RegExp(`Section\\s+${escapeRe(heading)}\\s+([A-Za-z\\[])`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = secRe.exec(flat))) {
      const titleCh = m[1] ?? '';
      if (titleCh !== titleCh.toUpperCase()) continue;
      if (isXrefBefore(flat, m.index)) continue;
      return true;
    }

    if (label) {
      const labRe = new RegExp(
        `(^|[^0-9.])(${escapeRe(label).replace(/\s+/g, '\\s+')})([^0-9]|$)`,
        'i'
      );
      const lm = labRe.exec(flat);
      if (lm) {
        const tokenIdx = lm.index + (lm[1] ? lm[1].length : 0);
        if (!isXrefBefore(flat, tokenIdx)) return true;
      }
    }

    // Loose "9.0 Title" with capitalized title; skip xref "see 9.0 …".
    const looseRe = new RegExp(`(^|[^0-9.])(${escapeRe(heading)})\\s+([A-Za-z\\[])`, 'g');
    while ((m = looseRe.exec(flat))) {
      const titleCh = m[3] ?? '';
      if (titleCh !== titleCh.toUpperCase()) continue;
      const tokenIdx = m.index + (m[1] ? m[1].length : 0);
      if (isXrefBefore(flat, tokenIdx)) continue;
      return true;
    }
    return false;
  }

  // 1) First real heading at/after afterPage, skipping TOC-like pages.
  for (let i = afterIdx; i < pages.length; i++) {
    if (pageLooksLikeToc(pages[i]!)) continue;
    if (matchesRealHeading(pages[i]!)) return i + 1;
  }

  // 2) Mini books: TOC + body share a page — allow TOC-like pages.
  for (let i = afterIdx; i < pages.length; i++) {
    if (matchesRealHeading(pages[i]!)) return i + 1;
  }

  return -1;
}

/**
 * TOC page digit for a label. Chromium often glues the digit to the next
 * "N.0 Title" (`Introduction 18.0 Drawings`), so require the capture to sit
 * immediately before another section number, an Index label, or end.
 */
export function tocPrintedPage(tocText: string, label: string): number | null {
  const lab = label.toLowerCase();
  // Prefer same-line page digit within ~48 chars of the label (real TOC rows).
  for (const line of tocText.split(/\n/)) {
    const idx = line.toLowerCase().indexOf(lab);
    if (idx < 0) continue;
    const after = line.slice(idx + label.length);
    if (after.length > 64) continue; // glued mega-line — use normalized fallback
    const m = after.match(/^\s*\.{0,80}\s*(\d{1,3})\s*$/);
    if (m) return parseInt(m[1], 10);
  }
  // Chromium/pdfjs often glues "Components 20" + "9.0 Inst" → "Components 209.0 Inst".
  // Insert a break before OM section numbers 1.0–11.x that follow a page digit.
  const flat = tocText.replace(/\s+/g, ' ').trim();
  const normalized = flat.replace(/(\d)((?:[1-9]|1[0-1])\.\d+\s+[A-Za-z\[])/g, '$1\n$2');
  for (const line of normalized.split(/\n/)) {
    const idx = line.toLowerCase().indexOf(lab);
    if (idx < 0) continue;
    // Do not match "8.0 …" inside a longer section major like "18.0 …".
    if (idx > 0 && /\d/.test(line[idx - 1]!)) continue;
    const after = line.slice(idx + label.length);
    // Page digit may be glued to the next token (`7[[OMSEC` / `7[[OMSEC:1]]`).
    const m = after.match(/^\s*(\d{1,3})(?!\.\d)/);
    if (m) return parseInt(m[1], 10);
  }
  return null;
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

  if (expect.requireOmsecStripped !== false && expect.omsecNonce) {
    const safe = String(expect.omsecNonce).replace(/[^A-Za-z0-9_-]/g, '');
    if (safe && new RegExp(`\\[\\[OMSEC:${safe}:`).test(all)) {
      issues.push({
        kind: 'omsec-leak',
        detail: 'Published PDF text layer still contains this publish\'s [[OMSEC:<nonce>:…]] markers.',
      });
    }
  }

  for (const bad of expect.forbidText ?? ['Logo']) {
    if (new RegExp(`(^|\\s)${escapeRe(bad)}(\\s|$)`).test(all)) {
      issues.push({ kind: 'alt-text', detail: `Extracted text contains image alt '${bad}'.` });
    }
  }

  let tocAfter = 1;
  for (const t of expect.toc) {
    const headingPage = sectionAnchorPage(pages, t.sectionKey, t.label, { afterPage: tocAfter });
    if (headingPage > 0) tocAfter = headingPage;
    if (headingPage < 0) {
      issues.push({
        kind: 'heading-missing',
        detail: `Heading for '${t.sectionKey}' ('${t.label}') not found.`,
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
        detail: `TOC '${t.label}' prints ${printed} but heading '${t.sectionKey}' is on page ${headingPage}.`,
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

    const sectionStart = sectionAnchorPage(pages, att.sectionKey, att.sectionLabel, {
      afterPage: 1,
    });
    if (sectionStart < 0) {
      issues.push({
        kind: 'section-missing',
        detail: `Section ${att.sectionKey} heading not found.`,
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

    const nextBeforePack = sectionAnchorPage(pages, att.nextSectionKey, att.nextSectionLabel);
    if (nextBeforePack > 0 && nextBeforePack < packStart) {
      issues.push({
        kind: 'placement-before-next',
        detail:
          `Next section ${att.nextSectionKey} appears before pack '${att.firstPageNeedle}' at p${packStart} — ` +
          `packs were appended after later sections.`,
      });
      continue;
    }

    let nextAfterPack = -1;
    for (let i = packStart - 1; i < pages.length; i++) {
      if (sectionAnchorPage([pages[i]], att.nextSectionKey, att.nextSectionLabel) === 1) {
        nextAfterPack = i + 1;
        break;
      }
    }
    if (nextAfterPack < 0) {
      issues.push({
        kind: 'next-section-missing',
        detail: `Next section ${att.nextSectionKey} not found after pack start ${packStart}.`,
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
  }

  return issues;
}
