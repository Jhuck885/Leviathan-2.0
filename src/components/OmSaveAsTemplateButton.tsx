'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSession } from 'next-auth/react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { applyLocalDraftSidecars } from '@/lib/om-builder-autosave';
import {
  publishUserTemplate,
  saveUserTemplate,
  type CartaDocKind,
  type UserTemplateDivision,
} from '@/lib/om-user-templates';
import { isWspDocType } from '@/lib/om-template-wsp';
import { OmPopupClose } from './OmPopupClose';

function clickSaveDraft(): void {
  const buttons = Array.from(document.querySelectorAll('button'));
  const saveBtn = buttons.find((b) => {
    const t = (b.textContent || '').trim();
    return t === 'Save Draft' || t === 'Saving\u2026';
  });
  if (saveBtn) saveBtn.click();
}

function readLiveDraft(): {
  projectType: string;
  docType: string;
  documentNumber: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
  mediaMap?: Record<string, any>;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
} | null {
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    const doc = String(ctx.documentNumber || '');
    if (!doc) return null;
    const raw = localStorage.getItem('mci_om_draft_' + doc);
    const draft = applyLocalDraftSidecars(doc, raw ? JSON.parse(raw) : {}) || {};
    return {
      projectType: String(ctx.projectType || draft?.ctx?.projectType || 'PS'),
      docType: String(ctx.docType || draft?.ctx?.docType || ''),
      documentNumber: doc,
      fields: draft.fields || {},
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides || draft?.ctx?.sectionOverrides || {},
      mediaMap: draft.mediaMap || {},
      wetTemplateId: String(ctx.wetTemplateId || draft?.ctx?.wetTemplateId || ''),
      psTemplateId: String(ctx.psTemplateId || draft?.ctx?.psTemplateId || ''),
      wspTemplateId: String(ctx.wspTemplateId || draft?.ctx?.wspTemplateId || ''),
    };
  } catch {
    return null;
  }
}

function snapshotKind(docType: string): CartaDocKind {
  return isWspDocType(docType) ? 'WSP' : 'OMM';
}

function downloadOfficialSnapshot(): string {
  const live = readLiveDraft();
  if (!live) return 'Save Draft first, then download the snapshot.';
  const kind = snapshotKind(live.docType);
  const payload = {
    kind,
    sourceDocumentNumber: live.documentNumber,
    exportedAt: new Date().toISOString(),
    fields: live.fields,
    customSections: live.customSections,
    sectionOverrides: live.sectionOverrides,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${live.documentNumber.replace(/[^A-Za-z0-9._-]+/g, '_')}-TEMPLATE-SNAPSHOT.json`;
  a.click();
  URL.revokeObjectURL(url);
  return kind === 'WSP'
    ? 'Snapshot downloaded. Attach that JSON to bake the official Written Spec.'
    : 'Snapshot downloaded. Attach that JSON to bake TRT \u00b7 WET \u00b7 O&M (MMF+RO+PX+CIP).';
}

export function OmSaveAsTemplateButton() {
  const { data, status } = useSession();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [hint, setHint] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [mounted, setMounted] = useState(false);
  const [kind, setKind] = useState<CartaDocKind>('OMM');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openDialog = () => {
    clickSaveDraft();
    window.setTimeout(() => {
      const live = readLiveDraft();
      setKind(live ? snapshotKind(live.docType) : 'OMM');
      setMsg('');
      setErr('');
      setOpen(true);
    }, 800);
  };

  const closeDialog = () => {
    setOpen(false);
    setMsg('');
    setErr('');
  };

  const save = async () => {
    setMsg('');
    setErr('');
    if (status === 'loading') {
      setErr('Still signing in. Wait one second and click Save again.');
      return;
    }
    const email = (data?.user?.email || '').trim();
    if (!email) {
      setErr('Sign in first, then click Save as Template again.');
      return;
    }
    if (!name.trim()) {
      setErr('Name the template.');
      return;
    }
    const live = readLiveDraft();
    if (!live) {
      setErr('Save Draft first, then save as template.');
      return;
    }
    const fieldCount = Object.keys(live.fields || {}).length;
    if (fieldCount < 1) {
      setErr('Draft has no section text yet. Click Save Draft, wait, then Save as Template.');
      return;
    }
    try {
      const nextKind: CartaDocKind = snapshotKind(live.docType);
      const pt = live.projectType.toUpperCase();
      const division: UserTemplateDivision = pt === 'TRT' ? 'TRT' : pt === 'CP' ? 'CP' : 'PS';
      const baseTemplateId =
        nextKind === 'WSP'
          ? live.wspTemplateId
          : pt === 'TRT'
            ? live.wetTemplateId
            : live.psTemplateId;
      const row = saveUserTemplate({
        name,
        hint,
        division,
        kind: nextKind,
        ownerEmail: email,
        baseTemplateId,
        fields: live.fields,
        customSections: live.customSections,
        sectionOverrides: live.sectionOverrides,
        mediaMap: live.mediaMap,
      });
      await publishUserTemplate(row);
      setMsg(
        `Saved \u201c${row.name}\u201d. Issue a new document number and pick it under My templates.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const dialog =
    open && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50"
            role="dialog"
            aria-modal="true"
            aria-labelledby="om-save-template-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeDialog();
            }}
          >
            <div className="relative bg-white rounded-md shadow-xl w-full max-w-md max-h-[min(90vh,520px)] overflow-y-auto p-5 pr-10">
              <OmPopupClose onClick={closeDialog} label="Close save as template" />
              <h3 id="om-save-template-title" className="text-sm font-bold text-mci-charcoal mb-1">
                {kind === 'WSP' ? 'Save Written Specs Template' : 'Save O&M Template'}
              </h3>
              <p className="text-[11px] text-gray-600 mb-3">
                {kind === 'WSP'
                  ? 'Saves this Written Spec as a template. Issue a new document number and pick it under My Written Specs.'
                  : 'Saves this book as a template. Issue a new document number and pick it under My templates.'}
              </p>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Name</label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-2"
                placeholder={kind === 'WSP' ? 'e.g. Endurance municipal' : 'e.g. MMF+RO+PX+CIP'}
              />
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Hint</label>
              <input
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-3"
                placeholder="Optional one-line note"
              />
              {err ? <p className="text-[11px] text-red-700 font-semibold mb-2">{err}</p> : null}
              {msg ? <p className="text-[11px] text-green-700 mb-2">{msg}</p> : null}
              <div className="flex justify-end gap-2 flex-wrap">
                <button type="button" onClick={closeDialog} className="text-[11px] text-gray-500 px-2">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErr('');
                    setMsg(downloadOfficialSnapshot());
                  }}
                  className={OM_CMD_BTN}
                >
                  Download official snapshot
                </button>
                <button type="button" onClick={() => void save()} className={OM_CMD_BTN}>
                  Save template
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button type="button" onClick={openDialog} className={OM_CMD_BTN}>
        Save as Template
      </button>
      {dialog}
    </>
  );
}
