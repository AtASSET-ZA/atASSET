import type { PoolClient } from 'pg';
import { getDb } from './db';

// Keep only the reporting identity. Never expose this table to operational asset pickers.
export const financialAssets = `(
  select id, user_id, register_id, title from public.asset_register_items
  union all
  select id, user_id, register_id, title || ' (deleted)' from public.financial_asset_history
)`;

type LedgerTable = 'asset_invoices' | 'asset_invoice_documents' | 'asset_cost_budgets' | 'fuel_slips' | 'fuel_storage_events';

// Called after each module's existing table setup, including on upgraded databases.
export async function ensureFinancialHistory(tables: LedgerTable[]) {
  const db = getDb();
  // Different ledger endpoints can initialise concurrently after a deploy.
  const client = await db.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('atasset.financial-asset-history'))");
    await client.query(`create table if not exists public.financial_asset_history (
      user_id text not null, id uuid not null, title text not null, serial_number text,
      register_id uuid, deleted_at timestamptz not null default now(), primary key(user_id,id)
    )`);
    for (const table of tables) {
      const installed = await client.query(`select 1 from information_schema.columns
        where table_schema='public' and table_name=$1 and column_name='historical_asset_id'`, [table]);
      if (installed.rows.length) continue;
      const required = table === 'asset_invoices' || table === 'asset_invoice_documents';
      await client.query(`alter table public.${table}
        add column historical_asset_id uuid,
        ${required ? 'alter column asset_register_item_id drop not null,' : ''}
        add foreign key (user_id,historical_asset_id) references public.financial_asset_history(user_id,id) not valid,
        add check (num_nonnulls(asset_register_item_id,historical_asset_id) ${required ? '=' : '<='} 1) not valid`);
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export async function preserveFinancialHistory(client: PoolClient, owner: string, asset: string) {
  const saved = await client.query(`insert into public.financial_asset_history(user_id,id,title,serial_number,register_id)
    select user_id,id,coalesce(nullif(title,''),'Saved asset'),
      coalesce(nullif(to_jsonb(a)->>'serial_number',''),to_jsonb(a)->>'serialNumber'),register_id
    from public.asset_register_items a where user_id=$1 and id=$2 and lifecycle_state in ('disposed','transfer_pending')
    returning id`, [owner,asset]);
  if (!saved.rowCount) throw Error('Asset ownership changed during deletion.');
  // Move the links before the live foreign keys cascade. Keep invoice IDs, blocks,
  // supporting documents, posted captures and fuel-to-invoice links intact.
  let linked = false;
  for (const table of ['asset_invoice_documents','asset_invoices','asset_cost_budgets','fuel_slips','fuel_storage_events']) {
    const key = table === 'fuel_storage_events' ? '$2::uuid::text' : '$2::uuid';
    const moved = await client.query(`update public.${table} set historical_asset_id=$2::uuid, asset_register_item_id=null
      where user_id=$1 and asset_register_item_id=${key}`, [owner,asset]);
    if (moved.rowCount) linked = true;
  }
  if (!linked) {
    await client.query(`delete from public.financial_asset_history where user_id=$1 and id=$2
      and not exists (select 1 from public.asset_cost_budget_history
        where user_id=$1 and (asset_register_item_id=$2 or $2=any(group_asset_ids)))`, [owner,asset]);
  }
}

export async function checkDisposalDate(client: PoolClient, owner: string, id: string, date: string | null | undefined) {
  const result = await client.query(`select effective_date::text as day from public.asset_lifecycle_events
    where owner_user_id=$1 and asset_register_item_id=$2 and event_type='disposed'
    order by created_at desc,id desc limit 1`, [owner,id]);
  const day = result.rows[0]?.day;
  if (!date || !day || date > day) throw Error('Enter a date on or before disposal.');
}

export async function checkCostDate(client: PoolClient, owner: string, id: string, date: string | null | undefined) {
  const result = await client.query(`select coalesce(to_jsonb(a)->>'lifecycle_state','active') as state
    from public.asset_register_items a where user_id=$1 and id=$2 for share`, [owner,id]);
  const state = result.rows[0]?.state;
  if (state === 'disposed' || state === 'transfer_pending') await checkDisposalDate(client, owner, id, date);
  else if (state !== 'active') throw Error('ASSET_NOT_FOUND');
}
