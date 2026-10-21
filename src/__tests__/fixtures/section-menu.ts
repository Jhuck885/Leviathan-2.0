import { act } from 'react';

/** The Section / Data modifiers button in el (the first one: each section has one). */
export function sectionMenuButton(el: ParentNode): HTMLButtonElement | undefined {
  return [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]')].find((b) =>
    (b.textContent || '').includes('Section / Data modifiers')
  );
}

/** Opens the section's menu (if it is closed) and returns its items, headers excluded. */
export async function sectionMenuItems(el: ParentNode): Promise<HTMLButtonElement[]> {
  const btn = sectionMenuButton(el);
  if (!btn) return [];
  if (btn.getAttribute('aria-expanded') !== 'true') await act(async () => btn.click());
  const menu = btn.parentElement?.querySelector('[role="menu"]');
  return [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [])];
}

/** The item labels the section's menu offers; the menu is closed again afterwards. */
export async function sectionMenuLabels(el: ParentNode): Promise<string[]> {
  const labels = (await sectionMenuItems(el)).map(itemLabel);
  const btn = sectionMenuButton(el);
  if (btn?.getAttribute('aria-expanded') === 'true') await act(async () => btn.click());
  return labels;
}

/** Labels of the items that can be used (unavailable items are listed but aria-disabled or disabled). */
export async function sectionMenuEnabled(el: ParentNode): Promise<string[]> {
  const labels = (await sectionMenuItems(el))
    .filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true')
    .map(itemLabel);
  const btn = sectionMenuButton(el);
  if (btn?.getAttribute('aria-expanded') === 'true') await act(async () => btn.click());
  return labels;
}

/** Opens the section's menu and chooses the item with this label (as a click on the old button did). */
export async function chooseSectionItem(el: ParentNode, label: string): Promise<void> {
  const item = (await sectionMenuItems(el)).find((b) => itemLabel(b) === label);
  if (!item) throw new Error(`no "${label}" in the Section / Data modifiers menu`);
  await act(async () => item.click());
}

/** An item's label without its reason line. */
export function itemLabel(b: HTMLButtonElement): string {
  const reason = b.getAttribute('aria-disabled') === 'true' ? b.querySelector('span.flex-col') : null;
  return ((reason ? reason.firstChild?.textContent : b.textContent) || '').trim();
}
