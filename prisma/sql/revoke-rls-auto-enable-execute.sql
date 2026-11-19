-- Close API access to public.rls_auto_enable(). Run once on the Lev2 DB (Supabase SQL
-- editor, as postgres). Safe to re-run. Changes no rows, tables or functions.
--
-- Why: rls_auto_enable() is the SECURITY DEFINER function behind the "ensure_rls" event
-- trigger (turns on RLS for each new table in public). Supabase's default grants gave
-- EXECUTE to PUBLIC, anon and authenticated, so the API lists it at /rest/v1/rpc/rls_auto_enable
-- (advisor lints 0028 and 0029). Nothing in this app calls it; the event trigger does not
-- need these grants (Postgres does not check EXECUTE when an event trigger fires).
-- Kept: postgres (owner) and service_role.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
COMMIT;
-- Checks (expect false, false, false, true, true; and ensure_rls still enabled = 'O'):
SELECT has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE');
SELECT has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE');
SELECT bool_or(grantee = 0) FROM pg_proc, aclexplode(proacl) WHERE oid = 'public.rls_auto_enable()'::regprocedure;
SELECT has_function_privilege('postgres', 'public.rls_auto_enable()', 'EXECUTE');
SELECT has_function_privilege('service_role', 'public.rls_auto_enable()', 'EXECUTE');
SELECT evtenabled FROM pg_event_trigger WHERE evtname = 'ensure_rls';
-- Rollback (restores the old grants exactly):
-- GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC, anon, authenticated;
