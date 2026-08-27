/** Builder + PDF ink for section headings. Level 1 = division blue. */

export function customHeadingBar(level: 1 | 2 | 3, brandBlue?: string): string {
  return level === 1 ? brandBlue || '#00468B' : '#111111';
}

export function customHeadingInk(level: 1 | 2 | 3, brandBlue?: string): string {
  if (level === 1) return brandBlue || '#00468B';
  return '#111111';
}
