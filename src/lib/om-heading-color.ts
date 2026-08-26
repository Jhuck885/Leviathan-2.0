/** Builder + PDF ink for a custom section heading. */
export function customHeadingBar(level: 1 | 2 | 3): string {
  return level === 1 ? '#1C1C1C' : '#1565A3';
}

export function customHeadingInk(level: 1 | 2 | 3, brandBlue: string): string {
  return level === 1 ? '#1C1C1C' : level === 2 || level === 3 ? '#111111' : brandBlue;
}
