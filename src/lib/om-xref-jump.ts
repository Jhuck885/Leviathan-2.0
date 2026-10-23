import { flashCanvasSection } from './om-section-text';
import { resolveXref, xrefCanvasSpot, xrefFullPage, type XrefModel } from './om-xref';

export type XrefJumpDeps = {
  /** Opens the canvas major (and its sub groups) so the target section renders. */
  openMajor: (major: number) => void;
  notice: (message: string) => void;
  /** Runs after the opened major has rendered. */
  later?: (fn: () => void) => void;
  /** false: scroll only, no outline (the navigation pane's heading clicks). */
  outline?: boolean;
  /** true: a major's own section lands its "Section n" bar under the strip (level-1 heading jumps). */
  bar?: boolean;
};

/** Ctrl/Cmd+click on a cross-reference in the builder: scroll to the section and outline it briefly. */
export function jumpToXref(id: string, model: XrefModel, deps: XrefJumpDeps): void {
  const r = resolveXref(id, model);
  const page = r.state === 'missing' ? xrefFullPage(id, model) : null;
  const spot = r.state === 'ok' || page ? xrefCanvasSpot(id, model) : null;
  const name = page ? (page.title ? `The full page "${page.title}"` : 'That full page') : r.label;
  if (!spot) {
    deps.notice(
      r.state === 'hidden'
        ? `${r.label} is hidden, so there is nothing to go to.`
        : 'The referenced section was deleted, so there is nothing to go to.'
    );
    return;
  }
  deps.openMajor(spot.major);
  (deps.later || ((fn) => window.setTimeout(fn, 140)))(() => {
    if (!flashCanvasSection(spot.keys, 3000, { outline: deps.outline, bar: deps.bar })) deps.notice(`${name} is not shown on the canvas.`);
  });
}

/** True on macOS and iOS, where the link gesture is Cmd+click. */
export function isMacPlatform(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  const data = (nav as (Navigator & { userAgentData?: { platform?: string } }) | undefined)?.userAgentData;
  return /mac|iphone|ipad|ipod/i.test(data?.platform || nav?.platform || '');
}

/** How to go to a reference's section from the editor, with this platform's keys. */
export function xrefJumpHint(mac = isMacPlatform()): string {
  return mac ? 'Cmd+click or Option+Enter' : 'Ctrl+click or Alt+Enter';
}

type SetOpen<K extends string | number> = (fn: (prev: Record<K, boolean>) => Record<K, boolean>) => void;

/** Opens one canvas major and every sub group in it, leaving the rest as they are. */
export function openCanvasMajor(
  major: number,
  sectionGroups: { major: number; subs: { key: string }[] }[],
  setOpenMajors: SetOpen<number>,
  setOpenSubs: SetOpen<string>
): void {
  setOpenMajors((prev) => ({ ...prev, [major]: true }));
  setOpenSubs((prev) => {
    const next = { ...prev };
    sectionGroups.filter((g) => g.major === major).forEach((g) => g.subs.forEach((s) => (next[s.key] = true)));
    return next;
  });
}
