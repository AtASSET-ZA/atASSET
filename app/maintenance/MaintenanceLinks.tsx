'use client';

import {useEffect, useState} from 'react';
import {createPortal} from '../../components/WebsitePortal';
import OwnerProblemDialog from '../../components/asset-register/OwnerProblemDialog';
import styles from './page.module.css';

type Cost = {id:string; supplier:string|null; number:string|null; date:string|null; total:string; reused:boolean};
type Links = {linked:string|null; costs:Cost[]; problem?:{id:string; note:string; photoUrls?:string[]; resolved:boolean}};
type Item = {id:string; assetId:string; assetTitle:string; status:string};

function label(cost:Cost) {
  return [cost.supplier, cost.number, cost.date, Number(cost.total).toLocaleString('en-ZA',{style:'currency',currency:'ZAR'})].filter(Boolean).join(' · ');
}

export default function MaintenanceLinks({record, prompt, dismiss, suggested}:{
  record:Item; prompt?:boolean; dismiss?:()=>void; suggested?:string;
}) {
  const [links,setLinks] = useState<Links>();
  const [choose,setChoose] = useState(Boolean(suggested));
  const [selected,setSelected] = useState(suggested || '');
  const [show,setShow] = useState(Boolean(prompt));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const done = record.status === 'done';
  const assetId = record.assetId;
  const endpoint = '/api/maintenance/links';

  useEffect(()=>{
    const controller = new AbortController();
    setError('');
    setLinks(undefined);
    async function load(){
      const response = await fetch(endpoint+'?'+new URLSearchParams({record:record.id,choose:choose?'1':'0'}),{signal:controller.signal,cache:'no-store'});
      if (!response.ok) throw Error();
      const data:Links = await response.json();
      if (!controller.signal.aborted) {
        setLinks(data);
        if (prompt && (!data.problem || data.problem.resolved)) dismiss?.();
      }
    }
    load().catch(()=>{if (!controller.signal.aborted) setError('Could not load maintenance details.');});
    return ()=>controller.abort();
  },[record.id,done,choose,retry,prompt,dismiss]);

  async function link(invoice:string|null) {
    if (!links || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({record:record.id,previous:links.linked,invoice})});
      if (!response.ok) throw Error();
      setLinks({...links,linked:invoice});
      setSelected('');
      setChoose(false);
    } catch {
      setError('Could not update the link. Refresh and try again.');
    } finally { setBusy(false); }
  }

  const problem = links?.problem;
  const cost = links?.costs.find(item=>item.id===links.linked);
  const back = '/maintenance?'+new URLSearchParams({assetId,maintenanceId:record.id});
  const add = '/my-invoices?'+new URLSearchParams({view:'costs',assetId,add:'1',returnTo:back});
  const button = styles.secondaryButtonSmall+' '+styles.linkAction;
  const feedback = error && <span role="alert">{error} <button type="button" className={button} onClick={()=>setRetry(v=>v+1)}>Refresh</button></span>;
  if (problem && show) return createPortal(<OwnerProblemDialog key={problem.id} problem={{...problem,assetId,title:record.assetTitle}}
    completedRepair={done} linked busy={busy} onClose={()=>{setShow(false);dismiss?.();}} onResolve={async()=>{
      setBusy(true);
      try {
        const response = await fetch('/api/asset-issue-notes/'+encodeURIComponent(problem.id),{method:'PATCH',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'noted'})});
        if (!response.ok) throw Error('Could not resolve this problem. Please try again.');
        setShow(false);
        setRetry(v=>v+1);
        dismiss?.();
      } finally {setBusy(false);}
    }}/>,document.body);
  if (prompt || !links) return feedback || null;
  return <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',gridColumn:'1 / -1'}} onClick={e=>e.stopPropagation()}>
    {problem && <button type="button" className={button} onClick={()=>setShow(true)}>
      {problem.resolved ? 'View resolved problem' : done ? 'Review reported problem' : 'View reported problem'}
    </button>}
    {done && (links.linked ? <>
      {cost ? <details>
        <summary style={{cursor:'pointer'}}>Linked cost · {label(cost)}</summary>
        <dl>
          <dt>Supplier</dt><dd>{cost.supplier || '—'}</dd>
          <dt>Invoice number</dt><dd>{cost.number || '—'}</dd>
          <dt>Invoice date</dt><dd>{cost.date || '—'}</dd>
          <dt>Total incl. VAT</dt><dd>{Number(cost.total).toLocaleString('en-ZA',{style:'currency',currency:'ZAR'})}</dd>
        </dl>
        {cost.reused && <p>Also linked to other work. Counted once in the Cost Ledger.</p>}
        <a href={'/my-invoices?view=costs&invoiceId='+cost.id}>Manage cost</a>
      </details> : <span>Linked cost unavailable. <a href="/my-invoices?view=costs">Check Cost Ledger</a></span>}
      <button type="button" disabled={busy} className={button} onClick={()=>link(null)}>Unlink cost</button>
    </> : choose ? <>
      {links.costs.length ? <>
        <select aria-label="Choose an existing cost" className={button} style={{maxWidth:'100%'}} value={selected} onChange={e=>setSelected(e.target.value)}>
          <option value="">Choose an existing cost</option>
          {links.costs.map(item=><option key={item.id} value={item.id}>{label(item)}</option>)}
        </select>
        {links.costs.some(item=>item.id===selected && item.reused) &&
          <span role="status">Already linked to other work. Linking here keeps one ledger entry.</span>}
        <button type="button" className={styles.primaryButton} disabled={busy || !links.costs.some(item=>item.id===selected)} onClick={()=>link(selected)}>Link cost</button>
      </> : <span>No costs saved for this asset.</span>}
      <a className={button} href={add}>+ Add new cost</a>
      <button type="button" className={button} disabled={busy} onClick={()=>setChoose(false)}>Cancel</button>
    </> : <button type="button" className={button+' '+styles.costAction} onClick={()=>setChoose(true)}>Link cost</button>)}
    {feedback}
  </div>;
}
