'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { resetJobDetailsForCopy } from '@/lib/om-copy-reset';
import { requestSave } from '@/lib/om-open-book-save';
import { copyActionFor } from '@/lib/om-save-command';
import { uiDocNumber } from '@/lib/om-unnumbered';

type Props = {
  documentNumber: string;
};

function suggestCopyNumber(from: string): string {
  const parts = from.split(/[\u2013\u2014]/);
  if (parts.length < 4 || parts[0].toUpperCase() !== 'MCI') return '';
  parts[1] = parts[1].replace(/^((?:PS|CP|TRT|FB|ENG)-).+$/i, '$1TEMPLATE');
  return parts.join('\u2013');
}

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
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);

  const onClick = async () => {
    const suggested = suggestCopyNumber(documentNumber);
    const to = window.prompt(
      'New document number for the copy. ' + uiDocNumber(documentNumber) + ' stays Current and is not renamed. The new number is added to the register as Current with the copy.',
      suggested
    );
    if (!to || !to.trim() || to.trim() === documentNumber) return;
    setBusy(true);
    setFailed(false);
    setMsg('Saving this book, then copying…');
    // The one save command; it copies the stored server book, so only a full save goes ahead.
    const action = copyActionFor(await requestSave());
    if (action.kind === 'stop' || (action.kind === 'ask' && !window.confirm(action.question))) {
      setBusy(false);
      setMsg(action.kind === 'stop' ? action.message : 'No copy was made.');
      return;
    }
    try {
      const res = await fetch('/api/drafts/copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: documentNumber, to: to.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBusy(false);
        setFailed(true);
        setMsg(data.error || 'Could not copy the book.');
        return;
      }
      const next = String(data.to || to.trim());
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
      window.location.href = omBuilderHref(next);
    } catch {
      setBusy(false);
      setFailed(true);
      setMsg('Could not reach the server.');
    }
  };

  return { busy, msg, failed, run: onClick };
}

export function OmCopyBookButton({ documentNumber }: Props) {
  const { busy, msg, run: onClick } = useCopyBook(documentNumber);

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={() => void onClick()} disabled={busy}>
        {busy ? 'Copying…' : 'Copy to new number'}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[240px]">{msg}</span> : null}
    </span>
  );
}
