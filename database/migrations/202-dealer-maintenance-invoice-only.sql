-- NULL preserves the existing automatic cost mode for earlier grants.
ALTER TABLE IF EXISTS public.dealer_maintenance_access
  ADD COLUMN IF NOT EXISTS invoice_only boolean;
