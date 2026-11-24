// Rules main breaks today. Each entry turns that rule's test into an expected failure (it.fails), so the
// suite stays green on main and turns red the moment the behaviour changes either way: a fix must
// delete its entry here in the same change. RULES.md and FAILURES.md give the repro and the fix plan.
export type KnownFailure = { reason: string; fix: string };

/** rule id -> case key ('*' for every case) -> why it fails on main. */
export const KNOWN_FAILURES: Record<string, Record<string, KnownFailure>> = {
  // Every builder: an uploaded cover logo is not used by the page headers (they keep the brand logo).
  'R1-chosen': { '*': { reason: 'page headers print the brand logo, not the logo chosen for the book', fix: 'the one-logo PR (branch lev2-one-logo)' } },
  // PS books whose outline has no 1.7 row print a "1.7 Warranty and Limitations" heading the TOC and nav never list.
  R4: Object.fromEntries(
    ['ps-blank', 'ps-mnt', 'custom-added-sections'].map((k) => [
      k,
      { reason: 'the body prints a 1.7 Warranty and Limitations heading the TOC does not list', fix: 'FAILURES.md F2' },
    ])
  ),
  // Delete on 1.0 keeps its added sections; they stay numbered 1.x under an unlisted "Section 1".
  R5: Object.fromEntries(
    ['trt-ro-preset', 'wet-master-ro-preset'].map((k) => [
      k,
      { reason: 'after Delete on 1.0 the TOC lists 1.1 to 1.2.7 with no 1.0 and the body prints an unlisted Section 1', fix: 'FAILURES.md F3' },
    ])
  ),
  // Opening a Written Spec book adds another stock attachment index table under Hardware.
  R6: Object.fromEntries(
    ['wsp-ps-endurance', 'wsp-ps-blank', 'wsp-trt-blank', 'wsp-trt-default'].map((k) => [
      k,
      { reason: 'opening the book adds a stock attachment index table, so the printed book changes on open', fix: 'FAILURES.md F4' },
    ])
  ),
  'R8-caps': { '*': { reason: 'revision page headers and cells print as typed (Issue, Revision, Initial draft for review)', fix: 'FAILURES.md F5' } },
  'R8-one-line': { '*': { reason: 'revision page cells wrap (white-space:normal)', fix: 'FAILURES.md F5' } },
  'R8-wording': { '*': { reason: 'the legend prints ISSUE FOR APPROVAL and the change column is Amendment / Description Of Change', fix: 'FAILURES.md F5' } },
  'R9-pdf-pending': { '*': { reason: 'the text PDF draws a blank for ≥ ≤ Ω', fix: 'FAILURES.md F6' } },
  'R15-late-l1': {
    'trt-ro-preset': { reason: 'after Delete on 1.0, a level-1 added section at 1.6 drops the 9 added sections before it from the body', fix: 'the print-drop PR (branch lev2-print-drop-fix)' },
  },
};

export function knownFailure(rule: string, key = '*'): KnownFailure | undefined {
  const r = KNOWN_FAILURES[rule];
  return r ? r[key] || r['*'] : undefined;
}
