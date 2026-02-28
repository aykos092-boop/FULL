-- =============================================
-- Migration 003: Storage Buckets + Access Policies
-- Run AFTER migration 002
-- =============================================

-- ── Create storage buckets ────────────────────────────────────────────────────
-- NOTE: Buckets must also be created via Supabase Dashboard or CLI.
-- This SQL inserts into storage.buckets directly (works in SQL Editor).

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'documents',
    'documents',
    false,       -- PRIVATE: no direct public access
    52428800,    -- 50 MB per file max
    ARRAY[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'avatars',
    'avatars',
    true,        -- PUBLIC: avatars are readable by anyone
    5242880,     -- 5 MB max
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  )
ON CONFLICT (id) DO NOTHING;

-- ── Storage policies for 'documents' bucket ───────────────────────────────────
-- IMPORTANT: Since we use Firebase Auth (not Supabase Auth),
-- auth.uid() is NULL for our users. Therefore:
-- 1) Upload/download/delete MUST go through Edge Functions (service_role).
-- 2) We deny ALL direct client access to the documents bucket.
-- 3) The Edge Functions (profile-sync, get-signed-url, sign-document)
--    use SUPABASE_SERVICE_ROLE_KEY and handle authorization themselves.

-- Deny all direct access (security by default)
CREATE POLICY "documents_no_direct_access" ON storage.objects
  FOR ALL TO anon, authenticated
  USING (bucket_id = 'documents' AND false);

-- Allow service_role full access (used by Edge Functions)
-- service_role bypasses RLS by default, so no explicit policy needed.

-- ── Storage policies for 'avatars' bucket ────────────────────────────────────
-- Anyone can read avatars
CREATE POLICY "avatars_public_read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');

-- Only authenticated (service_role via EF) can upload avatars
CREATE POLICY "avatars_service_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars');

-- ── RLS on logistics_documents ────────────────────────────────────────────────
-- Enable RLS for documents table with role-based policies.
-- Since Firebase UIDs are TEXT (not UUID), we check via request headers
-- set by Edge Functions. For now, we keep RLS disabled and rely on
-- Edge Function-level authorization (service_role).
-- TODO: Enable RLS when migrating to Supabase Auth.

-- ALTER TABLE public.logistics_documents ENABLE ROW LEVEL SECURITY;
-- The following policies are templates for future RLS activation:

-- Carriers can only see docs for their own orders
-- CREATE POLICY "carrier_see_own_docs" ON public.logistics_documents
--   FOR SELECT TO authenticated
--   USING (
--     order_id IN (
--       SELECT id FROM orders WHERE carrier_id = current_setting('app.user_id', true)
--     )
--     OR driver_id IN (
--       SELECT id FROM drivers WHERE user_id = current_setting('app.user_id', true)
--     )
--     OR vehicle_id IN (
--       SELECT id FROM vehicles WHERE carrier_user_id = current_setting('app.user_id', true)
--     )
--   );

-- ── Indexes for storage path queries ──────────────────────────────────────────
-- Storage path pattern: documents/{order_id}/{category}/{doc_type}/{uuid}.{ext}
-- These help edge functions check permissions by path prefix.

SELECT 'Migration 003 applied: storage buckets and policies configured' AS status;
