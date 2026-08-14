'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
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
  createdBy: string | null;
  updatedBy: string | null;
  sizeBytes?: number;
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
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function shortEmail(email: string | null | undefined): string {
  if (!email) return '—';
  const local = email.split('@')[0] || email;
  return local;
}

export function DraftsList({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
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

  const totalBytes = useMemo(
    () => drafts.reduce((sum, d) => sum + (d.sizeBytes || 0), 0),
    [drafts]
  );

  const byUser = useMemo(() => {
    const map = new Map<string, number>();
    drafts.forEach((d) => {
      const who = d.updatedBy || d.createdBy || 'unknown';
      map.set(who, (map.get(who) || 0) + (d.sizeBytes || 0));
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [drafts]);

  const openDraft = async (docNum: string) => {
    setOpening(docNum);
    try {
      let ctx: Record<string, unknown> = {
        documentNumber: docNum,
        num: docNum,
      };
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
            const { sectionOverrides: _ignored, ...rest } = serverCtx as Record<
              string,
              unknown
            > & { sectionOverrides?: unknown };
            ctx = {
              ...rest,
              documentNumber: docNum,
              num: docNum,
            };
          }
        }
      } catch {
        // offline
      }

      try {
        localStorage.setItem('mci_om_context', JSON.stringify(ctx));
        localStorage.setItem('mci_om_load_from_server', docNum);
        if (draftPayload) {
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
              savedAt: new Date().toISOString(),
            })
          );
        }
      } catch {
        // storage full
      }

      router.push('/om-builder');
    } finally {
      setOpening(null);
    }
  };

  const removeDraft = async (docNum: string) => {
    if (
      !confirm(
        `Permanently delete this draft from Neon?\n\n${docNum}\n\nFrees database storage. Cannot be undone.`
      )
    ) {
      return;
    }
    setDeleting(docNum);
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
      try {
        localStorage.removeItem('mci_om_draft_' + docNum);
        localStorage.removeItem('mci_om_media_' + docNum);
      } catch {
        // ignore
      }
    } catch {
      alert('Delete failed');
    } finally {
      setDeleting(null);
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
    return <div className="text-sm text-gray-400 py-4">Loading drafts…</div>;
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
        <div className="text-[11px] text-gray-600 mb-3 space-y-1">
          <p>
            One row per document number. <strong>Delete</strong> removes it from Neon permanently.
            You control what stays — keep only live jobs.
          </p>
          <p className="font-semibold text-mci-charcoal">
            Draft payload total (approx): {formatSize(totalBytes)} · {drafts.length} row
            {drafts.length === 1 ? '' : 's'}
          </p>
          {byUser.length > 0 ? (
            <p className="text-gray-500">
              By last editor:{' '}
              {byUser
                .map(([email, bytes]) => `${shortEmail(email)} ${formatSize(bytes)}`)
                .join(' · ')}
            </p>
          ) : null}
        </div>
      )}

      {error ? <p className="text-xs text-red-600 mb-2">{error}</p> : null}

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
                <th className="py-2 pr-2 font-bold">Size</th>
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
                      {d.projectType || '—'} · Rev {d.revision || '—'} · draft
                    </div>
                  </td>
                  <td className="py-2.5 pr-2 align-top">
                    <div className="font-medium">{d.client || '—'}</div>
                    <div className="text-gray-500 text-[11px]">{d.description || '—'}</div>
                  </td>
                  <td className="py-2.5 pr-2 align-top whitespace-nowrap font-mono text-[11px] text-gray-700">
                    {formatSize(d.sizeBytes)}
                  </td>
                  <td className="py-2.5 pr-2 align-top whitespace-nowrap text-gray-500">
                    {formatWhen(d.updatedAt)}
                    <div className="text-[10px] text-gray-400">
                      {shortEmail(d.updatedBy || d.createdBy)}
                    </div>
                  </td>
                  <td className="py-2.5 align-top text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={opening === d.documentNumber}
                      onClick={() => openDraft(d.documentNumber)}
                      className="text-[11px] font-semibold text-white bg-mci-red hover:bg-mci-red-dark px-2.5 py-1 rounded mr-1 disabled:opacity-60"
                    >
                      {opening === d.documentNumber ? 'Opening…' : 'Open'}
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
                      disabled={deleting === d.documentNumber}
                      onClick={() => removeDraft(d.documentNumber)}
                      className="text-[11px] font-semibold text-red-600 hover:text-red-800 px-2 py-1 disabled:opacity-50"
                    >
                      {deleting === d.documentNumber ? '…' : 'Delete'}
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
