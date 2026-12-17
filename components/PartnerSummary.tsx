'use client';

import { useDialogPageSize } from './asset-register/useDialogPageSize';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { summaryDisplayColumns, summaryDisplayLines } from '../lib/summary-display';
import type { partnerSummary } from '../lib/partner-summary';
import type { ReportRow } from '../lib/register-audience-report';
import register from '../app/asset-register/page.module.css';
import styles from './LicenceSummary.module.css';
import actions from './SummaryActions.module.css';

export type SummaryView = {section:string;filter:string;firstRow:number;scrollTop:number};
export type SummaryDestination = {assetId:string;field?:string;metric?:string};

// Rows can belong to more than one count. Match only displayed facts or an
// authorised server target, never a title (several machines may share it).
function rowMetrics(row:ReportRow,target?:SummaryDestination) {
  const labels=[target?.metric];
  if (row.Section==='Asset list') {
    for (const key of ['Holding','Status','Licence status','Finance status']) {
      if(row[key])labels.push(String(row[key]));
    }
    if(row['Licence status'])labels.push('Status shared');
    if(row['Serial / VIN']==='Not available')labels.push('Identification missing');
    if(row.Condition==='Not available' || row.Year==='Not available')labels.push('Valuation inputs missing');
  }
  return labels;
}

function groupedReviews(rows:ReportRow[],targets:ReadonlyMap<ReportRow,SummaryDestination>){
  const groups=new Map<string|ReportRow,ReportRow[]>();
  for(const row of rows){
    const key=targets.get(row)?.assetId ?? row;
    const group=groups.get(key);
    if(group)group.push(row);
    else groups.set(key,[row]);
  }
  return [...groups.values()].flat();
}

export default function PartnerSummary({summary,targets,initialView,onJump,busy}:{
  summary:NonNullable<ReturnType<typeof partnerSummary>>;
  targets?:ReadonlyMap<ReportRow,SummaryDestination>;
  initialView?:SummaryView;
  onJump?:(destination:SummaryDestination,view:SummaryView)=>void;
  busy?:boolean;
}) {
  const [selected,setSelected] = useState(initialView?.section ?? 'Overview');
  const index = Math.max(0,summary.sections.findIndex(entry=>entry.name===selected));
  const {name:section,columns,groups} = summary.sections[index];
  const displayColumns=summaryDisplayColumns(summary.title,section,columns);
  const reviewsEnabled=['Finance summary','Insurance summary','Accounting summary'].includes(summary.title);
  const reviewIndex=summary.sections.findIndex(entry=>entry.name==='Items to review');
  const assetIndex=summary.sections.findIndex(entry=>entry.name==='Asset list');
  // Actions take precedence when a count also describes a set of assets.
  const metrics=new Map<string,number>();
  if (targets) for (const tab of [assetIndex,reviewIndex,...['Renewals','Maintenance','Logged problems'].map(name=>summary.sections.findIndex(entry=>entry.name===name))]) {
    if (tab<0) continue;
    for (const group of summary.sections[tab].groups) for (const row of group.rows) {
      for (const metric of rowMetrics(row,targets.get(row))) if (metric) metrics.set(metric,tab);
    }
  }
  const [requestedFilter,setFilter] = useState(initialView?.filter ?? '');
  // A successful edit can remove the last entry in a category, or the entire review tab.
  const filter=metrics.get(requestedFilter)===index ? requestedFilter : '';
  const tables=groups.map(group=>{
    const rows=filter ? group.rows.filter(row=>rowMetrics(row,targets?.get(row)).includes(filter)) : group.rows;
    return {...group,rows:section==='Items to review' && targets ? groupedReviews(rows,targets) : rows};
  }).filter(group=>!filter || group.rows.length);
  const reviewRows=reviewIndex<0 ? [] : summary.sections[reviewIndex].groups.flatMap(group=>group.rows);
  const reviewCount=targets && reviewRows.length && reviewRows.every(row=>targets.has(row))
    ? new Set(reviewRows.map(row=>targets.get(row)!.assetId)).size : 0;
  function overviewAction(label:string){
    if(!targets)return;
    const full=label==='Assets' || label==='Total assets' ? assetIndex : label==='Items to review' ? reviewIndex :
      summary.sections.findIndex(tab=>tab.name===label);
    if(full>=0)return ()=>selectTab(full);
    const metric=label==='Payments in 30 days' ? 'Payments due within 30 days' :
      label==='Check balances' ? 'Balances requiring confirmation' : label;
    const tab=metrics.get(metric);
    if(tab!==undefined)return ()=>selectTab(tab,metric);
  }
  const finance = summary.title==='Finance summary';
  const [firstRow,setFirstRow] = useState(initialView?.firstRow ?? 0);
  const layout=useDialogPageSize(finance,section==='Overview' ? 42 : 78,section==='Overview' ? 450 : 380,8);
  const total=tables[0]?.rows.length ?? 0;
  const pages=Math.max(1,Math.ceil(total/layout.size));
  const page=Math.min(Math.floor(firstRow/layout.size),pages-1);
  const first=page*layout.size;
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const body=useRef<HTMLElement|null>(null);
  const setContent=useCallback((node:HTMLDivElement|null)=>{
    body.current=node?.parentElement ?? null;
    layout.ref(node);
  },[layout.ref]);
  const restore=useRef(initialView);
  useEffect(()=>{
    const saved=restore.current;
    if (!saved || saved.section!==section || saved.filter!==filter) return;
    const frame=requestAnimationFrame(()=>{
      if (body.current) body.current.scrollTop=saved.scrollTop;
      restore.current=undefined;
    });
    return ()=>cancelAnimationFrame(frame);
  },[section,filter]);
  function selectTab(next:number,metric='') {
    restore.current=undefined;
    setSelected(summary.sections[next].name);
    setFilter(metric);
    setFirstRow(0);
    tabs.current[next]?.focus({preventScroll:true});
    if(body.current) body.current.scrollTop=0;
  }
  function navigate(event:KeyboardEvent<HTMLButtonElement>, index:number) {
    const end = summary.sections.length - 1;
    const next = {ArrowRight:(index + 1) % (end + 1), ArrowLeft:(index + end) % (end + 1), Home:0, End:end}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(next);
  }
  function rowAction(row:ReportRow) {
    if(section==='Overview')return overviewAction(String(row.Metric ?? row['Licence status']));
    const destination=targets?.get(row);
    if (!destination || !onJump) return;
    const field=filter==='Identification missing' ? 'Serial / VIN'
      : filter==='Valuation inputs missing' ? (row.Year==='Not available' ? 'Year' : 'Condition') : destination.field;
    return ()=>onJump({...destination,field},{section,filter,firstRow:first,scrollTop:body.current?.scrollTop ?? 0});
  }

  return <div ref={setContent} className={styles.content} data-finance={finance || undefined} data-specialist data-tabs={summary.sections.length}>
    <div className={register.summarySectionTabs+' '+styles.tabs} role="tablist" aria-label={summary.title+' sections'}>
      {summary.sections.map(({name},index) => <button type="button" key={name} role="tab" id={id+'-tab-'+index}
        ref={el => { tabs.current[index] = el; }} aria-controls={id+'-panel'} aria-selected={section === name}
        tabIndex={section === name ? 0 : -1} onClick={() => selectTab(index)} onKeyDown={e => navigate(e,index)}
        className={register.summarySectionTab+' '+(section === name ? register.summarySectionTabActive : '')}>{name}</button>)}
    </div>
    <div role="tabpanel" id={id+'-panel'} aria-labelledby={id+'-tab-'+index} className={styles.panel} tabIndex={0}>
      {section === 'Overview' && <dl className={styles.highlights}>{summary.highlights.map(({label,count})=>{
        const link=overviewAction(label);
        return <div key={label} className={link ? actions.tile : undefined}>
          <dt>{link ? <button type="button" className={actions.link} onClick={link} disabled={busy}>{label}</button> : label}</dt>
          <dd>{count}{label==='Items to review' && reviewCount>0 && reviewCount<count &&
            <small>across {reviewCount} {reviewCount===1 ? 'asset' : 'assets'}</small>}</dd>
        </div>;
      })}</dl>}
      {section==='Overview' && reviewsEnabled && reviewIndex<0 && <p className={styles.empty} role="status">
        No items to review in this selection.
      </p>}
      {tables.map(group => <section className={styles.group} key={group.title} data-grouped={section==='Asset list' || undefined}>
        <header><h3>{filter || group.title}</h3>
          {filter && <button className={actions.clear} type="button" onClick={()=>selectTab(index)}>{index===assetIndex ? 'Show all assets' : 'Show all items'}</button>}
          {section !== 'Overview' && <small>{group.rows.length} {(section === 'Items to review' || section === 'Asset details') ? (group.rows.length === 1 ? 'item' : 'items') : group.rows.length === 1 ? 'asset' : 'assets'}</small>}
        </header>
        {group.rows.length ? <table className={section === 'Overview' ? styles.counts : styles.details} aria-label={filter || group.title}>
          <thead><tr>{displayColumns.map(({label}) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{(finance ? group.rows.slice(first,first+layout.size) : group.rows).map((row,i) => {
            const activate=rowAction(row);
            const previous=section==='Items to review' && i>0 ? group.rows[(finance ? first : 0)+i-1] : undefined;
            const continued=previous && targets?.get(row)?.assetId && targets.get(previous)?.assetId===targets.get(row)?.assetId;
            return <tr key={i} data-continuation={continued || undefined} className={activate ? actions.row : undefined}>{displayColumns.map(({label,fields},j)=>{
              const [main,...others]=summaryDisplayLines(row,fields);
              const details=others.map((line,k)=><span className={actions.detail} key={k}>{line}</span>);
              if (j>0) return <td data-label={label} key={label}><div>{main}{details}</div></td>;
              return <th key={label} scope="row">{activate ?
                <button type="button" className={actions.link} disabled={busy} onClick={activate}
                  aria-label={row.Asset ? [row.Asset,row.Reference,row.Registration,row.Action ?? row.Detail].filter(Boolean).join(' · ') : undefined}>{main}</button>
                : main}{details}</th>;
            })}</tr>;
          })}</tbody>
        </table> : <p>No assets in this selection.</p>}
      </section>)}
      {finance && pages>1 && <nav aria-label="Summary pages" className={styles.paging}>
        <button type="button" className={register.secondaryButton} disabled={page===0} onClick={()=>{setFirstRow(first-layout.size);if(body.current)body.current.scrollTop=0;}}>Previous</button>
        <span aria-live="polite">{page+1} of {pages}</span>
        <button type="button" className={register.secondaryButton} disabled={page+1>=pages} onClick={()=>{setFirstRow(first+layout.size);if(body.current)body.current.scrollTop=0;}}>Next</button>
      </nav>}
      {!tables.length && <p className={styles.empty}>{summary.empty}</p>}
    </div>
  </div>;
}
