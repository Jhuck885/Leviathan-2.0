/**
 * Builder changes made by a button (Restore removed, Restore all, Undo) fire no input or change
 * event, so the page's unsaved-changes flag (OmBuilderClient) would not see them. They call
 * markBuilderEdited, and the page listens for OM_BUILDER_EDITED.
 */
export const OM_BUILDER_EDITED = 'om-builder-edited';

export function markBuilderEdited(): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new Event(OM_BUILDER_EDITED));
}
