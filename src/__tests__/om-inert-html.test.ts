// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanStyleText, importInert, inertFragment, makeInert } from '@/lib/om-inert-html';
import { stripBase } from '@/lib/om-page-layout';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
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
  <div id="st-xf" style="background:-webkit-cross-fade(url(${EXT}/a.png), url(/pwn-x.png), 50%)">xf</div>
  <div id="st-cf" style="background:cross-fade(url(/a.png), url(/b.png))">cf</div>
  <div id="st-image" style="background-image:image(url(/a.png))">im</div>
  <div id="st-element" style="background:element(#tb)">el</div>
  <div id="st-paint" style="background:paint(x)">pa</div>
  <div id="st-wis" style="background-image:-webkit-image-set(url(/a.png) 1x)">wi</div>
  <div id="st-hex" style="background:\\2d webkit-cross-fade(url(/a.png), url(/b.png), 50%)">hx</div>
  <div id="st-bs" style="background:cross\\-fade(url(/a.png), url(/b.png))">bs</div>
  <div id="st-cmt" style="background:-webkit-cross-/**/fade(url(/a.png), url(/b.png), 50%)">cm</div>
  <div id="st-up" style="BACKGROUND:-WEBKIT-CROSS-FADE(URL(/a.png), URL(/b.png), 50%)">up</div>
  <div id="st-mix" style="color:red;background:-webkit-cross-fade(url(/a.png),url(/b.png),50%);width:1px">mx</div>
  <div id="st-keep" style="width:calc(100% - 2px);color:rgb(1, 2, 3);background:url('/branding/a.png')">kp</div>
  <div id="st-q" style="list-style: '\\'' -webkit-image-set('${EXT}/q.png' 1x) inside">q</div>
  <div id="st-cc" style="list-style: \\/\\* image-set('${EXT}/cc.png' 1x)">cc</div>
  <div id="st-q2" style='color:red;list-style: "\\"" image-set("${EXT}/q2.png" 1x) inside'>q2</div>
  <div id="st-cursor" style="cursor:url(cur.png), auto">cu</div>
  <div id="st-var" style="--bg:url(var-bg.png);background:var(--bg)">va</div>
  <div id="st-inh" style="--inh:url('/inh.png')"><span id="st-inh-c" style="background-image:var(--inh, url(${EXT}/fb.png))">ih</span></div>
  <div id="st-reflect" style="-webkit-box-reflect:below 0 url(reflect.png)">rf</div>
  <div id="st-blue" style="--om-table-blue:#00468B;width:calc(100% - 2px)">bl</div>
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
        if (a.name === 'style') out.push(...styleLeftovers(a.value).map((x) => name + '@style ' + x));
      });
      if (name === 'template') walk((el as HTMLTemplateElement).content);
    });
  };
  walk(root);
  return out;
}

// Independent of the module: the CSS functions the print CSS and the books' inline styles use.
const VALUE_FUNCTIONS = new Set(['url', 'var', 'calc', 'min', 'max', 'clamp', 'rgb', 'rgba', 'hsl', 'hsla']);
const SELECTOR_FUNCTIONS = new Set(['not', 'has', 'is', 'where', 'nth-child', 'nth-of-type', 'nth-last-child', 'nth-last-of-type', 'lang']);

/** CSS as the parser reads it: escapes decoded, comments out. */
function decodeCss(css: string): string {
  return css
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16) || 0xfffd, 0x10ffff)))
    .replace(/\\(.)/g, '$1')
    .replace(/\/\*[\s\S]*?(\*\/|$)/g, ' ');
}

/** Functions outside the list, and url()s that are not absolute on this page (another base could apply). */
function styleLeftovers(css: string, allowed: Set<string> = VALUE_FUNCTIONS): string[] {
  const out: string[] = [];
  const plain = decodeCss(css);
  for (const m of plain.matchAll(/([-\w]*)\(/g)) if (!allowed.has(m[1].toLowerCase())) out.push(m[1] + '()');
  for (const m of plain.matchAll(/url\(\s*(['"]?)([^'")]*)/gi)) {
    const u = m[2].trim();
    if (!/^data:image\//i.test(u) && !u.startsWith(location.origin + '/')) out.push('url(' + u + ')');
  }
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
    expect(style('st-rel')).toBe('background:url("http://localhost:3000/pic.png") no-repeat');
    expect(style('st-proto')).toBe('background:none');
    expect(style('st-data')).toBe('background:url("data:image/png;base64,iVBORw0KGgo=")');
    expect(style('st-set')).toBeNull();
    expect(style('st-esc')).toBeNull();
    // An escape or a comment can make the text read here differ from the text Chrome parses: never kept.
    expect([style('st-q'), style('st-cc'), style('st-q2')]).toEqual([null, null, null]);
    // Only calc(), rgb()/rgba() and url(); any other function (in any spelling) takes its declaration out.
    for (const id of ['st-xf', 'st-cf', 'st-image', 'st-element', 'st-paint', 'st-wis', 'st-hex', 'st-bs', 'st-cmt', 'st-up']) expect([id, style(id)]).toEqual([id, null]);
    expect(style('st-mix')).toBe('color:red;width:1px');
    // Every URL kept is absolute on this page, so no other base (a book's <base>, the layout frame's) can apply to it.
    expect(style('st-cursor')).toBe('cursor:url("http://localhost:3000/cur.png"), auto');
    expect(style('st-var')).toBe('--bg:url("http://localhost:3000/var-bg.png");background:var(--bg)');
    expect(style('st-inh')).toBe('--inh:url("http://localhost:3000/inh.png")');
    expect(style('st-inh-c')).toBe('background-image:var(--inh, none)');
    expect(style('st-reflect')).toBe('-webkit-box-reflect:below 0 url("http://localhost:3000/reflect.png")');
    expect(style('st-blue')).toBe('--om-table-blue:#00468B;width:calc(100% - 2px)');
    expect(style('st-keep')).toBe('width:calc(100% - 2px);color:rgb(1, 2, 3);background:url("http://localhost:3000/branding/a.png")');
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

  it('a random sample of CSS functions, spellings and URLs: only the allowed functions stay, with URLs absolute on this page', () => {
    let seed = 0xc55;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const names = ['calc', 'rgb', 'rgba', 'url', 'var', 'min', 'hsl', '-webkit-cross-fade', 'cross-fade', 'image', 'element', '-moz-element', 'paint', 'image-set', '-webkit-image-set', 'var', 'env', 'attr', 'linear-gradient', '-webkit-gradient', 'expression', 'src', 'light-dark', 'color-mix'];
    const urls = ['/pwn-x.png', 'pwn.png', `${EXT}/u.png`, '//ext.example/p.png', '/branding/a.png', 'data:image/png;base64,iVBORw0KGgo=', 'javascript:x()'];
    const spell = (name: string) => {
      const i = Math.floor(rnd() * name.length);
      const c = name[i];
      switch (Math.floor(rnd() * 5)) {
        case 0:
          return name.toUpperCase();
        case 1:
          return name.slice(0, i) + '\\' + c.charCodeAt(0).toString(16) + ' ' + name.slice(i + 1);
        case 2:
          return name.slice(0, i) + '\\' + c + name.slice(i + 1);
        case 3:
          return name.slice(0, i) + '/**/' + name.slice(i);
        default:
          return name;
      }
    };
    const value = (depth: number): string => {
      const n = pick(names);
      const arg = n === 'url' ? pick(['', '"', "'"]).replace(/.*/, (q) => q + pick(urls) + q) : depth > 1 ? '1px' : `url(${pick(urls)}), ${value(depth + 1)}, 50%`;
      return `${spell(n)}(${arg})`;
    };
    const props = ['background', 'background-image', 'mask', 'border-image', 'list-style', 'content', 'cursor', '-webkit-box-reflect', '--x', 'width'];
    let kept = 0;
    for (let k = 0; k < 300; k++) {
      const css = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => `${pick(props)}:${value(0)}`).join(';');
      const host = document.createElement('div');
      host.appendChild(inertFragment(`<div style="${css.replace(/"/g, '&quot;')}">t</div>`));
      expect([css, leftovers(host)]).toEqual([css, []]);
      if (/\\|\/\*/.test(css)) expect([css, host.querySelector('div')!.getAttribute('style')]).toEqual([css, null]);
      const rule = cleanStyleText(`.r { ${css}; }`);
      if (rule !== null) expect([css, styleLeftovers(rule.replace(/^\.r\s*/, ''))]).toEqual([css, []]);
      if (host.querySelector('div')!.getAttribute('style')) kept++;
    }
    // An unquoted url() with a parenthesis in it is no URL to Chrome either: its declaration is left out.
    expect(kept).toBeGreaterThanOrEqual(2);
  });

  it('CSS rules: selectors may use :not(), :has(), :is(), :where(), :nth-*() and :lang(); at-rules, comments and other functions are left out', () => {
    expect(cleanStyleText('.a:not(.b):has(> p) { width: calc(1px + 2px); }')).toBe('.a:not(.b):has(> p) { width: calc(1px + 2px); }');
    expect(cleanStyleText('.a:is(.b):where(p):nth-child(2n+1):lang(en) { color: var(--om-table-blue); }')).toBe('.a:is(.b):where(p):nth-child(2n+1):lang(en) { color: var(--om-table-blue); }');
    expect(cleanStyleText('.a { background: -webkit-cross-fade(url(/a.png), url(/b.png), 50%); color: red; }')).toBe('.a { color: red; }');
    expect(cleanStyleText('color:red/**/')).toBeNull();
    expect(cleanStyleText('color:red;\\40 import "x"')).toBeNull();
    expect(cleanStyleText('.a:\\6e ot(.b) { color: red; }')).toBeNull();
    expect(cleanStyleText("list-style: '\\'' -webkit-image-set('/x.png' 1x) inside")).toBeNull();
    expect(cleanStyleText("list-style: \\/\\* image-set('/x.png' 1x)")).toBeNull();
    expect(cleanStyleText(".a { list-style: '\\'' image-set('/x.png' 1x) inside; }")).toBeNull();
    for (const r of ['@font-face { src: url(/f.woff); }', '@\\69mport url(/i.css);', '.a:host-context(p) { color: red; }', ':host(.x) { color: red; }', '.a { color: red; /* c */ }', '.a { color: red; } /**/', '.a { color: red; } .b { color: blue; }']) expect([r, cleanStyleText(r)]).toEqual([r, null]);
  });

  it('control characters: a style with any (each code point to U+0020, as text and as a character reference) keeps no image-set outside a string as Chrome reads it', () => {
    // Chrome's strings end at a line break (LF, CR or FF), and NUL reads as U+FFFD.
    const chromeBare = (css: string) => css.replace(/"(?:[^"\\\n\r\f]|\\[\s\S])*"?|'(?:[^'\\\n\r\f]|\\[\s\S])*'?/g, '""');
    const leaks = (out: string | null) => out !== null && /image-set\s*\(/i.test(chromeBare(out));
    for (let cp = 0; cp <= 0x20; cp++) {
      const c = String.fromCharCode(cp);
      const decl = `font-family:'a${c};list-style:image-set('${EXT}/x.png' 1x) inside`;
      const outs = [cleanStyleText(decl), cleanStyleText(`.r { ${decl}; }`), cleanStyleText(`.r { color: red; ${decl} }`)];
      for (const ref of [`&#${cp};`, c]) {
        const host = document.createElement('div');
        host.appendChild(inertFragment(`<p style="font-family:'a${ref};list-style:image-set(&quot;${EXT}/x.png&quot; 1x) inside">t</p>`));
        outs.push(host.querySelector('p')!.getAttribute('style'));
      }
      outs.forEach((out, i) => expect([cp, i, leaks(out)]).toEqual([cp, i, false]));
      if (cp < 0x20) [0, 1, 2].forEach((i) => expect([cp, i, outs[i]]).toEqual([cp, i, null]));
    }
    expect(cleanStyleText(`font-family:'a\f;list-style:image-set('/x.png' 1x) inside`)).toBeNull();
    expect(cleanStyleText(`font-family:'a\r;list-style:image-set('/x.png' 1x) inside`)).toBeNull();
    expect(cleanStyleText(`font-family:'a\0;list-style:image-set('/x.png' 1x) inside`)).toBeNull();
    expect(cleanStyleText(`color:red;\x7f`)).toBeNull();
    expect(cleanStyleText(`font-family:'a\ufffd;list-style:image-set('/x.png' 1x) inside`)).toBeNull();
    expect(cleanStyleText('color: red; width: 1px')).toBe('color: red; width: 1px');
  });

  it('census: every CSS function the print CSS and the grid style use is allowed, and their rules are kept as they are', () => {
    const fns = new Set<string>();
    let parsed = 0;
    for (const type of ['TRT', 'PS', 'WSP', 'CP', 'FB', 'ENG', 'MNT', '', 'grid']) {
      const css = type === 'grid' ? OM_GRID_STYLE : buildPrintCss(brandTableBlue(type as never), type);
      // The sheets' only control character is the line break between rules and selectors.
      expect([type, css.replace(/\n/g, '').match(/[\x00-\x1f\x7f]/)]).toEqual([type, null]);
      for (const m of css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/([-\w]+)\(/g)) fns.add(m[1].toLowerCase());
      // As the pictures take them: each rule's text from the CSSOM (jsdom cannot parse every sheet; Chrome's are covered by the thumbnails).
      const st = document.createElement('style');
      st.textContent = css;
      document.head.appendChild(st);
      if (st.sheet) {
        parsed++;
        const rules: CSSRule[] = [];
        const walk = (list: CSSRuleList) => [...list].forEach((r) => ('selectorText' in r ? rules.push(r) : 'cssRules' in r && walk((r as CSSGroupingRule).cssRules)));
        walk(st.sheet.cssRules);
        expect(rules.length).toBeGreaterThan(2);
        // @page is left out of the pictures' CSS before this (printedCssText). Chrome writes each rule on
        // one line (no line breaks in its cssText); jsdom keeps the selector's own, so they are joined here.
        for (const r of rules.filter((x) => !x.cssText.startsWith('@'))) {
          const text = r.cssText.replace(/\s*\n\s*/g, ' ');
          expect([text, cleanStyleText(text)]).toEqual([text, text]);
        }
      }
      st.remove();
    }
    expect(parsed).toBeGreaterThanOrEqual(5);
    // Pinned: a new function in the print CSS must be added here (and to the allowlist) on purpose.
    expect([...fns].sort()).toEqual(['calc', 'has', 'not']);
    for (const f of fns) expect(VALUE_FUNCTIONS.has(f) || SELECTOR_FUNCTIONS.has(f)).toBe(true);
  });

  it('"[" and "(" blocks are read as Chrome reads them: leaving a declaration out of one keeps the ones after it apart', () => {
    // The block's own declaration goes as one; the one after it stays, outside any block.
    expect(cleanStyleText('x:[;background:-webkit-cross-fade(url(/a.png), url(/b.png), 50%)];color:red')).toBe('color:red');
    expect(cleanStyleText("x:[;list-style:image-set('/x.png' 1x) inside];display:list-item")).toBe('display:list-item');
    expect(cleanStyleText('x:[a;b];color:red')).toBe('x:[a;b];color:red');
    expect(cleanStyleText('width:calc(1px;b];c);color:red')).toBe('width:calc(1px;b];c);color:red');
    // A rule: a "[" in its selector or left open in its block would take the "}" (and the rules after it).
    expect(cleanStyleText('.a[x { color: red; }')).toBeNull();
    expect(cleanStyleText('.a { x: [; color: red }')).toBeNull();
    expect(cleanStyleText('.a { width: calc(1px; color: red }')).toBeNull();
    expect(cleanStyleText('.a { x: (; color: red }')).toBe('.a {}');
    expect(cleanStyleText('.a[data-x="1"] { color: red; }')).toBe('.a[data-x="1"] { color: red; }');
    expect(cleanStyleText('.a:not([data-x]) { color: red; x: [a;b]; }')).toBe('.a:not([data-x]) { color: red; x: [a;b]; }');
    // What is kept never leaves a block open before another declaration or rule.
    const host = document.createElement('div');
    host.appendChild(inertFragment('<p style="x:[;background:-webkit-cross-fade(url(/a.png), url(/b.png), 50%)];color:red">t</p>'));
    expect(host.querySelector('p')!.getAttribute('style')).toBe('color:red');
  });

  it('url(var(...)) and other URLs with a parenthesis are never made into an address', () => {
    expect(cleanStyleText('background:url(var(--a));color:red')).toBe('color:red');
    expect(cleanStyleText("--a:'/x.png';background-image:url(var(--a))")).toBe("--a:'/x.png'");
    expect(cleanStyleText('background:url(var(b);display:list-item')).toBeNull();
    expect(cleanStyleText('background:url("var(--a)");color:red')).toBe('background:none;color:red');
    expect(cleanStyleText("background:url('/x(1).png');color:red")).toBe('background:none;color:red');
    expect(cleanStyleText('.a { background: url(var(--a)); color: red; }')).toBe('.a { color: red; }');
    // Plain URLs are kept as before, absolute on this page.
    expect(cleanStyleText('background:url(/branding/x.png);color:red')).toBe(`background:url("${location.origin}/branding/x.png");color:red`);
    const host = document.createElement('div');
    host.appendChild(inertFragment('<p style="background-image:url(var(--a));color:red">t</p>'));
    expect(host.querySelector('p')!.getAttribute('style')).toBe('color:red');
    expect(host.innerHTML).not.toContain('var(--a');
  });

  it('the layout frame gets no <base> from the book', () => {
    expect(stripBase(`<p>a</p><BASE href="${EXT}/"><ba<base>se href="${EXT}/x"><base\thref=y /><p>b</p>`)).toBe('<p>a</p><p>b</p>');
    expect(stripBase('<p>based</p><basefont>')).toBe('<p>based</p><basefont>');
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
