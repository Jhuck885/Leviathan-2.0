'use client';

import { useEffect } from 'react';
import { openOmSession } from '@/lib/om-open-session';

function readGeneratedNumber(): string {
  const bar = document.querySelector('.bg-mci-charcoal .font-mono');
  const text = (bar?.textContent || '').trim();
  if (text.startsWith('MCI-') || text.startsWith('MCI–')) return text;
  return '';
}

function readRowNumber(btn: HTMLElement): string {
  const row = btn.closest('tr');
  const cell = row?.querySelector('td.font-mono, td .font-mono, td');
  const all = row?.querySelectorAll('td');
  if (all && all.length > 1) {
    const n = (all[1].textContent || '').trim();
    if (n.startsWith('MCI')) return n;
  }
  const t = (cell?.textContent || '').trim();
  return t.startsWith('MCI') ? t : '';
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

export function GeneratorOmLaunch() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest('button');
      if (!btn) return;
      const label = (btn.textContent || '').replace(/\s+/g, ' ').trim();

      if (label === 'Open O&M Builder') {
        e.preventDefault();
        e.stopPropagation();
        const n = readGeneratedNumber();
        if (!n) {
          alert('Complete the number first, then Add to Register / Open O&M.');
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
        const n = readRowNumber(btn);
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        openOmSession(ctxFromNumber(n), { blank: false });
      }
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const openBlank = () => {
    const n = readGeneratedNumber();
    if (!n) {
      alert('Generate a full O&M document number first, then Open Blank O&M.');
      return;
    }
    let ctx: Record<string, string> = {};
    try {
      ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    } catch {
      ctx = {};
    }
    openOmSession({ ...ctxFromNumber(n, ctx), documentNumber: n }, { blank: true });
  };

  return (
    <div className="max-w-[980px] mx-auto px-3.5 pt-3">
      <div className="bg-white border border-mci-border rounded-md px-4 py-3 flex flex-wrap items-center gap-2">
        <p className="text-[12px] text-gray-600 flex-1 min-w-[200px]">
          After you generate and add a number: open the WET/PS template, or start a blank book on that number.
        </p>
        <button
          type="button"
          onClick={openBlank}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
        >
          Open Blank O&M
        </button>
      </div>
    </div>
  );
}
