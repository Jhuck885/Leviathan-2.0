/**
 * The navigation pane docked beside the builder canvas, in real Chrome (jsdom has no layout): the real
 * OmBuilderCanvas (with its pane and document strip) and the app's Tailwind CSS.
 * - Docked (1024px and up): the pane takes the left edge under the strip, the column and a landscape card
 *   sit beside it (never under it), centred in the room left, with no sideways scroll and no table cell cut off.
 * - Closing it gives the room back: the column centres in the window and landscape cards widen again.
 * - Below 1024px it floats over the canvas, which does not move.
 * - The toggle is at the left of the strip, before File.
 * - Search: Enter, F3 and Shift+F3 in the search box move one result each (real key presses).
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
window.__mount = (d) => createRoot(document.getElementById('app')).render(h(App, { d }));
`;

/** Measures the pane and the canvas in the page (run with Runtime.evaluate). */
const PROBE = `(() => {
  const r = (el) => (el ? el.getBoundingClientRect() : null);
  const nav = document.getElementById('om-nav-pane');
  const col = r(document.getElementById('om-canvas-root'));
  const card = r(document.getElementById('om-sec-c514'));
  const portrait = r(document.getElementById('om-sec-s2_2'));
  const toggle = r(document.getElementById('om-nav-pane-toggle'));
  const file = r([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'File'));
  const strip = r(document.querySelector('.om-doc-strip'));
  // Table cells in the landscape cards: none cut off (text taller than its cell, or running past the card).
  // A table cell is a rich-text box (data-om-rich-cell), or its plain textarea fallback.
  const cells = [...document.querySelectorAll(['#om-sec-c514', '#om-sec-c515'].flatMap((s) => [s + ' [data-om-rich-cell]', s + ' textarea[rows="1"]']).join(', '))];
  const cardRight = (t) => t.closest('[id^="om-sec-"]').getBoundingClientRect().right;
  return {
    cells: cells.length,
    clipped: cells.filter((t) => t.scrollHeight > t.clientHeight + 1 || t.getBoundingClientRect().right > cardRight(t) + 0.5).length,
    vw: document.documentElement.clientWidth,
    mode: nav ? nav.getAttribute('data-mode') : null,
    nav: nav ? { left: r(nav).left, right: r(nav).right, top: r(nav).top } : null,
    pad: document.documentElement.style.getPropertyValue('--om-nav-pad'),
    scrim: !!document.querySelector('[data-testid="om-nav-scrim"]'),
    col: { left: col.left, right: col.right },
    card: { left: card.left, right: card.right, width: card.width },
    portraitWidth: portrait.width,
    toggleBeforeFile: !!(toggle && file && toggle.right <= file.left),
    toggleFirst: !!(toggle && strip && [...document.querySelectorAll('.om-doc-strip button')].filter((b) => b.getBoundingClientRect().width > 0)[0]?.id === 'om-nav-pane-toggle'),
    stripBottom: strip ? strip.bottom : 0,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`;
const SETTLE = 'new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 150))';
const TOGGLE = `document.getElementById('om-nav-pane-toggle').click()`;

type Box = { left: number; right: number };
type Probe = {
  cells: number; clipped: number; vw: number; mode: string | null; nav: (Box & { top: number }) | null; pad: string; scrim: boolean; col: Box; card: Box & { width: number };
  portraitWidth: number; toggleBeforeFile: boolean; toggleFirst: boolean; stripBottom: number; docOverflowX: number;
};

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
type Press = (key: string, opts?: { shift?: boolean }) => Promise<void>;
async function withCanvas<T>(
  width: number,
  drive: (run: <R>(expr: string) => Promise<R>, resize: (w: number) => Promise<void>, press: Press) => Promise<T>,
): Promise<T> {
  if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the docked navigation pane Chrome tests must run in CI');
  const { js, css } = await bundle();
  const dir = mkdtempSync(path.join(tmpdir(), 'om-nav-chrome-'));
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
    // A real key press (trusted events, run as the browser runs them), to whatever has focus.
    const KEYS: Record<string, { code: string; keyCode: number }> = { F3: { code: 'F3', keyCode: 114 }, Enter: { code: 'Enter', keyCode: 13 } };
    const press: Press = async (key, opts = {}) => {
      const k = { key, ...KEYS[key], windowsVirtualKeyCode: KEYS[key].keyCode, modifiers: opts.shift ? 8 : 0 };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k }, sessionId);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }, sessionId);
    };
    await resize(width);
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: `file://${file}` }, sessionId);
    await run(`new Promise((r) => { const t = () => (document.getElementById('om-sec-c514') ? r() : setTimeout(t, 50)); t(); })`);
    await run(SETTLE);
    return await drive(run, resize, press);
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

/** Room on each side of the column, measured from the pane's edge (or the window's left edge). */
const sides = (p: Probe) => ({ left: p.col.left - (p.nav && p.mode === 'docked' ? p.nav.right : 0), right: p.vw - p.col.right });

function expectDocked(p: Probe, w: number) {
  expect(p.mode, `${w}`).toBe('docked');
  expect(p.scrim, `${w}`).toBe(false);
  expect(p.nav!.left, `${w}`).toBe(0);
  expect(p.nav!.right, `${w}`).toBe(280);
  expect(p.pad, `${w}`).toBe('280px');
  // Under the strip, not over it.
  expect(p.nav!.top, `${w}`).toBeGreaterThanOrEqual(p.stripBottom - 1);
  // The column and a landscape card are beside the pane, never under it.
  expect(p.col.left, `${w}`).toBeGreaterThanOrEqual(p.nav!.right);
  expect(p.card.left, `${w}`).toBeGreaterThanOrEqual(p.nav!.right);
  expect(p.card.right, `${w}`).toBeLessThanOrEqual(p.vw);
  const s = sides(p);
  expect(Math.abs(s.left - s.right), `${w} centred beside the pane`).toBeLessThanOrEqual(1);
  expect(p.docOverflowX, `${w}`).toBe(0);
  expect(p.toggleFirst, `${w}`).toBe(true);
  expect(p.toggleBeforeFile, `${w}`).toBe(true);
  expect(p.cells, `${w} landscape cells`).toBeGreaterThan(0);
  expect(p.clipped, `${w} clipped landscape cells`).toBe(0);
}

describe.skipIf(!CHROME && !process.env.CI)('the navigation pane docked beside the canvas in Chrome', () => {
  it('search: Enter, F3 and Shift+F3 in the search box each move one result', async () => {
    const seen = await withCanvas(1440, async (run, _resize, press) => {
      const status = () => run<string>(`(document.getElementById('om-nav-pane')?.textContent.match(/Result \\d+ of \\d+/) || [''])[0]`);
      await run(`(() => { const i = document.getElementById('om-nav-search'); i.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Maintenance');
        i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await run(SETTLE);
      const out = [await status()];
      for (const [k, shift] of [['Enter', false], ['F3', false], ['F3', true], ['F3', true]] as const) {
        await press(k, { shift });
        await run(SETTLE);
        out.push(await status());
      }
      return out;
    });
    // Typing shows the first; each key one step (F3 in the box is not also taken by the page-wide F3).
    expect(seen).toEqual(['Result 1 of 8', 'Result 2 of 8', 'Result 3 of 8', 'Result 2 of 8', 'Result 1 of 8']);
  }, 180000);

  it('1920, 1440 and 1280: open by default and docked; the column and landscape cards sit beside it', async () => {
    for (const w of [1920, 1440, 1280]) {
      const p = await withCanvas(w, (run) => run<Probe>(PROBE));
      expectDocked(p, w);
      // Room for the landscape extra beside the open pane at 1920.
      if (w === 1920) expect(p.card.width).toBeGreaterThan(p.portraitWidth);
    }
  }, 180000);

  it('1440: closing the pane gives the room back (centred column, landscape 240px wider), opening takes it again', async () => {
    const [open, closed, again] = await withCanvas(1440, async (run) => {
      const out: Probe[] = [await run<Probe>(PROBE)];
      await run(TOGGLE);
      await run(SETTLE);
      out.push(await run<Probe>(PROBE));
      await run(TOGGLE);
      await run(SETTLE);
      out.push(await run<Probe>(PROBE));
      return out;
    });
    expectDocked(open, 1440);
    expect(closed.nav).toBeNull();
    expect(closed.pad).toBe('');
    const s = sides(closed);
    expect(Math.abs(s.left - s.right)).toBeLessThanOrEqual(1);
    expect(closed.card.width).toBe(closed.portraitWidth + 240);
    expect(closed.docOverflowX).toBe(0);
    expect(closed.toggleFirst).toBe(true);
    expectDocked(again, 1440);
    expect(again.col).toEqual(open.col);
  }, 180000);

  it('1100: still docked (closed by default, opened here); the narrower column stays clear of it', async () => {
    const [closed, open] = await withCanvas(1100, async (run) => {
      const out: Probe[] = [await run<Probe>(PROBE)];
      await run(TOGGLE);
      await run(SETTLE);
      out.push(await run<Probe>(PROBE));
      return out;
    });
    expect(closed.nav).toBeNull();
    expectDocked(open, 1100);
    // No room beside the column for the landscape extra.
    expect(open.card.width).toBe(open.portraitWidth);
  }, 180000);

  it('1000: the pane floats over the canvas, which stays where it was', async () => {
    const [closed, open] = await withCanvas(1000, async (run) => {
      const out: Probe[] = [await run<Probe>(PROBE)];
      await run(TOGGLE);
      await run(SETTLE);
      out.push(await run<Probe>(PROBE));
      return out;
    });
    expect(closed.nav).toBeNull();
    expect(open.mode).toBe('overlay');
    expect(open.scrim).toBe(true);
    expect(open.pad).toBe('');
    expect(open.col).toEqual(closed.col);
    expect(open.docOverflowX).toBe(0);
  }, 180000);
});
