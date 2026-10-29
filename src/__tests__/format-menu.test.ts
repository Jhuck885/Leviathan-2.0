// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FormatMenu, type FormatAction, type FormatActive } from '@/components/FormatMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const actions: FormatAction[] = [];
let remembered = 0;
let dismissed = 0;

const baseActive = (): FormatActive => ({
  bold: false,
  italic: false,
  underline: false,
  sub: false,
  sup: false,
  listMark: null,
  align: 'left',
});

const render = async (active: FormatActive = baseActive()) => {
  await act(async () => {
    root.render(
      createElement(FormatMenu, {
        active,
        onRemember: () => {
          remembered += 1;
        },
        onAction: (a: FormatAction) => {
          actions.push(a);
        },
        onDismiss: () => {
          dismissed += 1;
        },
      })
    );
  });
};

const trigger = () => host.querySelector('[data-testid="format-menu-trigger"]') as HTMLButtonElement;
const menu = () => document.querySelector('[data-testid="format-menu"]') as HTMLDivElement | null;
const flyout = (which: 'lists' | 'align') =>
  document.querySelector(`[data-testid="format-${which}-flyout"]`) as HTMLDivElement | null;
const row = (id: string) => document.querySelector(`[data-format-id="${id}"]`) as HTMLButtonElement | null;
const focusedLabel = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return '';
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
};
const key = async (target: Element, k: string) => {
  let ev!: KeyboardEvent;
  await act(async () => {
    ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
  });
  return ev;
};

beforeEach(async () => {
  actions.length = 0;
  remembered = 0;
  dismissed = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await render();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('FormatMenu', () => {
  it('opens on click, remembers selection, focuses first row', async () => {
    await act(async () => trigger().click());
    expect(menu()).not.toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(remembered).toBeGreaterThan(0);
    expect(focusedLabel()).toMatch(/Bold/);
  });

  it('opens on ArrowDown from the trigger', async () => {
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    expect(menu()).not.toBeNull();
    expect(focusedLabel()).toMatch(/Bold/);
  });

  it('clicking Bold applies and closes', async () => {
    await act(async () => trigger().click());
    await act(async () => row('bold')!.click());
    expect(actions).toEqual(['bold']);
    expect(menu()).toBeNull();
  });

  it('shows ✓ on active Bold via menuitemcheckbox', async () => {
    await render({ ...baseActive(), bold: true });
    await act(async () => trigger().click());
    const bold = row('bold')!;
    expect(bold.getAttribute('role')).toBe('menuitemcheckbox');
    expect(bold.getAttribute('aria-checked')).toBe('true');
    expect(bold.textContent).toContain('✓');
  });

  it('shows Ctrl shortcuts and Link glyph (not URL text)', async () => {
    await act(async () => trigger().click());
    const text = menu()!.textContent || '';
    expect(text).toContain('Ctrl+B');
    expect(text).toContain('Ctrl+K');
    expect(text).toContain('Shift+Tab');
    expect(row('link')!.textContent).not.toMatch(/\bURL\b/);
    expect(row('link')!.querySelector('svg')).not.toBeNull();
  });

  it('ArrowDown/Up move; Escape closes and returns focus to trigger', async () => {
    await act(async () => trigger().click());
    await key(document.activeElement!, 'ArrowDown');
    expect(focusedLabel()).toMatch(/Italic/);
    const ev = await key(document.activeElement!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(ev.defaultPrevented).toBe(true);
  });

  it('Lists submenu opens on hover and ArrowRight; ArrowLeft closes it', async () => {
    await act(async () => trigger().click());
    const listsBtn = menu()!.querySelector('button[data-submenu="lists"]') as HTMLButtonElement;
    await act(async () => {
      listsBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(flyout('lists')).not.toBeNull();

    await act(async () => {
      listsBtn.focus();
    });
    await key(listsBtn, 'ArrowRight');
    expect(flyout('lists')).not.toBeNull();
    expect(document.activeElement?.closest('[data-testid="format-lists-flyout"]')).not.toBeNull();

    await key(document.activeElement!, 'ArrowLeft');
    expect(flyout('lists')).toBeNull();
    expect(document.activeElement).toBe(listsBtn);
  });

  it('ArrowDown on Lists does not open the flyout (hover/ArrowRight only)', async () => {
    await act(async () => trigger().click());
    const listsBtn = menu()!.querySelector('button[data-submenu="lists"]') as HTMLButtonElement;
    await act(async () => {
      listsBtn.focus();
    });
    await key(listsBtn, 'ArrowDown');
    expect(flyout('lists')).toBeNull();
    expect(flyout('align')).toBeNull();
  });

  it('Lists flyout click applies bullet and closes', async () => {
    await act(async () => trigger().click());
    const listsBtn = menu()!.querySelector('button[data-submenu="lists"]') as HTMLButtonElement;
    await act(async () => listsBtn.click());
    const first = flyout('lists')!.querySelector('button') as HTMLButtonElement;
    await act(async () => first.click());
    expect(actions).toEqual([{ bullet: '\u2022' }]);
    expect(menu()).toBeNull();
    expect(flyout('lists')).toBeNull();
  });

  it('Align flyout marks current align checked and applies on click', async () => {
    await render({ ...baseActive(), align: 'center' });
    await act(async () => trigger().click());
    const alignBtn = menu()!.querySelector('button[data-submenu="align"]') as HTMLButtonElement;
    await act(async () => {
      alignBtn.focus();
    });
    await key(alignBtn, 'ArrowRight');
    expect(flyout('align')).not.toBeNull();
    const center = [...flyout('align')!.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Center')
    )!;
    expect(center.getAttribute('aria-checked')).toBe('true');
    await act(async () => center.click());
    expect(actions).toEqual(['center']);
  });

  it('Escape from flyout closes one level only', async () => {
    await act(async () => trigger().click());
    const alignBtn = menu()!.querySelector('button[data-submenu="align"]') as HTMLButtonElement;
    await act(async () => {
      alignBtn.focus();
    });
    await key(alignBtn, 'ArrowRight');
    expect(flyout('align')).not.toBeNull();
    await key(document.activeElement!, 'Escape');
    expect(flyout('align')).toBeNull();
    expect(menu()).not.toBeNull();
    expect(document.activeElement).toBe(alignBtn);
  });

  it('Tab closes the menu', async () => {
    await act(async () => trigger().click());
    await key(document.activeElement!, 'Tab');
    expect(menu()).toBeNull();
  });


  it('outside click on non-focusable returns focus via onDismiss', async () => {
    await act(async () => trigger().click());
    expect(menu()).not.toBeNull();
    const pad = document.createElement('div');
    pad.dataset.testid = 'outside-pad';
    document.body.appendChild(pad);
    await act(async () => {
      pad.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(menu()).toBeNull();
    expect(dismissed).toBe(1);
    pad.remove();
  });

  it('outside click on another focusable does not call onDismiss', async () => {
    await act(async () => trigger().click());
    expect(menu()).not.toBeNull();
    const other = document.createElement('button');
    other.type = 'button';
    other.textContent = 'Other';
    document.body.appendChild(other);
    await act(async () => {
      other.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(menu()).toBeNull();
    expect(dismissed).toBe(0);
    other.remove();
  });

  it('nested overflow scroll (capture on document) closes the menu; menu-internal scroll does not', async () => {
    await act(async () => trigger().click());
    expect(menu()).not.toBeNull();
    const nest = document.createElement('div');
    nest.style.overflow = 'auto';
    nest.style.height = '40px';
    document.body.appendChild(nest);
    await act(async () => {
      nest.dispatchEvent(new Event('scroll', { bubbles: false }));
    });
    // Capture listener on document still sees non-bubbling scroll from the target phase... 
    // In jsdom, dispatching scroll on nest does not auto-run document capture listeners
    // unless we manually... actually addEventListener capture on document DOES receive
    // events dispatched on descendants during capture/target. Event path includes ancestors.
    expect(menu()).toBeNull();
    nest.remove();

    await act(async () => trigger().click());
    const m = menu()!;
    expect(m).not.toBeNull();
    await act(async () => {
      m.dispatchEvent(new Event('scroll', { bubbles: false }));
    });
    expect(menu()).not.toBeNull();
  });

  it('uses • for Lists and Bullet; Align glyphs are line-style SVGs (no ⬅☰➡≡ mix)', async () => {
    await act(async () => trigger().click());
    const listsBtn = menu()!.querySelector('button[data-submenu="lists"]') as HTMLButtonElement;
    expect(listsBtn.textContent || '').toContain('•');
    await act(async () => {
      listsBtn.focus();
    });
    await key(listsBtn, 'ArrowRight');
    const listsFly = flyout('lists')!;
    const bulletRow = [...listsFly.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Bullet')
    )!;
    expect(bulletRow.textContent || '').toContain('•');
    expect(bulletRow.textContent || '').not.toContain('·');
    // Close lists, open align
    await key(document.activeElement!, 'ArrowLeft');
    const alignBtn = menu()!.querySelector('button[data-submenu="align"]') as HTMLButtonElement;
    await act(async () => {
      alignBtn.focus();
    });
    await key(alignBtn, 'ArrowRight');
    const alignFly = flyout('align')!;
    expect(alignFly.querySelectorAll('svg').length).toBeGreaterThanOrEqual(4);
    const txt = alignFly.textContent || '';
    expect(txt).not.toMatch(/[⬅➡☰]/);
  });

});
