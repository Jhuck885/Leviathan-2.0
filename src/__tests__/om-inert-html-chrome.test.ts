/**
 * Copies of the book's HTML in the builder's own page, in real Chrome: the TOC count's measuring host
 * (Update count) and the Pages tab's pictures. A book carrying markup that would run, load or submit
 * leaves nothing behind in the page: no handler runs, no request goes out, no such element is added.
 * Skipped where no Chrome is installed, except in CI (CI set), where a missing Chrome fails.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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

/** Markup a book could carry; EV is a server that records every request. */
const payload = (EV: string) => `
  <link rel="stylesheet" href="${EV}/link.css"><link rel="prefetch" href="${EV}/prefetch"><link rel="preload" as="image" href="${EV}/preload.png">
  <style>@import url(${EV}/import.css); .ev-bg { background: url(${EV}/style-bg.png); }</style><div class="ev-bg">styled</div>
  <img alt="set" srcset="${EV}/srcset.png 1x, ${EV}/srcset2.png 2x"><picture><source srcset="${EV}/source.png"><img alt="pic"></picture>
  <div style="width:10px;height:10px;background-image:url(${EV}/attr-bg.png)"></div>
  <div style="width:10px;height:10px;background:url('javascript:window.__acted=1')"></div>
  <div style="width:10px;height:10px;background-image:image-set('${EV}/image-set.png' 1x)"></div>
  <a href="data:text/html,<script>parent.__acted=2</script>">d</a>
  <iframe src="data:text/html,<script>parent.__acted=3</script>"></iframe><object data="${EV}/object"></object><embed src="${EV}/embed">
  <form action="${EV}/form"><input name="q"></form>
  <meta http-equiv="refresh" content="0;url=${EV}/refresh"><meta name="referrer" content="unsafe-url"><base href="${EV}/base/">
  <noscript><img src="${EV}/noscript.png"></noscript><template><img src="${EV}/template.png"></template>
  <img alt="err" src="data:image/png;base64,AAAA" onerror="window.__acted=4"><p onclick="window.__acted=5" id="ev-p">Safe text</p>
  <script>window.__acted = 6</script>`;

const ENTRY = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { builderExtraMajors } from '@/lib/om-custom-buckets';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
const c = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
};
function App({ payload }) {
  const t = getOmTemplate(c.projectType, { wetTemplateId: c.wetTemplateId, docType: c.docType, documentNumber: c.documentNumber });
  const [fields, setFields] = useState(t.emptyFieldMap());
  const customSections = { 5: [{ id: 'c514', sectionNum: '5.14', title: 'Late Section', content: 'PAYLOAD_MARK', level: 2 }] };
  const so = emptySectionOverrides();
  const cover = emptyCover();
  const rows = defaultRevisionRows(c);
  const noop = () => {};
  const buildPreviewHTML = () =>
    buildOmDocumentHtml({ ctx: c, cover, revisionRows: rows, fields, fixed: t.fixed, customSections, mediaMap: {}, sectionOverrides: so })
      .replace('PAYLOAD_MARK', payload);
  return h(OmBuilderCanvas, {
    ctx: c, fields, setField: (id, v) => setFields((p) => ({ ...p, [id]: v })), customSections, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover, setCover: noop, revisionRows: rows, createdAt: null, setRevisionRows: noop,
    sectionOverrides: so, setSectionOverrides: noop, setCtx: noop, handleDocumentNumberChange: noop, handleAddSection: noop,
    handleDeleteCustom: noop, handleMoveCustom: noop, handleChangeLevel: noop, canMove: () => false,
    extraMajors: builderExtraMajors(customSections, t, so.hidden), openMajors: {}, openSubs: {}, setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop, showPreview: false,
    previewRef: { current: null }, buildPreviewHTML, generatePreview: noop, generatePdf: noop, saveDraft: noop, saveBusy: false,
    pdfBusy: false, draftStatus: '',
  });
}
window.__mount = (payload) => {
  // Everything added to the page (the layout frame's own document is not watched).
  window.__added = [];
  const BAD = ['script', 'noscript', 'template', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'base', 'meta', 'link', 'form'];
  const look = (n) => {
    if (n.nodeType !== 1) return;
    const name = n.localName;
    if (BAD.includes(name) && name !== 'iframe') window.__added.push('<' + name + '>');
    if (name === 'iframe' && !n.hasAttribute('sandbox')) window.__added.push('<iframe>');
    if (name === 'style' && n.textContent.includes('ev-bg')) window.__added.push('<style>');
    for (const a of n.attributes) {
      if (/^on/i.test(a.name) || /srcset/i.test(a.name)) window.__added.push(name + '@' + a.name);
      if (/javascript:|data:text|image-set|EV_HOST/i.test(a.value)) window.__added.push(name + '@' + a.name + '=' + a.value.slice(0, 40));
    }
    n.querySelectorAll('*').forEach(look);
    if (n.shadowRoot) n.shadowRoot.querySelectorAll('*').forEach(look);
  };
  new MutationObserver((ms) => ms.forEach((m) => {
    m.addedNodes.forEach(look);
    if (m.type === 'attributes') look(m.target);
  })).observe(document, { childList: true, subtree: true, attributes: true });
  createRoot(document.getElementById('app')).render(h(App, { payload }));
};
`;

let bundled: Promise<{ js: string; css: string }> | null = null;
function bundle(host: string) {
  bundled ??= (async () => {
    const js = await build({
      stdin: { contents: ENTRY.replace('EV_HOST', host.replace(/\./g, '\\.')), resolveDir: path.join(ROOT, 'src'), loader: 'tsx' },
      absWorkingDir: ROOT, tsconfig: path.join(ROOT, 'tsconfig.json'), jsx: 'automatic', bundle: true, write: false, format: 'iife',
      define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const css = await postcss([tailwindcss({ config: path.join(ROOT, 'tailwind.config.ts') })]).process(
      readFileSync(path.join(ROOT, 'src', 'app', 'globals.css'), 'utf8'), { from: path.join(ROOT, 'src', 'app', 'globals.css') });
    return { js: js.outputFiles[0].text, css: css.css };
  })();
  return bundled;
}

/** A server that answers everything (an empty body) and records each path asked for. */
async function recorder(): Promise<{ server: Server; base: string; hits: string[] }> {
  const hits: string[] = [];
  const server = createServer((req, res) => {
    hits.push(req.url || '');
    res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
    res.end('');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits };
}

/** Opens the canvas (book with the payload) in headless Chrome at 1440 and hands `drive` a page-script runner. */
async function withCanvas<T>(base: string, drive: (run: <R>(expr: string) => Promise<R>) => Promise<T>): Promise<T> {
  if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): these Chrome tests must run in CI');
  const { js, css } = await bundle(new URL(base).host);
  const dir = mkdtempSync(path.join(tmpdir(), 'om-inert-chrome-'));
  const file = path.join(dir, 'canvas.html');
  const safe = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>${safe(css)}</style></head><body><div class="min-h-screen"><div id="app"></div></div>` +
      `<script>${safe(js)}</script><script>window.__mount(${safe(JSON.stringify(payload(base)))});</script></body></html>`,
  );
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-pipe', '--window-size=1440,1000',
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
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: `file://${file}` }, sessionId);
    await run(`new Promise((r) => { const t = () => (document.getElementById('om-nav-pane') ? r() : setTimeout(t, 50)); t(); })`);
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

const WAIT = (cond: string, ms = 30000) =>
  `new Promise((ok, no) => { const end = Date.now() + ${ms}; const t = () => { let v; try { v = (${cond}); } catch { v = false; } if (v) ok(true); else if (Date.now() > end) no(new Error('timed out: ' + ${JSON.stringify(cond)})); else setTimeout(t, 50); }; t(); })`;
const PAUSE = (ms: number) => `new Promise((r) => setTimeout(r, ${ms}))`;

/** Anything in the pictures' shadow roots (and their style sheets) that would act or load. */
const PICTURES = `(() => {
  const out = [];
  const hosts = [...document.querySelectorAll('#om-nav-panel-pages [data-page] div')].filter((d) => d.shadowRoot);
  let drawn = 0;
  hosts.forEach((h) => {
    const s = h.shadowRoot;
    if (s.getElementById('om-root')) drawn++;
    s.querySelectorAll('*').forEach((el) => {
      const name = el.localName;
      if (['script', 'noscript', 'template', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'form'].includes(name)) out.push('<' + name + '>');
      if (name === 'style' && /ev-bg|@import/.test(el.textContent)) out.push('<style>');
      for (const a of el.attributes) {
        if (/^on/i.test(a.name) || /srcset/i.test(a.name)) out.push(name + '@' + a.name);
        if (/javascript:|data:text|image-set|127\\.0\\.0\\.1/i.test(a.value)) out.push(name + '@' + a.name);
      }
    });
    (s.adoptedStyleSheets || []).forEach((sh) => [...sh.cssRules].forEach((r) => { if (/@import|ev-bg|127\\.0\\.0\\.1/.test(r.cssText)) out.push('css: ' + r.cssText.slice(0, 60)); }));
  });
  const safe = hosts.some((h) => h.shadowRoot.getElementById('ev-p') && h.shadowRoot.getElementById('ev-p').textContent === 'Safe text');
  return { out, drawn, safe };
})()`;

describe.skipIf(!CHROME && !process.env.CI)("the book's HTML copied into the builder page, in Chrome", () => {
  it('Update count: nothing in the book runs, loads, or is added to the page', async () => {
    const { server, base, hits } = await recorder();
    try {
      const res = await withCanvas(base, async (run) => {
        const before = hits.length;
        await run('window.__added = []');
        await run(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Update count').click()`);
        await run(WAIT(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Update count')`));
        await run(WAIT(`!document.getElementById('om-toc-measure-host')`));
        await run(PAUSE(1500));
        return { before, acted: await run<unknown>('window.__acted ?? null'), added: await run<string[]>('window.__added') };
      });
      expect(res.before).toBe(0);
      expect(hits).toEqual([]);
      expect(res.acted).toBeNull();
      expect(res.added).toEqual([]);
    } finally {
      server.close();
    }
  }, 180000);

  it('Pages tab: the pictures carry the book text but nothing that runs, loads, or is added to the page', async () => {
    const { server, base, hits } = await recorder();
    try {
      const res = await withCanvas(base, async (run) => {
        await run(`document.getElementById('om-nav-tab-pages').click()`);
        await run(WAIT(`document.querySelector('#om-nav-panel-pages [data-page]')`, 60000));
        // The hidden layout frame (as the print window) has finished loading; the pictures come from here on.
        let n = -1;
        while (n !== hits.length) {
          n = hits.length;
          await run(PAUSE(1000));
        }
        const settled = hits.length;
        await run('window.__added = []');
        // Draw every picture, including the late section's.
        await run(`(async () => { const list = document.querySelector('#om-nav-panel-pages [role=list]'); for (const b of list.querySelectorAll('[data-page]')) { b.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 30)); } })()`);
        await run(PAUSE(1500));
        return { settled, after: hits.slice(settled), pics: await run<{ out: string[]; drawn: number; safe: boolean }>(PICTURES),
          acted: await run<unknown>('window.__acted ?? null'), added: await run<string[]>('window.__added') };
      });
      expect(res.pics.drawn).toBeGreaterThan(5);
      expect(res.pics.safe).toBe(true);
      expect(res.pics.out).toEqual([]);
      expect(res.after).toEqual([]);
      expect(res.acted).toBeNull();
      expect(res.added).toEqual([]);
    } finally {
      server.close();
    }
  }, 240000);
});
