// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { importInert, inertFragment, makeInert } from '@/lib/om-inert-html';
import { clonePage, printedCssText, printSheets } from '@/lib/om-page-thumbs';
import { OM_GRID_STYLE } from '@/lib/om-print-table-css';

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
  <link rel="stylesheet" href="https://ext.example/a.css"><link rel="prefetch" href="https://ext.example/p">
  <style>@import url(https://ext.example/i.css); .z { background: url(https://ext.example/z.png); }</style>
  <style>${OM_GRID_STYLE}</style>
  <form action="https://ext.example/f"><input name="q"></form><base href="https://ext.example/">
  <meta name="referrer" content="unsafe-url"><noscript><img src="https://ext.example/n.png"></noscript>
  <portal src="https://ext.example/portal"></portal><applet code="x"></applet>
  <img alt="set" srcset="https://ext.example/1.png 1x, javascript:t() 2x"><picture><source srcset="https://ext.example/2.png"><img alt="p"></picture>
  <link rel="preload" as="image" imagesrcset="https://ext.example/3.png 1x">
  <a href="data:text/html,<script>u()</script>">d</a><a href=" DATA:text/html;base64,PHNjcmlwdD4=">e</a>
  <embed src="data:application/x-shockwave-flash,x"><img alt="png" src="data:image/png;base64,iVBORw0KGgo=">
  <img alt="svg" src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>">
  <div id="st-ext" style="color:blue;background:url(https://ext.example/b.png)">b</div>
  <div id="st-js" style="background-image:url( 'javascript:v()' )">c</div>
  <div id="st-rel" style="background:url(/pic.png) no-repeat">r</div>
  <div id="st-proto" style="background:url(//ext.example/c.png)">p</div>
  <div id="st-data" style="background:url(data:image/png;base64,iVBORw0KGgo=)">g</div>
  <div id="st-set" style="background-image:image-set('https://ext.example/d.png' 1x)">s</div>
  <div id="st-esc" style="background:u\\72l(https://ext.example/e.png)">x</div>
`;

/** Anything left that would act: elements, handler attributes, script URLs. */
function leftovers(root: ParentNode): string[] {
  const out: string[] = [];
  const walk = (n: ParentNode) => {
    n.querySelectorAll('*').forEach((el) => {
      const name = el.localName.toLowerCase();
      const drop = ['script', 'iframe', 'object', 'embed', 'frame', 'frameset', 'applet', 'portal', 'base', 'set', 'meta', 'link', 'form', 'noscript', 'template'];
      if (drop.includes(name)) out.push('<' + name + '>');
      if (name === 'style' && el.textContent !== OM_GRID_STYLE) out.push('<style>');
      Array.from(el.attributes).forEach((a) => {
        const v = a.value.replace(/[\u0000-\u0020]+/g, '');
        if (/^on/i.test(a.name) || /srcset$/i.test(a.name)) out.push(name + '@' + a.name);
        if (/^(javascript|vbscript):/i.test(v)) out.push(name + '@' + a.name + '=' + a.value);
        if (/^data:/i.test(v) && !/^data:image\/(png|svg\+xml)[;,]/i.test(v)) out.push(name + '@' + a.name + '=' + a.value.slice(0, 30));
        if (a.name === 'style' && /\\|image-set|url\(\s*['"]?\s*(javascript:|https?:|\/\/)/i.test(a.value)) out.push(name + '@style=' + a.value);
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
    expect(leftovers(sourceDoc().body).length).toBeGreaterThan(40);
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
    // The book's own grid style stays; pictures (plain src, image data) stay; unsafe style URLs go, the rest of the style stays.
    expect(Array.from(host.querySelectorAll('style')).map((st) => st.textContent)).toEqual([OM_GRID_STYLE]);
    expect(Array.from(host.querySelectorAll('img')).map((i) => i.getAttribute('alt'))).toEqual(['pic', 'set', 'p', 'png', 'svg']);
    expect(host.querySelector('img[alt=png]')!.getAttribute('src')).toMatch(/^data:image\/png/);
    const style = (id: string) => host.querySelector('#' + id)!.getAttribute('style');
    expect(style('st-ext')).toBe('color:blue;background:none');
    expect(style('st-js')).toBe('background-image:none');
    expect(style('st-rel')).toBe('background:url(/pic.png) no-repeat');
    expect(style('st-proto')).toBe('background:none');
    expect(style('st-data')).toBe('background:url(data:image/png;base64,iVBORw0KGgo=)');
    expect(style('st-set')).toBeNull();
    expect(style('st-esc')).toBeNull();
    expect(host.textContent).toContain('b');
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

  it("the pictures' CSS: the print CSS and the book's grid style, nothing the book's text brings in", () => {
    const d = document;
    d.head.innerHTML = '<style>#om-root p { color: red; }</style>';
    d.body.innerHTML = `<div id="om-root"><style>${OM_GRID_STYLE}</style><style>.z { color: blue; } .y { background: url(https://ext.example/y.png); }</style><p>x</p></div>`;
    const css = printedCssText(printSheets(d));
    expect(css).toContain('#om-root p');
    expect(css).toContain('.om-grid');
    expect(css).not.toContain('.z');
    expect(css).not.toContain('ext.example');
    // Within the CSS kept, an outside URL would be blanked as in a style attribute.
    const sheet = d.createElement('style');
    sheet.textContent = '.w { background: url(https://ext.example/w.png); color: green; }';
    d.head.appendChild(sheet);
    const css2 = printedCssText(printSheets(d));
    expect(css2).toContain('color: green');
    expect(css2).not.toContain('ext.example');
  });
});
