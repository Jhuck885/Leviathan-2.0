'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { projectTypeFromDocumentNumber } from '@/lib/om-cover-panel-brand';
import { isWspDocType } from '@/lib/om-template-wsp';
import {
  publishUserTemplate,
  saveUserTemplate,
  type UserTemplateDivision,
} from '@/lib/om-user-templates';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { MediaMap } from '@/lib/om-media';

type Props = {
  documentNumber: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: SectionOverrides;
  mediaMap?: MediaMap;
};

function saveOpenBook(): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) resolve(false);
    }, 15000);
    window.dispatchEvent(
      new CustomEvent('mci-om-save-draft-now', {
        detail: {
          done: (ok: boolean) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            resolve(!!ok);
          },
        },
      })
    );
  });
}

export function OmSaveAsTemplateButton({
  documentNumber,
  fields,
  customSections,
  sectionOverrides,
  mediaMap,
}: Props) {
  const { data } = useSession();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const onClick = async () => {
    const email = data?.user?.email || '';
    if (!email) {
      setMsg('Sign in first.');
      return;
    }
    const name = window.prompt(
      'Name this template. ' + documentNumber + ' stays the customer book. It is not renamed.',
      'WET O&M full template'
    );
    if (!name || !name.trim()) return;
    setBusy(true);
    setMsg('Saving the customer book first…');
    const saved = await saveOpenBook();
    if (!saved) {
      setBusy(false);
      setMsg('The customer book did not save. No template was made.');
      return;
    }
    let stored: Record<string, unknown> = {};
    try {
      stored = JSON.parse(localStorage.getItem('mci_om_context') || '{}') as Record<string, unknown>;
    } catch {
      stored = {};
    }
    const type = (
      projectTypeFromDocumentNumber(documentNumber) ||
      String(stored.projectType || 'TRT')
    ).toUpperCase();
    const division: UserTemplateDivision = type === 'PS' || type === 'CP' || type === 'TRT' ? type : 'TRT';
    const kind = isWspDocType(String(stored.docType || '')) ? 'WSP' : 'OMM';
    const base =
      kind === 'WSP'
        ? String(stored.wspTemplateId || '')
        : division === 'TRT'
          ? String(stored.wetTemplateId || '')
          : String(stored.psTemplateId || '');
    try {
      const row = saveUserTemplate({
        name: name.trim(),
        hint: 'Copied from ' + documentNumber + '. Issue it onto a new document number.',
        division,
        kind,
        ownerEmail: email,
        baseTemplateId: base,
        fields,
        customSections,
        sectionOverrides,
        mediaMap,
      });
      await publishUserTemplate(row);
      setMsg('Template saved. This number was not changed. Issue a new number and pick it under My templates.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Template was not stored.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={() => void onClick()} disabled={busy}>
        {busy ? 'Template…' : 'Save as template'}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[240px]">{msg}</span> : null}
    </span>
  );
}
