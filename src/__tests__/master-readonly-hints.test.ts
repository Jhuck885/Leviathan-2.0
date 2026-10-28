import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('read-only Master UI (Designer follow-up)', () => {
  it('OmCoverPanel hides edit-only hints when readOnly', async () => {
    const { OmCoverPanel } = await import('@/components/OmCoverPanel');
    const html = renderToStaticMarkup(
      createElement(OmCoverPanel, {
        cover: {
          title: 'T',
          leftLogoWidth: 40,
          rightLogoWidth: 40,
          topGap: 0,
          midGap: 0,
          bottomGap: 0,
        },
        onChange: () => {},
        projectType: 'PS',
        readOnly: true,
      } as never)
    );
    expect(html).not.toMatch(/You own this line/);
    expect(html).not.toMatch(/Enter width as percent/);
    expect(html).not.toMatch(/Backspace works/);
  });

  it('OmCoverPanel shows edit-only hints when editable', async () => {
    const { OmCoverPanel } = await import('@/components/OmCoverPanel');
    const html = renderToStaticMarkup(
      createElement(OmCoverPanel, {
        cover: {
          title: 'T',
          leftLogoWidth: 40,
          rightLogoWidth: 40,
          topGap: 0,
          midGap: 0,
          bottomGap: 0,
        },
        onChange: () => {},
        projectType: 'PS',
        readOnly: false,
      } as never)
    );
    expect(html).toMatch(/You own this line/);
    expect(html).toMatch(/Enter width as percent/);
  });

  it('OmCheckPanel returns null for Masters (DESIGNER-BRIEF item 6)', async () => {
    const { OmCheckPanel } = await import('@/components/OmCheckPanel');
    const html = renderToStaticMarkup(
      createElement(OmCheckPanel, {
        documentNumber: 'UNNUMBERED-namedpsaaaaaaaaaaaaa',
        role: 'master',
        savedAt: () => '',
        onJump: () => {},
      })
    );
    expect(html).toBe('');
  });
});
