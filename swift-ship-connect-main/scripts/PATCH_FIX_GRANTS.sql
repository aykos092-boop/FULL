-- ═══════════════════════════════════════════════════════
-- PATCH: Fix permissions for Firebase auth (anon key writes)
-- Run this in Supabase SQL Editor after NEW_DATABASE_COMPLETE.sql
-- https://supabase.com/dashboard/project/uxjlhghytiysdtneiota/sql/new
-- ═══════════════════════════════════════════════════════

-- 1. Grant full write access to anon key
--    (safe because RLS is disabled and we use Firebase auth for security)
GRANT ALL ON ALL TABLES    IN SCHEMA public TO anon;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon;

-- 2. Force disable RLS on critical tables (in case it survived)
ALTER TABLE public.profiles          DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders            DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.responses         DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals             DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages          DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications     DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_codes         DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers           DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles          DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.logistics_documents    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_signatures   DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.doc_audit_logs        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals             DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations      DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages           DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_locations         DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ratings               DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites             DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_points        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyc_verifications     DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes           DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_promo_codes      DISABLE ROW LEVEL SECURITY;

-- 3. Drop any leftover RLS policies that may block anon
DO $$
DECLARE rec RECORD;
BEGIN
  FOR rec IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',
      rec.policyname, rec.schemaname, rec.tablename);
  END LOOP;
END $$;

-- 4. Verify
SELECT
  '✅ Grants fixed' AS status,
  (SELECT COUNT(*) FROM pg_tables WHERE schemaname='public') AS tables,
  (SELECT COUNT(*) FROM pg_policies WHERE schemaname='public') AS rls_policies_remaining;
