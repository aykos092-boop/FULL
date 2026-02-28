-- ╔══════════════════════════════════════════════════════════════════════════════╗
-- ║         ASLOGUZ — COMPLETE DATABASE SCRIPT FOR NEW SUPABASE PROJECT         ║
-- ║         Запускать ОДИН РАЗ в SQL Editor нового проекта eqrzodfukdnwsogjzmoz ║
-- ║         Firebase Auth: user_id = TEXT (no auth.users dependency)            ║
-- ║         TG Auth:       user_id = 'tg_<phone>'                               ║
-- ║         RLS:           DISABLED (access controlled at app/edge-function)    ║
-- ╚══════════════════════════════════════════════════════════════════════════════╝

-- ─── 0. CLEAN SLATE ──────────────────────────────────────────────────────────
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- ─── 1. EXTENSIONS ───────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ─── 2. ENUMs ────────────────────────────────────────────────────────────────
CREATE TYPE public.app_role AS ENUM ('client', 'carrier', 'admin');
CREATE TYPE public.order_status AS ENUM ('open', 'in_progress', 'completed', 'cancelled');
CREATE TYPE public.deal_status AS ENUM ('pending', 'accepted', 'in_transit', 'delivered', 'cancelled');
CREATE TYPE public.carrier_type AS ENUM ('driver', 'company');
CREATE TYPE public.doc_status AS ENUM (
  'missing',    -- not yet uploaded
  'uploaded',   -- uploaded, awaiting admin review
  'approved',   -- admin approved
  'rejected',   -- admin rejected (with comment)
  'signed'      -- cryptographically signed
);
CREATE TYPE public.doc_category AS ENUM (
  'cargo',    -- order/shipment docs
  'driver',   -- personal docs of the driver
  'vehicle'   -- vehicle docs
);

-- ─── 3. CORE HELPER FUNCTION (needed before triggers) ────────────────────────
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION A: USER TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 4. PROFILES ─────────────────────────────────────────────────────────────
-- user_id = Firebase UID  OR  'tg_<phone>'  (TEXT, never UUID)
CREATE TABLE public.profiles (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              TEXT UNIQUE NOT NULL,
  full_name            TEXT,
  email                TEXT,
  phone                TEXT,
  avatar_url           TEXT,
  role                 TEXT,                          -- denormalized quick access
  carrier_type         carrier_type,
  vehicle_type         TEXT,
  company_name         TEXT,
  -- Auth
  auth_method          TEXT DEFAULT 'firebase',       -- 'firebase' | 'telegram' | 'google'
  telegram_id          TEXT,                          -- raw TG user_id (numeric, if known)
  username             TEXT,
  referral_code        TEXT UNIQUE,
  -- Verification
  is_verified          BOOLEAN DEFAULT false,
  email_verified       BOOLEAN DEFAULT false,
  phone_verified       BOOLEAN DEFAULT false,
  email_verified_at    TIMESTAMPTZ,
  phone_verified_at    TIMESTAMPTZ,
  -- Extended profile
  date_of_birth        DATE,
  address              TEXT,
  subscription_plan    TEXT DEFAULT 'basic',
  balance              NUMERIC DEFAULT 0,
  -- Account
  account_status       TEXT DEFAULT 'active',
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at           TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_profiles_user_id    ON public.profiles(user_id);
CREATE INDEX idx_profiles_email      ON public.profiles(email);
CREATE INDEX idx_profiles_phone      ON public.profiles(phone);
CREATE INDEX idx_profiles_ref_code   ON public.profiles(referral_code);
CREATE INDEX idx_profiles_auth       ON public.profiles(auth_method);

ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 5. USER_ROLES ───────────────────────────────────────────────────────────
CREATE TABLE public.user_roles (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  role       app_role NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (user_id, role)
);

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX idx_user_roles_role    ON public.user_roles(role);
ALTER TABLE public.user_roles DISABLE ROW LEVEL SECURITY;

-- ─── 6. OTP_CODES ────────────────────────────────────────────────────────────
-- Used by telegram-login Edge Function + sign-document Edge Function
CREATE TABLE public.otp_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        TEXT,
  code         TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN (
                 'telegram_login',
                 'telegram_session',
                 'telegram_verified_phone',
                 'email_otp',
                 'sign_document'
               )),
  user_id      TEXT,           -- filled after identity known (TEXT, not UUID)
  reference_id UUID,           -- e.g. document_id when type=sign_document
  otp_hash     TEXT,           -- bcrypt hash for sign_document flow (NOT stored plaintext)
  verified     BOOLEAN DEFAULT false,
  attempts     INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_otp_codes_phone  ON public.otp_codes(phone);
CREATE INDEX idx_otp_codes_type   ON public.otp_codes(type);
CREATE INDEX idx_otp_codes_code   ON public.otp_codes(code);
CREATE INDEX idx_otp_codes_user   ON public.otp_codes(user_id);
CREATE INDEX idx_otp_codes_expiry ON public.otp_codes(expires_at);

ALTER TABLE public.otp_codes DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_otp_codes_updated_at
  BEFORE UPDATE ON public.otp_codes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION B: ORDER FLOW TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 7. ORDERS ───────────────────────────────────────────────────────────────
CREATE TABLE public.orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id         TEXT NOT NULL,       -- profiles.user_id
  cargo_type        TEXT NOT NULL,
  weight            DECIMAL(10,2),
  length            DECIMAL(10,2),
  width             DECIMAL(10,2),
  height            DECIMAL(10,2),
  pickup_address    TEXT NOT NULL,
  delivery_address  TEXT NOT NULL,
  pickup_date       TIMESTAMPTZ NOT NULL,
  description       TEXT,
  status            order_status DEFAULT 'open' NOT NULL,
  is_international  BOOLEAN DEFAULT false,
  price_estimate    DECIMAL(12,2),
  created_at        TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at        TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_orders_client_id            ON public.orders(client_id);
CREATE INDEX idx_orders_status               ON public.orders(status);
CREATE INDEX idx_orders_client_status        ON public.orders(client_id, status);
CREATE INDEX idx_orders_status_created       ON public.orders(status, created_at DESC);
CREATE INDEX idx_orders_created              ON public.orders(created_at DESC);
CREATE INDEX idx_orders_pickup_addr_trgm     ON public.orders USING gin(pickup_address gin_trgm_ops);
CREATE INDEX idx_orders_delivery_addr_trgm   ON public.orders USING gin(delivery_address gin_trgm_ops);

ALTER TABLE public.orders DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 8. RESPONSES (carrier bids) ─────────────────────────────────────────────
CREATE TABLE public.responses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  carrier_id    TEXT NOT NULL,           -- profiles.user_id
  price         DECIMAL(12,2) NOT NULL,
  delivery_time TEXT,
  comment       TEXT,
  is_accepted   BOOLEAN DEFAULT false,
  created_at    TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (order_id, carrier_id)
);

CREATE INDEX idx_responses_order_id   ON public.responses(order_id);
CREATE INDEX idx_responses_carrier_id ON public.responses(carrier_id);
CREATE INDEX idx_responses_order_carrier ON public.responses(order_id, carrier_id);
ALTER TABLE public.responses DISABLE ROW LEVEL SECURITY;

-- ─── 9. DEALS ────────────────────────────────────────────────────────────────
CREATE TABLE public.deals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  client_id      TEXT NOT NULL,
  carrier_id     TEXT NOT NULL,
  agreed_price   DECIMAL(12,2) NOT NULL,
  status         deal_status DEFAULT 'pending' NOT NULL,
  started_at     TIMESTAMPTZ,
  completed_at   TIMESTAMPTZ,
  proof_photo_url TEXT,
  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (order_id)
);

CREATE INDEX idx_deals_client_id        ON public.deals(client_id);
CREATE INDEX idx_deals_carrier_id       ON public.deals(carrier_id);
CREATE INDEX idx_deals_status           ON public.deals(status);
CREATE INDEX idx_deals_order_id         ON public.deals(order_id);
CREATE INDEX idx_deals_carrier_status   ON public.deals(carrier_id, status);
CREATE INDEX idx_deals_client_status    ON public.deals(client_id, status);
CREATE INDEX idx_deals_status_created   ON public.deals(status, created_at DESC);

ALTER TABLE public.deals DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_deals_updated_at
  BEFORE UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 10. MESSAGES ────────────────────────────────────────────────────────────
CREATE TABLE public.messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id    UUID REFERENCES public.deals(id) ON DELETE CASCADE,
  order_id   UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL,
  content    TEXT NOT NULL,
  is_system  BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  CONSTRAINT messages_context_check CHECK (
    (deal_id IS NOT NULL AND order_id IS NULL) OR
    (deal_id IS NULL AND order_id IS NOT NULL)
  )
);

CREATE INDEX idx_messages_deal_id       ON public.messages(deal_id);
CREATE INDEX idx_messages_order_id      ON public.messages(order_id);
CREATE INDEX idx_messages_sender_id     ON public.messages(sender_id);
CREATE INDEX idx_messages_deal_created  ON public.messages(deal_id, created_at DESC);
CREATE INDEX idx_messages_order_created ON public.messages(order_id, created_at DESC);
ALTER TABLE public.messages DISABLE ROW LEVEL SECURITY;

-- ─── 11. GPS_LOCATIONS ───────────────────────────────────────────────────────
CREATE TABLE public.gps_locations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id     UUID REFERENCES public.deals(id) ON DELETE CASCADE,
  carrier_id  TEXT NOT NULL,
  latitude    DECIMAL(10,8) NOT NULL,
  longitude   DECIMAL(11,8) NOT NULL,
  recorded_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_gps_deal_id          ON public.gps_locations(deal_id);
CREATE INDEX idx_gps_carrier_id       ON public.gps_locations(carrier_id);
CREATE INDEX idx_gps_deal_recorded    ON public.gps_locations(deal_id, recorded_at DESC);
CREATE INDEX idx_gps_carrier_recorded ON public.gps_locations(carrier_id, recorded_at DESC);
ALTER TABLE public.gps_locations DISABLE ROW LEVEL SECURITY;

-- ─── 12. RATINGS ─────────────────────────────────────────────────────────────
CREATE TABLE public.ratings (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id    UUID REFERENCES public.deals(id) ON DELETE CASCADE,
  rater_id   TEXT NOT NULL,
  rated_id   TEXT NOT NULL,
  score      INTEGER NOT NULL CHECK (score >= 1 AND score <= 5),
  comment    TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (deal_id, rater_id)
);

CREATE INDEX idx_ratings_deal_id  ON public.ratings(deal_id);
CREATE INDEX idx_ratings_rated_id ON public.ratings(rated_id);
CREATE INDEX idx_ratings_rater_id ON public.ratings(rater_id);
ALTER TABLE public.ratings DISABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION C: AI / SUBSCRIPTIONS / PROMO / LOYALTY
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 13. AI_CONVERSATIONS ────────────────────────────────────────────────────
CREATE TABLE public.ai_conversations (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  title      TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_ai_conversations_user_id ON public.ai_conversations(user_id);
ALTER TABLE public.ai_conversations DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 14. AI_MESSAGES ─────────────────────────────────────────────────────────
CREATE TABLE public.ai_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_ai_messages_conversation_id ON public.ai_messages(conversation_id);
ALTER TABLE public.ai_messages DISABLE ROW LEVEL SECURITY;

-- ─── 15. SUBSCRIPTION_PLANS ──────────────────────────────────────────────────
CREATE TABLE public.subscription_plans (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL UNIQUE,
  display_name   TEXT NOT NULL,
  description    TEXT,
  price_monthly  NUMERIC NOT NULL DEFAULT 0,
  price_yearly   NUMERIC,
  features       JSONB DEFAULT '[]'::jsonb,
  limits         JSONB DEFAULT '{}'::jsonb,
  is_active      BOOLEAN DEFAULT true,
  role           TEXT CHECK (role IN ('client', 'carrier', 'admin')),
  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at     TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_subscription_plans_role ON public.subscription_plans(role);
ALTER TABLE public.subscription_plans DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 16. USER_SUBSCRIPTIONS ──────────────────────────────────────────────────
CREATE TABLE public.user_subscriptions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               TEXT NOT NULL UNIQUE,        -- profiles.user_id
  plan_id               UUID REFERENCES public.subscription_plans(id) ON DELETE CASCADE,
  status                TEXT DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'expired', 'past_due')),
  current_period_start  TIMESTAMPTZ DEFAULT now(),
  current_period_end    TIMESTAMPTZ,
  cancel_at_period_end  BOOLEAN DEFAULT false,
  created_at            TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at            TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_user_subscriptions_user_id ON public.user_subscriptions(user_id);
ALTER TABLE public.user_subscriptions DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_user_subscriptions_updated_at
  BEFORE UPDATE ON public.user_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 17. FAVORITES ───────────────────────────────────────────────────────────
CREATE TABLE public.favorites (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  carrier_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (user_id, carrier_id)
);

CREATE INDEX idx_favorites_user_id    ON public.favorites(user_id);
CREATE INDEX idx_favorites_carrier_id ON public.favorites(carrier_id);
ALTER TABLE public.favorites DISABLE ROW LEVEL SECURITY;

-- ─── 18. PROMO_CODES ─────────────────────────────────────────────────────────
CREATE TABLE public.promo_codes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT NOT NULL UNIQUE,
  discount_type   TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value  DECIMAL(10,2) NOT NULL,
  min_order_value DECIMAL(10,2),
  max_uses        INTEGER,
  used_count      INTEGER DEFAULT 0,
  expires_at      TIMESTAMPTZ,
  is_active       BOOLEAN DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.promo_codes DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_promo_codes_updated_at
  BEFORE UPDATE ON public.promo_codes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 19. USER_PROMO_CODES ────────────────────────────────────────────────────
CREATE TABLE public.user_promo_codes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         TEXT NOT NULL,
  promo_code_id   UUID REFERENCES public.promo_codes(id) ON DELETE CASCADE,
  order_id        UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  used_at         TIMESTAMPTZ DEFAULT now() NOT NULL,
  discount_amount DECIMAL(10,2) NOT NULL
);

CREATE INDEX idx_user_promo_codes_user ON public.user_promo_codes(user_id);
ALTER TABLE public.user_promo_codes DISABLE ROW LEVEL SECURITY;

-- ─── 20. KYC_VERIFICATIONS ───────────────────────────────────────────────────
CREATE TABLE public.kyc_verifications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           TEXT UNIQUE NOT NULL,
  status            TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  documents         JSONB DEFAULT '[]'::jsonb,
  face_match_score  DECIMAL(3,2),
  verified_at       TIMESTAMPTZ,
  rejection_reason  TEXT,
  admin_notes       TEXT,
  created_at        TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at        TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_kyc_user_id ON public.kyc_verifications(user_id);
ALTER TABLE public.kyc_verifications DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_kyc_verifications_updated_at
  BEFORE UPDATE ON public.kyc_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 21. LOYALTY_POINTS ──────────────────────────────────────────────────────
CREATE TABLE public.loyalty_points (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      TEXT UNIQUE NOT NULL,
  points       INTEGER NOT NULL DEFAULT 0,
  total_earned INTEGER DEFAULT 0,
  total_spent  INTEGER DEFAULT 0,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_loyalty_points_user_id ON public.loyalty_points(user_id);
ALTER TABLE public.loyalty_points DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_loyalty_points_updated_at
  BEFORE UPDATE ON public.loyalty_points
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 22. LOYALTY_TRANSACTIONS ────────────────────────────────────────────────
CREATE TABLE public.loyalty_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          TEXT NOT NULL,
  points_change    INTEGER NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('earned', 'spent', 'expired')),
  description      TEXT,
  reference_id     UUID,
  created_at       TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_loyalty_transactions_user_id ON public.loyalty_transactions(user_id);
ALTER TABLE public.loyalty_transactions DISABLE ROW LEVEL SECURITY;

-- ─── 23. NOTIFICATIONS ───────────────────────────────────────────────────────
CREATE TABLE public.notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL,
  title      TEXT NOT NULL,
  message    TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('info', 'success', 'warning', 'error', 'deal', 'message', 'system')),
  read       BOOLEAN DEFAULT false,
  data       JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_notifications_user_id      ON public.notifications(user_id);
CREATE INDEX idx_notifications_read         ON public.notifications(read);
CREATE INDEX idx_notifications_type         ON public.notifications(type);
CREATE INDEX idx_notifications_user_read    ON public.notifications(user_id, read);
CREATE INDEX idx_notifications_created      ON public.notifications(created_at DESC);

ALTER TABLE public.notifications DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 24. REFERRALS ───────────────────────────────────────────────────────────
CREATE TABLE public.referrals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id    TEXT NOT NULL,    -- user_id who referred
  referred_id    TEXT NOT NULL,    -- user_id who was referred
  referral_code  TEXT NOT NULL,
  status         TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired')),
  bonus_paid     BOOLEAN DEFAULT false,
  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE (referred_id)             -- one person can only be referred once
);

CREATE INDEX idx_referrals_referrer ON public.referrals(referrer_id);
CREATE INDEX idx_referrals_referred ON public.referrals(referred_id);
ALTER TABLE public.referrals DISABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION D: LOGISTICS DOCUMENTS MODULE
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 25. DRIVERS ─────────────────────────────────────────────────────────────
-- One driver record per carrier user_id
CREATE TABLE public.drivers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          TEXT NOT NULL UNIQUE,       -- carrier's profiles.user_id
  full_name        TEXT NOT NULL,
  license_number   TEXT,
  license_expiry   DATE,
  passport_number  TEXT,
  passport_expiry  DATE,
  is_verified      BOOLEAN DEFAULT false,
  notes            TEXT,
  created_at       TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at       TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_drivers_user_id ON public.drivers(user_id);
ALTER TABLE public.drivers DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_drivers_updated_at
  BEFORE UPDATE ON public.drivers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 26. VEHICLES ────────────────────────────────────────────────────────────
CREATE TABLE public.vehicles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id        UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  carrier_user_id  TEXT NOT NULL,              -- owner: carrier's user_id
  plate_number     TEXT NOT NULL,
  model            TEXT,
  year             INTEGER,
  vehicle_type     TEXT,                       -- truck | van | trailer | refrigerator
  payload_capacity DECIMAL(10,2),             -- tons
  is_active        BOOLEAN DEFAULT true,
  notes            TEXT,
  created_at       TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at       TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_vehicles_carrier  ON public.vehicles(carrier_user_id);
CREATE INDEX idx_vehicles_driver   ON public.vehicles(driver_id);
ALTER TABLE public.vehicles DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 27. LOGISTICS_DOCUMENTS ─────────────────────────────────────────────────
-- Allowed doc_types:
--   cargo:   bill_of_lading | packing_list | commercial_invoice |
--            customs_declaration | certificate_of_origin
--   driver:  driver_license | passport | medical_certificate | qualification_certificate
--   vehicle: registration | insurance | technical_inspection | adr_certificate
CREATE TABLE public.logistics_documents (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Context (at least one must be set):
  order_id       UUID REFERENCES public.orders(id)   ON DELETE CASCADE,
  driver_id      UUID REFERENCES public.drivers(id)  ON DELETE CASCADE,
  vehicle_id     UUID REFERENCES public.vehicles(id) ON DELETE CASCADE,

  -- Classification:
  doc_category   doc_category NOT NULL,
  doc_type       TEXT NOT NULL,
  label          TEXT,

  -- Status:
  status         doc_status NOT NULL DEFAULT 'missing',

  -- File data (filled after upload):
  file_path      TEXT,             -- path in storage bucket 'documents'
  file_name      TEXT,
  file_size      INTEGER,          -- bytes
  mime_type      TEXT,
  doc_hash       TEXT,             -- SHA-256 hex of file content

  -- Actor tracking:
  uploaded_by    TEXT,             -- user_id
  uploaded_at    TIMESTAMPTZ,

  -- Admin review:
  reviewed_by    TEXT,             -- admin user_id
  reviewed_at    TIMESTAMPTZ,
  admin_comment  TEXT,

  -- Signing:
  signed_at      TIMESTAMPTZ,
  signed_by      TEXT,             -- user_id of signer

  -- Meta:
  is_required    BOOLEAN DEFAULT true,
  gate_stage     TEXT,             -- 'before_accept' | 'before_departure' | 'international'
  expires_at     DATE,             -- document validity expiry

  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at     TIMESTAMPTZ DEFAULT now() NOT NULL,

  CONSTRAINT docs_has_context CHECK (
    order_id IS NOT NULL OR driver_id IS NOT NULL OR vehicle_id IS NOT NULL
  )
);

CREATE INDEX idx_ldocs_order_id    ON public.logistics_documents(order_id);
CREATE INDEX idx_ldocs_driver_id   ON public.logistics_documents(driver_id);
CREATE INDEX idx_ldocs_vehicle_id  ON public.logistics_documents(vehicle_id);
CREATE INDEX idx_ldocs_status      ON public.logistics_documents(status);
CREATE INDEX idx_ldocs_category    ON public.logistics_documents(doc_category);
CREATE INDEX idx_ldocs_uploaded_by ON public.logistics_documents(uploaded_by);

ALTER TABLE public.logistics_documents DISABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_logistics_documents_updated_at
  BEFORE UPDATE ON public.logistics_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 28. DOCUMENT_SIGNATURES ─────────────────────────────────────────────────
-- Cryptographic audit trail for each OTP-based signature event
CREATE TABLE public.document_signatures (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES public.logistics_documents(id) ON DELETE CASCADE,

  signer_id       TEXT NOT NULL,           -- user_id
  signer_role     TEXT NOT NULL,           -- 'client' | 'carrier' | 'admin'
  signer_name     TEXT,
  signer_phone    TEXT,                    -- phone OTP was sent to (no OTP code stored)

  -- Cryptographic proof:
  doc_hash        TEXT NOT NULL,           -- SHA-256 of file content at signing time
  otp_verified_at TIMESTAMPTZ NOT NULL,
  otp_phone       TEXT,

  -- Request metadata:
  ip_address      TEXT,
  user_agent      TEXT,

  -- Future-proof slot for PKI / ЭЦП certificate:
  signature_data  JSONB DEFAULT '{}'::jsonb,

  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_doc_sigs_document ON public.document_signatures(document_id);
CREATE INDEX idx_doc_sigs_signer   ON public.document_signatures(signer_id);
ALTER TABLE public.document_signatures DISABLE ROW LEVEL SECURITY;

-- ─── 29. DOC_AUDIT_LOGS ──────────────────────────────────────────────────────
CREATE TABLE public.doc_audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES public.logistics_documents(id) ON DELETE CASCADE,
  actor_id    TEXT NOT NULL,
  actor_role  TEXT NOT NULL,
  action      TEXT NOT NULL,   -- 'upload' | 'approve' | 'reject' | 'sign' | 'delete' | 'gate_check'
  from_status TEXT,
  to_status   TEXT,
  comment     TEXT,
  meta        JSONB DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX idx_doc_audit_document ON public.doc_audit_logs(document_id);
CREATE INDEX idx_doc_audit_actor    ON public.doc_audit_logs(actor_id);
ALTER TABLE public.doc_audit_logs DISABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION E: FUNCTIONS
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── Role helpers ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id TEXT)
RETURNS app_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = _user_id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id TEXT, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  );
$$;

-- ─── Carrier statistics ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_carrier_stats(carrier_user_id TEXT)
RETURNS TABLE(
  total_deals     BIGINT,
  completed_deals BIGINT,
  active_deals    BIGINT,
  total_earnings  NUMERIC,
  avg_deal_price  NUMERIC,
  completion_rate NUMERIC,
  avg_rating      NUMERIC
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(*)::BIGINT,
    COUNT(CASE WHEN d.status = 'delivered' THEN 1 END)::BIGINT,
    COUNT(CASE WHEN d.status = 'in_transit' THEN 1 END)::BIGINT,
    COALESCE(SUM(d.agreed_price), 0),
    COALESCE(AVG(d.agreed_price), 0),
    CASE
      WHEN COUNT(*) > 0 THEN
        ROUND((COUNT(CASE WHEN d.status = 'delivered' THEN 1 END)::NUMERIC / COUNT(*)::NUMERIC) * 100, 2)
      ELSE 0
    END,
    COALESCE((SELECT AVG(r.score) FROM public.ratings r WHERE r.rated_id = carrier_user_id), 0)
  FROM public.deals d
  WHERE d.carrier_id = carrier_user_id;
END;
$$;

-- ─── GPS cleanup ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cleanup_old_gps_data(days_to_keep INTEGER DEFAULT 90)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE deleted_count INTEGER;
BEGIN
  DELETE FROM public.gps_locations WHERE recorded_at < NOW() - INTERVAL '1 day' * days_to_keep;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- ─── Stage gate check ─────────────────────────────────────────────────────────
-- Returns rows for each MISSING required doc at the given gate stage
CREATE OR REPLACE FUNCTION public.check_stage_gate(
  p_order_id        UUID,
  p_driver_id       UUID,
  p_vehicle_id      UUID,
  p_stage           TEXT,           -- 'before_accept' | 'before_departure' | 'international'
  p_is_international BOOLEAN DEFAULT false
)
RETURNS TABLE(missing_category TEXT, missing_doc_type TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  required_docs TEXT[][];
  i INTEGER;
BEGIN
  IF p_stage = 'before_accept' THEN
    required_docs := ARRAY[
      ARRAY['driver',  'driver_license'],
      ARRAY['driver',  'passport'],
      ARRAY['vehicle', 'registration'],
      ARRAY['vehicle', 'insurance']
    ];
  ELSIF p_stage = 'before_departure' THEN
    required_docs := ARRAY[
      ARRAY['driver',  'driver_license'],
      ARRAY['driver',  'passport'],
      ARRAY['driver',  'medical_certificate'],
      ARRAY['vehicle', 'registration'],
      ARRAY['vehicle', 'insurance'],
      ARRAY['vehicle', 'technical_inspection'],
      ARRAY['cargo',   'bill_of_lading'],
      ARRAY['cargo',   'packing_list'],
      ARRAY['cargo',   'commercial_invoice']
    ];
    IF p_is_international THEN
      required_docs := required_docs || ARRAY[
        ARRAY['cargo', 'customs_declaration'],
        ARRAY['cargo', 'certificate_of_origin']
      ];
    END IF;
  ELSIF p_stage = 'international' THEN
    required_docs := ARRAY[
      ARRAY['cargo', 'customs_declaration'],
      ARRAY['cargo', 'certificate_of_origin']
    ];
  ELSE
    RETURN;
  END IF;

  FOR i IN 1..array_length(required_docs, 1) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.logistics_documents d
      WHERE d.status IN ('approved', 'signed')
        AND d.doc_category = required_docs[i][1]::doc_category
        AND d.doc_type     = required_docs[i][2]
        AND (
          (required_docs[i][1] = 'cargo'   AND d.order_id   = p_order_id)   OR
          (required_docs[i][1] = 'driver'  AND d.driver_id  = p_driver_id)  OR
          (required_docs[i][1] = 'vehicle' AND d.vehicle_id = p_vehicle_id)
        )
    ) THEN
      missing_category := required_docs[i][1];
      missing_doc_type := required_docs[i][2];
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION F: VIEWS
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW public.active_deals AS
SELECT
  d.*,
  o.cargo_type,
  o.pickup_address,
  o.delivery_address,
  o.weight,
  p_client.full_name  AS client_name,
  p_client.email      AS client_email,
  p_carrier.full_name AS carrier_name,
  p_carrier.email     AS carrier_email
FROM public.deals d
LEFT JOIN public.orders   o        ON d.order_id   = o.id
LEFT JOIN public.profiles p_client  ON d.client_id  = p_client.user_id
LEFT JOIN public.profiles p_carrier ON d.carrier_id = p_carrier.user_id
WHERE d.status IN ('pending', 'accepted', 'in_transit');

CREATE OR REPLACE VIEW public.carrier_statistics AS
SELECT
  carrier_id,
  COUNT(*)                                                                      AS total_deals,
  COUNT(CASE WHEN status = 'delivered' THEN 1 END)                             AS completed_deals,
  COUNT(CASE WHEN status = 'in_transit' THEN 1 END)                            AS active_deals,
  SUM(agreed_price)                                                             AS total_earnings,
  AVG(agreed_price)                                                             AS avg_deal_price,
  CASE WHEN COUNT(*) > 0 THEN
    ROUND((COUNT(CASE WHEN status='delivered' THEN 1 END)::NUMERIC / COUNT(*)::NUMERIC) * 100, 2)
  ELSE 0 END                                                                    AS completion_rate
FROM public.deals
GROUP BY carrier_id;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION G: REALTIME
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.gps_locations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.logistics_documents;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION H: GRANTS (service_role full, anon/authenticated read+write)
-- ═══════════════════════════════════════════════════════════════════════════════

-- service_role: full access (Edge Functions)
GRANT ALL ON ALL TABLES    IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- authenticated: full read/write
GRANT ALL ON ALL TABLES    IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- anon: full read/write (safe because RLS is disabled; security via Firebase token at app level)
-- Firebase users use the anon key but are authenticated at Firebase level
GRANT ALL ON ALL TABLES    IN SCHEMA public TO anon;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION I: STORAGE BUCKETS
-- (Run this block — Supabase creates storage.buckets automatically)
-- ═══════════════════════════════════════════════════════════════════════════════

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documents',
  'documents',
  false,                    -- PRIVATE: access only via signed URLs (Edge Functions)
  52428800,                 -- 50 MB
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,                     -- PUBLIC: avatars are publicly accessible
  5242880,                  -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- Storage policies: drop existing ones first (idempotent re-run)
DROP POLICY IF EXISTS "documents_service_role_all"      ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_read"             ON storage.objects;
DROP POLICY IF EXISTS "avatars_authenticated_upload"    ON storage.objects;
DROP POLICY IF EXISTS "avatars_owner_update"            ON storage.objects;

-- documents bucket — deny ALL direct client access
-- Access is handled exclusively through Edge Functions using service_role key
CREATE POLICY "documents_service_role_all"
  ON storage.objects FOR ALL TO service_role
  USING (bucket_id = 'documents')
  WITH CHECK (bucket_id = 'documents');

-- Avatars: public read, authenticated upload
CREATE POLICY "avatars_public_read"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');

CREATE POLICY "avatars_authenticated_upload"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars');

CREATE POLICY "avatars_owner_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars');

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION J: SEED DATA
-- ═══════════════════════════════════════════════════════════════════════════════

-- Subscription plans
INSERT INTO public.subscription_plans (name, display_name, description, price_monthly, price_yearly, features, limits, role)
VALUES
  ('basic',      'Basic',      'Базовый план',          0,     0,      '["Создание заказов", "Просмотр статуса"]'::jsonb,                                                    '{"orders_per_month": 5}'::jsonb,    'client'),
  ('pro',        'Pro',        'Профессиональный',      29.99, 299.99, '["Неограниченные заказы", "Приоритетная поддержка", "API доступ"]'::jsonb,                           '{"orders_per_month": 100}'::jsonb,  'client'),
  ('enterprise', 'Enterprise', 'Корпоративный план',   99.99, 999.99, '["Все функции Pro", "Выделенный менеджер", "SLA 99.9%", "White-label"]'::jsonb,                      '{"orders_per_month": -1}'::jsonb,   'client'),
  ('carrier_basic', 'Carrier Basic', 'Базовый для перевозчиков', 0, 0, '["Приём заказов до 10/мес", "Базовая поддержка"]'::jsonb,                                          '{"orders_per_month": 10}'::jsonb,   'carrier'),
  ('carrier_pro',   'Carrier Pro',   'Профессиональный для перевозчиков', 30.00, 300.00, '["Неограниченные заказы", "Верифицированный значок", "GPS-трекинг"]'::jsonb,      '{"orders_per_month": -1}'::jsonb,   'carrier')
ON CONFLICT (name) DO NOTHING;

-- Promo codes
INSERT INTO public.promo_codes (code, discount_type, discount_value, min_order_value, max_uses, expires_at, is_active)
VALUES
  ('WELCOME10',   'percentage', 10.0, 50.0,  100, now() + INTERVAL '90 days', true),
  ('FLAT20',      'fixed',      20.0, 100.0,  50, now() + INTERVAL '60 days', true),
  ('ASLOGUZ2026', 'percentage', 15.0, 75.0,  200, now() + INTERVAL '180 days', true)
ON CONFLICT (code) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION K: AUTOVACUUM TUNING
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.gps_locations   SET (autovacuum_vacuum_scale_factor = 0.1, autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE public.notifications   SET (autovacuum_vacuum_scale_factor = 0.1, autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE public.messages        SET (autovacuum_vacuum_scale_factor = 0.1, autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE public.otp_codes       SET (autovacuum_vacuum_scale_factor = 0.1, autovacuum_analyze_scale_factor = 0.05);

-- ═══════════════════════════════════════════════════════════════════════════════
-- VERIFICATION
-- ═══════════════════════════════════════════════════════════════════════════════

SELECT
  '✅ ASLOGUZ DATABASE READY' AS status,
  (SELECT COUNT(*) FROM information_schema.tables  WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables_created,
  (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema = 'public')                            AS functions_created,
  (SELECT COUNT(*) FROM public.subscription_plans)                                                             AS subscription_plans,
  (SELECT COUNT(*) FROM public.promo_codes)                                                                    AS promo_codes,
  (SELECT COUNT(*) FROM storage.buckets WHERE id IN ('documents','avatars'))                                   AS storage_buckets;
