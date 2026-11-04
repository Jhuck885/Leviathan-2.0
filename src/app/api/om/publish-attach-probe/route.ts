/**
 * Preview-only Hobby re-probe for real attach-publish (Chromium + Adventor).
 * Fixture: largest realistic local 9999997 FB OMM with 3 section packs (~27 pages locally).
 * Returns JSON timings/memory only — never the PDF. 404 unless VERCEL_ENV === 'preview'.
 */
import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { publishAttachBook } from '@/lib/om-publish-attach-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Meta = {
  title: string;
  packs: {
    id: string;
    fileName: string;
    sectionKey: string;
    sectionNum: string;
    pageCount: number;
    file: string;
  }[];
};

function fixtureDir(): string {
  return join(process.cwd(), 'fixtures/publish-attach-probe');
}

function loadFixture() {
  const dir = fixtureDir();
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) as Meta;
  const htmlBody = readFileSync(join(dir, 'print-body.html'), 'utf8');
  const printCss = readFileSync(join(dir, 'print.css'), 'utf8');
  const bytesByPdfId: Record<string, Uint8Array> = {};
  const packs = meta.packs.map((p) => {
    bytesByPdfId[p.id] = new Uint8Array(readFileSync(join(dir, p.file)));
    return {
      id: p.id,
      fileName: p.fileName,
      sectionKey: p.sectionKey,
      sectionNum: p.sectionNum,
      pathname: `om-pdfs/${p.id}.pdf`,
      pageCount: p.pageCount,
    };
  });
  return { meta, htmlBody, printCss, packs, bytesByPdfId };
}

export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview') {
    return new NextResponse(null, { status: 404 });
  }

  const t0 = Date.now();
  const memoryBefore = process.memoryUsage();
  try {
    const { meta, htmlBody, printCss, packs, bytesByPdfId } = loadFixture();
    const origin = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : 'http://localhost:3000';

    const result = await publishAttachBook({
      title: meta.title,
      printCss,
      htmlBody,
      packs,
      bytesByPdfId,
      returnBytes: true,
      origin,
    });

    const memoryAfter = process.memoryUsage();
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          errors: result.errors,
          totalMs: Date.now() - t0,
          memoryBefore,
          memoryAfter,
          peakRssBytes: Math.max(memoryBefore.rss, memoryAfter.rss),
          vercelEnv: process.env.VERCEL_ENV,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      vercelEnv: process.env.VERCEL_ENV,
      fixture: 'fixtures/publish-attach-probe',
      title: meta.title,
      pageCount: result.pageCount,
      bodyPages: result.bodyPages,
      fileCount: result.fileCount,
      pdfBytes: result.pdfBytes?.byteLength ?? null,
      fontStack: result.fontStack,
      adventorEnabled: result.adventorEnabled,
      launchMs: result.launchMs,
      renderMs: result.renderMs,
      totalMs: Date.now() - t0,
      memoryBefore,
      memoryAfter,
      peakRssBytes: Math.max(memoryBefore.rss, memoryAfter.rss),
      peakHeapUsedBytes: Math.max(memoryBefore.heapUsed, memoryAfter.heapUsed),
      htmlBytes: Buffer.byteLength(htmlBody),
      packages: { chromium: '@sparticuz/chromium', puppeteer: 'puppeteer-core' },
    });
  } catch (err) {
    const memoryAfter = process.memoryUsage();
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
        totalMs: Date.now() - t0,
        memoryBefore,
        memoryAfter,
        peakRssBytes: Math.max(memoryBefore.rss, memoryAfter.rss),
        vercelEnv: process.env.VERCEL_ENV,
      },
      { status: 500 }
    );
  }
}
