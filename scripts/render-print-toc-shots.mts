/**
 * Designer shots for lev2-print-toc-section-list: real Chrome print-to-PDF
 * for every template on 9999997 — TOC page + body §1 heading chain.
 * Side is chosen by REF env: "before" (main libs) vs "after" (working tree).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getOmTemplate, ftxOmTemplate } from '../src/lib/om-template.ts';
import { emptySectionOverrides } from '../src/lib/om-section-overrides.ts';
import { buildOmDocumentHtml } from '../src/lib/om-document-html.ts';
import { buildPrintCss } from '../src/lib/om-pdf-export.ts';
import { brandTableBlue } from '../src/lib/brand-logos.ts';
import { emptyCover } from '../src/lib/om-front-matter.ts';
import {
  builderEditState,
  hideSectionsEdit,
  zipBuilderEdit,
} from '../src/lib/om-builder-edits.ts';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
)!;
const SIDE = (process.env.REF === 'before' ? 'before' : 'after') as 'before' | 'after';
const OUT = path.join(ROOT, 'shots', SIDE);
mkdirSync(OUT, { recursive: true });

type Case = {
  key: string;
  projectType: string;
  ctx: Record<string, unknown>;
  forceFixed?: boolean;
  hide15_16?: boolean;
};

const CASES: Case[] = [
  {
    key: 'wet',
    projectType: 'WET',
    ctx: {
      documentNumber: 'MCI-WET-9999997-OMM-REV0',
      projectType: 'WET',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'WET print-toc shot',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    key: 'fb',
    projectType: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'FB print-toc shot',
      docType: 'OMM',
    },
  },
  {
    key: 'ps',
    projectType: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'PS print-toc shot',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    },
  },
  {
    key: 'trt',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'TRT plh-goby print-toc shot',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    key: 'trt-ro',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'TRT ro-template print-toc shot',
      docType: 'OMM',
      wetTemplateId: 'ro-template',
    },
  },
  {
    key: 'cp',
    projectType: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'CP print-toc shot',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    },
  },
  {
    key: 'pcn',
    projectType: 'PCN',
    ctx: {
      documentNumber: 'MCI-PCN-9999997-OMM-REV0',
      projectType: 'PCN',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'PCN print-toc shot',
      docType: 'OMM',
    },
  },
  {
    key: 'wsp',
    projectType: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'WSP print-toc shot',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    },
  },
  {
    key: 'mismatch-trt-ftx',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'Must1 mismatch TRT-plh + FTX fixed',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
    forceFixed: true,
    hide15_16: true,
  },
];

async function printToPdf(htmlPath: string, pdfPath: string) {
  await new Promise<void>((resolve, reject) => {
    const p = spawn(
      CHROME,
      [
        '--headless=old',
        '--no-sandbox',
        '--disable-gpu',
        `--print-to-pdf=${pdfPath}`,
        '--print-to-pdf-no-header',
        pathToFileURL(htmlPath).href,
      ],
      { stdio: 'ignore' },
    );
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error('print-to-pdf timeout'));
    }, 90000);
    p.on('exit', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error('print-to-pdf ' + code));
    });
  });
}

const summary: Record<string, unknown> = { side: SIDE, cases: {} };

for (const c of CASES) {
  const tpl = getOmTemplate(c.projectType, c.ctx as never);
  const fixed = c.forceFixed ? ftxOmTemplate().fixed : tpl.fixed;
  let numbers: Record<string, string> = {};
  let hidden: string[] = [];
  let customs: Record<number, unknown[]> = {};
  if (c.hide15_16) {
    const hideIds = fixed.filter(([, , n]) => n === '1.5' || n === '1.6').map(([id]) => id);
    if (hideIds.length) {
      const e = hideSectionsEdit(
        { ...tpl, fixed } as never,
        builderEditState({}, {}),
        hideIds,
      );
      numbers = e.numbers;
      hidden = e.hidden;
      customs = zipBuilderEdit({}, e, fixed) as never;
    }
  }
  const overrides = { ...emptySectionOverrides(), numbers, hidden };
  const fields: Record<string, string> = {};
  fixed.forEach(([id]) => {
    fields[id] = 'Body';
  });
  const htmlBody = buildOmDocumentHtml({
    ctx: c.ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed,
    customSections: customs,
    mediaMap: {},
    sectionOverrides: overrides,
  } as never);
  const css = buildPrintCss(brandTableBlue(String(c.ctx.projectType || 'FB')), String(c.ctx.projectType || 'FB'));
  const fullHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${htmlBody}</body></html>`;
  const prefix = `${c.key}-9999997`;
  const htmlPath = path.join(OUT, `${prefix}-print.html`);
  const pdfPath = path.join(OUT, `${prefix}-full.pdf`);
  writeFileSync(htmlPath, fullHtml);

  const toc = [...htmlBody.matchAll(/data-toc-sec="([^"]+)"/g)].map((m) => m[1]);
  const print = [...htmlBody.matchAll(/data-sec="([^"]+)"/g)].map((m) => m[1]);
  const sec1 = print.filter((n) => n === '1' || n.startsWith('1.'));
  const tocMissing = toc.filter((t) => !print.includes(t));
  writeFileSync(path.join(OUT, `${prefix}-toc-nums.json`), JSON.stringify(toc, null, 2));
  writeFileSync(path.join(OUT, `${prefix}-print-nums.json`), JSON.stringify(print, null, 2));
  writeFileSync(path.join(OUT, `${prefix}-sec1-chain.json`), JSON.stringify(sec1, null, 2));

  console.log(SIDE, c.key, 'pdf…', 'toc', toc.length, 'print', print.length, 'toc∉print', tocMissing.join(',') || '-');
  await printToPdf(htmlPath, pdfPath);

  (summary.cases as Record<string, unknown>)[c.key] = {
    tocCount: toc.length,
    printCount: print.length,
    tocMissingFromPrint: tocMissing,
    sec1Chain: sec1,
    hasWarrantyParent: sec1.includes('1.5') || sec1.includes('1.7'),
    pdf: path.relative(ROOT, pdfPath),
  };
}

writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
console.log('DONE', SIDE, Object.keys(summary.cases as object).join(','));
