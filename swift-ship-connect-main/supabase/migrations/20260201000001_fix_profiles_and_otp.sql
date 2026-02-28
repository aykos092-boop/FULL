-- =============================================
-- Migration 001: Fix profiles + add otp_codes
-- Apply AFTER existing base schema migration
-- =============================================

-- ── Extend PROFILES ──────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_method  TEXT DEFAULT 'firebase',   -- 'firebase' | 'telegram' | 'google'
  ADD COLUMN IF NOT EXISTS telegram_id  TEXT,                       -- raw TG user id (if known)
  ADD COLUMN IF NOT EXISTS username     TEXT,
  ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;

-- ── Extend ORDERS: international flag ────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_international BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS price_estimate   DECIMAL(12, 2);

-- ── OTP_CODES table (used by telegram-login Edge Function) ───────────────────
CREATE TABLE IF NOT EXISTS public.otp_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        TEXT,
  code         TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN (
                 'telegram_login',
                 'telegram_session',
                 'telegram_verified_phone',
                 'email_otp',
                 'sign_document'         -- for document signature flow
               )),
  user_id      TEXT,                     -- filled after identity known
  reference_id UUID,                     -- e.g. document_id when type=sign_document
  otp_hash     TEXT,                     -- bcrypt hash for sign_document flow (NOT stored plaintext)
  verified     BOOLEAN DEFAULT false,
  attempts     INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON public.otp_codes(phone);
CREATE INDEX IF NOT EXISTS idx_otp_codes_type  ON public.otp_codes(type);
CREATE INDEX IF NOT EXISTS idx_otp_codes_code  ON public.otp_codes(code);
CREATE INDEX IF NOT EXISTS idx_otp_codes_user  ON public.otp_codes(user_id);

-- Auto-cleanup: expire old otp_codes (run via pg_cron or manual)
-- SELECT * FROM otp_codes WHERE expires_at < now();

ALTER TABLE public.otp_codes DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.otp_codes TO service_role;
GRANT SELECT ON public.otp_codes TO anon, authenticated;

-- Trigger
CREATE TRIGGER update_otp_codes_updated_at
  BEFORE UPDATE ON public.otp_codes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Realtime for notifications ────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

SELECT 'Migration 001 applied: profiles extended, otp_codes created' AS status;
