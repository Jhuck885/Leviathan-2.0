/**
 * New ids for added sections ('c'), pages ('pg') and text boxes ('tb'): the prefix, the time, a random part and a
 * counter, each a fixed width, so two ids made in the same millisecond (or with the same random draw) still differ.
 * Nothing reads the parts back; the prefix stays because pages are recognised by 'pg'.
 */
let counter = 0;

export function newCustomId(prefix: 'c' | 'pg' | 'tb', taken?: Iterable<string>): string {
  const used = taken ? new Set(taken) : null;
  for (;;) {
    counter = (counter + 1) % 10000;
    const rand = String(Math.floor(Math.random() * 1000) % 1000).padStart(3, '0');
    const id = `${prefix}${Date.now()}${rand}${String(counter).padStart(4, '0')}`;
    if (!used?.has(id)) return id;
  }
}

/**
 * Every id a book already uses, for `newCustomId`'s `taken`: its added sections and pages (`customs`, a bucket map or a
 * list) and every item in its media (text boxes, tables, figures, alerts and the rest), plus the media's section keys.
 */
export function bookIds(
  customs?: Record<string | number, readonly { id: string }[]> | readonly { id: string }[] | null,
  mediaMap?: Record<string, unknown> | null
): string[] {
  const ids: string[] = [];
  const list = Array.isArray(customs) ? customs : Object.values(customs || {}).flat();
  list.forEach((c) => c && typeof c.id === 'string' && ids.push(c.id));
  Object.entries(mediaMap || {}).forEach(([key, m]) => {
    ids.push(key);
    if (!m || typeof m !== 'object') return;
    Object.values(m as Record<string, unknown>).forEach((v) => {
      const items = Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
      items.forEach((it) => {
        const id = it && typeof it === 'object' ? (it as { id?: unknown }).id : undefined;
        if (typeof id === 'string') ids.push(id);
      });
    });
  });
  return ids;
}
