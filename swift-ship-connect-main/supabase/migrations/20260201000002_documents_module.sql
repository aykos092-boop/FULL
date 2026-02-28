-- =============================================
-- Migration 002: Logistics Documents Module
-- drivers, vehicles, logistics_documents,
-- document_signatures
-- =============================================

-- ── ENUMs ────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE public.doc_status AS ENUM (
    'missing',    -- document not yet uploaded
    'uploaded',   -- uploaded, awaiting admin review
    'approved',   -- admin approved
    'rejected',   -- admin rejected (with comment)
    'signed'      -- cryptographically signed by authorized party
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.doc_category AS ENUM (
    'cargo',     -- order/shipment docs
    'driver',    -- personal docs of the driver
    'vehicle'    -- vehicle docs
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Allowed doc_type values per category:
-- cargo:   bill_of_lading | packing_list | commercial_invoice | customs_declaration | certificate_of_origin
-- driver:  driver_license | passport | medical_certificate | qualification_certificate
-- vehicle: registration | insurance | technical_inspection | adr_certificate

-- ── DRIVERS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.drivers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          TEXT NOT NULL UNIQUE,          -- carrier's profile.user_id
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

CREATE INDEX IF NOT EXISTS idx_drivers_user_id ON public.drivers(user_id);
ALTER TABLE public.drivers DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.drivers TO service_role, authenticated;
GRANT SELECT ON public.drivers TO anon;

CREATE TRIGGER update_drivers_updated_at
  BEFORE UPDATE ON public.drivers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── VEHICLES ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.vehicles (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id         UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
  carrier_user_id   TEXT NOT NULL,               -- owner (carrier's user_id)
  plate_number      TEXT NOT NULL,
  model             TEXT,
  year              INTEGER,
  vehicle_type      TEXT,                         -- truck | van | trailer | refrigerator
  payload_capacity  DECIMAL(10,2),               -- tons
  is_active         BOOLEAN DEFAULT true,
  notes             TEXT,
  created_at        TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at        TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vehicles_carrier ON public.vehicles(carrier_user_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_driver  ON public.vehicles(driver_id);
ALTER TABLE public.vehicles DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.vehicles TO service_role, authenticated;
GRANT SELECT ON public.vehicles TO anon;

CREATE TRIGGER update_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── LOGISTICS_DOCUMENTS ───────────────────────────────────────────────────────
-- Universal document table: per-order, per-driver, per-vehicle
CREATE TABLE IF NOT EXISTS public.logistics_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- What this document belongs to (at least one must be set):
  order_id        UUID REFERENCES public.orders(id)   ON DELETE CASCADE,
  driver_id       UUID REFERENCES public.drivers(id)  ON DELETE CASCADE,
  vehicle_id      UUID REFERENCES public.vehicles(id) ON DELETE CASCADE,

  -- Document classification:
  doc_category    doc_category NOT NULL,
  doc_type        TEXT NOT NULL,   -- e.g. 'bill_of_lading', 'driver_license', ...
  label           TEXT,            -- human-readable label override

  -- Status:
  status          doc_status NOT NULL DEFAULT 'missing',

  -- File data (filled after upload):
  file_path       TEXT,            -- path in storage bucket 'documents'
  file_name       TEXT,            -- original filename
  file_size       INTEGER,         -- bytes
  mime_type       TEXT,
  doc_hash        TEXT,            -- SHA-256 hex of file content at upload time

  -- Ownership / actor tracking:
  uploaded_by     TEXT,            -- user_id who uploaded
  uploaded_at     TIMESTAMPTZ,

  -- Admin review:
  reviewed_by     TEXT,            -- admin user_id
  reviewed_at     TIMESTAMPTZ,
  admin_comment   TEXT,

  -- Signing:
  signed_at       TIMESTAMPTZ,
  signed_by       TEXT,            -- user_id of signer

  -- Meta:
  is_required     BOOLEAN DEFAULT true,   -- part of a gate requirement
  gate_stage      TEXT,                   -- 'before_accept' | 'before_departure' | 'international'
  expires_at      DATE,                   -- document validity expiry (e.g. insurance end date)

  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL,

  CONSTRAINT docs_has_context CHECK (
    order_id IS NOT NULL OR driver_id IS NOT NULL OR vehicle_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_ldocs_order_id   ON public.logistics_documents(order_id);
CREATE INDEX IF NOT EXISTS idx_ldocs_driver_id  ON public.logistics_documents(driver_id);
CREATE INDEX IF NOT EXISTS idx_ldocs_vehicle_id ON public.logistics_documents(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_ldocs_status     ON public.logistics_documents(status);
CREATE INDEX IF NOT EXISTS idx_ldocs_category   ON public.logistics_documents(doc_category);
CREATE INDEX IF NOT EXISTS idx_ldocs_uploaded_by ON public.logistics_documents(uploaded_by);

ALTER TABLE public.logistics_documents DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.logistics_documents TO service_role, authenticated;
GRANT SELECT ON public.logistics_documents TO anon;

-- Realtime for admin review panel
ALTER PUBLICATION supabase_realtime ADD TABLE public.logistics_documents;

CREATE TRIGGER update_logistics_documents_updated_at
  BEFORE UPDATE ON public.logistics_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── DOCUMENT_SIGNATURES ───────────────────────────────────────────────────────
-- Cryptographic audit trail for each signature event
CREATE TABLE IF NOT EXISTS public.document_signatures (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES public.logistics_documents(id) ON DELETE CASCADE,

  signer_id       TEXT NOT NULL,           -- user_id
  signer_role     TEXT NOT NULL,           -- 'client' | 'carrier' | 'admin'
  signer_name     TEXT,                    -- snapshot of display name at signing time
  signer_phone    TEXT,                    -- snapshot of phone at signing time

  -- Cryptographic proof:
  doc_hash        TEXT NOT NULL,           -- SHA-256 of file content at time of signing
  otp_verified_at TIMESTAMPTZ NOT NULL,    -- when OTP was verified
  otp_phone       TEXT,                    -- phone OTP was sent to (redacted, not the code)

  -- Request metadata:
  ip_address      TEXT,
  user_agent      TEXT,

  -- Future-proof: slot for real PKI/ЭЦП certificate
  signature_data  JSONB DEFAULT '{}'::jsonb,
  -- Expected future fields inside signature_data:
  --   certificate_serial, certificate_issuer, pkcs7_base64, algorithm

  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doc_sigs_document  ON public.document_signatures(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_sigs_signer    ON public.document_signatures(signer_id);

ALTER TABLE public.document_signatures DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.document_signatures TO service_role, authenticated;
GRANT SELECT ON public.document_signatures TO anon;

-- ── AUDIT_LOG ─────────────────────────────────────────────────────────────────
-- Generic audit trail (document status changes, gate blocks, etc.)
CREATE TABLE IF NOT EXISTS public.doc_audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES public.logistics_documents(id) ON DELETE CASCADE,
  actor_id    TEXT NOT NULL,         -- user_id who performed the action
  actor_role  TEXT NOT NULL,
  action      TEXT NOT NULL,         -- 'upload' | 'approve' | 'reject' | 'sign' | 'delete' | 'gate_check'
  from_status TEXT,
  to_status   TEXT,
  comment     TEXT,
  meta        JSONB DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doc_audit_document ON public.doc_audit_logs(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_audit_actor    ON public.doc_audit_logs(actor_id);

ALTER TABLE public.doc_audit_logs DISABLE ROW LEVEL SECURITY;
GRANT ALL ON public.doc_audit_logs TO service_role, authenticated;
GRANT SELECT ON public.doc_audit_logs TO anon;

-- ── HELPER FUNCTION: Check stage gate ────────────────────────────────────────
-- Returns array of missing required doc_types for a given gate stage
CREATE OR REPLACE FUNCTION public.check_stage_gate(
  p_order_id   UUID,
  p_driver_id  UUID,
  p_vehicle_id UUID,
  p_stage      TEXT,         -- 'before_accept' | 'before_departure' | 'international'
  p_is_international BOOLEAN DEFAULT false
)
RETURNS TABLE(missing_category TEXT, missing_doc_type TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req RECORD;
  required_docs TEXT[][] := ARRAY[]::TEXT[][];
BEGIN
  -- Define required docs per stage (hardcoded business logic)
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
  END IF;

  -- For each required doc, check if approved version exists
  FOR i IN 1..array_length(required_docs, 1) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.logistics_documents d
      WHERE d.status IN ('approved', 'signed')
        AND d.doc_category = required_docs[i][1]::doc_category
        AND d.doc_type = required_docs[i][2]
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

SELECT 'Migration 002 applied: documents module created' AS status;
