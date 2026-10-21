import { act } from 'react';

/** The Section / Data Modifiers button in el (the first one: each section has one). */
export function sectionMenuButton(el: ParentNode): HTMLButtonElement | undefined {
  return [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]')].find((b) =>
    (b.textContent || '').includes('Section / Data Modifiers')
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
  const labels = (await sectionMenuItems(el)).map((b) => (b.textContent || '').trim());
  const btn = sectionMenuButton(el);
  if (btn?.getAttribute('aria-expanded') === 'true') await act(async () => btn.click());
  return labels;
}

/** Opens the section's menu and chooses the item with this label (as a click on the old button did). */
export async function chooseSectionItem(el: ParentNode, label: string): Promise<void> {
  const item = (await sectionMenuItems(el)).find((b) => (b.textContent || '').trim() === label);
  if (!item) throw new Error(`no "${label}" in the Section / Data Modifiers menu`);
  await act(async () => item.click());
}
