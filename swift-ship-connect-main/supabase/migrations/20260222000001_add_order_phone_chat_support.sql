-- Migration: Add missing order columns, phone fields, chat photos, support chat
-- Run this in Supabase SQL Editor

-- ─── 1. Add missing columns to orders table (fixes empty orders for carriers) ──
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS photo_urls        TEXT[],
  ADD COLUMN IF NOT EXISTS client_price      DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS client_phone      TEXT,
  ADD COLUMN IF NOT EXISTS pickup_lat        DECIMAL(10,8),
  ADD COLUMN IF NOT EXISTS pickup_lng        DECIMAL(11,8),
  ADD COLUMN IF NOT EXISTS pickup_place_id   TEXT,
  ADD COLUMN IF NOT EXISTS delivery_lat      DECIMAL(10,8),
  ADD COLUMN IF NOT EXISTS delivery_lng      DECIMAL(11,8),
  ADD COLUMN IF NOT EXISTS delivery_place_id TEXT;

-- ─── 2. Add carrier phone to responses ───────────────────────────────────────
ALTER TABLE public.responses
  ADD COLUMN IF NOT EXISTS carrier_phone TEXT;

-- ─── 3. Add file/photo support to messages ───────────────────────────────────
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS file_url  TEXT,
  ADD COLUMN IF NOT EXISTS file_type TEXT;  -- 'image' | 'document'

-- ─── 4. Support chat tables ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_chats (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  status     TEXT DEFAULT 'open',   -- 'open' | 'resolved'
  subject    TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id    UUID REFERENCES public.support_chats(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL,
  content    TEXT NOT NULL,
  file_url   TEXT,
  is_system  BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_support_chats_user_id
  ON public.support_chats(user_id);
CREATE INDEX IF NOT EXISTS idx_support_chats_status
  ON public.support_chats(status);
CREATE INDEX IF NOT EXISTS idx_support_messages_chat_id
  ON public.support_messages(chat_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_messages_sender
  ON public.support_messages(sender_id);

ALTER TABLE public.support_chats    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages DISABLE ROW LEVEL SECURITY;

GRANT ALL ON public.support_chats    TO anon, authenticated, service_role;
GRANT ALL ON public.support_messages TO anon, authenticated, service_role;

-- ─── 5. Realtime ──────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chats;

-- ─── 6. Storage bucket for chat file uploads ─────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-files', 'chat-files', true, 5242880)  -- 5 MB limit
ON CONFLICT (id) DO NOTHING;

-- Allow anon/authenticated to upload/read chat files
INSERT INTO storage.policies (name, bucket_id, operation, definition)
VALUES
  ('chat-files-insert', 'chat-files', 'INSERT', 'true'),
  ('chat-files-select', 'chat-files', 'SELECT', 'true')
ON CONFLICT DO NOTHING;
