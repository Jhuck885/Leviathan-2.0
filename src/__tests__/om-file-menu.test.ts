// @vitest-environment jsdom
// The builder's File menu (document strip, stopgap before the ribbon): every item runs the same handler
// the loose bottom-bar button ran on main, and the menu follows the menu-button keyboard pattern.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const calls: string[] = [];
const busy = { copy: false, export: false, close: false };
vi.mock('@/components/OmCopyBookButton', () => ({
  useCopyBook: (n: string) => ({ busy: busy.copy, msg: '', failed: false, run: () => calls.push(`copy:${n}`) }),
}));
vi.mock('@/components/OmDownloadSnapshotButton', () => ({
  useExportWorkingCopy: () => ({ busy: busy.export, msg: '', run: () => calls.push('export') }),
}));
vi.mock('@/components/OmSaveCloseButton', () => ({
  useSaveClose: () => ({ busy: busy.close, msg: null, run: () => calls.push('saveClose'), close: () => calls.push('close') }),
}));
// The pane flag is a code constant (on); flag.on switches it for the flag-off case.
const flag = vi.hoisted(() => ({ on: true }));
vi.mock('@/lib/om-nav-pane', async (orig) => {
  const m = await orig<typeof import('@/lib/om-nav-pane')>();
  return {
    ...m,
    get OM_NAV_PANE_ENABLED() {
      return flag.on;
    },
  };
});
vi.mock('@/lib/om-start-blank', () => ({ startBlankOmSession: () => calls.push('blank') }));

import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';
import { NAV_TOGGLE_ID } from '@/lib/om-nav-pane-state';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

const ORDER = [
  'Save draft',
  'Save & close',
  'Close',
  'Preview document',
  'Generate PDF',
  'Spell check',
  'Copy to new number…',
  'Export working copy (.json)',
  'Blank document…',
];

async function render(extra: Record<string, unknown> = {}) {
  const { email, docCtx, ...rest } = extra as {
    email?: string | null;
    docCtx?: Record<string, unknown>;
  } & Record<string, unknown>;
  const slot = createElement(OmBuilderToolsSlot, {
    fixed: [],
    fields: {},
    customSections: {},
    sectionOverrides: {} as never,
    sectionGroups: [],
    extraMajors: [],
    documentNumber: 'MCI-TRT-9999997-TEST-OMM-REV0',
    docName: 'Test client',
    setOpenMajors: () => {},
    setOpenSubs: () => {},
    onPreview: () => calls.push('preview'),
    onGeneratePdf: () => calls.push('pdf'),
    onSaveDraft: () => calls.push('saveDraft'),
    docCtx: docCtx ?? { projectType: 'TRT', manualStatus: 'Current' },
    ...rest,
  });
  await act(async () => {
    root.render(
      createElement(SessionEmailContext.Provider, { value: email === undefined ? null : email }, slot)
    );
  });
}

const ORDER_OWNER = [
  'Save draft',
  'Save & close',
  'Close',
  'Preview document',
  'Generate PDF',
  'Spell check',
  'Copy to new number…',
  'Export working copy (.json)',
  'Save copy as Master…',
  'Blank document…',
];
const trigger = () => host.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;
const menu = () => document.querySelector('[role="menu"]') as HTMLDivElement | null;
const items = () => [...(menu()?.querySelectorAll<HTMLButtonElement>('[role="menuitem"],[role="menuitemcheckbox"]') || [])];
const label = (b: Element | null) => (b?.firstElementChild && b.querySelector('.flex-1') ? b.querySelector('.flex-1')!.textContent : b?.textContent)?.trim();
const focused = () => label(document.activeElement);
const key = async (target: Element, k: string) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  calls.length = 0;
  Object.assign(busy, { copy: false, export: false, close: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

describe('File menu items', () => {
  it('lists the spec order, with Blank document last and red, and a Save shortcut hint', async () => {
    await render();
    await act(async () => trigger().click());
    expect(items().map(label)).toEqual(ORDER);
    expect(menu()!.querySelectorAll('[role="separator"]')).toHaveLength(4);
    expect(items()[8].className).toContain('text-[#C41230]');
    expect(items()[0].textContent).toMatch(/Ctrl\+S|⌘S/);
  });

  it('each item runs the same handler the bottom-bar button ran', async () => {
    const spell: unknown[] = [];
    const onTool = (e: Event) => spell.push((e as CustomEvent).detail);
    window.addEventListener('om-open-doc-tool', onTool);
    await render();
    for (let i = 0; i < ORDER.length; i++) {
      await act(async () => trigger().click());
      await act(async () => items()[i].click());
      expect(menu()).toBeNull();
    }
    window.removeEventListener('om-open-doc-tool', onTool);
    expect(calls).toEqual(['saveDraft', 'saveClose', 'close', 'preview', 'pdf', 'copy:MCI-TRT-9999997-TEST-OMM-REV0', 'export', 'blank']);
    expect(spell).toEqual(['spell-toggle']);
  });

  it('busy: the trigger shows the running action and is disabled; Save draft never locks it', async () => {
    await render({ saveBusy: true });
    expect(trigger().getAttribute('aria-disabled')).toBeNull();
    busy.copy = true;
    await render();
    expect(trigger().getAttribute('aria-disabled')).toBe('true');
    expect(trigger().textContent).toBe('File');
    expect(trigger().getAttribute('aria-busy')).toBe('true');
    expect(trigger().querySelector('[data-busy-spinner]')?.getAttribute('class')).toContain('motion-reduce:animate-none');
    const lines = [...host.querySelectorAll('[aria-live="polite"]')].map((e) => e.textContent);
    expect(lines).toContain('Copying…');
    await act(async () => trigger().click());
    expect(menu()).toBeNull();
    await key(trigger(), 'ArrowDown');
    expect(menu()).toBeNull();
    busy.copy = false;
    await render({ pdfBusy: true });
    expect(trigger().getAttribute('aria-disabled')).toBe('true');
    expect([...host.querySelectorAll('[aria-live="polite"]')].map((e) => e.textContent)).toContain('Generating PDF…');
    await render({ pdfBusy: false });
    expect(trigger().getAttribute('aria-busy')).toBeNull();
    expect(trigger().querySelector('[data-busy-spinner]')).toBeNull();
    expect(trigger().querySelector('svg')).not.toBeNull();
  });

  it('busy keeps keyboard focus on the trigger (aria-disabled, not disabled)', async () => {
    await render();
    trigger().focus();
    busy.copy = true;
    await render();
    expect(trigger().disabled).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it('Spell check toggles, and the menu item shows its state', async () => {
    await render();
    const spellItem = () => items().find((b) => b.textContent?.includes('Spell check'))!;
    await act(async () => trigger().click());
    expect(spellItem().getAttribute('role')).toBe('menuitemcheckbox');
    expect(spellItem().getAttribute('aria-checked')).toBe('false');
    await act(async () => spellItem().click());
    expect(document.body.textContent).toContain('Titles and body across the whole book');
    await act(async () => trigger().click());
    expect(spellItem().getAttribute('aria-checked')).toBe('true');
    await act(async () => spellItem().click());
    expect(document.body.textContent).not.toContain('Titles and body across the whole book');
    await act(async () => trigger().click());
    expect(spellItem().getAttribute('aria-checked')).toBe('false');
  });

  it('the trigger is named File at every width, at rest and busy (one visible label, nothing width-gated)', async () => {
    for (const b of [false, true]) {
      busy.copy = b;
      await render();
      const t = trigger();
      expect(t.getAttribute('aria-label')).toBeNull();
      const named = [...t.querySelectorAll('span')].filter((sp) => sp.children.length === 0 && sp.textContent === 'File');
      expect(named).toHaveLength(1);
      for (let el: Element | null = named[0]; el && el !== t; el = el.parentElement) {
        expect(el.getAttribute('aria-hidden')).toBeNull();
        expect(el.className).not.toMatch(/(^| )(hidden|md:hidden|sm:hidden|invisible)( |$)/);
      }
      expect(t.textContent).toBe('File');
    }
  });

  it('the status line under the strip collapses when empty but stays a live region', async () => {
    busy.copy = false;
    await render({ draftStatus: '' });
    const line = host.querySelector('#om-doc-strip > div[aria-live="polite"]') as HTMLElement;
    // Collapsed visually, but never display:none, so the live region still announces busy text.
    expect(line.className).toContain('sr-only');
    expect(line.className).not.toMatch(/(^| )hidden( |$)/);
    expect(line.textContent).toBe('');
    await render({ draftStatus: 'Draft saved' });
    expect(line.textContent).toBe('Draft saved');
    expect(line.className).toContain('line-clamp-2');
    expect(line.className).not.toContain('sr-only');
  });
});

describe('File menu keyboard', () => {
  it('ArrowDown opens at the first item, ArrowUp at the last; aria-controls names the menu', async () => {
    await render();
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    expect(focused()).toBe('Save draft');
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(trigger().getAttribute('aria-controls')).toBe(menu()!.id);
    await key(menu()!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    await key(trigger(), 'ArrowUp');
    expect(focused()).toBe('Blank document…');
  });

  it('Up/Down wrap, Home/End jump, Tab closes', async () => {
    await render();
    await act(async () => trigger().click());
    expect(focused()).toBe('Save draft');
    await key(menu()!, 'ArrowUp');
    expect(focused()).toBe('Blank document…');
    await key(menu()!, 'ArrowDown');
    expect(focused()).toBe('Save draft');
    await key(menu()!, 'End');
    expect(focused()).toBe('Blank document…');
    await key(menu()!, 'Home');
    expect(focused()).toBe('Save draft');
    await key(menu()!, 'Tab');
    expect(menu()).toBeNull();
  });
});


describe('Save copy as Master File menu (owner-only)', () => {
  it('hides the item for non-owners and when unsigned', async () => {
    await render({ email: null });
    await act(async () => trigger().click());
    expect(items().map(label)).toEqual(ORDER);
    expect(items().map(label)).not.toContain('Save copy as Master…');
    await key(menu()!, 'Escape');

    await render({ email: 'mwwriter@motorcontrols.com' });
    await act(async () => trigger().click());
    expect(items().map(label)).toEqual(ORDER);
    expect(items().map(label)).not.toContain('Save copy as Master…');
  });

  it('shows the item for the owner on a numbered document, after Export and before Blank', async () => {
    await render({ email: OWNER_EMAIL, docCtx: { projectType: 'FB', manualStatus: 'Current' } });
    await act(async () => trigger().click());
    expect(items().map(label)).toEqual(ORDER_OWNER);
    expect(items()[9].className).toContain('text-[#C41230]'); // Blank still last and red
  });

  it('hides the item on Working and Master books even for the owner', async () => {
    await render({
      email: OWNER_EMAIL,
      documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa',
      docCtx: { manualStatus: 'Working', projectType: 'FB' },
    });
    await act(async () => trigger().click());
    expect(items().map(label)).not.toContain('Save copy as Master…');

    await render({
      email: OWNER_EMAIL,
      documentNumber: 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb',
      docCtx: { manualStatus: 'Master', projectType: 'FB', masterName: 'X' },
    });
    await act(async () => trigger().click());
    expect(items().map(label)).not.toContain('Save copy as Master…');
  });

  it('opens the name dialog when the owner chooses the item', async () => {
    await render({ email: OWNER_EMAIL, docCtx: { projectType: 'FB', manualStatus: 'Current' } });
    await act(async () => trigger().click());
    const item = items().find((b) => label(b) === 'Save copy as Master…')!;
    await act(async () => item.click());
    expect(menu()).toBeNull();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toMatch(/Save copy as Master/);
    const nameInput = document.getElementById('save-copy-master-name') as HTMLInputElement;
    expect(nameInput.value).toBe('Test client Master');
    const div = document.getElementById('save-copy-master-division') as HTMLSelectElement;
    expect(div.value).toBe('FB');
  });
});

describe('navigation pane flag (#94 merged)', () => {
  afterEach(() => {
    localStorage.clear();
    flag.on = true;
  });
  const stripButtons = () =>
    [...host.querySelectorAll<HTMLButtonElement>('#om-doc-strip button')].map((b) => b.getAttribute('aria-label') || b.textContent?.trim());

  it('flag off: no pane toggle; the magnifier, Ctrl+F and openOmDocTool search work as before', async () => {
    flag.on = false;
    await render();
    expect(host.querySelector('#' + NAV_TOGGLE_ID)).toBeNull();
    expect(stripButtons()[0]).toBe('File');
    expect(host.querySelector('button[aria-label="Search document"]')).not.toBeNull();
    await key(document.body, 'f'); // plain f does nothing
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(host.querySelector('#om-document-search')).not.toBeNull();
  });

  it('flag on: the pane toggle sits left of File, the magnifier is gone, and search events are left to the pane', async () => {
    await render();
    const btns = stripButtons();
    expect(btns[0]).toBe('Navigation pane');
    expect(btns[1]).toBe('File');
    expect(host.querySelector('button[aria-label="Search document"]')).toBeNull();
    const ev = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      window.dispatchEvent(ev);
      window.dispatchEvent(new CustomEvent('om-open-doc-tool', { detail: 'search' }));
    });
    expect(host.querySelector('#om-document-search')).toBeNull();
    // Spell check still toggles from the File menu with the pane on.
    await act(async () => {
      window.dispatchEvent(new CustomEvent('om-open-doc-tool', { detail: 'spell-toggle' }));
    });
    expect(host.textContent).toMatch(/spell/i);
  });
});
