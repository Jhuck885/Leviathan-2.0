import { escHtml } from './om-rich-text';

/** Formats a new upload is stored in. Anything else is converted to PNG first. */
export const UPLOAD_IMAGE_FORMATS = ['png', 'jpeg', 'gif', 'webp'] as const;

/**
 * Extra formats an older saved value or a local copy can still hold, because
 * earlier upload paths kept the file's own type. They are only ever rendered as
 * an <img> source in base64 form, where the browser treats them as a picture.
 */
const SAVED_IMAGE_FORMATS = [
  'jpg',
  'svg+xml',
  'bmp',
  'x-ms-bmp',
  'avif',
  'x-icon',
  'vnd.microsoft.icon',
  'tiff',
  'heic',
  'heif',
] as const;

const RENDER_FORMATS = new Set<string>([...UPLOAD_IMAGE_FORMATS, ...SAVED_IMAGE_FORMATS]);
const UPLOAD_FORMATS = new Set<string>(UPLOAD_IMAGE_FORMATS);

const DATA_URL_RE =
  /^data:image\/([a-z0-9.+-]+)((?:;[a-z0-9-]+=[a-z0-9._-]+)*);base64,([A-Za-z0-9+/]+={0,2})$/i;

/** Same-origin static images shipped with the app. */
const STATIC_PATH_RE =
  /^\/(?:branding|om-presets)(?:\/(?:[A-Za-z0-9_~-]|%[0-9A-Fa-f]{2}|\.(?!\.))+)+\.(?:png|jpe?g|gif|webp|svg)(?:\?[A-Za-z0-9=&._-]*)?$/i;

export const IMAGE_UNAVAILABLE_TEXT = 'Image could not be displayed';

export type ImageSrcCheck =
  | { ok: true; src: string; kind: 'data' | 'path'; format: string }
  | { ok: false; reason: 'empty' | 'format' | 'scheme' };

function pathFormat(path: string): string {
  const ext = path.split('?')[0].split('.').pop() || '';
  return ext.toLowerCase() === 'jpg' ? 'jpeg' : ext.toLowerCase();
}

/** Decide whether a stored image value may be used as an <img> source. */
export function checkImageSrc(raw: unknown): ImageSrcCheck {
  const src = typeof raw === 'string' ? raw : '';
  if (!src) return { ok: false, reason: 'empty' };
  if (/^data:/i.test(src)) {
    const match = DATA_URL_RE.exec(src);
    if (!match) return { ok: false, reason: 'format' };
    const format = match[1].toLowerCase();
    if (!RENDER_FORMATS.has(format)) return { ok: false, reason: 'format' };
    return { ok: true, src, kind: 'data', format };
  }
  if (src.startsWith('/') && !src.startsWith('//') && !/%2e/i.test(src) && STATIC_PATH_RE.test(src)) {
    return { ok: true, src, kind: 'path', format: pathFormat(src) };
  }
  return { ok: false, reason: 'scheme' };
}

/** The value itself when it may be rendered, otherwise ''. */
export function safeImageSrc(raw: unknown): string {
  const check = checkImageSrc(raw);
  return check.ok ? check.src : '';
}

/** True for a base64 PNG, JPEG, GIF or WebP data URL, the formats new uploads keep. */
export function isUploadImageDataUrl(raw: unknown): boolean {
  const check = checkImageSrc(raw);
  return check.ok && check.kind === 'data' && UPLOAD_FORMATS.has(check.format);
}

/** Escaped value for a double-quoted src attribute. */
export function imageSrcAttr(src: string): string {
  return escHtml(src);
}

/** Visible stand-in for an image that cannot be shown. */
export function imageUnavailableHtml(style = ''): string {
  return (
    `<div class="om-image-unavailable" style="box-sizing:border-box;border:1px dashed #999;background:#f5f5f5;` +
    `color:#555;font-size:11px;font-weight:700;text-align:center;padding:24px 8px;${style}">` +
    `${IMAGE_UNAVAILABLE_TEXT}</div>`
  );
}

/** Redraw a decodable image as PNG. Resolves '' when the browser cannot read it. */
export function convertToPngDataUrl(src: string): Promise<string> {
  if (typeof document === 'undefined' || !src) return Promise.resolve('');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const width = Math.max(1, img.naturalWidth || img.width);
        const height = Math.max(1, img.naturalHeight || img.height);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/png');
        resolve(isUploadImageDataUrl(out) ? out : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = src;
  });
}

/**
 * Value an upload path may store: PNG, JPEG, GIF and WebP pass through, any
 * other image the browser can decode (SVG, BMP, ICO, AVIF, ...) is redrawn
 * as PNG, and anything else resolves ''.
 */
export async function uploadImageDataUrl(dataUrl: string): Promise<string> {
  if (isUploadImageDataUrl(dataUrl)) return dataUrl;
  if (!/^data:image\/[a-z0-9.+-]+(?:;[a-z0-9-]+=[a-z0-9._-]+)*;base64,/i.test(dataUrl)) return '';
  return convertToPngDataUrl(dataUrl);
}

export const UPLOAD_IMAGE_UNREADABLE =
  'This image format could not be read. Save it as PNG or JPEG and try again.';
