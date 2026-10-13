'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { downloadOfficialSnapshot, OM_SNAPSHOT_EVENT, type LiveCartaDraft } from '@/lib/om-official-snapshot';

export function OmDownloadSnapshotButton() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const onClick = () => {
    setBusy(true);
    setMsg('Reading the saved book…');
    const detail: { draft?: LiveCartaDraft | null } = {};
    window.dispatchEvent(new CustomEvent(OM_SNAPSHOT_EVENT, { detail }));
    void downloadOfficialSnapshot(detail.draft).then((msg) => {
      setMsg(msg);
      setBusy(false);
    });
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={OM_CMD_BTN} onClick={onClick} disabled={busy}>
        {busy ? 'Snapshot…' : 'Download official snapshot'}
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[280px]">{msg}</span> : null}
    </span>
  );
}