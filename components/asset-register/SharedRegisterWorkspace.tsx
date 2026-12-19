'use client';
import {shareVisitId} from '../../lib/share-visit-id';

import {useRouter} from 'next/navigation';
import { createContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import SharedRegisterGroupCard from './SharedRegisterGroupCard';
import type {SharedRegisterGroup} from '../../lib/shared-register-groups';
import AssetFilterDialog, { ActiveAssetFilters, replaceFilterGroup, type FilterGroup } from '../AssetFilterDialog';
import PartnerSummary from '../PartnerSummary';
import statusStyles from '../StatusSummary.module.css';
import RegisterAudienceReport, {AudiencePicker,type SummaryState} from '../RegisterAudienceReport';
import {SummaryJumpContext,type SummaryJump} from './SummaryJump';
import {isSharedSummaryAudience,summaryOptions,type SharedReportSource} from '../../lib/shared-summary-scope';
import { createPortal } from '../WebsitePortal';
import SummaryDialog from '../SummaryDialog';
import RegisterHeaderButton from './RegisterHeaderButton';
import SharedRegisterMessages from './SharedRegisterMessages';
import type { Audience } from '../../lib/register-paperwork';
import type { SharedRegisterMessage } from '../../lib/shared-register-messages';
import owner from '../../app/asset-register/page.module.css';
import overview from '../../app/asset-register/asset-register-overview.module.css';
import viewStyles from './OwnerViews.module.css';
import type {FinanceView} from '../../lib/finance-summary';
import ui from './SharedRegisterWorkspace.module.css';

export const SharedRegisterViewContext = createContext<FinanceView>('finance');

const specialistNames = {
  Insurer: 'Insurance', Accountant: 'Accounting', Financier: 'Finance', Dealer: 'Dealer',
};

export type WorkspaceAsset = {
  assetViewAvailable?: boolean;
  id: string;
  title: string;
  search?: string;
  year?: string;
  condition?: string;
  value?: number | null;
  group?: SharedRegisterGroup;
  card: ReactElement<{className?: string}>;
  shareControl?: ReactNode;
  licenceExportToken?: string;
  finance?:boolean;
  financeExportToken?:string;
  manage?: () => void;
};

const sortOptions = [{value:'shared', label:'Register order'}, {value:'az', label:'Asset name A–Z'}, {value:'za', label:'Asset name Z–A'}];
const plural = (count: number, noun: string) => count + ' ' + noun + (count === 1 ? '' : 's');

function Icon({kind}: {kind: 'messages' | 'assets' | 'next' | 'search'}) {
  return <svg aria-hidden="true" className={owner.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'assets' && <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>}
    {kind === 'messages' && <><path d="M5 6h14M5 12h9M5 18h6"/><circle cx="18" cy="17" r="2.5"/></>}
    {kind === 'next' && <path d="m9 6 6 6-6 6"/>}
    {kind === 'search' && <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>}
  </svg>;
}

export default function SharedRegisterWorkspace({businessName, assets, messages = [], report, reports=[], onRegisterViewChange, onJump, licensing=false, financing=false, readOwner, presented, guestReturnTo, openedLinks, live=false}: {
  businessName: string;
  assets: WorkspaceAsset[];
  messages?: SharedRegisterMessage[];
  report?: {audience: Audience; token: string; canDownload: boolean};
  reports?:SharedReportSource[];
  onRegisterViewChange?: (view: FinanceView) => void;
  onJump?:(request:SummaryJump)=>void;
  licensing?: boolean;
  financing?:boolean;
  readOwner?: string;
  presented?:string;
  guestReturnTo?:string;
  openedLinks?:string[];
  live?:boolean;
}) {
  const router=useRouter();
  useEffect(()=>{
    if(!live)return;
    const refresh=()=>{if(document.visibilityState==='visible')router.refresh();};
    const timer=window.setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[live,router]);
  const [removedIds,setRemovedIds]=useState<string[]>([]);
  const [acknowledged,setAcknowledged] = useState<Set<string>>(() => new Set());
  const [registerView, setRegisterView] = useState<FinanceView>('finance');
  const audiences = new Set((report ? [report] : reports).map(source => source.audience));
  const specialists = Object.entries(specialistNames)
    .filter(([key]) => [...audiences].some(audience => audience === key))
    .map(([, name]) => name);
  const specialist = specialists.length === 1 ? specialists[0] : 'Shared';
  const canSwitchView = onRegisterViewChange
    ? assets.some(asset => asset.assetViewAvailable)
    : specialists.length > 0;
  const [view, setView] = useState<'assets' | 'messages'>('assets');
  const [grouped, setGrouped] = useState(() => assets.some(a => a.group));
  const targetId = useRef<string | undefined>(undefined);
  function goToAssets(id?:string) {
    clearFilters();
    setQuery('');
    if (id) setGrouped(false);
    targetId.current = id;
    setView('assets');
  }
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState('shared');
  const [dialog, setDialog] = useState<'summary' | 'filters' | null>(null);
  const [summaryPage,setSummaryPage]=useState<'report'|'picker'|'assets'>('report');
  function backToPicker() {
    summaryState.current=undefined;
    setSummaryPage('picker');
  }
  const [summaryToken,setSummaryToken]=useState('');
  const summaryState=useRef<SummaryState | undefined>(undefined);
  const [jump,setJump]=useState<SummaryJump | null>(null);
  const sent=useRef<SummaryJump | null>(null);
  const pending=useRef<AbortController | null>(null);
  function close() {
    setDialog(null);setSummaryPage('report');setSummaryToken('');summaryState.current=undefined;
  }
  useEffect(()=>{
    if (jump && onJump && sent.current!==jump) {
      sent.current=jump;
      onJump(jump);
    }
  },[jump,onJump]);
  useEffect(()=>()=>pending.current?.abort(),[]);
  function jumpToAsset({assetId,field}:{assetId:string;field?:string}) {
    if (!visible.some(a=>a.id===assetId)) return;
    pending.current?.abort();
    const controller=new AbortController();
    pending.current=controller;
    const onReturn=()=>{
      if (controller.signal.aborted) return;
      controller.abort();
      setJump(null);
      setGrouped(grouped);
      setDialog('summary');
    };
    targetId.current=assetId;
    setDialog(null);setView('assets');setGrouped(false);
    setJump({assetId,field,onReturn,signal:controller.signal});
  }
  const groups: FilterGroup<string>[] = [];
  for (const [field, label] of [['year','Year'], ['condition','Condition']] as const) {
    const values = [...new Set(assets.map(asset => asset[field]).filter((v): v is string => Boolean(v)))].sort();
    if (values.length) groups.push({label, section:'details', options:values.map(v => ({value:field+'='+v,label:v}))});
  }
  const options = groups.flatMap(group => group.options);
  const licenceRegister = licensing || report?.audience === 'Licence renewal partner';
  const needles = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = assets.filter(asset => {
    const haystack = [asset.title,asset.search,asset.group?.name].join(' ').toLowerCase();
    const compact = haystack.replace(/[^a-z0-9]/g,'');
    return needles.every(term => {
      const compactTerm = licenceRegister ? term.replace(/[^a-z0-9]/g,'') : term;
      return haystack.includes(term) || (compactTerm.length > 1 && compact.includes(compactTerm));
    }) && selected.every(value =>
      value === 'year='+asset.year || value === 'condition='+asset.condition);
  });
  if (sort !== 'shared') visible.sort((a,b) => (sort === 'az' ? 1 : -1) * a.title.localeCompare(b.title));
  const simpleRows=dialog==='summary' && (summaryPage==='assets' || (!report && !reports.length)) ? visible.map(a=>({Asset:a.title,id:a.id})) : [];
  const choices=summaryOptions(report && isSharedSummaryAudience(report.audience) ? [{...report,audience:report.audience,
    ids:assets.map(a=>a.id),label:businessName}] : reports,new Set(visible.map(a=>a.id)));
  const chosen=choices.find(option=>option.key===summaryToken) ?? choices.find(option=>option.ids.length) ?? choices[0];
  const scopePicker=choices.length>1 && <label className={ui.sourcePicker}>Shared links
    <select value={chosen.key} onChange={e=>{summaryState.current=undefined;setSummaryToken(e.target.value);}}>
      {choices.map(choice=><option key={choice.key} value={choice.key}>{choice.label}</option>)}
    </select>
  </label>;
  const buckets = new Map<string, WorkspaceAsset[]>();
  const groupAssets = new Map<string, WorkspaceAsset[]>();
  for (const asset of assets) {
    if (!grouped || !asset.group) continue;
    const bucket = groupAssets.get(asset.group.key);
    if (bucket) bucket.push(asset); else groupAssets.set(asset.group.key,[asset]);
  }
  for (const asset of visible) {
    const key = grouped && asset.group ? 'group:'+asset.group.key : 'asset:'+asset.id;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(asset);
    else buckets.set(key,[asset]);
  }
  const assetIds = new Set(assets.map(asset => asset.id));
  const updates = messages.filter(m => !removedIds.includes(m.id) && (!m.assetId || assetIds.has(m.assetId))).sort((a,b) => b.date.localeCompare(a.date));
  const unreadIds = new Set(updates.filter(m => readOwner && m.unread && !acknowledged.has(m.id)).map(m => m.id));
  const messageStatus = unreadIds.size ? plural(unreadIds.size,'new update')
    : readOwner && updates.length ? 'Up to date' : plural(updates.length,'update');
  async function readMessage(id:string) {
    if (!readOwner || !unreadIds.has(id)) return;
    const response = await fetch('/api/received-register/read', {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({owner:readOwner,presented,ids:[id]})});
    if (!response.ok) throw new Error('Could not mark this update as read.');
    setAcknowledged(previous => new Set(previous).add(id));
    window.dispatchEvent(new Event('aim4price-notifications-updated'));
    router.refresh();
  }
  const title = businessName.trim() || 'Shared Assets';
  function clearFilters() { setSelected([]); setSort('shared'); }
  const sourceIds = JSON.stringify(openedLinks ?? []);
  const registerVisit = useRef('');
  useEffect(() => {
    if (!readOwner) return;
    // The landing component records the presented token itself.
    const sources = (JSON.parse(sourceIds) as string[]).filter(token=>token!==presented);
    const visit = registerVisit.current ||= shareVisitId();
    let stopped=false, started=false, attempts=0, timer:number|undefined;
    const mark = async () => {
      if (started || stopped || document.visibilityState !== 'visible') return;
      started=true;
      try {
        const response=await fetch('/api/received-register/read', {method:'POST',keepalive:true,
          headers:{'Content-Type':'application/json','x-share-visit':visit},
          body:JSON.stringify({owner:readOwner,presented,openedLinks:sources,ids:[]})});
        if (response.ok || response.status<500) return;
      } catch { /* Retry this same visit on transient failures. */ }
      if (stopped) return;
      started=false;
      if (++attempts<=3) timer=window.setTimeout(mark,1000*attempts);
    };
    void mark();
    window.addEventListener('focus',mark);
    document.addEventListener('visibilitychange',mark);
    return () => {stopped=true;window.clearTimeout(timer);window.removeEventListener('focus',mark);document.removeEventListener('visibilitychange',mark);};
  },[readOwner,presented,sourceIds]);
  return <div className={ui.workspace} data-shared-register-workspace>
    <header className={owner.registerHeader}>
    <div className={owner.registerTitleBlock+' '+owner.businessRegisterTitleBlock}><div className={owner.businessRegisterTitleCard}><h1>{title}</h1></div></div>
    <div className={owner.headerActions+' '+owner.sharedRegisterHeaderActions}>
      {canSwitchView && <label className={viewStyles.selector+' '+owner.registerViewControl+' '+ui.viewPicker}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
          <span>{registerView === 'asset' ? 'Asset' : specialist} view</span>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
          <select aria-label="Register view" value={registerView} onChange={event => {
            const next = event.target.value === 'asset' ? 'asset' : 'finance';
            setRegisterView(next);
            onRegisterViewChange?.(next);
            setView('assets');
          }}>
            <option value="finance">{specialist} view</option>
            <option value="asset">Asset view</option>
          </select>
        </label>}
        <div className={owner.assetFilterWrap}>
        <RegisterHeaderButton action="filters" onClick={() => setDialog('filters')}
          filterCount={selected.length + (sort === 'shared' ? 0 : 1)}
          aria-haspopup="dialog" aria-expanded={dialog === 'filters'} />
      </div>
    </div>
    </header>
    <div className={overview.viewSwitch+' '+ui.switcher} role="group" aria-label="Choose Asset Register view">
      {(['messages','assets'] as const).map(key => <button key={key} type="button" aria-pressed={view===key} data-unread={key === 'messages' && unreadIds.size > 0}
        className={overview.viewSwitchButton+' '+(view===key ? overview.viewSwitchButtonActive : '')} onClick={() => setView(key)}>
        <span className={overview.viewSwitchIcon}><Icon kind={key}/></span>
        <span className={overview.viewSwitchCopy}><strong>{key === 'assets' ? 'Assets' : 'Messages & Notes'}</strong>
          <small aria-live={key === 'messages' ? 'polite' : undefined}>{key === 'assets' ? plural(assets.length,'asset') : messageStatus}</small></span>
        <span className={overview.viewSwitchChevron}><Icon kind="next"/></span>
      </button>)}
    </div>
    {view === 'messages' ? <SharedRegisterMessages messages={updates} sender={title} unreadIds={unreadIds} onRead={readMessage} onGoToAssets={goToAssets}
      removal={readOwner ? {owner:readOwner,presented,onRemoved:id=>{setRemovedIds(previous=>[...previous,id]);router.refresh();}} : undefined}/> : <>
      <div className={owner.toolbar+' '+ui.toolbar}>
        <label className={owner.searchWrap}><Icon kind="search"/><input type="search" className={owner.searchInput} aria-label="Search shared assets"
          placeholder={licenceRegister ? 'Search by asset name or registration' : 'Search by asset, brand, model or serial number…'} value={query} onChange={event => setQuery(event.target.value)}/></label>
        <div className={owner.toolbarViewSwitch+' '+ui.layoutSwitch} role="group" aria-label="Asset list view">{(['Individual','Grouped'] as const).map(label =>
          <button type="button" key={label} aria-pressed={grouped===(label === 'Grouped')} onClick={() => setGrouped(label === 'Grouped')}>{label}</button>)}</div>
      </div>
      <ActiveAssetFilters selected={selected} sort={sort} options={options} sortOptions={sortOptions} onRemove={v => setSelected(current => current.filter(x => x!==v))} onResetSort={() => setSort('shared')} onClear={clearFilters}/>
      {jump && <button type="button" className={owner.secondaryButton+' '+ui.returnSummary} onClick={jump.onReturn}>Back to summary</button>}
      <SharedRegisterViewContext.Provider value={registerView}>
      <SummaryJumpContext.Provider value={onJump ? null : jump}>
      <div className={owner.assetList}>{Array.from(buckets, ([key, members]) => {
        if (!grouped || !members[0].group) return <div key={key} tabIndex={-1} ref={node=>{
          if (node && members[0].id === targetId.current) {
            targetId.current = undefined;
            node.focus({preventScroll:true});
            node.scrollIntoView({block:'center'});
          }
        }}>{members[0].card}</div>;
        if (sort === 'shared') members.sort((a,b) => Number(!!b.group?.primary)-Number(!!a.group?.primary) ||
          (a.group?.position ?? 0)-(b.group?.position ?? 0));
        const ids = new Set(members.map(a => a.id));
        const fullGroup = groupAssets.get(members[0].group.key)!;
        const licenceGroup = licenceRegister || fullGroup.some(asset => asset.licenceExportToken);
        const financeGroup = financing || report?.audience==='Financier' || fullGroup.some(asset=>asset.finance || asset.financeExportToken);
        return <SharedRegisterGroupCard key={key} members={members} finance={financeGroup} specialistGroup={licenceGroup || financeGroup ? fullGroup : undefined}
          guestReturnTo={guestReturnTo} messages={updates.filter(m => m.assetId && ids.has(m.assetId))}/>;
      })}
        {!visible.length && <p className={owner.emptyState}>No shared assets match your search or filters.</p>}
      </div>
      </SummaryJumpContext.Provider>
      </SharedRegisterViewContext.Provider>
    </>}
    {dialog && createPortal(dialog === 'filters'
      ? <AssetFilterDialog groups={groups} options={options} selected={selected} sort={sort} sortOptions={sortOptions} resultCount={visible.length}
          onGroupChange={(choices,value) => setSelected(current => replaceFilterGroup(current,choices,value))}
          onSortChange={value => {setSort(value);setView('assets');}} onClear={clearFilters} onClose={close}/>
      : summaryPage==='picker' ? <AudiencePicker mode="summary" onClose={close}
          shared={new Set(choices.map(choice=>choice.audience))} onInformation={close}
          onSelect={audience=>{
            if(audience==='Owner')return setSummaryPage('assets');
            const target=chosen?.audience===audience ? chosen : choices.find(choice=>choice.audience===audience);
            if(target){setSummaryToken(target.key);setSummaryPage('report');}
          }}/>
      : summaryPage==='report' && chosen ? <RegisterAudienceReport onBack={backToPicker} key={chosen.key} audience={chosen.audience} ids={chosen.ids}
          totalAssets={chosen.totalAssets} token={chosen.token} sources={chosen.sources} canDownload={chosen.canDownload}
          scopePicker={scopePicker} onJump={jumpToAsset} initialState={summaryState.current}
          onStateChange={state=>{summaryState.current=state;}} mode="summary" onClose={close}/>
      : summaryPage==='report' && report ? <RegisterAudienceReport onBack={backToPicker} totalAssets={assets.length} ids={visible.map(a => a.id)} {...report}
          onJump={jumpToAsset} initialState={summaryState.current} onStateChange={state=>{summaryState.current=state;}}
          mode={dialog} onClose={close}/>
      : <SummaryDialog initialView={summaryState.current} className={statusStyles.frame} title="Assets" assetTitle={title+' · '+plural(visible.length,'asset')}
          closeLabel="Back to summary categories" onClose={backToPicker}>
          {!visible.length ? <p role="status">No shared assets match this selection.</p> :
            <PartnerSummary groups={[{label:'All assets',rows:simpleRows}]} totals={[]}
              targets={new Map(simpleRows.map(row=>[row,{assetId:row.id}]))} initialView={summaryState.current}
              onJump={(item,view)=>{summaryState.current={...view,date:''};jumpToAsset(item);}}/>}
        </SummaryDialog>, document.body)}
  </div>;
}
