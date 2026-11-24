// Rules main still breaks. Each entry records the exact bad state main prints today: the rule's
// verdict must equal `bad` exactly while every other check in the test runs normally, so a crash, a
// fix or a different breakage turns the test red. A fix deletes its entry in the same change.
// RULES.md and FAILURES.md give the repro and the fix plan.
export type KnownFailure = { reason: string; fix: string; bad: unknown };

/** Top-level numbers 2 to 13 where 1 to 12 belong: the TOC and nav have no 1 after Delete on 1.0. */
const GAPS_FROM_2 = Array.from({ length: 12 }, (_, i) => `${i + 2} (expected ${i + 1})`);

const each = (keys: string[], f: KnownFailure) => Object.fromEntries(keys.map((k) => [k, f]));

/** rule id -> case key ('*' for every case) -> the exact state main prints today. */
export const KNOWN_FAILURES: Record<string, Record<string, KnownFailure>> = {
  R5: each(['trt-ro-preset', 'wet-master-ro-preset'], {
    reason: 'after Delete on 1.0 the TOC lists 1.1 to 1.2.7 with no 1.0 and the body prints an unlisted Section 1',
    fix: 'FAILURES.md F3',
    bad: { tocGaps: GAPS_FROM_2, bodyGaps: [], navGaps: GAPS_FROM_2 },
  }),
  'R15-late-l1': {
    'trt-ro-preset': {
      reason: 'after Delete on 1.0, a level-1 added section at 1.6 drops the 9 added sections before it from the body',
      fix: 'the print-drop PR (branch lev2-print-drop-fix)',
      bad: ['1.1', '1.2', '1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.2.6', '1.2.7'],
    },
  },
};

export function knownFailure(rule: string, key = '*'): KnownFailure | undefined {
  const r = KNOWN_FAILURES[rule];
  return r ? r[key] || r['*'] : undefined;
}
