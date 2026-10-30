/**
 * Real Chrome evidence for #155: OmBuilderCanvas (gray bars + nav) + Chrome print
 * for FB and TRT-ro 9999997, before and after hide(1.5,1.6)+add/delete custom.
 * Uses the same CDP harness pattern as om-nav-docked-chrome.test.ts.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
)!;
const OUT = path.join(ROOT, 'shots', 'real');
mkdirSync(path.join(OUT, 'before'), { recursive: true });
mkdirSync(path.join(OUT, 'after'), { recursive: true });

// Dynamic imports from src (tsx)
const { selectOmTemplate } = await import('../src/lib/om-template-select.ts');
const { emptySectionOverrides, buildEffectiveToc } = await import('../src/lib/om-section-overrides.ts');
const { buildOmDocumentHtml } = await import('../src/lib/om-document-html.ts');
const { buildPrintCss } = await import('../src/lib/om-pdf-export.ts');
const { brandTableBlue } = await import('../src/lib/brand-logos.ts');
const { emptyCover } = await import('../src/lib/om-front-matter.ts');
const { listXrefTargets } = await import('../src/lib/om-xref.ts');
const { displayDensifiedFromState } = await import('../src/lib/om-major-headings.ts');
const {
  builderEditState,
  hideSectionsEdit,
  addCustomEdit,
  deleteCustomEdit,
  zipBuilderEdit,
} = await import('../src/lib/om-builder-edits.ts');

type Side = 'before' | 'after';
type Book = 'fb' | 'trt-ro';

function ctxFor(book: Book) {
  if (book === 'fb') {
    return {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      projectNumber: '9999997',
      client: 'E2E 9999997',
      description: 'FB section-number proof',
      docType: 'OMM',
      docTypeName: 'O&M Manual',
      revision: '0',
      revisionLabel: 'REV0',
    };
  }
  return {
    documentNumber: 'MCI-TRT-9999997-OMM-REV0',
    projectType: 'TRT',
    projectNumber: '9999997',
    client: 'E2E 9999997',
    description: 'TRT-ro section-number proof',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionLabel: 'REV0',
    wetTemplateId: 'ro-template',
  };
}

function mutate(book: Book, side: Side) {
  const ctx = ctxFor(book);
  const tpl = selectOmTemplate(ctx as never);
  let st = { customs: {} as Record<number, any[]>, numbers: {} as Record<string, string>, hidden: [] as string[] };
  if (side === 'after') {
    const hideIds = tpl.fixed.filter(([, , n]) => n === '1.5' || n === '1.6').map(([id]) => id);
    if (hideIds.length) {
      const e = hideSectionsEdit(tpl, builderEditState(st.customs, st), hideIds);
      st = { customs: zipBuilderEdit(st.customs, e, tpl.fixed), numbers: e.numbers, hidden: e.hidden };
    }
    const add = addCustomEdit(tpl.fixed, builderEditState(st.customs, st), {
      major: 1,
      contextNum: '1',
      level: 2,
      title: 'Shot probe',
      content: 'x',
    });
    if (!('refused' in add)) {
      st = { customs: zipBuilderEdit(st.customs, add, tpl.fixed), numbers: add.numbers, hidden: add.hidden };
      const probe = Object.values(st.customs).flat().find((s: any) => s.title === 'Shot probe');
      if (probe) {
        const del = deleteCustomEdit(tpl.fixed, builderEditState(st.customs, st), { major: 1, id: (probe as any).id });
        st = { customs: zipBuilderEdit(st.customs, del, tpl.fixed), numbers: del.numbers, hidden: del.hidden };
      }
    }
  }
  const overrides = { ...emptySectionOverrides(), numbers: st.numbers, hidden: st.hidden };
  const densified = displayDensifiedFromState({ tpl, customSections: st.customs, sectionOverrides: overrides });
  const densOverrides = { ...overrides, numbers: densified.numbers };
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = 'Body';
  });
  return {
    ctx,
    tpl,
    fields,
    customSections: densified.customSections,
    mediaMap: {},
    sectionOverrides: densOverrides,
    openMajors: { 1: true, 2: true },
    openSubs: Object.fromEntries(
      densified.customSections
        ? [...Object.keys(tpl.parentHeadings || {}), ...Object.keys((tpl as any).SECTION_GROUPS || {})].map((k) => [k, true])
        : [],
    ),
  };
}

const ENTRY = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { builderExtraMajors } from '@/lib/om-custom-buckets';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
function App({ d }) {
  const c = d.ctx;
  const t = getOmTemplate(c.projectType, { wetTemplateId: c.wetTemplateId, docType: c.docType, documentNumber: c.documentNumber });
  const [fields, setFields] = useState(d.fields);
  const [customSections, setCustomSections] = useState(d.customSections);
  const [mediaMap, setMediaMap] = useState(d.mediaMap || {});
  const [so, setSo] = useState(d.sectionOverrides);
  const [ctx, setCtx] = useState(c);
  const [openMajors, setOpenMajors] = useState(d.openMajors || { 1: true, 2: true });
  const [openSubs, setOpenSubs] = useState({});
  const noop = () => {};
  // open all subs once mounted
  React.useEffect?.(() => {}, []);
  return h(OmBuilderCanvas, {
    ctx, fields, setField: (id, v) => setFields((p) => ({ ...p, [id]: v })), customSections, setCustomSections,
    mediaMap, onMediaChange: (id, m) => setMediaMap((p) => ({ ...p, [id]: m })), cover: emptyCover(), setCover: noop,
    revisionRows: defaultRevisionRows(c), createdAt: null, setRevisionRows: noop,
    sectionOverrides: so, setSectionOverrides: setSo, setCtx, handleDocumentNumberChange: noop, handleAddSection: noop,
    handleDeleteCustom: noop, handleMoveCustom: noop, handleChangeLevel: noop, canMove: () => false,
    extraMajors: builderExtraMajors(customSections, t, so.hidden), openMajors, openSubs, setOpenMajors, setOpenSubs,
    toggleMajor: (m) => setOpenMajors((p) => ({ ...p, [m]: !p[m] })), toggleSub: (k) => setOpenSubs((p) => ({ ...p, [k]: !p[k] })),
    hideIds: noop, renameSection: noop, deleteSection: noop, showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '',
    generatePreview: noop, generatePdf: noop, saveDraft: noop, saveBusy: false, pdfBusy: false, draftStatus: '',
  });
}
import React from 'react';
window.__mount = (d) => {
  createRoot(document.getElementById('app')).render(h(App, { d }));
  // expand all subgroup keys after paint
  setTimeout(() => {
    document.querySelectorAll('[data-om-sub-bar]').forEach(() => {});
    const btns = [...document.querySelectorAll('button')];
    // open closed majors if any
  }, 50);
};
`;

async function bundle() {
  const js = await build({
    stdin: { contents: ENTRY, resolveDir: path.join(ROOT, 'src'), loader: 'tsx' },
    absWorkingDir: ROOT,
    tsconfig: path.join(ROOT, 'tsconfig.json'),
    jsx: 'automatic',
    bundle: true,
    write: false,
    format: 'iife',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  const css = await postcss([tailwindcss({ config: path.join(ROOT, 'tailwind.config.ts') })]).process(
    readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8'),
    { from: path.join(ROOT, 'src', 'app', 'globals.css') },
  );
  return { js: js.outputFiles[0].text, css: css.css };
}

async function withChrome<T>(
  width: number,
  htmlPath: string,
  drive: (run: <R>(expr: string) => Promise<R>, send: (m: string, p?: Record<string, unknown>, sid?: string) => Promise<Record<string, unknown>>, sessionId: string) => Promise<T>,
): Promise<T> {
  const dir = mkdtempSync(path.join(tmpdir(), 'om-secnum-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--remote-debugging-pipe',
      `--window-size=${width},1200`,
      `--user-data-dir=${path.join(dir, 'profile')}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  const toChrome = chrome.stdio[3] as Writable;
  const fromChrome = chrome.stdio[4] as Readable;
  let nextId = 0;
  const waiting = new Map<number, { ok: (v: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  let buf = '';
  fromChrome.on('data', (chunk: Buffer) => {
    buf += chunk.toString();
    let end: number;
    while ((end = buf.indexOf('\0')) >= 0) {
      const msg = JSON.parse(buf.slice(0, end));
      buf = buf.slice(end + 1);
      const w = msg.id != null ? waiting.get(msg.id) : undefined;
      if (!w) continue;
      waiting.delete(msg.id);
      if (msg.error) w.fail(new Error(JSON.stringify(msg.error)));
      else w.ok(msg.result);
    }
  });
  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    new Promise<Record<string, unknown>>((ok, fail) => {
      const id = ++nextId;
      waiting.set(id, { ok, fail });
      toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  try {
    const { targetId } = (await send('Target.createTarget', { url: 'about:blank' })) as { targetId: string };
    const { sessionId } = (await send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1200, deviceScaleFactor: 1, mobile: false }, sessionId);
    const run = async <R,>(expression: string): Promise<R> => {
      const res = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)) as {
        result: { value: R };
        exceptionDetails?: { exception?: { description?: string } };
      };
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'page error');
      return res.result.value;
    };
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: pathToFileURL(htmlPath).href }, sessionId);
    await run(`new Promise((r, j) => { const t0 = Date.now(); const t = () => {
      if (document.querySelector('[data-om-sub-bar], #om-nav-pane-toggle, .om-doc-strip, [data-sec], .om-major-heading, .om-sub-heading, body')) return r(true);
      if (Date.now() - t0 > 15000) return j(new Error('load timeout'));
      setTimeout(t, 50);
    }; t(); })`);
    await run('new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 200))');
    return await drive(run, send, sessionId);
  } finally {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exited = new Promise((r) => chrome.once('exit', r));
      send('Browser.close').catch(() => {});
      const timer = setTimeout(() => chrome.kill('SIGKILL'), 10000);
      await exited;
      clearTimeout(timer);
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

function safe(s: string) {
  return s.replace(/<\/(script|style)/gi, '<\\/$1');
}

async function shotCanvas(book: Book, side: Side, { js, css }: { js: string; css: string }) {
  const d = mutate(book, side);
  // open all parent keys as openSubs
  const tpl = selectOmTemplate(d.ctx as never);
  const openSubs: Record<string, boolean> = {};
  for (const k of Object.keys(tpl.parentHeadings || {})) openSubs[k] = true;
  // SECTION_GROUPS keys
  const groups = (tpl as any).SECTION_GROUPS || (tpl as any).sectionGroups || [];
  if (Array.isArray(groups)) for (const g of groups) if (g?.key) openSubs[g.key] = true;
  d.openSubs = openSubs;

  const dir = mkdtempSync(path.join(tmpdir(), 'om-secnum-html-'));
  const file = path.join(dir, 'canvas.html');
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>${safe(css)}</style></head><body class="bg-slate-100"><div id="app"></div>` +
      `<script>${safe(js)}</script><script>window.__mount(${JSON.stringify(d)});</script></body></html>`,
  );
  const prefix = `${book}-9999997`;
  const destDir = path.join(OUT, side);
  await withChrome(1400, file, async (run, send, sessionId) => {
    // Expand major 1 & 2 and all subs via React state is already openMajors; force click toggles that are closed
    await run(`(() => {
      document.querySelectorAll('[data-om-sub-bar]').forEach((el) => {
        const btn = el.closest('button') || el;
        // ensure visible
      });
      const maj = [...document.querySelectorAll('button')].filter(b => /^\\s*\\d+(\\.0)?\\s/.test(b.textContent||''));
      return document.querySelectorAll('[data-om-sub-bar]').length;
    })()`);
    await run('new Promise((r) => setTimeout(r, 150))');

    // Collect bar labels 1.x–2.x
    const bars = await run<{ key: string; text: string }[]>(`([...document.querySelectorAll('[data-om-sub-bar]')].map(el => ({
      key: el.getAttribute('data-om-sub-bar') || '',
      text: (el.textContent || '').replace(/\\s+/g, ' ').trim()
    })))`);
    writeFileSync(path.join(destDir, `${prefix}-gray-bars.json`), JSON.stringify(bars, null, 2));

    // Screenshot gray-bar region: scroll first major into view, clip around bars
    const clip = await run<{ x: number; y: number; width: number; height: number; vw: number; vh: number } | null>(`(() => {
      const bars = [...document.querySelectorAll('[data-om-sub-bar]')];
      if (!bars.length) return null;
      const interesting = bars.filter(b => {
        const t = (b.textContent||'');
        return /^\\s*[12](\\.|\\s)/.test(t) || /Warranty|Installation|Receiving|Temporary/i.test(t);
      });
      const list = interesting.length ? interesting : bars.slice(0, 12);
      list[0].scrollIntoView({ block: 'start' });
      const rects = list.map(b => b.getBoundingClientRect());
      const top = Math.max(0, Math.min(...rects.map(r => r.top)) - 8);
      const bottom = Math.min(window.innerHeight, Math.max(...rects.map(r => r.bottom)) + 8);
      const left = Math.max(0, Math.min(...rects.map(r => r.left)) - 8);
      const right = Math.min(window.innerWidth, Math.max(...rects.map(r => r.right)) + 8);
      return { x: left, y: top, width: Math.max(100, right - left), height: Math.max(40, bottom - top), vw: window.innerWidth, vh: window.innerHeight };
    })()`);
    if (clip) {
      const shot = (await send(
        'Page.captureScreenshot',
        { format: 'png', clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 }, fromSurface: true },
        sessionId,
      )) as { data: string };
      writeFileSync(path.join(destDir, `${prefix}-gray-bars.png`), Buffer.from(shot.data, 'base64'));
    }

    // Full builder with nav open
    await run(`(() => { const t = document.getElementById('om-nav-pane-toggle'); if (t) t.click(); })()`);
    await run('new Promise((r) => setTimeout(r, 200))');
    const full = (await send('Page.captureScreenshot', { format: 'png', fromSurface: true }, sessionId)) as { data: string };
    writeFileSync(path.join(destDir, `${prefix}-builder-with-nav.png`), Buffer.from(full.data, 'base64'));

    // Nav pane crop
    const navClip = await run<{ x: number; y: number; width: number; height: number } | null>(`(() => {
      const nav = document.getElementById('om-nav-pane');
      if (!nav) return null;
      const r = nav.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: Math.min(r.height, window.innerHeight - r.top) };
    })()`);
    if (navClip && navClip.width > 10) {
      const navShot = (await send(
        'Page.captureScreenshot',
        { format: 'png', clip: { ...navClip, scale: 1 }, fromSurface: true },
        sessionId,
      )) as { data: string };
      writeFileSync(path.join(destDir, `${prefix}-nav-headings-app.png`), Buffer.from(navShot.data, 'base64'));
    }

    const navText = await run<string[]>(`([...document.querySelectorAll('#om-nav-pane [role="treeitem"], #om-nav-pane li, #om-nav-pane a')].map(el => (el.textContent||'').replace(/\\s+/g,' ').trim()).filter(Boolean).slice(0, 80))`);
    writeFileSync(path.join(destDir, `${prefix}-nav.txt`), navText.join('\\n'));
  });

  // Machine nav from same densify path as TOC (Designer: nav must match bars)
  {
    const tpl = selectOmTemplate(d.ctx as never);
    const nav = listXrefTargets({
      fixed: tpl.fixed,
      customSections: d.customSections,
      overrides: d.sectionOverrides,
      parentHeadings: tpl.parentHeadings,
    } as never);
    writeFileSync(path.join(destDir, `${prefix}-nav-machine.json`), JSON.stringify(nav.map((n: any) => ({ num: n.num || n.sectionNum, title: n.title || n.label, id: n.id })), null, 2));
  }

  rmSync(dir, { recursive: true, force: true });
  return barsLabel(book, side, destDir, prefix);
}

function barsLabel(book: Book, side: Side, destDir: string, prefix: string) {
  const j = path.join(destDir, `${prefix}-gray-bars.json`);
  const bars = JSON.parse(readFileSync(j, 'utf8')) as { key: string; text: string }[];
  return bars;
}

async function shotPrint(book: Book, side: Side) {
  const d = mutate(book, side);
  const tpl = selectOmTemplate(d.ctx as never);
  const htmlBody = buildOmDocumentHtml({
    ctx: d.ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields: d.fields,
    fixed: tpl.fixed,
    customSections: d.customSections,
    mediaMap: {},
    sectionOverrides: d.sectionOverrides,
  } as never);
  const css = buildPrintCss(brandTableBlue(String(d.ctx.projectType || 'FB')), String(d.ctx.projectType || 'FB'));
  const fullHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${htmlBody}</body></html>`;
  const destDir = path.join(OUT, side);
  const prefix = `${book}-9999997`;
  const htmlPath = path.join(destDir, `${prefix}-print.html`);
  writeFileSync(htmlPath, fullHtml);

  // Chrome print-to-pdf then rasterize first pages via screenshot of print HTML
  const pdfPath = path.join(destDir, `${prefix}-full.pdf`);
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
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('print-to-pdf timeout')); }, 60000);
    p.on('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('print-to-pdf ' + code)); });
  });

  // TOC + §1 body via page screenshots of the print HTML (screen, but same headings)
  const dir = mkdtempSync(path.join(tmpdir(), 'om-print-shot-'));
  const file = path.join(dir, 'print.html');
  // strip page-break for contiguous §1 shot readability
  const contig = fullHtml.replace(/page-break-[^;]+;/g, '');
  writeFileSync(file, contig);
  await withChrome(900, file, async (run, send, sessionId) => {
    // TOC-ish: first headings
    const tocClip = await run<any>(`(() => {
      const toc = document.querySelector('.om-toc, #toc, [data-om-toc]') || document.body;
      const r = (toc === document.body ? document.querySelector('.om-toc-entry, .om-major-heading, h1, h2') : toc)?.getBoundingClientRect?.();
      if (!r) return { x: 0, y: 0, width: 800, height: 1000 };
      // capture top of doc as TOC page proxy
      return { x: 0, y: 0, width: Math.min(850, window.innerWidth), height: Math.min(1100, document.body.scrollHeight) };
    })()`);
    // Find §1 region
    await run(`(() => {
      const el = [...document.querySelectorAll('[data-sec]')].find(e => e.getAttribute('data-sec') === '1');
      if (el) el.scrollIntoView({ block: 'start' });
    })()`);
    await run('new Promise(r => setTimeout(r, 100))');
    const sec1 = await run<any>(`(() => {
      const nodes = [...document.querySelectorAll('[data-sec]')].filter(e => {
        const n = e.getAttribute('data-sec') || '';
        return n === '1' || n.startsWith('1.');
      });
      if (!nodes.length) return null;
      const first = nodes[0].getBoundingClientRect();
      const last = nodes[nodes.length - 1].getBoundingClientRect();
      const top = Math.max(0, first.top - 4);
      const bottom = Math.min(window.innerHeight, last.bottom + 4);
      return { x: 24, y: top, width: Math.min(820, window.innerWidth - 48), height: Math.max(80, bottom - top) };
    })()`);
    const tocShot = (await send(
      'Page.captureScreenshot',
      { format: 'png', clip: { x: 0, y: 0, width: Math.min(850, 900), height: Math.min(1100, 1200), scale: 1 }, fromSurface: true },
      sessionId,
    )) as { data: string };
    writeFileSync(path.join(destDir, `${prefix}-toc.png`), Buffer.from(tocShot.data, 'base64'));
    if (sec1) {
      const bodyShot = (await send(
        'Page.captureScreenshot',
        { format: 'png', clip: { ...sec1, scale: 1 }, fromSurface: true },
        sessionId,
      )) as { data: string };
      writeFileSync(path.join(destDir, `${prefix}-body-sec1.png`), Buffer.from(bodyShot.data, 'base64'));
    }
    // Extract printed §1 heading chain
    const chain = await run<string[]>(`([...document.querySelectorAll('[data-sec]')].map(e => e.getAttribute('data-sec')).filter(n => n === '1' || (n||'').startsWith('1.')))`);
    writeFileSync(path.join(destDir, `${prefix}-print-sec1-chain.json`), JSON.stringify(chain, null, 2));
  });
  rmSync(dir, { recursive: true, force: true });
}

const { js, css } = await bundle();
const summary: any = { sha: process.env.REF || 'local', books: {} };
for (const book of ['fb', 'trt-ro'] as Book[]) {
  summary.books[book] = {};
  for (const side of ['before', 'after'] as Side[]) {
    console.log('canvas', book, side);
    const bars = await shotCanvas(book, side, { js, css });
    console.log('print', book, side);
    await shotPrint(book, side);
    summary.books[book][side] = {
      grayBars: bars.map((b) => b.text),
      printChain: JSON.parse(readFileSync(path.join(OUT, side, `${book}-9999997-print-sec1-chain.json`), 'utf8')),
    };
  }
}
writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
console.log('DONE', JSON.stringify(summary, null, 2));
