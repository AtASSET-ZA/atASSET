'use client';

import {useEffect,useState} from 'react';
import {ShareDialog,shareSummary} from './MaintenanceShare';
import {maintenanceUnit} from '../lib/maintenance-units';
import type {AssetMaintenanceRecord} from '../lib/asset-maintenance';

export default function EmailShareDialog({id,work}:{id:string;work?:string}){
  const [url,setUrl]=useState('');
  const [record,setRecord]=useState<AssetMaintenanceRecord>();
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    async function prepare(){
      // Only show asset details returned by the authorised task endpoint.
      // Recipients without a session can still pass on their protected link.
      const res=await fetch('/api/maintenance-task/'+encodeURIComponent(id),{cache:'no-store',signal:controller.signal});
      if(!res.ok && res.status!==401 && res.status!==403)throw Error();
      const data=res.ok?await res.json():null;
      if(controller.signal.aborted)return;
      setRecord(data?.record);
      setUrl(window.location.origin+'/maintenance-reminder/'+encodeURIComponent(id));
    }
    void prepare().catch(()=>{
      if(!controller.signal.aborted)setError('This maintenance link is unavailable.');
    });
    return ()=>controller.abort();
  },[id,retry]);

  const type=record?.maintenanceType??(id.startsWith('preview-')?'service':work);
  let summary=id.startsWith('preview-')?'2022 John Deere 6135B • Due at 5 250 machine hours':'';
  if(record){
    const unit=record.usageMetric??record.assetUsageMetric;
    const due=record.triggerType==='date'
      ? record.dueDate && new Date(record.dueDate+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
      : record.dueUsage!=null && record.dueUsage.toLocaleString('en-GB').replaceAll(',',' ')+(unit==='percentage'?'%':' '+maintenanceUnit(unit,record.dueUsage));
    summary=due?shareSummary(record.assetTitle,record,due):record.assetTitle;
  }
  return <ShareDialog work={type==='service'||type==='checkup'?type:'maintenance'} summary={summary}
    url={url} error={error} retry={()=>setRetry(n=>n+1)}
    onClose={()=>window.location.replace('/maintenance-reminder/'+encodeURIComponent(id))}/>;
}
