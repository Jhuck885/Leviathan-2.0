'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { AppNav } from '@/components/AppNav';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { contextForOpenedManual, isOpenedFromManual } from '@/lib/om-open-context';
import { OM_BUILDER_EDITED } from '@/lib/om-builder-edited';

function clickSaveDraft(): boolean {
  const buttons = Array.from(document.querySelectorAll('button'));
  const saveBtn = buttons.find((b) => {
    const t = (b.textContent || '').trim();
    return t === 'Save Draft' || t === 'Saving\u2026';
  });
  if (!saveBtn) return false;
  saveBtn.click();
  return true;
}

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
  const [booted, setBooted] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    try {
      const urlDoc = new URLSearchParams(window.location.search).get('doc');
      const doc = (urlDoc && urlDoc.trim()) || contextDocumentNumber();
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
    setDirty(false);
  }, []);

  useEffect(() => {
    // Defer the state update: re-rendering inside this capture listener runs before React's own
    // change handler and resets a controlled input, which dropped the first keystroke after load or save.
    const mark = () => {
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
        clickSaveDraft();
        setDirty(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current) return;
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

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const btn = el?.closest('button');
      if (!btn) return;
      const t = (btn.textContent || '').trim();
      if (t === 'Save Draft' || t === 'Saving\u2026' || t === 'Save & Close') {
        setTimeout(() => setDirty(false), 800);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const onSave = async () => {
    setBusy(true);
    try {
      clickSaveDraft();
      await new Promise((r) => setTimeout(r, 900));
      setDirty(false);
      setLeaveOpen(false);
      const href = pendingHref;
      setPendingHref(null);
      if (href) router.push(href);
    } finally {
      setBusy(false);
    }
  };

  const onDiscard = () => {
    setDirty(false);
    setLeaveOpen(false);
    const href = pendingHref;
    setPendingHref(null);
    if (href) router.push(href);
  };

  const onCancel = () => {
    setLeaveOpen(false);
    setPendingHref(null);
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      {dirty ? (
        <div className="bg-amber-50 border-b border-amber-200 text-center text-[11px] font-semibold text-amber-800 py-1">
          Unsaved changes — Ctrl+S or Save Draft. Do not save if the TOC looks wrong.
        </div>
      ) : null}

      {booted ? <OmBuilder /> : (
        <div className="flex items-center justify-center py-24">
          <p className="text-sm text-gray-400">Loading draft…</p>
        </div>
      )}

      <LeaveSaveDialog
        open={leaveOpen}
        busy={busy}
        onSave={onSave}
        onDiscard={onDiscard}
        onCancel={onCancel}
      />
    </div>
  );
}
