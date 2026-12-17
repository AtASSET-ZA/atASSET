import {dealerPresentation} from './dealer-summary';
import {accountingSummaryStatus,accountingAssetCounts} from './accounting-summary';
import {premiumTotals} from './insurance-summary';
import {savedDetail} from './asset-display-details';
import {rowTarget,targetRow} from './summary-target';
import {canView,type PermissionSelection} from './asset-permissions';
import {financeSections,financeColumns,financeAmount,financeCardMoney} from './finance-summary';
import {licenceSections,licenceColumns,licenceHighlights,licenceTables} from './licence-summary';
import {paperworkDate} from './paperwork-date';
import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

type RecordAudience = 'Insurer' | 'Accountant';
const recordColumns = {
  Insurer: ['Asset','Reference','Status','Insurer','Policy','Insured amount','Renewal','Confirmed cover','Cover terms','Usual location','Outstanding claims'],
  Accountant: ['Asset','Reference','Holding','Treatment','Book status','Book date','Carrying amount','VAT basis','Depreciation','Disposal date'],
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

export function recordSummaryRows(audience:RecordAudience,metrics:ReportRow[],assets:ReportRow[],selection?:PermissionSelection,
    date?:string,scopes?:Array<PermissionSelection|undefined>,owner=false):ReportRow[] {
  const visibleAt=(index:number,key:string)=>canView(scopes ? scopes[index] : selection,key);
  const reference=(index:number)=>{
    const row=assets[index];
    const ref=audience==='Accountant' && visibleAt(index,'purchase') && savedDetail(row['Accounting reference']);
    const serial=visibleAt(index,'identity') && (savedDetail(row['Serial / VIN']) || savedDetail(row.Registration));
    return ref || serial || '';
  };
  const dateCell=(value:unknown)=>value == null || value==='—' ? '—' : paperworkDate(value);
  const rows = metrics.map((row):ReportRow=>{
    if (!row.Action) return {Section:'Overview',Metric:row.Metric,Result:row.Count,...(row.Coverage ? {Coverage:row.Coverage} : {})};
    const target=rowTarget(row);
    const ref=target && reference(target.index);
    return targetRow({Section:'Items to review',Asset:row.Asset,...(ref ? {Reference:ref} : {}),Action:row.Action,Date:dateCell(row.Date)},target);
  });
  const showHolding=audience==='Accountant' && date && metrics.some(m=>m.Metric==='Active at reporting date');
  const cell=(row:ReportRow,key:string)=>row[key] ?? '—';
  if (audience==='Insurer') rows.push(...premiumTotals(metrics,assets,i=>visibleAt(i,'premiums')));
  for (const [index,row] of assets.entries()) {
    const visible=(key:string)=>visibleAt(index,key);
    const entry:ReportRow={Section:'Asset list',Asset:row.Asset};
    if (audience==='Insurer') {
      const ref=reference(index);
      if (ref) entry.Reference=ref;
      if (visible('policy')) {
        entry.Status=row.Status;
        entry.Insurer=cell(row,'Insurer');
        entry.Policy=cell(row,'Policy');
        entry['Confirmed cover']=cell(row,'Confirmed cover type');
        if (visible('insured')) entry['Cover terms']=Object.entries(row).filter(([k])=>k.startsWith('Cover terms · '))
          .map(([k,v])=>k.slice('Cover terms · '.length)+' · '+v).join(' | ') || '—';
      }
      if (visible('insured')) entry['Insured amount']=insuredAmount(row);
      if ((owner || visible('claims')) && Object.hasOwn(row,'Outstanding claims')) entry['Outstanding claims']=row['Outstanding claims'];
      if (visible('location')) entry['Usual location']=cell(row,'Usual location');
      if (visible('policy')) entry.Renewal=dateCell(row.Renewal);
    } else {
      const ref=reference(index);
      if(ref) entry.Reference=ref;
      if (showHolding && date && visible('purchase') && visible('disposal')) {
        const split=accountingAssetCounts([row],date);
        if(split)entry.Holding=split.active ? 'Active at reporting date' : split.disposed ? 'Disposed by reporting date' : 'After reporting date';
      }
      if (visible('disposal') && row['Disposal status']==='Disposed') {
        entry['Accounting status']=row['Write-off']==='Yes'?'Written off':'Disposed';
      } else if (visible('books')) {
        const applies=row['Does depreciation apply?'];
        const finished=row['Fully depreciated?'];
        entry['Accounting status']=applies==='Yes' && finished==='Yes'?'Fully depreciated'
          :applies==='Yes' && finished==='No'?'Being depreciated'
          :applies==='Not started yet'?'Not started yet'
          :applies==='No' || (visible('classification') && ['Inventory','Expensed'].includes(String(row['Accounting treatment'])))?'Not applicable':'Unknown';
      }
      if (visible('classification')) entry.Treatment=cell(row,'Accounting treatment');
      if (visible('books')) {
        const status=accountingSummaryStatus(row,date || String(row['Reporting date'] || row['Book figure date'] || ''));
        if (status.label) entry['Book status']=status.label+(status.draft && status.label!=='Draft' ? ' · Draft available' : '');
        entry['Book date']=dateCell(status.day ?? (!Object.hasOwn(row,'Carrying amount') ? row['Book figure date'] : undefined));
        entry['Carrying amount']=status.carrying ?? '—';
        entry['VAT basis']=status.basis || '—';
        if (status.accumulated!=null) {
          const amount=financeAmount(status.accumulated);
          entry.Depreciation=amount===null ? '—' : financeCardMoney(amount,'',false).value+' · '+(status.accumulatedBasis || 'VAT basis unknown');
        }
      }
      if (visible('disposal')) entry['Disposal date']=dateCell(row['Disposal date']);
    }
    const metric=entry.Status==='Not insured' ? 'Not insured'
      : String(entry['Book status']).startsWith('Confirmed') ? 'Confirmed book values' : undefined;
    rows.push(targetRow(entry,{index,metric}));
  }
  return rows;
}

export function partnerSummary(audience:Audience,rows:ReportRow[]) {
  // The preview and PDF use fixed column order, restricted to shared columns.
  const columns=(section:string,keys:string[])=> {
    const entries=rows.filter(row=>row.Section===section);
    return entries.length ? keys.filter(key=>entries.some(row=>Object.hasOwn(row,key))) : keys;
  };
  if (audience === 'Dealer') return dealerPresentation(rows);
  if (audience === 'Insurer' || audience === 'Accountant') {
    const insurance = audience === 'Insurer';
    const bySection = (name:string)=>rows.filter(row=>row.Section===name);
    const reviews=bySection('Items to review');
    const lifecycle=insurance ? [] : ['Active at reporting date','Disposed by reporting date','After reporting date']
      .flatMap(label=>{
        const row=rows.find(r=>r.Metric===label);
        return row && (Number(row.Result)>0 || label==='Active at reporting date') ? [{label,count:Number(row.Result)}] : [];
      });
    return {title:insurance ? 'Insurance summary' : 'Accounting summary',subtitle:insurance ? 'Cover and renewals within 60 days' : 'Treatment and net book value',
      empty:'No items to review.',
      highlights:[...(lifecycle.length ? lifecycle : [{label:'Assets',count:bySection('Asset list').length}]),...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:columns(name,name==='Asset list' ? recordColumns[audience] : name==='Items to review' ? ['Asset','Reference','Action','Date'] : financeColumns[name]),
        groups:[{title:name==='Overview'?'Breakdown':name==='Items to review'?'Items to review':'Assets',rows:bySection(name)}]}))};
  }
  if (audience === 'Financier') {
    const reviews=rows.filter(r=>r.Section==='Items to review');
    const financed=rows.find(r=>r.Metric==='Financed');
    const reminders=[
      ['Payments in 30 days','Payments due within 30 days'],
      ['Check balances','Balances requiring confirmation'],
    ].flatMap(([label,metric])=>{
      const count=Number(rows.find(r=>r.Metric===metric)?.Result);
      return count>0 ? [{label,count}] : [];
    });
    return {
      title:'Finance summary', subtitle:'Agreements and security',
      empty:'No finance items to review.',
      highlights:[financed ? {label:'Financed',count:Number(financed.Result)} : {label:'Assets',count:rows.filter(r=>r.Section==='Asset list').length},...reminders,
        ...(reviews.length ? [{label:'Items to review',count:reviews.length}] : [])],
      sections:[...financeSections.filter(name=>name!=='Items to review' || reviews.length>0).map(name=>({name,columns:columns(name,financeColumns[name]),groups:[{title:{Overview:'Finance breakdown','Items to review':'Items to review','Asset list':'Assets'}[name],
          rows:rows.filter(r=>r.Section===name)}]})),
        {name:'Asset details',columns:columns('Asset details',['Asset','Reference','Detail','Value']),groups:[{title:'Recorded details',rows:rows.filter(r=>r.Section==='Asset details')}]}],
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
