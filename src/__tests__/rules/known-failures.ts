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
  R4: each(['ps-blank', 'ps-mnt', 'custom-added-sections'], {
    reason: 'the body prints a 1.7 Warranty and Limitations heading the TOC does not list',
    fix: 'FAILURES.md F2',
    bad: { extraInBody: ['1.7'], missingFromBody: [] },
  }),
  R5: each(['trt-ro-preset', 'wet-master-ro-preset'], {
    reason: 'after Delete on 1.0 the TOC lists 1.1 to 1.2.7 with no 1.0 and the body prints an unlisted Section 1',
    fix: 'FAILURES.md F3',
    bad: { tocGaps: GAPS_FROM_2, bodyGaps: [], navGaps: GAPS_FROM_2 },
  }),
  R6: each(['wsp-ps-endurance', 'wsp-ps-blank', 'wsp-trt-blank', 'wsp-trt-default'], {
    reason: 'opening the book adds a stock attachment index table under Hardware, so the printed book changes on open',
    fix: 'FAILURES.md F4',
    bad: { addedOnOpen: ['s8: 3 -> 4'], addedOnReopen: ['s8: 4 -> 5'], printUnchanged: false },
  }),
  'R8-caps': {
    '*': {
      reason: 'revision page headers and cells print as typed (Issue, Revision, Initial draft for review)',
      fix: 'FAILURES.md F5',
      bad: ['Issue', 'Revision', 'Date', 'Revised Sections', 'Amendment / Description Of Change', 'Revision Type', 'Definition', 'Initial draft for review'],
    },
  },
  'R8-one-line': { '*': { reason: 'revision page cells wrap (white-space:normal)', fix: 'FAILURES.md F5', bad: 'every cell wraps' } },
  'R8-wording': {
    '*': {
      reason: 'the legend prints ISSUE FOR APPROVAL and the change column is Amendment / Description Of Change',
      fix: 'FAILURES.md F5',
      bad: { missing: ['ISSUED FOR APPROVAL', 'DESCRIPTION OF CHANGE'], printsIssueFor: true },
    },
  },
  'R9-pdf-pending': { '*': { reason: 'the text PDF draws a blank for ≥ ≤ Ω', fix: 'FAILURES.md F6', bad: ['\u2265', '\u2264', '\u03A9'] } },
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
