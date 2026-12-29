'use client';
import { entryLabel, useStockList } from './ListTypeContext';
import ListPagination from './ListPagination';
import WholeRowGrid from './WholeRowGrid';
import { useId, useState } from 'react';
import PartsBusinessPicker from './PartsBusinessPicker';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import styles from './PartsShareFlow.module.css';
import AssetAccessSettingsDialog from './asset-register/AssetAccessSettingsDialog';
import ShareLinkPasswordStep, { type LinkPasswordChoice } from './asset-register/ShareLinkPasswordStep';
import matrix from './asset-register/AssetPermissionDialog.module.css';
import ShareDisclaimer from './asset-register/ShareDisclaimer';
import ShareLinkDelivery from './asset-register/ShareLinkDelivery';
import ownerStyles from './business-network/BusinessListingInvite.module.css';
import historyStyles from './asset-register/ShareHistory.module.css';
import destinationStyles from './asset-register/ShareDestinationDialog.module.css';
import choiceStyles from './asset-register/InsideShareDialog.module.css';
import assetStyles from '../app/asset-register/page.module.css';
type LinkItem={id:string;url:string;recipient_name:string;recipient_id:string|null;created_at:string;revoked_at:string|null;protected:boolean;allow_download:boolean;allow_enquiry:boolean};
type Recipient={email:string;business_name:string;town_city:string};
type Api=(body?:Record<string,unknown>,query?:string)=>Promise<any>;
export default function PartsShareFlow({name,count,network,api,onClose}:{name:string;count:number;network:string;api:Api;onClose:()=>void}) {
  const isStock = useStockList();
 const titleId=useId();
 const [passwordChoice,setPasswordChoice]=useState<LinkPasswordChoice|null>(null);
 const [startWithGuide,setStartWithGuide]=useState(true);
 const [step,setStep]=useState('choose'),[channel,setChannel]=useState('link'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [email,setEmail]=useState(''),[recipients,setRecipients]=useState<Recipient[]>([]);
 const [download,setDownload]=useState(false),[enquiry,setEnquiry]=useState(false),[password,setPassword]=useState(''),[accepted,setAccepted]=useState(false),[url,setUrl]=useState('');
 const [links,setLinks]=useState<LinkItem[]>([]),[selected,setSelected]=useState<LinkItem|null>(null),[page,setPage]=useState(0),[confirm,setConfirm]=useState<'revoke-share'|'delete-share'|null>(null);

 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}}
 async function history(){const data=await api({action:'share-history',network});setLinks(data.links||[]);setPage(0);setStep('history');setSelected(null);setConfirm(null);}
 const editing = step==='settings' || step==='settings-password';
 const actionsClass = `${assetStyles.formActions} ${assetStyles.exportActions} ${assetStyles.quoteTrackingSettingsActions}`;
 function chooseAccess(viewOnly=false) {
   if(viewOnly) { setDownload(false); setEnquiry(false); }
   setStartWithGuide(viewOnly);
   setAccepted(false);
   setStep(editing?'settings-password':'password');
 }
 async function saveSettings() {
   await api({action:'update-share',network,id:selected?.id,allowDownload:download,allowEnquiry:enquiry,
     ...(passwordChoice==='set'?{password}:passwordChoice==='remove'?{password:''}:{})});
   await history();
 }
 const footer=<footer className={ownerStyles.footer}>
   <button type="button" className={ownerStyles.copy} disabled={busy} onClick={()=>{setError('');setStep('password');}}>Back</button>
   <button type="button" className={ownerStyles.primary} disabled={!accepted||busy} onClick={()=>void run(async()=>{
     const data=await api({action:'create-share',network,channel,email,allowDownload:download,allowEnquiry:enquiry,password:passwordChoice==='set'?password:'',accepted});
     setUrl(data.url);setStep('send');
   })}>{isStock ? "Create stock link" : "Create parts link"}</button>
 </footer>;
 const editLink=(link:LinkItem)=>{setSelected(link);setChannel(link.recipient_id?'direct':'link');setDownload(link.allow_download);setEnquiry(link.allow_enquiry);setPassword('');setPasswordChoice(null);setStartWithGuide(true);setConfirm(null);setError('');setStep('settings');};
 const linkIcon=<svg className={historyStyles.linkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2"/></svg>;
 if(step==='choose') return <AssetAccessSettingsDialog subjectHeader title={name} assetTitle={`${count} ${entryLabel(isStock, count)} · Choose how to share`} onClose={onClose}>
  <div className={choiceStyles.destinationBody}><WholeRowGrid className={`${choiceStyles.grid} ${choiceStyles.pickerGrid}`}>
   <button type="button" className={choiceStyles.card} data-tone="link" disabled={busy} onClick={()=>{setChannel('link');setStep('permissions');setPassword('');setPasswordChoice(null);setStartWithGuide(true);setDownload(false);setEnquiry(false);setAccepted(false);}}><span className={choiceStyles.icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2"/></svg></span><span className={choiceStyles.copy}><strong>Share link</strong><small>{isStock ? "Share your stocklist with anyone" : "Share your parts list with anyone"}</small></span></button>
   <button type="button" className={choiceStyles.card} disabled={busy} onClick={()=>{setChannel('direct');setStep('recipient');setPassword('');setPasswordChoice(null);setStartWithGuide(true);setDownload(false);setEnquiry(false);setAccepted(false);}}><span className={choiceStyles.icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 21V7l9-4 9 4v14M1 21h22M7 21V11h10v10M8 7h8"/></svg></span><span className={choiceStyles.copy}><strong>Inside atASSET</strong><small>Choose an approved directory business</small></span></button>
  </WholeRowGrid><div className={destinationStyles.historyActions}><button aria-label="Sharing history" type="button" disabled={busy} onClick={()=>void run(history)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.6 7M3 4v7h7M12 7v5l3 2"/></svg><span>Sharing history</span><span className={destinationStyles.historyHint}>Manage shared links</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div></div>
  {error?<p role="alert" className={styles.error}>{error}</p>:null}
 </AssetAccessSettingsDialog>;
 if(step==='history') return <AssetAccessSettingsDialog title="Sharing history" assetTitle={name} onClose={onClose}>
  <div className={`${historyStyles.panel} ${styles.historyPanel}`} data-share-history><p className={historyStyles.intro}>Manage your shared links and access.</p>
   {error?<p role="alert" className={historyStyles.error}>{error}</p>:null}
   {!links.length?<p className={historyStyles.empty}>No shared links yet.</p>:<div className={`${historyStyles.list} ${styles.historyList}`} aria-busy={busy}>{(confirm&&selected?[selected]:links.slice(page*4,page*4+4)).map(link=><article className={historyStyles.row} key={link.id}>{linkIcon}<div className={historyStyles.details}><strong>{link.recipient_name||'Shared link'}</strong><small>{new Date(link.created_at).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short'})}{link.protected?' · Password protected':''}</small></div><span className={historyStyles.status} data-revoked={!!link.revoked_at}>{link.revoked_at?'Access revoked':'Active'}</span>{!confirm?<div className={historyStyles.actions}>{link.revoked_at?<button className={historyStyles.revoke} disabled={busy} onClick={()=>{setSelected(link);setConfirm('delete-share');}}>Delete</button>:<><a href={link.url} target="_blank" rel="noreferrer">Open</a><button disabled={busy} onClick={()=>editLink(link)}>Settings</button><button className={historyStyles.revoke} disabled={busy} onClick={()=>{setSelected(link);setConfirm('revoke-share');}}>Revoke access</button></>}</div>:null}</article>)}</div>}
   {confirm&&selected?<div className={`${styles.notice} ${styles.linkConfirmation}`} role="group" aria-label="Confirm link change"><strong>{confirm==='delete-share'?'Delete this link from history?':'Revoke access to this link?'}</strong><p>The link will stop working for everyone.</p><div className={historyStyles.actions}><button disabled={busy} onClick={()=>{setConfirm(null);setSelected(null);}}>Keep link</button><button className={historyStyles.revoke + ' appRedActionStrong'} disabled={busy} onClick={()=>void run(async()=>{await api({action:confirm,network,id:selected.id});await history();})}>Confirm {confirm==='delete-share'?'delete':'revoke'}</button></div></div>:null}
   {!confirm?<footer><button className={historyStyles.backButton} disabled={busy} onClick={()=>{setConfirm(null);setSelected(null);setStep('choose');}}>Share options</button>{links.length>0 && <ListPagination compact label={isStock ? "Stock link pages" : "Parts link pages"} itemLabel="link" itemCount={links.length} pageSize={4} page={page+1} pageCount={Math.ceil(links.length/4)} disabled={busy} onPageChange={next=>setPage(next-1)}/>}</footer>:null}
  </div>
 </AssetAccessSettingsDialog>;
 if(step==='settings'||step==='permissions') {
   if (startWithGuide) return <AssetAccessSettingsDialog key="parts-access"
     title="What access should they have?" assetTitle={name} onClose={onClose} linkSettings
     viewDescription={channel==='direct' ? 'Only the selected business can view the list.' : 'Anyone with the link can view the list.'}
     permissionsDescription="Allow downloads or enquiries."
     onViewOnly={()=>chooseAccess(true)} onChoosePermissions={()=>setStartWithGuide(false)}>
     {null}
   </AssetAccessSettingsDialog>;

   const permissions = [
     { label:(isStock ? "Download stock" : "Download parts"), description:(isStock ? "Save the stocklist as a PDF." : "Save the parts list as a PDF."), checked:download, set:setDownload,
       path:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5' },
     { label:'Send enquiries', description:(isStock ? "Ask about listed items." : "Ask about listed parts."), checked:enquiry, set:setEnquiry,
       path:'M3 4h18v13H9l-6 4V4Zm5 5h8m-8 4h5' },
   ];
   const all = download && enquiry;
   const icon = (path:string) => <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
     strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
   return <AssetAccessSettingsDialog key="parts-permissions" title={isStock ? "Stock permissions" : "Parts permissions"} assetTitle={name}
     guideLayout onClose={onClose} focusSelector="[data-parts-permissions] input"
     footer={<div className={matrix.footer}>
       <span className={matrix.hint}>{icon('M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 4v3')}Recipient sign-in required for both options.</span>
       <div data-access-actions className={actionsClass}>
         <button type="button" className={assetStyles.secondaryButton} disabled={busy} onClick={()=>setStartWithGuide(true)}>Back</button>
         <button type="button" className={assetStyles.primaryButton} disabled={busy} onClick={()=>chooseAccess()}>Continue</button>
       </div>
     </div>}>
     <div className={matrix.frame} data-share-permissions="parts" data-parts-permissions>
       <table className={matrix.matrix} aria-label={isStock ? "Stock permissions" : "Parts permissions"}>
         <thead><tr>
           <th scope="col" className={matrix.permission}>Permission</th>
           <th scope="col" className={matrix.includes}>Includes</th>
           <th scope="col" data-column="view">Allow</th>
         </tr></thead>
         <tbody>
           {permissions.map(row=><tr key={row.label}>
             <th scope="row"><div className={matrix.name}>
               <span className={matrix.icon}>{icon(row.path)}</span>
               <span>{row.label}<small>{row.description}</small></span>
             </div></th>
             <td className={matrix.includes}>{row.description}</td>
             <td data-column="view"><label>
               <input type="checkbox" aria-label={row.label} checked={row.checked}
                 onChange={e=>{row.set(e.target.checked);setAccepted(false);}}/>
             </label></td>
           </tr>)}
         </tbody>
         <tfoot><tr>
           <th scope="row"><div className={matrix.name}>
             <span className={matrix.icon}>{icon('m4 7 5 5 10-10M4 16l5 5 10-10')}</span>Select all
           </div></th>
           <td className={matrix.includes}/>
           <td data-column="view"><label>
             <input type="checkbox" aria-label={all ? 'Clear all permissions' : 'Select all permissions'}
               checked={all} ref={el=>{if(el) el.indeterminate=download!==enquiry;}}
               onChange={e=>{setDownload(e.target.checked);setEnquiry(e.target.checked);setAccepted(false);}}/>
           </label></td>
         </tr></tfoot>
       </table>
     </div>
   </AssetAccessSettingsDialog>;
 }
 if(step==='password'||step==='settings-password') return <AssetAccessSettingsDialog key={step} title={isStock ? "Protect your stock link" : "Protect your parts link"} assetTitle={name} guideLayout onClose={onClose}
   focusSelector="[data-link-password-choices] button"
   footer={<div data-access-actions className={actionsClass}>
     <button type="button" className={assetStyles.secondaryButton} disabled={busy} onClick={()=>{setError('');setStep(editing?'settings':'permissions');}}>Back</button>
     {(editing || passwordChoice==='set') && <button type="button" className={assetStyles.primaryButton} disabled={busy||!passwordChoice||(passwordChoice==='set'&&password.length<8)} onClick={()=>editing?void run(saveSettings):setStep('risk')}>{editing?'Save settings':'Continue'}</button>}
   </div>}>
   <ShareLinkPasswordStep choice={passwordChoice} password={password} disabled={busy} protectedLink={editing && selected?.protected}
     groupLabel={isStock ? "Stock link password protection" : "Parts link password protection"}
     onChoiceChange={choice=>{
       setPasswordChoice(!editing && choice==='none' ? null : choice);
       if(choice!=='set')setPassword('');
       setAccepted(false);
       if(!editing && choice==='none')setStep('risk');
     }}
     onPasswordChange={value=>{setPassword(value);setAccepted(false);}}/>
   {error && <p role="alert" className={styles.error}>{error}</p>}
 </AssetAccessSettingsDialog>;
 if(step==='risk') return <ShareDisclosureDialog title="Before you share" titleId={titleId} closeLabel="Close dialog" onClose={onClose} className={ownerStyles.inviteDialog}>
   <form className={ownerStyles.form} onSubmit={e=>e.preventDefault()}><fieldset disabled={busy}>
   <ShareDisclaimer accepted={accepted} onChange={setAccepted} disabled={busy} disclosure={`${channel==='link'?'Anyone with this link':recipients.find(r=>r.email===email)?.business_name||email} ${isStock ? "can view the shared stock" : "can view the shared parts"}${password?' after entering the password':''}. ${download?'Downloads are allowed. ':''}${enquiry?'Enquiries are allowed. ':''}Downloads and enquiries require an atASSET account. Links can be forwarded. Private fields stay private.`}/>
   {footer}
   </fieldset></form>{error?<p role="alert">{error}</p>:null}
 </ShareDisclosureDialog>;
 if(step==='send') return <ShareDisclosureDialog title="Send link" titleId={titleId} closeLabel="Close dialog" onClose={onClose} className={ownerStyles.inviteDialog}>
   <ShareLinkDelivery link={url} copy={{subject:name,body:`${isStock ? "Stock shared with you:" : "Parts shared with you:"} ${url}`}} description={isStock ? "The selected stocklist will be shared with the same permissions." : "The selected parts list will be shared with the same permissions."} previewLabel={isStock ? "Preview stock" : "Preview parts"}
   hint={`Choose the recipient in WhatsApp or your email app. ${channel==='direct'?'Only the selected business account can open this link.':(isStock ? "Anyone with this link can view the shared stock." : "Anyone with this link can view the shared parts.")} Downloads and enquiries require an atASSET account and the permissions you selected. ${password?'Send the password separately. ':''}You can revoke the link in History.`}/>
 </ShareDisclosureDialog>;
 return <PartsBusinessPicker name={name} count={count} network={network} api={api} selected={email} onSelect={business=>{setEmail(business?.email||'');setRecipients(business?[business]:[]);setAccepted(false);}} onContinue={()=>setStep('permissions')} onClose={()=>setStep('choose')}/>;
}
