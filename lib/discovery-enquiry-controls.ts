import type { PoolClient } from "pg";
import { getDb } from "./db";

let ready: Promise<void> | undefined;
export function ensureEnquiryControls() {
  return ready ??= getDb().query(`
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
  `).then(() => {}).catch(error => {
    ready = undefined;
    throw error;
  });
}

type Writer = Pick<PoolClient, "query">;

// Serialize sends and admin decisions for this account. Counts must use a fresh
// statement snapshot after the previous transaction has released the lock.
export async function lockEnquirer(writer: Writer, userId: string) {
  await writer.query("select pg_advisory_xact_lock(hashtext('discovery-send'),hashtext($1))", [userId]);
}

export async function checkEnquiryLimit(writer: Writer, userId: string, owner: string): Promise<string> {
  await lockEnquirer(writer, userId);
  const {rows:[state]} = await writer.query(`
    select c.suspended_reason,
      case when volume.same_owner >= l.per_owner then 'for this owner in 24 hours'
           when volume.hour_count >= l.hourly then 'in one hour'
           when volume.total >= l.daily then 'in 24 hours' end as exceeded
    from public.discovery_enquiry_limits l
    left join public.discovery_enquiry_controls c on c.user_id=$1
    cross join (
      select count(*) as total, count(*) filter(where owner_user_id=$2) as same_owner,
        count(*) filter(where created_at > now()-interval '1 hour') as hour_count
      from public.asset_discovery_enquiries
      where requester_user_id=$1 and created_at > now()-interval '24 hours'
    ) volume
  `, [userId,owner]);
  if (state.suspended_reason) return "Discovery enquiries suspended for this account. Contact support for help.";
  if (!state.exceeded) return "";
  const reason = "Enquiry limit reached " + state.exceeded;
  await writer.query(`
    insert into public.discovery_enquiry_controls as c(user_id, flagged_at, flag_reason)
    values ($1,now(),$2)
    on conflict(user_id) do update set flagged_at=now(), flag_reason=excluded.flag_reason
    where c.flagged_at is null
  `, [userId,reason]);
  return reason + ". Please try again later.";
}
