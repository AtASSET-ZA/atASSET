import {getDb} from './db';
import {listAssetChecklistItems} from './asset-checklist-db';
import type {AssetMaintenanceRecord} from './asset-maintenance';
import type {Brief} from './workshop-job';

export async function readBrief(record:AssetMaintenanceRecord):Promise<Brief|undefined>{
  const result=await getDb().query('SELECT job_brief FROM maintenance_schedule_routes WHERE record_id=$1 AND owner_id=$2 AND asset_id=$3',
    [record.id,record.userId,record.assetId]);
  return result.rows[0]?.job_brief??undefined;
}

export async function approvedChecklist(record:AssetMaintenanceRecord){
  if(!(await readBrief(record))?.checklist)return [];
  const items=await listAssetChecklistItems(record.userId,record.assetId);
  return items.filter(item=>!item.hidden && (record.maintenanceType==='checkup'?item.mode==='checked':item.mode!=='checked'));
}
