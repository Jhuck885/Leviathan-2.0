'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { AppNav } from '@/components/AppNav';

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

export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const dirtyRef = useRef(false);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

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
    const mark = () => {
      setDirty(true);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        if (!dirtyRef.current) return;
        clickSaveDraft();
        setDirty(false);
      }, 8000);
    };
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    return () => {
      document.removeEventListener('input', mark, true);
      document.removeEventListener('change', mark, true);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  useEffect(() => {
    const flush = () => {
      if (!dirtyRef.current) return;
      clickSaveDraft();
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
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
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      clickSaveDraft();
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a) return;
      if (!a.closest('header')) return;
      const href = a.getAttribute('href');
      if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#'))
        return;
      if (href === '/om-builder' || href.startsWith('/om-builder?')) return;
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(href);
      setBusy(true);
      clickSaveDraft();
      window.setTimeout(() => {
        setDirty(false);
        setBusy(false);
        setPendingHref(null);
        router.push(href);
      }, 900);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [router]);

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
          Unsaved changes — autosave in a few seconds, or Ctrl+S / Save Draft
        </div>
      ) : null}

      {booted ? <OmBuilder /> : (
        <div className="flex items-center justify-center py-24">
          <p className="text-sm text-gray-400">Loading draft\u2026</p>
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
