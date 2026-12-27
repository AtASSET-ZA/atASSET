'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import PartsBusinessPicker, {type PartsBusiness} from '../../components/PartsBusinessPicker';
import type {ScheduleRouting} from '../../lib/schedule-routing';
import type {DealerMaintenanceAccessSummary} from '../../lib/dealer-maintenance-tracker';
import {MaintenanceDropdown} from './ScheduleFields';
import WholeRowGrid from '../../components/WholeRowGrid';
import tone from '../../components/AssetChoiceTone.module.css';
import maintenance from './page.module.css';
import styles from './ScheduleManager.module.css';

type ManagerSlide = 'Manager' | 'Assign to' | 'Contact method' | 'Dealer' | 'Email reminder';
export function scheduleSlides(workspace:boolean, routing?:ScheduleRouting, creating=true, hasPin=false) {
  const assignment: (ManagerSlide | 'Assignment')[] = [];
  if (workspace) {
    assignment.push('Assignment');
  } else {
    assignment.push('Manager');
    if (!routing || routing.manager==='team') assignment.push('Assign to');
    else {
      assignment.push('Contact method');
      if (routing.manager==='dealer') assignment.push('Dealer');
    }
    assignment.push('Email reminder');
  }
  return ['Due','Reminder','Repeat',...assignment,...(!workspace && creating ? ['Temporary PIN', ...(hasPin ? ['Your temporary PIN'] as const : [])] as const : []),'Notes'] as const;
}

export function ScheduleChoiceIcon({kind}:{kind:'team'|'dealer'|'email'|'bell'}) {
  const paths={
    team:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 4a4 4 0 0 1 0 7 M17 14q5 1 5 7',
    dealer:'M4 11v10h16V11 M2 8l2-5h16l2 5a2.5 3 0 0 1-5 0 2.5 3 0 0 1-5 0 2.5 3 0 0 1-5 0 2.5 3 0 0 1-5 0 M7 8l1-5m4 5V3m5 5-1-5 M9 21v-6h6v6',
    email:'M2 5h20v14H2z M2 6l10 7 10-7',
    bell:'M5 10a7 7 0 0 1 14 0q0 6 2 8H3q2-2 2-8 M10 21h4'
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]}/></svg>;
}

type Props = {
  slide:ManagerSlide;
  maintenanceType:'service'|'checkup'|'repair';
  onBack:()=>void;
  onAdvance:()=>void;
  onPending:(pending:boolean)=>void;
  assetId:string;
  title:string;
  routing?:ScheduleRouting;
  assignedToMember:boolean;
  assignedName:string;
  update:(patch:{routing:ScheduleRouting;assignedFieldManagerId?:string;assignedName?:string})=>void;
  children:ReactNode;
};

type Partner = {userId:string;displayName:string;businessName:string;email:string;townCity:string;province:string;services:string;phone:string;logoUrl:string;addressLine1:string;isExternalBusiness?:boolean};

async function request(url:string, options?:RequestInit) {
  const response=await fetch(url,{cache:'no-store',...options});
  const result=await response.json();
  if(!response.ok || !result.ok) throw new Error(result.error || 'Could not load the dealer or supplier.');
  return result;
}

async function directory(_:unknown, query='') {
  const params=new URLSearchParams(query);
  const search=new URLSearchParams({scope:'internal',type:'dealer',search:params.get('search')||'',area:params.get('area')||''});
  const {partners}=await request('/api/partners?'+search);
  return {recipients:partners.filter((p:Partner)=>!p.isExternalBusiness).map((p:Partner)=>({
    userId:p.userId,business_name:p.businessName||p.displayName,email:p.email,
    town_city:[p.townCity,p.province].filter(Boolean).join(', '),services:p.services,
    address:p.addressLine1,phone:p.phone,logo_url:p.logoUrl
  }))};
}

export default function ScheduleManager({slide,maintenanceType,onBack,onAdvance,onPending,assetId,title,routing,assignedToMember,assignedName,update,children}:Props) {
  const [picker,setPicker]=useState(slide==='Dealer' && !routing?.dealerId);
  const [allowRecording,setAllowRecording]=useState(false);
  const [candidate,setCandidate]=useState<PartsBusiness|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  // Leaving this slide must not let a late directory response advance a new draft.
  const pending = useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>{
    onPending(Boolean(candidate) || busy);
    return ()=>onPending(false);
  },[candidate,busy,onPending]);
  const team=!routing || routing.manager==='team';
  const workshop=routing?.manager==='workshop';
  function change(manager:ScheduleRouting['manager']) {
    setCandidate(null);
    setError('');
    update({assignedFieldManagerId:'unassigned',assignedName:'',routing:{
      manager,dealerId:'',address:'',email:manager==='team'?'owner':manager==='workshop'?'custom':'dealer'
    }});
  }

  async function connect(partner:PartsBusiness, consent=false) {
    if(!partner.userId || busy)return;
    const controller=new AbortController();
    pending.current=controller;
    const {signal}=controller;
    setBusy(true);
    setError('');
    try {
      const {trackingAccess}:{trackingAccess:DealerMaintenanceAccessSummary[]}=await request('/api/dealer-maintenance-access?assetId='+encodeURIComponent(assetId),{signal});
      const active=trackingAccess.find(item=>item.dealerUserId===partner.userId);
      if(!active?.permissions.canViewMaintenanceReports && !active?.permissions.canCreateMaintenanceSchedules) {
        if(!consent) return;
        const permissions=active ? {...active.permissions,canViewMaintenanceReports:true} : {
          canViewMaintenanceReports:true,canAddMaintenance:false,canViewLoggedProblems:false,canViewCostOfOwnership:false,
          canCreateMaintenanceSchedules:false,canUpdateSerial:false,canUpdateReplacementPrice:false
        };
        if(allowRecording)permissions.canAddMaintenance=true;
        const result=await request(active?'/api/dealer-maintenance-access':'/api/asset-leads',{
          signal,method:active?'PATCH':'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(active?{assetId,accessId:active.id,permissions}:{
            assetId,partnerUserId:partner.userId,leadType:'replacement_quote',
            ownerMessage:'Please help manage scheduled maintenance for this asset.',
            includedSections:{assetDetails:true,valuationSummary:false,photos:false,documents:false,scanHistory:false,mainPhoto:false,source:'asset_register_options'},
            trackMaintenance:true,trackingPermissions:permissions
          })
        });
        if(!result.trackingAccess)throw new Error('Maintenance access could not be confirmed.');
      }
      if(signal.aborted)return;
      update({assignedName:partner.business_name,assignedFieldManagerId:'unassigned',
        routing:{manager:'dealer',dealerId:partner.userId,email:'dealer',address:''}});
      setCandidate(null);
      onAdvance();
    } catch(e) { setError(e instanceof Error?e.message:'Could not connect this business.'); }
    finally { setBusy(false); }
  }

  if(slide==='Manager' || slide==='Contact method'){
    const contact=slide==='Contact method';
    const question = contact
      ? `How should we notify the dealer or supplier when the ${maintenanceType} is due?`
      : maintenanceType === 'repair' ? 'Who will repair this asset?' : maintenanceType === 'service' ? 'Who will service this asset?' : 'Who will perform this checkup?';
    const options = contact
      ? [
          {manager:'dealer', icon:'dealer', label:'Inside atASSET', description:'Choose a dealer or supplier on atASSET.', selected:!workshop},
          {manager:'workshop', icon:'email', label:'Email only', description:'Send reminders without sharing the asset.', selected:workshop},
        ] as const
      : [
          {manager:'team', icon:'team', label:'Myself or my team', description:'Assign it to yourself or a team member.', selected:team},
          {manager:'dealer', icon:'dealer', label:'Dealer or supplier', description:'Choose a business or enter an email address.', selected:!team},
        ] as const;
    return <div className={styles.manager}>
      <strong id="schedule-choice-question">{question}</strong>
      <WholeRowGrid className={`${maintenance.maintenanceChoiceGrid} ${maintenance.maintenanceOptions}`}
        role="group" aria-labelledby="schedule-choice-question">
        {options.map(option => <button type="button" key={option.label}
          className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
          data-tone={option.manager === 'dealer' ? 'amber' : 'blue'}
          aria-pressed={option.selected} onClick={()=>{
            if(!option.selected) change(option.manager);
            onAdvance();
          }}>
          <span className={`${maintenance.maintenanceChoiceIcon} ${tone.icon}`} aria-hidden="true">
            <ScheduleChoiceIcon kind={option.icon}/>
          </span>
          <strong>{option.label}</strong>
          <small>{option.description}</small>
        </button>)}
      </WholeRowGrid>
    </div>;
  }
  if(slide==='Assign to')return <div className={styles.manager}>
    {children}
    <small className={styles.hint}><ScheduleChoiceIcon kind="bell"/>{assignedToMember
      ? 'Phone alerts must be enabled on the assigned person’s device.'
      : 'Enable notifications on your phone to receive alerts.'}</small>
  </div>;

  if(slide==='Dealer')return <div className={styles.manager}>
    {!candidate && <><strong>Choose a dealer or supplier</strong>
      <button type="button" data-dealer-choice onClick={()=>{setError('');setPicker(true);}}>
        {routing?.dealerId ? assignedName+' · Change' : 'Choose inside atASSET'}
      </button></>}
    {picker && <PartsBusinessPicker maintenance name={title} count={1} network="dealer" api={directory}
      selected={candidate?.userId||''} onSelect={partner=>{setAllowRecording(false);setCandidate(partner);}} onClose={()=>{setPicker(false);setCandidate(null);if(!routing?.dealerId)onBack();}}
      onContinue={()=>{setPicker(false);if(candidate)void connect(candidate);}} />}
    {!picker && candidate && <div className={styles.confirm}>
      {busy ? 'Checking maintenance access…' : <>
        <span>Share this asset’s details and maintenance history with <b>{candidate.business_name}</b>? Access starts immediately and stays active if you cancel this schedule.</span>
        <label><input type="checkbox" checked={allowRecording} onChange={e=>setAllowRecording(e.target.checked)} /> Allow this business to record maintenance on this asset</label>
        <div className={styles.choices}>
          <button type="button" onClick={()=>{setCandidate(null);setError('');}}>Choose another business</button>
          <button type="button" onClick={()=>void connect(candidate,true)}>Share and continue</button>
        </div>
      </>}
    </div>}
    {error && <span role="alert">{error}</span>}
  </div>;

  return <div className={styles.manager}>
    {!workshop && <MaintenanceDropdown mail label="Email reminder" value={routing?.email ?? 'off'}
      options={[
        ...(!team ? [{value:'dealer',label:'Dealer account email'}] :
          !assignedToMember ? [{value:'owner',label:'My account email'}] : []),
        {value:'custom',label:'Enter an email address'},{value:'off',label:'Off'}
      ]}
      onChange={email=>update({routing:{manager:routing?.manager||'team',dealerId:routing?.dealerId||'',
        address:'',email:email as ScheduleRouting['email']}})}/>}
    {routing?.email==='dealer' && <small>Reminders will go to {assignedName || 'the selected dealer or supplier'}.</small>}
    {routing?.email==='owner' && <small>We’ll send reminders to your account email.</small>}
    {routing?.email==='custom' && <label>{workshop?'Dealer or supplier email':'Reminder email address'}
      <input type="email" required maxLength={254} autoComplete="off" placeholder="name@example.com"
        value={routing.address} onChange={e=>update({routing:{...routing,address:e.target.value}})} />
      <small>They’ll receive a confirmation and a reminder. Email alone gives no asset access.</small>
    </label>}
  </div>;
}
