'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import { BuilderTopNav } from '@/components/BuilderTopNav';
import { brandLogoDataUrl, HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';

/**
 * O&M Builder shell:
 * - Top nav: Dashboard | Generator | O&M Builder
 * - Leave-save dialog when there are unsaved edits
 * - Tracks dirty via input/change (and media controls)
 */
export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Track edits anywhere in the builder
  useEffect(() => {
    const mark = () => setDirty(true);
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    return () => {
      document.removeEventListener('input', mark, true);
      document.removeEventListener('change', mark, true);
    };
  }, []);

  // Browser close / refresh
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Intercept in-app <a> clicks when dirty
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirty) return;
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const a = el.closest('a');
      if (!a) return;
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

  // After a successful Save Draft click from the footer, clear dirty
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const btn = el?.closest('button');
      if (!btn) return;
      const t = (btn.textContent || '').trim();
      if (t === 'Save Draft' || t === 'Saving…') {
        // optimistic — actual save is async inside OmBuilder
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

  const requestNavigate = useCallback(
    (href: string) => {
      if (href === '/om-builder') return;
      if (!dirty) {
        go(href);
        return;
      }
      setPendingHref(href);
      setLeaveOpen(true);
    },
    [dirty, go]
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
      // Give OmBuilder time to POST the draft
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
      {/* Shared app selection — always visible on O&M Builder */}
      <div className="bg-mci-charcoal border-b border-black/30 sticky top-0 z-[70]">
        <div className="max-w-[960px] mx-auto px-3.5 h-11 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={brandLogoDataUrl('PS')}
            alt="MCI"
            style={{ height: Math.max(HEADER_LOGO_HEIGHT - 4, 18), width: 'auto' }}
            className="object-contain shrink-0"
          />
          <BuilderTopNav onNavigate={requestNavigate} />
          {dirty ? (
            <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-200 shrink-0">
              Unsaved
            </span>
          ) : null}
        </div>
      </div>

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
