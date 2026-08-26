'use client';

import { useEffect } from 'react';
import { openOmSession } from '@/lib/om-open-session';

function readGeneratedNumber(): string {
  const bar = document.querySelector('.bg-mci-charcoal .font-mono');
  const text = (bar?.textContent || '').trim();
  if (text.startsWith('MCI-') || text.startsWith('MCI–')) return text;
  return '';
}

function readRowNumber(el: HTMLElement): string {
  const row = el.closest('tr');
  if (!row) return '';
  const cells = row.querySelectorAll('td');
  if (cells.length > 1) {
    const n = (cells[1].textContent || '').trim();
    if (n.startsWith('MCI')) return n;
  }
  return '';
}

function ctxFromNumber(documentNumber: string, extra?: Record<string, string>) {
  const parts = documentNumber.split(/[–-]/).map((p) => p.trim()).filter(Boolean);
  return {
    documentNumber,
    projectType: extra?.projectType || parts[1] || '',
    projectNumber: extra?.projectNumber || parts[2] || '',
    client: extra?.client || '',
    description: extra?.description || '',
    docType: extra?.docType || '',
    docTypeName: extra?.docTypeName || '',
    revision: extra?.revision || '',
    revisionLabel: extra?.revisionLabel || '',
    ...extra,
  };
}

function openBlank(documentNumber: string) {
  const n = documentNumber.trim();
  if (!n) {
    alert('Generate or click a document number first.');
    return;
  }
  let stored: Record<string, string> = {};
  try {
    stored = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
  } catch {
    stored = {};
  }
  openOmSession({ ...ctxFromNumber(n, stored), documentNumber: n }, { blank: true });
}

export function GeneratorOmLaunch() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest('button');
      const label = (btn?.textContent || '').replace(/\s+/g, ' ').trim();

      if (label === 'Open O&M Builder') {
        e.preventDefault();
        e.stopPropagation();
        const n = readGeneratedNumber();
        if (!n) {
          alert('Complete the number first.');
          return;
        }
        let ctx: Record<string, string> = {};
        try {
          ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
        } catch {
          ctx = {};
        }
        openOmSession({ ...ctxFromNumber(n, ctx), documentNumber: n }, { blank: false });
        return;
      }

      if (label === 'O&M') {
        const n = readRowNumber(btn as HTMLElement);
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        openOmSession(ctxFromNumber(n), { blank: false });
        return;
      }

      if (label === 'Blank' || label === 'BLANK') {
        const n = readRowNumber(btn as HTMLElement) || readGeneratedNumber();
        e.preventDefault();
        e.stopPropagation();
        openBlank(n);
        return;
      }

      // Click the document number itself — any type (MNT, ENG, OMM)
      const cell = target.closest('td');
      if (cell && cell.className.includes('font-mono')) {
        const n = (cell.textContent || '').trim();
        if (n.startsWith('MCI')) {
          e.preventDefault();
          e.stopPropagation();
          openBlank(n);
        }
      }
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return (
    <div className="max-w-[980px] mx-auto px-3.5 pt-3">
      <div className="bg-white border border-mci-border rounded-md px-4 py-3 flex flex-wrap items-center gap-2">
        <p className="text-[12px] text-gray-600 flex-1 min-w-[220px]">
          Any document type (OMM, MNT, ENG…). Click a <strong>number in the register</strong> to
          open a blank book, or use <strong>O&M</strong> on an OMM row for the WET/PS template.
        </p>
        <button
          type="button"
          onClick={() => openBlank(readGeneratedNumber())}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
        >
          Open Blank Doc
        </button>
      </div>
    </div>
  );
}
