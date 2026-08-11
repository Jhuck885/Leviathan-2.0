'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RenameDocumentDialog } from './RenameDocumentDialog';

type DraftSummary = {
  id: string;
  documentNumber: string;
  client: string;
  description: string;
  projectType: string;
  revision: string;
  status: string;
  updatedAt: string;
  updatedBy: string | null;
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

export function DraftsList({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [database, setDatabase] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [renameFrom, setRenameFrom] = useState<string | null>(null);
  const [renameMeta, setRenameMeta] = useState<{
    client: string;
    description: string;
    projectType: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/drafts');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load drafts');
        setDrafts([]);
        setDatabase(false);
      } else {
        setDrafts(Array.isArray(data.drafts) ? data.drafts : []);
        setDatabase(!!data.database);
        setMessage(data.message || '');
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

  const openDraft = (docNum: string) => {
    try {
      localStorage.setItem(
        'mci_om_context',
        JSON.stringify({ documentNumber: docNum, num: docNum })
      );
      localStorage.setItem('mci_om_load_from_server', docNum);
    } catch {
      // ignore
    }
    router.push('/om-builder');
  };

  const removeDraft = async (docNum: string) => {
    if (
      !confirm(
        `Permanently delete this draft from Neon?\n\n${docNum}\n\nThis frees database storage. Cannot be undone.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch('/api/drafts/' + encodeURIComponent(docNum), {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Delete failed');
        return;
      }
      setDrafts((prev) => prev.filter((d) => d.documentNumber !== docNum));
    } catch {
      alert('Delete failed');
    }
  };

  const startRename = (d: DraftSummary) => {
    setRenameFrom(d.documentNumber);
    setRenameMeta({
      client: d.client || '',
      description: d.description || '',
      projectType: d.projectType || '',
    });
  };

  if (loading) {
    return (
      <div className="text-sm text-gray-400 py-4">Loading drafts…</div>
    );
  }

  return (
    <div className={compact ? '' : 'bg-white border border-mci-border rounded-md p-4'}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-mci-charcoal uppercase tracking-wide">
          Saved drafts
        </h2>
        <button
          type="button"
          onClick={load}
          className="text-[11px] font-semibold text-gray-500 hover:text-mci-red uppercase"
        >
          Refresh
        </button>
      </div>

      {database === false ? (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-3">
          {message ||
            'Postgres not connected yet. Drafts save to this browser only until DATABASE_URL is set on Vercel.'}
        </p>
      ) : (
        <p className="text-[11px] text-gray-500 mb-2">
          <strong>Change number</strong> fixes a wrong job code without losing O&M progress.
          Delete removes the row from Neon (hard delete).
        </p>
      )}

      {error ? (
        <p className="text-xs text-red-600 mb-2">{error}</p>
      ) : null}

      {!drafts.length && database !== false ? (
        <p className="text-sm text-gray-500 py-2">
          No server drafts yet. Open the O&M Builder and click <strong>Save Draft</strong>.
        </p>
      ) : null}

      {drafts.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px] border-collapse">
            <thead>
              <tr className="border-b border-gray-200 text-[10px] uppercase tracking-wider text-gray-400">
                <th className="py-2 pr-2 font-bold">Document</th>
                <th className="py-2 pr-2 font-bold">Client / Description</th>
                <th className="py-2 pr-2 font-bold">Updated</th>
                <th className="py-2 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-2.5 pr-2 align-top">
                    <div className="font-mono text-[11px] font-semibold text-mci-charcoal break-all">
                      {d.documentNumber}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {d.projectType || '—'} · Rev {d.revision || '—'} · {d.status}
                    </div>
                  </td>
                  <td className="py-2.5 pr-2 align-top">
                    <div className="font-medium">{d.client || '—'}</div>
                    <div className="text-gray-500 text-[11px]">{d.description || '—'}</div>
                  </td>
                  <td className="py-2.5 pr-2 align-top whitespace-nowrap text-gray-500">
                    {formatWhen(d.updatedAt)}
                    {d.updatedBy ? (
                      <div className="text-[10px] text-gray-400">{d.updatedBy}</div>
                    ) : null}
                  </td>
                  <td className="py-2.5 align-top text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDraft(d.documentNumber)}
                      className="text-[11px] font-semibold text-white bg-mci-red hover:bg-mci-red-dark px-2.5 py-1 rounded mr-1"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => startRename(d)}
                      className="text-[11px] font-semibold text-gray-700 border border-gray-300 hover:border-mci-red hover:text-mci-red px-2 py-1 rounded mr-1"
                      title="Change document number without losing progress"
                    >
                      Change #
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraft(d.documentNumber)}
                      className="text-[11px] font-semibold text-red-600 hover:text-red-800 px-2 py-1"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <RenameDocumentDialog
        open={!!renameFrom}
        from={renameFrom || ''}
        initialCtx={{
          client: renameMeta?.client,
          description: renameMeta?.description,
          projectType: renameMeta?.projectType,
        }}
        onClose={() => {
          setRenameFrom(null);
          setRenameMeta(null);
        }}
        onRenamed={({ to }) => {
          setRenameFrom(null);
          setRenameMeta(null);
          load();
          // Keep browser context pointed at the new number
          try {
            localStorage.setItem(
              'mci_om_context',
              JSON.stringify({ documentNumber: to, num: to })
            );
          } catch {
            // ignore
          }
        }}
      />
    </div>
  );
}
