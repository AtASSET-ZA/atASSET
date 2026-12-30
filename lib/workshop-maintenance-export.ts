import {listAssetMaintenanceData, type AssetMaintenanceRecord} from './asset-maintenance';
import {listDealerTrackedAssets} from './dealer-maintenance-tracker';
import {includeSharedSchedules} from './shared-maintenance-tracking';
import {scopedMaintenanceRecord} from './shared-operational-fields';

// Resolve both direct grants and individual shares afresh. Never accept an owner,
// permission selection, private report fields or record contents from the client.
export async function workshopExport(viewer:Parameters<typeof includeSharedSchedules>[0], ids:Set<string>, status:'upcoming'|'done'|'all') {
  const live=await includeSharedSchedules(viewer,await listDealerTrackedAssets(viewer.id));
  const allowed=new Map(live.filter(asset=>ids.has(asset.assetId) && asset.permissions.canViewMaintenanceReports
    && (!asset.sharedLink?.selection || asset.sharedLink.selection.view.includes('maintenance')))
    .map(asset=>[asset.assetId,asset]));
  if(!ids.size || allowed.size!==ids.size) return null;
  const groups=new Map<string,string[]>();
  for(const asset of allowed.values()) {
    const group=groups.get(asset.ownerUserId) ?? [];
    group.push(asset.assetId);
    groups.set(asset.ownerUserId,group);
  }
  const records:AssetMaintenanceRecord[]=[];
  for(const [owner,assetIds] of groups) {
    const data=await listAssetMaintenanceData(owner,{status,assetId:assetIds.length===1?assetIds[0]:null},
      {includeCompletedScanHistory:true,completedScanHistoryAssetIds:assetIds});
    for (const row of data.records) {
      const asset=allowed.get(row.assetId);
      if (!asset || asset.ownerUserId!==owner) continue;
      const scope=asset.sharedLink?.selection;
      const record=scopedMaintenanceRecord(row,scope);
      const privateMeter=scope && !scope.view.includes('usage') && row.triggerType==='usage';
      // The tracker grants maintenance data only. Leave owner values, GPS,
      // attachments, payment links and private reminder settings out of exports.
      records.push({...record,assetTitle:asset.assetTitle,assetMeta:asset.ownerName,
        assetValue:0,reportLinkDetails:undefined,sourceLatitude:null,sourceLongitude:null,
        sourceLocationText:'',sourcePhotoUrls:[],
        ...(privateMeter && {alertBeforeValue:null,recurringIntervalValue:null,
          computedStatus:row.status==='upcoming'?'upcoming':row.status,daysUntilDue:null})});
    }
  }
  const titles=Array.from(allowed.values(),asset=>asset.assetTitle);
  return {records,assetLabel:titles.length===1?titles[0]:titles.length+' assets'};
}
