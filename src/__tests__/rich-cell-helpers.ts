import { act } from 'react';
import { domPosAt, richCellHandle } from '@/lib/om-cell-rich';

type Field = HTMLInputElement | HTMLTextAreaElement;

/** A table field's stored text: a plain field's value or a rich cell editor's raw text. */
export function fieldValue(el: Element): string {
  const rich = richCellHandle(el);
  return rich ? rich.value() : (el as Field).value;
}

/** Table cell / header / title-row fields under `root`, plain or rich. */
export function tableFields(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('table textarea, table input[type=text], table [data-om-rich-cell]')];
}

export function findTableField(root: ParentNode, text: string): HTMLElement {
  return tableFields(root).find((el) => fieldValue(el) === text)!;
}

/** Puts the selection on raw offsets [start, end) of a plain or rich field. */
export function setFieldSelection(el: HTMLElement, start: number, end: number) {
  if (!richCellHandle(el)) {
    (el as Field).setSelectionRange(start, end);
    return;
  }
  const sel = el.ownerDocument.getSelection()!;
  const a = domPosAt(el, start);
  const b = domPosAt(el, end);
  const r = el.ownerDocument.createRange();
  r.setStart(a.node, a.offset);
  r.setEnd(b.node, b.offset);
  sel.removeAllRanges();
  sel.addRange(r);
  // The editor reads its selection on keyup (as after arrow keys).
  el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
}

export async function selectTableField(el: HTMLElement, start: number, end: number) {
  await act(async () => {
    el.focus();
    setFieldSelection(el, start, end);
    el.dispatchEvent(new Event('select', { bubbles: true }));
  });
}
