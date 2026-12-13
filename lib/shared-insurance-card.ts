import type {ReportRow} from './register-audience-report';
import {savedDetail} from './asset-display-details';
import {VAT_RATE} from './pricing-vat';
import {financeAmount,financeCardMoney} from './finance-summary';
import {financeDay,formatFinanceDate} from './finance-repayments';
import {agriculturalMotor,liabilityOnly} from './asset-insurance-cover';

export const insuranceTopics = [
  {key:'insuranceStatus',label:'Insurance status',description:'Confirm insurance status',icon:'status',tone:'amber',fields:['insuranceStatus']},
  {key:'insuranceInsurerName',label:'Policy details',description:'Insurer, policy & renewal',icon:'details',tone:'blue',fields:['insuranceInsurerName','insurancePolicyNumber','insuranceStartDate','insuranceRenewalDate']},
  {key:'listing',label:'Policy schedule',description:'Listing & cover types',icon:'release',tone:'purple',fields:['listing','section','cover','agriculturalMotorLevel']},
  {key:'scheduledAmount',label:'Sum insured',description:'Amount & VAT basis',icon:'finance',tone:'green',fields:['scheduledAmount','vatBasis']},
  {key:'group',label:'Group cover',description:'Group reference & allocation',icon:'finance',tone:'green',fields:['group','assetGroupAmount','groupAllocation']},
  {key:'basis',label:'Cover terms',description:'Valuation, excess & premium',icon:'release',tone:'purple',fields:['basis','liabilityLimit','excess','assetPremium','assetPremiumPeriod','coverTerms']},
  {key:'usualLocation',label:'Usual location',description:'Where the asset is kept',icon:'location',tone:'green',fields:['usualLocation']},
  {key:'insuranceNote',label:'Notes',description:'Manage insurance notes',icon:'details',tone:'blue',fields:['insuranceNote']},
] as const;

export function insuranceTopic(field:string) {
  return insuranceTopics.find(topic=>topic.fields.some(key=>key===field));
}

export function insuranceDate(value:string) {
  return financeDay(value) ? formatFinanceDate(value) : value;
}

export function insuranceMoney(value:unknown) {
  const amount=financeAmount(value);
  return amount===null ? '' : financeCardMoney(amount,'',false).value;
}

// Only use the recipient's report. A group limit never represents an individual sum.
export function insuranceCard(row:ReportRow) {
  const status=String(row.Status || 'Unknown');
  const active=status==='Insured';
  const listing=active ? savedDetail(row['How is it listed?']) : '';
  const grouped=listing==='Under a group';
  const cover=savedDetail(row['Confirmed cover type']).split(' · ').map(name=>
    name.startsWith(agriculturalMotor+' (') ? agriculturalMotor : name).join('\n');
  const liability=active && (liabilityOnly({cover,agriculturalMotorLevel:savedDetail(row['Agricultural motor cover level'])}) ||
    (!Object.hasOwn(row,'Sum insured as recorded') && Object.hasOwn(row,'Liability limit')));
  const classification=active ? [savedDetail(row.Insurer),listing==='Individually' ? 'Individually listed' : grouped ? 'Group cover' : listing].filter(Boolean).join(' · ') : '';
  const renewal=active ? insuranceDate(savedDetail(row.Renewal)) : '';
  const topics=insuranceTopics.filter(({key})=>{
    if(!active) return key==='insuranceStatus';
    if(key==='group') return grouped;
    if(key==='scheduledAmount') return listing==='Individually' && !liability;
    return true;
  });
  const showAmount=active && (liability || grouped || listing==='Individually');
  const key=liability ? 'Liability limit' : grouped ? 'This asset’s share' : 'Sum insured as recorded';
  const label=liability ? 'Liability limit' : grouped ? 'Asset allocation' : 'Sum insured';
  const basis=String(row['Scheduled amount VAT basis'] || '');
  const raw=showAmount ? financeAmount(row[key]) : null;
  const net=active && listing==='Individually' && !liability ? financeAmount(row['Individual sum insured excl. VAT']) : null;
  const amount=raw ?? net;
  const vat=!liability && amount!==null && (raw===null || basis==='Including VAT' || basis==='Excluding VAT');
  const amountKey=raw!==null && basis==='Including VAT' ? 'incl. VAT' : 'excl. VAT';
  const netAmount=vat && amount!==null ? amountKey==='incl. VAT' ? amount/(1+VAT_RATE) : amount : null;
  function price(included:boolean) {
    if(amount===null) return grouped && !liability ? savedDetail(row['Individual allocation']) || 'Group cover' : 'To confirm';
    if(liability) return insuranceMoney(amount);
    if(!vat) return insuranceMoney(amount)+(basis==='No VAT' ? ' · No VAT' : ' · VAT to confirm');
    const money=financeCardMoney(amount,amountKey,included);
    return money.value+' · '+money.basis;
  }
  return {status,active,classification,renewal,topics,grouped,liability,key,label,showAmount,netAmount,price};
}
export type InsuranceCard = ReturnType<typeof insuranceCard>;
