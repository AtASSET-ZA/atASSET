'use client';
import {canView,canUpdate,type PermissionSelection} from '../../lib/asset-permissions';
import AssetHistoryDialog from '../asset-register/AssetHistoryDialog';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import SharedAssetUpdateDialog,{type SharedUpdateField} from './SharedAssetUpdateDialog';
import MaintenanceEntryChoice from '../MaintenanceEntryChoice';
import DesktopServiceModal from '../DesktopServiceModal';
import {cardScheduleReview} from '../MaintenanceScheduleFooter';
import {matchingSchedule} from '../../lib/maintenance-completion-match';
import type {DealerMaintenanceRecordSummary} from '../../lib/dealer-maintenance-tracker';
import LeadActionDialog from './LeadActionDialog';
import type {AssetOption} from '../../app/my-invoices/my-invoices-client';
import type {MaintenanceIdentity} from '../../lib/maintenance-catalogue';

type Props={
 scheduled?:DealerMaintenanceRecordSummary;
 openSchedules?:readonly DealerMaintenanceRecordSummary[];
 onReviewSchedule?:(record:DealerMaintenanceRecordSummary)=>void;
 canManageSchedule?:boolean; dealer?:boolean;permissionSelection?:PermissionSelection;
 endpoint:string;action:'details'|'maintenance'|'history';assetTitle:string;assetSubtitle?:string;
 onClose:()=>void;onSaved?:()=>void;onSchedule?:()=>void;initialField?:SharedUpdateField;fromRegisterCard?:boolean;completedOnly?:boolean;
};
export default function SharedAssetWorkDialog(props:Props){
 if(props.action==='history')return <AssetHistoryDialog {...props}/>;
 return props.action==='details'?<SharedAssetUpdateDialog {...props}/>:<SharedAssetWork {...props}/>;
}
function SharedAssetWork({scheduled:directJob,openSchedules,onReviewSchedule,canManageSchedule=false,permissionSelection,endpoint,action,assetTitle,assetSubtitle,onClose,onSaved,onSchedule,completedOnly=false}:Props){
 const router=useRouter();
 const [repair,setRepair]=useState(false);
 const [asset,setAsset]=useState<(Omit<AssetOption,'usageMetric'>&{usageMetric:AssetOption['usageMetric']|'none';maintenanceIdentity?:MaintenanceIdentity})|null>(null);
 const [photos,setPhotos]=useState(false);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
 const [serviceOpen,setServiceOpen]=useState(!!directJob);
 const [type,setType]=useState<'service'|'checkup'|null>(directJob?.maintenanceType ?? null),[entryStep,setEntryStep]=useState<'timing'|'type'>('timing');
 const scheduled=directJob ?? (type ? matchingSchedule(openSchedules ?? [],type,repair) : undefined);
 const [requestId]=useState(()=>crypto.randomUUID());
 useEffect(()=>{const controller=new AbortController();fetch(`${endpoint}/${action}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setPhotos(!!d.permissions?.addPhotos);setAsset(d.asset||null);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[endpoint,action]);
 async function save(body:Record<string,unknown>){
  setBusy(true);setError('');
  try{const r=await fetch(`${endpoint}/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,requestId})}),d=await r.json();if(!r.ok)throw Error(d.error||'Could not save.');setSaved(true);router.refresh();onSaved?.();}
  catch(e){setError(e instanceof Error?e.message:'Please try again.');throw e;}finally{setBusy(false);}
 }
 if(action==='maintenance'&&asset&&!saved)return <>
  {!serviceOpen && (!completedOnly && entryStep==='timing'
    ?<MaintenanceEntryChoice step="timing" assetTitle={asset.title} onClose={onClose} onDone={()=>setEntryStep('type')} onUpcoming={onSchedule}/>
    :<MaintenanceEntryChoice step="type" timing="done" assetTitle={asset.title} onClose={completedOnly ? onClose : ()=>setEntryStep('timing')} onBack={completedOnly ? onClose : ()=>setEntryStep('timing')} onRepair={()=>{setRepair(true);setType('service');setServiceOpen(true);}} onType={next=>{setRepair(false);setType(next);setServiceOpen(true);}}/>)}
  {type&&serviceOpen&&<div><DesktopServiceModal workshopDefaults findingEndpoint={photos ? endpoint+'/maintenance?evidence=1' : undefined} key={repair?'repair':type} canManageSchedule={canManageSchedule} checklistEndpoint={`${endpoint}/checklist`}
    askScheduleLink={!!scheduled && !directJob}
    pendingAcceptance={scheduled?.job?.status==='Scheduled'}
    reviewSchedule={scheduled && canManageSchedule && onReviewSchedule && cardScheduleReview(scheduled) ? ()=>onReviewSchedule(scheduled) : undefined}
    canUpdateUsage={canUpdate(permissionSelection,'usage') && asset.usageMetric!=='none'}
    partsEndpoint={canView(permissionSelection,'parts') ? `${endpoint}/parts` : undefined} standalone={!scheduled}
    record={{...scheduled,id:scheduled?.id ?? asset.id,assetId:asset.id,assetTitle:asset.title,assetKind:asset.kind,assetCategoryLabel:asset.categoryLabel,
      assetMeta:permissionSelection ? undefined : asset.meta,assetYearModel:asset.yearModel,
      assetCondition:canView(permissionSelection,'usage') ? asset.condition : undefined,maintenanceIdentity:asset.maintenanceIdentity,
      problemRepair:scheduled?.problemRepair || repair, maintenanceType:type,title:scheduled?.title || (repair?'Repair':type==='service'?'Service':'Checkup'),
      currentUsage:canView(permissionSelection,'usage') ? scheduled ? scheduled.currentUsage : asset.usageReading : null,usageMetric:asset.usageMetric==='none'?null:asset.usageMetric}} busy={busy} onClose={directJob?onClose:()=>setServiceOpen(false)} onBack={directJob?onClose:()=>setServiceOpen(false)} onSubmit={completion=>save({...completion,maintenanceType:type,maintenanceId:completion.linkToScheduledMaintenance===false ? undefined : scheduled?.id})}/></div>}
 </>;

 return <LeadActionDialog title="Add maintenance" assetTitle={assetTitle} assetSubtitle={assetSubtitle} onClose={onClose} busy={busy}>
  {error&&<p role="alert">{error}</p>}
  {saved?<p role="status">Saved to the owner’s asset.</p>:<p>Loading asset…</p>}
 </LeadActionDialog>;
}
