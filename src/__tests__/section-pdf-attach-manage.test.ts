// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionPdfAttach } from '@/components/SectionPdfAttach';
import {
  collectOrderedPdfAttachments,
  type SectionMedia,
  type SectionPdfAttachment,
} from '@/lib/om-media';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

vi.mock('@/lib/pdf-blob-client', () => ({
  PdfInvalidError: class PdfInvalidError extends Error {},
  deleteUnsavedPdfBlob: vi.fn(async () => false),
  uploadPdfAndScheduleSave: vi.fn(async () => {
    throw new Error('no upload in unit test');
  }),
}));

vi.mock('@/lib/pdf-first-page-thumb', () => ({
  renderPdfFirstPageThumb: vi.fn(async () => null),
  renderPdfFileFirstPageThumb: vi.fn(async () => null),
}));

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function att(id: string, fileName: string): SectionPdfAttachment {
  return {
    id,
    fileName,
    // pdfHasPayload requires dataUrl length > 32
    dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(40),
    byteSize: 100,
    pageCount: 1,
    blob: { pathname: `om-pdfs/${id}.pdf`, size: 100 },
  };
}

async function renderManage(email: string | null, pdfs: SectionPdfAttachment[]) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let media: SectionMedia = { images: [], tables: [], alerts: [], pdfs };
  const onChange = vi.fn((next: SectionMedia) => {
    media = next;
    act(() => {
      root!.render(
        createElement(
          SessionEmailContext.Provider,
          { value: email },
          createElement(SectionPdfAttach, {
            sectionId: 's7',
            media,
            onChange,
          })
        )
      );
    });
  });
  await act(async () => {
    root = createRoot(host);
    root.render(
      createElement(
        SessionEmailContext.Provider,
        { value: email },
        createElement(SectionPdfAttach, {
          sectionId: 's7',
          media,
          onChange,
        })
      )
    );
  });
  return { host, onChange, getMedia: () => media };
}

describe('SectionPdfAttach card manage', () => {
  it('reorders with ↑↓ and keeps collectOrderedPdfAttachments in that order', async () => {
    const pdfs = [
      att('a', 'Acme-A-One.pdf'),
      att('b', 'Acme-B-Two.pdf'),
      att('c', 'Acme-C-Three.pdf'),
    ];
    const { host, getMedia } = await renderManage(OWNER_EMAIL, pdfs);
    const cards = () => Array.from(host.querySelectorAll('[data-pdf-card]'));
    expect(cards().map((c) => c.getAttribute('data-pdf-id'))).toEqual(['a', 'b', 'c']);

    // Move first card down → b, a, c
    await act(async () => {
      (cards()[0].querySelector('[data-pdf-move-down]') as HTMLButtonElement).click();
    });
    expect(cards().map((c) => c.getAttribute('data-pdf-id'))).toEqual(['b', 'a', 'c']);

    // Move last card up → b, c, a
    await act(async () => {
      (cards()[2].querySelector('[data-pdf-move-up]') as HTMLButtonElement).click();
    });
    expect(cards().map((c) => c.getAttribute('data-pdf-id'))).toEqual(['b', 'c', 'a']);

    const ordered = collectOrderedPdfAttachments({ s7: getMedia() });
    expect(ordered.map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('renames the display name in place', async () => {
    const { host, getMedia } = await renderManage(OWNER_EMAIL, [att('a', 'Old-Name-Here.pdf')]);
    await act(async () => {
      (host.querySelector('[data-pdf-rename]') as HTMLButtonElement).click();
    });
    const input = host.querySelector('[data-pdf-rename-input]') as HTMLInputElement;
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'New-Name-Display.pdf');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      input.closest('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true })
      );
    });
    expect(getMedia().pdfs![0].fileName).toBe('New-Name-Display.pdf');
    expect(getMedia().pdfs![0].id).toBe('a');
  });

  it('shows Remove for the owner', async () => {
    const { host } = await renderManage(OWNER_EMAIL, [att('a', 'Acme-PN-Desc.pdf')]);
    expect(host.querySelector('[data-pdf-remove]')).toBeTruthy();
  });

  it('hides Remove for a non-owner but keeps Rename and Replace', async () => {
    const { host } = await renderManage('ship-e2e-local@motorcontrols.com', [
      att('a', 'Acme-PN-Desc.pdf'),
    ]);
    expect(host.querySelector('[data-pdf-remove]')).toBeNull();
    expect(host.querySelector('[data-pdf-rename]')).toBeTruthy();
    expect(host.querySelector('[data-pdf-replace]')).toBeTruthy();
  });

  it('shows a soft Stamp warn when the name does not match', async () => {
    const { host } = await renderManage('ship-e2e-local@motorcontrols.com', [
      att('a', 'not-stamp.pdf'),
      att('b', 'Acme-PN-Good.pdf'),
    ]);
    const warns = host.querySelectorAll('[data-pdf-stamp-warn]');
    expect(warns.length).toBe(1);
    expect(warns[0].textContent || '').toBe(
      "Filename doesn't match Manufacturer-PartNumber-Description.pdf. You can still attach it."
    );
  });
});
