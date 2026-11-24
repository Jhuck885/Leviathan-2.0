// Rules main breaks today. Each entry turns that rule's test into an expected failure (it.fails), so the
// suite stays green on main and turns red the moment the behaviour changes either way: a fix must
// delete its entry here in the same change. RULES.md and FAILURES.md give the repro and the fix plan.
export type KnownFailure = { reason: string; fix: string };

/** rule id -> case key ('*' for every case) -> why it fails on main. */
export const KNOWN_FAILURES: Record<string, Record<string, KnownFailure>> = {
  // Delete on 1.0 keeps its added sections; they stay numbered 1.x under an unlisted "Section 1".
  R5: Object.fromEntries(
    ['trt-ro-preset', 'wet-master-ro-preset'].map((k) => [
      k,
      { reason: 'after Delete on 1.0 the TOC lists 1.1 to 1.2.7 with no 1.0 and the body prints an unlisted Section 1', fix: 'FAILURES.md F3' },
    ])
  ),
  'R15-late-l1': {
    'trt-ro-preset': { reason: 'after Delete on 1.0, a level-1 added section at 1.6 drops the 9 added sections before it from the body', fix: 'the print-drop PR (branch lev2-print-drop-fix)' },
  },
};

export function knownFailure(rule: string, key = '*'): KnownFailure | undefined {
  const r = KNOWN_FAILURES[rule];
  return r ? r[key] || r['*'] : undefined;
}
