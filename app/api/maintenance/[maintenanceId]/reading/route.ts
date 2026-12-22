import {NextRequest} from 'next/server';
import {getServerSession} from '../../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../../lib/asset-register-account-access';
import {smallTrackingBody,trackingJson} from '../../../../../lib/asset-tracking-api';
import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';
import {ensureAssetMaintenanceTables} from '../../../../../lib/asset-maintenance';
import {updateSharedAssetDetails} from '../../../../../lib/asset-register-db';
import {resolveAssetUsage} from '../../../../../lib/asset-usage';
import {setAssetHistoryActor} from '../../../../../lib/asset-history-schema';
import {getDb} from '../../../../../lib/db';

export async function POST(request:NextRequest,{params}:{params:{maintenanceId:string}}){
  if(!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin))
    return trackingJson({error:'Invalid request origin.'},403);
  const session=await getServerSession({requireActive:true});
  if(!session?.user || !await getAssetRegisterAccountAccess(session))
    return trackingJson({error:'Sign in to the asset account.'},403);
  const body=await smallTrackingBody(request).catch(()=>null);
  const reading=body?.reading;
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(params.maintenanceId) || typeof reading!=='number' ||
      !Number.isFinite(reading) || reading<0 || reading>=1e12 || Number(reading.toFixed(2))!==reading)
    return trackingJson({error:'Enter a valid meter reading with up to two decimal places.'},400);
  await ensureAssetMaintenanceTables();
  const db=await getDb().connect();
  try{
    await db.query('BEGIN');
    const {id:ownerId,name,email}=session.user;
    const row=(await db.query(`SELECT a.id,a.hours,a.kind,a.specs_json,m.usage_metric
      FROM asset_maintenance_records m JOIN asset_register_items a
        ON a.id=m.asset_register_item_id AND a.user_id=m.user_id
      WHERE m.id=$1 AND m.user_id=$2 AND m.status='upcoming' AND m.trigger_type='usage'
        AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' FOR UPDATE OF m,a`,
      [params.maintenanceId,ownerId])).rows[0];
    if(!row || row.id!==body.assetId || !['hours','km'].includes(row.usage_metric) ||
       row.usage_metric!==body.metric || resolveAssetUsage({kind:row.kind,hours:row.hours,specsJson:row.specs_json}).metric!==row.usage_metric){
      await db.query('ROLLBACK');
      return trackingJson({error:'Asset or schedule changed. Refresh and try again.'},409);
    }
    await setAssetHistoryActor(db,ownerId,name||email,'Maintenance meter confirmation');
    await updateSharedAssetDetails(db,ownerId,row.id,{usage:reading});
    await db.query('COMMIT');
    return trackingJson({ok:true});
  }catch(error){
    await db.query('ROLLBACK');
    const lower=error instanceof Error && error.message.startsWith('Usage cannot decrease');
    return trackingJson({error:lower?'The reading cannot be lower than the last confirmed reading.':'Unable to confirm this reading. Refresh and try again.'},lower?400:500);
  }finally{db.release();}
}
