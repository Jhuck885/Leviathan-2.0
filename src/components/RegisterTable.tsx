'use client';

import { useEffect, useRef, useState } from 'react';
import type { DocumentRegisterEntry } from '@/domain/types';
import { isEngineeringOmm, isPcnDoc } from '@/domain/config/taxonomies';
import { isWspDocType } from '@/lib/om-template-wsp';
import { RegisterDeleteDialog } from './RegisterDeleteDialog';

/**
 * Column order is load-bearing: GeneratorOmLaunch reads cells by index
 * (td[1] number, td[2] status, td[3] client, td[4] description) and puts
 * Blank into the last cell. Hide columns with CSS only, never drop them.
 */
export const REGISTER_COLUMNS = ['#', 'Document Number', 'Status', 'Client', 'Description', 'Type', ''] as const;

/** Client, Description and Type hide below 640px; the cells stay in the DOM. */
const PHONE_HIDDEN = new Set([3, 4, 5]);

export const REGISTER_TITLE_ID = 'document-register-title';

type Props = {
  register: DocumentRegisterEntry[];
  onOpen: (entry: DocumentRegisterEntry) => void;
  onRemove: (id: string) => Promise<void> | void;
};

type Pending = { id: string; documentNumber: string };

export function RegisterTable({ register, onOpen, onRemove }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [focusReq, setFocusReq] = useState(0);
  const focusTarget = useRef<{ id: string; neighbour: string | null } | null>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());

  // Runs after the commit that follows Cancel or Delete. By then a successful delete has
  // already reloaded `register` (removeEntry awaits the reload before it resolves).
  useEffect(() => {
    if (!focusReq || !focusTarget.current) return;
    const { id, neighbour } = focusTarget.current;
    focusTarget.current = null;
    const stillThere = register.some((r) => r.id === id);
    const targetId = stillThere ? id : neighbour && register.some((r) => r.id === neighbour) ? neighbour : null;
    const btn = targetId ? removeButtons.current.get(targetId) : undefined;
    if (btn) btn.focus();
    else document.getElementById(REGISTER_TITLE_ID)?.focus();
  }, [focusReq, register]);

  function cancel() {
    if (!pending) return;
    focusTarget.current = { id: pending.id, neighbour: null };
    setPending(null);
    setFocusReq((n) => n + 1);
  }

  async function confirm() {
    if (!pending) return;
    const { id } = pending;
    const idx = register.findIndex((r) => r.id === id);
    const neighbour = register[idx + 1]?.id ?? register[idx - 1]?.id ?? null;
    setPending(null);
    await onRemove(id);
    // Next row's ×, else the previous row's, else the h1. If the delete failed the row
    // is still listed, so focus goes back to its own ×.
    focusTarget.current = { id, neighbour };
    setFocusReq((n) => n + 1);
  }

  const cellHide = (i: number) => (PHONE_HIDDEN.has(i) ? ' hidden sm:table-cell' : '');

  // Stays mounted when the register empties so focus can move to the h1 after the last delete.
  if (register.length === 0) {
    return <div className="py-8 text-center text-gray-400 text-sm">No documents in the shared register yet.</div>;
  }

  return (
    <>
      <div className="overflow-x-auto sm:overflow-visible nav-scroll">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              {REGISTER_COLUMNS.map((h, i) => (
                <th
                  key={h || 'actions'}
                  className={
                    'text-[12px] font-semibold text-[#6B6B6B] uppercase tracking-wide py-2 px-2 whitespace-nowrap bg-white border-b border-[#E5E5E5] sm:sticky sm:top-[59px] sm:z-10' +
                    (i === 0 ? ' w-6' : '') +
                    cellHide(i)
                  }
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {register.map((r, idx) => {
              const superseded = r.status === 'Superseded';
              const muted = superseded ? 'text-[#6B6B6B]' : '';
              return (
                <tr key={r.id} className={`border-b border-[#EEEEEE] ${muted}`}>
                  <td className="text-[11px] text-[#6B6B6B] px-2 py-2.5 w-6 align-top">{idx + 1}</td>
                  <td className={`px-2 py-2.5 font-mono text-[11px] font-bold break-words align-top ${superseded ? 'text-[#6B6B6B]' : 'text-mci-red'}`}>{r.documentNumber}</td>
                  <td className="px-2 py-2.5 text-[10px] align-top">{r.status}</td>
                  <td className={'px-2 py-2.5 text-xs align-top' + cellHide(3)}>{r.client || '\u2014'}</td>
                  <td className={'px-2 py-2.5 text-xs max-w-[320px] truncate align-top' + cellHide(4)}>{r.description || '\u2014'}</td>
                  <td className={'px-2 py-2.5 text-[10px] align-top' + cellHide(5)}>{r.projectType}</td>
                  <td className="px-2 py-2 whitespace-nowrap align-top">
                    {(r.category === 'om' || isEngineeringOmm(r.category, r.docType)) && r.status === 'Current' && (
                      <button type="button" onClick={() => onOpen(r)} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-900 text-white mr-1">O&M</button>
                    )}
                    {isPcnDoc(r.category, r.docType) && r.status === 'Current' && (
                      <button type="button" onClick={() => onOpen(r)} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-900 text-white mr-1">PCN</button>
                    )}
                    {isWspDocType(r.docType) && r.status === 'Current' && (
                      <button type="button" onClick={() => onOpen(r)} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-900 text-white mr-1">WSP</button>
                    )}
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) removeButtons.current.set(r.id, el);
                        else removeButtons.current.delete(r.id);
                      }}
                      data-register-remove={r.id}
                      aria-label={`Delete ${r.documentNumber}`}
                      title="Delete entry"
                      onClick={() => setPending({ id: r.id, documentNumber: r.documentNumber })}
                      className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-400"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pending ? (
        <RegisterDeleteDialog documentNumber={pending.documentNumber} onCancel={cancel} onConfirm={confirm} />
      ) : null}
    </>
  );
}
