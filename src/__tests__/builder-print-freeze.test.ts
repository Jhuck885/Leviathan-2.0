// @vitest-environment jsdom
// Print-output freeze for every builder and template combination (fixtures/builder-print-cases.ts),
// taken on main before the shared-core refactor (re-baselined on main 57d32f6 for #128's bold,
// centred table headers). Tests only: a change to any hash means the printed book changed. Covers the print HTML (buildOmDocumentHtml), the print header and CSS, the
// branded print DOM exportOmPdf writes into its window before print(), the Pages layout frame
// (layoutPrintPages) and the text PDF fallback bytes. jsdom has no layout, so page measures read 0;
// nothing here starts Chrome.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => ({ bytes: [] as Uint8Array[] }));
vi.mock('@/lib/om-pdf-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-pdf-write')>()),
  downloadPdfBytes: vi.fn((bytes: Uint8Array) => saved.bytes.push(bytes)),
}));

import { brandTableBlue } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { pageHeaderHtml } from '@/lib/om-front-matter';
import { isMntFilterExport } from '@/lib/om-mnt-prune';
import { buildPrintCss, exportOmPdf } from '@/lib/om-pdf-export';
import { layoutPrintPages, printFilename } from '@/lib/om-page-layout';
import { resolvePrintBrand } from '@/lib/om-brand-resolve';
import { atRevisionDate } from './fixtures/revision-date';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { FROZEN, type Frozen } from './fixtures/builder-print-frozen';

const sha = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');

// PRINT_FREEZE_RAW=<dir>: also write what each hash is taken of to <dir>/<case>.<field>, so a
// re-baseline can be diffed for what actually changed.
const RAW = process.env.PRINT_FREEZE_RAW;
function hashed(key: string, field: string, b: string | Uint8Array): string {
  if (RAW) {
    mkdirSync(RAW, { recursive: true });
    writeFileSync(`${RAW}/${key}.${field}`, b);
  }
  return sha(b);
}

/**
 * jsdom never loads images, so the print passes would wait out their 12 s image timeout and 400 ms
 * settle delay; run those timers at once. The same DOM comes out: the image wait ends the same way.
 */
async function withoutPrintDelays<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.setTimeout;
  const fast = vi
    .spyOn(globalThis, 'setTimeout')
    .mockImplementation(((fn: () => void, _ms?: number, ...rest: unknown[]) => real(fn, 0, ...rest)) as never);
  try {
    return await run();
  } finally {
    fast.mockRestore();
  }
}

/** Generate PDF with pop-ups blocked: the text PDF it downloads instead. */
async function textPdf(html: string, filename: string, book: PrintBook): Promise<Uint8Array> {
  saved.bytes = [];
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  try {
    await expect(exportOmPdf(html, filename, book.mediaMap, book.ctx.projectType, book.sectionOverrides, brandProjectType(book.ctx))).rejects.toThrow(/Pop-up blocked/);
  } finally {
    open.mockRestore();
  }
  expect(saved.bytes).toHaveLength(1);
  return saved.bytes[0];
}

/** Generate PDF with a print window: its document as print() gets it, and what it alerted. */
async function printWindow(html: string, filename: string, book: PrintBook) {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const doc = frame.contentDocument as Document;
  const alerts: string[] = [];
  const print = vi.fn();
  const fake = { document: doc, print, focus: () => {}, close: () => {}, alert: (m: string) => alerts.push(m) };
  const open = vi.spyOn(window, 'open').mockReturnValue(fake as unknown as Window);
  try {
    const result = await exportOmPdf(html, filename, book.mediaMap, book.ctx.projectType, book.sectionOverrides, brandProjectType(book.ctx));
    expect(print).toHaveBeenCalledTimes(1);
    return { dom: doc.documentElement.outerHTML, alerts, result };
  } finally {
    open.mockRestore();
    frame.remove();
  }
}

/** The Pages panel layout: the hidden frame's document after its print passes. */
async function layoutFrame(html: string, filename: string, projectType: string, brandType?: string) {
  let dom = '';
  const layout = await layoutPrintPages(html, { filename, projectType, brandType });
  if (!layout) return { dom: '', css: '', footRule: '', pages: -1 };
  const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Page layout (hidden)"]');
  dom = frame?.contentDocument?.documentElement.outerHTML ?? '';
  const out = { dom, css: layout.css, footRule: layout.footRule, pages: layout.model.pages.length };
  layout.dispose();
  return out;
}

async function freeze(key: string): Promise<Frozen> {
  const c = PRINT_CASES[key];
  const book = await printBook(c);
  const html = atRevisionDate(() => buildOmDocumentHtml(book));
  const docNumber = String(book.ctx.documentNumber || '');
  const filename = printFilename(docNumber);
  const type = resolvePrintBrand(book.ctx.projectType, filename, html);
  const brand = resolvePrintBrand(brandProjectType(book.ctx), filename, html);
  const majors = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('h2.om-major-heading')).map((h) =>
    (h.textContent || '').replace(/\s+/g, ' ').trim()
  );
  const win = await withoutPrintDelays(() => printWindow(html, filename, book));
  const layout = await withoutPrintDelays(() => layoutFrame(html, filename, book.ctx.projectType, brandProjectType(book.ctx)));
  const pdf = await textPdf(html, filename, book);
  return {
    printType: type,
    mntPrune: isMntFilterExport(filename, html),
    majors,
    html: hashed(key, 'html', html),
    header: hashed(key, 'header', pageHeaderHtml(book.ctx.projectType, docNumber, book.ctx.wetTemplateId)),
    css: hashed(key, 'css', buildPrintCss(brandTableBlue(brand), brand)),
    printDom: hashed(key, 'printDom', win.dom),
    printAlerts: win.alerts,
    packErrors: win.result.packErrors,
    layoutDom: hashed(key, 'layoutDom', layout.dom),
    layoutCss: hashed(key, 'layoutCss', layout.css),
    footRule: layout.footRule,
    layoutPages: layout.pages,
    textPdf: hashed(key, 'textPdf', pdf),
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  // A fixed instant, not REVISION_DATE (local noon), so the text PDF's CreationDate/ModDate (pdf-lib
  // writes them in UTC) are the same in every time zone. It is noon CDT on 10.19.2026, when the
  // hashes were taken; the HTML's printed dates still come from atRevisionDate.
  vi.setSystemTime(new Date('2026-10-19T17:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// PRINT_FREEZE_DUMP=<file>: write what each case prints now to <file> as JSON instead of comparing
// (for an intended re-baseline; copy the values into fixtures/builder-print-frozen.ts).
const DUMP = process.env.PRINT_FREEZE_DUMP;
const dumped: Record<string, Frozen> = {};
// Per case: generous, since one case (ps-wtp) once stalled past 120 s on a loaded box.

describe('builder print freeze', () => {
  if (DUMP) afterAll(() => writeFileSync(DUMP, JSON.stringify(dumped, null, 2)));

  it.skipIf(!!DUMP)('freezes every case in the matrix, and only those', () => {
    expect(Object.keys(FROZEN).sort()).toEqual(Object.keys(PRINT_CASES).sort());
  });

  for (const key of Object.keys(PRINT_CASES)) {
    it(`${key}: ${PRINT_CASES[key].builder} / ${PRINT_CASES[key].template}`, async () => {
      const now = await freeze(key);
      if (DUMP) dumped[key] = now;
      else expect(now).toEqual(FROZEN[key]);
    }, 600_000);
  }
});
