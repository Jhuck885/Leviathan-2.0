/**
 * Headless Chromium → PDF for attach-publish (server / local parity).
 * Vercel: @sparticuz/chromium. Local box: /usr/bin/google-chrome (or CHROME_PATH).
 * No footer page-number stamping — WET footer CSS stays as-is.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import type { Browser, HTTPRequest, Page } from 'puppeteer-core';
import {
  assertPdfByteCap,
  assertPublishHtmlSize,
  assertPublishPageCaps,
  OM_PUBLISH_MAX_BODY_PAGES,
} from './om-publish-caps';
import {
  serverAdventorFontFaceCss,
  serverPublishFontOverrideCss,
  serverPublishFontStack,
  serverPublishUsesAdventor,
} from './om-font-adventor';
import { PACK_SECTION_END_CSS } from './om-pack-breaks';

export type ChromiumPdfResult = {
  bytes: Uint8Array;
  pageCount: number;
  launchMs: number;
  renderMs: number;
  /** Font stack actually requested in the print document. */
  fontStack: string;
  adventorEnabled: boolean;
  /** URLs aborted by the request allowlist (for tests / logs). */
  blockedUrls: string[];
};

function localChromePath(): string | null {
  const fromEnv = (process.env.CHROME_PATH || '').trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  for (const p of [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]) {
    if (existsSync(p)) return p;
  }
  return null;
}

async function launchBrowser(): Promise<{ browser: Browser; launchMs: number }> {
  const puppeteer = await import('puppeteer-core');
  const t0 = Date.now();
  const isVercel = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  try {
    if (isVercel) {
      const chromium = (await import('@sparticuz/chromium')).default;
      const browser = await puppeteer.default.launch({
        args: [...chromium.args, '--hide-scrollbars', '--font-render-hinting=none'],
        defaultViewport: { width: 1280, height: 720 },
        executablePath: await chromium.executablePath(),
        headless: true,
      });
      return { browser, launchMs: Date.now() - t0 };
    }
    const exe = localChromePath();
    if (!exe) {
      throw new Error(
        'Publish stopped. Chromium could not launch: no Chrome binary found for local render (set CHROME_PATH or install google-chrome).'
      );
    }
    const browser = await puppeteer.default.launch({
      executablePath: exe,
      headless: true,
      args: [
        '--hide-scrollbars',
        '--font-render-hinting=none',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--single-process',
      ],
      defaultViewport: { width: 1280, height: 720 },
      protocolTimeout: 300_000,
      timeout: 180_000,
    });
    return { browser, launchMs: Date.now() - t0 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/Publish stopped\. Chromium could not launch/.test(msg)) throw err;
    throw new Error(`Publish stopped. Chromium could not launch: ${msg}`);
  }
}

/**
 * Invisible-to-eye but PDF-text-extractable section markers.
 * Chromium strips font-size:0 / opacity:0 / overflow:hidden text from the PDF
 * text layer — those styles MUST NOT be used here or placement/TOC collapse.
 */
export function injectSecMarkers(htmlBody: string): string {
  return htmlBody.replace(
    /(<[^>]*\bdata-sec="([^"]+)"[^>]*>)(\s*<span class="om-sec-marker"[^>]*>\[\[OMSEC:[^\]]+\]\]<\/span>)?/gi,
    (full, open: string, sec: string, existing?: string) => {
      if (existing) return full; // already marked (multi-pass idempotent)
      if (/om-sec-marker/.test(full)) return full;
      const safe = String(sec).replace(/[^0-9A-Za-z._-]/g, '');
      if (!safe) return open;
      // ASCII token survives Adventor and pdfjs; 1pt near-white still extracts.
      return (
        `${open}<span class="om-sec-marker" data-om-marker="${safe}" ` +
        `style="font-size:1pt;line-height:1px;color:rgba(255,255,255,0.01);` +
        `letter-spacing:0;word-spacing:0;">[[OMSEC:${safe}]]</span>`
      );
    }
  );
}

const BRANDING_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

/**
 * Rewrite /branding/… and /om-presets/… img/src to data: URLs from public/ on disk.
 * Fail loud when a referenced branding file is missing (broken logo must not print alt text).
 */
export function inlinePublicAssetUrls(html: string): string {
  return html.replace(
    /(src=["'])(\/(?:branding|om-presets)\/[^"']+)(["'])/gi,
    (_m, pre: string, path: string, post: string) => {
      const rel = path.replace(/^\//, '').split('?')[0];
      const abs = join(process.cwd(), 'public', rel);
      if (!existsSync(abs)) {
        throw new Error(
          `Publish stopped. Branding asset missing on server: ${path}. Re-deploy public/branding assets.`
        );
      }
      const ext = extname(abs).toLowerCase();
      const mime = BRANDING_MIME[ext] || 'application/octet-stream';
      const b64 = readFileSync(abs).toString('base64');
      return `${pre}data:${mime};base64,${b64}${post}`;
    }
  );
}

/** Allowlisted schemes for Chromium request interception during publish render. */
export function isAllowedPublishRequestUrl(url: string): boolean {
  const u = String(url || '');
  if (!u || u === 'about:blank' || u.startsWith('chrome-error://')) return true;
  if (u.startsWith('data:') || u.startsWith('blob:')) return true;
  // Puppeteer setContent document itself
  if (u.startsWith('about:')) return true;
  return false;
}

export function wrapPrintDocument(opts: {
  title: string;
  printCss: string;
  bodyHtml: string;
}): string {
  // Adventor @font-face ONLY from disk as data: (never from request origin).
  const adventorFaces = serverAdventorFontFaceCss();
  const fontOverride = serverPublishFontOverrideCss();
  const hideHint = `.om-acrobat-hint{display:none !important;}`;
  const bodyHtml = inlinePublicAssetUrls(opts.bodyHtml);
  // Also rewrite any absolute-path url() in printCss that points at branding/fonts.
  const printCss = inlineCssPublicUrls(opts.printCss);
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>` +
    `<title>${opts.title.replace(/</g, '')}</title>` +
    `<style>${printCss}${PACK_SECTION_END_CSS}${adventorFaces}${fontOverride}${hideHint}` +
    `.om-sec-marker{font-size:1pt!important;line-height:1px!important;color:rgba(255,255,255,0.01)!important;}` +
    `</style></head><body><div id="om-root">${bodyHtml}</div></body></html>`
  );
}

function inlineCssPublicUrls(css: string): string {
  return css.replace(
    /url\(\s*(['"]?)(\/(?:branding|fonts|om-presets)\/[^'")\s]+)\1\s*\)/gi,
    (_m, _q: string, path: string) => {
      const rel = path.replace(/^\//, '').split('?')[0];
      const abs = join(process.cwd(), 'public', rel);
      if (!existsSync(abs)) {
        throw new Error(
          `Publish stopped. CSS asset missing on server: ${path}.`
        );
      }
      const ext = extname(abs).toLowerCase();
      let mime = BRANDING_MIME[ext] || 'application/octet-stream';
      if (ext === '.otf') mime = 'font/otf';
      if (ext === '.ttf') mime = 'font/ttf';
      if (ext === '.woff') mime = 'font/woff';
      if (ext === '.woff2') mime = 'font/woff2';
      const b64 = readFileSync(abs).toString('base64');
      return `url('data:${mime};base64,${b64}')`;
    }
  );
}

async function installPublishRequestGate(
  page: Page
): Promise<{ blockedUrls: string[] }> {
  const blockedUrls: string[] = [];
  await page.setRequestInterception(true);
  page.on('request', (req: HTTPRequest) => {
    const url = req.url();
    if (isAllowedPublishRequestUrl(url)) {
      void req.continue().catch(() => undefined);
      return;
    }
    blockedUrls.push(url);
    console.warn('[om-publish] blocked request', url);
    void req.abort('blockedbyclient').catch(() => undefined);
  });
  return { blockedUrls };
}

export async function renderHtmlToPdf(opts: {
  htmlDocument: string;
  /** Optional: reuse an already-launched browser (caller closes). */
  browser?: Browser;
}): Promise<ChromiumPdfResult> {
  assertPublishHtmlSize(Buffer.byteLength(opts.htmlDocument, 'utf8'));
  let browser = opts.browser;
  let launchMs = 0;
  let owned = false;
  if (!browser) {
    const launched = await launchBrowser();
    browser = launched.browser;
    launchMs = launched.launchMs;
    owned = true;
  }
  const tRender = Date.now();
  let blockedUrls: string[] = [];
  try {
    const page = await browser.newPage();
    // Static print HTML: CSS page breaks + data: assets — no script needed.
    await page.setJavaScriptEnabled(false);
    await page.emulateMediaType('print');
    const gate = await installPublishRequestGate(page);
    blockedUrls = gate.blockedUrls;
    await page.setContent(opts.htmlDocument, {
      waitUntil: 'domcontentloaded',
      timeout: 180_000,
    });
    // Brief settle so data: images decode with JS off (no document.fonts API).
    await new Promise((r) => setTimeout(r, 250));
    const pdf = await page.pdf({
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
      displayHeaderFooter: false,
    });
    await page.close();
    const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
    assertPdfByteCap(bytes.byteLength, 'Branded body PDF');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pageCount = doc.getPageCount();
    assertPublishPageCaps({ bodyPages: pageCount, totalPages: pageCount, packFiles: 0 });
    if (pageCount > OM_PUBLISH_MAX_BODY_PAGES) {
      // assertPublishPageCaps already throws; keep for clarity
    }
    return {
      bytes,
      pageCount,
      launchMs,
      renderMs: Date.now() - tRender,
      fontStack: serverPublishFontStack(),
      adventorEnabled: serverPublishUsesAdventor(),
      blockedUrls: [...blockedUrls],
    };
  } finally {
    if (owned && browser) {
      try {
        await browser.close();
      } catch {
        /* ignore */
      }
    }
  }
}

/** Launch once for multi-pass publish; caller must close. */
export async function launchPublishBrowser(): Promise<{ browser: Browser; launchMs: number }> {
  return launchBrowser();
}
