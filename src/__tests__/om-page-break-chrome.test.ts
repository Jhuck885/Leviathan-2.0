// @vitest-environment jsdom
/**
 * Page break in real Chrome print: the marked section, figure and table each start a new page, the
 * pages after them move on (the TOC numbers come from this layout), and a break where a page starts
 * anyway adds no blank page. Skipped where no Chrome is installed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrintCss, prepareOmPrintDocument } from '@/lib/om-pdf-export';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
);

/** Page (1-based) each marker text prints on, and the page count. */
function printPages(body: string, markers: string[]): { pages: number; at: Record<string, number> } {
  document.body.innerHTML = '';
  const root = document.createElement('div');
  root.id = 'om-root';
  root.innerHTML = `<div class="om-page-header">MCI-TRT-9999997-PB-OMM-REV0</div>${body}`;
  document.body.appendChild(root);
  prepareOmPrintDocument(document, 'TRT');
  const css = buildPrintCss('#1565A3', 'TRT', 13);
  const keep = document.getElementById('om-keep-head-style')?.textContent || '';
  const dir = mkdtempSync(path.join(tmpdir(), 'om-page-break-'));
  try {
    const html = path.join(dir, 'b.html');
    const pdf = path.join(dir, 'b.pdf');
    writeFileSync(html, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style><style>${keep}</style></head><body>${root.outerHTML}</body></html>`);
    execFileSync(CHROME!, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file://' + html], { stdio: 'pipe', timeout: 180000 });
    const pages = Number((execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/^Pages:\s+(\d+)/m) || [])[1] || 0);
    const at: Record<string, number> = {};
    for (let i = 1; i <= pages; i++) {
      const text = execFileSync('pdftotext', ['-f', String(i), '-l', String(i), pdf, '-'], { encoding: 'utf8' });
      markers.forEach((m) => {
        if (!at[m] && text.includes(m)) at[m] = i;
      });
    }
    return { pages, at };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const P = (t: string) => `<p>${t}</p>`;
function section(flags: { sec?: boolean; fig?: boolean; tbl?: boolean }) {
  const b = (on?: boolean) => (on ? ' om-page-break' : '');
  return (
    `<div class="om-major-section"><h2 class="om-major-heading" data-sec="1">1 Introduction</h2>${P('Intro text')}` +
    `<h3 class="om-sub-heading${b(flags.sec)}" data-sec="1.1">1.1 Purpose SECA</h3>${P('Purpose text')}` +
    `<div class="om-figure${b(flags.fig)}"><div style="height:60px;border:1px solid #333">FIGA</div><p class="om-figure-caption">Figure 1 FIGA</p></div>` +
    `<div class="om-table-block${b(flags.tbl)}"><table class="om-grid"><tbody><tr><td>TBLA</td></tr></tbody></table></div>` +
    `<h3 class="om-sub-heading" data-sec="1.2">1.2 After AFTERA</h3>${P('After text')}</div>`
  );
}
const M = ['SECA', 'FIGA', 'TBLA', 'AFTERA'];

describe.skipIf(!CHROME)('page break in Chrome print', () => {
  it('off: all on one page; on: section, figure and table each start a page and what follows moves on', () => {
    const off = printPages(section({}), M);
    expect(off.pages).toBe(1);
    expect(M.map((m) => off.at[m])).toEqual([1, 1, 1, 1]);
    const on = printPages(section({ sec: true, fig: true, tbl: true }), M);
    expect(on.pages).toBe(4);
    expect(M.map((m) => on.at[m])).toEqual([2, 3, 4, 4]);
  }, 240000);

  it('no blank page where a page starts anyway (after a page placed after a section)', () => {
    const body =
      `<div class="om-major-section"><h2 class="om-major-heading" data-sec="1">1 Introduction</h2>${P('Intro')}` +
      `<div class="om-solo-page om-solo-page-mid" style="page-break-before:always;break-before:page;page-break-after:always;break-after:page;"><p>SOLOA</p></div>` +
      `<h3 class="om-sub-heading om-page-break" data-sec="1.1">1.1 SECA</h3>${P('Text')}</div>`;
    const r = printPages(body, ['SOLOA', 'SECA']);
    expect(r.pages).toBe(3);
    expect([r.at.SOLOA, r.at.SECA]).toEqual([2, 3]);
  }, 240000);
});
