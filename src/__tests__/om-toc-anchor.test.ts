// @vitest-environment jsdom
// The Pages tab's TOC page goes to the TOC panel on the canvas, and the layout stops early when cancelled.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OmTocPanel } from '@/components/OmTocPanel';
import { frontMatterKeys } from '@/lib/om-page-thumbs';
import { flashCanvasSection } from '@/lib/om-section-text';
import { LAYOUT_FRAME_CSP, layoutPrintPages } from '@/lib/om-page-layout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function mount(omitted: boolean) {
  const host = document.createElement('div');
  ['cover', 'revision'].forEach((k) => {
    const d = document.createElement('div');
    d.id = 'om-sec-' + k;
    document.body.appendChild(d);
  });
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      createElement(OmTocPanel, {
        entries: [{ num: '1', title: 'General', level: 1 }],
        counted: null, pdfBefore: {}, pdfOn: {}, pages: {}, onPage: () => {}, onClear: () => {}, onUpdate: () => {}, counting: false,
        omitted, onOmit: () => {},
      })
    )
  );
  return host;
}

describe('TOC page jump', () => {
  it.each([false, true])('the TOC panel is om-sec-toc (omitted: %s), so the TOC page lands on it', (omitted) => {
    const host = mount(omitted);
    const panel = host.querySelector('#om-sec-toc')!;
    expect(panel).not.toBeNull();
    expect(panel.textContent).toContain('Table of Contents');
    Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView'];
    vi.useFakeTimers();
    expect(flashCanvasSection(frontMatterKeys('toc'), 3000, { outline: false })).toBe(true);
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts[0]).toBe(panel);
  });
});

describe('layoutPrintPages', () => {
  it('stops before waiting for pictures when cancelled while the frame was written', async () => {
    vi.useFakeTimers();
    const html = '<p>' + 'Text '.repeat(20) + '</p><img src="slow.png">';
    const res = layoutPrintPages(html, { filename: 'MCI-TRT-9999997-OMM-REV0', isCancelled: () => true });
    // No timer is run: it must settle on its own, before the picture wait and the settle delay.
    await expect(res).resolves.toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it("the layout frame's policy comes first in its head and lets it load only this app's own files", async () => {
    vi.useFakeTimers();
    const written: string[] = [];
    // The frame's document is its own (another window's Document): its write is wrapped once it is added.
    const add = document.body.appendChild.bind(document.body);
    const write = vi.spyOn(document.body, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
      const out = add(node);
      const doc = node instanceof HTMLIFrameElement ? node.contentDocument : null;
      if (doc) {
        const own = doc.write.bind(doc);
        doc.write = (...text: string[]) => {
          written.push(text.join(''));
          own(...text);
        };
      }
      return out;
    });
    try {
      const html = '<p>' + 'Text '.repeat(20) + '</p>';
      await expect(layoutPrintPages(html, { filename: 'MCI-TRT-9999997-OMM-REV0', isCancelled: () => true })).resolves.toBeNull();
    } finally {
      write.mockRestore();
    }
    expect(written.length).toBe(1);
    const head = /<head>([\s\S]*?)<\/head>/.exec(written[0])![1];
    const first = /^<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/.exec(head);
    expect(first).not.toBeNull();
    const policy = first![1].replace(/&#39;/g, "'");
    expect(policy).toBe(LAYOUT_FRAME_CSP);
    const dir = Object.fromEntries(policy.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    expect(dir['default-src']).toEqual(["'none'"]);
    expect(dir['script-src']).toBeUndefined();
    expect(dir['img-src']).toEqual(["'self'", 'data:']);
    expect(dir['style-src']).toEqual(["'self'", "'unsafe-inline'"]);
    expect(dir['font-src']).toEqual(["'self'", 'data:']);
    expect(dir['base-uri']).toEqual(["'self'"]);
    expect(dir['form-action']).toEqual(["'none'"]);
  });

  it('the running header step is guarded like the others', () => {
    const src = readFileSync('src/lib/om-page-layout.ts', 'utf8');
    expect(src).toMatch(/step\('running header', \(\) => installTheadRunningHeader\(doc\)\)/);
    expect(src).not.toMatch(/^\s*installTheadRunningHeader\(doc\);/m);
  });
});
