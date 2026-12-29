'use client';

import { useEffect, useState } from 'react';
import ContourCardSurface from '../ContourCardSurface';
import { registerCountLabel, type RegisterKind } from '../../lib/register-choice';
import LeadActionDialog from '../leads/LeadActionDialog';
import styles from './BusinessRegisterDialog.module.css';

export type { RegisterKind };
type Option = {id:string; name:string; kind:RegisterKind; count:number};

const href = (id:string)=>'/disposed-assets?registerId='+encodeURIComponent(id);

function Choice({kind, adding, choose}: {
  kind:RegisterKind; adding:boolean; choose:(kind:RegisterKind)=>void;
}) {
  const own = kind === 'business';
  return <button type="button" className={styles.choice} data-kind={kind} onClick={()=>choose(kind)}>
    <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d={own ? 'M3 21V7l9-4 9 4v14h-3V10H6v11zM8 14h8M8 18h8M8 21h8' : 'M2 19V5h7l2 3h9v3M2 19l4-8h16l-4 8H2z'}/>
    </svg></span>
    <strong>{own ? 'My Business' : 'Client Register'}</strong>
    {own ? (adding ? 'For assets owned by my business.' : 'View my business’s disposed assets.')
      : (adding ? 'For assets I manage for a client.' : 'View a client’s disposed assets.')}
  </button>;
}

export function ManageRegisterDialog({counts, onChoose, onClose, onRetry, forAdvert = false}: {
  forAdvert?: boolean;
  counts?: Record<RegisterKind, number>;
  onChoose: (kind: RegisterKind) => void;
  onClose: () => void;
  onRetry?: () => void;
}) {
  return <LeadActionDialog title={forAdvert ? 'Choose an Asset Register' : 'Manage asset registers'}
    assetTitle={forAdvert ? 'Where would you like to choose an asset from?' : 'Whose registers would you like to manage?'}
    className={styles.dialog} onClose={onClose} closeLabel="Close"
    footer={<div className={styles.actions}><button type="button" onClick={onClose}>{forAdvert ? 'Back' : 'Cancel'}</button></div>}>
    {onRetry ? <p role="alert">Could not load registers. <button type="button" className={styles.secondary} onClick={onRetry}>Try again</button></p> :
      <div className={styles.choices}>
        {(['business','client'] as const).map(kind => {
          const own = kind === 'business';
          const count = counts?.[kind];
          return <button key={kind} type="button" className={styles.manageCard} data-manage-kind={kind}
            disabled={!counts} onClick={() => onChoose(kind)}>
            <ContourCardSurface />
            <strong>{forAdvert ? (own ? 'Business Asset Register' : 'Client Asset Registers') : (own ? 'My Business' : 'Clients')}</strong>
            <span>{forAdvert ? (own ? 'Choose a business asset' : 'Choose a client first') : (own ? 'Manage business assets' : 'Manage client assets')}</span>
            <strong className={styles.count}>{count === undefined ? 'Loading…' : registerCountLabel(count)}</strong>
          </button>;
        })}
      </div>}
  </LeadActionDialog>;
}

export function BusinessDisposedTab() {
  return <BusinessRegisterDialog businessTab onClose={()=>window.location.replace('/asset-registers')} />;
}

export default function BusinessRegisterDialog({onClose,onAdd,businessTab=false,initialKind}: {
  businessTab?:boolean; initialKind?:RegisterKind;
  onClose:()=>void; onAdd?:(kind:RegisterKind)=>void;
}) {
  const [kind,setKind] = useState<RegisterKind | undefined>(businessTab ? 'business' : initialKind);
  const [options,setOptions] = useState<Option[]>();
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  const [search,setSearch] = useState('');
  const adding = Boolean(onAdd);
  useEffect(()=>{
    if (adding) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/disposed-assets?view=registers',{signal:controller.signal,cache:'no-store'});
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.registers)) throw Error();
        if (!controller.signal.aborted) setOptions(data.registers);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return ()=>controller.abort();
  },[adding,attempt]);

  const own = kind === 'business';
  const registers = options?.filter(row=>row.kind===kind);
  const results = registers?.filter(row=>row.name.toLowerCase().includes(search.trim().toLowerCase()));
  const singleId = own && registers?.length === 1 ? registers[0].id : undefined;
  useEffect(()=>{
    if (singleId) window.location.replace(href(singleId));
  },[singleId]);
  function openBusiness() {
    const registers = options?.filter(row=>row.kind==='business');
    const url = registers?.length === 1 ? href(registers[0].id) : '/disposed-assets?scope=business';
    window.open(url, '_blank', 'noopener,noreferrer');
    onClose();
  }
  const title = kind ? (own ? 'Choose business register' : 'Choose client register')
    : adding ? 'Add asset register' : 'Choose asset register type';
  const subtitle = kind ? 'Disposed assets' : adding ? 'Who is this register for?' : 'Whose disposed assets would you like to view?';
  return <LeadActionDialog key={kind || 'type'} title={title} assetTitle={subtitle} className={styles.dialog}
    onClose={onClose} closeLabel="Close" footer={<div className={styles.actions}>
      {kind && !businessTab && !initialKind && <button type="button" onClick={()=>{setSearch('');setKind(undefined);}}>Back</button>}
      <button type="button" onClick={onClose}>Cancel</button>
    </div>}>
    {!kind ? <div className={styles.choices}>
      <Choice kind="business" adding={adding} choose={onAdd ?? openBusiness}/>
      <Choice kind="client" adding={adding} choose={onAdd ?? setKind}/>
    </div> : failed ? <div role="alert">Could not load registers. <button type="button" className={styles.secondary}
      onClick={()=>{setFailed(false);retry(n=>n+1);}}>Try again</button></div>
    : !registers || singleId ? <p role="status">Loading disposed assets…</p>
    : !registers.length ? <p role="status">No {kind} registers found.</p>
    : <>
      <div className={styles.search}>
        <label>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" aria-label={`Search ${kind} registers`} placeholder={`Search ${kind} registers`}
            value={search} onChange={event=>setSearch(event.target.value)}/>
        </label>
        <button type="button" className={styles.secondary} onClick={()=>setSearch('')}>Clear</button>
      </div>
      <div className={styles.list} key={search}>
        {!results?.length && <p role="status">No matching registers.</p>}
        {results?.map(row=><a key={row.id} href={href(row.id)} className={styles.row}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 21h20M5 21V3h11v18m0-11h4v11M8 7h2m2 0h1M8 11h2m2 0h1M9 21v-5h3v5"/></svg>
          <span><strong>{row.name}</strong>{row.count} disposed {row.count===1?'asset':'assets'}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="m8 8 5 13 2-6 6-2zM4 4l2 2m3-4v3M2 9h3m7-4 2-2M3 14l2-2"/></svg>
        </a>)}
      </div>
    </>}
  </LeadActionDialog>;
}
