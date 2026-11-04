/**
 * Local parity baseline for the render probe: same fixture via box google-chrome.
 * Usage: node scripts/render-probe-local.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { PDFDocument } from 'pdf-lib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = join(root, 'fixtures/render-probe/print-book.html');
const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';

async function pdfPageCount(pdf) {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true });
  return doc.getPageCount();
}

const t0 = Date.now();
const html = readFileSync(fixture, 'utf8');
const memoryBefore = process.memoryUsage();

const tLaunch = Date.now();
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--hide-scrollbars'],
});
const launchMs = Date.now() - tLaunch;

const page = await browser.newPage();
const tRender = Date.now();
await page.setContent(html, { waitUntil: 'networkidle0', timeout: 120_000 });
await page.evaluate(async () => {
  if (document.fonts?.ready) await document.fonts.ready;
});
const pdf = await page.pdf({
  format: 'Letter',
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: '0', right: '0', bottom: '0', left: '0' },
});
const renderMs = Date.now() - tRender;
const memoryAfterPdf = process.memoryUsage();
await browser.close();

const result = {
  ok: true,
  local: true,
  chrome,
  fixture: 'fixtures/render-probe/print-book.html',
  pageCount: await pdfPageCount(pdf),
  pdfBytes: pdf.byteLength,
  launchMs,
  renderMs,
  totalMs: Date.now() - t0,
  memoryBefore,
  memoryAfterPdf,
  peakRssBytes: Math.max(memoryBefore.rss, memoryAfterPdf.rss),
  peakHeapUsedBytes: Math.max(memoryBefore.heapUsed, memoryAfterPdf.heapUsed),
};
const out = join(root, 'fixtures/render-probe/local-baseline.json');
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
