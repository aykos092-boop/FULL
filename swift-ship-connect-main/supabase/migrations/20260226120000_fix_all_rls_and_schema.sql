-- ═══════════════════════════════════════════════════════════════════════════
-- FIX ALL — Run this ONCE in Supabase SQL Editor to fix all 400/404 errors
-- https://supabase.com/dashboard → Your Project → SQL Editor → New query
-- Paste this entire file and click Run
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. DISABLE RLS on all core tables (app uses Firebase auth, not Supabase) ──
ALTER TABLE public.profiles        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles      DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders          DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.responses       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals           DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_locations   DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ratings         DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes     DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_usages    DISABLE ROW LEVEL SECURITY;

-- Also disable on tables that may or may not exist yet (wrapped safely)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='otp_codes') THEN
    EXECUTE 'ALTER TABLE public.otp_codes DISABLE ROW LEVEL SECURITY';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='notifications') THEN
    EXECUTE 'ALTER TABLE public.notifications DISABLE ROW LEVEL SECURITY';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='documents') THEN
    EXECUTE 'ALTER TABLE public.documents DISABLE ROW LEVEL SECURITY';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='subscription_plans') THEN
    EXECUTE 'ALTER TABLE public.subscription_plans DISABLE ROW LEVEL SECURITY';
  END IF;
END $$;

-- ─── 2. GRANT permissions to all roles ───────────────────────────────────────
GRANT ALL ON ALL TABLES    IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

-- ─── 3. FIX promo_usages: user_id must be TEXT (not UUID) for Firebase UIDs ──
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='promo_usages' AND column_name='user_id'
      AND data_type='uuid'
  ) THEN
    ALTER TABLE public.promo_usages ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
  END IF;
END $$;

-- ─── 4. ADD missing columns to orders ────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS photo_urls         TEXT[],
  ADD COLUMN IF NOT EXISTS client_price       DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS client_phone       TEXT,
  ADD COLUMN IF NOT EXISTS pickup_lat         DECIMAL(10,8),
  ADD COLUMN IF NOT EXISTS pickup_lng         DECIMAL(11,8),
  ADD COLUMN IF NOT EXISTS pickup_place_id    TEXT,
  ADD COLUMN IF NOT EXISTS delivery_lat       DECIMAL(10,8),
  ADD COLUMN IF NOT EXISTS delivery_lng       DECIMAL(11,8),
  ADD COLUMN IF NOT EXISTS delivery_place_id  TEXT,
  ADD COLUMN IF NOT EXISTS is_international   BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS price_estimate     DECIMAL(12,2);

-- ─── 5. ADD missing columns to responses ─────────────────────────────────────
ALTER TABLE public.responses
  ADD COLUMN IF NOT EXISTS carrier_phone TEXT;

-- ─── 6. ADD missing columns to messages ──────────────────────────────────────
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS file_url  TEXT,
  ADD COLUMN IF NOT EXISTS file_type TEXT;

-- ─── 7. ADD missing columns to profiles ──────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_method   TEXT DEFAULT 'firebase',
  ADD COLUMN IF NOT EXISTS telegram_id   TEXT,
  ADD COLUMN IF NOT EXISTS username      TEXT,
  ADD COLUMN IF NOT EXISTS referral_code TEXT,
  ADD COLUMN IF NOT EXISTS email         TEXT,
  ADD COLUMN IF NOT EXISTS email_verified   BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS phone_verified   BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS role          TEXT DEFAULT 'client';

-- ─── 8. CREATE support_chats table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_chats (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  status     TEXT DEFAULT 'open',
  subject    TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS subject    TEXT;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now() NOT NULL;

ALTER TABLE public.support_chats DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.support_chats TO anon, authenticated, service_role;

-- ─── 9. CREATE support_messages table ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id    UUID REFERENCES public.support_chats(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  file_url   TEXT,
  is_system  BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS file_url  TEXT;
ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT false;

ALTER TABLE public.support_messages DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.support_messages TO anon, authenticated, service_role;

-- ─── 10. INDEXES ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_support_chats_user_id  ON public.support_chats(user_id);
CREATE INDEX IF NOT EXISTS idx_support_chats_status   ON public.support_chats(status);
CREATE INDEX IF NOT EXISTS idx_support_chats_updated  ON public.support_chats(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_messages_chat  ON public.support_messages(chat_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_messages_sender ON public.support_messages(sender_id);

-- ─── 11. REALTIME ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_messages;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chats;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- ─── 12. STORAGE BUCKET for chat file uploads ────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-files', 'chat-files', true, 52428800,
  ARRAY[
    'image/jpeg','image/png','image/gif','image/webp','image/svg+xml','image/heic',
    'video/mp4','video/webm','video/ogg','video/quicktime',
    'application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip','application/x-rar-compressed',
    'text/plain','text/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public          = true,
  file_size_limit = 52428800;

-- ─── 13. STORAGE POLICIES ────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='chat-files public insert') THEN
    CREATE POLICY "chat-files public insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'chat-files');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='chat-files public select') THEN
    CREATE POLICY "chat-files public select" ON storage.objects FOR SELECT USING (bucket_id = 'chat-files');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='chat-files public update') THEN
    CREATE POLICY "chat-files public update" ON storage.objects FOR UPDATE USING (bucket_id = 'chat-files');
  END IF;
END $$;

-- ─── 14. VERIFY ───────────────────────────────────────────────────────────────
SELECT
  t.tablename,
  t.rowsecurity AS rls_enabled,
  COUNT(p.policyname) AS policy_count
FROM pg_tables t
LEFT JOIN pg_policies p ON p.tablename = t.tablename AND p.schemaname = 'public'
WHERE t.schemaname = 'public'
  AND t.tablename IN ('orders','profiles','user_roles','deals','responses','messages',
                      'ai_conversations','support_chats','support_messages','promo_usages')
GROUP BY t.tablename, t.rowsecurity
ORDER BY t.tablename;
