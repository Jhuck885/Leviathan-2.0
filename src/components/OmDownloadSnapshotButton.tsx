'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import {
  downloadOfficialSnapshot,
  EXPORT_WORKING_COPY_LABEL,
  EXPORT_WORKING_COPY_TITLE,
  readOpenBuilderDraft,
} from '@/lib/om-official-snapshot';

/** Export working copy: the button below and the bar's File menu run this same action. */
export function useExportWorkingCopy() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const onClick = () => {
    setBusy(true);
    setMsg('Reading the open book…');
    void downloadOfficialSnapshot(readOpenBuilderDraft()).then((msg) => {
      setMsg(msg);
      setBusy(false);
    });
  };

  return { busy, msg, run: onClick };
}

export function OmDownloadSnapshotButton() {
  const { busy, msg, run: onClick } = useExportWorkingCopy();

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={onClick} disabled={busy} title={EXPORT_WORKING_COPY_TITLE}>
        {busy ? 'Exporting…' : EXPORT_WORKING_COPY_LABEL}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[280px]">{msg}</span> : null}
    </span>
  );
}
