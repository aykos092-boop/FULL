-- =============================================
-- Customs status + cargo special flags
-- =============================================

-- Add customs tracking to deals
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS customs_status TEXT CHECK (
    customs_status IN ('at_pickup_customs', 'customs_cleared_pickup', 'at_destination_customs', 'customs_cleared')
  ),
  ADD COLUMN IF NOT EXISTS customs_updated_at TIMESTAMP WITH TIME ZONE;

-- Add special cargo flags to orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_adr         BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS adr_class      TEXT,
  ADD COLUMN IF NOT EXISTS adr_un_number  TEXT,
  ADD COLUMN IF NOT EXISTS adr_packaging_group TEXT,
  ADD COLUMN IF NOT EXISTS is_cold_chain  BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS cold_temp_min  DECIMAL(5,1),
  ADD COLUMN IF NOT EXISTS cold_temp_max  DECIMAL(5,1),
  ADD COLUMN IF NOT EXISTS cold_regime    TEXT,
  ADD COLUMN IF NOT EXISTS has_insurance  BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS insurance_type TEXT,
  ADD COLUMN IF NOT EXISTS insurance_premium DECIMAL(12,2);

-- Indexes for filtering special cargo
CREATE INDEX IF NOT EXISTS idx_orders_is_adr        ON public.orders (is_adr)        WHERE is_adr = true;
CREATE INDEX IF NOT EXISTS idx_orders_is_cold_chain ON public.orders (is_cold_chain) WHERE is_cold_chain = true;
CREATE INDEX IF NOT EXISTS idx_deals_customs_status  ON public.deals  (customs_status);

COMMENT ON COLUMN public.deals.customs_status IS 'Current customs processing stage for international shipments';
COMMENT ON COLUMN public.orders.is_adr         IS 'True if cargo is classified as dangerous goods (ADR)';
COMMENT ON COLUMN public.orders.is_cold_chain  IS 'True if cargo requires temperature-controlled transport';
