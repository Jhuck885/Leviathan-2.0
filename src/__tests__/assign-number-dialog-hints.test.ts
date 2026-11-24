// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const lookup = vi.hoisted(() => ({ fn: vi.fn(async (_n: string, _s?: AbortSignal) => null as string | null) }));
vi.mock('@/lib/register-api', () => ({ findCloseRegisterNumber: (n: string, s?: AbortSignal) => lookup.fn(n, s) }));

import { RenameDocumentDialog } from '@/components/RenameDocumentDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNNUMBERED = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
const TYPED_NUMBER = 'MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1';
const FIXED = 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1';

let root: Root;
let host: HTMLDivElement;
const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
const saveRequests: Event[] = [];
const onSave = (e: Event) => {
  e.preventDefault();
  saveRequests.push(e);
  (e as CustomEvent<{ done?: (ok: boolean) => void }>).detail?.done?.(true);
};
const onRenamed = vi.fn();

const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;
const field = () => host.querySelector('input[type=text]') as HTMLInputElement;
const errorText = () => host.querySelector('#rename-doc-error')?.textContent?.trim() || '';

async function render(from: string, initialCtx: Record<string, unknown>) {
  await act(async () => {
    root.render(createElement(RenameDocumentDialog, { open: true, from, initialCtx, onRenamed, onClose: vi.fn() }));
  });
}

async function type(value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(field(), value);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  lookup.fn.mockReset();
  lookup.fn.mockImplementation(async () => null);
  fetchSpy.mockClear();
  onRenamed.mockClear();
  saveRequests.length = 0;
  vi.stubGlobal('fetch', fetchSpy);
  window.addEventListener('mci-om-save-draft-now', onSave);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.removeEventListener('mci-om-save-draft-now', onSave);
  vi.unstubAllGlobals();
});

describe('Assign document number: missing doc type', () => {
  it('shows the specific error and a suggestion that only fills the field', async () => {
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'OMM', manualStatus: 'Master' });
    await type(TYPED_NUMBER);
    await act(async () => button('Assign number')!.click());
    expect(errorText()).toBe('Add the document type before REV, for example \u2026-ST LUCIA RO-OMM-REV0.1 (OMM, MNT, SOP, WSP).');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveRequests).toHaveLength(0);

    const suggest = button(FIXED);
    expect(suggest).toBeDefined();
    expect(host.querySelector('[data-number-suggestion]')?.textContent).toBe(`Add the type: ${FIXED}`);
    await act(async () => suggest!.click());

    expect(field().value).toBe(FIXED);
    expect(errorText()).toBe('');
    expect(button(FIXED)).toBeUndefined();
    // Filling the field is all it does: nothing saved, sent or renamed.
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveRequests).toHaveLength(0);
    expect(onRenamed).not.toHaveBeenCalled();
  });

  it("suggests the manual's own doc type", async () => {
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'MNT' });
    await type(TYPED_NUMBER);
    await act(async () => button('Assign number')!.click());
    expect(button('MCI-TRT-167230-SANDALS-ST LUCIA RO-MNT-REV0.1')).toBeDefined();
  });

  it('keeps the old message and offers nothing for other failures', async () => {
    await render(UNNUMBERED, { projectType: 'TRT' });
    await type('not a number');
    await act(async () => button('Assign number')!.click());
    expect(errorText()).toBe('Enter a full MCI document number, ending in its REV segment.');
    expect(host.querySelector('[data-number-suggestion]')).toBeNull();
  });

  it('editing the field drops a stale suggestion', async () => {
    await render(UNNUMBERED, { projectType: 'TRT' });
    await type(TYPED_NUMBER);
    await act(async () => button('Assign number')!.click());
    expect(button(FIXED)).toBeDefined();
    await type(TYPED_NUMBER + 'x');
    expect(button(FIXED)).toBeUndefined();
  });

  it('Change #: same hint with the PCN wording', async () => {
    await render('MCI-TRT-9999997-E2E-TEST-OMM-REV0', { projectType: 'TRT', docType: 'OMM' });
    await act(async () => button('Correct this draft')!.click());
    await type(TYPED_NUMBER);
    await act(async () => button('Save corrected number')!.click());
    expect(errorText()).toBe(
      'Add the document type before REV, for example \u2026-ST LUCIA RO-OMM-REV0.1 (OMM, MNT, SOP, WSP), or enter a PCN number.'
    );
    await act(async () => button(FIXED)!.click());
    expect(field().value).toBe(FIXED);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Assign document number: master warning', () => {
  const warning = () => host.querySelector('[data-master-number-warning]');

  it('shows for a master', async () => {
    await render(UNNUMBERED, { projectType: 'TRT', manualStatus: 'Master' });
    expect(host.textContent).toContain('Unnumbered (Master)');
    expect(warning()?.textContent).toContain('Assigning a number moves the master to that number, and it stays the master');
    expect(warning()?.textContent).toContain('start a new book from the master instead');
    // Warning only: the Assign button is still there and enabled.
    expect(button('Assign number')?.disabled).toBe(false);
  });

  it('does not show for a working manual, one with no label, or a numbered book', async () => {
    await render(UNNUMBERED, { projectType: 'TRT', manualStatus: 'Working' });
    expect(warning()).toBeNull();
    await render('UNNUMBERED-bbbbbbbbbbbbbbbbbbbb', { projectType: 'TRT' });
    expect(warning()).toBeNull();
    await render('MCI-TRT-9999997-E2E-TEST-OMM-REV0', { projectType: 'TRT', manualStatus: 'Master' });
    expect(warning()).toBeNull();
  });
});

describe('Assign document number: close register number', () => {
  const REGISTER = 'MCI-TRT-1672330-SANDALS-ST LUCIA RO-OMM-REV0.1';
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 450)));
  const registerLine = () => host.querySelector('[data-register-suggestion]');

  it('offers the register number for what the user typed, and clicking only fills the field', async () => {
    lookup.fn.mockImplementation(async (n: string) => (n.includes('167230') ? REGISTER : null));
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'OMM' });
    await type(FIXED);
    await settle();
    expect(lookup.fn).toHaveBeenCalledWith(FIXED, expect.anything());
    expect(registerLine()?.textContent).toBe(`On the register: ${REGISTER}`);
    await act(async () => button(REGISTER)!.click());
    expect(field().value).toBe(REGISTER);
    expect(registerLine()).toBeNull();
    // Nothing applied on its own: no assign, no save, no rename.
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveRequests).toHaveLength(0);
    expect(onRenamed).not.toHaveBeenCalled();
  });

  it('shows the register number first when the doc type is missing too', async () => {
    lookup.fn.mockImplementation(async () => REGISTER);
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'OMM' });
    await type(TYPED_NUMBER);
    await settle();
    await act(async () => button('Assign number')!.click());
    expect(errorText()).toContain('Add the document type before REV');
    const lines = [...host.querySelectorAll('[data-register-suggestion], [data-number-suggestion]')];
    expect(lines.map((l) => l.hasAttribute('data-register-suggestion'))).toEqual([true, false]);
    expect(lines[0].textContent).toContain(REGISTER);
    expect(lines[1].textContent).toContain(FIXED);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows nothing when the register has no close number', async () => {
    await render(UNNUMBERED, { projectType: 'TRT' });
    await type(FIXED);
    await settle();
    expect(lookup.fn).toHaveBeenCalled();
    expect(registerLine()).toBeNull();
  });

  it('does not look anything up for input that is not an MCI number', async () => {
    await render(UNNUMBERED, { projectType: 'TRT' });
    await type('not a number');
    await settle();
    expect(lookup.fn).not.toHaveBeenCalled();
  });
});

describe('Assign document number: field error state', () => {
  const REGISTER = 'MCI-TRT-1672330-SANDALS-ST LUCIA RO-OMM-REV0.1';
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 450)));

  it('marks the field invalid only while it has an error, and points it at the error', async () => {
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'OMM' });
    // Empty: not invalid, no danger border.
    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(field().className).not.toContain('border-[#C41230]');
    expect(field().className).toContain('focus:ring-[#1565A3]');

    await type(TYPED_NUMBER);
    await act(async () => button('Assign number')!.click());
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(field().getAttribute('aria-describedby')).toBe('rename-doc-error');
    expect(document.getElementById('rename-doc-error')?.textContent).toContain('Add the document type before REV');
    expect(field().className).toContain('border-[#C41230]');

    // Editing the number clears the error; a valid value never shows red.
    await type(FIXED);
    expect(errorText()).toBe('');
    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(field().getAttribute('aria-describedby')).toBeNull();
    expect(field().className).not.toContain('border-[#C41230]');
  });

  it('puts the error, then the register match, then the type suggestion, right under the field', async () => {
    lookup.fn.mockImplementation(async () => REGISTER);
    await render(UNNUMBERED, { projectType: 'TRT', docType: 'OMM' });
    await type(TYPED_NUMBER);
    await settle();
    await act(async () => button('Assign number')!.click());
    const input = field();
    const err = document.getElementById('rename-doc-error')!;
    const reg = host.querySelector('[data-register-suggestion]')!;
    const typ = host.querySelector('[data-number-suggestion]')!;
    expect(err.parentElement).toBe(input.parentElement);
    const siblings = [...input.parentElement!.children];
    expect(siblings.indexOf(err)).toBe(siblings.indexOf(input) + 1);
    expect(siblings.indexOf(reg)).toBe(siblings.indexOf(err) + 1);
    expect(siblings.indexOf(typ)).toBe(siblings.indexOf(reg) + 1);
    expect(typ.textContent).toBe(`Or add the type: ${FIXED}`);
    // Only one error element in the dialog.
    expect(host.querySelectorAll('#rename-doc-error')).toHaveLength(1);
  });
});
