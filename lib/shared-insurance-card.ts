import {renewalDays} from './paperwork-date';
import {canView,type PermissionSelection} from './asset-permissions';
import {allowedPaperworkField} from './paperwork-permissions';
import {replacementGap} from './insurance-schedule';
import {reviewReplacement,type ReportRow} from './register-audience-report';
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
  {key:'group',label:'Group cover',description:'Group reference & allocation',icon:'finance',tone:'green',fields:['assetGroupAmount','groupAllocation','group']},
  {key:'basis',label:'Valuation, excess & premium',description:'Value basis, limits and costs',icon:'release',tone:'purple',fields:['basis','excess','liabilityLimit','assetPremium','assetPremiumPeriod']},
  {key:'coverTerms',label:'Cover terms',description:'Terms for each selected cover',icon:'release',tone:'purple',fields:['coverTerms']},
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

export type CoverComparison = {
  insuredExVat:number;
  insuredInclVat:number|null;
  replacementExVat:number;
  noVat:boolean;
};

// Only use the recipient's report. A group limit never represents an individual sum.
export function insuranceCard(row:ReportRow,today='',selection?:PermissionSelection) {
  const policyVisible=canView(selection,'policy');
  const insuredVisible=canView(selection,'insured');
  const status=policyVisible ? String(row.Status || 'Unknown') : '';
  // Disclosing a premium or a limit does not require disclosing the policy.
  const active=status==='Insured' || (!policyVisible && (insuredVisible || canView(selection,'premiums') || canView(selection,'location')));
  const listing=active && policyVisible ? savedDetail(row['How is it listed?']) : '';
  const grouped=listing==='Under a group' || (!policyVisible && (row['Sum insured as recorded']==='Group cover' ||
    ['This asset’s share','Individual allocation','Shared group premium'].some(k=>Object.hasOwn(row,k))));
  const individual=listing==='Individually' || (!policyVisible && !grouped &&
    ['Individual sum insured excl. VAT','Sum insured as recorded','Recorded scheduled amount excl. VAT'].some(k=>Object.hasOwn(row,k)));
  const cover=savedDetail(row['Confirmed cover type']).split(' · ').map(name=>
    name.startsWith(agriculturalMotor+' (') ? agriculturalMotor : name).join('\n');
  const liability=active && (liabilityOnly({cover,agriculturalMotorLevel:savedDetail(row['Agricultural motor cover level'])}) ||
    (!Object.hasOwn(row,'Sum insured as recorded') && Object.hasOwn(row,'Liability limit')));
  const classification=active && policyVisible ? [savedDetail(row.Insurer),listing==='Individually' ? 'Individually listed' : grouped ? 'Group cover' : listing].filter(Boolean).join(' · ') : '';
  const renewal=active && policyVisible ? insuranceDate(savedDetail(row.Renewal)) : '';
  const topics=insuranceTopics.filter(({key})=>{
    if(!active) return key==='insuranceStatus';
    if(key==='coverTerms') return Boolean(cover);
    if(key==='group') return grouped;
    if(key==='scheduledAmount') return individual && !liability;
    return true;
  });
  const showAmount=active && insuredVisible && (liability || grouped || individual);
  const key=liability ? 'Liability limit' : grouped ? 'This asset’s share' : 'Sum insured as recorded';
  const label=liability ? 'Liability limit' : grouped ? 'Asset allocation' : 'Sum insured';
  const basis=String(row['Scheduled amount VAT basis'] || '');
  const raw=showAmount ? financeAmount(row[key]) : null;
  const net=showAmount && individual && !liability ? financeAmount(row['Individual sum insured excl. VAT'] ?? row['Recorded scheduled amount excl. VAT']) : null;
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
  const prompts:{label:string;field:string;comparison?:CoverComparison}[]=[];
  const prompt=(label:string,field:string,comparison?:CoverComparison)=>{
    if(allowedPaperworkField(selection,'insurance',field,'view')) prompts.push(comparison ? {label,field,comparison} : {label,field});
  };
  let renewalLabel=renewal ? 'Renews '+renewal : '';
  let urgent=false;
  if(active) {
    const days=policyVisible ? renewalDays(row.Renewal,today) : null;
    if(days!==null) {
      urgent=true;
      renewalLabel=days<0 ? 'Confirm renewal · '+renewal : days===0 ? 'Renewal due today' : 'Renewal due in '+days+(days===1?' day':' days');
    }
    if(!renewal || urgent) prompt(renewal ? renewalLabel : 'Add renewal date','insuranceRenewalDate');
    if(!savedDetail(row.Insurer) || !savedDetail(row.Policy)) prompt('Complete policy details','insuranceInsurerName');
    if(!grouped && listing!=='Individually') prompt('Confirm policy listing','listing');
    if(!cover) prompt('Confirm cover','cover');
    if(showAmount && amount===null) {
      if(liability) prompt('Add liability limit','liabilityLimit');
      else if(!grouped) prompt('Add sum insured','scheduledAmount');
      else if(row['Individual allocation']!=='No individual allocation') prompt('Confirm allocation','assetGroupAmount');
    }
    if(!liability && amount!==null && !vat && basis!=='No VAT') prompt('Confirm VAT basis',grouped?'assetGroupAmount':'scheduledAmount');
    if(policyVisible && net!==null && reviewReplacement(row)) {
      const replacement=financeAmount(row['Replacement value excl. VAT']);
      const gap=replacementGap(net,replacement);
      if(gap && replacement!==null) prompt(gap,'scheduledAmount',{
        insuredExVat:net,insuredInclVat:basis==='Including VAT' ? raw : null,
        replacementExVat:replacement,noVat:basis==='No VAT',
      });
    }
    if(cover && Object.entries(row).some(([k,v])=>k.startsWith('Cover terms · ') && String(v).startsWith('To confirm')))
      prompt('Confirm outstanding cover limits','coverTerms');
  } else if(status==='Unknown') prompt('Confirm insurance status','insuranceStatus');
  const hasComparison=(insuredVisible || canView(selection,'valuation')) && ['Asset valuation excl. VAT','Replacement value excl. VAT'].some(key=>financeAmount(row[key])!==null);
  return {policyVisible,insurer:policyVisible ? savedDetail(row.Insurer) : '',policy:policyVisible ? savedDetail(row.Policy) : '',status,active,classification,renewal,renewalLabel,urgent,prompts,hasComparison,topics,grouped,liability,key,label,showAmount,netAmount,price};
}
export type InsuranceCard = ReturnType<typeof insuranceCard>;
