create table if not exists public.discovery_pins (
  user_id text not null references public."user"(id) on delete cascade,
  actor text not null,
  tab text not null check (tab in ('assets', 'adverts')),
  target_key text not null,
  pinned_at timestamptz not null default clock_timestamp(),
  primary key (user_id, actor, tab, target_key)
);
