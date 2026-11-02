import { describe, expect, it } from 'vitest';
import {
  checkImageSrc,
  imageSrcAttr,
  imageUnavailableHtml,
  IMAGE_UNAVAILABLE_TEXT,
  isUploadImageDataUrl,
  safeImageSrc,
  uploadImageDataUrl,
} from '@/lib/om-image-src';
import { renderOneFigureHtml } from '@/lib/om-figure-html';
import { escHtml } from '@/lib/om-rich-text';
import { clampFigureWidth, OM_FONT_STACK } from '@/lib/om-media';
import { renderHmiScreenBlock } from '@/lib/om-presets/hmi-touchscreen';
import { emptyCover, renderCoverPageHtml } from '@/lib/om-front-matter';

const B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG = `data:image/png;base64,${B64}`;
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJ';

describe('checkImageSrc allowlist', () => {
  it.each([
    PNG,
    JPEG,
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
    'data:image/JPEG;base64,/9j/4AAQ',
    'data:image/jpg;base64,/9j/4AAQ',
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
    'data:image/bmp;base64,Qk0eAAAAAAAAABoAAAAMAAAAAQABAAEAGAAAAP8A',
    'data:image/x-icon;base64,AAABAAEAAQEAAAEAIAAwAAAAFgAAAA==',
    'data:image/vnd.microsoft.icon;base64,AAABAA==',
    'data:image/avif;base64,AAAAHGZ0eXBhdmlm',
    'data:image/tiff;base64,SUkqAAgAAAA=',
    'data:image/heic;base64,AAAAGGZ0eXBoZWlj',
    'data:image/png;name=shot.png;base64,' + B64,
    '/branding/WET_Primary_Logo.png',
    '/branding/MCI%20Favicon.png?v=2',
    '/om-presets/hmi/hmi-page-01.jpg',
    'data:image/png;charset=utf-8;base64,' + B64,
    'data:image/svg+xml;charset=utf-8;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
  ])('accepts %s', (src) => {
    const check = checkImageSrc(src);
    expect(check.ok).toBe(true);
    expect(safeImageSrc(src)).toBe(src);
  });

  it.each([
    ['empty', ''],
    ['non-string', 42],
    ['quote breakout', `${PNG}" onerror="alert(1)`],
    ['tag breakout', `${PNG}"><script>alert(1)</script>`],
    ['angle bracket', `data:image/png;base64,AAAA>`],
    ['space in payload', 'data:image/png;base64,AAAA AAAA'],
    ['quote in mime', 'data:image/png";base64,AAAA'],
    ['unencoded svg', 'data:image/svg+xml,<svg onload="alert(1)"/>'],
    ['utf8 svg', 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E'],
    ['html data', 'data:text/html;base64,PHNjcmlwdD4='],
    ['xml type', 'data:application/xml;base64,PHg+'],
    ['unknown image type', 'data:image/x-foo;base64,AAAA'],
    ['no payload', 'data:image/png;base64,'],
    ['javascript', 'javascript:alert(1)'],
    ['https', 'https://example.com/a.png'],
    ['protocol relative', '//example.com/a.png'],
    ['blob', 'blob:https://leviathan-2.vercel.app/1234'],
    ['other path', '/api/drafts/x'],
    ['traversal', '/branding/../api/x.png'],
    ['encoded traversal', '/branding/%2e%2e/api/x.png'],
    ['quote in path', '/branding/a".png'],
    ['non image path', '/branding/README.md'],
    ['upper-case encoded traversal', '/branding/%2E%2E/api/x.png'],
    ['mixed-case encoded traversal', '/om-presets/%2e%2E/x.png'],
    ['encoded dot segment', '/branding/%2E/x.png'],
    ['protocol relative host', '//host/branding/a.png'],
    ['backslash host', '/\\host/branding/a.png'],
    ['backslash in path', '/branding\\..\\api\\x.png'],
    ['newline inside payload', `data:image/png;base64,${B64.slice(0, 8)}\n${B64.slice(8)}`],
    ['carriage return inside payload', `data:image/png;base64,${B64.slice(0, 8)}\r${B64.slice(8)}`],
    ['trailing newline', `${PNG}\n`],
    ['newline in path', '/branding/a.png\n'],
    ['charset param, not base64', 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E'],
    ['quoted charset param', 'data:image/png;charset="utf-8";base64,' + B64],
    ['charset param breaking out', 'data:image/png;charset=utf-8";base64,' + B64],
    ['charset param, payload not base64', 'data:image/png;charset=utf-8;base64,<svg>'],
  ])('rejects %s', (_name, src) => {
    expect(checkImageSrc(src).ok).toBe(false);
    expect(safeImageSrc(src)).toBe('');
  });

  it('keeps new uploads to png, jpeg, gif and webp', () => {
    expect(isUploadImageDataUrl(PNG)).toBe(true);
    expect(isUploadImageDataUrl(JPEG)).toBe(true);
    expect(isUploadImageDataUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
    expect(isUploadImageDataUrl('data:image/bmp;base64,Qk0=')).toBe(false);
    expect(isUploadImageDataUrl('/branding/WET_Primary_Logo.png')).toBe(false);
  });

  it('passes upload formats through and refuses non-images outside a browser', async () => {
    await expect(uploadImageDataUrl(PNG)).resolves.toBe(PNG);
    await expect(uploadImageDataUrl('data:text/html;base64,PHA+')).resolves.toBe('');
    // No canvas in Node, so a format that needs converting resolves '' instead of being kept.
    await expect(uploadImageDataUrl('data:image/bmp;base64,Qk0=')).resolves.toBe('');
  });

  it('checks a 2.5 MB data URL quickly', () => {
    const big = 'data:image/jpeg;base64,' + 'A'.repeat(2_500_000);
    const bad = big + '"';
    const t = Date.now();
    expect(checkImageSrc(big).ok).toBe(true);
    expect(checkImageSrc(bad).ok).toBe(false);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('escaping and placeholder', () => {
  it('escapes attribute characters', () => {
    expect(imageSrcAttr('/branding/a.png?x=1&y="2"<>')).toBe(
      '/branding/a.png?x=1\u0026amp;y=\u0026quot;2\u0026quot;\u0026lt;\u0026gt;'
    );
    expect(imageSrcAttr(PNG)).toBe(PNG);
  });

  it('renders visible text', () => {
    expect(imageUnavailableHtml()).toContain(IMAGE_UNAVAILABLE_TEXT);
  });
});

describe('figure render', () => {
  const nums = new Map([['s1::img1', 3]]);

  it('is unchanged for a valid image', () => {
    const img = { id: 'img1', dataUrl: PNG, caption: 'Pump & <skid>', widthPercent: 60 };
    const w = clampFigureWidth(60);
    const before =
      `<div class="om-figure" style="margin:12px 0 16px;text-align:center;page-break-inside:avoid;break-inside:avoid;">` +
      `<img src="${img.dataUrl}" alt="${escHtml(img.caption)}" style="width:${w}%;max-width:${w}%;height:auto;display:block;margin:0 auto 6px;" />` +
      `<p class="om-figure-caption" style="display:block;width:100%;text-align:center;font-size:var(--om-body-px, 13px);font-weight:700;font-style:normal;margin:2px auto 6px;font-family:${OM_FONT_STACK};">Figure – 3 ${escHtml(img.caption)}</p>` +
      `</div>`;
    expect(renderOneFigureHtml('s1', img, nums)).toBe(before);
  });

  it.each([
    ['quote injection', `${PNG}" onerror="alert(1)`],
    ['tag injection', `${PNG}"><img src=x onerror=alert(1)>`],
    ['script url', 'javascript:alert(1)'],
    ['inline svg markup', 'data:image/svg+xml,<svg onload=alert(1)>'],
    ['empty', ''],
  ])('shows the placeholder for %s', (_name, dataUrl) => {
    const html = renderOneFigureHtml('s1', { id: 'img1', dataUrl, caption: 'Cap' }, nums);
    expect(html).toContain(IMAGE_UNAVAILABLE_TEXT);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('onload');
    expect(html).toContain('Figure – 3 Cap');
  });
});

describe('HMI plate render', () => {
  it('keeps a valid screenshot and escapes the title', () => {
    const html = renderHmiScreenBlock('A "B" <C>', 'x < y', PNG);
    expect(html).toContain(`<img src="${PNG}" alt="A \u0026quot;B\u0026quot; \u0026lt;C\u0026gt;"`);
    expect(html).toContain('x \u0026lt; y');
    expect(html).not.toContain('<C>');
  });

  it('shows the placeholder for a rejected value and keeps "No screenshot" for none', () => {
    const bad = renderHmiScreenBlock('T', '', `${PNG}" onload="x`);
    expect(bad).toContain(IMAGE_UNAVAILABLE_TEXT);
    expect(bad).not.toContain('onload');
    expect(renderHmiScreenBlock('T', '', '')).toContain('No screenshot');
  });
});

describe('cover system image', () => {
  const ctx = {
    documentNumber: 'MCI-PS-1-OMM-REV0',
    projectType: 'PS',
    projectNumber: '1',
    client: '',
    description: '',
  };

  it('keeps a valid image', () => {
    const html = renderCoverPageHtml(ctx, { ...emptyCover(), systemImageDataUrl: JPEG });
    expect(html).toContain(`<img src="${JPEG}" alt="System"`);
  });

  it('shows the placeholder for a rejected value', () => {
    const html = renderCoverPageHtml(ctx, {
      ...emptyCover(),
      systemImageDataUrl: `${JPEG}"><script>alert(1)</script>`,
    });
    expect(html).toContain(IMAGE_UNAVAILABLE_TEXT);
    expect(html).not.toContain('<script>');
  });

  it('keeps the empty-cover box when there is no image', () => {
    const html = renderCoverPageHtml(ctx, emptyCover());
    expect(html).toContain('System image');
    expect(html).not.toContain(IMAGE_UNAVAILABLE_TEXT);
  });
});
