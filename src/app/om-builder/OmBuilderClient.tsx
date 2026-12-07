'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { AppNav } from '@/components/AppNav';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { contextForOpenedManual, isOpenedFromManual } from '@/lib/om-open-context';
import { requestSave } from '@/lib/om-open-book-save';
import { isBlankUnsaved } from '@/lib/om-local-book-cache';
import {
  createEditRevision,
  hasOwedServerSave,
  leaveActionFor,
  OM_CONTENT_EDITED_EVENT,
  OM_DISCARD_LOCAL_EVENT,
  OM_NEWER_COPY_EVENT,
  OM_REQUEST_LEAVE_EVENT,
  OM_SAVE_RESULT_EVENT,
  OM_SAVE_START_EVENT,
  type SaveResult,
} from '@/lib/om-save-command';
import { downloadOfficialSnapshot, readOpenBuilderDraft } from '@/lib/om-official-snapshot';
import { OM_BUILDER_EDITED } from '@/lib/om-builder-edited';

function contextDocumentNumber(): string {
  try {
    const raw = localStorage.getItem('mci_om_context');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return String(parsed.documentNumber || parsed.num || '').trim();
  } catch {
    return '';
  }
}

export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Why the Leave dialog's save did not let the page go (null: the plain question).
  const [leaveNotice, setLeaveNotice] = useState<{ message: string; offerExport: boolean } | null>(null);
  const [booted, setBooted] = useState(false);
  const [masterOpen, setMasterOpen] = useState(false);
  // The newer-copy notice already says these changes are not saved: no Unsaved strip beside it.
  const [newerCopyShown, setNewerCopyShown] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setNewerCopyShown(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(OM_NEWER_COPY_EVENT, on);
    return () => window.removeEventListener(OM_NEWER_COPY_EVENT, on);
  }, []);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const editRevRef = useRef(createEditRevision());
  // The fingerprint event. Null baseline counts as edited. The unsaved flag is read with it:
  // a Blank document not saved yet, and a save still owed, leave the screen unchanged.
  const contentEditedRef = useRef(false);

  useEffect(() => {
    const sync = () => setMasterOpen(document.documentElement.dataset.omBookRole === 'master');
    sync();
    const mo = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(sync)
      : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-om-book-role'] });
    return () => mo?.disconnect();
  }, []);

  useEffect(() => {
    let owed = false;
    try {
      const urlDoc = new URLSearchParams(window.location.search).get('doc');
      const doc = (urlDoc && urlDoc.trim()) || contextDocumentNumber();
      // A save still owed to the server (held, or left at sign-in) keeps the unsaved flag after a reload.
      owed = hasOwedServerSave(
        doc.trim(),
        (k) => localStorage.getItem(k),
        (k) => sessionStorage.getItem(k)
      );
      // A Blank document cleared here only (the server still has the old book) is unsaved work too.
      owed = owed || isBlankUnsaved((k) => localStorage.getItem(k), doc);
      if (doc) {
        const n = doc.trim();
        localStorage.setItem('mci_om_load_from_server', n);
        let stored: Record<string, unknown> | null = null;
        try {
          const raw = localStorage.getItem('mci_om_context');
          if (raw) stored = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          stored = null;
        }
        // Another manual's stored details are not carried onto this one. When the stored context is
        // for another manual it is left alone here; the builder writes this manual's context once it
        // has loaded (and never for a number the server no longer has).
        const ctx = contextForOpenedManual(n, stored, null);
        if (!isOpenedFromManual(ctx)) localStorage.setItem('mci_om_context', JSON.stringify(ctx));
        if (!urlDoc || !urlDoc.trim()) {
          window.history.replaceState({}, '', omBuilderHref(n));
        }
      }
    } catch {
      
    }
    setBooted(true);
    setLeaveOpen(false);
    setPendingHref(null);
    setBusy(false);
    setDirty(owed);
  }, []);

  useEffect(() => {
    // Defer the state update: re-rendering inside this capture listener runs before React's own
    // change handler and resets a controlled input, which dropped the first keystroke after load or save.
    const mark = () => {
      editRevRef.current.edit();
      window.setTimeout(() => setDirty(true), 0);
    };
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    // Builder buttons that change the book (Restore removed, Undo) fire no input event.
    document.addEventListener(OM_BUILDER_EDITED, mark);
    return () => {
      document.removeEventListener('input', mark, true);
      document.removeEventListener('change', mark, true);
      document.removeEventListener(OM_BUILDER_EDITED, mark);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void requestSave({ manual: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onLeave = (e: Event) => {
      const href = (e as CustomEvent<{ href?: string }>).detail?.href || '/dashboard';
      setPendingHref(href);
      setLeaveNotice(null);
      setLeaveOpen(true);
    };
    window.addEventListener(OM_REQUEST_LEAVE_EVENT, onLeave);
    return () => window.removeEventListener(OM_REQUEST_LEAVE_EVENT, onLeave);
  }, []);

  useEffect(() => {
    const onEdited = (e: Event) => {
      contentEditedRef.current = !!(e as CustomEvent<boolean>).detail;
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!contentEditedRef.current && !dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener(OM_CONTENT_EDITED_EVENT, onEdited);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener(OM_CONTENT_EDITED_EVENT, onEdited);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!contentEditedRef.current && !dirtyRef.current) return;
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a || !a.closest('header')) return;
      const href = a.getAttribute('href');
      if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#'))
        return;
      if (href === '/om-builder' || href.startsWith('/om-builder?')) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(href);
      setLeaveOpen(true);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // Unsaved changes clear from the save command's result, whoever ran it, unless an edit came after
  // that save took its copy of the book.
  useEffect(() => {
    const onStart = () => editRevRef.current.saveStarted();
    const onResult = (e: Event) => {
      const result = (e as CustomEvent<SaveResult>).detail;
      if (result && editRevRef.current.clears(result)) setDirty(false);
    };
    window.addEventListener(OM_SAVE_START_EVENT, onStart);
    window.addEventListener(OM_SAVE_RESULT_EVENT, onResult);
    return () => {
      window.removeEventListener(OM_SAVE_START_EVENT, onStart);
      window.removeEventListener(OM_SAVE_RESULT_EVENT, onResult);
    };
  }, []);

  const onSave = async () => {
    setBusy(true);
    try {
      const action = leaveActionFor(await requestSave());
      if (action.kind === 'stay') {
        setLeaveNotice({ message: action.message, offerExport: action.offerExport });
        return;
      }
      if (action.kind === 'nothing') return;
      setDirty(false);
      setLeaveOpen(false);
      setLeaveNotice(null);
      const href = pendingHref;
      setPendingHref(null);
      if (href) router.push(href);
    } finally {
      setBusy(false);
    }
  };

  const onExport = () => {
    void downloadOfficialSnapshot(readOpenBuilderDraft());
  };

  const onDiscard = () => {
    // Don't save really discards: the builder drops this book's copy here and any AutoSave still
    // pending. Leave anyway after a save that did not reach the server keeps the copy in this browser.
    if (!leaveNotice) window.dispatchEvent(new CustomEvent(OM_DISCARD_LOCAL_EVENT));
    setDirty(false);
    setLeaveOpen(false);
    setLeaveNotice(null);
    const href = pendingHref;
    setPendingHref(null);
    if (href) router.push(href);
  };

  const onCancel = () => {
    setLeaveOpen(false);
    setLeaveNotice(null);
    setPendingHref(null);
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      {dirty && !masterOpen && !newerCopyShown ? (
        <div
          data-testid="om-unsaved-strip"
          className="bg-amber-50 border-b border-amber-200 text-center text-[11px] font-semibold text-amber-800 py-1"
        >
          Unsaved changes — Ctrl+S or Save Draft. Do not save if the TOC looks wrong.
        </div>
      ) : null}

      {booted ? <OmBuilder unsaved={dirty} /> : (
        <div className="flex items-center justify-center py-24">
          <p className="text-sm text-gray-600">Loading draft…</p>
        </div>
      )}

      <LeaveSaveDialog
        open={leaveOpen}
        busy={busy}
        onSave={onSave}
        onDiscard={onDiscard}
        onCancel={onCancel}
        notice={leaveNotice}
        onExport={onExport}
      />
    </div>
  );
}
