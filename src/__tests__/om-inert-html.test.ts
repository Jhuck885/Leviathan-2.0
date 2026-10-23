// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importInert, inertFragment, makeInert } from '@/lib/om-inert-html';
import { clonePage } from '@/lib/om-page-thumbs';

const SAMPLE = `
  <p class="x" style="color:red" onclick="a()">Text <b onmouseover="b()">bold</b></p>
  <img src="pic.png" alt="pic" onerror="c()" onLoad="d()">
  <script>e()</script>
  <iframe srcdoc="<p>f</p>"></iframe><object data="g.swf"></object><embed src="h.swf">
  <a href="  JaVa&#x09;Script:i()">link</a><a href="https://example.com/x">ok</a><a href="#sec-2">in</a>
  <form action="javascript:j()"><button formaction="vbscript:k">b</button></form>
  <svg><a xlink:href="javascript:l()"><text>t</text></a><script>m()</script>
    <set attributeName="href" to="javascript:n()"></set><rect width="1" height="1" onload="o()"></rect></svg>
  <meta http-equiv="refresh" content="0;url=p">
  <template><img src="q" onerror="r()"></template>
  <table><thead><tr><th onclick="s()">H</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>
`;

/** Anything left that would act: elements, handler attributes, script URLs. */
function leftovers(root: ParentNode): string[] {
  const out: string[] = [];
  const walk = (n: ParentNode) => {
    n.querySelectorAll('*').forEach((el) => {
      const name = el.localName.toLowerCase();
      if (['script', 'iframe', 'object', 'embed', 'frame', 'base', 'set'].includes(name)) out.push('<' + name + '>');
      if (name === 'meta' && el.hasAttribute('http-equiv')) out.push('<meta http-equiv>');
      Array.from(el.attributes).forEach((a) => {
        if (/^on/i.test(a.name)) out.push(name + '@' + a.name);
        if (/^\s*(javascript|vbscript):/i.test(a.value.replace(/[\u0000-\u0020]+/g, ''))) out.push(name + '@' + a.name + '=' + a.value);
      });
      if (name === 'template') walk((el as HTMLTemplateElement).content);
    });
  };
  walk(root);
  return out;
}

const sourceDoc = () => {
  const d = document.implementation.createHTMLDocument('src');
  d.body.innerHTML = `<div id="om-root">${SAMPLE}</div>`;
  return d;
};

describe('om-inert-html', () => {
  it('the sample has everything to clean (the check below is real)', () => {
    expect(leftovers(sourceDoc().body).length).toBeGreaterThan(15);
  });

  it('inertFragment keeps markup, styles, text and ordinary links, and nothing else', () => {
    const frag = inertFragment(SAMPLE);
    expect(leftovers(frag)).toEqual([]);
    const host = document.createElement('div');
    host.appendChild(frag);
    expect(host.querySelector('p.x')!.getAttribute('style')).toBe('color:red');
    expect(host.querySelector('b')!.textContent).toBe('bold');
    expect(host.querySelector('img')!.getAttribute('src')).toBe('pic.png');
    expect(host.querySelector('img')!.getAttribute('alt')).toBe('pic');
    expect(Array.from(host.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'))).toEqual(['https://example.com/x', '#sec-2']);
    expect(host.querySelector('svg text')!.textContent).toBe('t');
    expect(host.querySelector('svg rect')).not.toBeNull();
    expect(host.querySelector('th')!.textContent).toBe('H');
  });

  it('makeInert says to leave out a node that is itself dropped; importInert returns null for it', () => {
    const d = sourceDoc();
    const s = d.querySelector('script')!;
    expect(makeInert(s.cloneNode(true))).toBe(false);
    expect(importInert(document, s, true)).toBeNull();
    const p = importInert(document, d.querySelector('p')!, false)!;
    expect(p.ownerDocument).toBe(document);
    expect(p.hasAttribute('onclick')).toBe(false);
    expect(p.childNodes.length).toBe(0);
  });

  it('page pictures (clonePage) get clean copies; the print DOM they come from is left as it was', () => {
    const d = sourceDoc();
    const root = d.getElementById('om-root')!;
    const before = root.innerHTML;
    const pages = new Map<Element, number>();
    root.querySelectorAll('*').forEach((el) => pages.set(el, 1));
    const whole = clonePage(root, 1, pages, new Set(), document);
    expect(whole.ownerDocument).toBe(document);
    expect(leftovers(whole)).toEqual([]);
    expect(whole.querySelector('p.x')).not.toBeNull();
    // A table split over pages: the shell, its repeated header, and its rows are copied clean too.
    const table = root.querySelector('table')!;
    const tbody = table.querySelector('tbody')!;
    table.setAttribute('onclick', 'u()');
    tbody.setAttribute('onclick', 'v()');
    const split = clonePage(root, 1, pages, new Set<Element>([table, tbody]), document);
    expect(leftovers(split)).toEqual([]);
    expect(split.querySelector('table thead th')!.textContent).toBe('H');
    expect(split.querySelector('table tbody td')!.textContent).toBe('1');
    table.removeAttribute('onclick');
    tbody.removeAttribute('onclick');
    expect(root.innerHTML).toBe(before);
  });

  it("the TOC count's measuring host is filled from an inert fragment, not innerHTML", () => {
    const src = readFileSync('src/components/OmBuilderCanvas.tsx', 'utf8');
    expect(src).not.toMatch(/innerHTML\s*=\s*buildPreviewHTML\(\)/);
    expect(src).toMatch(/host\.appendChild\(inertFragment\(buildPreviewHTML\(\)\)\)/);
  });
});
