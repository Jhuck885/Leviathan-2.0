-- Verify email on signup: additive schema step. Run once on the Lev2 DB BEFORE
-- the code that reads it is deployed. Safe to re-run. Changes no existing values:
-- the new User column defaults to false, so every existing account stays active.
-- Before running: confirm the app's DB role owns "User" and "PasswordResetToken" (or holds
-- matching GRANTs on them), since the new table is given the same owner as "User" below.
-- The role running this script must be allowed to ALTER ... OWNER to that role.
BEGIN;
ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "emailVerifyPending" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public."EmailVerificationToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailVerificationToken_tokenHash_key" ON public."EmailVerificationToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "EmailVerificationToken_userId_idx" ON public."EmailVerificationToken"("userId");
-- Same owner as "User", so the app's DB role can use the new table.
DO $$ BEGIN
  EXECUTE format('ALTER TABLE public."EmailVerificationToken" OWNER TO %I',
    (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'User'));
END $$;
COMMIT;
-- Checks (expect 0, 1, 2):
SELECT count(*) FROM public."User" WHERE "emailVerifyPending";
SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'EmailVerificationToken';
SELECT count(*) FROM pg_indexes WHERE tablename = 'EmailVerificationToken' AND indexname IN ('EmailVerificationToken_tokenHash_key', 'EmailVerificationToken_userId_idx');
