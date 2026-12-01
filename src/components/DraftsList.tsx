'use client';

import { useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { RenameDocumentDialog } from './RenameDocumentDialog';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { draftDeletePrompt, draftsBulkDeletePrompt, isPlaceholderDocNumber, masterDisplayTitle, publishedDateCentral, unnumberedDisplayName, unnumberedLabel } from '@/lib/om-unnumbered';
import { formatPublishedOnYmd } from '@/lib/master-public-view';
import { forgetDeletedBook } from '@/lib/om-open-context';
import { localCopyIdentityDiffers } from '@/lib/om-book-identity';
import { setAsideLocalCopy } from '@/lib/om-local-book-cache';
import { isOwner } from '@/lib/owner';
import { bookRole } from '@/lib/om-book-role';
import { ManualStatusBadge } from './ManualStatusBadge';
import { SessionEmailContext } from '@/lib/session-email-context';

type DraftSummary = {
  id: string;
  documentNumber: string;
  client: string;
  description: string;
  projectType: string;
  revision: string;
  status: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  sizeBytes?: number;
  manualStatus?: string;
  masterName?: string;
  workingOf?: string;
  role?: 'master' | 'working' | 'document';
  publishedOn?: string;
};

function formatWhen(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatSize(bytes: number | undefined): string {
  const n = typeof bytes === 'number' && bytes > 0 ? bytes : 0;
  // Master public rows (and empty books) report 0 — show an em dash, not "0 B".
  if (!n) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function shortEmail(email: string | null | undefined): string {
  if (!email) return '\u2014';
  const local = email.split('@')[0] || email;
  return local;
}

function masterPublishedLabel(d: DraftSummary): string {
  if (d.publishedOn) {
    const s = formatPublishedOnYmd(d.publishedOn);
    return s ? `Published ${s}` : '';
  }
  const s = publishedDateCentral(d.updatedAt);
  return s ? `Published ${s}` : '';
}


function masterRowName(d: DraftSummary): string {
  return masterDisplayTitle(d);
}

/** Working row title: "<Master name> · Working" when linked; else Unnumbered (Working). */
function workingRowName(d: DraftSummary, byKey: Map<string, DraftSummary>): string {
  const of = String(d.workingOf || '').trim();
  if (of) {
    const m = byKey.get(of.toUpperCase()) || byKey.get(of);
    if (m) return `${masterRowName(m)} · Working`;
    return 'Unnumbered (Working)';
  }
  return unnumberedLabel(d);
}

function draftRowTitle(d: DraftSummary, byKey: Map<string, DraftSummary>): string {
  const role = bookRole(d.documentNumber, d);
  if (role === 'master') return masterRowName(d);
  if (role === 'working') return workingRowName(d, byKey);
  if (isPlaceholderDocNumber(d.documentNumber)) return unnumberedLabel(d);
  return d.documentNumber;
}

export function DraftsList({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Deleting a book is owner-only (the server refuses everyone else).
  const canDelete = isOwner(useContext(SessionEmailContext));
  const draftsByKey = useMemo(() => {
    const m = new Map<string, DraftSummary>();
    for (const d of drafts) {
      m.set(d.documentNumber, d);
      m.set(d.documentNumber.toUpperCase(), d);
    }
    return m;
  }, [drafts]);

  const [database, setDatabase] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [purgedNote, setPurgedNote] = useState('');
  const [renameFrom, setRenameFrom] = useState<string | null>(null);
  const [renameMeta, setRenameMeta] = useState<{
    client: string;
    description: string;
    projectType: string;
    manualStatus?: string;
  } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DraftSummary | null>(null);

  const [total, setTotal] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setPurgedNote('');
    try {
      const res = await fetch('/api/drafts');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || data.message || 'Failed to load drafts');
        setDrafts([]);
        setDatabase(false);
      } else {
        setDrafts(Array.isArray(data.drafts) ? data.drafts : []);
        setTotal(typeof data.total === 'number' ? data.total : null);
        setDatabase(data.database !== false);
        setMessage(data.source === 'drive' || data.source === 'both' ? 'drive' : 'server');
        if (typeof data.purged === 'number' && data.purged > 0) {
          setPurgedNote(`Deleted ${data.purged} leftover file(s).`);
        }
        setSelected(new Set());
      }
    } catch {
      setError('Could not reach drafts API');
      setDatabase(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totalBytes = useMemo(
    () => drafts.reduce((sum, d) => sum + (d.sizeBytes || 0), 0),
    [drafts]
  );

  const selectedBytes = useMemo(() => {
    let n = 0;
    drafts.forEach((d) => {
      if (selected.has(d.documentNumber)) n += d.sizeBytes || 0;
    });
    return n;
  }, [drafts, selected]);

  const allSelected = drafts.length > 0 && selected.size === drafts.length;

  const toggleOne = (docNum: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(docNum)) next.delete(docNum);
      else next.add(docNum);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(drafts.map((d) => d.documentNumber)));
  };

  const openDraft = async (docNum: string) => {
    setOpening(docNum);
    try {
      let ctx: Record<string, unknown> = { documentNumber: docNum, num: docNum };
      let draftPayload: Record<string, unknown> | null = null;
      try {
        const res = await fetch('/api/drafts/' + encodeURIComponent(docNum));
        if (res.ok) {
          const data = await res.json();
          if (data.draft) {
            draftPayload = data.draft;
            const serverCtx =
              data.draft.ctx && typeof data.draft.ctx === 'object'
                ? (data.draft.ctx as Record<string, unknown>)
                : {};
            const rest: Record<string, unknown> = { ...serverCtx };
            delete rest.sectionOverrides;
            ctx = { ...rest, documentNumber: docNum, num: docNum };
          }
        }
      } catch {
        
      }
      try {
        const localRaw = localStorage.getItem('mci_om_draft_' + docNum);
        const sideRaw = localStorage.getItem('mci_om_fields_' + docNum);
        let localDraft = localRaw ? (JSON.parse(localRaw) as { savedAt?: string; ctx?: Record<string, unknown> }) : null;
        let side = sideRaw ? (JSON.parse(sideRaw) as { savedAt?: string; ctx?: Record<string, unknown> }) : null;
        // A copy here made under another template identity than the server copy's never wins: it is
        // put aside, and the builder opens the server copy (and says so).
        const serverCtxForCheck = draftPayload?.ctx as Record<string, unknown> | undefined;
        if (
          draftPayload &&
          (localCopyIdentityDiffers(serverCtxForCheck, localDraft?.ctx, docNum) ||
            localCopyIdentityDiffers(serverCtxForCheck, side?.ctx, docNum))
        ) {
          setAsideLocalCopy(localStorage, docNum);
          localDraft = null;
          side = null;
        }
        const localTime = Math.max(
          Date.parse(String(localDraft?.savedAt || '')) || 0,
          Date.parse(String(side?.savedAt || '')) || 0
        );
        const serverTime =
          Date.parse(String(draftPayload?.updatedAt || draftPayload?.savedAt || '')) || 0;
        const keepLocal = localTime > 0 && localTime >= serverTime;
        localStorage.setItem('mci_om_context', JSON.stringify(keepLocal ? { ...ctx, documentNumber: docNum, num: docNum } : ctx));
        localStorage.setItem('mci_om_load_from_server', docNum);
        if (draftPayload && !keepLocal) {
          localStorage.setItem(
            'mci_om_draft_' + docNum,
            JSON.stringify({
              documentNumber: docNum,
              ctx,
              fields: draftPayload.fields || {},
              customSections: draftPayload.customSections || {},
              mediaMap: draftPayload.mediaMap || {},
              cover: draftPayload.cover || {},
              revisionRows: draftPayload.revisionRows || [],
              sectionOverrides:
                draftPayload.sectionOverrides ||
                (ctx as { sectionOverrides?: unknown }).sectionOverrides ||
                {},
              status: 'draft',
              savedAt: String(draftPayload.updatedAt || draftPayload.savedAt || ''),
            })
          );
        }
      } catch {
        
      }
      router.push(omBuilderHref(docNum));
    } finally {
      setOpening(null);
    }
  };

  const clearLocalKeys = (docNum: string) => {
    try {
      localStorage.removeItem('mci_om_draft_' + docNum);
      localStorage.removeItem('mci_om_media_' + docNum);
      forgetDeletedBook(docNum, localStorage);
    } catch {
      
    }
  };

  const removeOne = async (docNum: string): Promise<boolean> => {
    const res = await fetch('/api/drafts/' + encodeURIComponent(docNum), { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Delete failed for ' + docNum);
    }
    clearLocalKeys(docNum);
    return true;
  };

  const finishDelete = async (d: DraftSummary) => {
    const docNum = d.documentNumber;
    setDeleting(true);
    try {
      await removeOne(docNum);
      setDrafts((prev) => prev.filter((x) => x.documentNumber !== docNum));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(docNum);
        return next;
      });
      setDeleteConfirm(null);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const removeDraft = async (d: DraftSummary) => {
    if (bookRole(d.documentNumber, d) === 'master') {
      setDeleteConfirm(d);
      return;
    }
    if (!confirm(draftDeletePrompt(d))) return;
    await finishDelete(d);
  };

  const removeSelected = async () => {
    const list = Array.from(selected);
    if (!list.length) return;
    if (
      !confirm(draftsBulkDeletePrompt(list.length))
    ) {
      return;
    }
    setDeleting(true);
    const failed: string[] = [];
    for (const docNum of list) {
      try {
        await removeOne(docNum);
      } catch {
        failed.push(docNum);
      }
    }
    setDrafts((prev) => prev.filter((d) => !list.includes(d.documentNumber) || failed.includes(d.documentNumber)));
    setSelected(new Set(failed));
    setDeleting(false);
    if (failed.length) alert(`Deleted some, but ${failed.length} failed. Try again on the remaining.`);
  };

  const startRename = (d: DraftSummary) => {
    setRenameFrom(d.documentNumber);
    setRenameMeta({
      client: d.client || '',
      description: d.description || '',
      projectType: d.projectType || '',
      ...(d.manualStatus ? { manualStatus: d.manualStatus } : {}),
    });
  };

  if (loading) {
    return <div className="text-sm text-gray-600 py-4">Loading drafts…</div>;
  }

  return (
    <div className={compact ? '' : 'bg-white border border-mci-border rounded-md p-4'}>
      <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <h2 className="text-sm font-bold text-mci-charcoal uppercase tracking-wide">Saved drafts</h2>
        <div className="flex items-center gap-2">
          {canDelete && selected.size > 0 ? (
            <button
              type="button"
              disabled={deleting}
              onClick={removeSelected}
              className="text-[11px] font-bold text-white bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded disabled:opacity-50"
            >
              {deleting ? 'Deleting\u2026' : `Delete selected (${selected.size}) \u00b7 ${formatSize(selectedBytes)}`}
            </button>
          ) : null}
          <button type="button" onClick={load} className="text-[11px] font-semibold text-gray-500 hover:text-mci-red uppercase">
            Refresh
          </button>
        </div>
      </div>

      {database === false ? (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-3">
          {error || 'Saved drafts could not be loaded.'}
        </p>
      ) : (
        <div className="text-[11px] text-gray-600 mb-3 space-y-1">
          <p>
            <strong>Vault:</strong>{' '}
            {message === 'drive'
              ? 'Leviathan/Drafts on Google Drive. Open a row to resume or rev the book.'
              : 'Each document number keeps its book here. Open a row to edit it or rev it up.'}
          </p>
          <p className="font-semibold text-mci-charcoal">
            {formatSize(totalBytes)} · {drafts.length} book{drafts.length === 1 ? '' : 's'}
          </p>
          {total != null && total > drafts.length ? (
            <p className="text-amber-700" data-drafts-capped>
              Showing the {drafts.length} most recent of {total} books.
            </p>
          ) : null}
          {purgedNote ? <p className="text-amber-700">{purgedNote}</p> : null}
        </div>
      )}

      {!drafts.length && database !== false ? (
        <p className="text-sm text-gray-500 py-2">
          No saved books yet. Save Draft in the builder, or open a blank on a new number.
        </p>
      ) : null}

      {drafts.length > 0 ? (
        <>
          <div className="space-y-2 md:hidden">
            {drafts.map((d) => (
              <div key={d.id} className="border border-mci-border rounded-md p-3">
                <label className="flex items-start gap-2">
                  {canDelete ? (
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.has(d.documentNumber)}
                      onChange={() => toggleOne(d.documentNumber)}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {bookRole(d.documentNumber, d) === 'master' || bookRole(d.documentNumber, d) === 'working' ? (
                        <ManualStatusBadge
                          kind={bookRole(d.documentNumber, d) === 'master' ? 'master' : 'working'}
                          owner={canDelete}
                        />
                      ) : null}
                      <div className="font-mono text-[11px] font-semibold text-mci-charcoal break-all">
                        {draftRowTitle(d, draftsByKey)}
                      </div>
                    </div>
                    {bookRole(d.documentNumber, d) === 'master' && !String(d.masterName || '').trim() && canDelete ? (
                      <div className="text-[10px] text-gray-600 mt-0.5">Name it to show it in the picker.</div>
                    ) : null}
                    <div className="text-[12px] font-medium mt-1">{d.client || '\u2014'}</div>
                    <div className="text-[11px] text-gray-500">{d.description || '\u2014'}</div>
                    <div className="text-[10px] text-gray-600 mt-1">
                      {bookRole(d.documentNumber, d) === 'master'
                        ? (masterPublishedLabel(d) || formatWhen(d.updatedAt))
                        : `${formatSize(d.sizeBytes)} · ${formatWhen(d.updatedAt)}`}
                    </div>
                  </div>
                </label>
                <div className="flex flex-wrap gap-2 mt-3">
                  {bookRole(d.documentNumber, d) === 'master' && !canDelete ? (
                    <>
                      <button
                        type="button"
                        disabled={opening === d.documentNumber || deleting}
                        onClick={() => openDraft(d.documentNumber)}
                        className="text-[12px] font-semibold text-mci-charcoal border border-gray-300 bg-white hover:bg-gray-50 px-3 py-2 rounded disabled:opacity-60"
                      >
                        {opening === d.documentNumber ? 'Opening\u2026' : 'View'}
                      </button>
                      {String(d.masterName || '').trim() ? (
                        <a
                          href={`/?fromMaster=${encodeURIComponent(d.documentNumber)}`}
                          className="text-[12px] font-semibold text-white bg-[#1565A3] hover:bg-[#0F4F82] px-3 py-2 rounded"
                        >
                          Create document
                        </a>
                      ) : null}
                    </>
                  ) : (
                  <button
                    type="button"
                    disabled={opening === d.documentNumber || deleting}
                    onClick={() => openDraft(d.documentNumber)}
                    className="text-[12px] font-semibold text-white bg-[#1565A3] hover:bg-[#0F4F82] px-3 py-2 rounded disabled:opacity-60"
                  >
                    {opening === d.documentNumber ? 'Opening\u2026' : 'Open'}
                  </button>
                  )}
                  {bookRole(d.documentNumber, d) === 'document' ? (
                    <button
                      type="button"
                      disabled={deleting || isPlaceholderDocNumber(d.documentNumber)}
                      title={isPlaceholderDocNumber(d.documentNumber) ? 'Open the manual, then use Assign number' : undefined}
                      onClick={() => startRename(d)}
                      className="text-[12px] font-semibold text-gray-700 border border-gray-300 px-3 py-2 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Change #
                    </button>
                  ) : null}
                  {canDelete ? (
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => removeDraft(d)}
                      className="text-[12px] font-semibold text-red-700 px-3 py-2"
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto hidden md:block nav-scroll">
            <table className="w-full text-left text-[12px] border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-[10px] uppercase tracking-wider text-mci-grey">
                  {canDelete ? (
                    <th className="py-2 pr-2 font-bold text-center w-8">
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} title="Select all" aria-label="Select all drafts" />
                    </th>
                  ) : null}
                  <th className="py-2 pr-2 font-bold text-center">Document</th>
                  <th className="py-2 pr-2 font-bold text-center">Client / Description</th>
                  <th className="py-2 pr-2 font-bold text-center">Size</th>
                  <th className="py-2 pr-2 font-bold text-center">Updated</th>
                  <th className="py-2 font-bold text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d) => (
                  <tr
                    key={d.id}
                    className={
                      'border-b border-gray-100 hover:bg-gray-50' +
                      (selected.has(d.documentNumber) ? ' bg-red-50/40' : '')
                    }
                  >
                    {canDelete ? (
                      <td className="py-2.5 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={selected.has(d.documentNumber)}
                          onChange={() => toggleOne(d.documentNumber)}
                          aria-label={
                            isPlaceholderDocNumber(d.documentNumber)
                              ? `Select ${unnumberedDisplayName(d.documentNumber) ?? `UNNUMBERED ${d.client || unnumberedLabel(d)}`}, ${d.description || '\u2014'}, ${formatWhen(d.updatedAt)}`
                              : `Select ${d.documentNumber}`
                          }
                        />
                      </td>
                    ) : null}
                    <td className="py-2.5 pr-2 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {bookRole(d.documentNumber, d) === 'master' || bookRole(d.documentNumber, d) === 'working' ? (
                          <ManualStatusBadge
                            kind={bookRole(d.documentNumber, d) === 'master' ? 'master' : 'working'}
                            owner={canDelete}
                          />
                        ) : null}
                        <div className="font-mono text-[11px] font-semibold text-mci-charcoal break-all">
                          {draftRowTitle(d, draftsByKey)}
                        </div>
                      </div>
                      {bookRole(d.documentNumber, d) === 'master' && !String(d.masterName || '').trim() && canDelete ? (
                        <div className="text-[10px] text-gray-600 mt-0.5">Name it to show it in the picker.</div>
                      ) : null}
                      <div className="text-[10px] text-gray-600 mt-0.5">
                        {bookRole(d.documentNumber, d) === 'master'
                          ? (masterPublishedLabel(d) || `${d.projectType || '\u2014'} · Rev ${d.revision || '\u2014'} · draft`)
                          : (
                            <>
                              {d.projectType || '\u2014'} · Rev {d.revision || '\u2014'} · draft
                              {bookRole(d.documentNumber, d) === 'document' && d.manualStatus === 'Master'
                                ? ' · Master'
                                : ''}
                            </>
                          )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-2 align-top">
                      <div className="font-medium">{d.client || '\u2014'}</div>
                      <div className="text-gray-500 text-[11px]">{d.description || '\u2014'}</div>
                    </td>
                    <td className="py-2.5 pr-2 align-top whitespace-nowrap font-mono text-[11px] text-gray-700">
                      {formatSize(d.sizeBytes)}
                    </td>
                    <td className="py-2.5 pr-2 align-top whitespace-nowrap text-gray-500">
                      {bookRole(d.documentNumber, d) === 'master'
                        ? (masterPublishedLabel(d) || formatWhen(d.updatedAt) || '\u2014')
                        : formatWhen(d.updatedAt)}
                      {bookRole(d.documentNumber, d) === 'master' && !d.updatedBy && !d.createdBy ? null : (
                        <div className="text-[10px] text-gray-600">{shortEmail(d.updatedBy || d.createdBy)}</div>
                      )}
                    </td>
                    <td className="py-2.5 align-top text-right whitespace-nowrap">
                      {bookRole(d.documentNumber, d) === 'master' && !canDelete ? (
                        <>
                          <button
                            type="button"
                            disabled={opening === d.documentNumber || deleting}
                            onClick={() => openDraft(d.documentNumber)}
                            className="text-[11px] font-semibold text-mci-charcoal border border-gray-300 bg-white hover:bg-gray-50 px-2.5 py-1 rounded mr-1 disabled:opacity-60"
                          >
                            {opening === d.documentNumber ? 'Opening\u2026' : 'View'}
                          </button>
                          {String(d.masterName || '').trim() ? (
                            <a
                              href={`/?fromMaster=${encodeURIComponent(d.documentNumber)}`}
                              className="text-[11px] font-semibold text-white bg-[#1565A3] hover:bg-[#0F4F82] px-2.5 py-1 rounded mr-1"
                            >
                              Create document
                            </a>
                          ) : null}
                        </>
                      ) : (
                      <button
                        type="button"
                        disabled={opening === d.documentNumber || deleting}
                        onClick={() => openDraft(d.documentNumber)}
                        className="text-[11px] font-semibold text-white bg-[#1565A3] hover:bg-[#0F4F82] px-2.5 py-1 rounded mr-1 disabled:opacity-60"
                      >
                        {opening === d.documentNumber ? 'Opening\u2026' : 'Open'}
                      </button>
                      )}
                      {bookRole(d.documentNumber, d) === 'document' ? (
                        <button
                          type="button"
                          disabled={deleting || isPlaceholderDocNumber(d.documentNumber)}
                          title={isPlaceholderDocNumber(d.documentNumber) ? 'Open the manual, then use Assign number' : undefined}
                          onClick={() => startRename(d)}
                          className="text-[11px] font-semibold text-gray-700 border border-gray-300 hover:border-mci-red hover:text-mci-red px-2 py-1 rounded mr-1 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Change #
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => removeDraft(d)}
                          className="text-[11px] font-semibold text-red-700 hover:text-red-800 px-2 py-1 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}


      {deleteConfirm ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-master-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDeleteConfirm(null);
          }}
        >
          <div className="w-full max-w-md rounded-md bg-white border border-[#E0E0E0] shadow-lg p-4">
            <h2 id="delete-master-title" className="text-[16px] font-semibold text-[#1C1C1C] mb-2">
              Delete this Master?
            </h2>
            <p className="text-[13px] text-[#4A4A4A] mb-4">
              Everyone loses {masterRowName(deleteConfirm)} as a template. Documents made from it
              aren&apos;t changed. Its Working copy stays, marked unlinked.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={deleting}
                onClick={() => setDeleteConfirm(null)}
                className="h-8 px-3 rounded border border-gray-300 text-[12px] font-semibold text-[#1C1C1C]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void finishDelete(deleteConfirm)}
                className="h-8 px-3 rounded text-[12px] font-semibold text-white bg-[#C41230] hover:bg-[#A00E28]"
              >
                {deleting ? 'Deleting…' : 'Delete Master'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <RenameDocumentDialog
        open={!!renameFrom}
        from={renameFrom || ''}
        initialCtx={{
          client: renameMeta?.client,
          description: renameMeta?.description,
          projectType: renameMeta?.projectType,
          manualStatus: renameMeta?.manualStatus,
        }}
        onClose={() => {
          setRenameFrom(null);
          setRenameMeta(null);
        }}
        onRenamed={({ to }) => {
          setRenameFrom(null);
          setRenameMeta(null);
          load();
          try {
            localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: to, num: to }));
          } catch {
            
          }
        }}
      />
    </div>
  );
}
