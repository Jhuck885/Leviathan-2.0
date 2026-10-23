// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { importInert, inertFragment, makeInert } from '@/lib/om-inert-html';
import { clonePage, printedCssText, printSheets } from '@/lib/om-page-thumbs';
import { OM_GRID_STYLE } from '@/lib/om-print-table-css';

const EXT = 'https://ext.example';

const SAMPLE = `
  <p class="x" style="color:red" onclick="a()">Text <b onmouseover="b()">bold</b> <strong>kept</strong></p>
  <img src="/branding/pic.png" alt="pic" onerror="c()" onLoad="d()">
  <img src="${EXT}/off.png" alt="off"><img src="pic.png" alt="rel"><img src="//ext.example/proto.png" alt="proto">
  <script>e()</script>
  <iframe srcdoc="<p>f</p>"></iframe><object data="g.swf"></object><embed src="h.swf">
  <a href="  JaVa&#x09;Script:i()">link</a><a href="${EXT}/x">off</a><a href="mailto:a@b.co">m</a><a href="#sec-2">in</a><a href="/om-builder">same</a>
  <form action="javascript:j()"><button formaction="vbscript:k">b</button></form>
  <svg><a xlink:href="javascript:l()"><text>t</text></a><script>m()</script>
    <set attributeName="href" to="javascript:n()"></set><rect width="1" height="1" onload="o()"></rect></svg>
  <svg width="10" height="10">
    <defs><mask id="m1"></mask></defs>
    <rect id="sv-mask" mask="url(${EXT}/mask.svg#m)" width="1" height="1"></rect>
    <rect id="sv-filter" filter="url(${EXT}/f.svg#f)" width="1" height="1"></rect>
    <rect id="sv-fill" fill="url(${EXT}/g.svg#g)" width="1" height="1"></rect>
    <rect id="sv-clip" clip-path="url(${EXT}/c.svg#c)" width="1" height="1"></rect>
    <path id="sv-marker" marker-start="url(${EXT}/k.svg#s)" marker-end="url(${EXT}/k.svg#e)" d="M0 0L1 1"></path>
    <rect width="1" height="1"><set attributeName="fill" to="url(${EXT}/set.svg#s)"></set>
      <animate attributeName="fill" values="red;url(${EXT}/anim.svg#a)" dur="1s"></animate>
      <animateTransform attributeName="transform" type="scale" to="2"></animateTransform></rect>
    <use href="${EXT}/use.svg#u"></use><use xlink:href="${EXT}/use2.svg#u"></use>
    <image href="${EXT}/image.png" width="1" height="1"></image>
    <filter id="f1"><feImage href="${EXT}/feimage.png"></feImage></filter>
    <foreignObject width="1" height="1"><img src="${EXT}/fo.png"></foreignObject>
  </svg>
  <video poster="${EXT}/poster.png"></video><audio src="${EXT}/a.mp3"><source src="${EXT}/s.mp3"></audio>
  <table id="tb" border="1" background="${EXT}/tb.png" class="t"><thead><tr><th onclick="s()" scope="col">H</th></tr></thead><tbody><tr><td colspan="1">1</td></tr></tbody></table>
  <meta http-equiv="refresh" content="0;url=p">
  <template><img src="q" onerror="r()"></template>
  <link rel="stylesheet" href="${EXT}/a.css"><link rel="prefetch" href="${EXT}/p">
  <style>@import url(${EXT}/i.css); .z { background: url(${EXT}/z.png); }</style>
  <style>${OM_GRID_STYLE}</style>
  <form action="${EXT}/f"><input name="q"></form><base href="${EXT}/">
  <meta name="referrer" content="unsafe-url"><noscript><img src="${EXT}/n.png"></noscript>
  <portal src="${EXT}/portal"></portal><applet code="x"></applet>
  <img alt="set" srcset="${EXT}/1.png 1x, javascript:t() 2x"><picture><source srcset="${EXT}/2.png"><img alt="p"></picture>
  <link rel="preload" as="image" imagesrcset="${EXT}/3.png 1x">
  <a href="data:text/html,<script>u()</script>">d</a><a href=" DATA:text/html;base64,PHNjcmlwdD4=">e</a>
  <embed src="data:application/x-shockwave-flash,x"><img alt="png" src="data:image/png;base64,iVBORw0KGgo=">
  <img alt="svg" src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>">
  <div id="st-ext" style="color:blue;background:url(${EXT}/b.png)">b</div>
  <div id="st-js" style="background-image:url( 'javascript:v()' )">c</div>
  <div id="st-rel" style="background:url(/pic.png) no-repeat">r</div>
  <div id="st-proto" style="background:url(//ext.example/c.png)">p</div>
  <div id="st-data" style="background:url(data:image/png;base64,iVBORw0KGgo=)">g</div>
  <div id="st-set" style="background-image:image-set('${EXT}/d.png' 1x)">s</div>
  <div id="st-esc" style="background:u\\72l(${EXT}/e.png)">x</div>
  <div id="st-mask" style="mask:url(${EXT}/m.svg#m);filter:url(${EXT}/f.svg#f);clip-path:url(${EXT}/c.svg#c)">k</div>
  <div id="at-url" data-sec="url(${EXT}/x.png)" title="t">u</div>
`;

// Independent of the module: the elements and attributes the print DOM is made of.
const ELEMENTS = new Set('a br col colgroup div em font h2 h3 h4 img li p span strong style sub sup table tbody td th thead tr u ul'.split(' '));
const ATTRS = new Set(
  'class id style data-sec data-color data-size data-xref data-label data-om-orient data-pdf-before data-pdf-gap data-toc-override data-toc-sec data-om-pp-gap data-om-pp-head href rel target src alt width height crossorigin border colspan rowspan scope color'.split(' '),
);
const URL_ATTRS = /^(src|href|xlink:href|poster|background|srcset|imagesrcset|action|formaction|data|codebase|cite|longdesc|manifest|ping|lowsrc|dynsrc|to|from|values|by)$/i;

/** True when `v` stays on this page's origin or is picture data. */
function okUrl(v: string): boolean {
  const s = v.replace(/[\u0000-\u0020]+/g, '');
  if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(s)) return true;
  if (s.startsWith('//') || s.includes('\\')) return false;
  try {
    return new URL(s, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

/** Anything left that is not print markup, or that would act or load from another origin. */
function leftovers(root: ParentNode): string[] {
  const out: string[] = [];
  const walk = (n: ParentNode) => {
    n.querySelectorAll('*').forEach((el) => {
      const name = el.localName.toLowerCase();
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !ELEMENTS.has(name)) out.push('<' + name + '>');
      if (name === 'style' && el.textContent !== OM_GRID_STYLE) out.push('<style>');
      Array.from(el.attributes).forEach((a) => {
        const v = a.value.replace(/[\u0000-\u0020]+/g, '');
        if (!ATTRS.has(a.name) || a.namespaceURI) out.push(name + '@' + a.name);
        if (/^on/i.test(a.name) || /srcset$/i.test(a.name)) out.push(name + '@' + a.name + '!');
        if (URL_ATTRS.test(a.name) && !okUrl(a.value)) out.push(name + '@' + a.name + '=' + a.value.slice(0, 40));
        if (name === 'img' && a.name === 'src' && !/^data:image\//i.test(v) && !/^\/(branding|om-presets)\//.test(new URL(v, location.href).pathname)) out.push('img@src=' + v);
        if (/^(javascript|vbscript):/i.test(v)) out.push(name + '@' + a.name + '=' + a.value);
        if (/^data:/i.test(v) && !/^data:image\/(png|svg\+xml)[;,]/i.test(v)) out.push(name + '@' + a.name + '=' + a.value.slice(0, 30));
        if (/\\|image-set/i.test(a.value)) out.push(name + '@' + a.name + '=' + a.value);
        for (const m of a.value.matchAll(/url\(\s*['"]?([^'")]*)/gi)) if (!okUrl(m[1])) out.push(name + '@' + a.name + ' url(' + m[1] + ')');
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
    expect(leftovers(sourceDoc().body).length).toBeGreaterThan(80);
  });

  it('inertFragment keeps print markup, styles, text and same-origin links, and nothing else', () => {
    const frag = inertFragment(SAMPLE);
    expect(leftovers(frag)).toEqual([]);
    const host = document.createElement('div');
    host.appendChild(frag);
    expect(host.querySelector('p.x')!.getAttribute('style')).toBe('color:red');
    expect(host.querySelector('p.x')!.hasAttribute('onclick')).toBe(false);
    expect(host.querySelector('p.x strong')!.textContent).toBe('kept');
    expect(host.querySelector('b')).toBeNull();
    expect(host.querySelector('svg, set, animate, use, image, feImage, foreignObject, video, audio, source')).toBeNull();
    expect(Array.from(host.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([null, null, null, '#sec-2', '/om-builder', null, null]);
    expect(host.querySelector('th')!.textContent).toBe('H');
    expect(host.querySelector('th')!.getAttribute('scope')).toBe('col');
    expect(host.querySelector('td')!.getAttribute('colspan')).toBe('1');
    const tb = host.querySelector('#tb')!;
    expect([tb.getAttribute('border'), tb.hasAttribute('background')]).toEqual(['1', false]);
    // The book's own grid style stays; only its own pictures (static images, image data) keep a source.
    expect(Array.from(host.querySelectorAll('style')).map((st) => st.textContent)).toEqual([OM_GRID_STYLE]);
    const imgs = Array.from(host.querySelectorAll('img')).map((i) => [i.getAttribute('alt'), i.getAttribute('src')]);
    expect(imgs.filter(([, src]) => src !== null).map(([alt]) => alt)).toEqual(['pic', 'png', 'svg']);
    expect(host.querySelector('img[alt=pic]')!.getAttribute('src')).toBe('/branding/pic.png');
    expect(host.querySelector('img[alt=png]')!.getAttribute('src')).toMatch(/^data:image\/png/);
    const style = (id: string) => host.querySelector('#' + id)!.getAttribute('style');
    expect(style('st-ext')).toBe('color:blue;background:none');
    expect(style('st-js')).toBe('background-image:none');
    expect(style('st-rel')).toBe('background:url(/pic.png) no-repeat');
    expect(style('st-proto')).toBe('background:none');
    expect(style('st-data')).toBe('background:url(data:image/png;base64,iVBORw0KGgo=)');
    expect(style('st-set')).toBeNull();
    expect(style('st-esc')).toBeNull();
    expect(style('st-mask')).toBe('mask:none;filter:none;clip-path:none');
    expect(host.querySelector('#at-url')!.attributes.length).toBe(1);
    expect(host.textContent).toContain('Text');
  });

  it('a random sample of unknown tags and attributes is left out', () => {
    let seed = 0x5eed;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const word = (n: number) => Array.from({ length: n }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 26)]).join('');
    const known = 'abbr address article aside audio b bdi bdo blockquote button canvas caption cite code data datalist dd del details dfn dialog dl dt fieldset figure footer h1 h5 h6 header hr i input ins kbd label legend main map mark menu meter nav ol option output picture pre progress q s samp section select slot small summary textarea time title track var video wbr marquee math svg'.split(' ');
    const tags = [...known, ...Array.from({ length: 40 }, () => 'x-' + word(4 + Math.floor(rnd() * 6)))];
    const attrs = ['title', 'lang', 'dir', 'hidden', 'tabindex', 'draggable', 'contenteditable', 'accesskey', 'is', 'part', 'slot', 'nonce', 'integrity', 'referrerpolicy', 'loading', 'ping', 'download', 'formtarget', 'autofocus', 'popover', 'srcdoc', 'background', 'poster', 'data', 'action', 'longdesc', 'usemap', 'ismap', 'lowsrc', 'dynsrc', ...Array.from({ length: 40 }, () => 'data-' + word(5)), ...Array.from({ length: 20 }, () => word(6))];
    const sample = Array.from({ length: 200 }, () => {
      const tag = tags[Math.floor(rnd() * tags.length)];
      const at = attrs[Math.floor(rnd() * attrs.length)];
      return `<${tag} ${at}="${EXT}/r.png">inner</${tag}><div ${at}="${EXT}/r.png">kept</div>`;
    }).join('');
    const host = document.createElement('div');
    host.appendChild(inertFragment(sample));
    expect(leftovers(host)).toEqual([]);
    expect(host.querySelectorAll('div').length).toBe(200 - (sample.match(/<div is=/g) || []).length);
    Array.from(host.querySelectorAll('div')).forEach((d) => expect(d.attributes.length).toBe(0));
    expect(host.innerHTML).not.toContain('ext.example');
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
