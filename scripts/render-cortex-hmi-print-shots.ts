/**
 * Real Chrome print shots for Cortex-shaped FloBoy 9999997:
 * TOC page(s) + full-page body showing 4.4 → empty 4.5 HMI → 5.0 spacing.
 *
 *   OUT=... LABEL=after \
 *     ./node_modules/.bin/vite-node --config vitest.config.ts scripts/render-cortex-hmi-print-shots.ts
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { emptyCover } from '../src/lib/om-front-matter';
import { buildOmDocumentHtml } from '../src/lib/om-document-html';
import { buildPrintCss } from '../src/lib/om-pdf-export';
import { brandTableBlue } from '../src/lib/brand-logos';
import { selectOmTemplate } from '../src/lib/om-template-select';
import { emptySectionOverrides, buildEffectiveToc, type SectionOverrides } from '../src/lib/om-section-overrides';
import { listXrefTargets, type XrefModel } from '../src/lib/om-xref';
import { displayDensifiedFromState } from '../src/lib/om-major-headings';

const OUT = process.env.OUT || path.resolve(process.cwd(), '../shots/real/after');
const LABEL = process.env.LABEL || 'after';
const CHROME = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
].find((p): p is string => !!p && existsSync(p));

if (!CHROME) {
  console.error('No Chrome found');
  process.exit(1);
}

const FIXTURE_PATH = path.resolve(process.cwd(), 'src/fixtures/cortex-outline-inclusion.json');
const FIXTURE = existsSync(FIXTURE_PATH)
  ? JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
  : null;

// Inline fallback (for before worktree without the fixture file)
const FALLBACK = {
  numbers: {
    s1: '1', s2: '3', s3: '4', s4: '5', s5: '6', s6: '7', s7: '8', s8: '9', s9: '10', s10: '11', s11: '12',
    s1_1: '1.1', s1_2: '1.2', s1_4: '1.4', s1_5: '1.6', s1_6: '1.7',
    s2_1: '3.1', s2_2: '3.2', s2_3: '3.3', s2_4: '3.4', s2_5: '3.5', s2_6: '3.6',
    s3_1: '4.1', s3_2: '4.2', s3_3: '4.3', s3_4: '4.4', s3_5: '4.5',
    s4_1: '5.1', s4_2: '5.2', s4_3: '5.3', s4_4: '5.4', s4_5: '5.5', s4_6: '5.6', s4_7: '5.7',
    s5_1: '6.1',
    s1_3_1: '1.3.1', s1_3_2: '1.3.2', s1_3_3: '1.3.3', s1_3_4: '1.3.4', s1_3_5: '1.3.5', s1_3_6: '1.3.6',
    s1_7_1: '1.8.1', s1_7_2: '1.8.2',
    'parent:1.3': '1.3', 'parent:1.7': '1.8',
  },
  hidden: [] as string[],
  emptyFieldIds: ['s3_5'],
  customs: {
    '1': [
      { id: 'c1793289343234643', level: 2, sectionNum: '1.5', title: 'Component Specification', content: '', insertAfter: '1.4' },
    ],
    '12': [
      { id: 'c1793300736391158', level: 1, sectionNum: '2', title: 'Technical Specifications', content: 'Tech L1', insertAfter: '1.8.2' },
      { id: 'c1793300781344652', level: 2, sectionNum: '2.1', title: 'System Description', content: 'Custom body', insertAfter: '12' },
    ],
  },
};

const fx = FIXTURE || FALLBACK;

mkdirSync(OUT, { recursive: true });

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

function letterHtml(body: string): string {
  const css = buildPrintCss(brandTableBlue('FB'), 'FB');
  return `<!doctype html><html><head><meta charset="utf-8"/>
<title>cortex-fb-9999997-${LABEL}</title>
<style>
${css}
</style></head><body><div id="om-root">${absolutizeBranding(body)}</div></body></html>`;
}

function chromePrintToPdf(htmlPath: string, pdfPath: string) {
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
    { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 }
  );
}

function pdfPageCount(pdfPath: string): number {
  const out = execFileSync('/usr/bin/pdfinfo', [pdfPath], { encoding: 'utf8' });
  const m = out.match(/^Pages:\s+(\d+)/m);
  if (!m) throw new Error(`pdfinfo: no Pages for ${pdfPath}`);
  return Number(m[1]);
}

const ctx = {
  documentNumber: 'MCI-FB-9999997-OMM-REV0',
  projectType: 'FB',
  projectNumber: '9999997',
  client: 'Cortex Local',
  description: 'FloBoy 9999997 Cortex-like',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'Issued for review',
  psTemplateId: 'ps-go-by',
};

const tpl = selectOmTemplate(ctx as never);
const customs = fx.customs as Record<string, unknown[]>;
const overrides: SectionOverrides = {
  ...emptySectionOverrides(),
  numbers: { ...fx.numbers },
  hidden: [...(fx.hidden || [])],
};
const fields: Record<string, string> = {};
tpl.fixed.forEach(([id]: [string, ...unknown[]]) => {
  fields[id] = (fx.emptyFieldIds || []).includes(id) ? '' : 'Body ' + id;
});

const densified = displayDensifiedFromState({
  tpl,
  customSections: customs as never,
  sectionOverrides: overrides,
});
const densOverrides = { ...overrides, numbers: densified.numbers };
const toc = buildEffectiveToc(
  tpl.officialToc,
  tpl.fixed,
  densOverrides,
  densified.customSections
);
const nav = listXrefTargets({
  fixed: tpl.fixed,
  customSections: densified.customSections,
  overrides: densOverrides,
  parentHeadings: tpl.parentHeadings,
} as XrefModel);

const bodyHtml = buildOmDocumentHtml({
  ctx: ctx as never,
  cover: emptyCover(),
  revisionRows: [
    {
      issue: '0',
      revision: '0',
      date: '10/29/2026',
      revisedSections: '',
      description: 'Issued for review',
    },
  ],
  fields,
  fixed: tpl.fixed,
  customSections: customs as never,
  mediaMap: {},
  sectionOverrides: overrides,
} as never);

const html = letterHtml(bodyHtml);
const work = mkdtempSync(path.join(tmpdir(), 'cortex-hmi-shots-'));
const htmlPath = path.join(work, 'doc.html');
const pdfPath = path.join(work, 'doc.pdf');
writeFileSync(htmlPath, html);
chromePrintToPdf(htmlPath, pdfPath);
const pages = pdfPageCount(pdfPath);
console.log(`PDF pages=${pages}`);

const prefix = path.join(work, 'doc');
execFileSync('/usr/bin/pdftoppm', ['-png', '-r', '150', pdfPath, prefix], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

const producedByPage = new Map<number, string>();
for (const f of readdirSync(work)) {
  if (!f.startsWith('doc-') || !f.endsWith('.png')) continue;
  const m = f.match(/^doc-0*([0-9]+)\.png$/);
  if (!m) continue;
  producedByPage.set(Number(m[1]), path.join(work, f));
}

// Find TOC page(s): look for "TABLE OF CONTENTS" or "4.5" near HMI in raster via... we use HTML page markers.
// Simpler: dump all pages, then identify TOC vs body by searching PDF text with pdftotext.
function pageText(n: number): string {
  try {
    return execFileSync('/usr/bin/pdftotext', ['-f', String(n), '-l', String(n), pdfPath, '-'], {
      encoding: 'utf8',
    });
  } catch {
    return '';
  }
}

const tocPages: number[] = [];
const body45Pages: number[] = [];
for (let n = 1; n <= pages; n++) {
  const t = pageText(n);
  if (/table of contents/i.test(t) || (/\b4\.5\b/.test(t) && /HMI/i.test(t) && /4\.4/.test(t) && !/Body s3_4/.test(t))) {
    // TOC pages list numbers without body text
    if (/table of contents/i.test(t) || (!/Body s3_/.test(t) && /\b4\.5\b/.test(t) && /\b4\.4\b/.test(t))) {
      tocPages.push(n);
    }
  }
  if (/4\.5/.test(t) && /HMI/i.test(t) && /Body s3_/.test(t)) {
    body45Pages.push(n);
  }
}

// Fallback: scan HTML for page breaks is hard; use text heuristics more loosely
if (tocPages.length === 0) {
  for (let n = 1; n <= pages; n++) {
    const t = pageText(n);
    if (/table of contents/i.test(t)) tocPages.push(n);
  }
}
if (body45Pages.length === 0) {
  for (let n = 1; n <= pages; n++) {
    const t = pageText(n);
    if (/HMI Touch/i.test(t) && /4\.5/.test(t)) body45Pages.push(n);
  }
}

console.log('TOC pages:', tocPages);
console.log('Body 4.5 pages:', body45Pages);

function copyPage(n: number, destName: string) {
  const src = producedByPage.get(n);
  if (!src) throw new Error(`missing page ${n}`);
  const dest = path.join(OUT, destName);
  writeFileSync(dest, readFileSync(src));
  console.log(`OK  ${destName} (pdf p${n})`);
  return dest;
}

const tocOut: string[] = [];
for (let i = 0; i < tocPages.length; i++) {
  tocOut.push(copyPage(tocPages[i], `fb-9999997-toc${tocPages.length > 1 ? `-p${i + 1}` : ''}.png`));
}
if (tocPages.length === 0) {
  // save pages 3-4 as likely TOC (cover=1, rev=2)
  for (const n of [3, 4]) {
    if (producedByPage.has(n)) tocOut.push(copyPage(n, `fb-9999997-toc-p${n}.png`));
  }
}

const bodyOut: string[] = [];
for (let i = 0; i < body45Pages.length; i++) {
  const name =
    body45Pages.length === 1
      ? 'fb-9999997-body-4.4-4.5-print.png'
      : `fb-9999997-body-4.4-4.5-print-p${i + 1}.png`;
  bodyOut.push(copyPage(body45Pages[i], name));
}
// Also keep a 5.0-adjacent print page when present after HMI page
for (const n of body45Pages) {
  if (producedByPage.has(n + 1)) {
    bodyOut.push(copyPage(n + 1, 'fb-9999997-body-5.0-print.png'));
    break;
  }
}
if (body45Pages.length === 0) {
  // dump middle pages for inspection
  for (let n = 5; n <= Math.min(pages, 12); n++) {
    if (producedByPage.has(n)) bodyOut.push(copyPage(n, `fb-9999997-body-cand-p${n}.png`));
  }
}

writeFileSync(path.join(OUT, 'fb-9999997-full.html'), html);
writeFileSync(path.join(OUT, 'fb-9999997-full.pdf'), readFileSync(pdfPath));
writeFileSync(
  path.join(OUT, 'fb-9999997-toc-nav.json'),
  JSON.stringify(
    {
      label: LABEL,
      sha: process.env.SHOT_SHA || 'unknown',
      tocCount: toc.length,
      navCount: nav.length,
      toc: toc.map((e) => ({ num: e.num, title: e.title, id: e.id })),
      nav: nav.map((t) => ({ num: t.num, title: t.title, id: t.id })),
      tocHas45: toc.some((e) => String(e.num) === '4.5'),
      navHas45: nav.some((t) => String(t.num) === '4.5'),
      tocHas50ish: toc.some((e) => String(e.num) === '5' || String(e.num) === '5.0'),
      printHas45: /4\.5/.test(bodyHtml) && /HMI/i.test(bodyHtml),
    },
    null,
    2
  )
);


// Contiguous 4.4→4.5→5.0 body shot (strip print page-breaks) for spacing evidence
const contigBody = bodyHtml
  .replace(/page-break-before\s*:\s*always\s*;?/gi, 'page-break-before:auto;')
  .replace(/break-before\s*:\s*page\s*;?/gi, 'break-before:auto;')
  .replace(/page-break-after\s*:\s*always\s*;?/gi, 'page-break-after:auto;')
  .replace(/break-after\s*:\s*page\s*;?/gi, 'break-after:auto;');
const contigCss =
  buildPrintCss(brandTableBlue('FB'), 'FB') +
  `
  @page { size: letter; margin: 0.5in; }
  .om-major-section, tr.om-major-break, .om-solo-page, .om-revision, .om-toc, .om-pack-break {
    page-break-before: auto !important; break-before: auto !important;
    page-break-after: auto !important; break-after: auto !important;
  }
`;
function letterHtmlContig(body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${contigCss}</style></head><body>${body}</body></html>`;
}
const contigHtmlPath = path.join(work, 'contig.html');
const contigDoc = letterHtmlContig(contigBody);
writeFileSync(contigHtmlPath, contigDoc);
writeFileSync(path.join(OUT, 'fb-9999997-body-4.4-4.5-5.0.html'), contigDoc);
const contigPdf = path.join(work, 'contig.pdf');
chromePrintToPdf(contigHtmlPath, contigPdf);
const contigPrefix = path.join(work, 'contig');
execFileSync('/usr/bin/pdftoppm', ['-png', '-r', '150', contigPdf, contigPrefix], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let contigHit: string | null = null;
for (const f of readdirSync(work).filter((x) => x.startsWith('contig-') && x.endsWith('.png')).sort()) {
  const n = Number((f.match(/contig-0*([0-9]+)/) || [])[1]);
  if (!n) continue;
  let txt = '';
  try {
    txt = execFileSync('/usr/bin/pdftotext', ['-f', String(n), '-l', String(n), contigPdf, '-'], {
      encoding: 'utf8',
    });
  } catch {
    /* */
  }
  if (/4\.5/.test(txt) && /HMI/i.test(txt) && /Body s3_/.test(txt) && /4\.4/.test(txt) && (/5\.0/.test(txt) || /Maintenance/i.test(txt))) {
    contigHit = path.join(work, f);
    break;
  }
}
if (contigHit) {
  writeFileSync(path.join(OUT, 'fb-9999997-body-4.4-4.5-5.0.png'), readFileSync(contigHit));
  console.log('OK  fb-9999997-body-4.4-4.5-5.0.png (contiguous)');
} else {
  console.warn('WARN: contiguous body page not found; dumping contig pages');
  for (const f of readdirSync(work).filter((x) => x.startsWith('contig-') && x.endsWith('.png'))) {
    console.warn(' ', f);
  }
}

// Also write a nav-list HTML for Chrome screenshot of the outline (not the builder chrome, but numbers)
const navHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Headings nav — ${LABEL}</title>
<style>
body{font:13px/1.35 system-ui,sans-serif;margin:0;background:#0f172a;color:#e2e8f0}
.panel{width:320px;min-height:100vh;background:#1e293b;border-right:1px solid #334155;padding:12px 0}
h1{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin:0 16px 8px;font-weight:600}
.item{padding:4px 16px;display:flex;gap:8px;align-items:baseline}
.item:hover{background:#334155}
.num{color:#38bdf8;font-variant-numeric:tabular-nums;min-width:2.8em;font-weight:600}
.title{color:#f1f5f9}
.hmi{background:#0ea5e920;outline:1px solid #0ea5e9}
.meta{margin:12px 16px;font-size:11px;color:#64748b}
</style></head><body>
<div class="panel">
<h1>Headings</h1>
<p class="meta">${LABEL} · MCI-FB-9999997 · ${nav.length} entries</p>
${nav
  .map((t) => {
    const isHmi = /HMI/i.test(String(t.title)) || String(t.num) === '4.5';
    return `<div class="item${isHmi ? ' hmi' : ''}"><span class="num">${t.num}</span><span class="title">${escapeHtml(String(t.title))}</span></div>`;
  })
  .join('\n')}
</div>
</body></html>`;
function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
writeFileSync(path.join(OUT, 'fb-9999997-nav-headings.html'), navHtml);

rmSync(work, { recursive: true, force: true });
console.log(`\nWrote shots to ${OUT}`);
console.log(`TOC entries: ${toc.length}; nav entries: ${nav.length}`);
