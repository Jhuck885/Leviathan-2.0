'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import {
  EXPORT_REFUSED_PREFIX,
  cancelLeave,
  exportThenLeave,
  getUnsentState,
  guardLeave,
  leaveWithoutUnsent,
  onUnsentBeforeUnload,
  unsentGuardActive,
  useUnsentState,
} from '@/lib/om-unsent-guard';
import { AppNav } from '@/components/AppNav';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { contextForOpenedManual, isOpenedFromManual } from '@/lib/om-open-context';
import { requestSave } from '@/lib/om-open-book-save';
import { isBlankUnsaved } from '@/lib/om-local-book-cache';
import {
  createEditRevision,
  hasOwedServerSave,
  leaveActionFor,
  OM_DISCARD_LOCAL_EVENT,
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
  const routerRef = useRef(router);
  routerRef.current = router;
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Why the Leave dialog's save did not let the page go (null: the plain question).
  const [leaveNotice, setLeaveNotice] = useState<{ message: string; offerExport: boolean } | null>(null);
  const [booted, setBooted] = useState(false);
  const dirtyRef = useRef(false);
  const editRevRef = useRef(createEditRevision());

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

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
    const onClick = (e: MouseEvent) => {
      const unsent = getUnsentState().unsent;
      if (!dirtyRef.current && !unsent) return;
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a || !a.closest('header')) return;
      const href = a.getAttribute('href');
      if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#'))
        return;
      // A read-only page with edits it could not save: leaving asks to export them first (every page,
      // the builder too); once exported, nothing asks. Its Save / Don't save question doesn't apply:
      // nothing here can save, and Don't save would drop this browser's copy of those edits.
      if (unsent) {
        if (unsentGuardActive()) {
          e.preventDefault();
          e.stopPropagation();
          guardLeave(() => routerRef.current.push(href));
        }
        return;
      }
      if (href === '/om-builder' || href.startsWith('/om-builder?')) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(href);
      setLeaveOpen(true);
    };
    document.addEventListener('click', onClick, true);
    // Reload, close or back with those edits unsent and not exported: the browser's own prompt.
    window.addEventListener('beforeunload', onUnsentBeforeUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnsentBeforeUnload);
    };
  }, []);
  const unsent = useUnsentState();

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
      {/* Unsaved changes show in the save-state chip in the document strip (no strip here, no layout shift). */}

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
      <LeaveSaveDialog
        open={unsent.asking}
        busy={unsent.busy}
        unsent={{ message: unsent.msg.startsWith(EXPORT_REFUSED_PREFIX) || unsent.msg === 'Export failed.' ? unsent.msg : '' }}
        onSave={() => void exportThenLeave()}
        onDiscard={leaveWithoutUnsent}
        onCancel={cancelLeave}
      />
    </div>
  );
}
