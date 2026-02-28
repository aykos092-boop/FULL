-- ═══════════════════════════════════════════════════════════════════════════
-- SUPPORT CHAT TABLES + ADMIN USER SETUP
-- Run this entire script in your Supabase SQL Editor:
-- https://supabase.com/dashboard → Project → SQL Editor → New query
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Support Chats table ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_chats (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  status     TEXT DEFAULT 'open',   -- 'open' | 'resolved'
  subject    TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ─── 2. Support Messages table ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id    UUID REFERENCES public.support_chats(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  file_url   TEXT,
  is_system  BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ─── 2b. Add missing columns if table already existed without them ────────────
ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS file_url  TEXT;
ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT false;
ALTER TABLE public.support_chats    ADD COLUMN IF NOT EXISTS subject   TEXT;
ALTER TABLE public.support_chats    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now() NOT NULL;

-- ─── 3. Indexes ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_support_chats_user_id
  ON public.support_chats(user_id);
CREATE INDEX IF NOT EXISTS idx_support_chats_status
  ON public.support_chats(status);
CREATE INDEX IF NOT EXISTS idx_support_chats_updated
  ON public.support_chats(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_messages_chat_id
  ON public.support_messages(chat_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_messages_sender
  ON public.support_messages(sender_id);

-- ─── 4. Disable RLS (Firebase auth is used, not Supabase auth) ───────────────
ALTER TABLE public.support_chats    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages DISABLE ROW LEVEL SECURITY;

-- ─── 5. Permissions ──────────────────────────────────────────────────────────
GRANT ALL ON public.support_chats    TO anon, authenticated, service_role;
GRANT ALL ON public.support_messages TO anon, authenticated, service_role;

-- ─── 6. Realtime ─────────────────────────────────────────────────────────────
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
END;
$$;

-- ─── 7. Storage bucket for file uploads (50 MB limit for videos) ─────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-files',
  'chat-files',
  true,
  52428800,
  ARRAY[
    'image/jpeg','image/png','image/gif','image/webp','image/svg+xml','image/heic',
    'video/mp4','video/webm','video/ogg','video/quicktime',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip','application/x-rar-compressed',
    'text/plain','text/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public           = true,
  file_size_limit  = 52428800;

-- ─── 8. Storage RLS policies on storage.objects (correct Supabase way) ────────
-- Allow anyone to upload files to chat-files bucket
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'chat-files public insert'
  ) THEN
    CREATE POLICY "chat-files public insert"
      ON storage.objects FOR INSERT
      WITH CHECK (bucket_id = 'chat-files');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'chat-files public select'
  ) THEN
    CREATE POLICY "chat-files public select"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'chat-files');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'chat-files public update'
  ) THEN
    CREATE POLICY "chat-files public update"
      ON storage.objects FOR UPDATE
      USING (bucket_id = 'chat-files');
  END IF;
END;
$$;


-- ═══════════════════════════════════════════════════════════════════════════
-- ADMIN USER SETUP  (OPTIONAL — only run after registering in the app)
-- ─────────────────────────────────────────────────────────────────────────
-- Steps to make yourself an admin:
-- 1. Register in the app with any email/password
-- 2. Open Firebase Console → Authentication → Users → copy your User UID
-- 3. Run these two statements with your real UID (replace the placeholder):
--
-- INSERT INTO public.profiles (user_id, full_name, email, role)
-- VALUES ('YOUR_REAL_FIREBASE_UID', 'Admin', 'your@email.com', 'admin')
-- ON CONFLICT (user_id) DO UPDATE SET role = 'admin';
--
-- INSERT INTO public.user_roles (user_id, role)
-- VALUES ('YOUR_REAL_FIREBASE_UID', 'admin')
-- ON CONFLICT (user_id) DO UPDATE SET role = 'admin';
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────
-- VERIFY — run this to confirm tables were created:
-- ─────────────────────────────────────────────────────────────────────────
SELECT 'support_chats'       AS table_name, count(*) AS rows FROM public.support_chats
UNION ALL
SELECT 'support_messages',   count(*) FROM public.support_messages
UNION ALL
SELECT 'user_roles (admin)', count(*) FROM public.user_roles WHERE role = 'admin';
