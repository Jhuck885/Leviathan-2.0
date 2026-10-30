/**
 * Real Chrome shots for #158 alert-in-cell (Designer).
 * Editor: CDP --remote-debugging-pipe (same harness as #157 / om-nav-docked-chrome).
 * Print: --headless=old --print-to-pdf (same as #156/#157 print shots; no user-data-dir).
 * Text-PDF shots are kept from writeOmPdfBytes (already verified).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { brandTableBlue } from '../src/lib/brand-logos.ts';
import { buildPrintCss } from '../src/lib/om-pdf-export.ts';
import { renderSectionTableHtml } from '../src/lib/om-preview-media.ts';
import { serializeCellAlert, type SectionTable } from '../src/lib/om-media.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'shots', 'alert-in-cell');
const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(
  (p): p is string => !!p && existsSync(p),
)!;
mkdirSync(OUT, { recursive: true });

const ALERT_MSG =
  'Risk of injury from rotating fan blades. Remove all power to the fans before opening the fan grill.';
const MARKER = serializeCellAlert('WARNING', ALERT_MSG);

function filterFansTable(): SectionTable {
  return {
    id: 'tbl_filter_fans',
    title: 'Table 5-1 - Filter Fans',
    headers: ['Component', 'Maintenance'],
    rows: [
      ['Filter Fans', `Inspect monthly.\n${MARKER}\nReplace filters as required.`],
      ['Inlet Screens', 'Clean quarterly.'],
    ],
    rowKinds: ['data', 'data'],
    colWidths: [30, 70],
  } as SectionTable;
}

function safe(s: string) {
  return s.replace(/<\/(script|style)/gi, '<\\/$1');
}

async function withChrome<T>(
  width: number,
  htmlPath: string,
  drive: (
    run: <R>(expr: string) => Promise<R>,
    send: (m: string, p?: Record<string, unknown>, sid?: string) => Promise<Record<string, unknown>>,
    sessionId: string,
  ) => Promise<T>,
): Promise<T> {
  const dir = mkdtempSync(path.join(tmpdir(), 'om-alert-cdp-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--remote-debugging-pipe',
      `--window-size=${width},900`,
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
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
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
      if (document.querySelector('[data-om-cell-alert], .om-safety-alert--bare, table.om-grid')) return r(true);
      if (Date.now() - t0 > 20000) return j(new Error('load timeout'));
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

async function bundleEditor() {
  const ENTRY = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OmCellSafetyAlert } from '@/components/OmCellSafetyAlert';
import type { SafetyAlertType } from '@/lib/om-media';

function CellEditor({ initialType, initialMessage, book }) {
  const [type, setType] = useState(initialType);
  const [message, setMessage] = useState(initialMessage);
  return h('div', { className: 'max-w-3xl mx-auto p-6 bg-slate-100 min-h-screen' },
    h('div', { className: 'text-xs text-slate-500 mb-2' }, book + ' · MCI-' + book + '-9999997-OMM-REV0 · Table 5-1 Filter Fans'),
    h('div', { className: 'bg-white border border-slate-300 shadow-sm' },
      h('div', { className: 'px-3 py-2 border-b border-slate-200 text-sm font-semibold text-slate-800' }, 'Table 5-1 - Filter Fans'),
      h('table', { className: 'w-full text-[12px] border-collapse' },
        h('thead', null,
          h('tr', { className: 'bg-slate-50' },
            h('th', { className: 'border border-slate-300 px-2 py-1 text-left w-[30%]' }, 'Component'),
            h('th', { className: 'border border-slate-300 px-2 py-1 text-left' }, 'Maintenance'),
          ),
        ),
        h('tbody', null,
          h('tr', null,
            h('td', { className: 'border border-slate-300 px-2 py-1 align-top font-medium' }, 'Filter Fans'),
            h('td', { className: 'border border-slate-300 px-2 py-1 align-top' },
              h('div', { className: 'mb-1' }, 'Inspect monthly.'),
              h(OmCellSafetyAlert, {
                type, message,
                onChange: (p) => { if (p.type) setType(p.type); if (p.message != null) setMessage(p.message); },
                onRemove: () => setMessage(''),
              }),
              h('div', { className: 'mt-1' }, 'Replace filters as required.'),
            ),
          ),
          h('tr', null,
            h('td', { className: 'border border-slate-300 px-2 py-1' }, 'Inlet Screens'),
            h('td', { className: 'border border-slate-300 px-2 py-1' }, 'Clean quarterly.'),
          ),
        ),
      ),
      h('div', { className: 'px-3 py-2 border-t border-slate-200 text-[11px] text-slate-500' },
        'Cell menu → Insert safety alert → WARNING (shared SAFETY_ALERT_TYPES list)'),
    ),
  );
}

window.__mount = (d) => {
  createRoot(document.getElementById('app')).render(
    h(CellEditor, { initialType: d.type, initialMessage: d.message, book: d.book }),
  );
};
`;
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

function printToPdf(htmlPath: string, pdfPath: string) {
  return new Promise<void>((resolve, reject) => {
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
    }, 60000);
    p.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error('print-to-pdf exit ' + code));
    });
  });
}

function rasterPdf(pdfPath: string, pngPath: string) {
  const base = pngPath.replace(/\.png$/, '');
  return new Promise<void>((resolve, reject) => {
    const p = spawn('pdftoppm', ['-png', '-r', '144', '-f', '1', '-l', '1', '-singlefile', pdfPath, base], {
      stdio: 'ignore',
    });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('pdftoppm ' + code))));
  });
}

async function shotEditor(book: 'FB' | 'TRT', { js, css }: { js: string; css: string }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'om-alert-ed-'));
  const file = path.join(dir, 'editor.html');
  const payload = { type: 'WARNING', message: ALERT_MSG, book };
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>${safe(css)}</style></head><body>` +
      `<div id="app"></div><script>${safe(js)}</script>` +
      `<script>window.__mount(${JSON.stringify(payload)});</script></body></html>`,
  );
  writeFileSync(path.join(OUT, `${book.toLowerCase()}-editor-cell.html`), readFileSync(file, 'utf8').slice(0, 50) + '…(bundled)');
  // Keep a slim HTML note; full bundle is huge — Designer uses the PNG. Store a readable stub + real screenshot.
  writeFileSync(
    path.join(OUT, `${book.toLowerCase()}-editor-cell.html`),
    `<!doctype html><html><head><meta charset="utf-8"><title>${book} editor cell</title></head>` +
      `<body><p>${book} 9999997 Filter Fans cell with OmCellSafetyAlert WARNING — see ${book.toLowerCase()}-editor-cell.png (real Chrome CDP).</p></body></html>`,
  );
  await withChrome(900, file, async (run, send, sessionId) => {
    await run(`(() => { const el = document.querySelector('[data-om-cell-alert]'); if (el) el.scrollIntoView({ block: 'center' }); })()`);
    await run('new Promise((r) => setTimeout(r, 150))');
    const clip = await run<{ x: number; y: number; width: number; height: number } | null>(`(() => {
      const card = document.querySelector('.bg-white.border') || document.querySelector('[data-om-cell-alert]')?.closest('div');
      if (!card) return null;
      const r = card.getBoundingClientRect();
      return { x: Math.max(0, r.left - 12), y: Math.max(0, r.top - 28), width: Math.min(window.innerWidth - 8, r.width + 24), height: Math.min(window.innerHeight - 8, r.height + 40) };
    })()`);
    const shot = (await send(
      'Page.captureScreenshot',
      clip
        ? { format: 'png', clip: { ...clip, scale: 1 }, fromSurface: true }
        : { format: 'png', fromSurface: true },
      sessionId,
    )) as { data: string };
    writeFileSync(path.join(OUT, `${book.toLowerCase()}-editor-cell.png`), Buffer.from(shot.data, 'base64'));
  });
  rmSync(dir, { recursive: true, force: true });
}

async function shotPrint(book: 'FB' | 'TRT') {
  const blue = brandTableBlue(book);
  const tableHtml = renderSectionTableHtml(filterFansTable(), blue);
  const css = buildPrintCss(blue, book);
  const fullHtml =
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head>` +
    `<body><div id="om-root"><h3 data-sec="5.1">5.1 Filter Fans</h3>${tableHtml}</div></body></html>`;
  const htmlPath = path.join(OUT, `${book.toLowerCase()}-print-html.html`);
  writeFileSync(htmlPath, fullHtml);
  const pdfPath = path.join(OUT, `${book.toLowerCase()}-print-chrome.pdf`);
  await printToPdf(htmlPath, pdfPath);
  await rasterPdf(pdfPath, path.join(OUT, `${book.toLowerCase()}-print-html.png`));

  // Also CDP screenshot of the print HTML (screen) as Designer sometimes prefers PNG of HTML
  const dir = mkdtempSync(path.join(tmpdir(), 'om-alert-pr-'));
  const file = path.join(dir, 'print.html');
  writeFileSync(file, fullHtml.replace(/page-break-[^;]+;/g, ''));
  await withChrome(900, file, async (run, send, sessionId) => {
    await run(`(() => { const el = document.querySelector('.om-safety-alert--bare'); if (el) el.scrollIntoView({ block: 'center' }); })()`);
    await run('new Promise((r) => setTimeout(r, 100))');
    const clip = await run<{ x: number; y: number; width: number; height: number }>(`(() => {
      const alert = document.querySelector('.om-safety-alert--bare');
      const table = document.querySelector('table.om-grid');
      const el = table || alert;
      if (!el) return { x: 0, y: 0, width: 850, height: 1100 };
      const r = el.getBoundingClientRect();
      const top = Math.max(0, (document.querySelector('h3')?.getBoundingClientRect().top ?? r.top) - 8);
      return { x: 16, y: top, width: Math.min(860, window.innerWidth - 32), height: Math.min(1100, Math.max(200, r.bottom - top + 24)) };
    })()`);
    const shot = (await send(
      'Page.captureScreenshot',
      { format: 'png', clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 }, fromSurface: true },
      sessionId,
    )) as { data: string };
    // Keep print HTML PNG from Chrome PDF raster as primary; also write CDP crop as -print-html-cdp.png for proof
    writeFileSync(path.join(OUT, `${book.toLowerCase()}-print-html-cdp.png`), Buffer.from(shot.data, 'base64'));
  });
  rmSync(dir, { recursive: true, force: true });
}

async function ensureTextPdf(book: 'FB' | 'TRT') {
  // Keep existing text-PDF if present and non-empty; otherwise regenerate under jsdom-like path
  const pdfPath = path.join(OUT, `${book.toLowerCase()}-text-pdf.pdf`);
  const pngPath = path.join(OUT, `${book.toLowerCase()}-text-pdf.png`);
  if (existsSync(pdfPath) && existsSync(pngPath) && readFileSync(pdfPath).length > 1000) {
    console.log('keep text-pdf', book);
    return;
  }
  void book;
  console.log('text-pdf missing for', book, '- leaving for vitest regen if needed');
}


/** Designer #158 Must re-gate: Chrome print crop of cell where body wraps 2+ lines under WARNING:. */
async function shotWrapPrint(book: 'FB' | 'TRT') {
  const blue = brandTableBlue(book);
  // Narrow Maintenance column so the stock Filter Fans WARNING wraps to 2+ lines.
  const table: SectionTable = {
    ...filterFansTable(),
    colWidths: [28, 72],
  };
  const tableHtml = renderSectionTableHtml(table, blue);
  const css = buildPrintCss(blue, book);
  const fullHtml =
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}
      /* Letter content width ≈ print body; force wrap for Designer crop */
      #om-root { max-width: 540px; margin: 24px; }
      table.om-grid { width: 100%; }
    </style></head>` +
    `<body><div id="om-root"><h3 data-sec="5.1">5.1 Filter Fans</h3>${tableHtml}</div></body></html>`;

  const htmlPath = path.join(OUT, `${book.toLowerCase()}-wrap-print.html`);
  writeFileSync(htmlPath, fullHtml);
  const pdfPath = path.join(OUT, `${book.toLowerCase()}-wrap-print.pdf`);
  await printToPdf(htmlPath, pdfPath);

  // CDP crop of the bare alert after loading the same print HTML (real Chrome).
  const dir = mkdtempSync(path.join(tmpdir(), 'om-alert-wrap-'));
  const file = path.join(dir, 'wrap.html');
  writeFileSync(file, fullHtml.replace(/page-break-[^;]+;/g, ''));
  await withChrome(720, file, async (run, send, sessionId) => {
    await run(`(() => { const el = document.querySelector('.om-safety-alert--bare'); if (el) el.scrollIntoView({ block: 'center' }); })()`);
    await run('new Promise((r) => setTimeout(r, 120))');
    const meta = await run<{
      clip: { x: number; y: number; width: number; height: number };
      lines: number;
      labelX: number;
      line2X: number | null;
    } | null>(`(() => {
      const alert = document.querySelector('.om-safety-alert--bare');
      const text = document.querySelector('.om-safety-text');
      const label = document.querySelector('.om-safety-label');
      const msg = document.querySelector('.om-safety-msg');
      const cell = alert?.closest('td') || alert;
      if (!alert || !text || !label || !msg || !cell) return null;
      const cr = cell.getBoundingClientRect();
      const ar = alert.getBoundingClientRect();
      const lr = label.getBoundingClientRect();
      // Client rects of message text — second rect is wrapped line 2 when present
      const range = document.createRange();
      range.selectNodeContents(msg);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 2 && r.height > 2);
      const line2 = rects.length > 1 ? rects[1] : null;
      return {
        clip: {
          x: Math.max(0, cr.left - 8),
          y: Math.max(0, Math.min(cr.top, ar.top) - 8),
          width: Math.min(window.innerWidth - 8, Math.max(cr.width, ar.width) + 16),
          height: Math.min(window.innerHeight - 8, Math.max(cr.height, ar.bottom - Math.min(cr.top, ar.top)) + 16),
        },
        lines: rects.length,
        labelX: lr.left,
        line2X: line2 ? line2.left : null,
      };
    })()`);
    if (!meta) throw new Error('wrap crop: missing alert DOM for ' + book);
    if (meta.lines < 2) throw new Error('wrap crop: message did not wrap to 2+ lines for ' + book + ' (lines=' + meta.lines + ')');
    // Line 2 should hang near WARNING: (label), not indented to body start (~label+70px).
    if (meta.line2X != null && Math.abs(meta.line2X - meta.labelX) > 8) {
      throw new Error(
        'wrap crop: line2 x=' + meta.line2X + ' not under label x=' + meta.labelX + ' for ' + book,
      );
    }
    const shot = (await send(
      'Page.captureScreenshot',
      { format: 'png', clip: { ...meta.clip, scale: 2 }, fromSurface: true },
      sessionId,
    )) as { data: string };
    writeFileSync(path.join(OUT, `wrap-${book.toLowerCase()}.png`), Buffer.from(shot.data, 'base64'));
    console.log('wrap', book, { lines: meta.lines, labelX: meta.labelX, line2X: meta.line2X });
  });
  rmSync(dir, { recursive: true, force: true });
}

const { js, css } = await bundleEditor();
for (const book of ['FB', 'TRT'] as const) {
  console.log('editor', book);
  await shotEditor(book, { js, css });
  console.log('print', book);
  await shotPrint(book);
  console.log('wrap', book);
  await shotWrapPrint(book);
  await ensureTextPdf(book);
}
console.log('DONE shots →', OUT);
