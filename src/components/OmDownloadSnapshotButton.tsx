'use client';

import { useState } from 'react';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { downloadOfficialSnapshot } from '@/lib/om-official-snapshot';

export function OmDownloadSnapshotButton() {
  const [msg, setMsg] = useState('');
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={OM_CMD_BTN}
        onClick={() => setMsg(downloadOfficialSnapshot())}
      >
        Download official snapshot
      </button>
      {msg ? <span className="text-[10px] text-green-800 max-w-[220px]">{msg}</span> : null}
    </span>
  );
}
