CREATE TABLE IF NOT EXISTS public.asset_claim_history (
  owner_id text NOT NULL,
  asset_id uuid NOT NULL REFERENCES public.asset_register_items(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0,
  confirmed_on date,
  claims jsonb NOT NULL DEFAULT '[]',
  PRIMARY KEY (owner_id, asset_id),
  CHECK (confirmed_on IS NULL OR claims = '[]'::jsonb)
);

CREATE TABLE IF NOT EXISTS public.asset_claim_files (
  owner_id text NOT NULL,
  asset_id uuid NOT NULL,
  claim_id uuid NOT NULL,
  id uuid PRIMARY KEY,
  content bytea NOT NULL,
  FOREIGN KEY (owner_id, asset_id) REFERENCES public.asset_claim_history ON DELETE CASCADE
);
