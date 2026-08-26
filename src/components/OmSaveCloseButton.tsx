'use client';

import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { closeOmSession } from '@/lib/om-open-session';

export function OmSaveCloseButton() {
  const onClick = () => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const saveBtn = buttons.find((b) => {
      const t = (b.textContent || '').trim();
      return t === 'Save Draft' || t === 'Saving…';
    });
    if (saveBtn) saveBtn.click();
    window.setTimeout(() => closeOmSession(), 900);
  };

  return (
    <button type="button" onClick={onClick} className={OM_CMD_BTN}>
      Save & Close
    </button>
  );
}
