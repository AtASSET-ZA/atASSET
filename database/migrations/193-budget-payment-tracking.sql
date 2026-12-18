-- Begin tracking on deployment (or creation for new schedules). Earlier instalments
-- may already be in the ledger and must not be reserved retrospectively.
alter table if exists public.asset_recurring_commitments
  add column if not exists budget_tracking_from date not null default ((now() at time zone 'Africa/Johannesburg')::date),
  add column if not exists budget_payment_states jsonb not null default '{}'::jsonb,
  add column if not exists budget_paused_since date,
  add column if not exists budget_pause_windows jsonb not null default '[]'::jsonb;
