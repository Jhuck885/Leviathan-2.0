'use client';

import { checkPasswordRules } from '@/lib/password-policy';

/**
 * Live password checklist. Each rule shows a distinct glyph plus hidden
 * "met"/"not met" text, so state never relies on colour alone; a polite
 * live region announces the running count while typing.
 */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  const rules = checkPasswordRules(password).filter((r) => r.id !== 'maxBytes' || !r.met);
  const core = rules.filter((r) => r.id !== 'maxBytes');
  const metCount = core.filter((r) => r.met).length;
  const tooLong = rules.some((r) => r.id === 'maxBytes');

  return (
    <div className="mb-4 -mt-2">
      <ul id={id} aria-label="Password rules" className="space-y-1 text-[13px]">
        {rules.map((r) => (
          <li
            key={r.id}
            className={`flex items-start gap-2 ${r.met ? 'text-green-800' : 'text-gray-600'}`}
          >
            <span
              aria-hidden="true"
              className={`w-4 shrink-0 text-center font-bold ${r.met ? '' : 'text-[#6B7280]'}`}
            >
              {r.met ? '✓' : r.id === 'maxBytes' ? '✕' : '○'}
            </span>
            <span>
              {r.label}
              <span className="sr-only">{r.met ? ' (met)' : ' (not met)'}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {password
          ? `${metCount} of ${core.length} password rules met${tooLong ? '. Password is too long' : ''}.`
          : ''}
      </p>
    </div>
  );
}
