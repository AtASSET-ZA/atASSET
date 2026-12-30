'use client';

import {RecordingProgress} from '../app/fuel/recording-fields';
import {downloadCanonicalReportFile,openCanonicalReportUrl} from '../lib/report-open';
import FilterFlow,{FilterQuestion} from './FilterFlow';
import ReportDownloadFlow,{type ReportSelection} from './ReportDownloadFlow';

type Asset = {id:string; title:string; meta?:string; serialNumber?:string};
type Result = {id:string; assetId:string};
type Props = {
  assets:Asset[];
  years:string[];
  current?:Result[];
  lockedAssetId?:string;
  workshop?:boolean;
  canIncludeCosts?:boolean;
  membership?:string;
  pdfOnly?:boolean;
  onClose:()=>void;
};

const work = [
  {value:'all',label:'All work'}, {value:'service',label:'Services'},
  {value:'checkup',label:'Checkups'}, {value:'repair',label:'Repairs'},
];
const status = [
  {value:'all',label:'All maintenance'}, {value:'upcoming',label:'Upcoming'}, {value:'done',label:'Completed'},
];
const months = Array.from({length:12},(_,i)=>({
  value:String(i+1), label:new Date(2000,i,1).toLocaleString('en-ZA',{month:'long'}),
}));

/** Freeze the displayed rows for a filtered export. The server reloads permissions and record data. */
export default function MaintenanceDownload({assets,years,current,lockedAssetId,workshop,canIncludeCosts,membership,pdfOnly,onClose}:Props) {
  async function download(format:ReportSelection['format'], selection?:ReportSelection) {
    const url = new URL(workshop?'/api/dealer/maintenance/report':'/api/maintenance/report',window.location.origin);
    const params = url.searchParams;
    params.set('format',format==='pdf'?'html':'xlsx');
    if(membership) params.set('desktopMembershipId',membership);
    const assetId = selection?.assetId ?? 'all';
    if(assetId!=='all') params.set('assetId',assetId);
    const scope = selection?.fields.status;
    params.set('scope',scope==='done'||scope==='upcoming'?scope:assetId==='all'?'total':'asset');
    if(selection) {
      if(selection.fields.work!=='all') params.set('work',selection.fields.work);
      if(selection.fields.costs==='yes' && canIncludeCosts) params.set('includeCosts','1');
      if(selection.year!=='all') {
        params.set('year',selection.year);
        if(selection.month!=='all') params.set('month',selection.month);
      }
    }
    let body:FormData|undefined;
    if(workshop || !selection) {
      body=new FormData();
      const ids = selection ? assets.filter(a=>assetId==='all'||assetId===a.id).map(a=>a.id)
        : current?.map(item=>item.assetId) ?? [];
      if(!ids.length) throw Error('No maintenance records available for this selection.');
      if(workshop) body.set('assets',JSON.stringify([...new Set(ids)]));
      if(!selection) body.set('records',JSON.stringify(current?.map(item=>item.id)));
    }
    if(format==='xlsx') await downloadCanonicalReportFile(url.toString(),document,body);
    else if(!openCanonicalReportUrl(url.toString(),undefined,body)) throw Error('Allow pop-ups to open your report.');
  }

  const year = new Date().getFullYear();
  const availableYears = [...new Set([...years,...Array.from({length:year-2000+3},(_,i)=>String(2000+i))])]
    .filter(y=>/^\d{4}$/.test(y)).sort().reverse().map(value=>({value,label:value}));
  return <ReportDownloadFlow title="Maintenance reports" scopeKind="maintenance" allLabel="All assets" assets={assets}
    pdfOnly={pdfOnly} lockedAssetId={lockedAssetId} downloadDisabled={!assets.length}
    currentResults={current && !lockedAssetId ? {
      description:current.length+' matching '+(current.length===1?'record':'records')+(workshop?' with report access':''),
      empty:!current.length,download:format=>download(format),
    }:undefined}
    fields={[{key:'status',label:'Status',initial:'all',options:status},{key:'work',label:'Work',initial:'all',options:work}]}
    onClose={onClose} onExit={onClose} onDownload={selection=>download(selection.format,selection)}
    renderTimeline={(selection,change,back,next,returning)=>{
      const field=(key:string)=>(value:string)=>change({...selection,fields:{...selection.fields,[key]:value}});
      const selected=assets.find(asset=>asset.id===selection.assetId);
      return <FilterFlow title={selected?.title || 'Maintenance report'} onExit={onClose}
        headerProgress={(index,count)=><RecordingProgress index={index} count={count}/>}
        initialStep={returning ? 2+Number(!!canIncludeCosts)+Number(selection.year!=='all') : 0}
        onBack={back} onClose={onClose} onApply={next} onClear={()=>{}} applyLabel="Next" advanceOnLastChoice>
        <FilterQuestion label="Which maintenance status?" presentation="cards" value={selection.fields.status}
          options={status} onChange={field('status')}/>
        <FilterQuestion label="Which work?" presentation="cards" value={selection.fields.work}
          options={work} onChange={field('work')}/>
        {canIncludeCosts && <FilterQuestion label="Include linked costs?" presentation="cards" value={selection.fields.costs||'no'}
          options={[{value:'no',label:'No'},{value:'yes',label:'Yes'}]} onChange={field('costs')}/>}
        <FilterQuestion label="Which year?" presentation="year" yearRange={[2000,2200]} value={selection.year}
          options={[{value:'all',label:'All years'},...availableYears]}
          onChange={value=>{
            change({...selection,year:value,month:value===selection.year?selection.month:'all'});
            if(value==='all') next();
          }}/>
        <FilterQuestion label="Which month?" presentation="month" year={selection.year} value={selection.month}
          options={[{value:'all',label:'All months'},...months]} onChange={month=>change({...selection,month})}/>
      </FilterFlow>;
    }}/>
}
