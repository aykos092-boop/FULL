-- =============================================
-- International Shipping Fields
-- Adds is_international, incoterms, pickup_country,
-- delivery_country to the orders table
-- =============================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_international BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS incoterms TEXT,
  ADD COLUMN IF NOT EXISTS pickup_country TEXT,
  ADD COLUMN IF NOT EXISTS delivery_country TEXT;

-- Index for filtering international orders
CREATE INDEX IF NOT EXISTS idx_orders_is_international ON public.orders (is_international)
  WHERE is_international = true;

-- Index for country-based filtering
CREATE INDEX IF NOT EXISTS idx_orders_pickup_country ON public.orders (pickup_country);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_country ON public.orders (delivery_country);

COMMENT ON COLUMN public.orders.is_international IS 'True when pickup and delivery are in different countries';
COMMENT ON COLUMN public.orders.incoterms IS 'Incoterms 2020 delivery terms (EXW, FCA, CPT, CIP, DAP, DPU, DDP, FOB, CIF)';
COMMENT ON COLUMN public.orders.pickup_country IS 'ISO 2-letter country code of pickup location';
COMMENT ON COLUMN public.orders.delivery_country IS 'ISO 2-letter country code of delivery location';
