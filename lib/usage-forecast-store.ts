import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {usageToday} from './average-usage-math';
import {validPlan,type Plan,type Suggestion} from './usage-forecast';

type Db=Pick<PoolClient,'query'>;
type Settings={maintenance?:boolean;accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};

async function ensure(db:Db){
  await db.query(`CREATE TABLE IF NOT EXISTS public.asset_usage_forecasts(
    owner_id text NOT NULL,
    asset_id uuid NOT NULL REFERENCES public.asset_register_items(id) ON DELETE CASCADE,
    actor text NOT NULL, payload jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(owner_id,asset_id,actor))`);
}

export async function readForecasts(db:Db,owner:string,ids:string[],includeSuggestions=false){
  const settings=new Map<string,Settings>();
  if(!ids.length) return settings;
  const tables=(await db.query("SELECT to_regclass('public.asset_usage_forecasts') AS installed, to_regclass('public.dealer_maintenance_access') AS dealers")).rows[0];
  if(!tables?.installed) return settings;
  const suggestions=includeSuggestions && tables.dealers ? `OR (updated_at>now()-interval '30 days' AND EXISTS(
      SELECT 1 FROM public.dealer_maintenance_access a WHERE a.id::text=f.actor AND a.is_active AND a.owner_user_id=f.owner_id
      AND a.asset_register_item_id=f.asset_id AND a.can_create_maintenance_schedules AND a.can_update_usage))` : '';
  const rows=await db.query(`SELECT f.asset_id,f.actor,f.payload FROM public.asset_usage_forecasts f
    WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND (actor='' ${suggestions})`,[owner,ids]);
  for(const row of rows.rows){
    const entry:Settings=settings.get(row.asset_id)??{suggestions:[]};
    if(row.actor==='') {
      if(typeof row.payload.maintenance==='boolean') entry.maintenance=row.payload.maintenance;
      if(row.payload.accepted) entry.accepted=row.payload.accepted; else entry.plan=row.payload;}
    else if(validPlan(row.payload,row.payload.metric)) entry.suggestions.push(row.payload as Suggestion);
    settings.set(row.asset_id,entry);
  }
  return settings;
}

export async function saveForecast(db:Db,owner:string,id:string,metric:string,input:Record<string,unknown>){
  await ensure(db);
  if(input.action==='dismissForecast' && typeof input.id==='string'){
    await db.query("DELETE FROM public.asset_usage_forecasts WHERE owner_id=$1 AND asset_id=$2 AND actor<>'' AND payload->>'id'=$3",[owner,id,input.id]);
    return;
  }
  if(input.plan===null && typeof input.accepted==='number' && input.accepted>0 && input.accepted<=(metric==='hours'?24:10000)){
    await db.query(`INSERT INTO public.asset_usage_forecasts(owner_id,asset_id,actor,payload) VALUES($1,$2,'',$3)
      ON CONFLICT(owner_id,asset_id,actor) DO UPDATE SET payload=excluded.payload,updated_at=now()`,
      [owner,id,{accepted:{metric,daily:input.accepted},maintenance:input.maintenance}]);
    return;
  }
  if(input.plan===null){
    await db.query("DELETE FROM public.asset_usage_forecasts WHERE owner_id=$1 AND asset_id=$2 AND actor='' ",[owner,id]);
    return;
  }
  if(!validPlan(input.plan,metric)) throw Error('Check the daily usage, working days and end date.');
  const {daily,days,until}=input.plan;
  const seasons=input.plan.seasons?.map(({name,start,end,daily,days,repeat})=>({name:name.trim(),start,end,daily,days,repeat}));
  await db.query(`INSERT INTO public.asset_usage_forecasts(owner_id,asset_id,actor,payload) VALUES($1,$2,'',$3)
    ON CONFLICT(owner_id,asset_id,actor) DO UPDATE SET payload=CASE
      WHEN (asset_usage_forecasts.payload - 'start' - 'maintenance' - 'seasons')=(excluded.payload - 'start' - 'maintenance' - 'seasons')
      THEN (asset_usage_forecasts.payload - 'seasons') || (excluded.payload - 'start')
      ELSE excluded.payload END,updated_at=now()`,
    [owner,id,{daily,days,until,metric,seasons,start:usageToday(),maintenance:input.maintenance}]);
  if(typeof input.id==='string') await db.query("DELETE FROM public.asset_usage_forecasts WHERE owner_id=$1 AND asset_id=$2 AND actor<>'' AND payload->>'id'=$3",[owner,id,input.id]);
}

export async function proposeForecast(db:Db,access:string,owner:string,asset:string,dealer:string,name:string,metric:string,input:Record<string,unknown>){
  const reason=typeof input.reason==='string'?input.reason.trim():'';
  if(!validPlan(input.plan,metric)||!reason||reason.length>300) return false;
  const {days,daily,until}=input.plan;
  await ensure(db);
  const result=await db.query(`INSERT INTO public.asset_usage_forecasts(owner_id,asset_id,actor,payload)
    SELECT owner_user_id,asset_register_item_id,id::text,$5::jsonb FROM public.dealer_maintenance_access
    WHERE id=$1 AND owner_user_id=$2 AND asset_register_item_id=$3 AND dealer_user_id=$4
      AND is_active AND can_create_maintenance_schedules AND can_update_usage FOR SHARE
    ON CONFLICT(owner_id,asset_id,actor) DO UPDATE SET payload=excluded.payload,updated_at=now()`,
    [access,owner,asset,dealer,{id:randomUUID(),name,reason,metric,days,daily,until}]);
  return result.rowCount===1;
}
