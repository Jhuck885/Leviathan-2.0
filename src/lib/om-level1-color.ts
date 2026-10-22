

function rgbToHex(input: string): string | null {
  const raw = String(input || '').trim();
  const hex = raw.match(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h.toUpperCase();
  }
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return null;
  const n = (v: string) => Math.max(0, Math.min(255, parseInt(v, 10))).toString(16).padStart(2, '0');
  return ('#' + n(rgb[1]) + n(rgb[2]) + n(rgb[3])).toUpperCase();
}

/** Level 1 headings in `heading` (default: the brand blue); level 1 TOC lines keep the brand blue. */
export function paintLevel1BrandBlue(doc: Document, blue: string, heading?: string): void {
  const color = blue || '#00468B';
  const headingColor = heading || color;

  doc.querySelectorAll('h2, h3, h4').forEach((node) => {
    const el = node as HTMLElement;
    const isMajor = el.classList.contains('om-major-heading');
    const isSub = el.classList.contains('om-sub-heading');

    if (isMajor) {
      el.style.setProperty('color', headingColor, 'important');
      el.querySelectorAll('strong, span').forEach((child) => {
        (child as HTMLElement).style.setProperty('color', headingColor, 'important');
      });
      return;
    }

    if (isSub || el.classList.contains('om-sub-heading')) {
      el.style.setProperty('color', '#111111', 'important');
      el.querySelectorAll('strong, span').forEach((child) => {
        (child as HTMLElement).style.setProperty('color', '#111111', 'important');
      });
    }
  });

  doc.querySelectorAll('.toc-line').forEach((node) => {
    const el = node as HTMLElement;
    const isL1 = el.classList.contains('l1');
    const ink = isL1 ? color : '#111111';
    el.style.setProperty('color', ink, 'important');
    el.querySelectorAll('span').forEach((child) => {
      (child as HTMLElement).style.setProperty('color', ink, 'important');
    });
  });
}

function stampInk(el: HTMLElement, hex: string) {
  el.style.setProperty('color', hex, 'important');
  el.style.setProperty('-webkit-text-fill-color', hex, 'important');
  el.style.setProperty('print-color-adjust', 'exact', 'important');
  el.style.setProperty('-webkit-print-color-adjust', 'exact', 'important');
  el.style.setProperty('color-adjust', 'exact', 'important');
}


export function paintOmTextColors(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.om-color, span[data-color], a.om-link, font[color]').forEach((el) => {
    const fromData = (el.dataset.color || '').trim();
    const fromAttr = (el.getAttribute('color') || '').trim();
    const fromStyle = (el.style.color || '').trim();
    const hex = rgbToHex(fromData) || rgbToHex(fromAttr) || rgbToHex(fromStyle);
    if (!hex) return;
    stampInk(el, hex);
    el.querySelectorAll<HTMLElement>('span, a, font, strong, em').forEach((child) => stampInk(child, hex));
  });
}
