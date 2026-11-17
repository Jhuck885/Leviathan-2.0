// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FormatMenu, type FormatAction, type FormatActive, type FormatMenuMode } from '@/components/FormatMenu';
import { FORMAT_FLYOUT_OPEN_MS } from '@/lib/format-menu-placement';
import { OM_SYMBOLS } from '@/lib/om-symbols';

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

const render = async (
  active: FormatActive = baseActive(),
  extra: { mode?: FormatMenuMode; disabledReason?: string | null; compact?: boolean } = {}
) => {
  await act(async () => {
    root.render(
      createElement(FormatMenu, {
        active,
        mode: extra.mode,
        compact: extra.compact,
        disabledReason: extra.disabledReason ?? null,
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
const flyout = (which: 'lists' | 'align' | 'symbols') =>
  document.querySelector(`[data-testid="format-${which}-flyout"]`) as HTMLDivElement | null;
const submenu = (which: 'lists' | 'align' | 'symbols') =>
  menu()!.querySelector(`button[data-submenu="${which}"]`) as HTMLButtonElement;
const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const hoverOpen = async (which: 'lists' | 'align' | 'symbols') => {
  const btn = submenu(which);
  await act(async () => {
    btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  await wait(FORMAT_FLYOUT_OPEN_MS);
  return btn;
};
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
    expect(focusedLabel()).toMatch(/Underline/);
    const ev = await key(document.activeElement!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(ev.defaultPrevented).toBe(true);
  });

  it('Lists submenu opens on hover and ArrowRight; ArrowLeft closes it', async () => {
    await act(async () => trigger().click());
    const listsBtn = await hoverOpen('lists');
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



  it('Text style holds Sub/Sup and there is no Script header; Symbols is last below Align', async () => {
    await act(async () => trigger().click());
    const text = menu()!.textContent || '';
    expect(text).toContain('Text style');
    expect(text).not.toMatch(/\bScript\b/);
    expect(row('sub')).not.toBeNull();
    expect(row('sup')).not.toBeNull();
    expect(row('sub')!.textContent).toContain('Ctrl+,');
    expect(row('sup')!.textContent).toContain('Ctrl+.');
    const ids = [...menu()!.querySelectorAll<HTMLElement>('[data-format-row],[data-submenu]')].map(
      (el) => el.getAttribute('data-submenu') || el.getAttribute('data-format-id')
    );
    expect(ids[ids.length - 1]).toBe('symbols');
    const alignAt = ids.lastIndexOf('align');
    expect(alignAt).toBeGreaterThan(-1);
    expect(ids.lastIndexOf('symbols')).toBeGreaterThan(alignAt);
  });

  it('shows ✓ on active Subscript via menuitemcheckbox', async () => {
    await render({ ...baseActive(), sub: true });
    await act(async () => trigger().click());
    expect(row('sub')!.getAttribute('role')).toBe('menuitemcheckbox');
    expect(row('sub')!.getAttribute('aria-checked')).toBe('true');
    expect(row('sub')!.textContent).toContain('✓');
  });

  it('Symbols flyout is one panel with three groups in spec order; glyph is aria-hidden', async () => {
    await act(async () => trigger().click());
    const symbolsBtn = submenu('symbols');
    expect(symbolsBtn.getAttribute('role')).toBe('menuitem');
    expect(symbolsBtn.getAttribute('aria-haspopup')).toBe('menu');
    await act(async () => {
      symbolsBtn.focus();
    });
    await key(symbolsBtn, 'ArrowRight');
    const fly = flyout('symbols')!;
    expect(fly).not.toBeNull();
    expect(fly.getAttribute('role')).toBe('menu');
    expect(fly.getAttribute('aria-label')).toBe('Symbols');
    const groups = [...fly.querySelectorAll('[role=group]')];
    expect(groups.map((g) => (g.textContent || '').replace(/\s+/g, ' '))).toEqual(
      expect.arrayContaining([])
    );
    expect(groups).toHaveLength(3);
    expect(groups[0].textContent).toMatch(/Units and measurement/);
    expect(groups[1].textContent).toMatch(/Arrows/);
    expect(groups[2].textContent).toMatch(/Marks/);
    const items = [...fly.querySelectorAll<HTMLButtonElement>('button[role=menuitem]')];
    expect(items.map((b) => b.getAttribute('aria-label'))).toEqual(OM_SYMBOLS.map((s) => s.name));
    expect(items[0].textContent).toContain('Degree');
    expect([...items[0].querySelectorAll('[aria-hidden]')].some((el) => (el.textContent || '').includes('°'))).toBe(true);
    // First focusable in the flyout is Degree after ArrowRight.
    expect(document.activeElement).toBe(items[0]);
  });

  it('Enter and Space open Symbols and focus the first item; Escape returns to the row', async () => {
    await act(async () => trigger().click());
    const symbolsBtn = submenu('symbols');
    await act(async () => {
      symbolsBtn.focus();
    });
    await key(symbolsBtn, 'Enter');
    expect(flyout('symbols')).not.toBeNull();
    expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Degree');
    await key(document.activeElement!, 'Escape');
    expect(flyout('symbols')).toBeNull();
    expect(document.activeElement).toBe(symbolsBtn);

    await key(symbolsBtn, ' ');
    expect(flyout('symbols')).not.toBeNull();
    expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Degree');
  });

  it('picking a symbol emits FormatAction { symbol } and closes the menu', async () => {
    await act(async () => trigger().click());
    const symbolsBtn = submenu('symbols');
    await act(async () => {
      symbolsBtn.focus();
    });
    await key(symbolsBtn, 'ArrowRight');
    const degree = [...flyout('symbols')!.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Degree'
    )!;
    await act(async () => degree.click());
    expect(actions).toEqual([{ symbol: '\u00B0' }]);
    expect(menu()).toBeNull();
    expect(flyout('symbols')).toBeNull();
  });

  it('hover opens Symbols only after the open delay', async () => {
    await act(async () => trigger().click());
    const symbolsBtn = submenu('symbols');
    await act(async () => {
      symbolsBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(flyout('symbols')).toBeNull();
    await wait(FORMAT_FLYOUT_OPEN_MS - 30);
    expect(flyout('symbols')).toBeNull();
    await wait(40);
    expect(flyout('symbols')).not.toBeNull();
  });

  it('compact script-symbols mode has only Text style (Sub/Sup) and Symbols, no Bold', async () => {
    await render(baseActive(), { mode: 'script-symbols', compact: true });
    await act(async () => trigger().click());
    const text = menu()!.textContent || '';
    expect(text).toContain('Text style');
    expect(row('sub')).not.toBeNull();
    expect(row('sup')).not.toBeNull();
    expect(row('bold')).toBeNull();
    expect(menu()!.querySelector('button[data-submenu="lists"]')).toBeNull();
    expect(submenu('symbols')).not.toBeNull();
    expect(menu()!.getAttribute('data-mode')).toBe('script-symbols');
  });

  it('symbols-only mode has Symbols and no Text style', async () => {
    await render(baseActive(), { mode: 'symbols-only' });
    await act(async () => trigger().click());
    expect(menu()!.textContent).not.toContain('Text style');
    expect(row('sub')).toBeNull();
    expect(submenu('symbols')).not.toBeNull();
  });

  it('disables Text style and Symbols with a reason in script-symbols mode', async () => {
    await render(baseActive(), { mode: 'script-symbols', disabledReason: 'Click in a cell first' });
    await act(async () => trigger().click());
    const sub = row('sub')!;
    expect(sub.getAttribute('aria-disabled')).toBe('true');
    expect(sub.textContent).toContain('Click in a cell first');
    await act(async () => sub.click());
    expect(actions).toEqual([]);
    const symbolsBtn = submenu('symbols');
    expect(symbolsBtn.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      symbolsBtn.focus();
    });
    await key(symbolsBtn, 'ArrowRight');
    expect(flyout('symbols')).toBeNull();
  });

  it('in the full menu, a disabled reason only blocks Symbols', async () => {
    await render(baseActive(), { disabledReason: 'Click in the text first' });
    await act(async () => trigger().click());
    expect(row('bold')!.getAttribute('aria-disabled')).toBeNull();
    expect(submenu('symbols').getAttribute('aria-disabled')).toBe('true');
    expect(submenu('symbols').textContent).toContain('Click in the text first');
    await act(async () => row('bold')!.click());
    expect(actions).toEqual(['bold']);
  });

  it('hides the flyout fade cue at the scroll end and shows it again when scrolled up', async () => {
    const innerH = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const protoH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 280 });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.matches?.('[data-testid$="-flyout"]')) return 500;
        return protoH?.get?.call(this) ?? 0;
      },
    });
    try {
      await act(async () => trigger().click());
      await hoverOpen('symbols');
      const fly = flyout('symbols')!;
      expect(fly).not.toBeNull();
      expect(fly.getAttribute('data-capped')).toBe('true');
      expect(document.querySelector('[data-testid="format-flyout-scroll-hint"]')).not.toBeNull();

      Object.defineProperty(fly, 'clientHeight', { configurable: true, value: 200 });
      Object.defineProperty(fly, 'scrollHeight', { configurable: true, value: 500 });
      let top = 0;
      Object.defineProperty(fly, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v: number) => {
          top = v;
        },
      });

      top = 300; // 300 + 200 >= 500 - 1
      await act(async () => {
        fly.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
      expect(document.querySelector('[data-testid="format-flyout-scroll-hint"]')).toBeNull();

      top = 10;
      await act(async () => {
        fly.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
      expect(document.querySelector('[data-testid="format-flyout-scroll-hint"]')).not.toBeNull();
    } finally {
      if (innerH) Object.defineProperty(window, 'innerHeight', innerH);
      else delete (window as { innerHeight?: number }).innerHeight;
      if (protoH) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', protoH);
    }
  });

});
