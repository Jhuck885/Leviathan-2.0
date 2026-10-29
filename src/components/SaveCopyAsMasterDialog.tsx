'use client';

/**
 * Owner-only "Save copy as Master" name dialog (numbered documents only).
 * Mirrors the Publish-to-Master first-publish name/division prompt.
 */
import { useEffect, useRef, useState } from 'react';
import { MASTER_DIVISIONS, type MasterDivision } from '@/lib/om-master-link';

type Props = {
  open: boolean;
  defaultName: string;
  defaultDivision: MasterDivision | '';
  sourceNumber: string;
  onClose: () => void;
  onSaved: (masterNumber: string) => void;
};

export function SaveCopyAsMasterDialog({
  open,
  defaultName,
  defaultDivision,
  sourceNumber,
  onClose,
  onSaved,
}: Props) {
  const [name, setName] = useState(defaultName);
  const [division, setDivision] = useState<MasterDivision | ''>(defaultDivision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultName);
    setDivision(defaultDivision);
    setError('');
    setBusy(false);
    const id = window.requestAnimationFrame(() => cancelRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, defaultName, defaultDivision]);

  if (!open) return null;

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/masters/save-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceNumber,
          name: name.trim(),
          division: division || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Couldn't save a Master copy.");
        return;
      }
      onClose();
      onSaved(String(data.masterNumber || ''));
    } catch {
      setError("Couldn't save a Master copy.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-copy-master-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 print:hidden"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl border border-gray-200 p-5">
        <h2 id="save-copy-master-title" className="text-base font-semibold text-[#1C1C1C]">
          Save copy as Master
        </h2>
        <p className="mt-1 text-sm text-[#4A4A4A]">
          Creates a new independent Master from this document. The numbered document and register row
          stay unchanged.
        </p>
        <label className="mt-4 block text-sm font-medium text-[#1C1C1C]" htmlFor="save-copy-master-name">
          Master name
        </label>
        <input
          id="save-copy-master-name"
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
          autoComplete="off"
        />
        <label className="mt-3 block text-sm font-medium text-[#1C1C1C]" htmlFor="save-copy-master-division">
          Division
        </label>
        <select
          id="save-copy-master-division"
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
          value={division}
          onChange={(e) => setDivision(e.target.value as MasterDivision | '')}
          disabled={busy}
        >
          <option value="">Select…</option>
          {MASTER_DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-[#C41230]">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            className="h-9 px-3 rounded border border-gray-300 text-sm font-medium text-[#1C1C1C] hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#2B6CB0]"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="h-9 px-3 rounded bg-[#2B6CB0] text-sm font-medium text-white hover:bg-[#255ea0] disabled:opacity-60"
            onClick={() => void confirm()}
            disabled={busy || !name.trim() || !division}
          >
            {busy ? 'Saving…' : 'Save as Master'}
          </button>
        </div>
      </div>
    </div>
  );
}
