'use client';

import { useState, useEffect, useContext } from 'react';
import { OmPopupClose } from './OmPopupClose';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { contextForNumber } from '@/lib/om-book-identity';
import { BOOK_EXISTS_CODE, BOOK_EXISTS_MESSAGE } from '@/lib/draft-number-guard';
import {
  isPlaceholderDocNumber,
  manualStatusFields,
  manualStatusOf,
  unnumberedLabel,
  withoutManualStatus,
} from '@/lib/om-unnumbered';
import { assignDocumentNumber } from '@/lib/om-assign-number';
import {
  MAYBE_OPEN_IN_OTHER_TAB_CONFIRM,
  OPEN_BOOK_SAVE_FAILED_MESSAGE,
  OPEN_BOOK_SAVE_HELD_MESSAGE,
  OPEN_IN_OTHER_TAB_MESSAGE,
  openBookSaveError,
  probeOpenBook,
  requestSave,
  toOpenBookSave,
  type OpenBookSave,
} from '@/lib/om-open-book-save';
import {
  announceServerVersion,
  beginVersionWrite,
  hasOwedServerSave,
  OWED_SAVE_OPEN_HERE_MESSAGE,
  OWED_SAVE_WAITING_MESSAGE,
} from '@/lib/om-save-command';
import { checkNumberTarget, DOCUMENT_NUMBER_EXAMPLE, manualDivision } from '@/lib/om-number-target';
import { looksLikeMciNumber } from '@/lib/register-near-match';
import { findCloseRegisterNumber } from '@/lib/register-api';
import {
  bareRevision,
  getRevisionLabel,
  replaceRevisionSegment,
} from '@/domain/document-number';
import { IFA_REVISIONS, IFR_REVISIONS, REVISION_LABELS } from '@/domain/config/taxonomies';
import { isOwner } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';
import { isLaterRevision } from '@/lib/revision-order';
import {
  checkNumberEdit,
  NUMBER_EDIT_DUPLICATE_CODE,
  NUMBER_EDIT_STALE_CODE,
  readNumberEdits,
  splitNumberChange,
  type NumberEdit,
} from '@/lib/admin-number-edit';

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
  manualStatus?: string;
};

/** Pause after typing before asking the register for a close number. */
const REGISTER_LOOKUP_DELAY_MS = 350;
/** Shared focus ring (style guide rev2 §4): 2px #1565A3, 2px offset. */
const FOCUS_RING_CLASS = 'focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2';
const INPUT_OK_CLASS = `border-mci-border ${FOCUS_RING_CLASS}`;
/** Danger border while the field is in error; focus keeps a ring, in the danger colour. */
const INPUT_ERROR_CLASS = 'border-[#C41230] focus:outline-none focus:ring-2 focus:ring-[#C41230] focus:ring-offset-2';
const ERROR_BOX_CLASS = 'rounded border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700';
const SUGGESTION_LINK_CLASS =
  'font-mono font-semibold text-[#1565A3] underline break-all hover:text-[#0F4C7D] rounded-sm focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2';

type Props = {
  open: boolean;
  onClose: () => void;
  from: string;
  initialCtx?: Partial<RenameCtx>;
  onRenamed: (result: { to: string; ctx: Record<string, unknown> }) => void;
};

type Mode = 'correct' | 'revise' | 'admin';

/** What the owner's number edit will do, from the server's dry run. */
type AdminPlan = { to: string; warnings: string[]; registerRows: number; supersededLinks: number; textMentions: number };

/** Context fields the number edit can change, handed on to the open builder and its stored context. */
const NUMBER_EDIT_CTX_KEYS = ['projectType', 'projectNumber', 'client', 'description', 'docType', 'docTypeName', 'revision', 'revisionLabel'] as const;

function numberEditCtx(ctx: unknown): Record<string, unknown> {
  const src = ctx && typeof ctx === 'object' ? (ctx as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  NUMBER_EDIT_CTX_KEYS.forEach((k) => {
    if (src[k] !== undefined) out[k] = src[k];
  });
  return out;
}

function formatEditTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function suggestNext(current: string): string {
  const bare = bareRevision(current);
  const ifr = IFR_REVISIONS.indexOf(bare as (typeof IFR_REVISIONS)[number]);
  if (ifr >= 0 && ifr < IFR_REVISIONS.length - 1) return IFR_REVISIONS[ifr + 1];
  if (ifr === IFR_REVISIONS.length - 1) return IFA_REVISIONS[0];
  const ifa = IFA_REVISIONS.indexOf(bare as (typeof IFA_REVISIONS)[number]);
  if (ifa >= 0 && ifa < IFA_REVISIONS.length - 1) return IFA_REVISIONS[ifa + 1];
  return IFR_REVISIONS[0];
}

function retargetLocal(
  prefix: string,
  from: string,
  to: string,
  mode: 'move' | 'copy',
  ctxPatch?: Record<string, unknown>
) {
  const raw = localStorage.getItem(prefix + from);
  if (!raw) return;
  let next = raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      parsed.documentNumber = to;
      if (parsed.ctx && typeof parsed.ctx === 'object') {
        const ctx = parsed.ctx as Record<string, unknown>;
        Object.assign(ctx, ctxPatch || {}, { documentNumber: to, num: to });
        // A copy (new revision) is a new book: it never starts as a Master.
        parsed.ctx = mode === 'copy' ? withoutManualStatus(ctx) : ctx;
      }
      next = JSON.stringify(parsed);
    }
  } catch {
    
  }
  localStorage.setItem(prefix + to, next);
  if (mode === 'move' && from !== to) localStorage.removeItem(prefix + from);
}

function rememberNumber(to: string, extra: Record<string, unknown>, updateUrl = true, from = to) {
  let stored: Record<string, unknown> | null = null;
  try {
    const raw = localStorage.getItem('mci_om_context');
    if (raw) stored = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    stored = null;
  }
  // `extra` is what the server stored under `to`. The shared context adds to it only when it is this
  // same book, so another book's division, template or job details never move onto `to`.
  const ctx = contextForNumber({ to, from, stored, target: extra });
  // The label comes only from the book the server just stored under `to`: a renumbered Master keeps
  // it (marked with its new number); a copy or new revision never has one.
  const next: Record<string, unknown> = {
    ...withoutManualStatus(ctx),
    ...manualStatusFields(extra, to),
  };
  localStorage.setItem('mci_om_context', JSON.stringify(next));
  localStorage.setItem('mci_om_load_from_server', to);
  // Only an open builder follows the book to its new number; the dashboard stays where it is.
  if (updateUrl) window.history.replaceState({}, '', omBuilderHref(to));
}

/**
 * Before moving a book to a new number: save it if this tab has it open. With no builder here,
 * refuse when another tab answers that it has the same book open, since that tab's next save would
 * bring the old number back with its stale copy. When no tab answers but this browser's stored
 * builder context is this book, that tab may be frozen or busy, so ask first. An empty error means
 * the person chose not to continue.
 */
const REPROBE_MS = 250;

/**
 * This browser still owes the server a save of the book (held, or left at sign-in). Moving or
 * revising it now would leave that edit behind: the new number's server copy is newer, so the
 * moved browser copy loses to it. Refuse until the book has saved. Any person's mark counts here,
 * so nobody's held edit is moved away from under them. Opening the book and saving always gets past
 * it: a landed save that carried the held work clears it whoever's it is (clearOwedServerSave), and
 * a save that wrote over the copy holding someone else's held work drops it (dropOverwrittenOwedMark).
 */
function owedSaveWaiting(from: string): boolean {
  try {
    return hasOwedServerSave(from, (k) => localStorage.getItem(k), (k) => sessionStorage.getItem(k));
  } catch {
    return false;
  }
}

/**
 * Why the move stops. Open here and just saved, yet still owed (a mark made while that save ran):
 * the book is already open, so it asks for one more Save Draft here, not to open it.
 */
function owedSaveMessage(saved: OpenBookSave): string {
  return saved === 'saved' ? OWED_SAVE_OPEN_HERE_MESSAGE : OWED_SAVE_WAITING_MESSAGE;
}

async function prepareMove(from: string): Promise<{ ok: true; saved: OpenBookSave } | { ok: false; error: string }> {
  const result = await requestSave();
  const saved = toOpenBookSave(result);
  if (saved === 'failed') return { ok: false, error: openBookSaveError(result) };
  if (owedSaveWaiting(from)) return { ok: false, error: owedSaveMessage(saved) };
  if (saved === 'none') {
    const probe = await probeOpenBook(from);
    if (probe === 'open') return { ok: false, error: OPEN_IN_OTHER_TAB_MESSAGE };
    if (probe === 'maybe') {
      if (!window.confirm(MAYBE_OPEN_IN_OTHER_TAB_CONFIRM)) return { ok: false, error: '' };
      // The other tab may have woken while the question was open; check once more.
      if ((await probeOpenBook(from, { timeoutMs: REPROBE_MS })) === 'open') {
        return { ok: false, error: OPEN_IN_OTHER_TAB_MESSAGE };
      }
    }
  }
  return { ok: true, saved };
}

export async function saveSameNumberParameters(
  from: string,
  patch: { projectNumber: string; client: string; description: string }
): Promise<{ ok: true; ctx: Record<string, unknown> } | { ok: false; error: string }> {
  const result = await requestSave();
  const saved = toOpenBookSave(result);
  if (saved === 'failed') {
    return {
      ok: false,
      error: result.kind === 'held' ? OPEN_BOOK_SAVE_HELD_MESSAGE : 'Save the draft first, then change these fields.',
    };
  }
  // Saves asked for meanwhile wait for this write, then go on the version it leaves.
  const endWrite = beginVersionWrite();
  try {
    const res = await fetch('/api/drafts/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: from, ctx: patch }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Could not save these fields.' };
    // The rename wrote the row again: the page's next save is based on this version, not the one before.
    if (data.serverVersion) {
      announceServerVersion({
        documentNumber: from,
        version: String(data.serverVersion),
        updatedAt: String(data.updatedAt || data.savedAt || ''),
      });
    }
    const ctx = {
      ...((data.ctx as Record<string, unknown>) || {}),
      projectNumber: patch.projectNumber,
      client: patch.client,
      description: patch.description,
      documentNumber: from,
    };
    retargetLocal('mci_om_draft_', from, from, 'move', ctx);
    rememberNumber(from, ctx, saved !== 'none');
    return { ok: true, ctx };
  } catch {
    return { ok: false, error: 'Could not reach the server.' };
  } finally {
    endWrite();
  }
}

export function RenameDocumentDialog({
  open,
  onClose,
  from,
  initialCtx,
  onRenamed,
}: Props) {
  const [mode, setMode] = useState<Mode>('revise');
  const [to, setTo] = useState(from);
  const [projectNumber, setProjectNumber] = useState(initialCtx?.projectNumber || '');
  const [client, setClient] = useState(initialCtx?.client || '');
  const [description, setDescription] = useState(initialCtx?.description || '');
  const [revision, setRevision] = useState('0.2');
  const [changeDescription, setChangeDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setErrorText] = useState('');
  // True while `error` is about the typed number itself: the field shows the danger border.
  const [numberInvalid, setNumberInvalid] = useState(false);
  const setError = (message: string) => {
    setErrorText(message);
    setNumberInvalid(false);
  };
  const setNumberError = (message: string) => {
    setErrorText(message);
    setNumberInvalid(message !== '');
  };
  const fieldInvalid = mode === 'correct' && numberInvalid && error !== '';
  // A one-click fix offered under a missing-doc-type error; it only fills the field, never submits.
  const [suggestion, setSuggestion] = useState('');
  // An existing register number the typed one is probably meant to be (one or two characters off,
  // same client and description). Only offered; clicking it fills the field, never submits.
  const [registerMatch, setRegisterMatch] = useState('');
  const [adminTo, setAdminTo] = useState(from);
  const [adminPlan, setAdminPlan] = useState<AdminPlan | null>(null);
  const [adminEdits, setAdminEdits] = useState<NumberEdit[] | null>(null);
  const [adminDuplicate, setAdminDuplicate] = useState(false);
  // Same owner check as the server route; the option is not shown to anyone else.
  const owner = isOwner(useContext(SessionEmailContext));

  const unnumbered = isPlaceholderDocNumber(from);
  // Same Master/Working label the Current number box shows (unnumberedLabel).
  const master =
    unnumbered && manualStatusOf({ documentNumber: from, manualStatus: initialCtx?.manualStatus }) === 'Master';

  useEffect(() => {
    if (!open) return;
    setMode(isPlaceholderDocNumber(from) ? 'correct' : 'revise');
    setTo(isPlaceholderDocNumber(from) ? '' : from);
    setProjectNumber(initialCtx?.projectNumber || '');
    setClient(initialCtx?.client || '');
    setDescription(initialCtx?.description || '');
    setRevision(suggestNext(initialCtx?.revision || from.match(/REV([0-9A-Za-z.]+)$/i)?.[1] || ''));
    setChangeDescription('');
    setError('');
    setSuggestion('');
    setBusy(false);
    setAdminTo(from);
    setAdminPlan(null);
    setAdminEdits(null);
  }, [open, from, initialCtx?.projectNumber, initialCtx?.client, initialCtx?.description, initialCtx?.revision]);

  useEffect(() => {
    setRegisterMatch('');
    if (!open || mode !== 'correct' || to.trim() === from || !looksLikeMciNumber(to)) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      void findCloseRegisterNumber(to.trim(), ctl.signal).then((match) => {
        if (!ctl.signal.aborted) setRegisterMatch(match || '');
      });
    }, REGISTER_LOOKUP_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [open, mode, to, from]);

  if (!open) return null;

  const nextNumber = replaceRevisionSegment(from, revision) || '';
  const currentBare = bareRevision(
    initialCtx?.revision || from.match(/REV([0-9A-Za-z.]+)$/i)?.[1] || ''
  ).toUpperCase();

  const finish = (next: string, ctx: Record<string, unknown>, move: 'move' | 'copy', builderOpen = true) => {
    try {
      retargetLocal('mci_om_draft_', from, next, move, ctx);
      retargetLocal('mci_om_media_', from, next, move, ctx);
      if (unnumbered) {
        // Unnumbered manual: carry its browser-only sidecars to the new number as well.
        retargetLocal('mci_om_fields_', from, next, move, ctx);
        retargetLocal('mci_om_customs_', from, next, move, ctx);
        retargetLocal('mci_om_coverimg_', from, next, move, ctx);
      }
      rememberNumber(next, ctx, builderOpen, from);
    } catch {
      
    }
    onRenamed({ to: next, ctx: { ...ctx, documentNumber: next } });
    onClose();
  };

  const submitCorrect = async () => {
    const next = to.trim();
    const patch = {
      projectNumber: projectNumber.trim(),
      client: client.trim(),
      description: description.trim(),
    };
    setSuggestion('');
    if (!next) {
      setNumberError(unnumbered ? 'Enter the document number for this manual.' : 'Enter the corrected document number.');
      return;
    }
    if (unnumbered) {
      setBusy(true);
      setError('');
      let blocked: string | null = null;
      let flushed = 'saved' as OpenBookSave;
      const result = await assignDocumentNumber({
        from,
        to: next,
        patch,
        flush: async () => {
          const prep = await prepareMove(from);
          // A failed save keeps the assign-specific message from assignDocumentNumber.
          if (!prep.ok && prep.error !== OPEN_BOOK_SAVE_FAILED_MESSAGE) blocked = prep.error;
          if (prep.ok) flushed = prep.saved;
          return prep.ok;
        },
        division: manualDivision(initialCtx?.projectType, from),
        docType: initialCtx?.docType,
      });
      if (!result.ok) {
        if (blocked === null && result.numberField) setNumberError(result.error);
        else setError(blocked ?? result.error);
        setSuggestion(blocked === null && result.suggestion ? result.suggestion : '');
        setBusy(false);
        return;
      }
      finish(next, result.ctx, 'move', flushed !== 'none');
      return;
    }
    const changed =
      next !== from ||
      patch.projectNumber !== (initialCtx?.projectNumber || '').trim() ||
      patch.client !== (initialCtx?.client || '').trim() ||
      patch.description !== (initialCtx?.description || '').trim();
    if (!changed) {
      setError('Change the client, project number, description, or the document number.');
      return;
    }
    const target = checkNumberTarget(from, next, {
      division: manualDivision(initialCtx?.projectType, from),
      docType: initialCtx?.docType,
    });
    if (!target.ok) {
      setNumberError(target.error);
      setSuggestion(target.suggestion || '');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const prep = await prepareMove(from);
      if (!prep.ok) {
        setError(prep.error);
        setBusy(false);
        return;
      }
      const { saved } = prep;

      // Owner correcting the number in place (including a Current book): use number-edit,
      // not rename. Rename still blocks Current for everyone else.
      if (owner && next !== from) {
        const check = checkNumberEdit(from, next);
        if (!check.ok) {
          setNumberError(check.error);
          setBusy(false);
          return;
        }
        const editRes = await postNumberEdit(next, false);
        const editData = await editRes.json().catch(() => ({}));
        if (!editRes.ok) {
          if (editData.code === NUMBER_EDIT_DUPLICATE_CODE || editData.code === BOOK_EXISTS_CODE) {
            setNumberError(editData.error || BOOK_EXISTS_MESSAGE);
          } else {
            setError(editData.error || `Could not correct the number (${editRes.status})`);
          }
          setBusy(false);
          return;
        }
        let ctx: Record<string, unknown> = {
          ...numberEditCtx(editData.ctx),
          documentNumber: next,
          ...patch,
        };
        const paramChanged =
          patch.projectNumber !== (initialCtx?.projectNumber || '').trim() ||
          patch.client !== (initialCtx?.client || '').trim() ||
          patch.description !== (initialCtx?.description || '').trim();
        if (paramChanged) {
          // Number already moved; apply client/project/description on the new key (from === to).
          const patchRes = await fetch('/api/drafts/rename', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: next, to: next, ctx: patch }),
          });
          const patchData = await patchRes.json().catch(() => ({}));
          if (patchRes.ok && patchData.ctx) {
            ctx = { ...(patchData.ctx as Record<string, unknown>), documentNumber: next };
          }
        }
        finish(next, ctx, 'move', saved !== 'none');
        return;
      }

      const res = await fetch('/api/drafts/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: next,
          ctx: patch,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.code === BOOK_EXISTS_CODE) {
        setNumberError(BOOK_EXISTS_MESSAGE);
        setBusy(false);
        return;
      }
      if (!res.ok) {
        setError(data.error || `Could not correct the number (${res.status})`);
        setBusy(false);
        return;
      }
      finish(next, (data.ctx as Record<string, unknown>) || {}, 'move', saved !== 'none');
    } catch {
      setError('Could not reach the server.');
      setBusy(false);
    }
  };

  const submitRevise = async () => {
    if (!nextNumber) {
      setError('This number has no REV segment, so the next revision cannot be built.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await requestSave();
      const saved: OpenBookSave = toOpenBookSave(result);
      if (saved === 'failed') {
        setError(openBookSaveError(result));
        setBusy(false);
        return;
      }
      if (owedSaveWaiting(from)) {
        setError(owedSaveMessage(saved));
        setBusy(false);
        return;
      }
      const res = await fetch('/api/drafts/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          revision,
          changeDescription: changeDescription.trim(),
          ctx: {
            client: client.trim() || initialCtx?.client || '',
            description: description.trim() || initialCtx?.description || '',
            docType: initialCtx?.docType || '',
            docTypeName: initialCtx?.docTypeName || '',
            category: '',
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Could not issue the revision (${res.status})`);
        setBusy(false);
        return;
      }
      const ctx = {
        ...((data.ctx as Record<string, unknown>) || {}),
        revision,
        revisionLabel: getRevisionLabel(revision),
        documentNumber: String(data.to || nextNumber),
      };
      finish(String(data.to || nextNumber), ctx, 'copy', saved !== 'none');
    } catch {
      setError('Could not reach the server.');
      setBusy(false);
    }
  };

  const openAdmin = () => {
    setMode('admin');
    setAdminDuplicate(false);
    setError('');
    setAdminPlan(null);
    if (adminEdits !== null) return;
    // The book's number edit history, read from the saved book.
    fetch('/api/drafts/' + encodeURIComponent(from))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setAdminEdits(readNumberEdits(data?.draft?.ctx)))
      .catch(() => setAdminEdits([]));
  };

  const postNumberEdit = (next: string, dryRun: boolean) =>
    fetch('/api/drafts/number-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: next, dryRun }),
    });

  // Step 1: check the new number on the server without writing, then ask to confirm old -> new.
  const reviewAdmin = async () => {
    const next = adminTo.trim();
    const check = checkNumberEdit(from, next);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const prep = await prepareMove(from);
      if (!prep.ok) {
        setError(prep.error);
        setBusy(false);
        return;
      }
      const res = await postNumberEdit(next, true);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Could not check the number (${res.status})`);
        setAdminDuplicate(data.code === NUMBER_EDIT_DUPLICATE_CODE);
        setBusy(false);
        return;
      }
      setAdminPlan({
        to: next,
        warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : check.warnings,
        registerRows: Number(data.registerRows) || 0,
        supersededLinks: Number(data.supersededLinks) || 0,
        textMentions: Number(data.textMentions) || 0,
      });
    } catch {
      setError('Could not reach the server.');
    }
    setBusy(false);
  };

  // Step 2: confirmed. The server changes the number only while the book still has the old one.
  const submitAdmin = async () => {
    if (!adminPlan) return;
    const next = adminPlan.to;
    setBusy(true);
    setError('');
    try {
      const result = await requestSave();
      const saved = toOpenBookSave(result);
      if (saved === 'failed') {
        setError(openBookSaveError(result));
        setBusy(false);
        return;
      }
      if (owedSaveWaiting(from)) {
        setError(owedSaveMessage(saved));
        setBusy(false);
        return;
      }
      const res = await postNumberEdit(next, false);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Could not change the number (${res.status})`);
        if (data.code !== NUMBER_EDIT_STALE_CODE) setAdminPlan(null);
        setAdminDuplicate(data.code === NUMBER_EDIT_DUPLICATE_CODE);
        setBusy(false);
        return;
      }
      finish(next, numberEditCtx(data.ctx), 'move', saved !== 'none');
    } catch {
      setError('Could not reach the server.');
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
      <div className="relative w-full max-w-lg rounded-lg border border-mci-border bg-white shadow-xl max-h-[90vh] overflow-y-auto">
        <OmPopupClose onClick={onClose} label="Close change number" />
        <div className="border-b border-gray-100 px-4 py-3 pr-10">
          <h2 id="rename-doc-title" className="text-sm font-bold text-mci-charcoal uppercase tracking-wide">
            {unnumbered ? 'Assign document number' : 'Change document number'}
          </h2>
          <p className="mt-1 text-[11px] text-gray-500">
            {unnumbered
              ? 'The book is saved first, then moved to this number. A number not on the register yet is added to it as Current with the move.'
              : 'Correct a draft that was never issued, or issue the next revision and keep the old number.'}
          </p>
        </div>

        {unnumbered ? null : (
        <div className="flex gap-2 px-4 pt-3">
          <button
            type="button"
            onClick={() => { setMode('revise'); setError(''); }}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold border ${
              mode === 'revise'
                ? 'bg-mci-charcoal text-white border-mci-charcoal'
                : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            Issue next revision
          </button>
          <button
            type="button"
            onClick={() => { setMode('correct'); setError(''); }}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold border ${
              mode === 'correct'
                ? 'bg-mci-charcoal text-white border-mci-charcoal'
                : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            Correct this draft
          </button>
          {owner ? (
            <button
              type="button"
              onClick={openAdmin}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold border ${
                mode === 'admin'
                  ? 'bg-mci-charcoal text-white border-mci-charcoal'
                  : 'bg-white text-gray-600 border-gray-300'
              }`}
            >
              Edit number (admin)
            </button>
          ) : null}
        </div>
        )}

        <div className="space-y-3 px-4 py-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
              Current number
            </label>
            <div className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 font-mono text-[12px] text-gray-700 break-all">
              {unnumbered ? unnumberedLabel(initialCtx?.manualStatus ? { documentNumber: from, manualStatus: initialCtx.manualStatus } : { documentNumber: from }) : from}
            </div>
          </div>

          {master ? (
            <p
              data-master-number-warning
              className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] text-amber-800"
            >
              This book is a master. Assigning a number moves the master to that number, and it stays the master. To
              number a new manual, start a new book from the master instead.
            </p>
          ) : null}

          {mode === 'admin' && adminPlan ? (
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                Confirm number change
              </label>
              <div className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 font-mono text-[12px] text-gray-700 break-all">
                <div data-number-edit-old className="line-through text-gray-500">{from}</div>
                <div className="text-[#6B7280]" aria-hidden="true">↓</div>
                <div data-number-edit-new className="font-semibold text-gray-800">
                  {(() => {
                    const d = splitNumberChange(from, adminPlan.to);
                    return (
                      <>
                        {d.before}
                        {d.changed ? (
                          <span data-number-edit-changed className="rounded-sm bg-[#EEF4FA]">
                            {d.changed}
                          </span>
                        ) : null}
                        {d.after}
                      </>
                    );
                  })()}
                </div>
              </div>
              <p className="mt-1 text-[10px] text-[#4A4A4A]">
                {adminPlan.registerRows
                  ? 'The register entry with this number changes with the book.'
                  : 'No register entry has this number, so only the book changes.'}
                {adminPlan.supersededLinks
                  ? ` ${adminPlan.supersededLinks} earlier revision${adminPlan.supersededLinks === 1 ? '' : 's'} will point to the new number.`
                  : ''}{' '}
                This is a correction, not a new revision.
              </p>
              {adminPlan.textMentions ? (
                <p className="mt-1 text-[10px] text-[#4A4A4A]">
                  The old number also appears {adminPlan.textMentions} time{adminPlan.textMentions === 1 ? '' : 's'} in the book’s own text. That text is not changed.
                </p>
              ) : null}
              {adminPlan.warnings.length ? (
                <ul className="mt-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] text-amber-800">
                  {adminPlan.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : mode === 'admin' ? (
            <>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  New document number
                </label>
                <input
                  type="text"
                  value={adminTo}
                  onChange={(e) => {
                    setAdminTo(e.target.value);
                    if (adminDuplicate) setAdminDuplicate(false);
                  }}
                  aria-label="New document number"
                  aria-invalid={adminDuplicate ? true : undefined}
                  aria-describedby={adminDuplicate && error ? 'rename-doc-error' : undefined}
                  className={`w-full rounded border px-2.5 py-2 font-mono text-[13px] focus:outline-none focus:ring-2 focus:ring-[#1565A3] ${
                    adminDuplicate ? 'border-[#C41230]' : 'border-mci-border'
                  }`}
                  placeholder={DOCUMENT_NUMBER_EXAMPLE}
                  autoFocus
                />
                <p className="mt-1 text-[10px] text-[#4A4A4A]">
                  Edit any part of the number. The book and its register entry keep their history and change in place;
                  no new revision is issued.
                </p>
              </div>
              {adminEdits && adminEdits.length ? (
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                    Number edits
                  </label>
                  <ul className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 text-[11px] text-gray-600 space-y-1">
                    {adminEdits.map((e, i) => (
                      <li key={i} className="break-all">
                        <span className="text-gray-600">{formatEditTime(e.at)} · {e.by}</span>
                        <br />
                        <span className="font-mono">{e.from}</span> → <span className="font-mono">{e.to}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : mode === 'revise' ? (
            <>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  Next revision
                </label>
                <select
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                  className="w-full rounded border border-mci-border px-2.5 py-2 text-[13px] focus:border-mci-red focus:outline-none"
                >
                  <optgroup label="Issued for review">
                    {IFR_REVISIONS.map((code) => (
                      <option key={code} value={code} disabled={!isLaterRevision(code, currentBare)}>
                        {code} – {REVISION_LABELS[code]}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Issued for approval">
                    {IFA_REVISIONS.map((code) => (
                      <option key={code} value={code} disabled={!isLaterRevision(code, currentBare)}>
                        {code} – {REVISION_LABELS[code]}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  New number
                </label>
                <div className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 font-mono text-[12px] text-gray-800 break-all">
                  {nextNumber || 'Cannot build the next number from this one.'}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  What changed
                </label>
                <input
                  type="text"
                  value={changeDescription}
                  onChange={(e) => setChangeDescription(e.target.value)}
                  placeholder="Shown on the revision history"
                  className="w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] focus:border-mci-red focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-gray-600">
                  The book is copied forward. This number stays on the register as Superseded. The new number becomes Current.
                </p>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  {unnumbered ? 'Document number' : 'Corrected document number'}
                </label>
                <input
                  type="text"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    if (suggestion) setSuggestion('');
                    if (error) setError('');
                  }}
                  aria-label={unnumbered ? 'Document number' : 'Corrected document number'}
                  aria-invalid={fieldInvalid ? true : undefined}
                  aria-describedby={fieldInvalid ? 'rename-doc-error' : undefined}
                  className={`w-full rounded border px-2.5 py-2 font-mono text-[13px] ${fieldInvalid ? INPUT_ERROR_CLASS : INPUT_OK_CLASS}`}
                  placeholder={DOCUMENT_NUMBER_EXAMPLE}
                  autoFocus
                />
                {error ? (
                  <p id="rename-doc-error" role="alert" className={`mt-1.5 ${ERROR_BOX_CLASS}`}>
                    {error}
                  </p>
                ) : null}
                {registerMatch ? (
                  <p data-register-suggestion className="mt-1.5 text-[12px] text-[#4A4A4A]">
                    On the register:{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setTo(registerMatch);
                        setRegisterMatch('');
                        setSuggestion('');
                        setError('');
                      }}
                      className={SUGGESTION_LINK_CLASS}
                    >
                      {registerMatch}
                    </button>
                  </p>
                ) : null}
                {error && suggestion && suggestion !== registerMatch ? (
                  <p data-number-suggestion className="mt-1.5 text-[12px] text-[#4A4A4A]">
                    {registerMatch ? 'Or add the type:' : 'Add the type:'}{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setTo(suggestion);
                        setSuggestion('');
                        setError('');
                      }}
                      className={SUGGESTION_LINK_CLASS}
                    >
                      {suggestion}
                    </button>
                  </p>
                ) : null}
                <p className="mt-1 text-[10px] text-gray-600">
                  Change the client, project number, or description without touching the document number.
                  {owner
                    ? ' As owner you can also correct the document number in place on a Current book (same revision; audited).'
                    : ' Change the number only if this draft was never issued. A Current number has to be revised, not renamed.'}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                    Project number
                  </label>
                  <input
                    type="text"
                    value={projectNumber}
                    onChange={(e) => setProjectNumber(e.target.value)}
                    className={`w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] ${FOCUS_RING_CLASS}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                    Client
                  </label>
                  <input
                    type="text"
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    className={`w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] ${FOCUS_RING_CLASS}`}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`w-full rounded border border-gray-300 px-2.5 py-1.5 text-[13px] ${FOCUS_RING_CLASS}`}
                />
              </div>
            </>
          )}

          {mode !== 'correct' && error ? (
            <p id="rename-doc-error" role="alert" className={ERROR_BOX_CLASS}>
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
          {mode === 'admin' && adminPlan ? (
            <>
              <button
                type="button"
                onClick={() => { setAdminPlan(null); setError(''); }}
                disabled={busy}
                className="rounded border border-gray-300 px-3 py-1.5 text-[12px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={submitAdmin}
                disabled={busy}
                className="rounded bg-mci-red px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-mci-red-dark disabled:opacity-50"
              >
                {busy ? 'Changing…' : 'Change number'}
              </button>
            </>
          ) : mode === 'admin' ? (
            <button
              type="button"
              onClick={reviewAdmin}
              disabled={busy}
              className="rounded bg-mci-red px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-mci-red-dark disabled:opacity-50"
            >
              {busy ? 'Checking…' : 'Review change'}
            </button>
          ) : mode === 'revise' ? (
            <button
              type="button"
              onClick={submitRevise}
              disabled={busy || !nextNumber}
              className="rounded bg-mci-red px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-mci-red-dark disabled:opacity-50"
            >
              {busy ? 'Issuing…' : 'Issue revision'}
            </button>
          ) : (
            <button
              type="button"
              onClick={submitCorrect}
              disabled={busy}
              className="rounded bg-mci-red px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-mci-red-dark disabled:opacity-50"
            >
              {busy ? 'Updating…' : unnumbered ? 'Assign number' : to.trim() === from ? 'Save parameters' : 'Save corrected number'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
