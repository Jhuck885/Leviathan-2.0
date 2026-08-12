'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { AppNav } from '@/components/AppNav';

/**
 * O&M Builder shell — ONE header only (shared AppNav = general MCI logo).
 * Leave-save dialog when dirty. Drafts are always editable — this shell
 * must never lock the form.
 */
export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Ensure no leftover overlay state after navigation / redeploy
  useEffect(() => {
    setLeaveOpen(false);
    setPendingHref(null);
    setBusy(false);
    setDirty(false);
  }, []);

  useEffect(() => {
    const mark = () => setDirty(true);
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    return () => {
      document.removeEventListener('input', mark, true);
      document.removeEventListener('change', mark, true);
    };
  }, []);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Only intercept primary AppNav links — never block form controls
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirty) return;
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a) return;
      // Only chrome nav inside header — not links inside the document body/preview
      if (!a.closest('header')) return;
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
  }, [dirty]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const btn = el?.closest('button');
      if (!btn) return;
      const t = (btn.textContent || '').trim();
      if (t === 'Save Draft' || t === 'Saving…') {
        setTimeout(() => setDirty(false), 800);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const go = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router]
  );

  const clickSaveDraft = (): boolean => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const saveBtn = buttons.find((b) => {
      const t = (b.textContent || '').trim();
      return t === 'Save Draft';
    });
    if (!saveBtn) return false;
    saveBtn.click();
    return true;
  };

  const onSave = async () => {
    setBusy(true);
    try {
      clickSaveDraft();
      await new Promise((r) => setTimeout(r, 900));
      setDirty(false);
      setLeaveOpen(false);
      const href = pendingHref;
      setPendingHref(null);
      if (href) go(href);
    } finally {
      setBusy(false);
    }
  };

  const onDiscard = () => {
    setDirty(false);
    setLeaveOpen(false);
    const href = pendingHref;
    setPendingHref(null);
    if (href) go(href);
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
          Unsaved changes — still fully editable
        </div>
      ) : null}

      <OmBuilder />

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
