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
