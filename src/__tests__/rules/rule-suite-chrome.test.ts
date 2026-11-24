// @vitest-environment jsdom
// Rules only a real print can show: printed in headless Chrome and read back with poppler (pdftotext).
// Runs with `npm run test:chrome` (CI has no real-Chrome job yet; see test-support/chrome-print-tests.ts).
import { describe, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RULE_CASES, printed } from '../fixtures/rule-books';
import { ruleIt } from './rule-it';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p)
);

/** One case per builder and book type. */
const KEYS = ['ps-go-by', 'trt-plh-goby', 'trt-ro-preset', 'cp-vms-omm', 'fb-omm', 'eng-omm', 'wsp-ps-endurance', 'pcn-template', 'custom-added-sections'];

/** The printed book's text, page by page, as Chrome prints it. */
function printPages(html: string, css: string): string[] {
  if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN)');
  const dir = mkdtempSync(path.join(tmpdir(), 'rule-suite-'));
  try {
    const file = path.join(dir, 'book.html');
    const pdf = path.join(dir, 'book.pdf');
    writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="om-root">${html}</div></body></html>`);
    execFileSync(
      CHROME,
      ['--headless=old', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, `file://${file}`],
      { timeout: 120_000, stdio: 'ignore' }
    );
    const all = execFileSync('pdftotext', ['-layout', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString();
    return all.split('\f').filter((p, i, a) => i < a.length - 1 || p.trim());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lines = (page: string) => page.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

describe('printed in Chrome: front matter, one-page cover, level 1 on a new page', () => {
  for (const key of KEYS) {
    ruleIt('R2-R11-R12-chrome', key, `${key} (${RULE_CASES[key].builder} / ${RULE_CASES[key].template})`, async () => {
      const p = await printed(key);
      const pages = printPages(p.html, p.css);
      expect(pages.length).toBeGreaterThan(3);
      // Cover: one page, ending with the document number, no revision table.
      const cover = lines(pages[0]);
      expect(cover[cover.length - 1]).toBe(p.docNumber);
      expect(pages[0]).not.toMatch(/Revision History|Issue Legend/);
      // Then Revision History on its own page, then the TOC.
      expect(pages[1]).toMatch(/Revision History/);
      expect(lines(pages[1]).some((l) => /^ISSUE REVISION DATE REVISED SECTIONS /.test(l)), 'revision headers on one line').toBe(true);
      expect(pages[1]).not.toMatch(/Table of Contents/i);
      const toc = pages.findIndex((pg) => /Table of Contents/i.test(pg));
      expect(toc).toBe(2);
      // Each level 1 heading is the first line under the page header.
      const l1 = [...p.doc.querySelectorAll('.om-body h2.om-major-heading')].map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim());
      const seen: string[] = [];
      pages.slice(toc + 1).forEach((pg) => {
        const ls = lines(pg).filter((l) => l !== p.docNumber);
        ls.forEach((l, i) => {
          if (l1.includes(l)) {
            expect(i, `${l} starts its page`).toBe(0);
            seen.push(l);
          }
        });
      });
      expect(seen).toEqual(l1);
    }, 300_000);
  }
});
