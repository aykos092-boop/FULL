-- =============================================
-- Vehicle type + order features
-- =============================================

-- Add vehicle type to orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS vehicle_type TEXT CHECK (
    vehicle_type IN ('tent', 'refrigerator', 'closed_van', 'flatbed', 'tank', 'container', 'oversized', 'minivan')
  );

-- Index for filtering by vehicle type
CREATE INDEX IF NOT EXISTS idx_orders_vehicle_type ON public.orders (vehicle_type) WHERE vehicle_type IS NOT NULL;

COMMENT ON COLUMN public.orders.vehicle_type IS 'Required vehicle type for the cargo: tent, refrigerator, closed_van, flatbed, tank, container, oversized, minivan';
