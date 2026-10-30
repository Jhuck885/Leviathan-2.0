/**
 * Re-runnable Designer PASS cover print shots.
 *
 * Chrome Print → PDF of the actual export cover HTML (buildPrintCss + renderCoverPageHtml),
 * not the canvas. Then pdftoppm page 1 → PNG.
 *
 * Matrix: FB, PS, WET, CP × typical | blank | worst  = 12 shots.
 * Each cover PDF must be exactly 1 page (asserted; page count logged).
 * Plus one full-PDF shot per division (FB/PS/WET/CP) showing pages 1–3
 * (cover, revision, TOC) via buildOmDocumentHtml + Chrome Print/PDF.
 *
 * Run from wt root:
 *   ./node_modules/.bin/vite-node --config vitest.config.ts scripts/render-cover-print-shots.ts
 *
 * Optional:
 *   OUT=/workspace/lev2-cover-hardcoded/shots CHROME_BIN=/usr/bin/google-chrome \
 *     ./node_modules/.bin/vite-node --config vitest.config.ts scripts/render-cover-print-shots.ts
 *
 * After Designer spacing values land in src/lib/om-cover-spacing.ts, re-run this script
 * to refresh all 12 PNGs in one shot.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { emptyCover, type OmCoverData, type RevisionRow } from '../src/lib/om-front-matter';
import { renderCoverPageHtml } from '../src/lib/om-front-matter';
import { buildOmDocumentHtml } from '../src/lib/om-document-html';
import { buildPrintCss } from '../src/lib/om-pdf-export';
import { brandTableBlue } from '../src/lib/brand-logos';
import { getOmTemplate } from '../src/lib/om-template';
import { emptySectionOverrides } from '../src/lib/om-section-overrides';

const OUT = process.env.OUT || '/workspace/lev2-cover-hardcoded/shots';
const CHROME = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p): p is string => !!p && existsSync(p));

if (!CHROME) {
  console.error('No Chrome found (set CHROME_BIN)');
  process.exit(1);
}
if (!existsSync('/usr/bin/pdftoppm') || !existsSync('/usr/bin/pdfinfo')) {
  console.error('Need pdftoppm and pdfinfo (poppler-utils)');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });

type Div = 'FB' | 'PS' | 'WET' | 'CP';
type Case = 'typical' | 'blank' | 'worst';

const DIVS: Div[] = ['FB', 'PS', 'WET', 'CP'];
/** Doc-number / projectType code: WET books use TRT. */
const brandCode = (div: Div) => (div === 'WET' ? 'TRT' : div);
const CASES: Case[] = ['typical', 'blank', 'worst'];

/** Tiny 1×1 PNG so worst/typical still have a system image without a huge payload. */
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function ctxFor(div: Div, kind: Case) {
  // WET books brand as TRT (brandingFromProjectType); 'WET' falls through to MCI.
  const projectType = div === 'WET' ? 'TRT' : div;
  if (kind === 'worst') {
    return {
      documentNumber:
        `MCI-${brandCode(div)}-9999997-VERY-LONG-CLIENT-NAME-INDUSTRIES-VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE-OMM-REV0.1`,
      projectType,
      projectNumber: '9999997',
      client: 'VERY-LONG-CLIENT-NAME-INDUSTRIES',
      description: 'VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE',
      docType: 'OMM',
      wetTemplateId: div === 'WET' ? 'plh-goby' : undefined,
    };
  }
  // typical + blank: long-ish but normal 2-segment-looking number still using REV0.1
  return {
    documentNumber: `MCI-${brandCode(div)}-9999997-ACME-WATER-WORKS-MAIN-PLANT-OMM-REV0.1`,
    projectType,
    projectNumber: '9999997',
    client: 'ACME WATER WORKS',
    description: 'Main Plant',
    docType: 'OMM',
    wetTemplateId: div === 'WET' ? 'plh-goby' : undefined,
  };
}

function coverFor(kind: Case): OmCoverData {
  if (kind === 'blank') {
    return {
      ...emptyCover(),
      projectTitle: null, // cleared → print nothing
      systemSpecs: '',
      bannerTitle: '',
      systemImageDataUrl: TINY_PNG,
      systemImageWidthPercent: 70,
      numberLineAbove: 'SHOULD-NOT-PRINT',
      numberLineBelow: 'SHOULD-NOT-PRINT',
    };
  }
  if (kind === 'worst') {
    return {
      ...emptyCover(),
      projectTitle:
        'City of Extremely Long Project Site Name Municipal Water Reclamation Facility Pump Station Phase Two Expansion Project Title Line',
      systemSpecs:
        '9999 GPM @ 999 PSI · Dual VFD · Redundant PLC · SCADA · Soft Start · Extended duty cycle rating for continuous operation under peak summer demand',
      bannerTitle: 'OPERATIONS AND MAINTENANCE MANUAL FOR THE EXTENDED LONG BANNER TITLE LINE',
      systemImageDataUrl: TINY_PNG,
      systemImageWidthPercent: 92,
      numberLineAbove: 'SHOULD-NOT-PRINT-ABOVE',
      numberLineBelow: 'SHOULD-NOT-PRINT-BELOW',
    };
  }
  // typical
  return {
    ...emptyCover(),
    projectTitle: 'Main Plant Upgrade',
    systemSpecs: '1000 GPM @ 100 PSI · VFD',
    bannerTitle: '',
    systemImageDataUrl: TINY_PNG,
    systemImageWidthPercent: 70,
  };
}


/** Embed /branding/... as data: URLs so Chrome print-to-pdf loads real logos (file:// is blocked). */
function absolutizeBranding(html: string): string {
  const brandingDir = path.resolve(process.cwd(), 'public', 'branding');
  const cache = new Map<string, string>();
  return html.replace(/(src=["'])(\/branding\/[^"']+)(["'])/g, (_m, a, rel, b) => {
    let data = cache.get(rel);
    if (!data) {
      const abs = path.join(brandingDir, path.basename(rel));
      if (!existsSync(abs)) throw new Error(`branding asset missing: ${abs}`);
      const ext = path.extname(abs).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
      data = `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
      cache.set(rel, data);
    }
    return `${a}${data}${b}`;
  });
}

function letterHtml(coverHtml: string, projectType: string): string {
  const css = buildPrintCss(brandTableBlue(projectType), projectType);
  return `<!doctype html><html><head><meta charset="utf-8"/>
<title>cover-print-shot</title>
<style>
${css}
</style></head><body><div id="om-root">${absolutizeBranding(coverHtml)}</div></body></html>`;
}

function chromePrintToPdf(htmlPath: string, pdfPath: string) {
  // On this box: --user-data-dir hangs; headless=old + no-sandbox alone is reliable (~0.5s).
  execFileSync(
    CHROME!,
    [
      '--headless=old',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-pdf-header-footer',
      '--no-margins',
      `--print-to-pdf=${pdfPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 }
  );
}

function pdfPageCount(pdfPath: string): number {
  const out = execFileSync('/usr/bin/pdfinfo', [pdfPath], { encoding: 'utf8' });
  const m = out.match(/^Pages:\s+(\d+)/m);
  if (!m) throw new Error(`pdfinfo: no Pages line for ${pdfPath}\n${out}`);
  return Number(m[1]);
}

const work = mkdtempSync(path.join(tmpdir(), 'cover-print-shots-'));
const results: { name: string; pages: number; png: string }[] = [];

function fullDocCtx(div: Div) {
  const projectType = div === 'WET' ? 'TRT' : div;
  const ctx: Record<string, unknown> = {
    documentNumber: `MCI-${brandCode(div)}-9999997-ACME-WATER-WORKS-MAIN-PLANT-OMM-REV0.1`,
    projectType,
    projectNumber: '9999997',
    client: 'ACME WATER WORKS',
    description: 'Main Plant',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0.1',
    revisionLabel: 'Issued for review',
  };
  if (div === 'WET') ctx.wetTemplateId = 'plh-goby';
  else {
    ctx.psTemplateId = 'blank';
    ctx.blankDocument = true;
  }
  return ctx;
}

const revRows: RevisionRow[] = [
  {
    issue: '0.1',
    revision: '0.1',
    date: '10/29/2026',
    revisedSections: '',
    description: 'Issued for review',
  },
];

try {
  for (const div of DIVS) {
    for (const kind of CASES) {
      const name = `print-${div.toLowerCase()}-${kind}`;
      const ctx = ctxFor(div, kind);
      const cover = coverFor(kind);
      const coverHtml = renderCoverPageHtml(ctx as never, cover);
      if (coverHtml.includes('SHOULD-NOT-PRINT')) {
        throw new Error(`${name}: numberLine leaked into cover HTML`);
      }
      const html = letterHtml(coverHtml, ctx.projectType);
      const htmlPath = path.join(work, `${name}.html`);
      const pdfPath = path.join(work, `${name}.pdf`);
      writeFileSync(htmlPath, html);
      chromePrintToPdf(htmlPath, pdfPath);
      const pages = pdfPageCount(pdfPath);
      if (pages !== 1) {
        throw new Error(`${name}: expected 1 page, got ${pages}`);
      }
      // pdftoppm writes <prefix>-1.png for page 1
      const prefix = path.join(work, name);
      execFileSync('/usr/bin/pdftoppm', ['-png', '-f', '1', '-l', '1', '-r', '150', pdfPath, prefix], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const produced = `${prefix}-1.png`;
      if (!existsSync(produced)) throw new Error(`pdftoppm did not write ${produced}`);
      const dest = path.join(OUT, `${name}.png`);
      writeFileSync(dest, readFileSync(produced));
      // Keep the HTML alongside for Designer inspection / re-print
      writeFileSync(path.join(OUT, `${name}.html`), html);
      results.push({ name, pages, png: dest });
      console.log(`OK  ${name}.png  pages=${pages}`);
    }
  }

  // Full-PDF pages 1–3 (cover, revision, TOC) per division.
  for (const div of DIVS) {
    const name = `print-${div.toLowerCase()}-pages1-3`;
    const ctx = fullDocCtx(div);
    const projectType = String(ctx.projectType);
    const tpl = getOmTemplate(projectType, {
      wetTemplateId: ctx.wetTemplateId as string | undefined,
      psTemplateId: ctx.psTemplateId as string | undefined,
      documentNumber: ctx.documentNumber as string,
      docType: ctx.docType as string,
      blankDocument: ctx.blankDocument as boolean | undefined,
    } as never);
    const bodyHtml = buildOmDocumentHtml({
      ctx: ctx as never,
      cover: coverFor('typical'),
      revisionRows: revRows,
      fields: { s1_1: 'Introduction for pages 1–3 shot.' },
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
    });
    // Assert order in HTML before printing.
    const iCover = bodyHtml.indexOf('class="om-page om-cover"');
    const iRev = bodyHtml.indexOf('class="om-page om-revision"');
    const iToc = bodyHtml.indexOf('class="om-page om-toc"');
    const iBody = bodyHtml.indexOf('<div class="om-body"');
    if (!(iCover >= 0 && iRev > iCover && iToc > iRev && iBody > iToc)) {
      throw new Error(`${name}: page order not cover→revision→TOC→body`);
    }
    const html = letterHtml(bodyHtml, projectType);
    const htmlPath = path.join(work, `${name}.html`);
    const pdfPath = path.join(work, `${name}.pdf`);
    writeFileSync(htmlPath, html);
    chromePrintToPdf(htmlPath, pdfPath);
    const pages = pdfPageCount(pdfPath);
    if (pages < 3) {
      throw new Error(`${name}: expected >=3 pages (cover/rev/TOC), got ${pages}`);
    }
    const prefix = path.join(work, name);
    execFileSync('/usr/bin/pdftoppm', ['-png', '-f', '1', '-l', '3', '-r', '150', pdfPath, prefix], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // pdftoppm zero-pads when total pages ≥ 10 (e.g. -01.png); match either form.
    const producedByPage = new Map<number, string>();
    for (const f of readdirSync(work)) {
      if (!f.startsWith(`${name}-`) || !f.endsWith('.png')) continue;
      const m = f.match(new RegExp(`^${name}-0*([0-9]+)\\.png$`));
      if (!m) continue;
      producedByPage.set(Number(m[1]), path.join(work, f));
    }
    for (const n of [1, 2, 3]) {
      const produced = producedByPage.get(n);
      if (!produced) throw new Error(`pdftoppm did not write page ${n} for ${name} (have: ${[...producedByPage.keys()]})`);
      const dest = path.join(OUT, `${name}-p${n}.png`);
      writeFileSync(dest, readFileSync(produced));
      results.push({ name: `${name}-p${n}`, pages, png: dest });
    }
    writeFileSync(path.join(OUT, `${name}.html`), html);
    writeFileSync(path.join(OUT, `${name}.pdf`), readFileSync(pdfPath));
    console.log(`OK  ${name}  pages=${pages} → p1/p2/p3 PNGs`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`\nWrote ${results.length} shots to ${OUT}`);
for (const r of results) console.log(`  ${r.name}: ${r.pages} page(s) → ${r.png}`);
