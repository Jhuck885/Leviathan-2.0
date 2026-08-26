const DROP_TITLES =
  /^(System Description|Installation|Operation|General Maintenance|Troubleshooting Guide|Troubleshooting|Pump and Motors|Pumps and Motors|Mechanical Components|Electrical Components|Instrumentation|Mechanical and Electrical Drawings|HMI Screenshots and Navigation|APPENDIX)$/i;

function headingTitle(text: string): string {
  return String(text || '')
    .replace(/^Section\s+\d+(?:\.\d+)*\s+/i, '')
    .trim();
}

export function isMntFilterExport(filename: string, html: string): boolean {
  const src = `${filename}\n${html.slice(0, 12000)}`;
  if (/MNT/i.test(src)) return true;
  if (/FILTER MAINTENANCE/i.test(src)) return true;
  if (/FLTR\s*MAINT/i.test(src)) return true;
  return false;
}

export function pruneMntResiduals(doc: Document): void {
  const coverPs = Array.from(doc.querySelectorAll('.om-cover p'));
  const omLine = coverPs.find((p) => /OPERATION AND MAINTENANCE MANUAL/i.test(p.textContent || ''));
  const filterLine = coverPs.find((p) => /FILTER MAINTENANCE MANUAL/i.test(p.textContent || ''));
  if (omLine && filterLine && omLine !== filterLine) omLine.remove();
  else if (omLine) omLine.textContent = 'FILTER MAINTENANCE MANUAL';

  Array.from(doc.querySelectorAll('h2.om-major-heading')).forEach((h) => {
    const title = headingTitle(h.textContent || '');
    if (/^System Description$/i.test(title)) {
      h.innerHTML = (h.innerHTML || '').replace(/System Description/g, 'Safety and Hold Points');
    }
  });

  const headings = Array.from(
    doc.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading')
  );
  headings.forEach((h) => {
    if (!DROP_TITLES.test(headingTitle(h.textContent || ''))) return;
    let n = h.nextElementSibling;
    h.parentElement?.removeChild(h);
    while (n && !/^H[1-4]$/.test(n.tagName)) {
      const next = n.nextElementSibling;
      n.parentElement?.removeChild(n);
      n = next;
    }
  });

  Array.from(doc.querySelectorAll('.om-toc .toc-page')).forEach((el) => {
    if ((el.textContent || '').trim() === 'X') el.textContent = '';
  });
}
