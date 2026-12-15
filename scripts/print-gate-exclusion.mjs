/**
 * Checks the print gate's exclusion list (print-gate.excluded.json). A usable list has ids, every
 * required off-limits id, and the required number patterns CORTEX, FB-CTX and 0562.
 */

export const REQUIRED_IDS = [
  'cmxdj5nou0001l507ubv0c4du',
  'cmvjxhbgo000fjy08ly1g87bi',
  'cmvposv1f000dl208utp7m9s5',
  'cmvqqxj0f0001ld07jb6ddlbl',
  'cmvqqzs7e0003ld07crquerqy',
  'cmwmicggv0000l608gtwikoin',
  'cmvfpdjaf0001ia08z8yh8xh3',
  'cmvgz1fib0000l608bz18teh5',
  'cmvsuuipk0001l108vkf2eb44',
  'cmwwbcftd0002l407i6k91g9s',
  'cmx9dgw3s0006l908j15izln9',
  'cmxf0arok0002l008rnbewy2b',
  'cmxf8uxhk0002l208zsbzcj5p',
];
export const REQUIRED_PATTERNS = ['CORTEX', 'FB-CTX', '0562'];

/** Why a list can't be used, or null when it can. Messages name no book. */
export function exclusionListProblem(list) {
  if (!list || typeof list !== 'object') return 'exclusion list unreadable';
  if (!Array.isArray(list.ids) || list.ids.length === 0) return 'exclusion list has no ids';
  if (REQUIRED_IDS.some((id) => !list.ids.includes(id))) return 'exclusion list lacks a required id';
  const pats = Array.isArray(list.numberContains) ? list.numberContains.map((p) => String(p).toUpperCase()) : [];
  if (REQUIRED_PATTERNS.some((p) => !pats.includes(p))) return 'exclusion list lacks a required number pattern';
  return null;
}

