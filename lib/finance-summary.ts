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
  'Items to review':['Asset','Action','Date'],
  'Asset list':['Asset','Finance status','Financier','Agreement','Balance excl. VAT'],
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

export function financeSummaryRows(rows:ReportRow[], date:string, facilities:FacilityBalance[] = [],showIndividualFigures=true, selection?:PermissionSelection):ReportRow[] {
  const showAgreement=canView(selection,'agreement');
  const showBalance=canView(selection,'balance');
  const today = reportDay(date);
  if (today === null) throw Error('Invalid finance reporting date.');
  const details:ReportRow[] = [];
  const followups:ReportRow[] = [];
  const facts:ReportRow[] = [];
  const counts = new Map<string,number>();
  let balanceCents = 0;
  let recorded = 0;
  for (const row of rows) {
    const status = String(row.Status);
    if (showAgreement) counts.set(status,(counts.get(status) ?? 0)+1);
    const raw = row['Outstanding balance excl. VAT'];
    const active = showAgreement ? status === 'Financed' : raw !== undefined;
    const grouped = row['Finance type'] === 'Shared facility' || raw === 'Shared facility';
    const hasBalance = active && !grouped && raw !== undefined && String(raw).trim() !== '' && Number.isFinite(Number(raw));
    if (hasBalance) {balanceCents += Math.round(Number(raw)*100); recorded++;}
    for (const [field,value] of Object.entries(row)) {
      if (field==='Asset' || value===missing || value==='') continue;
      if (field==='Outstanding balance excl. VAT' && !hasBalance) continue;
      facts.push({Section:'Asset details',Asset:row.Asset,Detail:field,Value:financeDisplayValue(field,value)});
    }
    const agreement = active || status === 'Paid off';
    details.push({Section:'Asset list',Asset:row.Asset,
      ...(showAgreement ? {'Finance status':status,Financier:agreement ? row.Financier ?? missing : '—',
        Agreement:agreement ? row.Agreement ?? missing : '—'} : {}),
      ...(showBalance ? {'Balance excl. VAT':!active ? '—' : grouped ? 'Shared facility'
        : !showIndividualFigures ? 'Not shared' : hasBalance ? currency.format(Number(raw)) : missing} : {})});
    function follow(action:string, date?:string|number) {
      followups.push({Section:'Items to review',Asset:row.Asset,Action:action,Date:date ? displayDate(date) : '—',SortDate:date ?? '9999-12-31'});
    }
    const securityAction = pledgeFollowUp(row);
    if (securityAction) follow(securityAction);
    if (!active) continue;
    const payment = reportDay(row['Next payment due']);
    if (payment!==null && payment<=today+30*86400000) follow(payment<today ? 'Check last payment' : 'Payment due',row['Next payment due']);
    for (const [field,label] of [['Agreement end date','Agreement end'],['Settlement quote expiry','Settlement quote']]) {
      const day=reportDay(row[field]);
      if (day === null || day > today + 90*86400000) continue;
      follow(label+(day < today ? (field==='Agreement end date' ? ' date passed' : ' expired') : (field==='Agreement end date' ? ' approaching' : ' expires')),row[field]);
    }
  }
  const metric=(Metric:string,Result:number|string):ReportRow=>({Section:'Overview',Metric,Result});
  const byName=(a:ReportRow,b:ReportRow)=>String(a.Asset).localeCompare(String(b.Asset),'en-ZA',{numeric:true});
  const overview=[metric('Total assets',rows.length)];
  if (showAgreement) overview.push(...Object.values(financeLabels).map(status=>metric(status,counts.get(status) ?? 0)));
  if (showBalance && showIndividualFigures) overview.push(metric('Assets with a recorded individual balance',recorded),
    metric('Recorded individual balances excl. VAT',recorded ? currency.format(balanceCents/100) : missing));
  for (const facility of facilities) {
    overview.push(metric('Facility · '+facility.name+' · '+displayDate(facility.date),currency.format(facility.balance)));
  }
  return [...overview,...followups.sort((a,b)=>String(a.SortDate).localeCompare(String(b.SortDate)) || byName(a,b))
    .map(({SortDate,...row})=>row),...details.sort(byName),...facts.sort(byName)];
}
