// @vitest-environment jsdom
// One unnumbered book is shown on screen as "WET RO - Master". Display only: the stored key, the
// print number and the PDF file name stay as they were, and other unnumbered Masters keep their label.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/components/OmCopyBookButton', () => ({
  useCopyBook: () => ({ busy: false, msg: '', failed: false, run: () => {} }),
}));
vi.mock('@/components/OmDownloadSnapshotButton', () => ({ useExportWorkingCopy: () => ({ busy: false, msg: '', run: () => {} }) }));
vi.mock('@/components/OmSaveCloseButton', () => ({ useSaveClose: () => ({ busy: false, msg: null, run: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';
import { DraftsList } from '@/components/DraftsList';
import { DocumentContextBar, type DocCtx } from '@/components/DocumentContextBar';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';
import {
  displayDocNumber,
  draftDeletePrompt,
  uiDocNumber,
  unnumberedDisplayName,
  unnumberedLabel,
  UNNUMBERED_DISPLAY_NAMES,
} from '@/lib/om-unnumbered';
import { printFilename } from '@/lib/om-page-layout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WET_RO_MASTER = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';
// The other two unnumbered Masters keep "Unnumbered (Master)".
const OTHER_MASTERS = ['UNNUMBERED-9jrxuhyeqzem1t27rvt7', 'UNNUMBERED-qk7kvd2dgu985n9g9te1'];
// A 9999997 stand-in saved like the WET RO master (PS, blank template, Master) under its own key.
const FAKE_9999997 = 'UNNUMBERED-9999997fakemaster000';
const NAME = 'WET RO - Master';

describe('display name', () => {
  it('names only the WET RO master', () => {
    expect(Object.keys(UNNUMBERED_DISPLAY_NAMES)).toEqual([WET_RO_MASTER]);
    expect(unnumberedDisplayName(WET_RO_MASTER)).toBe(NAME);
    expect(unnumberedDisplayName(` ${WET_RO_MASTER} `)).toBe(NAME);
    for (const n of [...OTHER_MASTERS, FAKE_9999997, 'MCI-PS-9999997-OMM-REV0', '', null, undefined, 'constructor', 'toString']) {
      expect(unnumberedDisplayName(n)).toBeNull();
    }
  });

  it('labels the master, and leaves other Masters and the 9999997 copy as they were', () => {
    expect(unnumberedLabel({ documentNumber: WET_RO_MASTER, manualStatus: 'Master' })).toBe(NAME);
    expect(unnumberedLabel({ documentNumber: WET_RO_MASTER })).toBe(NAME);
    for (const n of OTHER_MASTERS) expect(unnumberedLabel({ documentNumber: n, manualStatus: 'Master' })).toBe('Unnumbered (Master)');
    expect(unnumberedLabel({ documentNumber: FAKE_9999997, manualStatus: 'Master' })).toBe('Unnumbered (Master)');
    expect(unnumberedLabel({ documentNumber: FAKE_9999997 })).toBe('Unnumbered (Working)');
  });

  it('shows the name in the header number and prompts; others stay UNNUMBERED or their number', () => {
    expect(uiDocNumber(WET_RO_MASTER)).toBe(NAME);
    for (const n of OTHER_MASTERS) expect(uiDocNumber(n)).toBe('UNNUMBERED');
    expect(uiDocNumber(FAKE_9999997)).toBe('UNNUMBERED');
    expect(uiDocNumber('MCI-PS-9999997-OMM-REV0')).toBe('MCI-PS-9999997-OMM-REV0');
  });

  it('names the book in the delete prompt only for the master', () => {
    const master = draftDeletePrompt({ documentNumber: WET_RO_MASTER, projectType: 'PS', manualStatus: 'Master', updatedAt: '2026-10-27T13:50:13Z' });
    expect(master).toContain('Delete this Master?');
    expect(master).toContain(`Everyone loses ${NAME} as a template`);
    const other = draftDeletePrompt({ documentNumber: OTHER_MASTERS[1], projectType: 'PS', manualStatus: 'Master', updatedAt: '2026-10-27T13:50:13Z' });
    expect(other).toContain('Delete this Master?');
    expect(other).not.toContain('Everyone loses');
  });

  it('does not change the printed number or the PDF file name', () => {
    expect(displayDocNumber(WET_RO_MASTER)).toBe('');
    expect(printFilename(WET_RO_MASTER)).toBe('OM-Unnumbered.pdf');
    expect(printFilename(FAKE_9999997)).toBe('OM-Unnumbered.pdf');
  });
});

describe('screens', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;
  const mount = async (el: ReturnType<typeof createElement>) => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(el));
    return host;
  };
  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('Saved Drafts list: the master row reads "WET RO - Master", other Masters unchanged', async () => {
    const row = (id: string, documentNumber: string) => ({
      id, documentNumber, client: '', description: '', projectType: 'PS', revision: '', status: 'draft', manualStatus: 'Master',
      updatedAt: '2026-10-27T13:50:13.232Z', createdBy: null, updatedBy: null, sizeBytes: 1041715,
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      drafts: [row('m', WET_RO_MASTER), row('o1', OTHER_MASTERS[0]), row('o2', OTHER_MASTERS[1]), row('f', FAKE_9999997)],
    }), { status: 200 })));
    // Select boxes render only for the owner (main bf8c342), so the list is mounted as the owner.
    const h = await mount(createElement(SessionEmailContext.Provider, { value: OWNER_EMAIL }, createElement(DraftsList)));
    const rows = [...h.querySelectorAll('tbody tr')].map((r) => r.textContent || '');
    expect(rows.filter((t) => t.includes(NAME))).toHaveLength(1);
    expect(rows.filter((t) => t.includes('PS Master (unnamed)'))).toHaveLength(3);
    expect(h.textContent).not.toContain(WET_RO_MASTER);
    const boxes = [...h.querySelectorAll('tbody input[type="checkbox"]')].map((el) => el.getAttribute('aria-label') || '');
    expect(boxes.filter((l) => l.includes(NAME))).toHaveLength(1);
    const masterBox = boxes.find((l) => l.includes(NAME))!;
    expect(masterBox.startsWith(`Select ${NAME}, `)).toBe(true);
    expect(masterBox).not.toContain('UNNUMBERED');
    // Checkbox aria still uses unnumberedLabel / display name for the placeholder key.
    expect(boxes.filter((l) => l.includes('Unnumbered (Master)'))).toHaveLength(3);
    expect(boxes.filter((l) => l.includes(NAME))).toHaveLength(1);
  });

  it('builder header strip shows the name for the master and UNNUMBERED for the 9999997 copy', async () => {
    const strip = (documentNumber: string) =>
      createElement(OmBuilderToolsSlot, {
        fixed: [], fields: {}, customSections: {}, sectionOverrides: {} as never, sectionGroups: [], extraMajors: [],
        documentNumber, docName: '', setOpenMajors: () => {}, setOpenSubs: () => {},
      });
    let h = await mount(strip(WET_RO_MASTER));
    expect(h.querySelector('#om-doc-strip span.font-mono')?.textContent).toBe(NAME);
    expect(h.textContent).not.toContain(WET_RO_MASTER);
    await act(async () => root!.unmount());
    h.remove();
    h = await mount(strip(FAKE_9999997));
    expect(h.querySelector('#om-doc-strip span.font-mono')?.textContent).toBe('UNNUMBERED');
  });

  it('document bar shows the name in place of "Unnumbered" and keeps the Master label', async () => {
    const ctx = (documentNumber: string): DocCtx => ({
      documentNumber, projectType: 'PS', projectNumber: '', client: '', description: '',
      docType: 'OMM', docTypeName: 'O&M Manual', revision: '', revisionLabel: '', manualStatus: 'Master',
    });
    const bar = (documentNumber: string) =>
      createElement(SessionEmailContext.Provider, { value: null }, createElement(DocumentContextBar, { ctx: ctx(documentNumber), onCtxChange: vi.fn() }));
    let h = await mount(bar(WET_RO_MASTER));
    expect(h.textContent).toContain(NAME);
    const label = h.querySelector('[data-manual-label]');
    expect(label).not.toBeNull();
    expect(label!.getAttribute('data-manual-label') || label!.textContent).toMatch(/Master/);
    await act(async () => root!.unmount());
    h.remove();
    h = await mount(bar(FAKE_9999997));
    expect(h.textContent).not.toContain(NAME);
    expect(h.textContent).toMatch(/Master \(unnamed\)|Unnumbered/);
  });
});
