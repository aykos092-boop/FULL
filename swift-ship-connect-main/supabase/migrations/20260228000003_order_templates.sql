-- =============================================
-- Order templates (saved routes)
-- =============================================

CREATE TABLE IF NOT EXISTS public.order_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id     TEXT NOT NULL,          -- Firebase UID
  name          TEXT NOT NULL,          -- User-given name, e.g. "Ташкент → Алматы"
  cargo_type    TEXT,
  pickup_region TEXT,
  pickup_city   TEXT,
  pickup_address TEXT,
  delivery_region TEXT,
  delivery_city   TEXT,
  delivery_address TEXT,
  vehicle_type  TEXT,
  weight        DECIMAL(10,2),
  description   TEXT,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_templates_client ON public.order_templates (client_id);

COMMENT ON TABLE public.order_templates IS 'Saved order templates for quick repeat orders';
