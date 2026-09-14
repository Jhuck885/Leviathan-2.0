'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSession } from 'next-auth/react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import {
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
} | null {
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    const doc = String(ctx.documentNumber || '');
    if (!doc) return null;
    const raw = localStorage.getItem('mci_om_draft_' + doc);
    const draft = raw ? JSON.parse(raw) : {};
    return {
      projectType: String(ctx.projectType || draft?.ctx?.projectType || 'PS'),
      docType: String(ctx.docType || draft?.ctx?.docType || ''),
      documentNumber: doc,
      fields: draft.fields || {},
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides || draft?.ctx?.sectionOverrides || {},
      mediaMap: draft.mediaMap || {},
    };
  } catch {
    return null;
  }
}

function downloadOfficialSnapshot(): string {
  const live = readLiveDraft();
  if (!live) return 'Save Draft first, then download the snapshot.';
  const payload = {
    kind: isWspDocType(live.docType) ? 'WSP' : 'OMM',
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
  return 'Snapshot downloaded. Attach that JSON here to bake official Endurance Go-By.';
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
      setKind(live && isWspDocType(live.docType) ? 'WSP' : 'OMM');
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

  const save = () => {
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
      const nextKind: CartaDocKind = isWspDocType(live.docType) ? 'WSP' : 'OMM';
      const division: UserTemplateDivision =
        live.projectType.toUpperCase() === 'TRT' ? 'TRT' : 'PS';
      const row = saveUserTemplate({
        name,
        hint,
        division,
        kind: nextKind,
        ownerEmail: email,
        fields: live.fields,
        customSections: live.customSections,
        sectionOverrides: live.sectionOverrides,
        mediaMap: {},
      });
      setMsg(
        nextKind === 'WSP'
          ? `Saved \u201c${row.name}\u201d under My Written Specs. New number \u2192 WSP \u2192 pick that name.`
          : `Saved \u201c${row.name}\u201d to your ${division} O&M list.`
      );
      window.setTimeout(() => {
        closeDialog();
      }, 2200);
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
                {kind === 'WSP' ? 'Save Written Specs Template' : 'Save as Template'}
              </h3>
              <p className="text-[11px] text-gray-600 mb-3">
                {kind === 'WSP'
                  ? 'Save keeps a copy on this login/browser under My Written Specs. That is not the company Endurance Go-By. Download official snapshot to bake it for every AE.'
                  : 'Only your login sees this. Branding follows MCI\u2013PS / MCI\u2013TRT. Photos are not stored (same as Blank).'}
              </p>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Name</label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-2"
                placeholder={kind === 'WSP' ? 'e.g. Endurance municipal go-by' : 'e.g. Caribbean turf go-by'}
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
                {kind === 'WSP' ? (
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
                ) : null}
                <button type="button" onClick={save} className={OM_CMD_BTN}>
                  Save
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
