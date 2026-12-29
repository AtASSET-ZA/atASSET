import { getDb } from './db';
import { budgetAmountLabel } from './budget-tracking';
import { listCostBudgetsWithProgress } from './cost-budgets';
import type { HeaderNotificationItem } from './notifications';
import { getSiteOrigin, sendAim4priceEmail } from './email';

export function budgetThreshold(amount:number, spent:number) {
  const limit = Math.round(amount*100);
  const actual = Math.round(spent*100);
  if (limit <= 0) return 0;
  if (actual > limit) return 101;
  if (actual === limit) return 100;
  if (actual*10 >= limit*9) return 90;
  return actual*5 >= limit*4 ? 80 : 0;
}
let ready:Promise<void> | undefined;
async function ensureAlerts() {
  return ready ??= getDb().query(`
    select pg_advisory_xact_lock(hashtext('budget-alerts-v1'));
    create table if not exists budget_warning_preferences(
      owner_id text primary key references "user"(id) on delete cascade,
      inbox boolean not null, email boolean not null, since timestamptz not null default now(),
      next_check timestamptz not null default now());
    create table if not exists budget_warning_events(
      owner_id text references budget_warning_preferences(owner_id) on delete cascade,
      budget_id uuid, period text, level int not null, title text not null, body text not null,
      created_at timestamptz not null default now(), sent_at timestamptz,
      primary key(owner_id,budget_id,period));
  `).then(()=>{}).catch(error=>{ready=undefined;throw error;});
}
export async function warningPreferences(owner:string, settings?:{inbox:boolean;email:boolean}) {
  await ensureAlerts();
  if (settings) await getDb().query(`insert into budget_warning_preferences(owner_id,inbox,email)
    values($1,$2,$3) on conflict(owner_id) do update set inbox=$2,email=$3,since=now(),next_check=now()`,
    [owner,settings.inbox,settings.email]);
  return (await getDb().query('select inbox,email from budget_warning_preferences where owner_id=$1',[owner])).rows[0]
    ?? {inbox:false,email:false};
}

export async function budgetNotifications(owner:string):Promise<HeaderNotificationItem[]> {
  await ensureAlerts();
  const events = await getDb().query(`select e.* from budget_warning_events e join budget_warning_preferences p using(owner_id)
    where owner_id=$1 and p.inbox and e.created_at>=p.since and e.created_at>now()-interval '30 days'
      and exists(select 1 from asset_cost_budgets b where b.id=e.budget_id and b.user_id=e.owner_id)
    order by e.created_at desc limit 40`,[owner]);
  return events.rows.map(e=>({id:['budget',e.budget_id,e.period,e.level].join(':'),category:'budget_warning',
    tone:'warning',title:e.title,body:e.body,href:'/budgets?budgetId='+e.budget_id,createdAtIso:new Date(e.created_at).toISOString()}));
}

// One high-water mark per owner, budget and calendar period. Concurrent workers
// cannot lower the mark or emit separate notices for the same import.
export async function evaluateBudgetWarnings(owner:string, since:Date) {
  for (const b of await listCostBudgetsWithProgress(owner)) {
    if (b.closedPeriod || !b.lastCostAtIso || Date.parse(b.lastCostAtIso) <= since.getTime()) continue;
    const level = budgetThreshold(b.amount,b.spent);
    if (!level) continue;
    const title = level===101 ? 'Over budget' : level===100 ? 'Budget reached' : level+'% of budget used';
    const body = b.assetTitle+' · '+b.periodLabel+' · '+budgetAmountLabel(level===101 ? b.overBy : b.remaining)
      +(level===101 ? ' over budget' : ' remaining');
    await getDb().query(`insert into budget_warning_events(owner_id,budget_id,period,level,title,body)
      values($1,$2,$3,$4,$5,$6) on conflict(owner_id,budget_id,period) do update
      set level=$4,title=$5,body=$6,created_at=now(),sent_at=null where budget_warning_events.level<$4
      `,[owner,b.id,b.periodKey,level,title,body]);
    const pending=await getDb().query(`select u.email from budget_warning_events e join budget_warning_preferences p using(owner_id)
      join "user" u on u.id=p.owner_id where owner_id=$1 and budget_id=$2 and period=$3 and level=$4
      and p.email and u."emailVerified" and e.sent_at is null and e.created_at>=p.since
      and e.created_at>now()-interval '23 hours'`,[owner,b.id,b.periodKey,level]);
    if (!pending.rows[0]?.email) continue;
    const url=new URL('/budgets?budgetId='+b.id,getSiteOrigin()).href;
    const key=['budget',b.id,b.periodKey,level].join(':');
    const safe=body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    await sendAim4priceEmail({to:pending.rows[0].email,subject:title,text:body+' '+url,
      html:'<p>'+safe+'</p><p><a href="'+url+'">View budget</a></p><p>Manage warnings in Budgets.</p>',
      idempotencyKey:key,usage:{accountId:owner,actorId:owner,eventKey:key}});
    await getDb().query('update budget_warning_events set sent_at=now() where owner_id=$1 and budget_id=$2 and period=$3 and level=$4',
      [owner,b.id,b.periodKey,level]);
  }
}

export function startBudgetWarnings() {
  if (process.env.NODE_ENV!=='production') return;
  let running=false;
  setInterval(async()=>{
    if (running) return;
    running=true;
    try {
      await ensureAlerts();
      const batch=await getDb().query(`update budget_warning_preferences set next_check=now()+interval '10 minutes'
        where owner_id in (select owner_id from budget_warning_preferences where (inbox or email)
          and next_check<=now() order by next_check limit 20 for update skip locked) returning owner_id,since`);
      for (const row of batch.rows) {
        try { await evaluateBudgetWarnings(row.owner_id,new Date(row.since)); }
        catch { console.warn('Budget warning pending retry.'); }
      }
    } catch { console.warn('Budget warning checks unavailable.'); }
    finally { running=false; }
  },60000).unref();
}
