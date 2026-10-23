'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { closeOmSession } from '@/lib/om-open-session';
import { requestSave } from '@/lib/om-open-book-save';
import { closeActionFor } from '@/lib/om-save-command';

/** Save & Close: the button below and the bar's File menu run this same action. */
export function useSaveClose() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; failed: boolean } | null>(null);

  const onClick = async () => {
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

  return { busy, msg, run: onClick };
}

/** Saves with the one save command and closes only when the save says so (see closeActionFor). */
export function OmSaveCloseButton() {
  const { busy, msg, run: onClick } = useSaveClose();

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={() => void onClick()} disabled={busy} className={OM_CMD_BTN}>
        Save & Close
      </button>
      {msg ? (
        <span role="status" className={`text-[10px] font-medium max-w-[280px] ${msg.failed ? 'text-red-700' : 'text-amber-700'}`}>
          {msg.text}
        </span>
      ) : null}
    </span>
  );
}
