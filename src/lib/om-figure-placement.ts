import type { SectionImage } from './om-media';

export type FigurePlacement = 'before' | 'after';

export function figurePlacement(img: SectionImage): FigurePlacement {
  return img.placement === 'before' ? 'before' : 'after';
}

export function figuresOn(
  images: SectionImage[] | undefined,
  side: FigurePlacement
): SectionImage[] {
  return (images || []).filter((img) => figurePlacement(img) === side);
}

/**
 * Visual order in a section: [before figures] [body text] [after figures].
 * Up on the first after-figure crosses above the text.
 * Down on the last before-figure crosses below the text.
 * Cannot pass the section heading.
 */
export function moveFigureAcrossText(
  images: SectionImage[],
  id: string,
  dir: -1 | 1
): SectionImage[] {
  const before = figuresOn(images, 'before');
  const after = figuresOn(images, 'after');
  const slots: string[] = [...before.map((i) => i.id), '__TEXT__', ...after.map((i) => i.id)];
  const idx = slots.indexOf(id);
  if (idx < 0) return images;
  const next = idx + dir;
  if (next < 0 || next >= slots.length) return images;

  if (slots[next] === '__TEXT__') {
    const now = figurePlacement(images.find((i) => i.id === id)!);
    const flip: FigurePlacement = now === 'before' ? 'after' : 'before';
    const moved = images.find((i) => i.id === id)!;
    const rest = images.filter((i) => i.id !== id);
    const b = figuresOn(rest, 'before');
    const a = figuresOn(rest, 'after');
    if (flip === 'before') return [...b, { ...moved, placement: 'before' }, ...a];
    return [...b, { ...moved, placement: 'after' }, ...a];
  }

  const otherId = slots[next];
  const side = figurePlacement(images.find((i) => i.id === id)!);
  const group = side === 'before' ? [...before] : [...after];
  const gi = group.findIndex((i) => i.id === id);
  const gj = group.findIndex((i) => i.id === otherId);
  if (gi < 0 || gj < 0) return images;
  const tmp = group[gi];
  group[gi] = group[gj];
  group[gj] = tmp;
  if (side === 'before') return [...group, ...after];
  return [...before, ...group];
}
