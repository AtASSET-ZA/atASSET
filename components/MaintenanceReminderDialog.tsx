'use client';
import QrCodePreview from './QrCodePreview';
import shareStyle from './MaintenanceShare.module.css';
import { maintenanceUnit } from '../lib/maintenance-units';
import AssetPinDialog from './AssetPinDialog';
import TankScanPanel from './TankScanPanel';
import QrAccessChoices from './QrAccessChoices';
import {useCallback,useEffect,useState,useRef} from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import DesktopServiceModal from './DesktopServiceModal';
import type {AssetMaintenanceRecord} from '../lib/asset-maintenance';
import styles from '../app/asset-register/page.module.css';
import local from './MaintenanceReminderDialog.module.css';
import SharedEnquiryAccess from './SharedEnquiryAccess';
export function EmailShareDialog({id,mode}:{id:string;mode:'qr'|'copy'}){
 const [url,setUrl]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>setUrl(window.location.origin+'/maintenance-reminder/'+encodeURIComponent(id)),[id]);
 async function copy(){
   try{await navigator.clipboard.writeText(url);setStatus('Link copied.');}
   catch{setStatus('Select the link and copy it manually.');}
 }
 return <LeadActionDialog title="Share maintenance" assetTitle="Share the PIN separately." onClose={()=>window.location.replace(url)}>
   <div className={shareStyle.share}>
     {url&&mode==='qr'?<div className={shareStyle.preview}><QrCodePreview value={url} label="Maintenance QR code"/></div>:null}
     <label>Maintenance link<input readOnly value={url} onFocus={e=>e.target.select()}/></label>
     <div role="status">{status}</div>
     <div className={shareStyle.footer}>
       <button className={shareStyle.control} type="button" disabled={!url} onClick={copy}>Copy link</button>
     </div>
   </div>
 </LeadActionDialog>;
}

export default function MaintenanceReminderDialog({id,details=false}:{id:string;details?:boolean}){
 const returnTo='/maintenance-reminder/'+id+(details?'?view=details':'');
 const [data,setData]=useState<{record:AssetMaintenanceRecord;scheduledBy:string;canComplete:boolean;canUpdateUsage:boolean}|null>(null),[error,setError]=useState(''),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[signIn,setSignIn]=useState(false);
 const task=/^(task-|job-|preview-)/.test(id);
 const endpoint='/api/'+(task?'maintenance-task':'maintenance-reminders')+'/'+encodeURIComponent(id);
 const [pin,setPin]=useState(''),[enterPin,setEnterPin]=useState(false),[allowPin,setAllowPin]=useState(false),[saved,setSaved]=useState(false);
 const [pinVisible,setPinVisible]=useState(false),[operatorName,setOperatorName]=useState('');
 const opened=useRef(false);
 const refresh=useCallback(async()=>{
   const r=await fetch(endpoint,{cache:'no-store'}),d=await r.json();
   if(!r.ok){
     setData(null);setEditing(false);setSignIn(r.status===401);setAllowPin(!!d.pin);
     if(r.status===401)return;
     throw Error(d.error);
   }
   setSignIn(false);setData(d);setError('');
   if(d.record.status!=='upcoming'||!d.canComplete)setEditing(false);
   else if(task&&!details&&!opened.current){opened.current=true;setEditing(true);}
 },[endpoint,task,details]);
 useEffect(()=>{void refresh().catch(e=>setError(e.message));const update=()=>void refresh().catch(e=>setError(e.message));window.addEventListener('focus',update);return()=>window.removeEventListener('focus',update);},[refresh]);
 const close=()=>{window.location.href='/';};
 if(saved)return <LeadActionDialog title={id.startsWith('preview-')?'Preview complete':'Maintenance completed'} assetTitle={data?.record.assetTitle||''} onClose={close}><p role="status">{id.startsWith('preview-')?'No maintenance records were changed.':'Your completion has been saved.'}</p></LeadActionDialog>;
 if(signIn&&allowPin){
  const name=id.startsWith('preview-')?'Test preview · 2022 John Deere 6135B':'Scheduled maintenance';
  const back=()=>{setPin('');setPinVisible(false);setError('');setEnterPin(false);};
  if(!enterPin)return <TankScanPanel title="Asset access" tank={name} tankAccess onClose={close}>
   <QrAccessChoices kind="job" onPin={()=>setEnterPin(true)} onLogin={()=>{window.location.href='/auth?returnTo='+encodeURIComponent(returnTo)+'#login';}}/>
  </TankScanPanel>;
  return <AssetPinDialog name={name} busy={busy} error={error} pin={pin} pinVisible={pinVisible}
   operatorName={operatorName} setPin={setPin} setPinVisible={setPinVisible}
   setOperatorName={setOperatorName} clearError={()=>setError('')} back={back}
   handlePinSubmit={async event=>{
    event.preventDefault();
    if(pin.length<4)return setError('Enter a valid PIN.');
    if(operatorName.trim().length<2)return setError('Enter your name before opening the asset.');
    setBusy(true);setError('');
    try{
     const res=await fetch(endpoint+'?pin=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin})});
     setPin('');setPinVisible(false);
     if(!res.ok)throw Error((await res.json()).error);
     opened.current=false;await refresh();
    }catch(e){setError(e instanceof Error?e.message:'Try again.');}finally{setBusy(false);}
   }}/>;
 }
 if(signIn)return <LeadActionDialog title="Oops, we need you to sign in..." assetTitle="Maintenance reminder" onClose={close}><SharedEnquiryAccess returnTo={returnTo} access="sign-in" embedded/></LeadActionDialog>;
 if(editing&&data)return <DesktopServiceModal initialOperatorName={operatorName.trim()} record={data.record} canUpdateUsage={data.canUpdateUsage} checklistEndpoint={`${endpoint}?checklist=1`} busy={busy} onClose={()=>setEditing(false)} onBack={()=>setEditing(false)} onSubmit={async completion=>{setBusy(true);try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(completion)});const d=await r.json();if(!r.ok){await refresh();throw Error(d.error);}if(task)setSaved(true);else await refresh();setEditing(false);}finally{setBusy(false);}}}/>;
 const r=data?.record;
 return <LeadActionDialog className={local.dialog} title={r?.status==='done'?'Already completed':r?.status==='cancelled'?'Maintenance cancelled':'Upcoming maintenance'} assetTitle={r?.assetTitle||'Maintenance reminder'} assetSubtitle={r?.assetMeta} onClose={close} footer={r?.status==='upcoming'&&data?.canComplete?<div className={local.footer}><button className={styles.primaryButton} onClick={()=>setEditing(true)}>{r.maintenanceType==='checkup'?'Complete check-up':'Complete service'}</button></div>:undefined}>
 <div className={local.body}>{error?<p role="alert">{error}</p>:!r?<p>Loading maintenance…</p>:<><div className={local.workHeading}><span className={local.workIcon} aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18a2.1 2.1 0 0 0 3 3l5.3-5.3a5 5 0 0 0 6.4-6.4L14 13l-3-3z"/></svg></span><div><h3>{r.title}</h3><p className={local.scheduledBy}>Scheduled by {data?.scheduledBy}</p></div></div>{r.status==='upcoming'?<><div className={local.duePanel}><span className={local.status}>{r.computedStatusLabel}</span>{(r.triggerType==='date'||r.dueUsage!=null)&&<strong>{r.triggerType==='date'?`Due ${r.dueDate}`:`Due at ${r.dueUsage?.toLocaleString('en-ZA')} ${maintenanceUnit(r.usageMetric ?? r.assetUsageMetric, r.dueUsage)}`}</strong>}</div><dl className={local.details}>{r.estimatedUsage != null && <div><dt>Estimated usage</dt><dd>{r.estimatedUsage.toLocaleString('en-ZA')} {maintenanceUnit(r.usageMetric ?? r.assetUsageMetric, r.estimatedUsage)}</dd></div>}{r.estimatedDueDate && <div><dt>Estimated service date</dt><dd>{r.estimatedDueDate}</dd></div>}{r.triggerType==='usage'&&r.currentUsage!=null&&<div><dt>Last recorded usage</dt><dd>{r.currentUsage.toLocaleString('en-ZA')} {maintenanceUnit(r.usageMetric ?? r.assetUsageMetric, r.currentUsage)}</dd></div>}{r.recurringEnabled&&r.recurringIntervalValue&&<div><dt>Repeats</dt><dd>Every {r.recurringIntervalValue.toLocaleString('en-ZA')} {r.recurringIntervalUnit==='percentage'?'percentage points':maintenanceUnit(r.recurringIntervalUnit, r.recurringIntervalValue)}</dd></div>}{r.assignedName&&<div><dt>Assigned to</dt><dd>{r.assignedName}</dd></div>}</dl></>:<p role="status">{r.status==='done'?`This work has already been completed${r.completedBy?` by ${r.completedBy}`:''}.`:'This schedule has been cancelled. No further reminders will be sent.'}</p>}{r.status==='done'&&r.completedUsage!=null&&<p>Completed at {r.completedUsage.toLocaleString('en-ZA')} {maintenanceUnit(r.usageMetric??r.assetUsageMetric,r.completedUsage)}</p>}{r.status==='upcoming'&&!data?.canComplete&&<p>The owner has not enabled recording completed work for your account.</p>}</>}
 </div></LeadActionDialog>;
}


