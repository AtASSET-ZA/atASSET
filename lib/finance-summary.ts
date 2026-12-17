import {facilityId,targetRow} from './summary-target';
import {canView, type PermissionSelection} from './asset-permissions';
import {amountIncludingVat,VAT_RATE} from './pricing-vat';
import {pledgeLabels} from './secured-facilities';
import {savedDetail} from './asset-display-details';
import { financeLabels, ownFinancePledge, pledgePurpose, pledgeQuestion } from './asset-finance-status';
import { paperworkDate as displayDate, reportDay } from './paperwork-date';
import type { ReportRow } from './register-audience-report';

export const financeSections = ['Overview','Items to review','Asset list'] as const;
export const financeColumns = {
  Overview:['Metric','Result'],
  'Items to review':['Asset','Reference','Action','Date'],
  'Asset list':['Asset','Finance status','Reference','Financier','Agreement','Shared facility','Balance excl. VAT','Statement date','Estimate excl. VAT','Next payment due'],
};
const financeRand = new Intl.NumberFormat('en-GB', {maximumFractionDigits:2});
function cardAmount(value:number) {
  return 'R '+financeRand.format(value).replaceAll(',', ' ');
}

const missing = 'Not available';
const valuationDateFormat = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});
const currency = new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2});
export type FinanceView = 'asset' | 'finance';
// Financier shares always have a finance summary. Offer the asset view when the
// projected record also contains asset details, valuations or shared photos.
export function hasSharedAssetView(facts:readonly [string,string|number][], hasIdentityOrPhotos:boolean) {
  return hasIdentityOrPhotos || facts.some(([key])=>
    ['Year','Registration','Serial / VIN','Engine number','Usage','Condition','Asset valuation excl. VAT',
      'Replacement price excl. VAT','Insurance status','Licence status'].includes(key) || key.startsWith('Insured for '));
}

export function financeCardMoney(amount:number,key:string,included:boolean) {
  const gross=key.endsWith('incl. VAT');
  const net=key.endsWith('excl. VAT') || key.startsWith('Shared facility balance');
  const value=gross && !included ? amount/(1+VAT_RATE) : net && included ? amountIncludingVat(amount) : amount;
  const basis=gross || net ? (included ? 'Incl. VAT' : 'Excl. VAT') : key.endsWith('(no VAT)') ? 'No VAT'
    : key.endsWith('(VAT basis to confirm)') ? 'VAT basis to confirm' : '';
  return {value:cardAmount(value),basis};
}
function monetaryField(field:string) {
  return field.startsWith('Insured for (') || /(?:incl|excl)\. VAT$|amount as stated \(R\)$|^Settlement quote amount$|^Facility · /.test(field);
}
function financeDateValue(field:string,value:string|number) {
  if (field==='Valuation date' && typeof value==='string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))) {
    return valuationDateFormat.format(new Date(value));
  }
  return /date|as at|expiry|payment due/i.test(field) && reportDay(value)!==null ? displayDate(value) : value;
}
export function financeDisplayValue(field:string,value:string|number) {
  return monetaryField(field) && String(value).trim()!=='' && Number.isFinite(Number(value)) ? currency.format(Number(value)) : financeDateValue(field,value);
}
export type FacilityBalance = {id?:string; name:string; balance:number; date:string | null};

export function financeAmount(value:unknown):number|null {
  if ((typeof value!=='string' && typeof value!=='number') || String(value).trim()==='') return null;
  const amount=Number(value);
  return Number.isFinite(amount) && amount>=0 ? amount : null;
}

type FinanceGap = {field:string; prompt:string; caption:string};

/** Keep the asset valuation, individual debt and shared facility figures distinct. */
export function financeCardDetails(row:ReportRow, facilities:FacilityBalance[] = []) {
  const status=String(row.Status || 'Unknown');
  const grouped=row['Finance type']==='Shared facility';
  const balanceField='Outstanding balance excl. VAT';
  const settlementField='Confirmed settlement date';
  const settled=savedDetail(row[settlementField]);
  const balance=financeAmount(row[balanceField]);
  const balanceDate=savedDetail(row['Balance as at']);
  const statusLabel=status==='Unknown' ? 'Finance status to confirm' : status;
  const summary=[statusLabel,
    savedDetail(row.Financier),savedDetail(row['Serial / VIN'])].filter(Boolean).join(' · ');
  let position='';
  let expandedSummary=statusLabel;
  let balanceAsAt='';
  let gap:FinanceGap|undefined;
  if (status==='Unknown') {
    gap={field:'Status',prompt:'Confirm finance status',caption:''};
  } else if (status==='Paid off') {
    if (settled) {
      const date=displayDate(settled);
      position='Paid off on '+date;
      expandedSummary+=' · '+date;
    } else gap={field:settlementField,prompt:'Add paid-off date',caption:'Paid-off date to confirm'};
  } else if (status==='Financed' && grouped) {
    const facility=facilities.length===1 ? facilities[0] : undefined;
    position=facility ? 'Shared facility balance '+cardAmount(facility.balance) : 'Shared facility';
    expandedSummary+=' · '+position;
    if (facility?.date) balanceAsAt=displayDate(facility.date);
  } else if (status==='Financed' && Object.hasOwn(row,balanceField)) {
    if (balance!==null) {
      const amount=cardAmount(balance);
      position='Outstanding balance · '+amount+' excl. VAT';
      expandedSummary+=' · '+amount+' outstanding excl. VAT';
      if (balanceDate) balanceAsAt=displayDate(balanceDate);
      if (!balanceDate) gap={field:'Balance as at',prompt:'Add statement date',caption:'Statement date to confirm'};
    } else gap={field:balanceField,prompt:'Add outstanding balance',caption:'Outstanding balance to confirm'};
  }
  if (!gap && (status==='Paid off' || status==='Financed')) {
    if (Object.hasOwn(row,'Financier') && !savedDetail(row.Financier)) gap={field:'Financier',prompt:'Add financier',caption:''};
    else if (Object.hasOwn(row,'Agreement') && !savedDetail(row.Agreement)) gap={field:'Agreement',prompt:'Add agreement reference',caption:''};
  }
  const ordered=['Asset valuation excl. VAT','Replacement price excl. VAT','Valuation date','Serial / VIN','Status','Financier','Agreement',settlementField,'Finance type',balanceField,'Balance as at',
    'Monthly instalment excl. VAT','Instalment excl. VAT','Payment frequency','Payment schedule','Next payment due',
    'Agreement start date','Agreement end date','Term in months','Original amount excl. VAT','Interest rate %','Balloon excl. VAT',
    'Settlement quote amount','Settlement quote expiry'];
  const essentials=new Set(['Make','Model','Year','Registration','Finance type','Pledged as security?','Replacement price excl. VAT','Financier','Agreement',...(status==='Paid off' ? [settlementField] : []),
    ...(status==='Financed' && !grouped ? [balanceField,'Balance as at'] : [])]);
  const facts:[string,string|number][]=[];
  const amounts:Record<string,number>={};
  for (const key of new Set([...ordered,...Object.keys(row)])) {
    // Previously saved finance snapshots can still contain accounting fields.
    if (['Acquisition method','Acquisition date','Purchase amount excl. VAT','Purchase amount incl. VAT'].includes(key)) continue;
    if (key==='Asset' || key==='Documents' || key.startsWith('Facility · ') || key.startsWith('Facility balance date · ')) continue;
    if (grouped && key==='Outstanding balance excl. VAT') continue;
    const cell=row[key];
    if (cell===undefined || (!['Status','Insurance status','Licence status'].includes(key) && !savedDetail(cell) && !essentials.has(key))) continue;
    const numeric=financeAmount(cell);
    if (numeric!==null && monetaryField(key)) amounts[key]=numeric;
    const value=numeric!==null && monetaryField(key) ? cardAmount(numeric) : financeDateValue(key,cell);
    facts.push([key,value]);
  }
  for (const facility of facilities) {
    const suffix=facilities.length===1 ? '' : ' · '+facility.name;
    amounts['Shared facility balance'+suffix]=facility.balance;
    facts.push(['Shared facility balance'+suffix,cardAmount(facility.balance)]);
    if (facility.date) facts.push(['Facility statement date'+suffix,displayDate(facility.date)]);
  }
  const classification=[savedDetail(row.Financier),savedDetail(row['Finance type'])].filter(Boolean).join(' · ');
  const headline = status==='Financed' && grouped && facilities.length===1 ? 'Shared facility balance'
    : status==='Financed' && !grouped && balance===null && Object.hasOwn(amounts,'Estimated balance excl. VAT') ? 'Estimated balance excl. VAT'
    : status==='Financed' && !grouped && Object.hasOwn(row,balanceField) ? balanceField : undefined;
  return {amounts,headline,classification,status:statusLabel,summary,pledge:pledgeCaption(row),position,expandedSummary,balanceAsAt,gap,facts};
}

function reportedPledgePurpose(row: ReportRow) {
  const purpose = savedDetail(row[pledgeQuestion]) || savedDetail(row['What is this asset pledged against?']) || savedDetail(row['What does it secure?']);
  return pledgePurpose(purpose, savedDetail(row['Which agreement does it secure?']));
}

export function financeSecuredPurpose(row:ReportRow) {
  const purpose=reportedPledgePurpose(row);
  const primary=purpose==='Another loan or facility' && savedDetail(row['Describe the facility'])
    || (purpose==='Unsure' ? '' : pledgeLabels[purpose] || purpose);
  const additional=Object.entries(row).filter(([key])=>/^Secured facility \d+$/.test(key))
    .map(([key,value])=>savedDetail(row[key+' · Description']) || savedDetail(value));
  return [...new Set([primary,...additional].filter(Boolean))].join(' · ') || 'To confirm';
}

export function pledgeFollowUp(row:ReportRow) {
  if (row.Status !== 'Paid off' || row['Pledged as security?'] !== 'Yes' || reportDay(row['Security release date']) !== null) return '';
  const ownFacility = reportedPledgePurpose(row) === ownFinancePledge || Object.entries(row).some(([key,value]) =>
    /^Secured facility \d+$/.test(key) && value === pledgeLabels[ownFinancePledge]);
  return ownFacility ? 'Awaiting security release' : '';
}

export function pledgeCaption(row:ReportRow, describePurpose=false) {
  if (row['Pledged as security?'] !== 'Yes') return '';
  const holder = savedDetail(row['Security holder']);
  const purpose = reportedPledgePurpose(row);
  const description = purpose === 'Another loan or facility' ? savedDetail(row['Describe the facility']) : '';
  const detail = description || (purpose === 'An overdraft' ? 'Overdraft' : purpose);
  const pledge = holder ? 'Pledged to '+holder : 'Pledged';
  const followUp = pledgeFollowUp(row);
  if (describePurpose && detail && !holder) {
    const subject = description || detail.toLowerCase();
    return ['Pledged for '+subject,followUp].filter(Boolean).join(' · ');
  }
  return [pledge,detail,followUp].filter(Boolean).join(' · ');
}

export type FinanceScope={selection?:PermissionSelection;showIndividualFigures:boolean};

export function financeSummaryRows(rows:ReportRow[],date:string,facilities:FacilityBalance[]=[],showIndividualFigures=true,
    selection?:PermissionSelection,scopes?:FinanceScope[]):ReportRow[] {
  const today=reportDay(date);
  if(today===null) throw Error('Invalid finance reporting date.');
  const details:ReportRow[]=[], facts:ReportRow[]=[];
  const followups:{day:number;row:ReportRow}[]=[];
  const counts=new Map<string,number>();
  const count=(label:string)=>counts.set(label,(counts.get(label) ?? 0)+1);
  const seen=new Set<string>();
  const uniqueFacilities=facilities.filter(f=>{
    if (!f.id) return true;
    if (seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });
  const facilityStatements=new Map(uniqueFacilities.flatMap(f=>f.id ? [[f.id,f] as const] : []));
  const facilityMembers=new Map<string,number>();
  const counted=new Set<string>();
  const totals=new Map<string,number>();
  const contributions=new Map<string,number>();
  function add(label:string,amount:number) {
    totals.set(label,(totals.get(label) ?? 0)+Math.round(amount*100));
    contributions.set(label,(contributions.get(label) ?? 0)+1);
  }
  let agreements=false, balances=false, recorded=0, earlierCents=0, earlier=0;
  const total='Total recorded debt excl. VAT';
  const individual='Recorded individual balances excl. VAT';
  const groupedDebt='Shared facility balances excl. VAT';
  const confirmation='Balances requiring confirmation';
  const recentSince=today-60*86400000;
  function debt(label:string,amount:number,statement:number|null) {
    add(label,amount);
    add(total,amount);
    if (statement===null || statement<recentSince) {
      earlier++;
      earlierCents+=Math.round(amount*100);
    }
  }
  for (const [index,row] of rows.entries()) {
    const scope=scopes?.[index] ?? {selection,showIndividualFigures};
    const showAgreement=canView(scope.selection,'agreement');
    const showBalance=canView(scope.selection,'balance');
    const figures=showBalance && scope.showIndividualFigures;
    agreements ||= showAgreement;
    balances ||= figures;
    const status=String(row.Status);
    const reference=canView(scope.selection,'identity') && (savedDetail(row['Serial / VIN']) || savedDetail(row.Registration));
    const identity:ReportRow=reference ? {Reference:reference} : {};
    // Unknown is counted by its follow-up below.
    if (showAgreement && row.Status && status!=='Unknown') count(status);
    const raw=row['Outstanding balance excl. VAT'];
    const active=showAgreement ? status==='Financed' : raw!==undefined;
    const grouped=row['Finance type']==='Shared facility' || raw==='Shared facility';
    const facility=facilityId(row);
    if (facility && showAgreement) facilityMembers.set(facility,(facilityMembers.get(facility) ?? 0)+1);
    const facilityName=showAgreement && facility && facilityStatements.get(facility)?.name;
    // A facility may arrive through different links. One link can share its
    // dates while another shares only the balance. Count each fact separately.
    function once(key:string) {
      if(!facility) return true;
      const id=facility+'|'+key;
      if(counted.has(id)) return false;
      counted.add(id);
      return true;
    }
    const statement=reportDay(row['Balance as at']);
    const balance=active && !grouped && figures && (statement===null || statement<=today) ? financeAmount(raw) : null;
    const estimate=active && !grouped && figures && showAgreement ? financeAmount(row['Estimated balance excl. VAT']) : null;
    if (balance!==null) {debt(individual,balance,statement);recorded++;}
    if (estimate!==null) add('Estimated balances excl. VAT (separate)',estimate);
    for (const [field,value] of Object.entries(row)) {
      if (field==='Asset' || value===missing || value==='') continue;
      if (field==='Outstanding balance excl. VAT' && balance===null) continue;
      facts.push(targetRow({Section:'Asset details',Asset:row.Asset,...identity,Detail:field,Value:financeDisplayValue(field,value)},{index}));
    }
    const agreement=active || status==='Paid off';
    details.push(targetRow({Section:'Asset list',Asset:row.Asset,...identity,
      ...(showAgreement ? {'Finance status':status,Financier:agreement ? row.Financier ?? missing : '—',
        Agreement:agreement ? row.Agreement ?? missing : '—'} : {}),
      ...(facilityName && facilityName!==row.Agreement ? {'Shared facility':facilityName} : {}),
      ...(showBalance ? {'Balance excl. VAT':!active ? '—' : grouped ? 'Shared facility'
        : !figures ? 'Not shared' : balance!==null ? currency.format(balance) : missing} : {}),
      ...(balance!==null ? {'Statement date':statement===null ? 'To confirm' : displayDate(row['Balance as at'])} : {}),
      ...(estimate!==null ? {'Estimate excl. VAT':currency.format(estimate)+' · '+displayDate(row['Estimate as at'] ?? date)} : {}),
      ...(showAgreement && active && reportDay(row['Next payment due'])!==null ? {'Next payment due':displayDate(row['Next payment due'])} : {})
    },{index,metric:row['Pledged as security?']==='Yes' ? 'Assets pledged as security' : undefined}));
    function follow(action:string,field:string,metric:string,when?:string|number) {
      if (!once(metric)) return;
      count(metric);
      const day=reportDay(when);
      followups.push({day:day ?? Infinity,row:targetRow({Section:'Items to review',Asset:row.Asset,...identity,Action:action,
        Date:day===null ? '—' : displayDate(when)},{index,field,metric})});
    }
    if (canView(scope.selection,'security') && row['Pledged as security?']==='Yes') {
      count('Assets pledged as security');
      const securityAction=pledgeFollowUp(row);
      if(securityAction) follow(securityAction,'Security release date','Security releases to check');
    }
    if (showAgreement && status==='Unknown') follow('Confirm finance status','Status',status);
    if (!active) continue;
    if (figures && !grouped && raw!==undefined) {
      if (balance===null) follow('Confirm outstanding balance','Outstanding balance excl. VAT',confirmation);
      else if (statement===null) follow('Add statement date','Balance as at',confirmation);
      else if (statement<recentSince) follow('Review earlier balance','Balance as at',confirmation,row['Balance as at']);
    } else if (showBalance && grouped) {
      const facilityStatement=facility ? facilityStatements.get(facility) : undefined;
      const asAt=reportDay(facilityStatement?.date);
      if (row['Facility balance']===missing || (facilityStatement && (asAt===null || asAt>today)))
        follow('Confirm facility balance','Facility balance',confirmation);
      else if (asAt!==null && asAt<recentSince)
        follow('Review earlier facility balance','Facility balance',confirmation,facilityStatement?.date ?? undefined);
    }
    if (showAgreement && scope.showIndividualFigures && (!row['Payment frequency'] || row['Payment frequency']==='Monthly' || row['Payment frequency']===missing)) {
      const instalment=financeAmount(row['Monthly instalment excl. VAT']);
      if (instalment!==null && once('monthly')) add('Monthly instalments excl. VAT',instalment);
    }
    const due=(field:string,value:ReportRow[string],days:number,upcoming:string,overdue:string,metric:string)=>{
      const day=reportDay(value);
      if (day===null || day>today+days*86400000) return;
      follow(day<today ? overdue : upcoming,field,day<today ? overdue : metric,value);
    };
    if (showAgreement) {
      due('Next payment due',row['Next payment due'],30,'Payment due','Check last payment','Payments due within 30 days');
      due('Agreement end date',row['Agreement end date'],60,'Agreement end approaching','Agreement end date passed','Agreements ending within 60 days');
      if ((financeAmount(row['Balloon excl. VAT']) ?? 0)>0)
        due('Balloon excl. VAT',row['Balloon date'] || row['Agreement end date'],60,'Balloon payment due','Check balloon payment','Balloon payments within 60 days');
    }
    if (showBalance) {
      due('Settlement quote expiry',row['Settlement quote expiry'],60,'Settlement quote expires','Settlement quote expired','Settlement quotes expiring within 60 days');
      due('Recorded settlement / expiry date',row['Recorded settlement / expiry date'],60,'Settlement or expiry due','Check settlement or expiry','Settlements or expiries within 60 days');
    }
  }
  const metric=(Metric:string,Result:number|string):ReportRow=>({Section:'Overview',Metric,Result});
  const byName=(a:ReportRow,b:ReportRow)=>String(a.Asset).localeCompare(String(b.Asset),'en-ZA',{numeric:true});
  const overview=[metric('Total assets',rows.length)];
  const sharedIds=new Set([...facilityStatements.keys(),...rows.map(facilityId).filter(Boolean)]);
  const sharedCount=sharedIds.size+uniqueFacilities.filter(f=>!f.id).length;
  if (sharedCount) {
    overview.push(metric('Shared facilities',sharedCount));
    for (const f of uniqueFacilities) {
      const statement=reportDay(f.date);
      if (statement===null || statement<=today) debt(groupedDebt,f.balance,statement);
    }
  }
  function money(key:string) {
    const cents=totals.get(key);
    const result=metric(key,cents===undefined ? missing : currency.format(cents/100));
    if (cents===undefined) return result;
    const included=contributions.get(key)!;
    const coverage=[];
    // Shared facilities span several assets. Never imply that the number
    // of statements or instalments equals the number of covered machines.
    if (key===total && sharedCount) {
      const shared=contributions.get(groupedDebt) ?? 0;
      coverage.push(recorded+' individual '+(recorded===1 ? 'balance' : 'balances')+' · '+shared+' of '+sharedCount+' facilities');
    } else if (key===groupedDebt) {
      if (included<sharedCount) coverage.push(included+' of '+sharedCount+' facilities included');
    } else if (key==='Monthly instalments excl. VAT' && sharedCount) {
      coverage.push(included+(included===1 ? ' instalment' : ' instalments')+' · Facilities counted once');
    } else if (included<rows.length) coverage.push(included+' of '+rows.length+' assets included');
    if (key===total && earlier) {
      coverage.push(currency.format((cents-earlierCents)/100)+' dated within 60 days · '+currency.format(earlierCents/100)+' earlier or undated');
    }
    if (coverage.length) result.Coverage=coverage.join(' · ');
    return result;
  }
  if (balances || uniqueFacilities.length) overview.push(money(total));
  if (balances) overview.push(metric('Assets with a recorded individual balance',recorded),money(individual));
  for (const key of totals.keys()) if (key!==total && key!==individual) overview.push(money(key));
  if (agreements) for (const label of Object.values(financeLabels)) {
    overview.push(metric(label,counts.get(label) ?? 0)); counts.delete(label);
  }
  for (const [label,n] of counts) overview.push(metric(label,n));
  for (const facility of uniqueFacilities) {
    const item=metric('Facility · '+facility.name+' · '+displayDate(facility.date),currency.format(facility.balance));
    const linked=facility.id && facilityMembers.get(facility.id);
    if (linked) item.Coverage=linked+(linked===1 ? ' linked asset shown' : ' linked assets shown');
    overview.push(item);
  }
  return [...overview,...followups.sort((a,b)=>a.day-b.day || byName(a.row,b.row)).map(f=>f.row),...details.sort(byName),...facts.sort(byName)];
}
