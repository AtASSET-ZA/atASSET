import {canView,type PermissionSelection} from './asset-permissions';
import {targetRow} from './summary-target';
import type {ReportRow} from './register-audience-report';

// Keep calculation metadata on the server, including when links are combined.
// The dealer can see an attachment without adding its value to the tractor twice.
const source = Symbol.for('atasset.dealerValueRegister');
type DealerRow = ReportRow & {[source]?:{register:string;included:boolean}};
export function markDealerRegister(row:ReportRow,register:string,included:boolean){
  Object.defineProperty(row,source,{value:{register,included}});
}
const excluded = Symbol.for('atasset.excludedFromDealerValue');
export function excludeDealerValue(row:ReportRow) {
  Object.defineProperty(row,excluded,{value:true});
}

const values=['Current value excl. VAT','Replacement value excl. VAT'];
const serviceStages=['Overdue','Due now','Upcoming'] as const;
const missing='Not available';

export function dealerSummaryRows(rows:DealerRow[],_date:string,selection?:PermissionSelection,
  scopes?:Array<PermissionSelection|undefined>):ReportRow[] {
  const overview:ReportRow[]=[];
  const assets:ReportRow[]=[];
  const maintenance:ReportRow[]=[];
  const problems:ReportRow[]=[];
  // Link boundaries and register boundaries are independent. Apply a register's
  // combined-only exclusion after collecting the full authorised selection.
  const combined=new Set(rows.map(row=>row[source]?.register).filter(Boolean)).size>1;
  const totals=values.map(()=>({amount:0,count:0}));
  let serviced=0, checked=0, identification=0, valuation=0;
  const metric=(Metric:string,Result:number|string,covered=rows.length)=>{
    overview.push({Section:'Overview',Metric,Result,...(covered<rows.length ? {Coverage:covered+' of '+rows.length+' assets included'} : {})});
  };
  metric('Assets',rows.length);
  for(const [index,row] of rows.entries()){
    const visible=(key:string)=>canView(scopes ? scopes[index] : selection,key);
    const identity:ReportRow={Asset:row.Asset};
    if(visible('identity') && row['Serial / VIN']!=null) identity['Serial / VIN']=row['Serial / VIN'];
    const asset:ReportRow={Section:'Asset list',...identity};
    const noId=identity['Serial / VIN']===missing;
    const needsValuation=row.Year===missing || (visible('usage') && row.Condition===missing);
    if(noId) identification++;
    if(needsValuation) valuation++;
    if(row.Year!=null) asset.Year=row.Year;
    if(visible('usage')) for(const key of ['Usage','Condition']) if(row[key]!=null) asset[key]=row[key];
    if(visible('values') && !Object.hasOwn(row,excluded) && !(combined && row[source]?.included===false)){
      values.forEach((key,i)=>{
        const value=row[key];
        if(value==null || value==='' || !Number.isFinite(Number(value))) return;
        totals[i].amount+=Number(value);
        totals[i].count++;
      });
    }
    if(visible('maintenance')){
      if(Object.hasOwn(row,'Maintenance due')){
        serviced++;
        const alerts=Number(row['Maintenance due']);
        asset['Service alerts']=alerts;
        if(alerts>0){
          const stages=serviceStages.filter(stage=>Number(row[stage])>0).map(stage=>stage+' · '+row[stage]);
          const service:ReportRow={Section:'Maintenance',...identity,Status:stages.join(' / ') || 'Due'};
          if(row['Maintenance records']) service.Schedule=row['Maintenance records'];
          maintenance.push(targetRow(service,{index,field:'Maintenance due',metric:'Assets with maintenance due'}));
        }
      }
      if(Object.hasOwn(row,'Unresolved problems')){
        checked++;
        const open=Number(row['Unresolved problems']);
        asset['Open problems']=open;
        if(open>0) problems.push(targetRow({Section:'Logged problems',...identity,'Open problems':open},
          {index,field:'Unresolved problems',metric:'Assets with unresolved problems'}));
      }
    }
    assets.push(targetRow(asset,{index,field:noId ? 'Serial / VIN' : row.Year===missing ? 'Year' : needsValuation ? 'Condition' : undefined}));
  }
  maintenance.sort((a,b)=>serviceStages.findIndex(stage=>String(a.Status).startsWith(stage))-
    serviceStages.findIndex(stage=>String(b.Status).startsWith(stage)));
  if(serviced)metric('Assets with maintenance due',maintenance.length,serviced);
  if(checked)metric('Assets with unresolved problems',problems.length,checked);
  if(identification)metric('Identification missing',identification);
  if(valuation)metric('Valuation inputs missing',valuation);
  totals.forEach(({amount,count},i)=>{
    if(count)metric(values[i],'R '+amount.toLocaleString('en-ZA',{maximumFractionDigits:2}),count);
  });
  return [...overview,...maintenance,...problems,...assets];
}

export function dealerPresentation(rows:ReportRow[]){
  const bySection=(section:string)=>rows.filter(row=>row.Section===section);
  const overview=bySection('Overview');
  const highlights=[{label:'Assets',count:bySection('Asset list').length}];
  const sections=[{name:'Overview',columns:['Metric','Result'],groups:[{title:'Breakdown',rows:overview}]}];
  function add(name:string,title:string,fields:string[],metric?:string){
    const entries=bySection(name);
    if(metric){
      if(!overview.some(row=>row.Metric===metric))return;
      highlights.push({label:name,count:entries.length});
    }
    sections.push({name,columns:fields.filter(key=>entries.some(row=>Object.hasOwn(row,key))),groups:[{title,rows:entries}]});
  }
  add('Maintenance','Service alerts',['Asset','Serial / VIN','Status','Schedule'],'Assets with maintenance due');
  add('Logged problems','Assets with open problems',['Asset','Serial / VIN','Open problems'],'Assets with unresolved problems');
  add('Asset list','Assets',['Asset','Serial / VIN','Year','Usage','Condition','Service alerts','Open problems']);
  return {title:'Dealer or Supplier summary',subtitle:'Asset condition and service records',highlights,sections,empty:'No outstanding items.'};
}
