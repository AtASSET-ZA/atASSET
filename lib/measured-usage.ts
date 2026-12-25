import type { PoolClient } from 'pg';
import { averageUsageMetric } from './asset-usage';
import { measuredUsage, usageToday, type MeterSample, type MeasuredUsage } from './average-usage-math';

// Optional ledgers are installed on first use. Only select from those already present.
const sources = {
  asset_history_events: `SELECT asset_id AS id, ((after_data->>'meter_confirmed_at')::timestamptz AT TIME ZONE 'Africa/Johannesburg')::date AS day,
      after_data->>'hours' AS reading, NULL AS metric, after_data->>'kind' AS kind, after_data->'specs_json' AS specs, after_data->>'life_worked_percent' AS wear
    FROM public.asset_history_events
    WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND record_table='asset_register_items'
      AND created_at >= ($3::date-90)::timestamp AT TIME ZONE 'Africa/Johannesburg'
      AND after_data->>'meter_confirmed_at' IS DISTINCT FROM before_data->>'meter_confirmed_at'
      AND after_data#>>'{specs_json,trackingUsage,estimated}' IS DISTINCT FROM 'true'`,
  fuel_slips: `SELECT asset_register_item_id, document_date, meter.value::text, meter.metric, NULL, NULL, NULL
    FROM public.fuel_slips
    CROSS JOIN LATERAL (VALUES ('hours',hour_meter_reading),('km',odometer_reading)) AS meter(metric,value)
    WHERE meter.value IS NOT NULL AND review_required IS NOT TRUE AND user_id=$1 AND asset_register_item_id=ANY($2::uuid[])
      AND target_type='asset' AND record_status='active' AND document_date >= $3::date-90`,
  fuel_storage_events: `SELECT asset_register_item_id::uuid, coalesce(issue_date,(issue_at AT TIME ZONE 'Africa/Johannesburg')::date),
      asset_usage_reading::text, asset_usage_metric, NULL, NULL, NULL
    FROM public.fuel_storage_events WHERE user_id=$1 AND asset_register_item_id=ANY(($2::uuid[])::text[])
      AND asset_usage_reading IS NOT NULL`,
  asset_invoices: `SELECT asset_register_item_id, invoice_date, usage_reading::text, usage_metric, NULL, NULL, NULL
    FROM public.asset_invoices WHERE user_id=$1 AND asset_register_item_id=ANY($2::uuid[])
      AND owner_storage_status IN ('owner','approved') AND invoice_date >= $3::date-90`,
  asset_maintenance_records: `SELECT asset_register_item_id, (completed_at AT TIME ZONE 'Africa/Johannesburg')::date,
      completed_usage::text, usage_metric, NULL, NULL, NULL
    FROM public.asset_maintenance_records WHERE user_id=$1 AND asset_register_item_id=ANY($2::uuid[])
      AND status='done' AND completed_at >= ($3::date-90)::timestamp AT TIME ZONE 'Africa/Johannesburg'`,
};

export async function loadMeasuredUsage(db:Pick<PoolClient,'query'>,owner:string,assets:{id:string;usageMetric:string}[],includeBaseline=false,inTransaction=false) {
  const rates = new Map<string,MeasuredUsage>();
  const metrics = new Map(assets.filter(a=>['hours','km','percentage'].includes(a.usageMetric)).map(a=>[a.id,a.usageMetric]));
  if (!metrics.size) return rates;
  try {
    const today=usageToday();
    // A failed PostgreSQL statement aborts the caller's transaction until rolled back.
    // Pool reads run outside a transaction and must never issue connection-local savepoints.
    async function read(sql:string, params:unknown[]) {
      if(!inTransaction)return db.query(sql,params);
      await db.query('SAVEPOINT meter_sources');
      try {
        return await db.query(sql,params);
      } catch(error) {
        await db.query('ROLLBACK TO SAVEPOINT meter_sources');
        throw error;
      } finally {
        await db.query('RELEASE SAVEPOINT meter_sources');
      }
    }
    const installed=await read("SELECT name FROM unnest($1::text[]) AS t(name) WHERE to_regclass('public.'||name) IS NOT NULL",[Object.keys(sources)]);
    const tables=new Set(installed.rows.map(r=>r.name));
    const register=`SELECT id, (meter_confirmed_at AT TIME ZONE 'Africa/Johannesburg')::date AS day,
        CASE WHEN specs_json#>>'{trackingUsage,estimated}'='true'
          THEN specs_json#>>'{trackingUsage,baselineValue}' ELSE hours::text END AS reading,
        NULL::text AS metric, kind::text AS kind, specs_json::jsonb AS specs, to_jsonb(ai)->>'life_worked_percent' AS wear
      FROM public.asset_register_items ai WHERE user_id=$1 AND id=ANY($2::uuid[])`;
    const ledgers=Object.entries(sources).filter(([table])=>tables.has(table));
    const samples=(queries:string[])=>read(`SELECT id,day::text AS date,reading,metric,kind,specs,wear FROM (
      ${queries.join(' UNION ALL ')}
    ) samples(id,day,reading,metric,kind,specs,wear)
    WHERE day BETWEEN $3::date-90 AND $3::date AND (reading IS NOT NULL OR wear IS NOT NULL)`,
      [owner,[...metrics.keys()],today]);
    // Keep one batched query in normal operation. Isolate incompatible ledgers on failure.
    const result=await samples([register,...ledgers.map(([,sql])=>sql)]).catch(async()=>{
      const combined=await samples([register]);
      for(const [table,sql] of ledgers){
        try {
          const extra=await samples([sql]);
          for(const row of extra.rows)combined.rows.push(row);
        } catch(error) {
          console.error('Skipping unavailable meter source',table,(error as {code?:string}).code);
        }
      }
      return combined;
    });
    const groups=new Map<string,MeterSample[]>();
    for (const row of result.rows) {
      const metric=row.metric ?? averageUsageMetric({lifeWorkedPercent:row.wear,kind:row.kind,hours:row.reading,specsJson:row.specs});
      if (!metric || !metrics.has(row.id)) continue;
      const group=groups.get(row.id) ?? [];
      const reading=metric==='percentage' && !row.metric ? row.wear : row.reading;
      if(reading==null || reading==='' || (metric==='percentage' && Number(reading)>100))continue;
      group.push({metric,value:Number(reading),date:row.date});
      groups.set(row.id,group);
    }
    for (const [id,samples] of groups) {
      const rate=measuredUsage(samples,metrics.get(id)!,today);
      if (rate) rates.set(id,rate);
      else if(includeBaseline){
        // A single confirmed reading can anchor an owner-entered rate only.
        const latest=samples.filter(s=>s.metric===metrics.get(id) && Number.isFinite(s.value) && s.value>=0 && s.date<=today)
          .sort((a,b)=>b.date.localeCompare(a.date)||b.value-a.value)[0];
        if(latest) rates.set(id,{...latest,count:1,days:0,daily:0,annual:0,monthly:0});
      }
    }
  } catch(error) {
    // A forecast must never block editing or saving a real reading.
    console.error('Could not calculate measured usage',error);
  }
  return rates;
}
