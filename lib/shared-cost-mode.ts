import type {PoolClient} from 'pg';

type Db=Pick<PoolClient,'query'>;

// Preview-only connections have no effect. Restrict the default to the register
// that actually imports paid bills. Older installations create this table lazily.
export async function automaticCostSql(db: Db) {
  const {rows}=await db.query(`select exists(select 1 from pg_attribute where attrelid=to_regclass('public.sage_za_connections')
    and attname='sync_register' and not attisdropped) as configured`);
  return rows[0]?.configured ? `exists(select 1 from public.sage_za_connections sync
    where sync.owner_id=asset.user_id and sync.company_id is not null
    and sync.sync_register=to_jsonb(asset)->>'register_id')` : 'false';
}

export async function uploadOnly(db:Db,owner:string,assetId:string,actor:string,
  grant:{link:true; invoiceOnly?:boolean}|{link:false}) {
  if (actor===owner) return false;
  if (grant.link && typeof grant.invoiceOnly==='boolean') return grant.invoiceOnly;
  const fallback=await automaticCostSql(db);
  const query=grant.link ? fallback : `coalesce((select (to_jsonb(a)->>'invoice_only')::boolean
    from public.dealer_maintenance_access a where a.owner_user_id=asset.user_id
      and a.asset_register_item_id=asset.id and a.dealer_user_id=$3 and a.is_active and a.can_add_costs),${fallback})`;
  const result=await db.query(`select ${query} as restricted from public.asset_register_items asset
    where asset.user_id=$1 and asset.id=$2::uuid`,grant.link?[owner,assetId]:[owner,assetId,actor]);
  if (!result.rows.length) throw Error('This shared asset is unavailable.');
  return result.rows[0].restricted===true;
}
