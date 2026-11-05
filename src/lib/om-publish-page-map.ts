/**
 * Automated checks on a finished attach-publish PDF (pdfjs text per page).
 * Asserts section-local pack placement, TOC digits, Index digits, and no logo alt text.
 * After markers are stripped from the deliverable, section anchors fall back to heading text.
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
  /** When true (default), published text must not contain nonce-scoped [[OMSEC:<nonce>:…]]. Bare [[OMSEC:n]] user text is allowed. */
  requireOmsecStripped?: boolean;
};

export type PageMapIssue = { kind: string; detail: string };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True for nonce-scoped markers [[OMSEC:<nonce>:<sec>]] (not bare [[OMSEC:n]]). */
const NONCE_OMSEC_RE = /\[\[OMSEC:[A-Za-z0-9_-]+:[0-9A-Za-z._-]+\]\]/;

/** Page (1-based) of first nonce-scoped [[OMSEC:<nonce>:key]] marker. */
export function omsecPage(pages: string[], sectionKey: string, nonce?: string): number {
  const safeKey = String(sectionKey).replace(/[^0-9A-Za-z._-]/g, '');
  const altKey = safeKey.includes('.') ? safeKey.replace(/\./g, '_') : '';
  const noncePart = nonce
    ? String(nonce).replace(/[^A-Za-z0-9_-]/g, '')
    : '[A-Za-z0-9_-]+';
  if (!noncePart) return -1;
  const re = new RegExp(
    `\\[\\[OMSEC:${noncePart}:(${escapeRe(safeKey)}${altKey ? '|' + escapeRe(altKey) : ''})\\]\\]`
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

/**
 * Section start page: OMSEC marker when present, else visible heading text.
 * Heading fallback skips TOC-like pages (many "N.0 …" rows) so the body
 * heading wins over the TOC line that shares the same label.
 */
export function sectionAnchorPage(
  pages: string[],
  sectionKey: string,
  label?: string
): number {
  const marked = omsecPage(pages, sectionKey);
  if (marked > 0) return marked;

  const heading = sectionKey.includes('.') ? sectionKey : `${sectionKey}.0`;
  const headingRe = new RegExp(`(^|[^0-9.])${escapeRe(heading)}([^0-9]|$)`);
  const labelNeedle = (label ?? '').toLowerCase();

  function pageLooksLikeToc(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');
    // Real TOC pages list several OM section majors; body pages rarely do.
    const majors = flat.match(/(?:^|[^0-9.])(?:[1-9]|1[0-1])\.0\s+[A-Za-z\[]/g);
    return (majors?.length ?? 0) >= 3;
  }

  function matchesHeading(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');
    if (labelNeedle && flat.toLowerCase().includes(labelNeedle)) return true;
    return headingRe.test(flat);
  }

  // Prefer the last non-TOC match (body heading after the TOC listing).
  let last = -1;
  for (let i = 0; i < pages.length; i++) {
    if (pageLooksLikeToc(pages[i])) continue;
    if (matchesHeading(pages[i])) last = i + 1;
  }
  if (last > 0) return last;

  // Fallback: last match even on TOC-like pages (single-page mini books).
  for (let i = 0; i < pages.length; i++) {
    if (matchesHeading(pages[i])) last = i + 1;
  }
  return last;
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

  if (expect.requireOmsecStripped !== false && NONCE_OMSEC_RE.test(all)) {
    issues.push({
      kind: 'omsec-leak',
      detail: 'Published PDF text layer still contains nonce-scoped [[OMSEC:<nonce>:…]] markers.',
    });
  }

  for (const bad of expect.forbidText ?? ['Logo']) {
    if (new RegExp(`(^|\\s)${escapeRe(bad)}(\\s|$)`).test(all)) {
      issues.push({ kind: 'alt-text', detail: `Extracted text contains image alt '${bad}'.` });
    }
  }

  for (const t of expect.toc) {
    const headingPage = sectionAnchorPage(pages, t.sectionKey, t.label);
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

    const sectionStart = sectionAnchorPage(pages, att.sectionKey, att.sectionLabel);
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
