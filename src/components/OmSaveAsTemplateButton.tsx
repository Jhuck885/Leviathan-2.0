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
  return 'Snapshot downloaded. Fallback only \u2014 prefer Save to Google Drive.';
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
  const [driveBusy, setDriveBusy] = useState(false);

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
      if (live) {
        const def =
          live.projectType.toUpperCase() === 'TRT'
            ? `TRT WET OMM ${live.documentNumber}`
            : `${live.projectType} ${live.docType} ${live.documentNumber}`;
        setName((current) => current || def);
      }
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

  const saveBrowserCopy = () => {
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
    try {
      const nextKind: CartaDocKind = snapshotKind(live.docType);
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
      setMsg(`Browser copy saved as "${row.name}". Company copy is Save to Google Drive.`);
    } catch (e) {
      setErr((e instanceof Error ? e.message : String(e)) + ' Use Save to Google Drive instead.');
    }
  };

  const saveToDrive = async () => {
    setMsg('');
    setErr('');
    if (!name.trim()) {
      setErr('Name the template.');
      return;
    }
    const live = readLiveDraft();
    if (!live) {
      setErr('Save Draft first, then save as template.');
      return;
    }
    setDriveBusy(true);
    try {
      const res = await fetch('/api/templates/drive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          hint: hint.trim(),
          kind: snapshotKind(live.docType),
          division: live.projectType.toUpperCase() === 'TRT' ? 'TRT' : live.projectType,
          sourceDocumentNumber: live.documentNumber,
          fields: live.fields,
          customSections: live.customSections,
          sectionOverrides: live.sectionOverrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || data.message || 'Drive save failed');
        return;
      }
      setMsg(
        `Saved to Google Drive Templates as ${data.name}.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Drive save failed');
    } finally {
      setDriveBusy(false);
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
            <div className="relative bg-white rounded-md shadow-xl w-full max-w-md max-h-[min(90vh,560px)] overflow-y-auto p-5 pr-10">
              <OmPopupClose onClick={closeDialog} label="Close save as template" />
              <h3 id="om-save-template-title" className="text-sm font-bold text-mci-charcoal mb-1">
                {kind === 'WSP' ? 'Save Written Specs Template' : 'Save O&M Template'}
              </h3>
              <p className="text-[11px] text-gray-600 mb-3">
                Company templates live in <strong>Google Drive \u2192 Leviathan \u2192 Templates</strong>.
                Snapshot includes renamed titles, added/deleted sections, and body text.
                The next job gets its own cover number.
              </p>
              <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Name</label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-2"
                placeholder={kind === 'WSP' ? 'e.g. Endurance municipal' : 'e.g. WET MEGA RO MMF+UF+RO+PX+CIP'}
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
                  Download JSON
                </button>
                <button type="button" onClick={saveBrowserCopy} className={OM_CMD_BTN}>
                  This browser only
                </button>
                <button type="button" onClick={saveToDrive} disabled={driveBusy} className={OM_CMD_BTN}>
                  {driveBusy ? 'Saving to Drive\u2026' : 'Save to Google Drive'}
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
