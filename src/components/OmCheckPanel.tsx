'use client';

import { useEffect, useState } from 'react';
import type { CheckFinding } from '@/lib/om-issue-check';
import { SAVE_FIRST_MESSAGE, checkPasses } from '@/lib/om-issue-check';
import { clearsDirty, saveResultReason, type SaveResult } from '@/lib/om-save-command';
import { bookRole } from '@/lib/om-book-role';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';

const blockingCount = (findings: CheckFinding[]) => findings.filter((f) => f.blocking).length;

export type CheckResult =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; findings: CheckFinding[]; notes?: CheckFinding[] };
type Result = CheckResult;

export const CHECK_SAVING_LABEL = 'Saving, then checking\u2026';
export const CHECK_SAVE_FAILED_PREFIX = "Check didn't run: this book didn't save.";

/**
 * Check with unsaved changes (audit P1-10 / Designer D-P0-1): save first, then check, in one click.
 * Check reads the saved copy, so it runs only once the server has this page's book; if the save
 * does not land, it says why and checks nothing.
 */
export async function saveThenCheck(opts: {
  documentNumber: string;
  savedAt: () => string;
  unsaved?: boolean;
  saveFirst?: () => Promise<SaveResult>;
  fetcher?: typeof fetch;
}): Promise<{ kind: 'error'; message: string } | { kind: 'done'; findings: CheckFinding[]; notes?: CheckFinding[] }> {
  if (opts.unsaved && opts.saveFirst) {
    const saved = await opts.saveFirst();
    if (!clearsDirty(saved)) {
      const why = saveResultReason(saved);
      return { kind: 'error', message: CHECK_SAVE_FAILED_PREFIX + (why ? ' ' + why : '') };
    }
    return requestCheck({ documentNumber: opts.documentNumber, savedAt: opts.savedAt(), unsaved: false, fetcher: opts.fetcher });
  }
  return requestCheck({ documentNumber: opts.documentNumber, savedAt: opts.savedAt(), unsaved: opts.unsaved, fetcher: opts.fetcher });
}

/**
 * One Check request. Unsaved changes stop it here: Check reads the saved copy, so the page must
 * be that copy. The server also refuses (409) when the page's save is not the stored one.
 */
export async function requestCheck(opts: {
  documentNumber: string;
  savedAt: string;
  unsaved?: boolean;
  fetcher?: typeof fetch;
}): Promise<{ kind: 'error'; message: string } | { kind: 'done'; findings: CheckFinding[]; notes?: CheckFinding[] }> {
  if (opts.unsaved) return { kind: 'error', message: SAVE_FIRST_MESSAGE };
  try {
    const q = new URLSearchParams({ n: opts.documentNumber, savedAt: opts.savedAt });
    const res = await (opts.fetcher || fetch)('/api/drafts/check?' + q.toString(), { cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as { findings?: CheckFinding[]; notes?: CheckFinding[]; error?: string };
    if (!res.ok || !Array.isArray(data.findings)) {
      return { kind: 'error', message: data.error || `Check failed (${res.status}).` };
    }
    return { kind: 'done', findings: data.findings, notes: Array.isArray(data.notes) ? data.notes : [] };
  } catch {
    return { kind: 'error', message: 'Check could not reach the server. Try again.' };
  }
}

/**
 * Check: asks the server to check the saved copy of this book and lists what still blocks issuing
 * it, each with a link to its place on the canvas. Builder-only; nothing here prints.
 */
export function OmCheckPanel(props: {
  documentNumber: string;
  /** Master / Working / document — Masters hide Check entirely (spec §7 / Designer review). */
  role?: 'master' | 'working' | 'document';
  /** Optional ctx so role can be inferred when role prop is omitted. */
  ctx?: { manualStatus?: unknown };
  /** The save this page holds (the stored copy's stamp), or '' when the page has none. */
  savedAt: () => string;
  /** The page has changes the saved copy does not. */
  unsaved?: boolean;
  /** Save the book (the one save command); with it, Check saves first instead of refusing. */
  saveFirst?: () => Promise<SaveResult>;
  onJump: (target: string) => void;
  fetcher?: typeof fetch;
}) {
  const { documentNumber, savedAt, unsaved, onJump } = props;
  const role = props.role || bookRole(documentNumber, props.ctx);
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const [savingFirst, setSavingFirst] = useState(false);
  // An edit after a Check makes its result stale: it clears until the next Check.
  useEffect(() => {
    if (unsaved) setResult((r) => (r.kind === 'busy' ? r : { kind: 'idle' }));
  }, [unsaved]);

  // Masters: Check is not available; hide the numbered-only placeholder bar too.
  if (role === 'master') return null;

  if (isPlaceholderDocNumber(documentNumber)) {
    return (
      <div data-testid="om-check-panel" className="mb-3 rounded border border-gray-300 bg-gray-50 px-3 py-2 text-[12px] text-gray-600">
        <strong>Check</strong> runs on numbered books only.
      </div>
    );
  }

  const run = async () => {
    const saving = !!unsaved && !!props.saveFirst;
    setSavingFirst(saving);
    if (!unsaved || saving) setResult({ kind: 'busy' });
    try {
      setResult(await saveThenCheck({ documentNumber, savedAt, unsaved, saveFirst: props.saveFirst, fetcher: props.fetcher }));
    } finally {
      setSavingFirst(false);
    }
  };

  return (
    <div data-testid="om-check-panel" className="mb-3 rounded border border-[#00468B]/40 bg-white px-3 py-2 text-[12px]">
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-testid="om-check-run"
          onClick={() => void run()}
          disabled={result.kind === 'busy'}
          className="text-xs font-semibold px-3 py-1 rounded border border-[#00468B] text-[#00468B] hover:bg-blue-50 disabled:opacity-50"
        >
          {result.kind === 'busy' ? (savingFirst ? CHECK_SAVING_LABEL : 'Checking…') : 'Check'}
        </button>
        <span className="text-gray-600">Checks the saved copy for empty job details, placeholders and broken cross-references.</span>
      </div>
      {result.kind === 'error' ? (
        <p role="alert" data-testid="om-check-error" className="mt-2 text-amber-900">
          {result.message}
        </p>
      ) : null}
      {result.kind === 'done' && checkPasses(result.findings) ? (
        <p role="status" data-testid="om-check-pass" className="mt-2 font-semibold text-green-800">
          Check passed. Nothing blocks this book.
        </p>
      ) : null}
      {result.kind === 'done' && !checkPasses(result.findings) ? (
        <div className="mt-2">
          <p role="status" data-testid="om-check-fail" className="font-semibold text-red-700">
            {blockingCount(result.findings) === 1 ? '1 item' : `${blockingCount(result.findings)} items`} to fix before this book can be issued:
          </p>
          <ul className="mt-1 max-h-64 overflow-y-auto space-y-1">
            {result.findings.filter((f) => f.blocking).map((f, i) => (
              <li key={i} data-testid="om-check-finding" data-kind={f.kind} data-target={f.target} data-blocking="true">
                <button type="button" className="underline text-[#00468B] mr-1" onClick={() => onJump(f.target)}>
                  {f.where}
                </button>
                <span>{f.message}</span>
                {f.excerpt ? <span className="ml-1 text-gray-500">“{f.excerpt}”</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {result.kind === 'done' && result.notes?.length ? (
        <div className="mt-2" data-testid="om-check-review">
          <p className="font-semibold text-amber-900">To review (does not block):</p>
          <ul className="mt-1 space-y-1">
            {result.notes.map((f, i) => (
              <li key={i} data-testid="om-check-note" data-kind={f.kind} data-target={f.target}>
                <button type="button" className="underline text-[#00468B] mr-1" onClick={() => onJump(f.target)}>
                  {f.where}
                </button>
                <span>{f.message}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
