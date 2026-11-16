// Sign-up email constants shared by the server and the auth pages (no server imports).

/** Sign-in error code for a right password on an account whose email link has not been used. */
export const UNVERIFIED_ERROR = 'UNVERIFIED';

/** Register and resend answer with these whatever the email, so neither says whether an account exists. */
export const REGISTER_GENERIC_MESSAGE =
  'If this email is approved for an account, a link to finish setting it up is on its way.';
export const VERIFY_RESEND_MESSAGE =
  'If this email has an account waiting to be confirmed, a new link is on its way. Check your inbox.';
export const VERIFY_RESEND_COOLDOWN_SECONDS = 60;

export const VERIFY_TOKEN_TTL_HOURS = 24;
export const VERIFY_INVALID_MESSAGE = 'This confirmation link is invalid or has expired.';
/** Wrong password on confirm. Someone who forgot (or never set) the password finishes through reset. */
export const VERIFY_WRONG_PASSWORD_MESSAGE =
  'Password is incorrect. Not the password you chose? Reset it below to finish setting up.';
