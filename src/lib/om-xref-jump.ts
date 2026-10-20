import { flashCanvasSection } from './om-section-text';
import { resolveXref, xrefCanvasSpot, type XrefModel } from './om-xref';

export type XrefJumpDeps = {
  /** Opens the canvas major (and its sub groups) so the target section renders. */
  openMajor: (major: number) => void;
  notice: (message: string) => void;
  /** Runs after the opened major has rendered. */
  later?: (fn: () => void) => void;
};

/** Ctrl/Cmd+click on a cross-reference in the builder: scroll to the section and outline it briefly. */
export function jumpToXref(id: string, model: XrefModel, deps: XrefJumpDeps): void {
  const r = resolveXref(id, model);
  const spot = r.state === 'ok' ? xrefCanvasSpot(id, model) : null;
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
    if (!flashCanvasSection(spot.keys)) deps.notice(`${r.label} is not shown on the canvas.`);
  });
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
