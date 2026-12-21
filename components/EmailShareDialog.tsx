'use client';

import {useEffect,useState} from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import QrCodePreview from './QrCodePreview';
import shareStyle from './MaintenanceShare.module.css';

export default function EmailShareDialog({id,mode}:{id:string;mode:'qr'|'copy'}){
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
