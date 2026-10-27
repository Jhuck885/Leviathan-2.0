// @vitest-environment jsdom
// The dashboard shows Delete (per book and bulk, with the select boxes) only to the owner.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('@/components/OmCopyBookButton', () => ({ useCopyBook: () => ({ busy: false, msg: '', failed: false, run: () => {} }) }));
vi.mock('@/components/OmDownloadSnapshotButton', () => ({ useExportWorkingCopy: () => ({ busy: false, msg: '', run: () => {} }) }));
vi.mock('@/components/OmSaveCloseButton', () => ({ useSaveClose: () => ({ busy: false, msg: null, run: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

import { DraftsList } from '@/components/DraftsList';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';

const N = 'MCI\u2013TRT-9999997\u2013E2E DELREG\u2013PLANT\u2013OMM\u2013REV0.1';
const draft = {
  id: 'a', documentNumber: N, client: '9999997 Client', description: 'Pump', projectType: 'TRT', revision: '0.1',
  status: 'draft', updatedAt: '2026-10-27T13:00:00.000Z', createdBy: null, updatedBy: null, sizeBytes: 10,
};

async function renderAs(email: string | null) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ drafts: [draft] }), { status: 200 })));
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(SessionEmailContext.Provider, { value: email }, createElement(DraftsList))));
  const buttons = [...host.querySelectorAll('button')].map((b) => (b.textContent || '').trim());
  const boxes = host.querySelectorAll('input[type="checkbox"]').length;
  await act(async () => root.unmount());
  return { deletes: buttons.filter((t) => t.startsWith('Delete')).length, boxes, text: host.textContent };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('drafts list Delete controls', () => {
  it('are shown to the owner', async () => {
    const r = await renderAs(OWNER_EMAIL);
    expect(r.deletes).toBeGreaterThan(0);
    expect(r.boxes).toBeGreaterThan(0);
  });

  it('are hidden from anyone else and when the email is unknown', async () => {
    for (const email of ['writer@motorcontrols.com', null]) {
      const r = await renderAs(email);
      expect(r.deletes).toBe(0);
      expect(r.boxes).toBe(0);
    }
  });
});
