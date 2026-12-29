'use client';
import SharedAssetWelcome from './SharedAssetWelcome';
import { entryLabel, ListTypeContext, type ListType } from './ListTypeContext';
import PricingVatToggle from './PricingVatToggle';
import { useEffect, useId, useRef, useState } from 'react';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import gateStyles from './SharedEnquiryLanding.module.css';
import landing from '../app/business-network/accept/page.module.css';
import styles from './PartsShareFlow.module.css';
import shared from './SharedParts.module.css';
import PartsEnquiryDialog, { type PartsEnquiryDealer } from './PartsEnquiryDialog';
import PartsEnquireButton from './PartsEnquireButton';
import PartsListOwner from './PartsListOwner';
import { defaultStockFilters, StockFilterPanel, StockHeadings, useStockControls } from './PartsStockControls';
import type { StockChoices } from '../lib/parts-network-search';
import PartsDescription from './PartsDescription';
import PartsTableRegion from './PartsTableRegion';
import ListPagination from './ListPagination';
import stock from '../app/dealer/parts/parts.module.css';
import { WorkspaceTitlePanel, workspaceStyles } from './WorkspacePrimitives';
type Data=StockChoices & {list_type?:ListType;access?:string;name:string;owner:string;town?:string;updatedAt?:string;total:number;page:number;signedIn:boolean;allowDownload:boolean;allowEnquiry:boolean;vatIncluded:boolean;rows:{part_number:string;description:string;brand:string;quantity:number;price:string|null;details:Record<string,string>}[]};
export default function SharedParts({token}:{token:string}) {
 const [data,setData]=useState<Data|null>(null),[opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(0),[password,setPassword]=useState(''),[sent,setSent]=useState(false),[showEnquiry,setShowEnquiry]=useState(false),[gate,setGate]=useState(false),[accountAccess,setAccountAccess]=useState('sign-in');
 const [summary,setSummary]=useState<Pick<Data,'list_type'|'name'|'owner'|'total'>|null>(null);
 const listType = data?.list_type ?? summary?.list_type ?? 'parts';
 const isStock = listType === 'stock';
 useEffect(()=>{document.title=isStock?'Stock shared with you | atASSET':'Parts shared with you | atASSET';},[isStock]);
 const [passwordOpen,setPasswordOpen]=useState(false),[showPassword,setShowPassword]=useState(false),[capsLock,setCapsLock]=useState(false);
 const passwordTitle=useId(), passwordId=useId(), accountTitle=useId();
 const [enquiryPart,setEnquiryPart]=useState<Data['rows'][number]|null>(null);
 const [enquiryContact,setEnquiryContact]=useState<PartsEnquiryDealer|null>(null);
 const [pendingAction,setPendingAction]=useState<'download'|'enquire'|null>(null);
 const openButton=useRef<HTMLButtonElement>(null);
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[vat,setVat]=useState(false),[searching,setSearching]=useState(false);
 const controls=useStockControls();
 const appliedFilters=useRef(defaultStockFilters);
 const returnTo=`/parts-share/${token}`;
 async function request(input:Record<string,unknown>,signal?:AbortSignal){const response=await fetch(`/api/parts-share/${token}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal});signal?.throwIfAborted();if(!response.ok){const result=await response.json();signal?.throwIfAborted();setStatus(response.status);if(response.status===423){setPasswordOpen(true);setShowPassword(false);if(input.action==='unlock')setStatus(409);}if(response.status===404){setData(null);setSummary(null);setPasswordOpen(false);}if(response.status===401){setAccountAccess(result.access||'sign-in');setGate(true);}throw Error(result.error);}return response;}
 async function run(fn:()=>Promise<unknown>){setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}}
 async function load(page=0,filter=query,signal?:AbortSignal){const response=await request({...controls.filters,action:'view',page,search:filter},signal);const data=await response.json();signal?.throwIfAborted();setData(data);setAccountAccess(data.access||'sign-in');setStatus(0);return data as Data;}
 // Cancel superseded searches so slower responses cannot replace the latest results.
 useEffect(()=>{
  if(!opened||(search===query&&appliedFilters.current===controls.filters)){setSearching(false);return;}
  const controller=new AbortController();
  setSearching(true);setError('');
  const timer=setTimeout(()=>{
   void load(0,search,controller.signal).then(()=>{if(!controller.signal.aborted){appliedFilters.current=controls.filters;setQuery(search);}})
    .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Please try again.');})
    .finally(()=>{if(!controller.signal.aborted)setSearching(false);});
  },300);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[search,opened,token,controls.filters]);
 async function download(){const response=await request({...appliedFilters.current,action:'download',search:query,vatIncluded:vat});const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download=isStock?'Shared-stocklist.pdf':'Shared-parts.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setPendingAction(null);}
 async function openEnquiry(){const response=await request({action:'contact'});const result=await response.json();setEnquiryContact(result.contact);setShowEnquiry(true);}
 function startAction(action:'download'|'enquire',row?:Data['rows'][number]){
  if(busy||searching)return;
  setError('');setSent(false);setPendingAction(action);
  if(row){setEnquiryPart(row);setEnquiryContact(null);}
  if(!data?.signedIn){setGate(true);return;}
  if(action==='download')void run(download);else void run(openEnquiry);
 }
 function closeAccount(){setGate(false);setPendingAction(null);setShowEnquiry(false);setError('');}
 async function checkSignIn(){
  const fresh=await load(data?.page||0);
  if(!fresh.signedIn)return;
  setGate(false);
  if(pendingAction==='download')await download();
  else if(pendingAction==='enquire'){
   if(!fresh.allowEnquiry){setPendingAction(null);throw Error('The owner has not allowed enquiries.');}
   await openEnquiry();
  }
 }
 // Returning from signing in in another tab resumes the selected action without a confirmation button.
 useEffect(()=>{
  if(!gate||accountAccess!=='sign-in'||busy||passwordOpen)return;
  const resume=()=>{if(document.visibilityState==='visible')void run(checkSignIn);};
  window.addEventListener('focus',resume);
  return ()=>window.removeEventListener('focus',resume);
 },[gate,accountAccess,busy,passwordOpen,pendingAction,data?.page,query]);
 async function openList(){await load();setOpened(true);setPasswordOpen(false);}
 function closePassword(){setPasswordOpen(false);setPassword('');setShowPassword(false);setCapsLock(false);setError('');openButton.current?.focus();}
 useEffect(()=>{setData(null);setSummary(null);setOpened(false);setPasswordOpen(false);setGate(false);setShowEnquiry(false);setPendingAction(null);void run(async()=>{const response=await request({action:'landing'});setSummary(await response.json());});},[token]); // Every page request rechecks the current link settings.
 const account=<div className={shared.accountContent}>
  <p id={`${accountTitle}-help`} className={shared.accessIntro}>{accountAccess==='wrong-recipient'?'Switch to the business account invited to this list.':accountAccess==='suspended'?'Contact atASSET to restore account access.':pendingAction==='download'?'Sign in to download this list.':(isStock ? "Sign in to enquire about these items." : "Sign in to enquire about these parts.")}</p>
  <div className={shared.accountActions}>
   {accountAccess==='sign-in'?<>
    <a className={shared.accessPrimary} href={`/auth?returnTo=${encodeURIComponent(returnTo)}#login`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h5v16h-5M3 12h12m-4-4 4 4-4 4"/></svg>Sign in</a>
    <a className={shared.accessCreate} href={`/business/join?returnTo=${encodeURIComponent(returnTo)}`}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M19 8v6m-3-3h6"/></svg>Create free account</a>
   </>:<a className={shared.accessPrimary} href={`/auth?switchAccount=1&returnTo=${encodeURIComponent(returnTo)}`}>Use another account</a>}
  </div>
 </div>;
 return <ListTypeContext.Provider value={listType}>
  {!summary?<main className={`${landing.page} ${shared.page}`}><section className={shared.panel}><h1>Shared with you.</h1>{busy?<p role="status">Opening shared list…</p>:null}{error&&!gate?<p role="alert">{error}</p>:null}</section></main>
   : !opened||!data ? <SharedAssetWelcome subject={listType} senderName={summary.owner || ''} assetCount={summary.total}
      buttonRef={openButton} opening={busy} onOpen={()=>void run(openList)}>
      {!passwordOpen&&!gate&&error?<p role="alert" className={styles.error}>{error}</p>:null}
    </SharedAssetWelcome>
   : <main className={`${stock.page} ${stock.detailPage}`}><div className={`${workspaceStyles.shell} ${stock.shell}`}>
   <div className={`${stock.toolbar} ${stock.detailHeader}`}><WorkspaceTitlePanel title={data.name} helpTopic="partsList" className={`${stock.title} ${stock.stocklistTitle}`} /></div>
   <section className={stock.partsPanel}>
   <div className={stock.listContext}><PartsListOwner name={data.owner} town={data.town} /><div className={stock.listStatus}><span aria-live="polite">{searching?'Searching…':<>{data.total} {query||controls.active.length?'matching ':''}{entryLabel(isStock, data.total)}</>}</span>{data.updatedAt?<span>Updated {new Intl.DateTimeFormat('en-ZA',{dateStyle:'medium'}).format(new Date(data.updatedAt))}</span>:null}</div><PricingVatToggle label="Display prices with or without VAT" included={vat} onChange={included=>{setVat(included);controls.changeVat(included);}}/></div>
   <div className={stock.tableToolbar} role="search" aria-label={isStock ? "Search this stocklist" : "Search this parts list"}><div className={stock.search}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg><input type="search" aria-label={isStock ? "Search stock code" : "Search part number"} placeholder={isStock ? "Search stock code, description or brand" : "Search part number, description or brand"} maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/></div>{controls.button}{data.allowDownload?<button className={stock.primary} type="button" disabled={busy||searching} onClick={()=>startAction('download')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>Download PDF</button>:null}</div>
   <StockFilterPanel vat={vat} controls={controls} choices={data}/>
   <div className={shared.feedback}>
   {error&&!gate&&!showEnquiry&&!passwordOpen?<p role="alert" className={styles.error}>{error}</p>:null}
{sent?<p role="status">Your enquiry has been sent to the list owner.</p>:null}
   </div><PartsTableRegion><table className={stock.stockTable}><thead><tr><StockHeadings controls={controls}/>{data.allowEnquiry?<th className={stock.contactColumn} aria-label={isStock ? "Open item" : "Open part"}/>:null}</tr></thead><tbody>{data.rows.map(row=><tr key={row.part_number}><td data-label={isStock ? "Stock code" : "Part number"} className={stock.partIdentity}><strong title={row.part_number}>{row.part_number}</strong></td><td data-label="Description" className={stock.partDescription}><PartsDescription description={row.description} details={Object.entries(row.details).map(([label,value])=>({id:label,label,value}))}/></td><td data-label="Brand" className={stock.partBrand}>{row.brand||'—'}</td><td data-label="Quantity" className={`${stock.numeric} ${stock.partQuantity}`}>{row.quantity}</td><td data-label={vat ? "Unit price incl. VAT" : "Unit price excl. VAT"} className={stock.numeric}><span className={row.price===null?stock.priceOnRequest:stock.partPrice}>{row.price===null?'Price on request':new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(Number(row.price)*(data.vatIncluded===vat?1:vat?1.15:1/1.15))}</span></td>{data.allowEnquiry?<td className={stock.partAction}><PartsEnquireButton disabled={busy||searching} aria-label={`Open ${row.part_number}`} onClick={()=>startAction('enquire',row)}/></td>:null}</tr>)}</tbody></table>{!data.rows.length?<div className={stock.tableEmpty}><strong>{isStock ? "No items match your search." : "No parts match your search."}</strong>{!controls.open && controls.active.length>0 && <button type="button" onClick={controls.clear}>Clear filters</button>}</div>:null}</PartsTableRegion>
   </section><div className={stock.topline}><small>Confirm availability and price with the dealer or supplier.</small></div><ListPagination label={isStock ? "Items pagination" : "Parts pagination"} itemCount={data.total} itemLabel={isStock ? "item" : "part"} pageSize={30} page={data.page+1} pageCount={Math.max(1,Math.ceil(data.total/30))} disabled={busy||searching} onPageChange={next=>void run(()=>load(next-1))}/>
  </div></main>}
  {gate&&!passwordOpen?<ShareDisclosureDialog title={accountAccess==='wrong-recipient'?'Use the invited business account':accountAccess==='suspended'?'Your account is paused':'Sign in to continue'} titleId={accountTitle} descriptionId={`${accountTitle}-help`} closeLabel="Close account prompt" className={`${gateStyles.dialog} ${shared.accessDialog}`} onClose={closeAccount}>{account}{error?<p role="alert" className={shared.passwordError}>{error}</p>:null}</ShareDisclosureDialog>:null}
  {showEnquiry&&enquiryPart&&enquiryContact&&!gate&&!passwordOpen?<PartsEnquiryDialog
    dealer={{...enquiryContact,description:enquiryPart.description}} listName={data?.name}
    parts={[{partNumber:enquiryPart.part_number,quantity:'1'}]} owned={enquiryContact.owned}
    busy={busy} error={error} combinedMessageLimit={2000}
    onClose={()=>{if(busy)return;setShowEnquiry(false);setPendingAction(null);setError('');}}
    onSend={({text})=>{if(busy)return;void run(async()=>{await request({action:'enquire',message:text});setSent(true);setShowEnquiry(false);setPendingAction(null);});}}/>:null}
  {summary&&passwordOpen?<ShareDisclosureDialog title={isStock ? "Open shared stocklist" : "Open shared parts"} titleId={passwordTitle} descriptionId={`${passwordId}-help`} closeLabel={isStock ? "Back to shared stock" : "Back to shared parts"} className={`${gateStyles.dialog} ${shared.accessDialog} ${shared.passwordDialog}`} onClose={closePassword}>
   <form className={shared.passwordForm} onSubmit={e=>{e.preventDefault();if(busy)return;const entered=String(new FormData(e.currentTarget).get('linkPassword')||'');void run(async()=>{const response=await request({action:'unlock',password:entered});const unlocked=await response.json();setData(unlocked);setAccountAccess(unlocked.access||'sign-in');setStatus(0);setGate(false);setOpened(true);setPasswordOpen(false);setPassword('');setShowPassword(false);});}}>
    <div className={shared.protectedList}><span className={shared.lockIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></span><div><strong>{summary.name}</strong><span>{summary.owner||'Shared by the list owner'}</span></div></div>
    <p id={`${passwordId}-help`} className={shared.accessIntro}>Enter the password shared by the list owner.</p>
    <div className={shared.passwordField}><label htmlFor={passwordId}>Link password</label>
    <div className={shared.passwordInput}><input id={passwordId} name="linkPassword" autoFocus autoComplete="current-password" autoCapitalize="none" spellCheck={false} type={showPassword?'text':'password'} value={password} onChange={e=>{setPassword(e.target.value);setError('');}} onKeyUp={e=>setCapsLock(e.getModifierState('CapsLock'))} onKeyDown={e=>setCapsLock(e.getModifierState('CapsLock'))} aria-invalid={!!error&&status===403} aria-describedby={`${passwordId}-hint`} required maxLength={128} placeholder="Enter the link password"/><button type="button" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} aria-controls={passwordId} onClick={()=>setShowPassword(!showPassword)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{showPassword?<path d="m3 3 18 18"/>:null}</svg></button></div>
    <small id={`${passwordId}-hint`}>{capsLock?'Caps Lock is on.':password!==password.trim()?'Your password includes a space at the beginning or end.':'Passwords are case-sensitive.'}</small></div>
    {error&&status!==423?<p role="alert" className={shared.passwordError}>{error}</p>:null}
    <div className={shared.passwordFooter}><button type="button" disabled={busy} onClick={closePassword}>Back</button><button className={shared.unlockButton} disabled={busy} type="submit">{busy?'Opening…':(isStock ? "Open stocklist" : "Open parts list")}</button></div>
   </form>
  </ShareDisclosureDialog>:null}
 </ListTypeContext.Provider>;
}
