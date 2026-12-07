'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { closeOmSession } from '@/lib/om-open-session';
import { requestSave } from '@/lib/om-open-book-save';
import { closeActionFor, OM_REQUEST_LEAVE_EVENT } from '@/lib/om-save-command';

/** Save & Close and Close: the buttons below and the bar's File menu run these same actions. */
export function useSaveClose(opts: { dirty?: boolean } = {}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; failed: boolean } | null>(null);
  const dirty = opts.dirty;

  const onClick = async () => {
    // No edits this visit: leave without asking the server. `dirty === false` is that visit;
    // omitted (older callers) still saves.
    if (dirty === false) {
      closeOmSession();
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const action = closeActionFor(await requestSave());
      if (action.kind === 'close') closeOmSession();
      else if (action.kind === 'ask') {
        if (window.confirm(action.question)) closeOmSession();
      } else if (action.kind === 'stay') setMsg({ text: action.message, failed: action.failed });
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (dirty) {
      window.dispatchEvent(new CustomEvent(OM_REQUEST_LEAVE_EVENT, { detail: { href: '/dashboard' } }));
      return;
    }
    closeOmSession();
  };

  return { busy, msg, run: onClick, close };
}

/** Saves with the one save command and closes only when the save says so (see closeActionFor). Close leaves without saving. */
export function OmSaveCloseButton(props: { dirty?: boolean }) {
  const { busy, msg, run: onClick, close } = useSaveClose(props);

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={() => void onClick()} disabled={busy} className={OM_CMD_BTN}>
        Save & Close
      </button>
      <button type="button" onClick={close} disabled={busy} className={OM_CMD_BTN}>
        Close
      </button>
      {msg ? (
        <span role="status" className={`text-[10px] font-medium max-w-[280px] ${msg.failed ? 'text-red-700' : 'text-amber-700'}`}>
          {msg.text}
        </span>
      ) : null}
    </span>
  );
}
