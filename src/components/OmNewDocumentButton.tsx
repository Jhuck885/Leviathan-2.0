'use client';

import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { startBlankOmSession } from '@/lib/om-start-blank';

export function OmNewDocumentButton() {
  return (
    <button type="button" onClick={() => startBlankOmSession()} className={OM_CMD_BTN}>
      New Document
    </button>
  );
}
