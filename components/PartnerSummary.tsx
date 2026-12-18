'use client';

import {createContext,useContext,useEffect,useRef,useState} from 'react';
import type {typeTable} from '../lib/asset-type-values';
import {informationPairs} from '../lib/status-summary';
import type {StatusGroup,StatusTotal} from '../lib/status-summary';
import type {ReportRow} from '../lib/register-audience-report';
import styles from './StatusSummary.module.css';

export type SummaryView={section:string;filter:string;firstRow:number;scrollTop:number;focusId?:string};
export type SummaryDestination={assetId:string;field?:string;metric?:string};
const pageSize=6;

function Figure({total,compact,finance}:{total:StatusTotal;compact:boolean;finance:boolean}) {
  const [coverage,detail]=total.note?.split(' · ') ?? [];
  const facility=detail?.match(/^(\d+) of (\d+) facilities$/);
  const missing=facility ? Number(facility[2])-Number(facility[1]) : 0;
  const explanation=detail==='Facilities counted once' ? 'Shared facilities are counted once.'
    : facility && missing ? missing+(missing===1?' shared facility':' shared facilities')+' excluded from this total.' : undefined;
  const label=total.label.replace(/^(.+) premiums per month$/,(_,level)=>'Monthly '+level.toLowerCase()+' premiums')
    .replace(' · Excluding VAT',' excl. VAT').replace(' · Including VAT',' incl. VAT');
  const note=compact ? total.note?.replace(' counted assets',' assets').replace(' eligible assets assessed',' assessed')
    .replace(' assets included',' assets').replace(' whole ',' ')
    : finance && explanation && (!facility || facility[1]==='0') ? coverage : total.note;
  const value=compact ? total.value.replace(/,00$/,'') :
    /^R[\d\s]+$/.test(total.value) ? total.value+',00' : total.value;
  return <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
    {note && <dd className={styles.note}>{note}</dd>}
    {explanation && <dd className={styles.explanation}>{explanation}</dd>}
  </div>;
}

export function useSummaryNavigation(initial?:SummaryView) {
  const [section,setSection]=useState(initial?.section ?? '');
  const [filter,setFilter]=useState(initial?.filter ?? '');
  const [offset,setOffset]=useState(initial?.firstRow ?? 0);
  const search=useRef<HTMLInputElement>(null);
  function open(label:string) {
    setSection(label);setFilter('');setOffset(0);
  }
  return {section,open,filter,setFilter,offset,setOffset,search};
}
export const SummaryNavigation=createContext<ReturnType<typeof useSummaryNavigation>|null>(null);

export function SummarySearch() {
  const {filter,setFilter,setOffset,search}=useContext(SummaryNavigation)!;
  return <label className={styles.search}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>
    </svg>
    <input ref={search} type="search" placeholder="Search assets" aria-label="Search assets" value={filter}
      onChange={event=>{setFilter(event.target.value);setOffset(0);}}/>
  </label>;
}

function assetTitle(row:ReportRow) {
  const title=String(row.Asset);
  return title.replace(/^Year Unknown\s+/i,'') || title;
}

export default function PartnerSummary({groups,totals,breakdown,targets,busy,initialView,onJump,ownerLayout,variant}:{
  breakdown?:ReturnType<typeof typeTable> & {sale:string;assessed:string};
  ownerLayout?:boolean;variant?:string;
  groups:StatusGroup[];totals:StatusTotal[];targets?:Map<ReportRow,SummaryDestination>;
  busy?:boolean;initialView?:SummaryView;onJump?:(destination:SummaryDestination,view:SummaryView)=>void;
}) {
  const standalone=useSummaryNavigation(initialView);
  const {section,open,filter,offset,setOffset,search}=useContext(SummaryNavigation) ?? standalone;
  const selected=groups.find(group=>group.label===section);
  const matches=selected?.rows.filter(row=>assetTitle(row).toLowerCase().includes(filter.trim().toLowerCase())) ?? [];
  const start=Math.min(offset,Math.max(0,Math.floor((matches.length-1)/pageSize)*pageSize));
  const returning=useRef<HTMLButtonElement>(null);
  const last=useRef(section);
  useEffect(()=>{
    if(section) (returning.current ?? search.current)?.focus();
    else if(last.current) returning.current?.focus();
    last.current=section;
  },[section]);
  const expiries=groups.filter(group=>group.section==='Upcoming expiries');
  const upcoming=expiries.reduce((sum,group)=>sum+group.rows.length,0);
  const tables=groups.filter(group=>group.section!=='Upcoming expiries');
  const sections=[...new Set(tables.map(group=>group.section ?? 'Status'))];
  const assessed=groups.find(group=>group.label==='Assessed assets');
  function count({label,rows}:StatusGroup,caption?:string) {
    return rows.length ? <button type="button" ref={last.current===label ? returning : undefined}
      aria-label={caption || label+', '+rows.length+(rows.length===1?' asset':' assets')} disabled={busy}
      onClick={()=>open(label)}>{caption || rows.length} <span aria-hidden="true">›</span></button>
      : <span className={styles.zero}>{caption || 0}</span>;
  }
  function valueRow(row:ReturnType<typeof typeTable>['total']) {
    const group=groups.find(item=>item.label===row.label)!;
    return <tr key={row.label}>
      <th scope="row">{row===breakdown?.total?'Total':row.label}</th><td>{count(group)}</td>
      {[row.current,row.replacement].map(({text,coverage},index)=>
        <td key={index}>{text}{coverage && <small>{coverage}</small>}</td>)}
      <td>{row.share}</td>
    </tr>;
  }
  const [all,...statuses]=tables;
  function percentage(group:StatusGroup) {
    return all.rows.length ? (group.rows.length/all.rows.length).toLocaleString('en-ZA',{style:'percent',maximumFractionDigits:1}) : '—';
  }
  function ownerTable() {
    const info=variant==='Information';
    const heading=variant==='Owner'?'Asset type':'Status';
    const headings=info?['Information','Recorded','Missing','% recorded']:[heading,'Assets','% of assets'];
    const byLabel=new Map(statuses.map(group=>[group.label,group]));
    const automatic=byLabel.get('Valued by atASSET');
    const manual=byLabel.get('Manually valued');
    return <>
      <div className={styles.scroller+' '+styles.typeTable} tabIndex={0} role="region" aria-label={info?'Asset information':'Assets by '+heading.toLowerCase()}>
        <table>
          <thead><tr>{headings.map(text=><th key={text} scope="col">{text}</th>)}</tr></thead>
          <tbody>{info ? informationPairs.map(([title,yes,no])=>{
            const present=byLabel.get(yes),missing=byLabel.get(no);
            return present && missing && <tr key={title}><th scope="row">{title}</th>
              <td>{count(present)}</td><td>{count(missing)}</td><td>{percentage(present)}</td></tr>;
          }) : statuses.map(group=><tr key={group.label}><th scope="row">{group.label}</th>
            <td>{count(group)}</td><td>{percentage(group)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">Total{info?' assets':''}</th>
            <td>{count(all)}</td>{info?<td colSpan={2}/>:<td>{percentage(all)}</td>}
          </tr></tfoot>
        </table>
      </div>
      {automatic && manual && <div className={styles.sources}>
        <span>Valued by atASSET {count(automatic)}</span><span>Manually valued {count(manual)}</span>
      </div>}
      {!!totals.length && <dl className={styles.ownerAmounts} aria-label="Key figures">
        {totals.map(total=><Figure key={total.label} total={total} compact={variant==='Insurer'} finance={variant==='Financier'}/>)}
      </dl>}
      {!!expiries.length && <div className={styles.sources}>
        {expiries.map(group=><span key={group.label}>{group.label} {count(group)}</span>)}
      </div>}
    </>;
  }
  return <div className={styles.summary}>
    {selected ? <>
      <div className={styles.list}>
        <div className={styles.listHeader}>
          <strong>{selected.label}</strong>
          <span aria-live="polite">{matches.length ? (start+1)+'–'+Math.min(matches.length,start+pageSize)+' of '+matches.length : '0 assets'}</span>
          {matches.length>pageSize && <>
            <button type="button" aria-label="Previous page" disabled={!start} onClick={()=>setOffset(start-pageSize)}>‹</button>
            <button type="button" aria-label="Next page" disabled={start+pageSize>=matches.length} onClick={()=>setOffset(start+pageSize)}>›</button>
          </>}
        </div>
        {matches.slice(start,start+pageSize).map((row,index)=>{
          const target=targets?.get(row);
          const title=assetTitle(row);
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
    </> : breakdown ? <>
      <div className={styles.scroller+' '+styles.typeTable} tabIndex={0} role="region" aria-label="Values by asset type">
        <table>
          <thead><tr>{['Asset type','Assets','Current value','Replacement value','% of current value'].map(label=>
            <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{breakdown.rows.map(valueRow)}</tbody>
          <tfoot>{valueRow(breakdown.total)}</tfoot>
        </table>
      </div>
      <div className={styles.salePrice}><strong>Realistic selling price</strong>
        {assessed && breakdown.assessed && count(assessed,breakdown.assessed)}<strong>{breakdown.sale}</strong>
      </div>
    </> : ownerLayout && all ? ownerTable() : <div className={styles.panels} data-variant={variant}>
      {sections.map(heading=><div className={styles.scroller} key={heading}>
        <table><thead><tr><th scope="col">{heading}</th><th scope="col">Assets</th></tr></thead>
          <tbody>{tables.filter(group=>(group.section ?? 'Status')===heading).map(group=><tr key={group.label}>
            <th scope="row">{group.label}</th><td>{count(group)}</td>
          </tr>)}</tbody>
        </table>
      </div>)}
      {!!totals.length && <aside className={styles.figures} aria-label="Key figures">
        <dl>{totals.map(total=><Figure key={total.label} total={total}
          compact={variant==='Insurer' || variant==='Owner'} finance={variant==='Financier'}/>)}</dl>
      </aside>}
      {!!expiries.length && <aside className={styles.expiry} aria-label="Upcoming expiries">
        <h3>Upcoming expiries</h3>
        {expiries.map(group=><div key={group.label}><span>{group.label}</span>{count(group)}</div>)}
        <p><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/>
        </svg>{upcoming ? upcoming+(upcoming===1?' licence expires':' licences expire')+' in the next 60 days.'
          : 'No recorded expiries in the next 60 days.'}</p>
      </aside>}
    </div>}
  </div>;
}
