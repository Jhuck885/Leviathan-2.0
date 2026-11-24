import { it } from 'vitest';
import { knownFailure } from './known-failures';

/** One rule check; listed known failures run as it.fails (green while main still breaks the rule). */
export function ruleIt(rule: string, key: string, name: string, fn: () => unknown | Promise<unknown>, timeout = 120_000) {
  const known = knownFailure(rule, key);
  if (known) it.fails(`${name} [known failure on main: ${known.reason}; fixed by ${known.fix}]`, fn, timeout);
  else it(name, fn, timeout);
}
