// @vitest-environment jsdom
// Every table header in the app, not just the O&M builder, is bold and centered with no sort or menu controls:
// the Saved Drafts list, the Register table and any other <th> in a component.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/components/OmCopyBookButton', () => ({ useCopyBook: () => ({ busy: false, msg: '', failed: false, run: () => {} }) }));
vi.mock('@/components/OmDownloadSnapshotButton', () => ({ useExportWorkingCopy: () => ({ busy: false, msg: '', run: () => {} }) }));
vi.mock('@/components/OmSaveCloseButton', () => ({ useSaveClose: () => ({ busy: false, msg: null, run: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));

import { DraftsList } from '@/components/DraftsList';
import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const N = 'MCI\u2013TRT-9999997\u2013E2E HDR\u2013PLANT\u2013OMM\u2013REV0.1';
const draft = {
  id: 'a', documentNumber: N, client: '9999997 Client', description: 'Pump', projectType: 'TRT', revision: '0.1',
  status: 'draft', updatedAt: '2026-10-27T13:00:00.000Z', createdBy: null, updatedBy: null, sizeBytes: 10,
};
const ROW = {
  id: 'row-9999997', documentNumber: 'MCI-TRT-9999997-E2E CLIENT-E2E DESC-OMM-REV0', baseKey: 'TRT|9999997|OMM', projectType: 'TRT',
  projectTypeName: 'Treatment', projectNumber: '9999997', client: 'E2E CLIENT', description: 'E2E DESC',
  category: 'om', docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionType: 'IFC',
  revisionLabel: 'Rev 0', status: 'Current', supersededBy: null, createdBy: null,
  createdAt: '2026-10-26T12:00:00.000Z', updatedAt: '2026-10-26T12:00:00.000Z',
};

async function headersOf(component: typeof DraftsList | typeof DocumentNumberGenerator, email: string | null) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).startsWith('/api/register')) return new Response(JSON.stringify({ entries: [ROW] }), { status: 200 });
    if (String(url).startsWith('/api/drafts')) return new Response(JSON.stringify({ drafts: [draft] }), { status: 200 });
    return new Response('{}', { status: 404 });
  }));
  localStorage.setItem('mci_doc_register_migrated_to_neon', '1');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(SessionEmailContext.Provider, { value: email }, createElement(component))));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const ths = [...host.querySelectorAll('th')].map((th) => ({
    text: (th.textContent || '').trim(),
    cls: th.className,
    tone: `${th.closest('tr')?.className || ''} ${th.className}`,
    controls: [...th.querySelectorAll('button, select, [role="button"], input:not([type="checkbox"])')].length,
    boxes: [...th.querySelectorAll('input[type="checkbox"]')].map((b) => b.getAttribute('aria-label')),
    sort: th.getAttribute('aria-sort'),
  }));
  await act(async () => root.unmount());
  host.remove();
  return ths;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('app table headers are bold and centered with no controls', () => {
  it.each([
    ['Saved Drafts list', DraftsList, ['Document', 'Client / Description', 'Size', 'Updated', 'Actions']],
    ['Register table', DocumentNumberGenerator, ['#', 'Document Number', 'Status', 'Client', 'Description', 'Type']],
  ] as const)('%s, owner and non-owner', async (_name, component, labels) => {
    for (const email of [OWNER_EMAIL, 'writer@motorcontrols.com', null]) {
      const ths = await headersOf(component, email);
      for (const l of labels) expect(ths.map((t) => t.text), `${email}`).toContain(l);
      for (const t of ths) {
        expect(t.cls, `${email} ${t.text}`).toMatch(/\bfont-bold\b/);
        expect(t.cls, `${email} ${t.text}`).toMatch(/\btext-center\b/);
        expect(t.cls, `${email} ${t.text}`).not.toMatch(/\btext-(left|right)\b|font-(semibold|medium|normal)/);
        expect(t.controls, `${email} ${t.text}`).toBe(0);
        expect(t.sort).toBeNull();
        // Header text uses the muted #4A4A4A token (about 8.9:1 on white), not light grey.
        if (t.text) {
          expect(t.tone, `${email} ${t.text}`).toMatch(/\btext-mci-grey\b/);
          expect(t.tone, `${email} ${t.text}`).not.toMatch(/\btext-gray-(300|400|500)\b/);
        }
      }
      // The only control a header may hold: the owner's select-all box on the drafts list.
      const boxes = ths.flatMap((t) => t.boxes);
      expect(boxes).toEqual(component === DraftsList && email === OWNER_EMAIL ? ['Select all drafts'] : []);
    }
  });

  it('every <th> written in a component or page is bold and centered', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) { if (f !== '__tests__') walk(p); } else if (p.endsWith('.tsx')) files.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    const found: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/<th\b[^>]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        const cls = m[1] ?? m[2] ?? '';
        found.push(f);
        expect(cls, `${f}: ${cls}`).toMatch(/\bfont-bold\b/);
        expect(cls, `${f}: ${cls}`).toMatch(/\btext-center\b/);
        expect(cls, `${f}: ${cls}`).not.toMatch(/\btext-(left|right)\b/);
      }
      for (const m of src.matchAll(/<th\b(?![^>]*className)[^>]*>/g)) throw new Error(`${f}: <th> without a class: ${m[0]}`);
    }
    expect(new Set(found.map((f) => f.split('/').slice(-2).join('/')))).toEqual(
      new Set(['components/DraftsList.tsx', 'components/DocumentNumberGenerator.tsx', 'components/OmTocPanel.tsx', 'components/SectionMediaControls.tsx', 'errors/page.tsx'])
    );
  });
});
