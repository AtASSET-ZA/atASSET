'use client';
import { serviceIcon } from '../../lib/maintenance-units';
import { financeCardLabel } from '../../lib/asset-finance-status';
import AssetPriceRow from '../asset-register/AssetPriceRow';
import { savedDetail } from '../../lib/asset-display-details';
import {useState,useEffect,useCallback, type ReactNode} from 'react';
import {createPortal} from '../WebsitePortal';
import SharedAssetDocuments from './SharedAssetDocuments';
import SharedAssetValueDialog from './SharedAssetValueDialog';
import SharedAssetWorkDialog from './SharedAssetWorkDialog';
import SharedAssetLocationDialog from './SharedAssetLocationDialog';
import type {DealerAssetCorrectionRequest} from '../../lib/dealer-asset-corrections';
import type {ExternalAssetShareItem} from '../../lib/asset-external-share';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import cardLayout from '../asset-register/AssetCardDetails.module.css';
import SharedMarketPrice from './SharedMarketPrice';
import {OwnerDetailRow} from '../asset-register/OwnerDetailRow';
import {ownerInlineLengths} from '../../lib/owner-inline-fields';
import {canUpdate,canView,type PermissionSelection} from '../../lib/asset-permissions';
import type {SharedMarketAssessment} from '../../lib/shared-market-assessment';
import styles from '../../app/asset-register/page.module.css';
export type FactField = 'serial'|'year'|'usage'|'condition'|'replacement'|'finance'|'insurance'|'license'|'location';
export type FactPermissions = Partial<Record<FactField | 'market', boolean>>;
export default function SharedAssetFacts({permissionSelection,dealer,privatePaperwork,propertySize,fieldRules,financeStatus,documentTarget,assetTitle,serial,year,usage,condition,replacementPrice,marketAssessment,vatIncluded=false,statuses,permissions={},endpoint,sourceId,externalShare,directUpdates=false,correction,onSaved}: {
 privatePaperwork?:boolean;
 permissionSelection?:PermissionSelection;
 dealer?: {facts:Record<string,string|number>;owner?:string;sender?:string;history?:(button:HTMLButtonElement)=>void};
 propertySize?: string; fieldRules?: ExternalAssetShareItem['fieldRules']; financeStatus?:string;
 documentTarget?:{assetId:string;client:string;canView?:boolean};
 assetTitle:string;serial:string;year:ReactNode;usage:ReactNode;condition:ReactNode;replacementPrice:number|null;marketAssessment?:SharedMarketAssessment;vatIncluded?:boolean;
 statuses:{finance:ReactNode;insurance:ReactNode;license:ReactNode;location:ReactNode};permissions?:FactPermissions;
 endpoint:string;sourceId:string;externalShare?:{token:string;assetId:string};directUpdates?:boolean;correction?:DealerAssetCorrectionRequest|null;onSaved?:()=>void;
}) {
 const [live,setLive]=useState<ExternalAssetShareItem|null>(null);
 const [readError,setReadError]=useState('');
 const refresh=useCallback(async(signal?:AbortSignal)=>{
  if(!endpoint.startsWith('/api/asset-leads/'))return;
  try {const response=await fetch(`${endpoint}/facts`,{cache:'no-store',signal});const data=await response.json();if(!response.ok)throw Error(data.error||'Could not refresh asset details.');setLive(data.asset);setReadError('');}
  catch(error){if(!signal?.aborted)setReadError(error instanceof Error?error.message:'Could not refresh asset details.');}
 },[endpoint]);
 useEffect(()=>{const controller=new AbortController();setLive(null);void refresh(controller.signal);return()=>controller.abort();},[refresh]);
 const saved=()=>{void refresh();onSaved?.();};
 if(live){propertySize=live.propertySize;fieldRules=live.fieldRules ?? fieldRules;financeStatus=live.financeStatus;serial=live.serialNumber||'';year=live.yearModel;usage=live.usage;condition=live.condition;replacementPrice=live.replacementPriceExVat??null;marketAssessment=live.marketAssessment;statuses={finance:factStatusMark(live.financeStatus),insurance:factStatusMark(live.insuranceStatus),license:factStatusMark(live.licenseStatus),location:factStatusMark(live.mapped?'yes':'no')};}
 const [correctionMessage,setCorrectionMessage]=useState('');
 const [field,setField]=useState<FactField|null>(null);
 const close=()=>setField(null);
 function row(key:FactField,label:string,value:ReactNode,status=false){
  const category = key==='serial' ? 'identity' : key==='condition' ? 'usage' : key;
  if (key!=='year' && !canView(permissionSelection,category)) return null;
  if (!status && !permissions[key] && !savedDetail(value)) return null;
  const classes=status?styles.assetStatusRow:styles.assetDetailRow;
  const contents=<><span className={cardLayout.detailLabel}><AssetDetailIcon kind={key}/ >{label}</span>{status?value:<strong>{value}</strong>}</>;
  if (key==='serial' && permissions.serial && externalShare && canUpdate(permissionSelection,'identity')) {
    const {token,assetId}=externalShare;
    return <OwnerDetailRow key={token+assetId} label={label} icon={key} value={serial} assetTitle={assetTitle}
      ariaLabel={`Edit ${label.toLowerCase()} for ${assetTitle}`} onOpen={()=>setField(key)}
      inline={{value:savedDetail(serial),maxLength:ownerInlineLengths.serialNumber,async save(next,expected) {
        if (!next.trim()) throw new Error('Enter a serial number.');
        setCorrectionMessage('');
        const response=await fetch(`/api/asset-share-links/${token}/corrections`,{method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({assetId,field:'serialNumber',value:next,previousSerial:expected})});
        const result=await response.json().catch(()=>null);
        if (!response.ok || !result?.correction) throw new Error(result?.error || 'Could not save this change.');
        if (result.correction.status==='pending') setCorrectionMessage('Serial number sent to the owner for approval.');
        else saved();
      }}}>{contents}</OwnerDetailRow>;
  }
  return permissions[key] ? <button key={key} type="button" className={`${classes} ${status?styles.assetStatusRowButton:styles.assetDetailRowButton}`} aria-label={`Edit ${label.toLowerCase()} for ${assetTitle}`} onClick={()=>setField(key)}>{contents}</button> : <div key={key} className={classes}>{contents}</div>;
 }
 const serialLabel = fieldRules?.serialLabel === 'Serial / reference' ? 'Serial' : fieldRules?.serialLabel || 'Serial';
 const price=replacementPrice==null?'Not saved':formatAssetCardPrice(replacementPrice, vatIncluded);
 return <>
  {correctionMessage && <p role="status">{correctionMessage}</p>}
  {readError&&<p role="alert">{readError}</p>}
  {dealer ? <DealerFacts {...dealer}
    serial={fieldRules?.serial!==false && row('serial',serialLabel,serial||'Not saved')}
    usage={fieldRules?.usage!==false && row('usage','Usage',usage||'Not saved')}
    condition={fieldRules?.condition!==false && row('condition','Condition',condition||'Not saved')}
    mapped={row('location','Mapped',statuses.location,true)}/> :
  <div className={`${styles.assetDetailsGrid} ${cardLayout.statusFacts}`} data-shared-asset-facts>
   <div className={styles.assetPrimaryDetails}>{fieldRules?.serial !== false && row('serial',serialLabel,serial||'Not saved')}{fieldRules?.year !== false && row('year',fieldRules?.yearLabel || 'Year',year||'Not saved')}{fieldRules?.area && savedDetail(propertySize) && <div className={styles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="size"/>{fieldRules.areaLabel}</span><strong>{propertySize}</strong></div>}{fieldRules?.usage !== false && row('usage','Usage',usage||'Not saved')}{fieldRules?.condition !== false && row('condition','Condition',condition||'Not saved')}</div>
   <div className={styles.assetStatusDetails}>{row('finance',financeCardLabel(financeStatus),statuses.finance,true)}{row('insurance','Insured',statuses.insurance,true)}{fieldRules?.licensed !== false && row('license','Licensed',statuses.license,true)}{row('location','Mapped',statuses.location,true)}</div>
  </div>}
  {canView(permissionSelection,'values') && fieldRules?.replacement !== false && (permissions.replacement || replacementPrice != null) && (
    <AssetPriceRow icon="replacement" label={fieldRules?.replacementLabel || 'Replacement price'}
      onClick={permissions.replacement ? ()=>setField('replacement') : undefined}
      aria-label={`Edit replacement price for ${assetTitle}`}>
      <strong>{price}</strong><small>{vatIncluded?'Incl. VAT':'Excl. VAT'}</small>
    </AssetPriceRow>
  )}
  {canView(permissionSelection,'values') && fieldRules?.market !== false && (marketAssessment || permissions.market) && <SharedMarketPrice assessment={marketAssessment} assetTitle={assetTitle} vatIncluded={vatIncluded} editEndpoint={permissions.market ? `${endpoint}/market-price` : undefined} onSaved={saved}/>}
  {documentTarget && <SharedAssetDocuments key={endpoint} assetId={documentTarget.assetId} title={`${documentTarget.client} · ${assetTitle}`} endpoint={endpoint+'/documents'} canView={documentTarget.canView} canAdd onSaved={saved}/>}
  {field && permissions[field] && createPortal(field==='replacement'?<SharedAssetValueDialog fromRegisterCard endpoint={endpoint} assetTitle={assetTitle} field="replacement" onClose={close} onSaved={saved}/>:field==='location'?<SharedAssetLocationDialog fromRegisterCard endpoint={endpoint} assetTitle={assetTitle} onClose={close} onSaved={saved}/>:<SharedAssetWorkDialog fromRegisterCard permissionSelection={permissionSelection} dealer={privatePaperwork} key={field} endpoint={endpoint} action="details" initialField={field} assetTitle={assetTitle} onClose={close} onSaved={saved}/>,document.body)}
 </>;
}

export function factStatusMark(value?:string) {
 const status=String(value||'').toLowerCase();
 const special=({expired:'Expired',deregistration_pending:'Deregistration pending',deregistered:'Deregistered'} as Record<string,string>)[status];
 if(special) return <strong className={status==='expired'?styles.statusMarkNo:styles.statusMarkUnknown} title={special}>{special}</strong>;
 const yes=['outright','paid','yes','true','financed','insured','licensed','licenced'].includes(status),no=['no','false','not_financed','not_insured','not_licensed'].includes(status),na=status==='not_applicable';
 return <strong className={`${styles.assetStatusMark} ${yes?styles.statusMarkYes:no?styles.statusMarkNo:na?styles.statusMarkNotApplicable:styles.statusMarkUnknown}`} aria-label={yes?'Yes':no?'No':na?'Not applicable':'Not saved'}>{yes?'✓':no?'×':na?'—':'?'}</strong>;
}


function DealerFacts({facts,owner,sender,serial,usage,condition,mapped,history}:{
 facts:Record<string,string|number>; owner?:string; sender?:string; serial:ReactNode; usage:ReactNode; condition:ReactNode;
 mapped:ReactNode; history?:(button:HTMLButtonElement)=>void;
}) {
 const last=facts['Last completed service'];
 const next=facts['Next service'];
 const count=facts['Unresolved problems'];
 const hasService=!!(last || next || history);
 const label=(kind:Parameters<typeof AssetDetailIcon>[0]['kind'],text:string)=>
   <span className={cardLayout.detailLabel}><AssetDetailIcon kind={kind}/>{text}</span>;
 return <>
   <div className={`${styles.assetDetailsGrid} ${cardLayout.statusFacts}`} data-dealer-facts>
     <div className={styles.assetPrimaryDetails}>
       {(owner || sender) && <div className={styles.assetDetailRow}>{label('sharedBy',owner?'Owner':'Shared by')}<strong>{owner || sender}</strong></div>}
       {serial}{usage}{condition}
     </div>
     <div className={styles.assetStatusDetails}>
       {hasService && <div className={styles.assetStatusRow}>{label(serviceIcon(next),'Scheduled')}{factStatusMark(next?'yes':'unknown')}</div>}
       {hasService && <div className={styles.assetStatusRow}>{label('maintenance','Serviced')}{factStatusMark(last?'yes':'unknown')}</div>}
       {count!=null && <div className={styles.assetStatusRow}>{label('alert','Problems')}<strong aria-label={count+' open problems'} className={`${styles.assetStatusMark} ${Number(count)>0?styles.statusMarkNo:styles.statusMarkYes}`}>{count}</strong></div>}
       {mapped}
     </div>
   </div>
   {last && <div className={styles.assetDetailRow}>{label('maintenance','Last service')}<strong>{last}</strong></div>}
   {next && <div className={styles.assetDetailRow}>{label(serviceIcon(next),'Next service')}<strong>{next}</strong></div>}
   {facts['Maintenance records'] && <div className={styles.assetDetailRow} data-dealer-service-alert>
     {label('maintenance','Service alerts')}<strong>{facts['Maintenance records']}</strong>
   </div>}
   {history && <button type="button" className={cardLayout.openDocuments} onClick={e=>history(e.currentTarget)}>
     <AssetDetailIcon kind="maintenance"/>Service history ›
   </button>}
   {['Location','Valuation extras','Included in current value','Included in replacement value'].map(key=>facts[key] &&
     <div key={key} className={styles.assetDetailRow}>{label(key==='Location'?'location':'cube',key)}<strong>{facts[key]}</strong></div>)}
 </>
}
