import type { PoolClient } from 'pg';

// Call inside the lifecycle transaction, after locking the asset. Older registers
// may never have enabled Marketplace. Keep the snapshots for advert reporting.
export async function withdrawAssetAdverts(client: PoolClient, owner: string, assetId: string) {
  const tables = await client.query("select to_regclass('public.marketplace_listings') as listings");
  if (!tables.rows[0]?.listings) return;
  await client.query(`
    update public.marketplace_listings
    set status = 'withdrawn', withdrawn_at = coalesce(withdrawn_at, now()), updated_at = now()
    where user_id = $1 and lower(status) = 'live'
      and (asset_register_item_id = $2::uuid or specs_json->>'studioSourceAsset' = $2::uuid::text)
  `, [owner, assetId]);
}
