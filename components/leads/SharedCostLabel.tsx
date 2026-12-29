'use client';
import {useEffect,useState} from 'react';

// Ask only for the permitted action. The owner's accounting provider stays private.
export default function SharedCostLabel({endpoint}:{endpoint:string}) {
  const [mode,setMode]=useState<{endpoint:string;invoiceOnly:boolean}>();
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(endpoint+'?mode=1',{signal:controller.signal,cache:'no-store'}).then(async res=>{
      if(res.ok) {
        const data=await res.json();
        if(!controller.signal.aborted && typeof data.invoiceOnly==='boolean')setMode({endpoint,invoiceOnly:data.invoiceOnly});
      }
    }).catch(()=>{ /* The dialog verifies the live grant again. */ });
    return ()=>controller.abort();
  },[endpoint]);
  if(!mode || mode.endpoint!==endpoint) return <span><strong>Costs</strong><small>View available actions.</small></span>;
  return mode.invoiceOnly
    ? <span><strong>Upload invoice</strong><small>Send a file for owner review.</small></span>
    : <span><strong>Add cost</strong><small>Record an expense for this asset.</small></span>;
}
