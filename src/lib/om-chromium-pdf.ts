/**
 * Headless Chromium → PDF for attach-publish (server / local parity).
 * Vercel: @sparticuz/chromium. Local box: /usr/bin/google-chrome (or CHROME_PATH).
 * No footer page-number stamping — WET footer CSS stays as-is.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { extname, resolve, relative, sep, basename } from 'node:path';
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
import { withLandscapePrintCss } from './om-print-pages';
import { randomBytes } from 'node:crypto';
import { normalizePrintLigatures } from './om-print-ligatures';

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
 * Per-publish nonce for section map markers. Crypto-random, server-side only —
 * never derived from document content — so pasted "[[OMSEC:n]]" user text cannot
 * match the page map or the strip pass.
 */
export function newOmsecPublishNonce(): string {
  return randomBytes(12).toString('base64url');
}

/** True when text contains a real nonce-scoped marker (not bare [[OMSEC:n]]). */
export function isOmsecNonceMarkerToken(text: string, nonce?: string): boolean {
  if (nonce) {
    const safe = String(nonce).replace(/[^A-Za-z0-9_-]/g, '');
    if (!safe) return false;
    return new RegExp(String.raw`\[\[OMSEC:${safe}:[0-9A-Za-z._-]+\]\]`).test(text);
  }
  return /\[\[OMSEC:[A-Za-z0-9_-]+:[0-9A-Za-z._-]+\]\]/.test(text);
}

/**
 * Invisible-to-eye but PDF-text-extractable section markers.
 * Format: [[OMSEC:<nonce>:<sec>]]. Chromium strips font-size:0 / opacity:0 /
 * overflow:hidden text from the PDF text layer — those styles MUST NOT be used
 * here or placement/TOC collapse.
 */
export function injectSecMarkers(htmlBody: string, nonce: string): string {
  const safeNonce = String(nonce).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeNonce) {
    throw new Error('Publish stopped. Section map nonce is missing.');
  }
  return htmlBody.replace(
    /(<[^>]*\bdata-sec="([^"]+)"[^>]*>)(\s*<span class="om-sec-marker"[^>]*>\[\[OMSEC:[^\]]+\]\]<\/span>)?/gi,
    (full, open: string, sec: string, existing?: string) => {
      if (existing) return full; // already marked (multi-pass idempotent)
      if (/om-sec-marker/.test(full)) return full;
      const safe = String(sec).replace(/[^0-9A-Za-z._-]/g, '');
      if (!safe) return open;
      // ASCII token survives Adventor and pdfjs; 1pt near-white still extracts.
      return (
        `${open}<span class="om-sec-marker" data-om-marker="${safe}" data-om-nonce="${safeNonce}" ` +
        `style="font-size:1pt;line-height:1px;color:rgba(255,255,255,0.01);` +
        `letter-spacing:0;word-spacing:0;">[[OMSEC:${safeNonce}:${safe}]]</span>`
      );
    }
  );
}

/**
 * Remove only this publish's nonce marker spans after the page map is measured.
 * Bare [[OMSEC:n]] user text (no nonce) is left verbatim.
 */
export function stripSecMarkersFromHtml(htmlBody: string, nonce: string): string {
  const safeNonce = String(nonce).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeNonce) return htmlBody;
  const spanRe = new RegExp(
    `<span\\b[^>]*\\bom-sec-marker\\b[^>]*>\\s*\\[\\[OMSEC:${safeNonce}:[^\\]]+\\]\\]\\s*<\\/span>`,
    'gi'
  );
  const tokenRe = new RegExp(`\\[\\[OMSEC:${safeNonce}:[0-9A-Za-z._-]+\\]\\]`, 'g');
  return htmlBody.replace(spanRe, '').replace(tokenRe, '');
}

/** Remove only this publish's [[OMSEC:<nonce>:…]] tokens from extracted PDF page text. */
export function stripOmsecNonceFromPageText(text: string, nonce: string): string {
  const safeNonce = String(nonce).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeNonce) return text;
  const tokenRe = new RegExp(`\\[\\[OMSEC:${safeNonce}:[0-9A-Za-z._-]+\\]\\]`, 'g');
  return text.replace(tokenRe, '');
}

/**
 * Clean-pass layout check without guessing section starts from page text.
 * Marked pages (nonce markers removed) must equal clean pages, page for page.
 * Returns human-readable mismatch labels (empty = parity).
 */
export function markedCleanLayoutDiffs(
  markedPages: string[],
  cleanPages: string[],
  nonce: string
): string[] {
  if (markedPages.length !== cleanPages.length) {
    return [`page count ${markedPages.length} → ${cleanPages.length}`];
  }
  const diffs: string[] = [];
  for (let i = 0; i < markedPages.length; i++) {
    const marked = stripOmsecNonceFromPageText(markedPages[i] ?? '', nonce);
    const clean = cleanPages[i] ?? '';
    if (marked !== clean) diffs.push(`p${i + 1}`);
  }
  return diffs;
}

const BRANDING_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

const FONT_MIME: Record<string, string> = {
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const ALLOWED_IMAGE_EXTS = new Set(Object.keys(BRANDING_MIME));
const ALLOWED_FONT_EXTS = new Set(Object.keys(FONT_MIME));

/** Known logo / font files under public/ (basename allowlist). */
export const PUBLISH_ASSET_BASENAME_ALLOWLIST = new Set([
  'MCI_FLOBOY_Primary_Logo.png',
  'MCI_FLOWTRONEX_Primary_Logo.png',
  'MCI_Primary_Red_Logo.png',
  'WET_Primary_Logo.png',
  'WET_Primary_Logo_2026.png',
  'WET_Primary_Logo_2026_header.png',
  'texgyreadventor-regular.otf',
  'texgyreadventor-bold.otf',
  'texgyreadventor-italic.otf',
  'texgyreadventor-bolditalic.otf',
  'DejaVuSans.ttf',
]);

function publicAssetsRoot(): string {
  return resolve(process.cwd(), 'public');
}

/**
 * Extract a public-relative path from a relative or absolute (http/https) asset URL.
 * Only branding | om-presets | fonts prefixes. Rejects traversal / odd schemes early.
 */
export function extractPublicAssetRelPath(raw: string): string | null {
  let s = String(raw || '').trim();
  if (!s || s.startsWith('data:') || s.startsWith('blob:')) return null;
  s = s.split('#')[0].split('?')[0];
  try {
    if (/^https?:\/\//i.test(s) || s.startsWith('//')) {
      const u = new URL(s.startsWith('//') ? `http:${s}` : s);
      s = u.pathname;
    }
  } catch {
    return null;
  }
  let decoded = s;
  try {
    decoded = decodeURIComponent(s);
  } catch {
    return null;
  }
  // Reject null bytes and backslashes after decode.
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;
  if (!decoded.startsWith('/')) return null;
  const rel = decoded.replace(/^\/+/, '');
  if (!/^(branding|om-presets|fonts)\//i.test(rel)) return null;
  // Soft reject obvious traversal before resolve (resolve also collapses, but we fail loud).
  if (rel.split('/').some((p) => p === '..')) return null;
  return rel;
}

export type ResolvedPublicAsset = { absPath: string; relPath: string; mime: string };

/**
 * Resolve a branding/fonts/om-presets URL to a real file under public/.
 * Uses path.resolve + realpath; result MUST stay under the public root.
 * Image/font extensions only; logos/fonts prefer the fixed basename allowlist.
 */
export function resolveConfinedPublicAsset(rawUrl: string): ResolvedPublicAsset {
  const rel = extractPublicAssetRelPath(rawUrl);
  if (!rel) {
    throw new Error(
      `Publish stopped. Branding asset path rejected: ${String(rawUrl).slice(0, 120)}. ` +
        `Only /branding, /om-presets, and /fonts under public/ are allowed.`
    );
  }
  const root = publicAssetsRoot();
  const rootReal = realpathSync(root);
  const candidate = resolve(root, rel);
  // path.resolve collapses .. — reject anything that did not stay under public/.
  if (candidate !== rootReal && !candidate.startsWith(rootReal + sep)) {
    throw new Error(
      `Publish stopped. Branding asset escaped public/: ${String(rawUrl).slice(0, 120)}.`
    );
  }
  if (!existsSync(candidate)) {
    throw new Error(
      `Publish stopped. Branding asset missing on server: /${rel}. Re-deploy public/branding assets.`
    );
  }
  let real: string;
  try {
    real = realpathSync(candidate);
  } catch {
    throw new Error(
      `Publish stopped. Branding asset unreadable: /${rel}.`
    );
  }
  const afterRel = relative(rootReal, real);
  if (
    !afterRel ||
    afterRel.startsWith('..') ||
    afterRel.startsWith('/') ||
    /^[A-Za-z]:/.test(afterRel)
  ) {
    throw new Error(
      `Publish stopped. Branding asset escaped public/ (symlink or resolve): ${String(rawUrl).slice(0, 120)}.`
    );
  }
  const ext = extname(real).toLowerCase();
  const underBrandingOrFonts =
    afterRel.startsWith(`branding${sep}`) || afterRel.startsWith(`fonts${sep}`);
  const underPresets = afterRel.startsWith(`om-presets${sep}`);
  if (underBrandingOrFonts) {
    if (!ALLOWED_IMAGE_EXTS.has(ext) && !ALLOWED_FONT_EXTS.has(ext)) {
      throw new Error(
        `Publish stopped. Branding asset extension not allowed: /${afterRel.replace(/\\/g, '/')}.`
      );
    }
    const base = basename(real);
    if (!PUBLISH_ASSET_BASENAME_ALLOWLIST.has(base)) {
      throw new Error(
        `Publish stopped. Branding asset not on the publish allowlist: ${base}.`
      );
    }
  } else if (underPresets) {
    if (!ALLOWED_IMAGE_EXTS.has(ext)) {
      throw new Error(
        `Publish stopped. Preset asset extension not allowed: /${afterRel.replace(/\\/g, '/')}.`
      );
    }
  } else {
    throw new Error(
      `Publish stopped. Branding asset outside allowed trees: /${afterRel.replace(/\\/g, '/')}.`
    );
  }
  const mime =
    BRANDING_MIME[ext] || FONT_MIME[ext] || 'application/octet-stream';
  return { absPath: real, relPath: afterRel.replace(/\\/g, '/'), mime };
}

function readPublicAssetAsDataUrl(rawUrl: string): string {
  const { absPath, mime } = resolveConfinedPublicAsset(rawUrl);
  const b64 = readFileSync(absPath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

/**
 * Rewrite relative or absolute /branding|/om-presets img src to data: URLs from disk.
 * Absolute app origins (Generate PDF absolutizeAssetUrls) are accepted and confined.
 * Fail loud when a referenced branding file is missing or escapes public/.
 */
export function inlinePublicAssetUrls(html: string): string {
  return html.replace(
    /(src=["'])([^"']+)(["'])/gi,
    (full, pre: string, src: string, post: string) => {
      if (/^(data:|blob:)/i.test(src)) return full;
      const rel = extractPublicAssetRelPath(src);
      if (!rel) return full;
      const data = readPublicAssetAsDataUrl(src);
      return `${pre}${data}${post}`;
    }
  );
}

/** Every <img> in final server HTML must be data: or blob: (no network fetches under the gate). */
export function assertFinalPublishImagesInlined(html: string): void {
  const re = /<img\b[^>]*\bsrc=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  const bad: string[] = [];
  while ((m = re.exec(html))) {
    const src = m[1];
    if (!/^(data:|blob:)/i.test(src)) bad.push(src.slice(0, 160));
  }
  if (bad.length) {
    throw new Error(
      `Publish stopped. ${bad.length} image(s) in print HTML are not data:/blob: ` +
        `(request gate would block them): ${bad.join('; ')}`
    );
  }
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
  /** When true (default), require every <img> src to be data:/blob: after inlining. */
  assertImagesInlined?: boolean;
}): string {
  // Adventor @font-face ONLY from disk as data: (never from request origin).
  const adventorFaces = serverAdventorFontFaceCss();
  const fontOverride = serverPublishFontOverrideCss();
  const hideHint = `.om-acrobat-hint{display:none !important;}`;
  const bodyHtml = inlinePublicAssetUrls(normalizePrintLigatures(opts.bodyHtml));
  // Also rewrite any absolute-path url() in printCss that points at branding/fonts.
  // Client Publish sends PRINT_CSS only + #om-root.innerHTML (no #om-landscape-print-css).
  // Re-attach LANDSCAPE_PRINT_CSS when the prepared body has an om-print-landscape shell.
  const printCss = inlineCssPublicUrls(withLandscapePrintCss(opts.printCss, bodyHtml));
  if (opts.assertImagesInlined !== false) {
    assertFinalPublishImagesInlined(bodyHtml);
  }
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>` +
    `<title>${normalizePrintLigatures(opts.title).replace(/</g, '')}</title>` +
    `<style>${printCss}${PACK_SECTION_END_CSS}${adventorFaces}${fontOverride}${hideHint}` +
    `.om-sec-marker{font-size:1pt!important;line-height:1px!important;color:rgba(255,255,255,0.01)!important;}` +
    `</style></head><body><div id="om-root">${bodyHtml}</div></body></html>`
  );
}

function inlineCssPublicUrls(css: string): string {
  return css.replace(
    /url\(\s*(['"]?)([^)')\s]+)\1\s*\)/gi,
    (full, _q: string, raw: string) => {
      if (/^(data:|blob:)/i.test(raw)) return full;
      const rel = extractPublicAssetRelPath(raw);
      if (!rel) return full;
      const data = readPublicAssetAsDataUrl(raw);
      return `url('${data}')`;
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
