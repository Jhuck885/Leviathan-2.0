/**
 * Bare in-cell alert: icon ~one line tall beside line 1 (VERT Filter Fans), not a
 * ~2-line-tall block that looks centered on a multi-line body. Shared bare path only.
 *
 * Chrome CDP measures:
 *   - icon bottom <= first text line bottom + 2px
 *   - wrapped line 2 left == WARNING: label left (hanging indent)
 * This fails on main a4fd963 (26px icon) and passes after the 1.2em bare sizing.
 */
/** @vitest-environment node */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { renderSafetyAlertHtml } from '@/lib/om-safety';
import { buildPrintCss } from '@/lib/om-pdf-export';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);

/** Long enough to wrap to ≥2 lines at ~420px cell width with 11px Century Gothic. */
const TWO_LINE_MSG =
  'Risk of injury from rotating fan blades. Remove all power to the fans before opening the fan grill and wait until all motion stops.';

describe('bare alert icon beside line 1 (Chrome)', () => {
  it('icon fits in line 1 (bottom ≤ line-1 bottom + 2px) and line 2 hangs under WARNING:', async () => {
    if (!CHROME) {
      if (process.env.CI) throw new Error('No Chrome found (set CHROME_BIN)');
      return;
    }

    const alert = renderSafetyAlertHtml(
      { id: 'a1', type: 'WARNING', message: TWO_LINE_MSG },
      '#17B0E6',
      undefined,
      { bare: true },
    );
    expect(alert).toMatch(/height:\s*1\.2em/);
    expect(alert).toMatch(/align-items:\s*flex-start\s*!important/);

    const css = buildPrintCss('#17B0E6', 'FB');
    const html =
      `<!doctype html><html><head><meta charset="utf-8"><style>${css}` +
      `body{margin:24px;width:420px;background:#fff;}` +
      `td{border:1px solid #111;padding:8px;font-family:'Century Gothic',Arial,sans-serif;font-size:11px;}` +
      `</style></head><body>` +
      `<table style="width:100%;border-collapse:collapse"><tr><td>` +
      `Inspect Filters.\n${alert}\nReplace filters.` +
      `</td></tr></table></body></html>`;

    const dir = mkdtempSync(path.join(tmpdir(), 'om-alert-icon-line1-'));
    const htmlPath = path.join(dir, 'bare.html');
    writeFileSync(htmlPath, html);

    const chrome = spawn(
      CHROME,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--hide-scrollbars',
        '--remote-debugging-pipe',
        '--window-size=900,700',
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
        else w.ok(msg.result as Record<string, unknown>);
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
      await send('Page.enable', {}, sessionId);
      await send('Runtime.enable', {}, sessionId);
      await send('Emulation.setEmulatedMedia', { media: 'print' }, sessionId);
      await send('Page.navigate', { url: `file://${htmlPath}` }, sessionId);
      await new Promise((r) => setTimeout(r, 400));

      const { result } = (await send(
        'Runtime.evaluate',
        {
          expression: `(() => {
            const icon = document.querySelector('.om-safety-icon img');
            const label = document.querySelector('.om-safety-label');
            const text = document.querySelector('.om-safety-text');
            if (!icon || !label || !text) return { ok: false, why: 'missing nodes' };
            const ir = icon.getBoundingClientRect();
            const lr = label.getBoundingClientRect();
            // Line boxes of the hanging text block (label + message).
            const range = document.createRange();
            range.selectNodeContents(text);
            const lineRects = [...range.getClientRects()].filter((r) => r.width > 2 && r.height > 2);
            if (lineRects.length < 2) {
              return { ok: false, why: 'expected >=2 line boxes', lineCount: lineRects.length, textH: text.getBoundingClientRect().height };
            }
            const line1 = lineRects[0];
            const line2 = lineRects[1];
            return {
              ok: true,
              iconH: ir.height,
              iconBottom: ir.bottom,
              line1Bottom: line1.bottom,
              overshoot: ir.bottom - line1.bottom,
              labelLeft: lr.left,
              line2Left: line2.left,
              lineCount: lineRects.length,
            };
          })()`,
          returnByValue: true,
        },
        sessionId,
      )) as {
        result: {
          value: {
            ok: boolean;
            why?: string;
            iconH?: number;
            iconBottom?: number;
            line1Bottom?: number;
            overshoot?: number;
            labelLeft?: number;
            line2Left?: number;
            lineCount?: number;
            textH?: number;
          };
        };
      };

      const v = result.value;
      expect(v.ok, v.why || 'measure failed').toBe(true);
      expect(v.lineCount!, 'body should wrap to ≥2 lines').toBeGreaterThanOrEqual(2);
      // Icon ~one line: must not extend past line 1 by more than 2px (fails on 26px main icon).
      expect(
        v.overshoot!,
        `iconBottom(${v.iconBottom}) - line1Bottom(${v.line1Bottom}) = ${v.overshoot}; iconH=${v.iconH}`,
      ).toBeLessThanOrEqual(2);
      // Hanging wrap: line 2 starts under WARNING: (label left), not under the icon.
      expect(Math.abs(v.line2Left! - v.labelLeft!), `line2Left=${v.line2Left} labelLeft=${v.labelLeft}`).toBeLessThanOrEqual(2);
    } finally {
      if (chrome.exitCode === null && chrome.signalCode === null) {
        chrome.kill('SIGKILL');
      }
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
});
