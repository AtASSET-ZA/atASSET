'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import PartsBusinessPicker, {type PartsBusiness} from '../../components/PartsBusinessPicker';
import {TemporaryPinOption} from '../../components/ScopedPin';
import type {ScheduleRouting} from '../../lib/schedule-routing';
import type {DealerMaintenanceAccessSummary} from '../../lib/dealer-maintenance-tracker';
import {MaintenanceDropdown} from './ScheduleFields';
import WholeRowGrid from '../../components/WholeRowGrid';
import tone from '../../components/AssetChoiceTone.module.css';
import maintenance from './page.module.css';
import styles from './ScheduleManager.module.css';

import {canOfferJobPin, type ManagerSlide} from './schedule-steps';

export function ScheduleChoiceIcon({kind}:{kind:'person'|'team'|'dealer'|'email'|'bell'}) {
  const paths={
    person:'M4 21v-2a8 6 0 0 1 16 0v2 M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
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
  creating:boolean;
  temporaryPin?:string;
  assignedToMember:boolean;
  hasTeam:boolean;
  assignedName:string;
  update:(patch:{chooseTeam?:boolean;temporaryPin?:string;routing:ScheduleRouting;assignedFieldManagerId?:string;assignedName?:string})=>void;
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

export default function ScheduleManager({slide,maintenanceType,onBack,onAdvance,onPending,assetId,title,routing,creating,temporaryPin,assignedToMember,hasTeam,assignedName,update,children}:Props) {
  const [picker,setPicker]=useState(slide==='Dealer' && !routing?.dealerId);
  const [allowRecording,setAllowRecording]=useState(false);
  const [candidate,setCandidate]=useState<PartsBusiness|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [editDelivery,setEditDelivery]=useState(false);
  // Leaving this slide must not let a late directory response advance a new draft.
  const pending = useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>{
    onPending(Boolean(candidate) || busy);
    return ()=>onPending(false);
  },[candidate,busy,onPending]);
  const team=!routing || routing.manager==='team';
  const workshop=routing?.manager==='workshop';
  function change(manager:ScheduleRouting['manager'],chooseTeam=false) {
    setCandidate(null);
    setError('');
    update({chooseTeam,temporaryPin:'',assignedFieldManagerId:'unassigned',assignedName:'',routing:{
      manager,dealerId:'',address:'',email:manager==='team'?(chooseTeam?'off':'owner'):manager==='workshop'?'custom':'dealer'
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
      if(signal.aborted)return;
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
      const sameBusiness = routing?.manager==='dealer' && routing.dealerId===partner.userId;
      update({
        assignedName:partner.business_name,assignedFieldManagerId:'unassigned',
        routing:sameBusiness ? routing : {manager:'dealer',dealerId:partner.userId,email:'dealer',address:''},
        temporaryPin:sameBusiness ? temporaryPin : '',
      });
      setCandidate(null);
      onAdvance();
    } catch(e) { if (!signal.aborted) setError(e instanceof Error?e.message:'Could not connect this business.'); }
    finally { setBusy(false); }
  }

  if(slide==='Manager' || slide==='Contact method'){
    const contact=slide==='Contact method';
    const question = contact ? 'How should we contact them?' : 'Who will complete the work?';
    const options = contact
      ? [
          {manager:'dealer', icon:'dealer', label:'Inside atASSET', description:'Choose a registered business.', selected:!workshop},
          {manager:'workshop', icon:'email', label:'Email only', description:'Send reminders without sharing the asset.', selected:workshop},
        ] as const
      : [
          {manager:'team', icon:'person', label:'Myself', description:'I’ll do the work.', selected:team && !assignedToMember},
          {manager:'team', icon:'team', label:'A team member', description:hasTeam?'Choose who will do the work.':'No team members assigned to this asset.', selected:team && assignedToMember},
          {manager:'dealer', icon:'dealer', label:'Dealer or supplier', description:'Choose a business or use email.', selected:!team},
        ] as const;
    return <div className={styles.manager}>
      <strong id="schedule-choice-question">{question}</strong>
      <WholeRowGrid className={`${maintenance.maintenanceChoiceGrid} ${maintenance.maintenanceOptions}`}
        role="group" aria-labelledby="schedule-choice-question">
        {options.map(option => <button type="button" key={option.label}
          className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
          data-tone={option.icon === 'person' ? 'green' : 'blue'}
          disabled={option.icon==='team' && !hasTeam}
          aria-pressed={option.selected} onClick={()=>{
            if(!option.selected) change(option.manager,option.icon==='team');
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
        <strong>Share maintenance with {candidate.business_name}?</strong>
        <span>They’ll see the asset details and maintenance history immediately. Access continues if you cancel this schedule.</span>
        <label className={styles.grant}><input type="checkbox" role="switch" checked={allowRecording} onChange={e=>setAllowRecording(e.target.checked)} /> Allow this business to record work</label>
        <div className={styles.choices}>
          <button type="button" onClick={()=>{setCandidate(null);setError('');setPicker(true);}}>Change business</button>
          <button type="button" className={styles.confirmShare} onClick={()=>void connect(candidate,true)}>Share and continue</button>
        </div>
      </>}
    </div>}
    {error && <span role="alert">{error}</span>}
  </div>;

  const dealer = routing?.manager === 'dealer';
  const showRecipient = !workshop && (!dealer || editDelivery || routing.email === 'custom' || routing.email === 'owner');
  return <div className={styles.manager}>
    {dealer && !showRecipient && <div className={styles.delivery}>
      <strong>{routing.email === 'dealer' ? 'Reminders will go to ' + (assignedName || 'the selected dealer or supplier') + '.' : 'Email reminders are off.'}</strong>
      <button type="button" className={maintenance.secondaryButton} onClick={()=>setEditDelivery(true)}>Change reminder</button>
    </div>}
    {showRecipient && <MaintenanceDropdown mail label="Email reminder" value={routing?.email ?? 'off'}
      options={[
        ...(dealer ? [{value:'dealer',label:'Dealer account email'}] : []),
        ...((team && !assignedToMember) || routing?.email==='owner' ? [{value:'owner',label:'My account email'}] : []),
        {value:'custom',label:'Enter an email address'},{value:'off',label:'Off'}
      ]}
      onChange={email=>{
        if(email===routing?.email)return;
        update({temporaryPin:'',routing:{manager:routing?.manager||'team',dealerId:routing?.dealerId||'',
          address:'',email:email as ScheduleRouting['email']}});
      }}/>}
    {routing?.email==='owner' && <small>We’ll send reminders to your account email.</small>}
    {routing?.email==='custom' && <label>{workshop?'Dealer or supplier email':'Reminder email address'}
      <input type="email" required maxLength={254} autoComplete="off" placeholder="name@example.com"
        value={routing.address} onChange={e=>update({temporaryPin:'',routing:{...routing,address:e.target.value}})} />
      <small>They’ll receive a confirmation and a reminder. Email alone gives no asset access.</small>
    </label>}
    {routing && canOfferJobPin(creating,routing) && (
      <TemporaryPinOption maintenanceType={maintenanceType} pin={temporaryPin} emailEnabled={routing.email!=='off'}
        choose={pin=>update({routing,temporaryPin:pin})}/>
    )}
  </div>;
}
