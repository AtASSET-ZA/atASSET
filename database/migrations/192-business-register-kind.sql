-- A null kind keeps the primary/other convention for existing registers.
ALTER TABLE public.asset_registers
  ADD COLUMN IF NOT EXISTS register_kind text CHECK (register_kind IN ('business','client'));
