// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { NextRequest } from 'next/server';
import { SessionContext } from 'next-auth/react';
import { SessionEmailBridge } from '@/components/Providers';
import { isOwner, OWNER_EMAIL } from '@/lib/owner';
import { isRegisterAdmin } from '@/lib/register-admin';
import {
  checkNumberEdit,
  contextForNumberEdit,
  countNumberMentions,
  NUMBER_EDIT_DUPLICATE_CODE,
  numberEditDuplicateMessage,
  registerFieldsForNumber,
  splitNumberChange,
} from '@/lib/admin-number-edit';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows, pageHeaderHtml, renderCoverPageHtml, renderTocPageStart } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const auth = vi.hoisted(() => ({ email: null as string | null }));
const db = vi.hoisted(() => ({ edit: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: async () => (auth.email === null ? null : { user: { email: auth.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/admin-number-edit-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/admin-number-edit-db')>()),
  editBookNumber: db.edit,
}));

import { POST } from '@/app/api/drafts/number-edit/route';
import { NumberEditError } from '@/lib/admin-number-edit-db';
import { RenameDocumentDialog } from '@/components/RenameDocumentDialog';

const A = 'MCI\u2013PS-9999997\u2013ACME\u2013PLANT\u2013OMM\u2013REVA';
const B = 'MCI\u2013PS-9999998\u2013ACME CO\u2013PLANT 2\u2013OMM\u2013REVB';

const post = (body: unknown) =>
  POST(new Request('http://x/api/drafts/number-edit', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest);

describe('owner gate', () => {
  beforeEach(() => {
    db.edit.mockReset();
    db.edit.mockResolvedValue({ from: A, to: B, ctx: {}, warnings: [] });
  });
  afterEach(() => {
    delete process.env.LEVIATHAN_ADMIN_EMAILS;
  });

  it('the owner is one fixed account', () => {
    expect(OWNER_EMAIL).toBe('jhuckabee@motorcontrols.com');
    expect(isOwner('jhuckabee@motorcontrols.com')).toBe(true);
    expect(isOwner('  JHuckabee@MotorControls.COM \t')).toBe(true);
    expect(isOwner('jhuckabee@motorcontrols.co')).toBe(false);
    expect(isOwner('xjhuckabee@motorcontrols.com')).toBe(false);
    expect(isOwner('')).toBe(false);
    expect(isOwner(null)).toBe(false);
    expect(isOwner(undefined)).toBe(false);
    expect(isOwner({ email: OWNER_EMAIL })).toBe(false);
  });

  it('owner allowed: the route runs the edit', async () => {
    auth.email = 'jhuckabee@motorcontrols.com';
    const res = await post({ from: A, to: B });
    expect(res.status).toBe(200);
    expect(db.edit).toHaveBeenCalledWith({ from: A, to: B, email: 'jhuckabee@motorcontrols.com', dryRun: false });
  });

  it('owner allowed with case and whitespace variants of the email', async () => {
    for (const e of ['JHUCKABEE@MOTORCONTROLS.COM', ' jhuckabee@motorcontrols.com ', 'JHuckabee@MotorControls.com\n']) {
      auth.email = e;
      const res = await post({ from: A, to: B, dryRun: true });
      expect(res.status, e).toBe(200);
    }
    expect(db.edit).toHaveBeenCalledTimes(3);
    expect(db.edit.mock.calls.every(([o]) => o.email === 'jhuckabee@motorcontrols.com')).toBe(true);
  });

  it('a user on the register admin list is denied (403) and nothing runs', async () => {
    process.env.LEVIATHAN_ADMIN_EMAILS = 'other.admin@motorcontrols.com';
    expect(isRegisterAdmin('other.admin@motorcontrols.com')).toBe(true);
    auth.email = 'other.admin@motorcontrols.com';
    const res = await post({ from: A, to: B });
    expect(res.status).toBe(403);
    expect(db.edit).not.toHaveBeenCalled();
  });

  it('a signed-in non-admin is denied (403); signed out is 401', async () => {
    auth.email = 'writer@motorcontrols.com';
    expect((await post({ from: A, to: B })).status).toBe(403);
    auth.email = null;
    expect((await post({ from: A, to: B })).status).toBe(401);
    expect(db.edit).not.toHaveBeenCalled();
  });

  it('a refused edit keeps its status and code (duplicate number is 409 NUMBER_TAKEN)', async () => {
    auth.email = OWNER_EMAIL;
    db.edit.mockRejectedValueOnce(new NumberEditError(numberEditDuplicateMessage(B, 'register'), 409, NUMBER_EDIT_DUPLICATE_CODE));
    const res = await post({ from: A, to: B });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: numberEditDuplicateMessage(B, 'register'), code: NUMBER_EDIT_DUPLICATE_CODE });
  });
});

describe('number edit checks', () => {
  it('splits the new number around the changed part for the confirm highlight', () => {
    expect(splitNumberChange('ABC-1-X', 'ABC-22-X')).toEqual({ before: 'ABC-', changed: '22', after: '-X' });
    expect(splitNumberChange('AA', 'AAA')).toEqual({ before: 'AA', changed: 'A', after: '' });
    expect(splitNumberChange('ABCD', 'AD')).toEqual({ before: 'A', changed: '', after: 'D' });
    expect(splitNumberChange('X-LIFT STATION-Y', 'X-NORTH LIFT STATION-Y')).toEqual({ before: 'X-', changed: 'NORTH ', after: 'LIFT STATION-Y' });
  });

  it('blocks only impossible numbers; rule breaks are warnings', () => {
    expect(checkNumberEdit(A, '')).toEqual({ ok: false, error: expect.stringMatching(/Enter/) });
    expect(checkNumberEdit(A, A)).toMatchObject({ ok: false });
    expect(checkNumberEdit(A, 'TEMPLATE::x')).toMatchObject({ ok: false });
    expect(checkNumberEdit(A, 'unnumbered-abc')).toMatchObject({ ok: false });
    expect(checkNumberEdit(A, 'MCI-PS-1-A\nB-OMM-REV0')).toMatchObject({ ok: false });
    expect(checkNumberEdit(A, 'X'.repeat(161))).toMatchObject({ ok: false });
    const free = checkNumberEdit(A, 'whatever 12');
    expect(free.ok).toBe(true);
    expect(free.ok && free.warnings[0]).toMatch(/^Format:/);
    const clean = checkNumberEdit(A, 'MCI-PS-9999998-ACME-PLANT-OMM-REVB');
    expect(clean).toEqual({ ok: true, warnings: [] });
    const div = checkNumberEdit(A, 'MCI-TRT-9999997-ACME-PLANT-OMM-REVA');
    expect(div.ok && div.warnings.some((w) => /division changes from PS to TRT/.test(w))).toBe(true);
    // A case-only correction is allowed (it is not the same string).
    expect(checkNumberEdit('mci-ps-1-a-b-omm-rev0', 'MCI-PS-1-A-B-OMM-REV0').ok).toBe(true);
  });

  it('ctx follows the number only where it still shows the old parts', () => {
    const ctx = contextForNumberEdit(
      { documentNumber: A, num: A, projectType: 'PS', projectNumber: '9999997', client: 'ACME', description: 'Typed by hand', docType: 'OMM', revision: 'A', revisionLabel: 'x', sectionOverrides: { hidden: ['1'] }, other: 1 },
      A,
      B
    );
    expect(ctx).toMatchObject({ documentNumber: B, num: B, projectNumber: '9999998', client: 'ACME CO', description: 'Typed by hand', revision: 'B', other: 1, sectionOverrides: { hidden: ['1'] } });
    expect(ctx.revisionLabel).not.toBe('x');
  });

  it('register columns follow the new number', () => {
    const row = { projectType: 'PS', projectTypeName: 'Pump Station', projectNumber: '9999997', client: 'ACME', description: 'PLANT', docType: 'OMM', docTypeName: 'O&M Manual', revision: 'A', revisionType: 'approval', revisionLabel: 'A', baseKey: 'PS|9999997|OMM' };
    expect(registerFieldsForNumber(row, A, B)).toMatchObject({ baseKey: 'PS|9999998|OMM', projectNumber: '9999998', client: 'ACME CO', description: 'PLANT 2', revision: 'B', revisionType: 'approval' });
    expect(registerFieldsForNumber(row, A, 'not a number')).toEqual({});
  });

  it('counts the old number left in the book text', () => {
    expect(countNumberMentions(A, { fields: { s1: `See ${A} and ${A}.` }, cover: { documentNumber: A, projectTitle: A }, customSections: {}, revisionRows: [] })).toBe(3);
  });
});

describe('print reads the edited number', () => {
  type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
  const html = (ctx: Ctx) => {
    const tpl = getOmTemplate(ctx.projectType, { documentNumber: ctx.documentNumber });
    return buildOmDocumentHtml({ ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx), fields: { s1_2: 'Body text.' }, fixed: tpl.fixed, customSections: {}, mediaMap: {}, sectionOverrides: emptySectionOverrides() });
  };
  const before = { documentNumber: A, projectType: 'PS', projectNumber: '9999997', client: 'ACME', description: 'PLANT', docType: 'OMM', revision: 'A' } as unknown as Ctx;

  it('cover, page header, TOC page and the whole document show the new number, not the old', () => {
    const after = contextForNumberEdit(before, A, B) as unknown as Ctx;
    const doc = html(after);
    expect(doc).toContain('9999998');
    expect(doc).not.toContain('9999997');
    expect(renderCoverPageHtml(after, emptyCover())).toContain('9999998');
    expect(pageHeaderHtml(after.projectType, after.documentNumber)).toContain('9999998');
    expect(renderTocPageStart(after.projectType, '', after.documentNumber)).toContain('9999998');
  });

  it('a book whose number did not change prints byte-identical (the edit history is never printed)', () => {
    const withHistory = { ...before, numberEdits: [{ at: '2026-10-23T20:00:00.000Z', by: OWNER_EMAIL, from: 'X', to: A, registerRows: 1 }] } as unknown as Ctx;
    expect(html(withHistory)).toBe(html(before));
  });
});

describe('dialog', () => {
  let root: Root;
  let host: HTMLDivElement;
  const fetchSpy = vi.fn();
  const onSave = (e: Event) => {
    e.preventDefault();
    (e as CustomEvent<{ done?: (ok: boolean) => void }>).detail?.done?.(true);
  };
  const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;
  async function open(email: string | null, onRenamed = vi.fn()) {
    const value = email
      ? { data: { user: { email }, expires: '2099-01-01T00:00:00.000Z' }, status: 'authenticated' as const, update: async () => null }
      : { data: null, status: 'unauthenticated' as const, update: async () => null };
    await act(async () => {
      root.render(
        createElement(SessionContext.Provider, { value }, createElement(SessionEmailBridge, null, createElement(RenameDocumentDialog, { open: true, from: A, initialCtx: { projectType: 'PS' }, onRenamed, onClose: vi.fn() })))
      );
    });
    return onRenamed;
  }
  async function typeNumber(v: string) {
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal('fetch', fetchSpy);
    window.addEventListener('mci-om-save-draft-now', onSave);
    localStorage.clear();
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

  it('non-owners and other admins do not see Edit number (admin)', async () => {
    process.env.LEVIATHAN_ADMIN_EMAILS = 'other.admin@motorcontrols.com';
    for (const e of ['writer@motorcontrols.com', 'other.admin@motorcontrols.com', null]) {
      await open(e);
      expect(button('Issue next revision')).toBeTruthy();
      expect(button('Edit number (admin)'), String(e)).toBeUndefined();
    }
    delete process.env.LEVIATHAN_ADMIN_EMAILS;
    // Without a session provider at all (as other tests render it) the option is hidden too.
    await act(async () => {
      root.render(createElement(RenameDocumentDialog, { open: true, from: A, initialCtx: {}, onRenamed: vi.fn(), onClose: vi.fn() }));
    });
    expect(button('Edit number (admin)')).toBeUndefined();
  });

  it('owner: review shows old → new with warnings, then Change number moves the book', async () => {
    const history = [{ at: '2026-10-22T15:00:00.000Z', by: OWNER_EMAIL, from: 'OLD-1', to: A, registerRows: 1 }];
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/drafts/number-edit')) {
        const body = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({ ok: true, from: A, to: body.to, dryRun: body.dryRun, warnings: ['Format: odd'], registerRows: 1, supersededLinks: 1, textMentions: 2, ctx: { documentNumber: body.to, projectNumber: '9999998', sectionOverrides: { big: 1 } } }), { status: 200 });
      }
      return new Response(JSON.stringify({ draft: { ctx: { numberEdits: history } } }), { status: 200 });
    });
    const onRenamed = await open('  JHuckabee@MotorControls.com ');
    await act(async () => button('Edit number (admin)')!.click());
    expect(host.textContent).toContain('OLD-1');
    await typeNumber(B);
    await act(async () => button('Review change')!.click());
    expect(host.querySelector('[data-number-edit-old]')?.textContent).toBe(A);
    expect(host.querySelector('[data-number-edit-new]')?.textContent).toBe(B);
    expect(host.querySelector('[data-number-edit-changed]')?.textContent).toBe('8\u2013ACME CO\u2013PLANT 2\u2013OMM\u2013REVB');
    expect(host.textContent).toContain('Format: odd');
    expect(host.textContent).toContain('appears 2 times');
    const dry = fetchSpy.mock.calls.find(([u]) => u === '/api/drafts/number-edit');
    expect(JSON.parse(String(dry![1].body))).toEqual({ from: A, to: B, dryRun: true });
    expect(onRenamed).not.toHaveBeenCalled();
    await act(async () => button('Change number')!.click());
    const real = fetchSpy.mock.calls.filter(([u]) => u === '/api/drafts/number-edit')[1];
    expect(JSON.parse(String(real[1].body))).toEqual({ from: A, to: B, dryRun: false });
    expect(onRenamed).toHaveBeenCalledWith({ to: B, ctx: { documentNumber: B, projectNumber: '9999998' } });
    expect(localStorage.getItem('mci_om_load_from_server')).toBe(B);
  });

  it('owner: a duplicate number shows the server error and nothing moves', async () => {
    fetchSpy.mockImplementation(async (url: string) =>
      String(url).startsWith('/api/drafts/number-edit')
        ? new Response(JSON.stringify({ error: numberEditDuplicateMessage(B, 'register'), code: NUMBER_EDIT_DUPLICATE_CODE }), { status: 409 })
        : new Response('{}', { status: 404 })
    );
    const onRenamed = await open(OWNER_EMAIL);
    await act(async () => button('Edit number (admin)')!.click());
    await typeNumber(B);
    await act(async () => button('Review change')!.click());
    expect(host.querySelector('p.text-red-700')?.textContent).toBe(numberEditDuplicateMessage(B, 'register'));
    expect(button('Change number')).toBeUndefined();
    expect(onRenamed).not.toHaveBeenCalled();
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('rename-doc-error');
    expect(host.querySelector('#rename-doc-error')?.textContent).toBe(numberEditDuplicateMessage(B, 'register'));
    expect(input.className).toContain('border-[#C41230]');
    await typeNumber(B + ' X');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.className).not.toContain('border-[#C41230]');
  });
  it('owner Correct this draft on Current FB-CTX → FLOBOY same REV uses number-edit (not rename)', async () => {
    const legacy = 'FB-CTX-OMM-REV0.1';
    const target = 'FLOBOY-CORTEX-OMM-REV0.1';
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/drafts/number-edit')) {
        const body = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            ok: true,
            from: legacy,
            to: body.to,
            dryRun: body.dryRun,
            warnings: [],
            registerRows: 1,
            supersededLinks: 0,
            textMentions: 0,
            ctx: { documentNumber: body.to, projectType: 'FB', projectNumber: 'Cortex', docType: 'OMM', revision: '0.1' },
          }),
          { status: 200 }
        );
      }
      if (String(url).startsWith('/api/drafts/rename')) {
        return new Response(JSON.stringify({ error: 'rename must not run for owner Correct on Current' }), { status: 500 });
      }
      return new Response('{}', { status: 404 });
    });
    const onRenamed = vi.fn();
    const value = {
      data: { user: { email: OWNER_EMAIL }, expires: '2099-01-01T00:00:00.000Z' },
      status: 'authenticated' as const,
      update: async () => null,
    };
    await act(async () => {
      root.render(
        createElement(
          SessionContext.Provider,
          { value },
          createElement(
            SessionEmailBridge,
            null,
            createElement(RenameDocumentDialog, {
              open: true,
              from: legacy,
              initialCtx: { projectType: 'FB', projectNumber: 'Cortex', client: '', description: '', revision: '0.1', docType: 'OMM' },
              onRenamed,
              onClose: vi.fn(),
            })
          )
        )
      );
    });
    await act(async () => button('Correct this draft')!.click());
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, target);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Save corrected number')!.click());
    const editCalls = fetchSpy.mock.calls.filter(([u]) => String(u).startsWith('/api/drafts/number-edit'));
    expect(editCalls.length).toBeGreaterThanOrEqual(1);
    const body = JSON.parse(String(editCalls[editCalls.length - 1][1].body));
    expect(body).toEqual({ from: legacy, to: target, dryRun: false });
    const renameCalls = fetchSpy.mock.calls.filter(([u]) => String(u).startsWith('/api/drafts/rename'));
    expect(renameCalls).toHaveLength(0);
    expect(onRenamed).toHaveBeenCalledWith(
      expect.objectContaining({ to: target, ctx: expect.objectContaining({ documentNumber: target }) })
    );
  });
});
