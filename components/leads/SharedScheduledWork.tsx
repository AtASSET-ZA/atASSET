'use client';

import {useEffect,useState} from 'react';
import type {DealerMaintenanceRecordSummary as RecordSummary, DealerMaintenanceTrackedAsset as Asset} from '../../lib/dealer-maintenance-tracker';
import type {PermissionSelection} from '../../lib/asset-permissions';
import DealerMaintenanceScheduleModal from '../DealerMaintenanceScheduleModal';
import SharedAssetWorkDialog from './SharedAssetWorkDialog';
import LeadManageDialog from './LeadManageDialog';
import styles from '../../app/maintenance/page.module.css';
import list from './SharedScheduledWork.module.css';

type Props={
  showAssetLink?:boolean; assetTitle:string; accessId:string; link?:{token:string;assetId:string}; leadId?:string;
  selection?:PermissionSelection; canEdit:boolean; canRecord:boolean;
  onClose:()=>void; onChanged:()=>void;
};

const formatDate = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});

function scheduleLabel(record: RecordSummary) {
  const date = record.dueDate && (record.triggerType === 'date' || record.calendarLimit)
    ? formatDate.format(new Date(record.dueDate)) : null;
  const usage = record.triggerType === 'usage' && record.dueUsage != null
    ? record.usageMetric === 'percentage' ? `${record.dueUsage}%` : `${record.dueUsage} ${record.usageMetric || ''}`.trim()
    : null;
  const limit = date && usage ? `${usage} or ${date}, whichever comes first` : date || usage || 'Usage-based';
  const byDate = record.triggerType === 'date' || record.dateLeads;
  const status = record.computedStatus !== 'due' ? record.computedStatusLabel
    : byDate ? 'Due today' : record.estimatedUsage != null ? 'Estimated · Due now' : 'Due now';
  return `${status} · ${limit}`;
}

export default function SharedScheduledWork({showAssetLink,assetTitle,accessId,link,leadId,selection,canEdit,canRecord,onClose,onChanged}:Props){
  const [asset,setAsset]=useState<Asset|null>(null);
  const [error,setError]=useState('');
  const [edit,setEdit]=useState<RecordSummary|null>(null);
  const [complete,setComplete]=useState<RecordSummary|null>(null);
  const endpoint=link ? `/api/asset-share-links/${link.token}/assets/${link.assetId}` : `/api/dealer/maintenance/${accessId}`;
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async response=>{
      const data=await response.json();
      if(!response.ok || !data.asset)throw Error(data.error || 'Unable to load scheduled work.');
      setAsset(data.asset);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[endpoint]);
  if(edit)return <DealerMaintenanceScheduleModal externalShare={link} accessId={accessId} initialRecord={edit}
    onClose={()=>setEdit(null)} onAssetUpdated={updated=>{setAsset(updated);onChanged();}}/>;
  if(complete)return <SharedAssetWorkDialog scheduled={complete} canManageSchedule={canEdit} action="maintenance" assetTitle={assetTitle}
    endpoint={link?endpoint:`/api/asset-leads/${leadId}`} permissionSelection={selection}
    onClose={()=>setComplete(null)} onSaved={()=>{onChanged();onClose();}}/>;
  return <LeadManageDialog title="Scheduled maintenance" description={assetTitle} onClose={onClose}>
    {showAssetLink && link && <a className={styles.secondaryButton} href={'/leads?sharedMaintenance='+encodeURIComponent(link.assetId)}>View asset</a>}
    {error?<p role="alert">{error}</p>:!asset?<p>Loading scheduled work…</p>:!asset.openMaintenanceRecords.length?
      <p>No upcoming maintenance.</p>:asset.openMaintenanceRecords.map(record=>
      <div className={list.row} key={record.id}>
        <div><strong>{record.title || (record.maintenanceType==='service'?'Service':'Checkup')}</strong>
          <p>{scheduleLabel(record)}{record.recurringEnabled?' · Recurring':''}</p>
          {record.assignedName && <p>Assigned to {record.assignedName}</p>}
          {record.notes && <p>{record.notes}</p>}
        </div>
        <div className={list.actions}>
          {canEdit && (record.triggerType==='date' || record.dueUsage!=null) && asset.permissions.canCreateMaintenanceSchedules && <button className={styles.secondaryButton} type="button" onClick={()=>setEdit(record)}>Edit</button>}
          {canRecord && asset.permissions.canAddMaintenance && <button className={styles.primaryButton} type="button" onClick={()=>setComplete(record)}>Record {record.maintenanceType==='service'?'service':'checkup'}</button>}
        </div>
      </div>)}
  </LeadManageDialog>;
}
