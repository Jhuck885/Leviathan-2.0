-- Error visibility (audit P1-6/P1-8): additive schema step for the capped crash log.
-- NOT applied by deploys. Run once on the Lev2 DB only after it is approved; the app works
-- without it (reports still go to the runtime log as one JSON line; /errors says it is not set up).
-- Safe to re-run. Changes no existing table or value.
-- Before running: confirm the app's DB role owns "User" (the new table is given the same owner),
-- and the role running this script may ALTER ... OWNER to that role.
BEGIN;
CREATE TABLE IF NOT EXISTS public."ClientErrorLog" (
    "id" TEXT NOT NULL,
    "where" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "userAgent" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientErrorLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ClientErrorLog_createdAt_idx" ON public."ClientErrorLog"("createdAt");
-- Server-only table (Prisma): RLS on with no policies, like the other server-only tables, so the
-- public API roles cannot read it.
ALTER TABLE public."ClientErrorLog" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  EXECUTE format('ALTER TABLE public."ClientErrorLog" OWNER TO %I',
    (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'User'));
END $$;
COMMIT;
-- Checks (expect 1, 1, true):
SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ClientErrorLog';
SELECT count(*) FROM pg_indexes WHERE tablename = 'ClientErrorLog' AND indexname = 'ClientErrorLog_createdAt_idx';
SELECT relrowsecurity FROM pg_class WHERE oid = 'public."ClientErrorLog"'::regclass;
