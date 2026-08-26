export type OverridesLike = {
  titles?: Record<string, string>;
  hidden?: string[];
  numbers?: Record<string, string>;
};

export function mergeSectionOverrides(a?: unknown, b?: unknown): OverridesLike {
  const A = (a && typeof a === 'object' ? a : {}) as OverridesLike;
  const B = (b && typeof b === 'object' ? b : {}) as OverridesLike;
  return {
    titles: { ...(B.titles || {}), ...(A.titles || {}) },
    numbers: { ...(B.numbers || {}), ...(A.numbers || {}) },
    hidden: Array.from(new Set([...(A.hidden || []), ...(B.hidden || [])])),
  };
}
