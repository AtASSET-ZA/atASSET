import { getDb } from './db';
import { parseDiscovery } from './discovery';

let ready: Promise<void> | undefined;

export function ensureTotals() {
  return ready ??= getDb().query(`
    create table if not exists public.discovery_daily_totals (
      day date not null, source text not null, landing text not null, metric text not null,
      total bigint not null default 0, primary key (day, source, landing, metric)
    )
  `).then(() => undefined).catch(error => { ready = undefined; throw error; });
}

let signups: Promise<void> | undefined;
function ensureSignups() {
  return signups ??= getDb().query(`
    create table if not exists public.discovery_signups (
      user_id text primary key references public."user"(id) on delete cascade,
      source text not null, landing text not null,
      day date not null default ((now() at time zone 'Africa/Johannesburg')::date)
    )
  `).then(() => undefined).catch(error => { signups = undefined; throw error; });
}

// Only called after account creation. Restrict the attribution to fixed buckets even
// when the sign-up body was constructed outside the website.
export async function recordSignupSource(userId: string, value: unknown, requested: boolean) {
  if (!value || typeof value !== 'object') return;
  const event = parseDiscovery({ ...value, metric: 'registration' });
  if (!event) return;
  await Promise.all([ensureSignups(), ensureTotals()]);
  await getDb().query(`
    with created as (
      insert into public.discovery_signups (user_id,source,landing) values ($1,$2,$3)
      on conflict do nothing returning day,source,landing
    )
    insert into public.discovery_daily_totals (day,source,landing,metric,total)
    select day,source,landing,metric,1 from created cross join unnest($4::text[]) as m(metric)
    on conflict (day,source,landing,metric) do update set total = discovery_daily_totals.total + 1
  `, [userId, event.source, event.landing, requested ? ['registration','paid_plan_request'] : ['registration']]);
}

export type AcquisitionRow = {
  source: string; landing: string; visits: number; starts: number; results: number;
  registrations: number; requests: number; paying: number;
};

// Cohort by registration date. Multiple payments or invoices never multiply a customer.
export async function acquisitionReport(days: 7 | 30 | 90) {
  await Promise.all([ensureSignups(), ensureTotals()]);
  const { rows } = await getDb().query<AcquisitionRow>(`
    with period as (
      select (now() at time zone 'Africa/Johannesburg')::date - ($1::int - 1) as since
    ), customers as (
      select source,landing,count(*)::int as paying from public.discovery_signups s, period
      where s.day >= since and exists (
        select 1 from public.aim4price_billing_invoices i
        where i.user_id=s.user_id and i.status='issued' and i.paid_cents > 0
      ) group by source,landing
    )
    select t.source,t.landing,
      sum(case when metric='visit' then total else 0 end)::int as visits,
      sum(case when metric='valuation_start' then total else 0 end)::int as starts,
      sum(case when metric='valuation_result' then total else 0 end)::int as results,
      sum(case when metric='registration' then total else 0 end)::int as registrations,
      sum(case when metric='paid_plan_request' then total else 0 end)::int as requests,
      coalesce(c.paying,0) as paying
    from public.discovery_daily_totals t cross join period
    left join customers c on c.source=t.source and c.landing=t.landing
    where t.day >= since group by t.source,t.landing,c.paying
    order by registrations desc, visits desc, t.source, t.landing
  `, [days]);
  return rows;
}
