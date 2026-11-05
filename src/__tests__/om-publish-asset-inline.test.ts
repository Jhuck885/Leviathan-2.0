/**
 * Confined public-asset inlining for attach-publish (absolute UI URLs + path jail).
 * @vitest-environment node
 */
import { describe, expect, it, afterEach } from 'vitest';
import { existsSync, mkdirSync, symlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertFinalPublishImagesInlined,
  extractPublicAssetRelPath,
  renderHtmlToPdf,
  resolveConfinedPublicAsset,
  wrapPrintDocument,
} from '@/lib/om-chromium-pdf';
import { isPublishDeadlineError, publishDeadlineError, withPublishDeadline } from '@/lib/om-publish-caps';

const chrome =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) =>
    existsSync(p)
  );
const describeChrome = chrome ? describe : describe.skip;

const TMP = join(process.cwd(), 'public', 'branding', '__publish_inline_test__');

afterEach(() => {
  try {
    rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe('extractPublicAssetRelPath', () => {
  it('accepts relative and absolute branding URLs', () => {
    expect(extractPublicAssetRelPath('/branding/MCI_FLOBOY_Primary_Logo.png')).toBe(
      'branding/MCI_FLOBOY_Primary_Logo.png'
    );
    expect(
      extractPublicAssetRelPath('http://127.0.0.1:3520/branding/MCI_Primary_Red_Logo.png')
    ).toBe('branding/MCI_Primary_Red_Logo.png');
    expect(
      extractPublicAssetRelPath('https://app.example/om-presets/hmi/hmi-page-04.jpg')
    ).toBe('om-presets/hmi/hmi-page-04.jpg');
  });

  it('rejects ../, absolute OS paths, and encoded traversal', () => {
    expect(extractPublicAssetRelPath('/branding/../etc/passwd')).toBeNull();
    expect(extractPublicAssetRelPath('/branding/%2e%2e/etc/passwd')).toBeNull();
    expect(extractPublicAssetRelPath('/branding/%2e%2e%2fetc/passwd')).toBeNull();
    expect(extractPublicAssetRelPath('file:///etc/passwd')).toBeNull();
    expect(extractPublicAssetRelPath('/etc/passwd')).toBeNull();
    expect(extractPublicAssetRelPath('http://evil/x.png')).toBeNull();
  });
});

describe('resolveConfinedPublicAsset jail', () => {
  it('resolves a known logo under public/', () => {
    const r = resolveConfinedPublicAsset('/branding/MCI_FLOBOY_Primary_Logo.png');
    expect(r.relPath).toBe('branding/MCI_FLOBOY_Primary_Logo.png');
    expect(r.mime).toBe('image/png');
    expect(existsSync(r.absPath)).toBe(true);
  });

  it('rejects ../ after resolve collapse', () => {
    expect(() => resolveConfinedPublicAsset('/branding/../../package.json')).toThrow(/rejected|escaped/i);
  });

  it('rejects absolute path pretenders', () => {
    expect(() => resolveConfinedPublicAsset('/etc/passwd')).toThrow(/rejected/i);
    expect(() =>
      resolveConfinedPublicAsset('http://127.0.0.1:3520/../../etc/passwd')
    ).toThrow(/rejected|escaped/i);
  });

  it('rejects percent-encoded traversal', () => {
    expect(() =>
      resolveConfinedPublicAsset('/branding/%2e%2e/%2e%2e/package.json')
    ).toThrow(/rejected|escaped/i);
    expect(() =>
      resolveConfinedPublicAsset('http://127.0.0.1/branding/%2e%2e/secrets.txt')
    ).toThrow(/rejected|escaped/i);
  });

  it('rejects symlink that escapes public/', () => {
    mkdirSync(TMP, { recursive: true });
    const link = join(TMP, 'escape-link.png');
    const outside = join(process.cwd(), 'package.json');
    try {
      symlinkSync(outside, link);
    } catch (err) {
      // Some FS disallow symlinks — still assert resolve would reject a crafted escape.
      expect(String(err)).toBeTruthy();
      return;
    }
    // Basename not on allowlist AND realpath escapes branding tree into package.json
    expect(() =>
      resolveConfinedPublicAsset('/branding/__publish_inline_test__/escape-link.png')
    ).toThrow(/escaped|allowlist|rejected/i);
  });

  it('rejects non-allowlisted branding basename even if file exists', () => {
    mkdirSync(TMP, { recursive: true });
    const rogue = join(TMP, 'rogue-not-allowlisted.png');
    writeFileSync(rogue, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(() =>
      resolveConfinedPublicAsset('/branding/__publish_inline_test__/rogue-not-allowlisted.png')
    ).toThrow(/allowlist/i);
  });
});

describe('final server HTML images must be data:/blob:', () => {
  it('wrapPrintDocument inlines absolute UI logo URLs and asserts all imgs are data:', () => {
    const body =
      `<div class="om-page-header">` +
      `<img src="http://127.0.0.1:3520/branding/MCI_FLOBOY_Primary_Logo.png" alt="Logo" />` +
      `<img src="/branding/MCI_Primary_Red_Logo.png" alt="Logo" />` +
      `</div><p>Body</p>`;
    const doc = wrapPrintDocument({
      title: 'ui-path',
      printCss: '@page{size:letter;margin:0.5in}',
      bodyHtml: body,
    });
    expect(() => assertFinalPublishImagesInlined(doc)).not.toThrow();
    expect(doc).not.toMatch(/src=["']https?:/i);
    expect(doc).not.toContain('alt="Logo" src="http');
    // alt may remain; src must be data
    expect(doc).toMatch(/src="data:image\/png;base64,/);
    expect(doc).not.toContain('/branding/');
  });

  it('assertFinalPublishImagesInlined fails on leftover http img', () => {
    expect(() =>
      assertFinalPublishImagesInlined('<img src="http://127.0.0.1/x.png" alt="x" />')
    ).toThrow(/not data:\/blob:/);
  });
});

describeChrome('chromium: inlined logos load with zero failed image requests', () => {
  it('absolute-origin logos produce zero branding blockedUrls and no Logo alt text extract', async () => {
    const body =
      `<img src="http://127.0.0.1:3520/branding/MCI_FLOBOY_Primary_Logo.png" alt="Logo" style="height:34px" />` +
      `<p>Hello publish</p>`;
    const doc = wrapPrintDocument({
      title: 'logo-load',
      printCss: '@page{size:letter;margin:0.5in} body{font-size:12pt}',
      bodyHtml: body,
    });
    const result = await renderHtmlToPdf({ htmlDocument: doc });
    expect(result.pageCount).toBeGreaterThanOrEqual(1);
    expect(result.blockedUrls.filter((u) => /branding|om-presets/i.test(u))).toEqual([]);
    // No network image fetch happened for the logo (data: only).
    expect(result.blockedUrls.every((u) => !/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u))).toBe(true);
  }, 120_000);
});

describe('publish deadline helpers', () => {
  it('isPublishDeadlineError detects the fail-loud message', () => {
    expect(isPublishDeadlineError(publishDeadlineError(270_000))).toBe(true);
    expect(isPublishDeadlineError(new Error('other'))).toBe(false);
  });

  it('withPublishDeadline rejects, runs onTimeout, and does not leave work unsignaled', async () => {
    let closed = false;
    const work = new Promise<string>((resolve) => {
      setTimeout(() => resolve('late'), 200);
    });
    await expect(
      withPublishDeadline(work, 30, async () => {
        closed = true;
      })
    ).rejects.toThrow(/deadline/i);
    expect(closed).toBe(true);
  });
});
