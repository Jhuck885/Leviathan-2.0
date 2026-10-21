// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import {
  canonicalizeRichText,
  displayLineHtml,
  formatRichText,
  isSafeLinkUrl,
  MAX_LINK_LENGTH,
  replaceMarkdownLinks,
  safeLinkHref,
  serializeLineEl,
} from '@/lib/om-rich-text';
import { createLink, linkAtRange, unlinkKeepText, updateLink } from '@/lib/om-rich-link-edit';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { normalizeContext } from '@/lib/om-builder-model';
import { defaultRevisionRows, emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const ALLOWED = [
  'https://example.com',
  'http://example.com/a?b=1&c=2#d',
  'HTTPS://Example.com/x',
  'mailto:service@example.com',
  'MailTo:service@example.com?subject=Pump%20station',
  'tel:+1-555-123-4567',
  'tel:+1 (555) 123-4567',
  'TEL:5551234567',
];

const BLOCKED = [
  'javascript:alert(1)',
  ' JaVaScRiPt:alert(1)',
  'JAVASCRIPT:alert(1)',
  'java\tscript:alert(1)',
  'java\nscript:alert(1)',
  '\u0000javascript:alert(1)',
  'javascript://example.com/%0Aalert(1)',
  '&#106;avascript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  ' DATA:text/html;base64,PHNjcmlwdD4=',
  'vbscript:msgbox(1)',
  'VbScript:msgbox(1)',
  'file:///etc/passwd',
  'ftp://example.com/file',
  'blob:https://example.com/uuid',
  '/relative/path',
  './relative',
  '../up',
  '#anchor',
  '?q=1',
  '//evil.example.com',
  'www.example.com',
  'example.com',
  'http:example.com',
  'https:/example.com',
  'https://',
  'mailto:',
  'mailto:not-an-address',
  'tel:',
  'tel:call-me',
  'tel:()-. ',
  'https://user:pass@example.com/',
  'https://user@example.com/',
  'http://:pass@example.com/',
  'https://@example.com/',
  '',
  '   ',
];

function lineOf(raw: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = displayLineHtml(raw);
  document.body.appendChild(el);
  return el;
}

function anchors(html: string): HTMLAnchorElement[] {
  const host = document.createElement('div');
  host.innerHTML = html;
  return [...host.querySelectorAll('a')];
}

describe('link allowlist', () => {
  it('allows http, https, mailto and tel, case-insensitively and trimmed', () => {
    for (const url of ALLOWED) {
      expect(safeLinkHref(url), url).toBe(url);
      expect(safeLinkHref(`  ${url}  `), url).toBe(url);
    }
  });

  it('blocks script, data, vbscript, relative, scheme-less and other schemes', () => {
    for (const url of BLOCKED) {
      expect(safeLinkHref(url), JSON.stringify(url)).toBeNull();
      expect(isSafeLinkUrl(url), JSON.stringify(url)).toBe(false);
    }
  });
});

describe('rendering (editor, preview and export use the same renderer)', () => {
  it('renders allowed links as real anchors with the exact href', () => {
    for (const url of ALLOWED.map((u) => u.replace(/\(/g, '%28').replace(/\)/g, '%29'))) {
      for (const html of [displayLineHtml(`See [the link](${url}) now`), formatRichText(`See [the link](${url}) now`)]) {
        const a = anchors(html);
        expect(a, url).toHaveLength(1);
        expect(a[0].getAttribute('href')).toBe(url);
        expect(a[0].textContent).toBe('the link');
      }
    }
  });

  it('keeps blocked links as plain text with no anchor', () => {
    for (const url of BLOCKED.filter((u) => u.trim() && !/[\n]/.test(u))) {
      const html = formatRichText(`Click [here](${url}) please`);
      const found = anchors(html);
      expect(found.filter((a) => a.textContent === 'here'), JSON.stringify(url)).toHaveLength(0);
      found.forEach((a) => expect(isSafeLinkUrl(a.getAttribute('href') || ''), JSON.stringify(url)).toBe(true));
      expect(html).toContain('[here]');
    }
  });

  it('keeps underscores and asterisks in URLs out of the emphasis markup', () => {
    const [a] = anchors(formatRichText('[pump](https://example.com/a_b_c*d*)'));
    expect(a.getAttribute('href')).toBe('https://example.com/a_b_c*d*');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.textContent).toBe('pump');
  });

  it('does not nest a link inside a link whose label is a URL', () => {
    const found = anchors(formatRichText('[https://example.com](https://example.com)'));
    expect(found).toHaveLength(1);
    expect(found[0].querySelector('a')).toBeNull();
  });

  it('does not double-escape & in query strings', () => {
    const [a] = anchors(formatRichText('[q](https://example.com/?x=1&y=2)'));
    expect(a.getAttribute('href')).toBe('https://example.com/?x=1&y=2');
    const [b] = anchors(formatRichText('Go to https://example.com/?x=1&y=2.'));
    expect(b.getAttribute('href')).toBe('https://example.com/?x=1&y=2');
  });

  it('puts real anchors into the export HTML', () => {
    const ctx = normalizeContext({ documentNumber: 'MCI-PS-9999997-E2E-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' })!;
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', documentNumber: ctx.documentNumber });
    const id = tpl.fixed[1][0];
    const html = buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {
        [id]: 'Web [site](https://example.com/om) mail [us](mailto:service@example.com) call [desk](tel:+1-555-123-4567) bad [x](javascript:alert(1))',
      },
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
    });
    const hrefs = anchors(html).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['https://example.com/om', 'mailto:service@example.com', 'tel:+1-555-123-4567']));
    expect(html.toLowerCase()).not.toContain('href="javascript');
  });
});

describe('saved-content sanitize (editor DOM to stored text)', () => {
  it('round-trips allowed links, including formatted labels and parentheses', () => {
    for (const raw of [
      'See [site](https://example.com/a?b=1&c=2) now',
      'Mail [{b}service{/b}](mailto:service@example.com) today',
      'Call [desk](tel:+1 %28555%29 123-4567)',
      'Plain text with no link',
    ]) {
      const once = serializeLineEl(lineOf(raw));
      expect(once).toBe(canonicalizeRichText(raw));
      expect(serializeLineEl(lineOf(once))).toBe(once);
    }
  });

  it('stores only the text of anchors with a blocked href', () => {
    const el = document.createElement('div');
    el.innerHTML =
      'A <a href="javascript:alert(1)">one</a> B <a href=" JaVaScRiPt:alert(1)">two</a> ' +
      'C <a href="data:text/html,x">three</a> D <a href="/relative">four</a> E <a href="vbscript:x">five</a> ' +
      'F <a href="https://example.com">six</a>';
    expect(serializeLineEl(el)).toBe('A one B two C three D four E five F [six](https://example.com)');
  });

  it('encodes parentheses so a URL cannot break out of the stored marker', () => {
    const el = document.createElement('div');
    el.innerHTML = '<a href="https://en.wikipedia.org/wiki/Pump_(disambiguation)">wiki</a>';
    const saved = serializeLineEl(el);
    expect(saved).toBe('[wiki](https://en.wikipedia.org/wiki/Pump_%28disambiguation%29)');
    expect(anchors(displayLineHtml(saved))[0].getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Pump_%28disambiguation%29');
  });
});

describe('editing an existing link', () => {
  it('finds the link from a caret inside it or a selection over it', () => {
    const line = lineOf('Before [site](https://example.com) after');
    const a = line.querySelector('a')!;
    const caret = document.createRange();
    caret.setStart(a.firstChild!, 2);
    caret.collapse(true);
    expect(linkAtRange(line, caret)).toBe(a);
    const over = document.createRange();
    over.selectNodeContents(line);
    expect(linkAtRange(line, over)).toBe(a);
    const outside = document.createRange();
    outside.setStart(line.firstChild!, 1);
    outside.collapse(true);
    expect(linkAtRange(line, outside)).toBeNull();
  });

  it('changes the URL and the text', () => {
    const line = lineOf('Before [site](https://example.com) after');
    const a = line.querySelector('a')!;
    expect(updateLink(a, 'mailto:service@example.com', 'Email us')).toBe(true);
    expect(serializeLineEl(line)).toBe('Before [Email us](mailto:service@example.com) after');
  });

  it('changing only the URL keeps the label formatting', () => {
    const line = lineOf('[{b}site{/b}](https://example.com)');
    const a = line.querySelector('a')!;
    expect(updateLink(a, 'tel:+1-555-123-4567', a.textContent)).toBe(true);
    expect(serializeLineEl(line)).toBe('[{b}site{/b}](tel:+1-555-123-4567)');
  });

  it('refuses a blocked URL and leaves the link unchanged', () => {
    const line = lineOf('[site](https://example.com)');
    const a = line.querySelector('a')!;
    expect(updateLink(a, ' JaVaScRiPt:alert(1)', 'x')).toBe(false);
    expect(serializeLineEl(line)).toBe('[site](https://example.com)');
  });

  it('removing a link keeps its text and formatting', () => {
    const line = lineOf('Before [{b}site{/b}](https://example.com) after');
    unlinkKeepText(line.querySelector('a')!);
    expect(line.querySelector('a')).toBeNull();
    expect(serializeLineEl(line)).toBe('Before {b}site{/b} after');
  });

  it('new links use the same allowlist', () => {
    expect(createLink(document, 'javascript:alert(1)', 'x')).toBeNull();
    expect(createLink(document, 'tel:+15551234567', 'x')!.getAttribute('href')).toBe('tel:+15551234567');
  });
});

describe('in-app PDF writer uses the same allowlist', () => {
  it('adds /Link annotations with /URI only for allowed hrefs in a paragraph it writes', async () => {
    const html =
      '<p>Web <a href="https://example.com/om">site</a> mail <a href="mailto:service@example.com">us</a> ' +
      'call <a href="tel:+1-555-123-4567">desk</a> bad <a href=" JaVaScRiPt:alert(1)">x</a> ' +
      '<a href="data:text/html,x">y</a> <a href="/relative">z</a></p>';
    const bytes = await writeOmPdfBytes(html, 'links');
    const pdf = await PDFDocument.load(bytes);
    const uris: string[] = [];
    pdf.getPages().forEach((page) => {
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      annots?.asArray().forEach((ref) => {
        const annot = pdf.context.lookup(ref, PDFDict);
        expect(annot.get(PDFName.of('Subtype'))).toBe(PDFName.of('Link'));
        const action = annot.lookup(PDFName.of('A'), PDFDict);
        uris.push(action.lookup(PDFName.of('URI'), PDFString).decodeText());
      });
    });
    expect(uris).toEqual(['https://example.com/om', 'mailto:service@example.com', 'tel:+1-555-123-4567']);
  });

  it('draws the same text as before for a block without links', async () => {
    const bytes = await writeOmPdfBytes('<p>Plain text only</p>', 'plain');
    const pdf = await PDFDocument.load(bytes);
    const annots = pdf.getPages()[0].node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    expect(annots?.size() ?? 0).toBe(0);
  });
});

async function pdfUris(bytes: Uint8Array, raw = false): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  const uris: string[] = [];
  pdf.getPages().forEach((page) => {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    annots?.asArray().forEach((ref) => {
      const action = pdf.context.lookup(ref, PDFDict).lookup(PDFName.of('A'), PDFDict);
      const uri = action.lookup(PDFName.of('URI'), PDFString);
      uris.push(raw ? uri.asString() : uri.decodeText());
    });
  });
  return uris;
}

const pdfRawUris = (bytes: Uint8Array) => pdfUris(bytes, true);

describe('review follow-ups', () => {
  it('escapes ) ( and \\ in the PDF URI string so the file still parses with the URI intact', async () => {
    const hrefs = [
      'https://en.wikipedia.org/wiki/Pump_(disambiguation)',
      'https://example.com/a)b(c',
      'mailto:service@example.com?subject=Pump%20(A)',
      'tel:+1 (555) 123-4567',
      'mailto:a\\b)@example.com',
    ];
    const html = '<p>' + hrefs.map((h, i) => `<a href="${h}">l${i}</a>`).join(' ') + ' after</p>';
    const bytes = await writeOmPdfBytes(html, 'parens');
    expect((await pdfRawUris(bytes))[0]).toBe('https://en.wikipedia.org/wiki/Pump_\\(disambiguation\\)');
    expect(await pdfUris(bytes)).toEqual([
      'https://en.wikipedia.org/wiki/Pump_(disambiguation)',
      'https://example.com/a)b(c',
      'mailto:service@example.com?subject=Pump%20(A)',
      'tel:+1 (555) 123-4567',
      'mailto:a\\b)@example.com',
    ]);
    expect((await pdfRawUris(bytes))[4]).toBe('mailto:a\\\\b\\)@example.com');
    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.getPageCount()).toBeGreaterThan(0);
  });

  it('keeps a quote in the href inside the attribute', () => {
    for (const line of ['[a](https://example.com/x"onmouseover="alert(1))', 'see https://example.com/x"onmouseover="alert(1) now']) {
      const found = anchors(displayLineHtml(line));
      found.forEach((a) => {
        expect(a.getAttributeNames().sort()).toEqual(['class', 'href', 'rel', 'style', 'target']);
        expect(a.getAttribute('onmouseover')).toBeNull();
      });
    }
    const [a] = anchors(displayLineHtml("[a](https://example.com/it's)"));
    expect(a.getAttribute('href')).toBe("https://example.com/it's");
    expect(a.getAttributeNames()).not.toContain('s');
  });

  it('rejects very long tel input quickly', () => {
    const inputs = ['tel:' + '1 '.repeat(25000) + 'x', 'tel:' + '1'.repeat(50000) + 'x', 'tel:' + '('.repeat(50000)];
    const t0 = performance.now();
    inputs.forEach((u) => expect(safeLinkHref(u)).toBeNull());
    displayLineHtml('[a](' + inputs[0] + ')');
    expect(performance.now() - t0).toBeLessThan(500);
    const near = 'tel:' + '1 '.repeat(1000) + 'x';
    const t1 = performance.now();
    expect(safeLinkHref(near)).toBeNull();
    expect(performance.now() - t1).toBeLessThan(500);
  });

  it('caps link length at 2048 characters', () => {
    expect(MAX_LINK_LENGTH).toBe(2048);
    const base = 'https://example.com/';
    const ok = base + 'a'.repeat(MAX_LINK_LENGTH - base.length);
    expect(safeLinkHref(ok)).toBe(ok);
    expect(safeLinkHref(ok + 'a')).toBeNull();
    expect(anchors(formatRichText(`[long](${ok}a)`))).toHaveLength(0);
  });

  it('does not auto-link a bare URL with userinfo', () => {
    expect(anchors(displayLineHtml('see https://user:pass@example.com/ now'))).toHaveLength(0);
  });

  it('keeps only subject, body, cc and bcc in mailto links', () => {
    const all = 'mailto:a@example.com?subject=Hi&body=Call%20us&cc=b@example.com&bcc=c@example.com';
    expect(safeLinkHref(all)).toBe(all);
    expect(safeLinkHref('mailto:a@example.com?Subject=Hi&BODY=x')).toBe('mailto:a@example.com?Subject=Hi&BODY=x');
    expect(safeLinkHref('mailto:a@example.com?subject=Hi&attach=/etc/passwd&x-foo=1&body=x')).toBe(
      'mailto:a@example.com?subject=Hi&body=x'
    );
    expect(safeLinkHref('mailto:a@example.com?attach=x')).toBe('mailto:a@example.com');
    expect(safeLinkHref('mailto:a@example.com#frag')).toBe('mailto:a@example.com');
    expect(safeLinkHref('mailto:a@example.com?subject=Hi#frag')).toBe('mailto:a@example.com?subject=Hi');
    expect(safeLinkHref('mailto:a#@example.com')).toBeNull();
    expect(safeLinkHref('mailto:a@example.com?%zz=1&subject=Hi')).toBe('mailto:a@example.com?subject=Hi');
    const [a] = anchors(formatRichText('[us](mailto:a@example.com?subject=Hi&attach=x)'));
    expect(a.getAttribute('href')).toBe('mailto:a@example.com?subject=Hi');
  });

  it('keeps underscores and asterisks in a bare URL out of emphasis, before and after saving', () => {
    const line = lineOf('see https://example.com/a_b_c*d* here');
    expect(line.querySelector('em')).toBeNull();
    expect(line.querySelector('a')!.textContent).toBe('example.com/a_b_c*d*');
    const saved = serializeLineEl(line);
    expect(saved).toBe('see [example.com/a_b_c*d*](https://example.com/a_b_c*d*) here');
    expect(saved).not.toContain('{i}');
    const again = lineOf(saved);
    expect(again.querySelector('em')).toBeNull();
    expect(serializeLineEl(again)).toBe(saved);
    expect(lineOf('_a_ https://example.com/x_y').querySelectorAll('em')).toHaveLength(1);
  });

  it('keeps bold and italic around a bare URL across render, save, render, save, render', () => {
    const cases: [string, string][] = [
      ['{b}see https://a.com/p{/b}', 'strong'],
      ['{i}see https://a.com/p{/i}', 'em'],
      ['{u}see https://a.com/p{/u}', 'u'],
      ['x {b}{i}https://a.com/p_q{/i}{/b} end', 'strong'],
    ];
    for (const [raw, tag] of cases) {
      let text = raw;
      const saves: string[] = [];
      for (let round = 0; round < 3; round += 1) {
        const line = lineOf(text);
        const a = line.querySelector('a')!;
        expect(a, `${raw} round ${round}`).not.toBeNull();
        expect(a.getAttribute('href')).toMatch(/^https:\/\/a\.com\/p(_q)?$/);
        expect(a.closest(tag), `${raw} round ${round}`).not.toBeNull();
        expect(line.textContent).not.toMatch(/[{}]/);
        if (round < 2) {
          text = serializeLineEl(line);
          saves.push(text);
        }
      }
      expect(saves[1], raw).toBe(saves[0]);
      expect(saves[0]).toContain(tag === 'strong' ? '{b}' : tag === 'em' ? '{i}' : '{u}');
    }
  });

  it('keeps stored text stable across saves when a bare URL meets [ or ]', () => {
    for (const raw of ['see https://a.com/x]y now', 'go https://a.com/?q=[1] end', 'list [https://a.com/a] and https://b.com/[x]']) {
      const visible = lineOf(raw).textContent;
      // Each bare address is a link, shown without its scheme.
      expect(visible, raw).toBe(raw.replace(/https:\/\//g, ''));
      let text = raw;
      const saves: string[] = [];
      for (let round = 0; round < 4; round += 1) {
        const line = lineOf(text);
        expect(line.textContent, `${raw} round ${round}`).toBe(visible);
        text = serializeLineEl(line);
        saves.push(text);
      }
      expect(new Set(saves).size, JSON.stringify(saves)).toBe(1);
    }
  });

  it('keeps braces in an edited href literal across save and re-render', () => {
    const line = lineOf('Before [site](https://example.com) after');
    expect(updateLink(line.querySelector('a')!, 'https://a.com/p{b}q{/b}?x={i}', 'site')).toBe(true);
    const saved = serializeLineEl(line);
    expect(saved).toBe('Before [site](https://a.com/p%7Bb%7Dq%7B/b%7D?x=%7Bi%7D) after');
    const again = lineOf(saved);
    const a = again.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://a.com/p%7Bb%7Dq%7B/b%7D?x=%7Bi%7D');
    expect(a.textContent).toBe('site');
    expect(again.querySelector('strong, em, u')).toBeNull();
    expect(again.textContent).toBe('Before site after');
    expect(serializeLineEl(again)).toBe(saved);
  });
});

describe('[label](url) scanner', () => {
  it('finds the same matches as the old regex', () => {
    const ref = (x: string) => x.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, l: string, u: string) => `<${l}|${u}>`);
    const mine = (x: string) => replaceMarkdownLinks(x, (_w, l, u) => `<${l}|${u}>`);
    const keepRef = (x: string) => x.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m: string) => (m.length % 2 ? m : `{${m}}`));
    const keepMine = (x: string) => replaceMarkdownLinks(x, (w) => (w.length % 2 ? w : `{${w}}`));
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const alphabet = '[]()a \n';
    for (let n = 0; n < 5000; n += 1) {
      let x = '';
      const len = Math.floor(rand() * 24);
      for (let k = 0; k < len; k += 1) x += alphabet[Math.floor(rand() * alphabet.length)];
      expect(mine(x), JSON.stringify(x)).toBe(ref(x));
      expect(keepMine(x), JSON.stringify(x)).toBe(keepRef(x));
    }
  });

  it('renders 50k unmatched brackets well under 500 ms', () => {
    const inputs = ['['.repeat(50000), '[a]('.repeat(12500), '[a](b'.repeat(10000)];
    for (const input of inputs) {
      const t0 = performance.now();
      displayLineHtml(input);
      formatRichText(input);
      expect(performance.now() - t0, input.slice(0, 8)).toBeLessThan(500);
    }
  });
});

