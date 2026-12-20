-- Private, one-use data for a whole-link revocation. Never include contact
-- details from the saved routes in public share snapshots or history responses.
CREATE TABLE IF NOT EXISTS public.share_tracking_restores (
  token text NOT NULL REFERENCES public.asset_share_links(token) ON DELETE CASCADE,
  access_id uuid NOT NULL,
  revoked_at timestamptz NOT NULL,
  assignments jsonb NOT NULL,
  PRIMARY KEY (token, access_id)
);
