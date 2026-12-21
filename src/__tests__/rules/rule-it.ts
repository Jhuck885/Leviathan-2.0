import { expect, it } from 'vitest';
import { knownFailure, type KnownFailure } from './known-failures';

export type RuleCheck = {
  known?: KnownFailure;
  /** The rule's verdict: `observed` must equal `good`, or, while main still breaks the rule, exactly the recorded bad state. */
  verdict: (observed: unknown, good: unknown) => void;
};

/**
 * One rule check. Every part of the test runs normally, so a crash or any other change fails it. A rule
 * main still breaks is listed in known-failures.ts with the exact bad state main prints today; its
 * verdict must match that state exactly, so a fix (or a different breakage) turns the test red until
 * the entry is removed or updated.
 */
export function ruleIt(rule: string, key: string, name: string, fn: (c: RuleCheck) => unknown | Promise<unknown>, timeout = 120_000) {
  const known = knownFailure(rule, key);
  const title = known ? `${name} [known failure on main: ${known.reason}; fixed by ${known.fix}]` : name;
  it(
    title,
    async () => {
      let judged = false;
      await fn({
        known,
        verdict: (observed, good) => {
          judged = true;
          if (known) expect(observed, `exact current bad state (${known.fix})`).toEqual(known.bad);
          else expect(observed).toEqual(good);
        },
      });
      if (known && !judged) throw new Error(`${rule}/${key} is listed as a known failure but the test never reached its verdict`);
    },
    timeout
  );
}
