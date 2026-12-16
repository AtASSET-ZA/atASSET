import type { PoolClient } from 'pg';
import { getDb } from './db';
import { readSharedPhotoAsset, saveSharedPhotoList } from './asset-register-db';
import { buildAssetRegisterUploadUrl, deleteUnreferencedAssetRegisterUploads, isBucketOnlyAssetRegisterUploadId, listInternalAssetRegisterUploadIds } from './asset-register-uploads';
import { setAssetHistoryActor } from './asset-history-schema';
import { ExternalLeadAccessError } from './external-lead-access';
import { specialistIdentityAccess } from './register-share-access';
import { ensureSharingFoundation } from './sharing-foundation';

async function uploadedPhotoNames(client: PoolClient, owner: string, ids: string[]) {
  const names = new Map<string, string>();
  for (const bucket of [false, true]) {
    const group = ids.filter(id => isBucketOnlyAssetRegisterUploadId(id) === bucket);
    if (!group.length) continue;
    const table = bucket ? 'asset_register_bucket_uploads' : 'asset_register_uploads';
    const {rows} = await client.query<{id:string;file_name:string}>(
      `SELECT id, file_name FROM ${table} WHERE user_id=$1 AND upload_category='shared-asset-photo' AND id=ANY($2)`, [owner,group]);
    for (const row of rows) names.set(row.id, row.file_name);
  }
  return names;
}

export async function licencePhotoUploads(token: string, assetId: string, removeId?: string) {
  const scope = await specialistIdentityAccess(token, assetId, 'addPhotos');
  if(scope.audience!=='Licence renewal partner' && scope.audience!=='Accountant' && scope.audience!=='Financier' && !(scope.audience==='Insurer' && scope.lead.details?.permissionSelection)) throw new ExternalLeadAccessError('Photo management unavailable.',403);
  await ensureSharingFoundation();
  let removedUrl: string | undefined;
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    const asset = await readSharedPhotoAsset(client, scope.owner, assetId, removeId !== undefined);
    await scope.lock(client);
    // Upload events predate the photo manager and also identify older contributions.
    const liveIds = listInternalAssetRegisterUploadIds(asset.photos);
    const {rows} = await client.query<{event_key:string}>(
      `SELECT event_key FROM sharing_usage_events WHERE metric='upload' AND token=$1
       AND asset_id=$2 AND account_id=$3 AND actor_id=$3 AND event_key=ANY($4::text[])`,
      [token, assetId, scope.user.id, removeId === undefined ? liveIds : [removeId]]);
    const own = new Set(rows.map(row => row.event_key));
    if (removeId !== undefined) {
      if (!/^(?:bkt-)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(removeId) || !own.has(removeId)) {
        throw new ExternalLeadAccessError('This uploaded photo is unavailable.',404);
      }
      const url = buildAssetRegisterUploadUrl(removeId);
      if ((await uploadedPhotoNames(client,scope.owner,[removeId])).has(removeId)) removedUrl = url;
      const remaining = asset.photos.filter(photo => photo !== url);
      if (remaining.length !== asset.photos.length) {
        if (!removedUrl) throw new ExternalLeadAccessError('This uploaded photo is unavailable.',404);
        await setAssetHistoryActor(client,scope.user.id,scope.user.name || scope.user.email,'Shared link');
        await saveSharedPhotoList(client,scope.owner,assetId,remaining);
      }
      // The ordinary register cleanup preserves uploads still referenced by another asset.
      await client.query('COMMIT');
    } else {
      const ids = liveIds.filter(id => own.has(id));
      const names = await uploadedPhotoNames(client,scope.owner,ids);
      const photos = ids.flatMap(id => {
        const name = names.get(id);
        return name ? [{id, url:buildAssetRegisterUploadUrl(id), name}] : [];
      });
      await client.query('COMMIT');
      return photos;
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  if (removedUrl) await deleteUnreferencedAssetRegisterUploads({userId:scope.owner,uploadIds:[removedUrl]});
  return [];
}
