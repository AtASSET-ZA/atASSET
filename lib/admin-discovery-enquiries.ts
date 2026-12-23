import { getDb } from "./db";
import { ensureAssetDiscoveryTables } from "./asset-discovery";
import { ensureEnquiryControls, lockEnquirer } from "./discovery-enquiry-controls";

async function prepare() {
  await ensureAssetDiscoveryTables();
  await ensureEnquiryControls();
}

type Limits = {hourly:number; daily:number; per_owner:number};
type Summary = {total:number; pending:number; approved:number; declined:number; people:number; minutes:number|null};
type Account = {user_id:string; name:string; suspended_reason:string|null; flag_reason:string|null; flagged_at:string|null};
type Enquiry = Account & {id:string; asset:string; owner:string; owner_user_id:string; created_at:string; responded:string|null; status:string; requester_message:string; volume:number};
type Audit = {id:string; actor_id:string; subject_id:string|null; action:string; reason:string; created_at:string};

export async function enquiryReport(query:string, status:string, page:number) {
  await prepare();
  const db = getDb();
  const [limits, summary, accounts, activity, history] = await Promise.all([
    db.query<Limits>('select hourly,daily,per_owner from discovery_enquiry_limits'),
    db.query<Summary>(`
      select count(*)::int total, count(distinct requester_user_id)::int people,
        count(*) filter(where status='pending')::int pending,
        count(*) filter(where status='approved')::int approved,
        count(*) filter(where status='temporarily_denied')::int declined,
        round(avg(extract(epoch from coalesce(approved_at,denied_at)-created_at))/60)::int minutes
      from asset_discovery_enquiries`),
    db.query<Account>(`
      select c.*,coalesce(nullif(p.business_name,''),nullif(p.display_name,''),u.email,c.user_id) as name
      from discovery_enquiry_controls c left join account_profiles p on p.user_id=c.user_id
      left join public."user" u on u.id=c.user_id
      where c.flagged_at is not null or c.suspended_reason is not null
      order by c.flagged_at desc,c.user_id`),
    db.query<Enquiry>(`
      with activity as (
        select e.*,count(*) over(partition by requester_user_id)::int volume
        from asset_discovery_enquiries e
      )
      select e.id,e.requester_user_id user_id,e.owner_user_id,e.created_at,e.status,e.volume,
        coalesce(e.approved_at,e.denied_at) responded,e.requester_message,
        coalesce(nullif(a.title,''),nullif(a.typed_model_name,''),nullif(concat_ws(' ',a.brand_name,a.model_name),''),e.asset_register_item_id::text) asset,
        coalesce(nullif(p.business_name,''),nullif(p.display_name,''),u.email,e.requester_user_id) as name,
        coalesce(nullif(o.business_name,''),nullif(o.display_name,''),v.email,e.owner_user_id) as owner,
        c.flagged_at,c.flag_reason,c.suspended_reason
      from activity e
      left join asset_register_items a on a.id=e.asset_register_item_id
      left join account_profiles p on p.user_id=e.requester_user_id
      left join account_profiles o on o.user_id=e.owner_user_id
      left join public."user" u on u.id=e.requester_user_id
      left join public."user" v on v.id=e.owner_user_id
      left join discovery_enquiry_controls c on c.user_id=e.requester_user_id
      where ($1='' or e.status=$1) and ($2='' or strpos(lower(concat_ws(' ',a.title,a.typed_model_name,
        a.brand_name,a.model_name,e.asset_register_item_id,p.business_name,p.display_name,o.business_name,
        o.display_name,u.email,v.email,e.requester_user_id,e.owner_user_id)),lower($2))>0)
      order by e.created_at desc,e.id desc limit 26 offset $3`,[status,query.slice(0,120).trim(),page*25]),
    db.query<Audit>('select * from discovery_enquiry_audit order by id desc limit 25')
  ]);
  return {limits:limits.rows[0],summary:summary.rows[0],accounts:accounts.rows,history:history.rows,
    enquiries:activity.rows.slice(0,25),more:activity.rows.length>25};
}

export type EnquiryReport = Awaited<ReturnType<typeof enquiryReport>>;

export class InvalidControl extends Error {}

export async function changeEnquiryControls(actor:string, body:Record<string,unknown>) {
  const action = body?.action;
  const user = typeof body?.userId === "string" ? body.userId.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const limits = [body?.hourly, body?.daily, body?.per_owner];
  if (action === "limits") {
    if (!limits.every(n => typeof n === "number" && Number.isInteger(n) && n>=1 && n<=10000))
      throw new InvalidControl("Enter whole numbers from 1 to 10 000.");
  } else if (!user || !["suspend","reinstate","clear"].includes(String(action)) || typeof action !== "string" ||
    !reason || reason.length>300) throw new InvalidControl("Choose an account and enter a reason (1–300 characters).");
  await prepare();
  const client = await getDb().connect();
  try {
    await client.query("begin");
    if (action === "limits") {
      await client.query("update discovery_enquiry_limits set hourly=$1,daily=$2,per_owner=$3",limits);
    } else {
      await lockEnquirer(client,user);
      const result = action === "suspend"
        ? await client.query(`insert into discovery_enquiry_controls as c(user_id,suspended_reason)
            select $1::text,$2::text where exists(select 1 from asset_discovery_enquiries where requester_user_id=$1)
            on conflict(user_id) do update set suspended_reason=excluded.suspended_reason where c.suspended_reason is null returning user_id`,[user,reason])
        : await client.query(action === "clear"
            ? "update discovery_enquiry_controls set flagged_at=null,flag_reason=null where user_id=$1 and flagged_at is not null returning user_id"
            : "update discovery_enquiry_controls set suspended_reason=null where user_id=$1 and suspended_reason is not null returning user_id",[user]);
      if (!result.rows.length) throw new InvalidControl("Account state changed. Refresh and try again.");
    }
    await client.query("insert into discovery_enquiry_audit(actor_id,subject_id,action,reason) values ($1,$2,$3,$4)",
      [actor, action==="limits"?null:user,action,action==="limits" ? `Hourly ${limits[0]}, daily ${limits[1]}, per owner ${limits[2]}` : reason]);
    await client.query("commit");
  } catch(error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
