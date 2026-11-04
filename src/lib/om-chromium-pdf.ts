/**
 * Headless Chromium → PDF for attach-publish (server / local parity).
 * Vercel: @sparticuz/chromium. Local box: /usr/bin/google-chrome (or CHROME_PATH).
 * No footer page-number stamping — WET footer CSS stays as-is.
 */
import { existsSync } from 'node:fs';
import type { Browser } from 'puppeteer-core';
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
};

function localChromePath(): string | null {
  const fromEnv = (process.env.CHROME_PATH || '').trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(p)) return p;
  }
  return null;
}

async function launchBrowser(): Promise<{ browser: Browser; launchMs: number }> {
  const puppeteer = await import('puppeteer-core');
  const t0 = Date.now();
  const isVercel = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (isVercel) {
    const chromium = (await import('@sparticuz/chromium')).default;
    const browser = await puppeteer.default.launch({
      args: [...chromium.args, '--hide-scrollbars', '--disable-web-security', '--font-render-hinting=none'],
      defaultViewport: { width: 1280, height: 720 },
      executablePath: await chromium.executablePath(),
      headless: true,
    });
    return { browser, launchMs: Date.now() - t0 };
  }
  const exe = localChromePath();
  if (!exe) {
    throw new Error(
      'Publish stopped. No Chrome binary found for local render (set CHROME_PATH or install google-chrome).'
    );
  }
  const browser = await puppeteer.default.launch({
    executablePath: exe,
    headless: true,
    args: [
      '--hide-scrollbars',
      '--disable-web-security',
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
}

/**
 * Invisible markers so section starts can be read back from the rendered PDF text
 * (server's own output) without changing layout.
 */
export function injectSecMarkers(htmlBody: string): string {
  return htmlBody.replace(
    /(<[^>]*\bdata-sec="([^"]+)"[^>]*>)/gi,
    (full, open: string, sec: string) => {
      if (/om-sec-marker/.test(full)) return full;
      const safe = String(sec).replace(/[^0-9A-Za-z._-]/g, '');
      if (!safe) return full;
      return `${open}<span class="om-sec-marker" data-om-marker="${safe}" style="font-size:0;line-height:0;opacity:0;position:absolute;width:0;height:0;overflow:hidden;">§OMSEC§${safe}§</span>`;
    }
  );
}

export function wrapPrintDocument(opts: {
  title: string;
  printCss: string;
  bodyHtml: string;
  origin?: string;
}): string {
  // Adventor @font-face + override ONLY here (server document). Shared printCss stays Century Gothic.
  const adventorFaces = serverAdventorFontFaceCss(opts.origin || '');
  const fontOverride = serverPublishFontOverrideCss();
  // Hide on-screen Save-as-PDF hint if present; never show it on the server path.
  const hideHint = `.om-acrobat-hint{display:none !important;}`;
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>` +
    `<title>${opts.title.replace(/</g, '')}</title>` +
    `<style>${opts.printCss}${PACK_SECTION_END_CSS}${adventorFaces}${fontOverride}${hideHint}` +
    `.om-sec-marker{font-size:0!important;line-height:0!important;opacity:0!important;}` +
    `</style></head><body><div id="om-root">${opts.bodyHtml}</div></body></html>`
  );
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
  try {
    const page = await browser.newPage();
    await page.emulateMediaType('print');
    await page.setContent(opts.htmlDocument, { waitUntil: 'load', timeout: 180_000 });
    await page.evaluate(async () => {
      const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
      if (fonts?.ready) await fonts.ready;
      const imgs = Array.from(document.images || []);
      await Promise.all(
        imgs.map(
          (img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  img.addEventListener('load', () => resolve(), { once: true });
                  img.addEventListener('error', () => resolve(), { once: true });
                })
        )
      );
    });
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
