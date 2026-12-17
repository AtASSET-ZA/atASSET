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
  const specialist=summary.title!=='Licence summary';
  const reviewIndex=summary.sections.findIndex(entry=>entry.name==='Items to review');
  const assetIndex=summary.sections.findIndex(entry=>entry.name==='Asset list');
  // Actions take precedence when a count also describes a set of assets.
  const metrics=new Map<string,number>();
  if (targets) for (const tab of [assetIndex,reviewIndex,summary.sections.findIndex(entry=>entry.name==='Renewals')]) {
    if (tab<0) continue;
    for (const group of summary.sections[tab].groups) for (const row of group.rows) {
      const metric=targets.get(row)?.metric;
      if (metric) metrics.set(metric,tab);
    }
  }
  const [requestedFilter,setFilter] = useState(initialView?.filter ?? '');
  // A successful edit can remove the last entry in a category, or the entire review tab.
  const filter=metrics.get(requestedFilter)===index ? requestedFilter : '';
  const tables=filter ? groups.map(group=>({...group,rows:group.rows.filter(row=>targets?.get(row)?.metric===filter)})).filter(group=>group.rows.length) : groups;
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
    const tab=metrics.get(String(row.Metric));
    if (section==='Overview' && tab!==undefined) return ()=>selectTab(tab,String(row.Metric));
    const destination=targets?.get(row);
    if (!destination || !onJump) return;
    return ()=>onJump(destination,{section,filter,firstRow:first,scrollTop:body.current?.scrollTop ?? 0});
  }

  return <div ref={setContent} className={styles.content} data-finance={finance || undefined} data-specialist={specialist || undefined} data-tabs={summary.sections.length}>
    <div className={register.summarySectionTabs+' '+styles.tabs} role="tablist" aria-label={summary.title+' sections'}>
      {summary.sections.map(({name},index) => <button type="button" key={name} role="tab" id={id+'-tab-'+index}
        ref={el => { tabs.current[index] = el; }} aria-controls={id+'-panel'} aria-selected={section === name}
        tabIndex={section === name ? 0 : -1} onClick={() => selectTab(index)} onKeyDown={e => navigate(e,index)}
        className={register.summarySectionTab+' '+(section === name ? register.summarySectionTabActive : '')}>{name}</button>)}
    </div>
    <div role="tabpanel" id={id+'-panel'} aria-labelledby={id+'-tab-'+index} className={styles.panel} tabIndex={0}>
      {section === 'Overview' && <dl className={styles.highlights}>{summary.highlights.map(({label,count})=>{
        const tab=label==='Items to review' ? reviewIndex : label==='Assets' ? assetIndex : metrics.get(label);
        const link=targets && tab!==undefined && tab>=0;
        return <div key={label} className={link ? actions.tile : undefined}>
          <dt>{link ? <button type="button" className={actions.link} onClick={()=>selectTab(tab,metrics.has(label) ? label : '')}>{label}</button> : label}</dt>
          <dd>{count}</dd>
        </div>;
      })}</dl>}
      {section==='Overview' && specialist && reviewIndex<0 && <p className={styles.empty} role="status">
        No items to review in the shared details.
      </p>}
      {tables.map(group => <section className={styles.group} key={group.title} data-grouped={specialist && section==='Asset list' || undefined}>
        <header><h3>{filter || group.title}</h3>
          {filter && <button className={actions.clear} type="button" onClick={()=>selectTab(index)}>{index===assetIndex ? 'Show all assets' : 'Show all items'}</button>}
          {section !== 'Overview' && <small>{group.rows.length} {(section === 'Items to review' || section === 'Asset details') ? (group.rows.length === 1 ? 'item' : 'items') : group.rows.length === 1 ? 'asset' : 'assets'}</small>}
        </header>
        {group.rows.length ? <table className={section === 'Overview' ? styles.counts : styles.details} aria-label={filter || group.title}>
          <thead><tr>{displayColumns.map(({label}) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{(finance ? group.rows.slice(first,first+layout.size) : group.rows).map((row,i) => {
            const activate=rowAction(row);
            return <tr key={i} className={activate ? actions.row : undefined}>{displayColumns.map(({label,fields},j)=>{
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
        <button type="button" className={register.secondaryButton} disabled={page===0} onClick={()=>setFirstRow(first-layout.size)}>Previous</button>
        <span aria-live="polite">{page+1} of {pages}</span>
        <button type="button" className={register.secondaryButton} disabled={page+1>=pages} onClick={()=>setFirstRow(first+layout.size)}>Next</button>
      </nav>}
      {!tables.length && <p className={styles.empty}>{summary.empty}</p>}
    </div>
  </div>;
}
