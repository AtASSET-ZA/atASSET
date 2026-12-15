CREATE TABLE IF NOT EXISTS asset_share_opening_events (
  token text NOT NULL REFERENCES asset_share_links(token) ON DELETE CASCADE,
  viewer_key text NOT NULL,
  account_id text REFERENCES "user"(id) ON DELETE CASCADE,
  visit_id uuid NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(token,viewer_key,visit_id)
);
CREATE INDEX IF NOT EXISTS share_opening_history ON asset_share_opening_events(token,viewer_key,opened_at DESC);
