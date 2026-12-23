do $controls$
begin
  perform pg_advisory_xact_lock(hashtext('public.discovery_enquiry_controls'));
  create table if not exists public.discovery_enquiry_limits (
    singleton boolean primary key default true check(singleton),
    hourly int not null default 5 check(hourly between 1 and 10000),
    daily int not null default 15 check(daily between 1 and 10000),
    per_owner int not null default 3 check(per_owner between 1 and 10000)
  );
  insert into public.discovery_enquiry_limits default values on conflict do nothing;
  create table if not exists public.discovery_enquiry_controls (
    user_id text primary key references public."user"(id) on delete cascade,
    suspended_reason text,
    flagged_at timestamptz,
    flag_reason text
  );
  create table if not exists public.discovery_enquiry_audit (
    id bigserial primary key,
    actor_id text not null,
    subject_id text,
    action text not null,
    reason text not null,
    created_at timestamptz not null default now()
  );
  create index if not exists discovery_enquiry_volume on public.asset_discovery_enquiries(requester_user_id,created_at desc);
end $controls$;
