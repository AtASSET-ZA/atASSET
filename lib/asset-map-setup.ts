import type {PoolClient} from 'pg';
import type {TeamScope} from './team-access';
import {isNoBase,splitSite} from './asset-site';
import {writeAssetSite} from './asset-site-db';

export type MapSetup = {fixed?:boolean; usualSite?:string};

export function parseMapSetup(value:unknown, team:boolean): MapSetup | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const {fixed,usualSite} = value as Record<string,unknown>;
  if (fixed !== undefined && (team || typeof fixed !== 'boolean')) return null;
  if (usualSite !== undefined) {
    if (fixed || typeof usualSite !== 'string' || usualSite.length > 2000 || /[\x00-\x1f]/.test(usualSite)) return null;
    const pin = splitSite(usualSite);
    if (pin.latitude) {
      if (!Number(pin.latitude) && !Number(pin.longitude)) return null;
    } else if (!usualSite.trim() || usualSite.length > 180 || usualSite !== usualSite.trim() ||
        isNoBase(usualSite) || /(?:^|· )GPS\s/i.test(usualSite)) return null;
  }
  return {fixed,usualSite};
}

// Runs inside the same transaction as the current pin, history event and credit.
export async function applyMapSetup(client:PoolClient, owner:string, id:string, setup:MapSetup, team?:TeamScope) {
  if (team) {
    const {lockTeamScope} = await import('./team-access');
    await lockTeamScope(client,team,id,'updateLocation');
  }
  const args = [id,owner];
  const {rows:[asset]} = await client.query(`SELECT kind, fixed_location, location_movement_confirmed,
    last_known_lat, last_known_lng FROM public.asset_register_items
    WHERE id=$1 AND user_id=$2 AND lifecycle_state IN ('active','disposed','transfer_pending') FOR UPDATE`,args);
  if (!asset) throw Error('ASSET_NOT_FOUND');
  if (asset.last_known_lat != null && asset.last_known_lng != null &&
      (Number(asset.last_known_lat) || Number(asset.last_known_lng))) throw Error('MAP_SETUP_CHANGED');
  if (setup.fixed !== undefined) {
    if (team || asset.kind === 'property' || asset.fixed_location || asset.location_movement_confirmed)
      throw Error('MAP_SETUP_CHANGED');
    // A tracker paired since the form opened must keep its separate confirmation flow.
    const phones = await client.query(`SELECT 1 FROM public.asset_tracking_devices
      WHERE asset_id=$1 AND owner_id=$2 AND (paired_at IS NOT NULL OR
        (revoked_at IS NULL AND pair_expires_at > now())) LIMIT 1`,args);
    if (phones.rowCount) throw Error('MAP_SETUP_CHANGED');
    await client.query(`UPDATE public.asset_register_items SET fixed_location=$3,
      location_movement_confirmed=true WHERE id=$1 AND user_id=$2`,[...args,setup.fixed]);
  }
  if (setup.usualSite) {
    if (asset.fixed_location || asset.kind === 'property' || setup.fixed) throw Error('MAP_SETUP_CHANGED');
    await writeAssetSite(client,owner,id,'',setup.usualSite);
  }
}
