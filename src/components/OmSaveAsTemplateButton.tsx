'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import {
  saveUserTemplate,
  type UserTemplateDivision,
} from '@/lib/om-user-templates';

function clickSaveDraft(): void {
  const buttons = Array.from(document.querySelectorAll('button'));
  const saveBtn = buttons.find((b) => {
    const t = (b.textContent || '').trim();
    return t === 'Save Draft' || t === 'Saving…';
  });
  if (saveBtn) saveBtn.click();
}

function readLiveDraft(): {
  projectType: string;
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
      fields: draft.fields || {},
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides || draft?.ctx?.sectionOverrides || {},
      mediaMap: draft.mediaMap || {},
    };
  } catch {
    return null;
  }
}

export function OmSaveAsTemplateButton() {
  const { data } = useSession();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [hint, setHint] = useState('');
  const [msg, setMsg] = useState('');

  const openDialog = () => {
    clickSaveDraft();
    window.setTimeout(() => setOpen(true), 500);
  };

  const save = () => {
    const email = (data?.user?.email || '').trim();
    if (!email) {
      setMsg('Sign in first.');
      return;
    }
    if (!name.trim()) {
      setMsg('Name the template.');
      return;
    }
    const live = readLiveDraft();
    if (!live) {
      setMsg('Save Draft first, then save as template.');
      return;
    }
    const division: UserTemplateDivision =
      live.projectType.toUpperCase() === 'TRT' ? 'TRT' : 'PS';
    const row = saveUserTemplate({
      name,
      hint,
      division,
      ownerEmail: email,
      fields: live.fields,
      customSections: live.customSections,
      sectionOverrides: live.sectionOverrides,
      mediaMap: live.mediaMap,
    });
    setMsg(`Saved “${row.name}” to your ${division} list.`);
    setName('');
    setHint('');
    window.setTimeout(() => {
      setOpen(false);
      setMsg('');
    }, 1400);
  };

  return (
    <>
      <button type="button" onClick={openDialog} className={OM_CMD_BTN}>
        Save as Template
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-md shadow-xl w-full max-w-md p-4">
            <h3 className="text-sm font-bold text-mci-charcoal mb-1">Save as Template</h3>
            <p className="text-[11px] text-gray-600 mb-3">
              Only your login sees this. Branding follows MCI–PS / MCI–TRT. Photos are not stored
              (same as Blank).
            </p>
            <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-2"
              placeholder="e.g. Caribbean turf go-by"
            />
            <label className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Hint</label>
            <input
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              className="w-full text-sm px-2.5 py-2 border border-mci-border rounded mb-3"
              placeholder="Optional one-line note"
            />
            {msg ? <p className="text-[11px] text-green-700 mb-2">{msg}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-gray-500 px-2">
                Cancel
              </button>
              <button type="button" onClick={save} className={OM_CMD_BTN}>
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
