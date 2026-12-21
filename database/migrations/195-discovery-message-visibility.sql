-- Keep the original visibility promise for existing messages and older clients.
alter table if exists public.asset_discovery_enquiries
  add column if not exists show_message_before_approval boolean not null default false;
