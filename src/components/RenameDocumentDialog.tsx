'use client';

import { useState, useEffect } from 'react';

export type RenameCtx = {
  documentNumber: string;
  projectType?: string;
  projectNumber?: string;
  client?: string;
  description?: string;
  revision?: string;
  revisionLabel?: string;
  docType?: string;
  docTypeName?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Current number (from) */
  from: string;
  /** Optional context fields to edit alongside the number */
  initialCtx?: Partial<RenameCtx>;
  /** Called after successful server rename */
  onRenamed: (result: { to: string; ctx: Record<string, unknown> }) => void;
};

export function RenameDocumentDialog({
  open,
  onClose,
  from,
  initialCtx,
  onRenamed,
}: Props) {
  const [to, setTo] = useState(from);
  const [projectNumber, setProjectNumber] = useState(initialCtx?.projectNumber || '');
  const [client, setClient] = useState(initialCtx?.client || '');
  const [description, setDescription] = useState(initialCtx?.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTo(from);
      setProjectNumber(initialCtx?.projectNumber || '');
      setClient(initialCtx?.client || '');
      setDescription(initialCtx?.description || '');
      setError('');
      setBusy(false);
    }
  }, [open, from, initialCtx?.projectNumber, initialCtx?.client, initialCtx?.description]);

  if (!open) return null;

  const submit = async () => {
    const next = to.trim();
    if (!next) {
      setError('Enter the corrected document number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/drafts/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: next,
          ctx: {
            projectNumber: projectNumber.trim(),
            client: client.trim(),
            description: description.trim(),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Rename failed (${res.status})`);
        setBusy(false);
        return;
      }

      // LocalStorage: move draft key + update context
      try {
        const oldKey = 'mci_om_draft_' + from;
        const newKey = 'mci_om_draft_' + next;
        const raw = localStorage.getItem(oldKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.documentNumber = next;
          parsed.ctx = { ...(parsed.ctx || {}), ...(data.ctx || {}), documentNumber: next };
          localStorage.setItem(newKey, JSON.stringify(parsed));
          if (oldKey !== newKey) localStorage.removeItem(oldKey);
        }
        localStorage.setItem(
          'mci_om_context',
          JSON.stringify({ ...(data.ctx || {}), documentNumber: next, num: next })
        );
        localStorage.setItem('mci_om_load_from_server', next);
      } catch {
        // ignore localStorage errors
      }

      onRenamed({ to: next, ctx: data.ctx || { documentNumber: next } });
      onClose();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-doc-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-mci-border bg-white shadow-xl">
        <div className="border-b border-gray-100 px-4 py-3">
          <h2 id="rename-doc-title" className="text-sm font-bold text-mci-charcoal uppercase tracking-wide">
            Change document number
          </h2>
          <p className="mt-1 text-[11px] text-gray-500">
            Correct a wrong project / client code without losing O&M progress. Draft content stays;
            only the number (and register row, if any) is updated.
          </p>
        </div>

        <div className="space-y-3 px-4 py-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
              Current number
            </label>
            <div className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 font-mono text-[12px] text-gray-700 break-all">
              {from}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
              New document number
            </label>
            <input
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full rounded border border-mci-border px-2.5 py-2 font-mono text-[13px] focus:border-mci-red focus:outline-none"
              placeholder="MCI–PS–12345–CLIENT–DESC–OMM–REV0.1"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Project number
              </label>
              <input
                type="text"
                value={projectNumber}
                onChange={(e) => setProjectNumber(e.target.value)}
                className="w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] focus:border-mci-red focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Client
              </label>
              <input
                type="text"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                className="w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] focus:border-mci-red focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] focus:border-mci-red focus:outline-none"
            />
          </div>

          {error ? (
            <p className="rounded border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded border border-gray-300 px-3 py-1.5 text-[12px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="rounded bg-mci-red px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-mci-red-dark disabled:opacity-50"
          >
            {busy ? 'Updating…' : 'Save new number'}
          </button>
        </div>
      </div>
    </div>
  );
}
