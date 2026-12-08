'use client';

import { useState } from 'react';
import { OmCopyBookDialog, type CopyOutcome } from './OmCopyBookDialog';
import { COPY_OFFLINE_MESSAGE, copyServerError, normalizeCopyNumber } from '@/lib/om-copy-number';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { resetJobDetailsForCopy } from '@/lib/om-copy-reset';
import { requestSave } from '@/lib/om-open-book-save';
import { copyActionFor } from '@/lib/om-save-command';

type Props = {
  documentNumber: string;
};

function retargetLocal(prefix: string, from: string, to: string, ctx?: Record<string, unknown>) {
  const raw = localStorage.getItem(prefix + from);
  if (!raw) return;
  let next = raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      if (prefix === 'mci_om_draft_') {
        // Same reset as the server copy, so this browser copy cannot bring the old job's details back.
        next = JSON.stringify(resetJobDetailsForCopy(parsed, to, ctx));
      } else {
        parsed.documentNumber = to;
        if (parsed.ctx && typeof parsed.ctx === 'object') {
          const c = parsed.ctx as Record<string, unknown>;
          c.documentNumber = to;
          c.num = to;
          parsed.ctx = c;
        }
        next = JSON.stringify(parsed);
      }
    }
  } catch {
    
  }
  localStorage.setItem(prefix + to, next);
}

/** Copy to new number: the button below and the bar's File menu run this same action. */
export function useCopyBook(documentNumber: string) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const submit = async (typed: string, allowTextOnly: boolean): Promise<CopyOutcome> => {
    const to = normalizeCopyNumber(typed);
    setBusy(true);
    try {
      // The one save command; it copies the stored server book, so only a full save goes ahead.
      const action = copyActionFor(await requestSave());
      if (action.kind === 'stop') return { kind: 'error', message: action.message };
      if (action.kind === 'ask' && !allowTextOnly) return { kind: 'ask', question: action.question };
      let res: Response;
      try {
        res = await fetch('/api/drafts/copy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: documentNumber, to }),
        });
      } catch {
        return { kind: 'error', message: COPY_OFFLINE_MESSAGE };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { kind: 'error', message: copyServerError(res.status, data.error, documentNumber) };
      const next = String(data.to || to);
      try {
        const ctx =
          data.ctx && typeof data.ctx === 'object'
            ? (data.ctx as Record<string, unknown>)
            : {};
        retargetLocal('mci_om_draft_', documentNumber, next, { ...ctx, documentNumber: next, num: next });
        retargetLocal('mci_om_media_', documentNumber, next);
        localStorage.setItem(
          'mci_om_context',
          JSON.stringify({ ...ctx, documentNumber: next, num: next })
        );
        localStorage.setItem('mci_om_load_from_server', next);
      } catch {
        
      }
      setMsg('Copy made: ' + next);
      return { kind: 'done', to: next };
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <OmCopyBookDialog
      open={open}
      from={documentNumber}
      onClose={() => setOpen(false)}
      onSubmit={submit}
      onDone={(next) => window.setTimeout(() => (window.location.href = omBuilderHref(next)), 900)}
    />
  );

  return { busy, msg, failed: false, run: () => setOpen(true), dialog };
}

export function OmCopyBookButton({ documentNumber }: Props) {
  const { busy, msg, run: onClick, dialog } = useCopyBook(documentNumber);

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={() => void onClick()} disabled={busy}>
        {busy ? 'Copying…' : 'Copy to new number'}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[240px]">{msg}</span> : null}
      {dialog}
    </span>
  );
}
