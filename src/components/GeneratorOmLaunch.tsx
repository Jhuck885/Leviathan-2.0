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
  const selects = Array.from(document.querySelectorAll('select'));
  return selects.some((s) => s.value === 'blank');
}

function readSelectedTemplateId(): string {
  const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
  const hit = selects.find((s) => s.value && (s.value === 'blank' || s.value.includes('swro') || s.value.includes('bwro') || s.value.includes('mmf') || s.value.includes('ps-go-by') || s.value.includes('generic') || s.value.includes('lcsw')));
  return hit?.value || '';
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
    alert('Generate or click a document number first.');
    return;
  }
  let stored: Record<string, string> = {};
  try {
    stored = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
  } catch {
    stored = {};
  }
  const tmpl = readSelectedTemplateId();
  const blank = forceBlank || tmpl === 'blank' || selectedTemplateIsBlank();
  const extra: Record<string, string> = { ...stored };
  if (tmpl && tmpl !== 'blank' && tmpl !== 'ps-go-by') extra.wetTemplateId = tmpl;
  if (tmpl === 'ps-go-by' || tmpl === 'blank') extra.psTemplateId = tmpl;
  if (tmpl === 'blank') extra.wetTemplateId = 'blank';
  openOmSession({ ...ctxFromNumber(n, extra), documentNumber: n }, { blank });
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

      const cell = target.closest('td');
      if (cell && cell.className.includes('font-mono')) {
        const n = (cell.textContent || '').trim();
        if (n.startsWith('MCI')) {
          e.preventDefault();
          e.stopPropagation();
          openForNumber(n, true);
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
          Pick <strong>Blank Document</strong> in the template dropdown, then Open O&M Builder.
          Or click a register number for a blank book on any type (MNT / ENG / OMM).
        </p>
        <button
          type="button"
          onClick={() => openForNumber(readGeneratedNumber(), true)}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
        >
          Open Blank Doc
        </button>
      </div>
    </div>
  );
}
