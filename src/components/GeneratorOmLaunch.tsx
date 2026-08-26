'use client';

import { useEffect } from 'react';
import { openOmSession } from '@/lib/om-open-session';

function readGeneratedNumber(): string {
  const bar = document.querySelector('.bg-mci-charcoal .font-mono');
  const text = (bar?.textContent || '').trim();
  if (text.startsWith('MCI-') || text.startsWith('MCI–')) return text;
  return '';
}

function selectedTemplateIsBlank(): boolean {
  return Array.from(document.querySelectorAll('select')).some((s) => (s as HTMLSelectElement).value === 'blank');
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

function openForNumber(documentNumber: string, forceBlank: boolean) {
  const n = documentNumber.trim();
  if (!n) {
    alert('Generate or pick a document number in the register first.');
    return;
  }
  let stored: Record<string, string> = {};
  try {
    stored = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
  } catch {
    stored = {};
  }
  openOmSession({ ...ctxFromNumber(n, stored), documentNumber: n }, { blank: forceBlank });
}

function decorateRegisterRows() {
  document.querySelectorAll('tbody tr').forEach((tr) => {
    if (tr.querySelector('[data-mci-blank]')) return;
    const cells = tr.querySelectorAll('td');
    if (cells.length < 7) return;
    const num = (cells[1].textContent || '').trim();
    const status = (cells[2].textContent || '').trim();
    if (!num.startsWith('MCI') || status !== 'Current') return;
    const actions = cells[cells.length - 1];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-mci-blank', '1');
    btn.textContent = 'Blank';
    btn.className =
      'text-[10px] font-semibold px-2 py-0.5 rounded bg-mci-red text-white mr-1';
    actions.insertBefore(btn, actions.firstChild);
  });
}

export function GeneratorOmLaunch() {
  useEffect(() => {
    decorateRegisterRows();
    const t = window.setInterval(decorateRegisterRows, 800);

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest('button');
      const label = (btn?.textContent || '').replace(/\s+/g, ' ').trim();

      if (label === 'Open O&M Builder') {
        e.preventDefault();
        e.stopPropagation();
        openForNumber(readGeneratedNumber(), selectedTemplateIsBlank());
        return;
      }

      if (label === 'O&M') {
        const n = readRowNumber(btn as HTMLElement);
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        openForNumber(n, false);
        return;
      }

      if (label === 'Blank' || label === 'BLANK' || label === 'Open Blank Doc') {
        e.preventDefault();
        e.stopPropagation();
        const n = (btn && readRowNumber(btn as HTMLElement)) || readGeneratedNumber();
        openForNumber(n, true);
        return;
      }
    };

    document.addEventListener('click', onClick, true);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  return (
    <div className="max-w-[980px] mx-auto px-3.5 pt-3">
      <div className="bg-white border border-mci-border rounded-md px-4 py-3 flex flex-wrap items-center gap-2">
        <p className="text-[12px] text-gray-600 flex-1 min-w-[220px]">
          <strong>Blank</strong> on any Current row (MNT, ENG, OMM) opens an empty book on that number.
          <strong> O&M</strong> on an OMM row opens the WET/PS template.
        </p>
      </div>
    </div>
  );
}
