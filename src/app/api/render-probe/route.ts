/**
 * Isolated Hobby Chromium render probe (branch lev2-render-probe only).
 * Renders a fixed ~25-page synthetic 9999997 print-HTML fixture via
 * puppeteer-core + @sparticuz/chromium. Returns JSON timings/memory — never the PDF.
 * No DB / Blob / prod data. 404 unless VERCEL_ENV === 'preview'.
 */
import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { PDFDocument } from 'pdf-lib';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function fixtureHtml(): string {
  const candidates = [
    join(process.cwd(), 'fixtures/render-probe/print-book.html'),
    join(__dirname, '../../../../fixtures/render-probe/print-book.html'),
  ];
  for (const p of candidates) {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      /* try next */
    }
  }
  throw new Error('render-probe fixture missing: fixtures/render-probe/print-book.html');
}

async function pdfPageCount(pdf: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(pdf, { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview') {
    return new NextResponse(null, { status: 404 });
  }

  const t0 = Date.now();
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    const html = fixtureHtml();
    const memoryBefore = process.memoryUsage();

    const tLaunch = Date.now();
    browser = await puppeteer.launch({
      args: [...chromium.args, '--hide-scrollbars', '--disable-web-security'],
      defaultViewport: { width: 1280, height: 720 },
      executablePath: await chromium.executablePath(),
      headless: true,
    });
    const launchMs = Date.now() - tLaunch;

    const page = await browser.newPage();
    const tRender = Date.now();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 120_000 });
    await page.evaluate(async () => {
      const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
      if (fonts?.ready) await fonts.ready;
    });
    const pdf = await page.pdf({
      format: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    const renderMs = Date.now() - tRender;
    const pageCount = await pdfPageCount(pdf);
    const memoryAfterPdf = process.memoryUsage();

    await browser.close();
    browser = null;

    return NextResponse.json({
      ok: true,
      vercelEnv: process.env.VERCEL_ENV,
      fixture: 'fixtures/render-probe/print-book.html',
      pageCount,
      pdfBytes: pdf.byteLength,
      launchMs,
      renderMs,
      totalMs: Date.now() - t0,
      memoryBefore,
      memoryAfterPdf,
      peakRssBytes: Math.max(memoryBefore.rss, memoryAfterPdf.rss),
      peakHeapUsedBytes: Math.max(memoryBefore.heapUsed, memoryAfterPdf.heapUsed),
      packages: { chromium: '@sparticuz/chromium', puppeteer: 'puppeteer-core' },
    });
  } catch (err) {
    if (browser) {
      try {
        await browser.close();
      } catch {
        /* ignore */
      }
    }
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    return NextResponse.json(
      {
        ok: false,
        error: message,
        stack,
        totalMs: Date.now() - t0,
        memory: process.memoryUsage(),
        vercelEnv: process.env.VERCEL_ENV,
      },
      { status: 500 },
    );
  }
}
