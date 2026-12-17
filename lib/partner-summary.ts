import {rowTarget,targetRow} from './summary-target';
import {canView,type PermissionSelection} from './asset-permissions';
import {financeSections,financeColumns,financeAmount,financeCardMoney} from './finance-summary';
import {licenceSections,licenceColumns,licenceHighlights,licenceTables} from './licence-summary';
import {paperworkDate} from './paperwork-date';
import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

type RecordAudience = 'Insurer' | 'Accountant';
const recordColumns = {
  Insurer: ['Asset','Status','Insurer','Policy','Insured amount','Renewal','Confirmed cover','Cover terms','Usual location','Outstanding claims'],
  Accountant: ['Asset','Treatment','Book date','Carrying amount','VAT basis','Disposal date'],
};
function insuredAmount(row:ReportRow) {
  const group=row['Sum insured as recorded']==='Group cover';
  const liability=!Object.hasOwn(row,'Sum insured as recorded') && Object.hasOwn(row,'Liability limit');
  const raw=row[liability ? 'Liability limit' : group ? 'This asset’s share' : 'Sum insured as recorded'];
  if (raw===undefined && !group) return '—';
  const amount=financeAmount(raw);
  if(amount===null) return group ? 'Group cover' : 'To confirm';
  const value=financeCardMoney(amount,'',false).value;
  if(liability) return 'Liability limit · '+value;
  const basis=row['Scheduled amount VAT basis'];
  const vat=basis==='Including VAT' ? 'Incl. VAT' : basis==='Excluding VAT' ? 'Excl. VAT' : basis==='No VAT' ? 'No VAT' : 'VAT to confirm';
  return (group ? 'Allocation · ' : '')+value+' · '+vat;
}

export function recordSummaryRows(audience:RecordAudience,metrics:ReportRow[],assets:ReportRow[],selection?:PermissionSelection):ReportRow[] {
  const dateCell=(value:unknown)=>value == null || value==='—' ? '—' : paperworkDate(value);
  const rows = metrics.map((row):ReportRow=>row.Action
    ? targetRow({Section:'Items to review',Asset:row.Asset,Action:row.Action,Date:dateCell(row.Date)},rowTarget(row))
    : {Section:'Overview',Metric:row.Metric,Result:row.Count});
  const cell=(row:ReportRow,key:string)=>row[key] ?? '—';
  const visible=(key:string)=>canView(selection,key);
  for (const [index,row] of assets.entries()) {
    const entry:ReportRow={Section:'Asset list',Asset:row.Asset};
    if (audience==='Insurer') {
      if (visible('policy')) {
        entry.Status=row.Status;
        entry.Insurer=cell(row,'Insurer');
        entry.Policy=cell(row,'Policy');
        entry['Confirmed cover']=cell(row,'Confirmed cover type');
        if (visible('insured')) entry['Cover terms']=Object.entries(row).filter(([k])=>k.startsWith('Cover terms · '))
          .map(([k,v])=>k.slice('Cover terms · '.length)+' · '+v).join(' | ') || '—';
      }
      if (visible('insured')) entry['Insured amount']=insuredAmount(row);
      if (visible('claims') && Object.hasOwn(row,'Outstanding claims')) entry['Outstanding claims']=row['Outstanding claims'];
      if (visible('location')) entry['Usual location']=cell(row,'Usual location');
      if (visible('policy')) entry.Renewal=dateCell(row.Renewal);
    } else {
      if (visible('classification')) entry.Treatment=row['Accounting treatment'];
      if (visible('books')) {
        entry['Book date']=dateCell(row['Book figure date']);
        entry['Carrying amount']=cell(row,'Carrying amount');
        entry['VAT basis']=cell(row,'Carrying amount VAT basis');
      }
      if (visible('disposal')) entry['Disposal date']=dateCell(row['Disposal date']);
    }
    rows.push(targetRow(entry,{index}));
  }
  return rows;
}

export function partnerSummary(audience:Audience,rows:ReportRow[]) {
  // The preview and PDF use fixed column order, restricted to shared columns.
  const columns=(section:string,keys:string[])=> {
    const entries=rows.filter(row=>row.Section===section);
    return entries.length ? keys.filter(key=>entries.some(row=>Object.hasOwn(row,key))) : keys;
  };
  if (audience === 'Insurer' || audience === 'Accountant') {
    const insurance = audience === 'Insurer';
    const bySection = (name:string)=>rows.filter(row=>row.Section===name);
    const reviews=bySection('Items to review');
    return {title:insurance ? 'Insurance summary' : 'Accounting summary',subtitle:insurance ? 'Cover and renewals within 60 days' : 'Treatment and net book value',
      empty:'No items to review.',
      highlights:[{label:'Assets',count:bySection('Asset list').length},...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:columns(name,name==='Asset list' ? recordColumns[audience] : financeColumns[name]),
        groups:[{title:name==='Overview'?'Breakdown':name==='Items to review'?'Items to review':'Assets',rows:bySection(name)}]}))};
  }
  if (audience === 'Financier') {
    const reviews=rows.filter(r=>r.Section==='Items to review');
    const financed=rows.find(r=>r.Metric==='Financed');
    return {
      title:'Finance summary', subtitle:'Agreements and security',
      empty:'No finance items to review.',
      highlights:[financed ? {label:'Financed',count:Number(financed.Result)} : {label:'Assets',count:rows.filter(r=>r.Section==='Asset list').length},
        ...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:[...financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:columns(name,financeColumns[name]),groups:[{title:{Overview:'Finance breakdown','Items to review':'Items to review','Asset list':'Assets'}[name],
          rows:rows.filter(r=>r.Section===name)}]})),
        {name:'Asset details',columns:['Asset','Detail','Value'],groups:[{title:'Recorded details',rows:rows.filter(r=>r.Section==='Asset details')}]}],
    };
  }
  if (audience === 'Licence renewal partner') {
    const status=rows.some(row=>row.Section==='Overview' && row['Licence status']!=='Total assets');
    return {
      title:'Licence summary',subtitle:status ? 'Registration, expiry dates and renewals' : 'Shared assets',empty:'No expired licences or upcoming renewals to follow up.',
      highlights:status ? licenceHighlights(rows) : [{label:'Assets',count:rows.filter(row=>row.Section==='Asset list').length}],
      sections:licenceSections.filter(name=>status || name!=='Renewals')
        .map(name=>({name,columns:columns(name,licenceColumns[name]),groups:licenceTables(rows,name)})),
    };
  }
  return null;
}
