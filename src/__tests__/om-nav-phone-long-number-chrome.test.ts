/**
 * A long document number on a phone (390x844, mobile Chrome), with the real OmBuilderCanvas (pane and
 * document strip) and the app's Tailwind CSS. The number wraps inside the strip instead of widening the
 * page; a wider page shifts the visual viewport, so the sticky strip slides off and every jump lands low.
 * - The page is no wider than the phone; the full number shows (no ellipsis).
 * - A Headings jump lands just under the strip (0-8px) and marks the target row current.
 * - A Pages tap marks the tapped page current.
 * Skipped where no Chrome is installed, except in CI (CI set), where a missing Chrome fails.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { describe, expect, it } from 'vitest';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);
const ROOT = path.join(__dirname, '..', '..');
const TARGETS = ['s1_3_1', 's2_2', 's5_3', 's3_1'];
const NUMBER = 'MCI-TRT-9999997-P95MVKXYMGY-OMM-REV0'; // 36 characters

const ENTRY = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { builderExtraMajors } from '@/lib/om-custom-buckets';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { XrefContext } from '@/components/om-xref-context';
import { jumpToXref, openCanvasMajor } from '@/lib/om-xref-jump';
import { listXrefTargets, resolveXref, xrefFullPage } from '@/lib/om-xref';
import { canvasKeyFor } from '@/lib/om-nav-pane';
window.__key = canvasKeyFor;
function App({ c }) {
  const t = getOmTemplate(c.projectType, { wetTemplateId: c.wetTemplateId, psTemplateId: c.psTemplateId, docType: c.docType, documentNumber: c.documentNumber });
  // Empty plh-goby packs to ~7 print pages once keep-head chains empty majors; fill every field so
  // Pages still has >8 buttons and the phone-wide path is exercised (content unchanged vs empty, only denser).
  const [fields, setFields] = useState(() => {
    const empty = t.emptyFieldMap();
    const filler = Array.from({ length: 12 }, (_, i) =>
      'Phone fixture body line ' + (i + 1) + ': pumps, valves, HMI alarms, and maintenance notes for pagination.'
    ).join(' ');
    return Object.fromEntries(Object.keys(empty).map((k) => [k, filler]));
  });
  const [so, setSo] = useState(emptySectionOverrides());
  const [openMajors, setOpenMajors] = useState({ 2: true, 5: true });
  const [openSubs, setOpenSubs] = useState({ '2.1': true, '2.2': true });
  const customSections = {};
  const cover = emptyCover();
  const rows = defaultRevisionRows(c);
  const noop = () => {};
  const model = { fixed: t.fixed, customSections, overrides: so, parentHeadings: t.parentHeadings };
  const openMajor = (major) => openCanvasMajor(major, t.sectionGroups, setOpenMajors, setOpenSubs);
  const xv = { targets: listXrefTargets(model), resolve: (id) => resolveXref(id, model), jump: (id, o) => jumpToXref(id, model, { openMajor, notice: noop, outline: o?.outline, bar: o?.bar }), fullPage: (id) => xrefFullPage(id, model) };
  const buildPreviewHTML = () =>
    buildOmDocumentHtml({ ctx: c, cover, revisionRows: rows, fields, fixed: t.fixed, customSections, mediaMap: {}, sectionOverrides: so });
  return h(XrefContext.Provider, { value: xv }, h(OmBuilderCanvas, {
    ctx: c, fields, setField: (id, v) => setFields((p) => ({ ...p, [id]: v })), customSections, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover, setCover: noop, revisionRows: rows, createdAt: null, setRevisionRows: noop,
    sectionOverrides: so, setSectionOverrides: setSo, setCtx: noop, handleDocumentNumberChange: noop, handleAddSection: noop,
    handleDeleteCustom: noop, handleMoveCustom: noop, handleChangeLevel: noop, canMove: () => false,
    extraMajors: builderExtraMajors(customSections, t, so.hidden), openMajors, openSubs, setOpenMajors, setOpenSubs,
    toggleMajor: (m) => setOpenMajors((p) => ({ ...p, [m]: !p[m] })), toggleSub: (k) => setOpenSubs((p) => ({ ...p, [k]: !p[k] })),
    hideIds: noop, renameSection: noop, deleteSection: noop, showPreview: false, previewRef: { current: null }, buildPreviewHTML,
    generatePreview: noop, generatePdf: noop, saveDraft: noop, saveBusy: false, pdfBusy: false, draftStatus: '',
  }));
}
window.__mount = (c) => createRoot(document.getElementById('app')).render(h(App, { c }));
`;

const CTX = {
  documentNumber: NUMBER, projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
};

let bundled: Promise<{ js: string; css: string }> | null = null;
function bundle() {
  bundled ??= (async () => {
    const js = await build({
      stdin: { contents: ENTRY, resolveDir: path.join(ROOT, 'src'), loader: 'tsx' },
      absWorkingDir: ROOT, tsconfig: path.join(ROOT, 'tsconfig.json'), jsx: 'automatic', bundle: true, write: false, format: 'iife',
      define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const css = await postcss([tailwindcss({ config: path.join(ROOT, 'tailwind.config.ts') })]).process(
      readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8'), { from: path.join(ROOT, 'src', 'app', 'globals.css') });
    return { js: js.outputFiles[0].text, css: css.css };
  })();
  return bundled;
}

const FTX_CTX = {
  documentNumber: 'MCI-PS-9999997-P95MVKXYMG-OMM-REV0', projectType: 'PS', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', psTemplateId: 'ps-go-by',
};

/** Opens the canvas in headless Chrome as a 390x844 phone; `run` evaluates page script (awaiting promises). */
function withPhone<T>(drive: (run: <R>(expr: string) => Promise<R>) => Promise<T>): Promise<T> {
  return withCanvas(390, CTX, drive);
}

/** Opens the canvas in headless Chrome, `width` wide (under 768: a phone, 844 high; else 900 high). */
async function withCanvas<T>(width: number, ctx: Record<string, string>, drive: (run: <R>(expr: string) => Promise<R>) => Promise<T>): Promise<T> {
  const phone = width < 768;
  const height = phone ? 844 : 900;
  if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the phone long-number Chrome test must run in CI');
  const { js, css } = await bundle();
  const dir = mkdtempSync(path.join(tmpdir(), 'om-nav-phone-'));
  const file = path.join(dir, 'canvas.html');
  const safe = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1');
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${safe(css)}</style></head>` +
      `<body><div class="min-h-screen"><div id="app"></div></div><script>${safe(js)}</script><script>window.__mount(${JSON.stringify(ctx)});</script></body></html>`,
  );
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-pipe', `--window-size=${width},${height}`,
      `--user-data-dir=${path.join(dir, 'profile')}`, 'about:blank'],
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
    const run = async <R,>(expression: string): Promise<R> => {
      const res = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)) as {
        result: { value: R }; exceptionDetails?: { exception?: { description?: string } };
      };
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'page error');
      return res.result.value;
    };
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone }, sessionId);
    if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: `file://${file}` }, sessionId);
    await run(WAIT(`document.querySelector('[id^="om-sec-s2"]') && document.getElementById('om-doc-strip')`));
    await run(PAUSE(500));
    return await drive(run);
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

const PAUSE = (ms: number) => `new Promise((r) => setTimeout(r, ${ms}))`;
const WAIT = (cond: string, ms = 30000) =>
  `new Promise((ok, fail) => { const t0 = Date.now(); const t = () => { if (${cond}) ok(true); else if (Date.now() - t0 > ${ms}) fail(new Error('timed out: ' + ${JSON.stringify(cond)})); else setTimeout(t, 50); }; t(); })`;
/** Opens the pane (a drawer on a phone) on a tab. */
const OPEN = (tab: string) => `(async () => {
  const tg = document.getElementById('om-nav-pane-toggle');
  if (tg.getAttribute('aria-expanded') !== 'true') { tg.click(); await ${PAUSE(500)}; }
  document.getElementById('om-nav-tab-${tab}').click(); await ${PAUSE(300)};
})()`;

describe.skipIf(!CHROME && !process.env.CI)('a 36-character document number on a 390px phone, in Chrome', () => {
  it('the page stays phone-wide, a Headings jump lands under the strip, a Pages tap marks that page', async () => {
    const res = await withPhone(async (run) => {
      const strip = await run<{ docW: number; text: string; sw: number; cw: number; right: number; ellipsis: string }>(`(() => {
        const n = document.querySelector('#om-doc-strip span.font-mono'); const r = n.getBoundingClientRect();
        return { docW: document.documentElement.scrollWidth, text: n.textContent, sw: n.scrollWidth, cw: n.clientWidth, right: r.right, ellipsis: getComputedStyle(n).textOverflow };
      })()`);
      // Headings: jump to each target, let the scroll settle, read the offset under the strip and the current row.
      const jumps: { id: string; off: number; current: string | null }[] = [];
      for (const id of TARGETS) {
        await run(OPEN('headings'));
        await run(`(() => { const r = document.querySelector('#om-nav-pane [data-nav-id="${id}"]'); r.scrollIntoView({ block: 'nearest' }); r.click(); })()`);
        await run(PAUSE(2000));
        const off = await run<number>(`document.getElementById('om-sec-${id}').getBoundingClientRect().top - document.getElementById('om-doc-strip').getBoundingClientRect().bottom`);
        await run(OPEN('headings'));
        const current = await run<string | null>(`document.querySelector('#om-nav-pane [aria-current="location"]')?.getAttribute('data-nav-id') ?? null`);
        jumps.push({ id, off, current });
      }
      // Pages: tap a page partway into the book and check it is the one marked current.
      await run(OPEN('pages'));
      await run(WAIT(`document.querySelectorAll('#om-nav-panel-pages button[data-page]').length > 8`, 90000));
      const tapped = await run<string>(`(() => { const b = document.querySelectorAll('#om-nav-panel-pages button[data-page]')[7]; b.scrollIntoView({ block: 'center' }); b.click(); return b.getAttribute('data-page'); })()`);
      await run(PAUSE(2000));
      await run(OPEN('pages'));
      const pageCurrent = await run<string | null>(`document.querySelector('#om-nav-panel-pages button[aria-current="page"]')?.getAttribute('data-page') ?? null`);
      return { strip, jumps, tapped, pageCurrent, docWAfter: await run<number>('document.documentElement.scrollWidth') };
    });
    expect.soft(res.strip.text).toBe(NUMBER);
    expect.soft(res.strip.docW).toBeLessThanOrEqual(390);
    expect.soft(res.docWAfter).toBeLessThanOrEqual(390);
    expect.soft(res.strip.sw).toBeLessThanOrEqual(res.strip.cw);
    expect.soft(res.strip.right).toBeLessThanOrEqual(390);
    expect.soft(res.strip.ellipsis).not.toBe('ellipsis');
    for (const j of res.jumps) {
      expect.soft(j.off, j.id).toBeGreaterThanOrEqual(0);
      expect.soft(j.off, j.id).toBeLessThan(9); // the 8px scroll margin, plus up to a subpixel
      expect.soft(j.current, j.id).toBe(j.id);
    }
    expect.soft(res.pageCurrent).toBe(res.tapped);
  }, 240000);
});

/** Jumps from a Headings row, lets the scroll settle and reads where it landed and which row is marked. */
const JUMP = (id: string) => `(async () => {
  await ${OPEN('headings')};
  const r = document.querySelector('#om-nav-pane [data-nav-id="${id}"]'); r.scrollIntoView({ block: 'nearest' }); r.click();
  await ${PAUSE(2500)};
  const strip = document.getElementById('om-doc-strip').getBoundingClientRect().bottom;
  const el = document.getElementById('om-sec-' + window.__key(${JSON.stringify(id)}));
  // The dark bar over a major's card: the one whose heading reads "Section <its number>".
  const major = (r.getAttribute('title') || '').trim().split(/[\\s.]/)[0];
  const bar = [...document.querySelectorAll('h2')].find((h) => new RegExp('^Section ' + major + '\\\\b', 'i').test(h.textContent.trim()))?.parentElement;
  const root = document.documentElement;
  const out = { id: ${JSON.stringify(id)}, off: el ? el.getBoundingClientRect().top - strip : null, barOff: bar ? bar.getBoundingClientRect().top - strip : null,
    barText: bar ? bar.textContent.trim().slice(0, 40) : null, atEnd: Math.ceil(window.scrollY + window.innerHeight) >= root.scrollHeight - 1 };
  await ${OPEN('headings')};
  out.current = document.querySelector('#om-nav-pane [aria-current="location"]')?.getAttribute('data-nav-id') ?? null;
  return out;
})()`;

describe.skipIf(!CHROME && !process.env.CI)('Headings jumps at 1280 and 390, WET and Flowtronex, in Chrome', () => {
  for (const [name, ctx] of [['WET', CTX], ['Flowtronex', FTX_CTX]] as const) {
    for (const width of [1280, 390]) {
      it(`${name} ${width}: a level-1 jump shows its SECTION bar just under the strip, a level-2 jump lands as before, the last section stays marked`, async () => {
        const res = await withCanvas(width, ctx, async (run) => {
          await run(OPEN('headings'));
          const rows = await run<{ id: string; level: string; title: string }[]>(
            `[...document.querySelectorAll('#om-nav-pane [role="treeitem"]')].map((r) => ({ id: r.getAttribute('data-nav-id'), level: r.getAttribute('aria-level'), title: r.getAttribute('title') }))`,
          );
          const level1 = rows.find((r) => r.level === '1' && /^2(\.0)?\b/.test(r.title.trim()))!.id;
          const level2 = rows.find((r) => r.id === 's3_1')?.id ?? rows.find((r) => r.level === '2')!.id;
          const last = rows[rows.length - 1].id;
          const num = await run<{ wrap: string }>(`({ wrap: getComputedStyle(document.querySelector('#om-doc-strip span.font-mono')).overflowWrap })`);
          // Flowtronex 10.0: a long title, so its bar takes two lines on a phone.
          const extra = rows.find((r) => r.level === '1' && r.id === 's10' && ctx === FTX_CTX)?.id;
          const jumps = [];
          for (const id of [level1!, level2, last, ...(extra ? [extra] : [])]) jumps.push(await run<{ id: string; off: number | null; barOff: number | null; barText: string | null; atEnd: boolean; current: string | null }>(JUMP(id)));
          return { num, jumps };
        });
        const [l1, l2, end, l1b] = res.jumps;
        if (l1b) {
          // Near the end of this short test book it may not reach the strip; it is still the one marked.
          if (!l1b.atEnd) expect.soft(l1b.barOff, l1b.id).toBeGreaterThanOrEqual(8);
          if (!l1b.atEnd) expect.soft(l1b.barOff, l1b.id).toBeLessThan(9);
          expect.soft(l1b.current, l1b.id).toBe(l1b.id);
        }
        // The document number: wraps anywhere on a phone; from md up it is as before (one line, truncated).
        expect.soft(res.num.wrap).toBe(width < 768 ? 'anywhere' : 'normal');
        // Level 1: the dark SECTION bar lands 8px under the strip (plus up to a subpixel), not its first row.
        expect.soft(l1.barText, l1.id).toMatch(/^Section 2/i);
        expect.soft(l1.barOff, l1.id).toBeGreaterThanOrEqual(8);
        expect.soft(l1.barOff, l1.id).toBeLessThan(9);
        expect.soft(l1.current, l1.id).toBe(l1.id);
        // Level 2: the section heading itself, 8px under the strip (less a subpixel), as before.
        expect.soft(l2.off, l2.id).toBeGreaterThanOrEqual(7);
        expect.soft(l2.off, l2.id).toBeLessThan(9);
        expect.soft(l2.current, l2.id).toBe(l2.id);
        // The last section cannot scroll up to the strip: it is still the one marked.
        expect.soft(end.current, end.id).toBe(end.id);
      }, 240000);
    }
  }
});
