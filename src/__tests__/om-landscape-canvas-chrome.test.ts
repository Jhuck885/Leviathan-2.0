/**
 * Landscape sections on the builder canvas, in real Chrome (jsdom has no layout): the real
 * OmBuilderCanvas with the app's Tailwind CSS, at a 1440px and a 1000px window.
 * - Table cells fit their text again when they get narrower (Landscape turned off, a narrower column).
 * - A full page placed after a landscape section keeps the portrait width (it prints portrait).
 * - A landscape fixed section's frame takes no text width: +240px at 1440, the same as portrait at 1000.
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

const LONG = 'Check every seal and fitting for leakage and drops, replace worn Seals, and record all indications and readings on the log sheet';
const table = (id: string) => ({ id, title: 'Schedule', headers: ['Task', 'Frequency', 'Notes'], rows: Array.from({ length: 6 }, () => [LONG, 'Weekly', LONG]) });

/** The book: custom 5.14 + 5.15 (tables of long cells) landscape, a full page after 5.14, fixed 2.1 landscape. */
const BOOK = {
  ctx: {
    documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
    docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
  },
  customSections: {
    0: [{ id: 'cpg', sectionNum: '0', title: 'Full page', level: 1, content: 'Full page body', page: true, insertAfter: '5.14' }],
    5: [
      { id: 'c514', sectionNum: '5.14', title: 'RO Maintenance Schedule', content: '', level: 2 },
      { id: 'c515', sectionNum: '5.15', title: 'RO Cleaning Log Sheet', content: '', level: 2 },
    ],
  },
  mediaMap: { c514: { images: [], alerts: [], tables: [table('t514')] }, c515: { images: [], alerts: [], tables: [table('t515')] } },
  landscape: ['c514', 'c515', 's2_1'],
};

const ENTRY = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { builderExtraMajors } from '@/lib/om-custom-buckets';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
function App({ d }) {
  const c = d.ctx;
  const t = getOmTemplate(c.projectType, { wetTemplateId: c.wetTemplateId, docType: c.docType, documentNumber: c.documentNumber });
  const [fields, setFields] = useState(t.emptyFieldMap());
  const [customSections, setCustomSections] = useState(d.customSections);
  const [mediaMap, setMediaMap] = useState(d.mediaMap);
  const [so, setSo] = useState({ ...emptySectionOverrides(), landscape: d.landscape });
  const [ctx, setCtx] = useState(c);
  const [openMajors, setOpenMajors] = useState({ 2: true, 5: true });
  const [openSubs, setOpenSubs] = useState({ '2.1': true, '2.2': true, '5c': true });
  const noop = () => {};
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
// These cases measure the canvas with the navigation pane closed; om-nav-docked-chrome covers it docked.
window.__mount = (d) => {
  try { localStorage.setItem('mci_om_nav_pane_open', '0'); } catch {}
  createRoot(document.getElementById('app')).render(h(App, { d }));
};
`;

/** Measures the canvas in the page (run with Runtime.evaluate). */
const PROBE = `(() => {
  const box = (id) => document.getElementById('om-sec-' + id).getBoundingClientRect().width;
  const textWidth = (id) => { const el = document.getElementById('om-sec-' + id); const cs = getComputedStyle(el); return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
  // A table cell is a rich-text box (data-om-rich-cell), or its plain textarea fallback.
  const cells = [...document.querySelectorAll('[data-om-rich-cell], textarea[rows="1"]')].filter((t) => !t.closest('#om-sec-revision'));
  return {
    cells: cells.length,
    clipped: cells.filter((t) => t.scrollHeight > t.clientHeight + 1).length,
    c514: box('c514'), c515: box('c515'), page: box('cpg'),
    s2_1: textWidth('s2_1'), s2_1_1: textWidth('s2_1_1'), s2_2: textWidth('s2_2'),
    frame: getComputedStyle(document.getElementById('om-sec-s2_1')).borderTopColor,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`;
const SETTLE = 'new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 150))';
const TOGGLE_OFF = `['c514', 'c515'].forEach((id) => [...document.getElementById('om-sec-' + id).querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.trim() === 'Landscape').click())`;

type Probe = { cells: number; clipped: number; c514: number; c515: number; page: number; s2_1: number; s2_1_1: number; s2_2: number; frame: string; docOverflowX: number };

let bundled: Promise<{ js: string; css: string }> | null = null;
function bundle() {
  bundled ??= (async () => {
    const js = await build({
      stdin: { contents: ENTRY, resolveDir: path.join(ROOT, 'src'), loader: 'tsx' },
      absWorkingDir: ROOT, tsconfig: path.join(ROOT, 'tsconfig.json'), jsx: 'automatic', bundle: true, write: false, format: 'iife',
      define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
      // Node-only branches (e.g. the pdf.js worker path under Node) never run in the page.
      external: ['node:*'],
    });
    const css = await postcss([tailwindcss({ config: path.join(ROOT, 'tailwind.config.ts') })]).process(
      readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8'), { from: path.join(ROOT, 'src', 'app', 'globals.css') });
    return { js: js.outputFiles[0].text, css: css.css };
  })();
  return bundled;
}

/**
 * Opens the canvas in headless Chrome at `width` and hands `drive` a function that runs page
 * script (awaiting promises) and one that resizes the window in place. DevTools protocol over
 * --remote-debugging-pipe (no extra packages).
 */
async function withCanvas<T>(width: number, drive: (run: <R>(expr: string) => Promise<R>, resize: (w: number) => Promise<void>) => Promise<T>): Promise<T> {
  if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the landscape canvas Chrome tests must run in CI');
  const { js, css } = await bundle();
  const dir = mkdtempSync(path.join(tmpdir(), 'om-lc-chrome-'));
  const file = path.join(dir, 'canvas.html');
  const safe = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1');
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>${safe(css)}</style></head><body><div class="min-h-screen"><div id="app"></div></div>` +
      `<script>${safe(js)}</script><script>window.__mount(${JSON.stringify(BOOK)});</script></body></html>`,
  );
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-pipe', `--window-size=${width},1000`,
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
    const resize = async (w: number) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
    };
    const run = async <R,>(expression: string): Promise<R> => {
      const res = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)) as {
        result: { value: R }; exceptionDetails?: { exception?: { description?: string } };
      };
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'page error');
      return res.result.value;
    };
    await resize(width);
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: `file://${file}` }, sessionId);
    await run(`new Promise((r) => { const t = () => (document.getElementById('om-sec-c514') ? r() : setTimeout(t, 50)); t(); })`);
    await run(SETTLE);
    return await drive(run, resize);
  } finally {
    // Close the browser (its helper processes too) before removing its profile.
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

describe.skipIf(!CHROME && !process.env.CI)('landscape sections on the canvas in Chrome', () => {
  it('1440px: wide by 240px; the full page after 5.14 stays portrait; the fixed-section frame costs no text width', async () => {
    const r = await withCanvas(1440, (run) => run<Probe>(PROBE));
    expect(r.cells).toBe(36);
    expect(r.docOverflowX).toBe(0);
    // A landscape custom card is 240px (the extra landscape text width) wider than portrait text.
    expect(r.c514).toBe(r.s2_2 + 240);
    expect(r.c515).toBe(r.s2_2 + 240);
    // 2.1 (own) and 2.1.1 (from 2.1) keep all 240px for text inside their #93C5FD frame.
    expect(r.s2_1).toBe(r.s2_2 + 240);
    expect(r.s2_1_1).toBe(r.s2_2 + 240);
    expect(r.frame).toBe('rgb(147, 197, 253)');
    // The full page placed after 5.14 sits inside the 5.14 card at portrait width (inside its 1px border).
    expect(r.page).toBe(r.s2_2 - 2);
    expect(r.clipped).toBe(0);
  }, 180000);

  it('1000px: no room beside the column, so nothing is wider, and the frame costs no text width', async () => {
    const r = await withCanvas(1000, (run) => run<Probe>(PROBE));
    expect(r.c514).toBe(r.s2_2);
    expect(r.s2_1).toBe(r.s2_2);
    expect(r.page).toBe(r.s2_2 - 2);
    expect(r.clipped).toBe(0);
  }, 180000);

  it('table cells fit their text again after Landscape is turned off, at 1280 and 1440', async () => {
    for (const w of [1280, 1440]) {
      const r = await withCanvas(w, async (run) => {
        await run(TOGGLE_OFF);
        await run(SETTLE);
        return run<Probe>(PROBE);
      });
      expect(r.c514, `${w}`).toBe(r.s2_2);
      expect(r.cells, `${w}`).toBe(36);
      expect(r.clipped, `${w}`).toBe(0);
    }
  }, 180000);

  it('table cells fit their text again when the window gets narrower in place (1440 -> 1100 -> 900)', async () => {
    const clipped = await withCanvas(1440, async (run, resize) => {
      const out: number[] = [];
      for (const w of [1100, 900]) {
        await resize(w);
        await run(SETTLE);
        out.push((await run<Probe>(PROBE)).clipped);
      }
      return out;
    });
    expect(clipped).toEqual([0, 0]);
  }, 180000);
});
