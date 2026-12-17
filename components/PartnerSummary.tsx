'use client';

import {useEffect,useRef,useState} from 'react';
import type {StatusGroup,StatusTotal} from '../lib/status-summary';
import type {ReportRow} from '../lib/register-audience-report';
import styles from './StatusSummary.module.css';

export type SummaryView={section:string;filter:string;firstRow:number;scrollTop:number;focusId?:string};
export type SummaryDestination={assetId:string;field?:string;metric?:string};
const pageSize=6;

export default function PartnerSummary({groups,totals,targets,busy,initialView,onJump}:{
  groups:StatusGroup[];totals:StatusTotal[];targets?:Map<ReportRow,SummaryDestination>;
  busy?:boolean;initialView?:SummaryView;onJump?:(destination:SummaryDestination,view:SummaryView)=>void;
}) {
  const [section,setSection]=useState(initialView?.section ?? '');
  const [filter,setFilter]=useState(initialView?.filter ?? '');
  const [offset,setOffset]=useState(initialView?.firstRow ?? 0);
  const selected=groups.find(group=>group.label===section);
  const matches=selected?.rows.filter(row=>String(row.Asset).toLowerCase().includes(filter.trim().toLowerCase())) ?? [];
  const start=Math.min(offset,Math.max(0,Math.floor((matches.length-1)/pageSize)*pageSize));
  const search=useRef<HTMLInputElement>(null);
  const returning=useRef<HTMLButtonElement>(null);
  const last=useRef(section);
  useEffect(()=>{
    if(section) (returning.current ?? search.current)?.focus();
    else if(last.current) returning.current?.focus();
    last.current=section;
  },[section]);
  const sections=[...new Set(groups.map(group=>group.section ?? 'Status'))];
  const premiumsOverlap=totals.filter(total=>total.label.endsWith('premiums per month')).length>1;
  return <div className={styles.summary}>
    {selected ? <>
      <div className={styles.toolbar}>
        <button type="button" disabled={busy} onClick={()=>setSection('')}>‹ Back</button>
        <strong>{selected.label} · {selected.rows.length}</strong>
        <input ref={search} type="search" placeholder="Search assets" aria-label="Search assets" value={filter}
          onChange={event=>{setFilter(event.target.value);setOffset(0);}}/>
      </div>
      <div className={styles.list}>
        {matches.slice(start,start+pageSize).map((row,index)=>{
          const target=targets?.get(row);
          const title=String(row.Asset);
          return <button key={target?.assetId ?? index} type="button" title={title}
            ref={target && initialView?.focusId===target.assetId ? returning : undefined}
            disabled={!target || !onJump || busy} onClick={()=>target && onJump?.({
              ...target,field:selected.field ?? target.field,
            },{section,filter,firstRow:start,scrollTop:0,focusId:target.assetId})}>
            <span>{title}</span>{target && onJump && <span aria-hidden="true">›</span>}
          </button>;
        })}
        {!matches.length && <p role="status">No matching assets.</p>}
      </div>
      {matches.length>pageSize && <div className={styles.toolbar}>
        <button type="button" disabled={!start} onClick={()=>setOffset(start-pageSize)}>Previous</button>
        <span aria-live="polite">{start+1}–{Math.min(matches.length,start+pageSize)} of {matches.length}</span>
        <button type="button" disabled={start+pageSize>=matches.length} onClick={()=>setOffset(start+pageSize)}>Next</button>
      </div>}
    </> : <div className={styles.panels}>
      {sections.map(heading=><div className={styles.scroller} key={heading}>
      <table><thead><tr><th scope="col">{heading}</th><th scope="col">Assets</th></tr></thead>
        <tbody>{groups.filter(group=>(group.section ?? 'Status')===heading).map(({label,rows})=><tr key={label}>
          <th scope="row">{label}</th><td>{rows.length ?
            <button type="button" ref={last.current===label ? returning : undefined}
              aria-label={label+', '+rows.length+(rows.length===1?' asset':' assets')} disabled={busy}
              onClick={()=>{setSection(label);setFilter('');setOffset(0);}}>
              {rows.length} <span aria-hidden="true">›</span>
            </button> : 0}</td>
        </tr>)}</tbody>
      </table>
      </div>)}
      {!!totals.length && <aside className={styles.figures} aria-label="Key figures">
        <dl>{totals.map(({label,value,note})=><div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
          {note && <dd className={styles.note}>{note}</dd>}
        </div>)}</dl>
        {premiumsOverlap && <p className={styles.note}>Premiums can overlap. Each level is shown separately.</p>}
      </aside>}
    </div>}
  </div>;
}
