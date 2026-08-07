'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OmBuilder } from '@/components/OmBuilder';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';

/**
 * O&M Builder page shell: intercepts nav when dirty and shows save dialog.
 */
export default function OmBuilderClient() {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saveFnRef = useRef<(() => Promise<boolean>) | null>(null);

  useEffect(() => {
    const onDirty = () => setDirty(true);
    const onClean = () => setDirty(false);
    const onRegister = (e: Event) => {
      const ce = e as CustomEvent<() => Promise<boolean>>;
      if (typeof ce.detail === 'function') saveFnRef.current = ce.detail;
    };
    const onNav = (e: Event) => {
      const href = String((e as CustomEvent<string>).detail || '');
      if (!href || href === '/om-builder') return;
      if (!dirty) {
        router.push(href);
        return;
      }
      setPendingHref(href);
      setLeaveOpen(true);
    };
    window.addEventListener('om-builder-dirty', onDirty);
    window.addEventListener('om-builder-clean', onClean);
    window.addEventListener('om-builder-register-save', onRegister as EventListener);
    window.addEventListener('om-builder-request-nav', onNav as EventListener);
    return () => {
      window.removeEventListener('om-builder-dirty', onDirty);
      window.removeEventListener('om-builder-clean', onClean);
      window.removeEventListener('om-builder-register-save', onRegister as EventListener);
      window.removeEventListener('om-builder-request-nav', onNav as EventListener);
    };
  }, [dirty, router]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const onSave = async () => {
    setBusy(true);
    try {
      const ok = saveFnRef.current ? await saveFnRef.current() : true;
      if (ok) {
        setDirty(false);
        setLeaveOpen(false);
        const href = pendingHref;
        setPendingHref(null);
        if (href) router.push(href);
      }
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
    <>
      <OmBuilder />
      <LeaveSaveDialog
        open={leaveOpen}
        busy={busy}
        onSave={onSave}
        onDiscard={onDiscard}
        onCancel={onCancel}
      />
    </>
  );
}
