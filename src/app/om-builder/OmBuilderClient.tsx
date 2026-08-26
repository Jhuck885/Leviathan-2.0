'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { AppNav } from '@/components/AppNav';

export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    try {
      const doc = new URLSearchParams(window.location.search).get('doc');
      if (doc && doc.trim()) {
        const n = doc.trim();
        localStorage.setItem('mci_om_load_from_server', n);
        let ctx: Record<string, unknown> = { documentNumber: n, num: n };
        try {
          const raw = localStorage.getItem('mci_om_context');
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (String(parsed.documentNumber || parsed.num || '') === n) {
              ctx = { ...parsed, documentNumber: n, num: n };
            } else {
              ctx = { documentNumber: n, num: n, projectType: parsed.projectType };
            }
          }
        } catch {
          /* ignore */
        }
        localStorage.setItem('mci_om_context', JSON.stringify(ctx));
      } else {
        localStorage.removeItem('mci_om_load_from_server');
        localStorage.removeItem('mci_om_context');
      }
    } catch {
      /* private mode */
    }
    setBooted(true);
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

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirty) return;
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a) return;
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
      if (t === 'Save Draft' || t === 'Saving…' || t === 'Save & Close') {
        setTimeout(() => setDirty(false), 800);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const go = useCallback((href: string) => {
    router.push(href);
  }, [router]);

  const clickSaveDraft = (): boolean => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const saveBtn = buttons.find((b) => {
      const t = (b.textContent || '').trim();
      return t === 'Save Draft' || t === 'Saving…';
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
