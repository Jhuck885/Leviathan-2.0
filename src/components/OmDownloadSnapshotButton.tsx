'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { downloadOfficialSnapshot } from '@/lib/om-official-snapshot';

function clickSaveDraft(): void {
  const buttons = Array.from(document.querySelectorAll('button'));
  const saveBtn = buttons.find((b) => {
    const t = (b.textContent || '').trim();
    return t === 'Save Draft' || t === 'Saving…';
  });
  if (saveBtn) saveBtn.click();
}

export function OmDownloadSnapshotButton() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const onClick = () => {
    setBusy(true);
    setMsg('Saving to Drive, then snapshot…');
    clickSaveDraft();
    window.setTimeout(() => {
      setMsg(downloadOfficialSnapshot());
      setBusy(false);
    }, 900);
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={onClick} disabled={busy}>
        {busy ? 'Snapshot…' : 'Download official snapshot'}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[220px]">{msg}</span> : null}
    </span>
  );
}
