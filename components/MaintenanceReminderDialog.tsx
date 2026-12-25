'use client';
import { maintenanceUnit, maintenanceDate, reminderDeadline } from '../lib/maintenance-units';
import AssetPinDialog from './AssetPinDialog';
import TankScanPanel from './TankScanPanel';
import QrAccessChoices from './QrAccessChoices';
import {useCallback,useEffect,useState,useRef} from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import DesktopServiceModal from './DesktopServiceModal';
import type {AssetMaintenanceRecord} from '../lib/asset-maintenance';
import {seasonalCountdown} from '../lib/average-usage-math';
import local from './MaintenanceReminderDialog.module.css';
import SharedEnquiryAccess from './SharedEnquiryAccess';
export default function MaintenanceReminderDialog({id,details=false}:{id:string;details?:boolean}){
 const returnTo='/maintenance-reminder/'+id+(details?'?view=details':'');
 const [data,setData]=useState<{record:AssetMaintenanceRecord;scheduledBy?:string;forecastDate?:string;canComplete:boolean;canManageSchedule?:boolean;canUpdateUsage:boolean}|null>(null),[error,setError]=useState(''),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[signIn,setSignIn]=useState(false);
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
  return <AssetPinDialog name={name} namePlaceholder="Enter your full name" busy={busy} error={error} pin={pin} pinVisible={pinVisible}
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
 if(editing&&data)return <DesktopServiceModal initialOperatorName={operatorName.trim()} record={data.record} canManageSchedule={!!data.canManageSchedule} canUpdateUsage={data.canUpdateUsage} checklistEndpoint={`${endpoint}?checklist=1`} busy={busy} onClose={()=>setEditing(false)} onBack={()=>setEditing(false)} onSubmit={async completion=>{setBusy(true);try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(completion)});const d=await r.json();if(!r.ok){await refresh();throw Error(d.error);}if(task)setSaved(true);else await refresh();setEditing(false);}finally{setBusy(false);}}}/>;
 const r=data?.record;
 const deadline=r && reminderDeadline(r);
 const hiddenMeter=r?.triggerType==='usage' && r.dueUsage==null;
 const dueToday=r?.computedStatus==='due' && (r.triggerType==='date'||r.dateLeads);
 const dueNow=r?.computedStatus==='due' && !dueToday && r.estimatedUsage==null;
 const target=dueToday || dueNow ? deadline?.replace(/^Due (?:at )?/,'') : deadline;
 const checkup=r?.maintenanceType==='checkup';
 const heading=r?.status==='done'?'Already completed':r?.status==='cancelled'?'Maintenance cancelled':
   !r?'Maintenance reminder':checkup?'Scheduled checkup':'Scheduled service';
 const metric=r?.usageMetric??r?.assetUsageMetric;
 const gap=r?.triggerType==='usage' && r.currentUsage!=null && r.dueUsage!=null && !r.dateLeads
   ? Math.round((r.dueUsage-r.currentUsage)*100)/100 : null;
 const remaining=gap!=null && gap>0
   ? gap.toLocaleString('en-ZA')+' '+(metric==='percentage'?(gap===1?'percentage point':'percentage points'):maintenanceUnit(metric,gap))+' remaining'
   : '';
 const forecastDate=!hiddenMeter && data?.forecastDate;
 const footer=r?.status==='upcoming' ? (
   <div className={local.footer}>
     <button type="button" onClick={close}>Close</button>
     {data?.canComplete && <button type="button" className={local.complete} onClick={()=>setEditing(true)}>
       {checkup?'Complete checkup':'Complete service'}
     </button>}
   </div>
 ) : undefined;
 return <LeadActionDialog className={local.dialog} title={heading} assetTitle={r?.assetTitle||'Maintenance reminder'}
   assetSubtitle={r?.assetMeta} onClose={close} footer={footer}>
   <div className={local.body}>
     {error?<p role="alert">{error}</p>:!r?<p>Loading maintenance…</p>:<>
       {(r.title||data?.scheduledBy)&&<div className={local.workHeading}>
         <span className={local.workIcon} aria-hidden="true">
           <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
             {checkup?<path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6"/>:
               <path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18a2.1 2.1 0 0 0 3 3l5.3-5.3a5 5 0 0 0 6.4-6.4L14 13l-3-3z"/>}
           </svg>
         </span>
         <div>
           {r.title&&<h3>{r.title}</h3>}
           {data?.scheduledBy&&<p>Scheduled by {data.scheduledBy}</p>}
         </div>
       </div>}
       {r.status==='upcoming'?<>
         <div className={local.duePanel}>
           <span className={local.status}>{dueToday?'Due today':dueNow?'Due now':r.computedStatusLabel}</span>
           {target&&<strong>{target}{remaining&&<> · <span>{remaining}</span></>}</strong>}
           {r.readingWarning&&<p>{r.readingWarning}</p>}
         </div>
         <dl className={local.details}>
           {!hiddenMeter&&r.triggerType==='usage'&&r.currentUsage!=null&&<div>
             <dt>Last recorded usage</dt><dd>{r.currentUsage.toLocaleString('en-ZA')} {maintenanceUnit(metric,r.currentUsage)}</dd>
           </div>}
           {r.assignedName&&<div><dt>Assigned to</dt><dd>{r.assignedName}</dd></div>}
           {!hiddenMeter&&r.estimatedUsage!=null&&<div>
             <dt>Estimated usage</dt><dd>{r.estimatedUsage.toLocaleString('en-ZA')} {maintenanceUnit(metric,r.estimatedUsage)}</dd>
           </div>}
           {hiddenMeter&&r.recurringEnabled&&r.calendarLimit?.months&&<div>
             <dt>Calendar interval</dt><dd>Every {r.calendarLimit.months} months</dd>
           </div>}
           {!hiddenMeter&&r.recurringEnabled&&r.recurringIntervalValue&&<div>
             <dt>Repeats</dt>
             <dd>Every {r.recurringIntervalValue.toLocaleString('en-ZA')} {r.recurringIntervalUnit==='percentage'?'percentage points':maintenanceUnit(r.recurringIntervalUnit,r.recurringIntervalValue)}{r.calendarLimit?.months?' or '+r.calendarLimit.months+' months':''}</dd>
           </div>}
         </dl>
         {r.brief?.instructions && <p className={local.forecast}>Workshop instructions · {r.brief.instructions}</p>}
         {forecastDate&&<p className={local.forecast}>{seasonalCountdown(r.maintenanceType,forecastDate)} · {maintenanceDate(forecastDate)}</p>}
         {!data?.canComplete&&<p>The owner has not enabled recording completed work for your account.</p>}
       </>:<>
         <p role="status">{r.status==='done'?'This work has already been completed'+(r.completedBy?' by '+r.completedBy:'')+'.':'This schedule has been cancelled. No further reminders will be sent.'}</p>
         {r.status==='done'&&r.completedUsage!=null&&<p>Completed at {r.completedUsage.toLocaleString('en-ZA')} {maintenanceUnit(metric,r.completedUsage)}</p>}
       </>}
     </>}
   </div>
 </LeadActionDialog>;
}
