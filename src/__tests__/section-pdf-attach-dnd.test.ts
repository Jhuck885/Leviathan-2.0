// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionPdfAttach } from '@/components/SectionPdfAttach';
import type { SectionMedia } from '@/lib/om-media';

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

function dragEvent(type: string, target: EventTarget, related?: EventTarget | null): DragEvent {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(ev, 'dataTransfer', {
    value: { files: [] as unknown as FileList, types: ['Files'], dropEffect: 'copy', effectAllowed: 'all' },
  });
  if (related !== undefined) {
    Object.defineProperty(ev, 'relatedTarget', { value: related });
  }
  return ev;
}

async function renderZone() {
  const host = document.createElement('div');
  // Designer contrast target: muted hint on action-soft panel.
  host.style.background = '#EEF4FA';
  document.body.appendChild(host);
  const media: SectionMedia = { images: [], tables: [], alerts: [], pdfs: [] };
  await act(async () => {
    root = createRoot(host);
    root.render(
      createElement(SectionPdfAttach, {
        sectionId: 's7',
        media,
        onChange: () => {},
      })
    );
  });
  const zone = host.querySelector('[data-pdf-attach-zone]') as HTMLElement;
  const hint = host.querySelector('[data-pdf-drop-hint]') as HTMLElement;
  const child = zone.querySelector('button') as HTMLElement;
  return { host, zone, hint, child };
}

describe('SectionPdfAttach drag-over target', () => {
  it('shows dashed action-blue tint and Drop PDFs to attach while dragging over', async () => {
    const { zone, hint, child } = await renderZone();
    expect(hint.textContent).toBe('or drop PDFs here');
    expect(hint.className).toContain('text-[#4A4A4A]');
    expect(zone.getAttribute('data-drag-over')).toBe('false');

    await act(async () => {
      zone.dispatchEvent(dragEvent('dragenter', zone));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('true');
    expect(hint.textContent).toBe('Drop PDFs to attach');
    expect(zone.className).toContain('border-[#1565A3]');
    expect(zone.className).toContain('bg-[#1565A3]/10');

    // Moving onto a child: leave with relatedTarget=child must NOT clear (relatedTarget guard).
    await act(async () => {
      zone.dispatchEvent(dragEvent('dragleave', zone, child));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('true');
    expect(hint.textContent).toBe('Drop PDFs to attach');

    // Child enter increments depth; leaving the zone entirely (related=null) must clear.
    await act(async () => {
      child.dispatchEvent(dragEvent('dragenter', child));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('true');

    await act(async () => {
      // Leave child with related still in zone (zone itself) — relatedTarget guard keeps active.
      child.dispatchEvent(dragEvent('dragleave', child, zone));
      // Leave zone to outside.
      zone.dispatchEvent(dragEvent('dragleave', zone, null));
      zone.dispatchEvent(dragEvent('dragleave', zone, null));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('false');
    expect(hint.textContent).toBe('or drop PDFs here');
  });

  it('clears drag-over on drop even when depth > 0', async () => {
    const { zone, hint } = await renderZone();
    await act(async () => {
      zone.dispatchEvent(dragEvent('dragenter', zone));
      zone.dispatchEvent(dragEvent('dragenter', zone));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('true');
    await act(async () => {
      zone.dispatchEvent(dragEvent('drop', zone));
    });
    expect(zone.getAttribute('data-drag-over')).toBe('false');
    expect(hint.textContent).toBe('or drop PDFs here');
  });
});
