'use client';

/**
 * Owner-only Publish to Master / Make Working copy / Open Working (Designer spec-rev3 §2, §6).
 * Sits in the top bar to the left of the status text.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { bookRole, mastersLinkApplies } from '@/lib/om-book-role';
import { isOwner } from '@/lib/owner';
import { MASTER_DIVISIONS, type MasterDivision } from '@/lib/om-master-link';
import { savedTimeCentral, unnumberedDisplayName } from '@/lib/om-unnumbered';
import type { BadgeKind } from './ManualStatusBadge';

type LinkInfo = {
  state: { kind: string; masterKey?: string; reason?: string };
  masterNumber: string | null;
  masterHasDirectEdits: boolean;
  masterName: string;
  masterUpdatedAt: string;
  publishedAt: string;
  workingNumber?: string | null;
};

type Props = {
  email: string | null | undefined;
  documentNumber: string;
  ctx: { manualStatus?: unknown; masterName?: unknown; projectType?: unknown; documentNumber?: string };
  /** True when the builder has unsaved edits. */
  dirty: boolean;
  /** Server stamp of the last loaded/saved copy (Working publish expectUpdatedAt). */
  savedAt: () => string;
  onOpenedWorking?: (workingNumber: string) => void;
  onPublished?: (masterNumber: string) => void;
  onBadgeKind?: (kind: BadgeKind) => void;
};

export function PublishMasterControls({
  email,
  documentNumber,
  ctx,
  dirty,
  savedAt,
  onOpenedWorking,
  onPublished,
  onBadgeKind,
}: Props) {
  const owner = isOwner(email);
  const role = bookRole(documentNumber, ctx);
  const [link, setLink] = useState<LinkInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'publish' | 'first' | null>(null);
  const [name, setName] = useState('');
  const [division, setDivision] = useState<MasterDivision | ''>('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!dialog) return;
    // Spec: Cancel takes focus first (first publish and republish) with a visible ring.
    const id = window.requestAnimationFrame(() => cancelRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [dialog]);

  const refresh = useCallback(async () => {
    if (!owner || !documentNumber) return;
    // Numbered document books are neither Working nor Master; /api/masters/link rejects them (400).
    if (!mastersLinkApplies(role)) return;
    const q =
      role === 'working'
        ? 'workingNumber=' + encodeURIComponent(documentNumber)
        : 'masterNumber=' + encodeURIComponent(documentNumber);
    try {
      const res = await fetch('/api/masters/link?' + q);
      if (!res.ok) return;
      const data = (await res.json()) as LinkInfo;
      setLink(data);
      if (data.masterName) setName(data.masterName);
      if (role === 'working') {
        const k = data.state?.kind;
        if (k === 'duplicate') onBadgeKind?.('working-duplicate');
        else if (k === 'unlinked') onBadgeKind?.('working-unlinked');
        else onBadgeKind?.('working');
      } else if (role === 'master') {
        onBadgeKind?.('master');
      }
    } catch {
      // ignore
    }
  }, [owner, documentNumber, role, onBadgeKind]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2500);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!owner || !mastersLinkApplies(role)) return null;

  const duplicate = link?.state?.kind === 'duplicate';
  const unlinked = link?.state?.kind === 'unlinked';
  const linked = link?.state?.kind === 'linked';
  const firstPublish = role === 'working' && (unlinked || !link?.masterNumber || !linked);

  async function publish() {
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = {
        workingNumber: documentNumber,
        expectUpdatedAt: savedAt(),
      };
      if (firstPublish || dialog === 'first') {
        body.name = name.trim();
        body.division = division;
      }
      const res = await fetch('/api/masters/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === 'PUBLISH_SAVE_FIRST') {
          setError("Couldn't publish. Save first, then publish again.");
        } else {
          setError(data.error || "Couldn't publish.");
        }
        return;
      }
      setDialog(null);
      setToast('Published to Master.');
      onPublished?.(String(data.masterNumber || ''));
      void refresh();
    } catch {
      setError("Couldn't publish.");
    } finally {
      setBusy(false);
    }
  }

  async function makeWorking() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/masters/working-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ masterNumber: documentNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === 'MASTER_HAS_WORKING' && data.workingNumber) {
          setError('This Master already has a Working copy.');
          // Offer Open Working via the same button path.
          onOpenedWorking?.(String(data.workingNumber));
          return;
        }
        setError(data.error || "Couldn't make a Working copy.");
        return;
      }
      setToast('Working copy made.');
      onOpenedWorking?.(String(data.workingNumber));
      void refresh();
    } catch {
      setError("Couldn't make a Working copy.");
    } finally {
      setBusy(false);
    }
  }

  const masterLabel = link?.masterName || 'this Master';
  const savedLabel = savedAt() ? savedTimeCentral(savedAt()) : 'your last saved version';
  const overwrite =
    (linked && link?.masterHasDirectEdits) ||
    (firstPublish && !!link?.masterNumber) ||
    (role === 'working' && link?.masterHasDirectEdits);

  return (
    <div className="flex items-center gap-2 shrink-0" data-testid="publish-master-controls">
      {toast ? (
        <span className="text-[12px] text-[#1B7A43]" role="status">
          {toast}
        </span>
      ) : null}
      {role === 'working' ? (
        <button
          type="button"
          disabled={busy || dirty || duplicate}
          title={
            dirty
              ? 'Save first. Publishing uses your last saved version.'
              : duplicate
                ? 'Another Working is linked to this Master.'
                : 'Publish this Working copy to Master'
          }
          onClick={() => {
            setError('');
            setDialog(firstPublish ? 'first' : 'publish');
            if (!division) setDivision((String(ctx.projectType || 'PS').toUpperCase() as MasterDivision) || 'PS');
          }}
          className={
            duplicate || dirty
              ? 'h-8 px-2.5 rounded text-[12px] font-semibold bg-[#EEF1F4] border border-[#E0E0E0] text-[#4A4A4A] cursor-not-allowed'
              : 'h-8 px-2.5 rounded text-[12px] font-semibold text-white bg-[#1565A3] hover:bg-[#0F4E7A]'
          }
        >
          Publish to Master
        </button>
      ) : null}
      {role === 'master' && !link?.workingNumber ? (
        <button
          type="button"
          disabled={busy}
          title="Make a private Working copy. The Master isn't changed."
          onClick={() => void makeWorking()}
          className="h-8 px-2.5 rounded text-[12px] font-semibold border border-[#1565A3] text-[#1565A3] bg-white hover:bg-[#EEF3F8]"
        >
          Make Working copy
        </button>
      ) : null}
      {role === 'master' && link?.workingNumber ? (
        <button
          type="button"
          disabled={busy}
          title="Open the linked Working copy"
          onClick={() => onOpenedWorking?.(String(link.workingNumber))}
          className="h-8 px-2.5 rounded text-[12px] font-semibold border border-[#1565A3] text-[#1565A3] bg-white hover:bg-[#EEF3F8]"
        >
          Open Working
        </button>
      ) : null}

      {dialog ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-master-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDialog(null);
          }}
        >
          <div className="w-full max-w-md rounded-md bg-white border border-[#E0E0E0] shadow-lg p-4">
            <h2 id="publish-master-title" className="text-[16px] font-semibold text-[#1C1C1C] mb-2">
              Publish to Master?
            </h2>
            {dialog === 'first' ? (
              <>
                <p className="text-[13px] text-[#4A4A4A] mb-3">
                  Everyone will be able to see this Master and create documents from it.
                </p>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                  Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full mb-3 px-2 py-1.5 border border-gray-300 rounded text-[13px] focus:outline-none focus:ring-2 focus:ring-[#1565A3]"
                  placeholder="e.g. FloBoy O&M"
                />
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                  Division
                </label>
                <select
                  value={division}
                  onChange={(e) => setDivision(e.target.value as MasterDivision)}
                  className="w-full mb-3 px-2 py-1.5 border border-gray-300 rounded text-[13px] focus:outline-none focus:ring-2 focus:ring-[#1565A3]"
                >
                  <option value="">Select…</option>
                  {MASTER_DIVISIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p className="text-[13px] text-[#4A4A4A] mb-3">
                This replaces the current Master of <em>{masterLabel}</em> with your last saved Working
                version (saved {savedLabel}). Everyone will see the new Master. Documents already
                created from it don&apos;t change.
              </p>
            )}
            {overwrite ? (
              <div className="mb-3 px-3 py-2 rounded border border-[#F5C0C9] bg-[#FAE8EC] text-[13px] text-[#C41230]">
                The Master has edits made after it was last published
                {link?.masterUpdatedAt ? ` (${savedTimeCentral(link.masterUpdatedAt)})` : ''}.{' '}
                <strong>Publishing replaces them.</strong>
              </div>
            ) : null}
            {unnumberedDisplayName(link?.masterNumber || '') === 'WET RO - Master' ||
            unnumberedDisplayName(documentNumber) === 'WET RO - Master' ||
            masterLabel === 'WET RO - Master' ? (
              <p className="mb-3 text-[13px] text-[#4A4A4A]">This replaces WET RO - Master.</p>
            ) : null}
            {error ? (
              <p className="mb-3 text-[13px] text-[#C41230]" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                ref={cancelRef}
                onClick={() => setDialog(null)}
                className="h-8 px-3 rounded border border-gray-300 text-[12px] font-semibold text-[#1C1C1C] focus:outline-none focus:ring-2 focus:ring-[#1565A3]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || (dialog === 'first' && (!name.trim() || !division))}
                onClick={() => void publish()}
                className="h-8 px-3 rounded text-[12px] font-semibold text-white bg-[#1565A3] disabled:opacity-50"
              >
                {busy ? 'Publishing…' : 'Publish to Master'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {error && !dialog ? (
        <span className="text-[12px] text-[#C41230]" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
