'use client';

import {useEffect, useState, type ReactNode} from 'react';
import PartsBusinessPicker, {type PartsBusiness} from '../../components/PartsBusinessPicker';
import type {ScheduleRouting} from '../../lib/schedule-routing';
import type {DealerMaintenanceAccessSummary} from '../../lib/dealer-maintenance-tracker';
import styles from './ScheduleManager.module.css';

type Props = {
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

export default function ScheduleManager({onPending,assetId,title,routing,assignedToMember,assignedName,update,children}:Props) {
  const [picker,setPicker]=useState(false);
  const [candidate,setCandidate]=useState<PartsBusiness|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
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
    setBusy(true);
    setError('');
    try {
      const {trackingAccess}:{trackingAccess:DealerMaintenanceAccessSummary[]}=await request('/api/dealer-maintenance-access?assetId='+encodeURIComponent(assetId));
      const active=trackingAccess.find(item=>item.dealerUserId===partner.userId);
      if(!active?.permissions.canViewMaintenanceReports && !active?.permissions.canCreateMaintenanceSchedules) {
        if(!consent) return;
        const permissions=active ? {...active.permissions,canViewMaintenanceReports:true} : {
          canViewMaintenanceReports:true,canViewLoggedProblems:false,canViewCostOfOwnership:false,
          canCreateMaintenanceSchedules:false,canUpdateSerial:false,canUpdateReplacementPrice:false
        };
        const result=await request(active?'/api/dealer-maintenance-access':'/api/asset-leads',{
          method:active?'PATCH':'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(active?{assetId,accessId:active.id,permissions}:{
            assetId,partnerUserId:partner.userId,leadType:'replacement_quote',
            ownerMessage:'Please help manage scheduled maintenance for this asset.',
            includedSections:{assetDetails:true,valuationSummary:false,photos:false,documents:false,scanHistory:false,mainPhoto:false,source:'asset_register_options'},
            trackMaintenance:true,trackingPermissions:permissions
          })
        });
        if(!result.trackingAccess)throw new Error('Maintenance access could not be confirmed.');
      }
      update({assignedName:partner.business_name,assignedFieldManagerId:'unassigned',
        routing:{manager:'dealer',dealerId:partner.userId,email:'dealer',address:''}});
      setCandidate(null);
    } catch(e) { setError(e instanceof Error?e.message:'Could not connect this business.'); }
    finally { setBusy(false); }
  }

  return <div className={styles.manager}>
    <strong>Who will manage this maintenance?</strong>
    <div className={styles.choices}>
      <button type="button" disabled={busy} aria-pressed={team} onClick={()=>{if(!team)change('team');}}>Myself or my team</button>
      <button type="button" disabled={busy} aria-pressed={!team} onClick={()=>{if(team)change('dealer');}}>Dealer or supplier</button>
    </div>
    {team ? children : <div className={styles.choices}>
      <button type="button" disabled={busy} onClick={()=>{setCandidate(null);setError('');setPicker(true);}}>
        {routing?.dealerId ? assignedName+' · Change' : 'Choose inside atASSET'}
      </button>
      <button type="button" disabled={busy} aria-pressed={workshop} onClick={()=>change('workshop')}>Email only</button>
    </div>}
    {picker && <PartsBusinessPicker maintenance name={title} count={1} network="dealer" api={directory}
      selected={candidate?.userId||''} onSelect={setCandidate} onClose={()=>{setPicker(false);setCandidate(null);}}
      onContinue={()=>{setPicker(false);if(candidate)void connect(candidate);}} />}
    {!picker && candidate && <div className={styles.confirm}>
      {busy ? 'Checking maintenance access…' : <>
        <span>Share this asset’s details and maintenance history with <b>{candidate.business_name}</b>? Access starts immediately and stays active if you cancel this schedule.</span>
        <div className={styles.choices}>
          <button type="button" onClick={()=>{setCandidate(null);setError('');}}>Cancel</button>
          <button type="button" onClick={()=>void connect(candidate,true)}>Share and continue</button>
        </div>
      </>}
    </div>}
    {error && <span role="alert">{error}</span>}
    {!workshop && <label>Email reminder
      <select value={routing?.email||'existing'} onChange={e=>update({routing:{
        manager:routing?.manager||'team',dealerId:routing?.dealerId||'',address:'',email:e.target.value as ScheduleRouting['email']
      }})}>
        {!routing && <option value="existing" disabled>No email selected</option>}
        {!team && <option value="dealer">Dealer or supplier account</option>}
        {team && !assignedToMember && <option value="owner">My account email</option>}
        <option value="custom">Enter an email address</option>
        <option value="off">Off</option>
      </select>
    </label>}
    {routing?.email==='custom' && <label>{workshop?'Workshop email':'Reminder email address'}
      <input type="email" required maxLength={254} autoComplete="off" placeholder="name@example.com"
        value={routing.address} onChange={e=>update({routing:{...routing,address:e.target.value}})} />
      <small>They’ll receive a confirmation and a reminder. Email alone gives no asset access.</small>
    </label>}
    {team && <small>Phone alerts require notifications to be enabled on the assigned person’s device.</small>}
  </div>;
}
