import { createElement, type ReactNode } from 'react';

/** Shared indent/outdent icons for RichTextArea — used by OMM, WSP, MNT, Blank, custom sections. */
function TabArrow({ outdent }: { outdent?: boolean }): ReactNode {
  return createElement(
    'svg',
    {
      width: 14,
      height: 14,
      viewBox: '0 0 16 16',
      fill: 'none',
      'aria-hidden': true,
      focusable: false,
      style: outdent ? { transform: 'scaleX(-1)' } : undefined,
    },
    createElement('path', {
      d: 'M2.5 2.5v11M5.5 8h8M10.5 5l3 3-3 3',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    })
  );
}

export const INDENT_ICON: ReactNode = createElement(TabArrow, { outdent: false });
export const OUTDENT_ICON: ReactNode = createElement(TabArrow, { outdent: true });
