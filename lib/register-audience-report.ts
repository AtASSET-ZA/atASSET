import {accountingAssetCounts,accountingSummaryStatus,depreciationMovement} from './accounting-summary';
import {targetRow} from './summary-target';
import {renewalDays,reportDay} from './paperwork-date';
import {formatInsuranceExcess} from './insurance-excess';
import {additionalFacilities, pledgeLabels, readFinanceSecurity} from './secured-facilities';
import {coverTerms,describeCoverTerm} from './insurance-cover-terms';
import {pledgeFollowUp} from './finance-summary';
import {insuranceSchedule, scheduledAmountExVat} from './insurance-schedule';
import {bookVatLabel, purchaseInclVat, treatmentLabel} from './accounting-paperwork';
import {agriculturalMotor,insuranceStatusLabel,insuranceCoverProfile,liabilityOnly} from './asset-insurance-cover';
import {pledgePurpose, assetFinanceStatus,financeUseReasons,financeLabels,financeQuestionApplies,isGroupFinance} from './asset-finance-status';
import { reportedLicenceStatus, licenceLabels } from './licence-share-readiness';
import { licenceReportRow } from './licence-report';
import {readContextAnswers} from './asset-context';
import {formatResolvedAssetUsage,resolveAssetUsage} from './asset-usage';
import type { AssetRegisterItem } from './asset-register-db';
import type { Answers, Audience, PaperworkSection } from './register-paperwork';
import { bookFields, paperworkFields, visibleQuestion } from './register-paperwork';

export const specialistSection: Partial<Record<Audience,PaperworkSection>> = {
  Insurer:'insurance', Financier:'finance', Accountant:'accounting', 'Licence renewal partner':'license',
};
type Cell = string | number;
export type ReportRow = Record<string,Cell>;
type Row = ReportRow;
export type AudienceReport = {ownership?:Record<string,import('./shared-ownership').Ownership>;cardDetails?:Record<string,import('./accountant-card').AccountantIdentityFact[]>;photoCategories?:Record<string,string>;facilitiesByAsset?:Record<string,import('./finance-summary').FacilityBalance[]>;businessName?:string; audience:Audience; date:string; rows:Row[]; summary:Row[]; topics?:ReportTopic[]; documents?:Array<{assetId:string;assetIndex:number;id:string;title:string}>};
export type ReportTopic = {name:'Finance'|'Accounting'|'Insurance'|'Licensing'; rows:Row[]};
const missing = 'Not available';
function display(value: unknown): Cell {
  return typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() ? value : missing;
}
function spec(asset:AssetRegisterItem,key:string) {
  const snake = key.replace(/[A-Z]/g, x => '_'+x.toLowerCase());
  return asset.specsJson[key] ?? asset.specsJson[snake];
}
export function audienceRow(asset:AssetRegisterItem,audience:Audience,answers:Answers,date?:string,historical=false): Row {
  if (historical) {
    // The revision includes the live paperwork fields observed at save time.
    // Drop unversioned values before running the same projection as a current report.
    const specsJson={...answers,insuranceStatus:answers.insuranceStatus || 'Unknown',licenseStatus:answers.licenseStatus || 'Unknown',
      financeStatus:answers.financeStatus || 'Unknown',financeType:answers.sharedFacility==='Yes' ? 'bulk_group' : answers.sharedFacility==='No' ? 'asset_specific' : ''};
    asset={...asset,specsJson,isLicensed:false,licenseRegistrationNumber:answers.licenseRegistrationNumber || '',
      insuredValueExVat:answers.insuredValueExVat ? Number(answers.insuredValueExVat) : null,financeNote:answers.financeNote || '',
      replacementPriceExVat:null,lastKnownLocationText:''};
  }
  if (audience === 'Licence renewal partner') return licenceReportRow(asset,answers,date);
  const row:Row = {Asset:asset.title,'Serial / VIN':display(asset.serialNumber)};
  if (audience==='Accountant' && date) {
    if (answers.acquisitionAfterCutoff==='Yes') {
      return {...row,'Acquisition date':missing,'Purchase figure':'Acquisition after reporting date'};
    }
    // Keep the row aligned with the selected asset, even when the latest
    // paperwork or live purchase details describe a later acquisition.
    const acquired=answers.acquisitionDate ?? spec(asset,'financeBoughtWhen');
    if (reportDay(acquired)!==null && String(acquired)>date) {
      return {...row,'Acquisition date':String(acquired),'Purchase figure':'Acquisition after reporting date'};
    }
    if (answers.disposalDate>date) {
      answers={...answers,disposition:'Held',disposalDate:'',proceeds:'',proceedsVat:'',disposalReference:''};
    }
    if (answers.bookDate>date) {
      answers={...answers,bookDate:'',carrying:'',accumulated:'',carryingVat:'',accumulatedVat:''};
    }
    if (answers.provisionalDate>date) answers={...answers,bookDraft:''};
  }
  const section = specialistSection[audience];
  const financeStatus = financeLabels[assetFinanceStatus(asset)];
  const shared = isGroupFinance(spec(asset,'financeType'));
  if (section === 'finance') answers = readFinanceSecurity(answers,date);
  if (section === 'finance' && (answers.securityPurpose || answers.securityAgreement)) {
    answers = {...answers, securityPurpose: pledgePurpose(answers.securityPurpose, answers.securityAgreement)};
  }
  if (section==='finance' && !answers.paymentFrequency && spec(asset,'financeMonthlyPaymentExVat')!=null && spec(asset,'financeMonthlyPaymentExVat')!=='')
    answers={...answers,paymentFrequency:'Monthly'};
  if (section === 'insurance') answers={...answers,...insuranceSchedule(answers,asset.insuredValueExVat,asset.specsJson),insuranceStatus:insuranceStatusLabel(asset),coverProfile:insuranceCoverProfile(asset)};
  // A cash purchase can still be pledged for another debt. Preserve recorded
  // security on reports without opening the agreement flow or asking new questions.
  const reportStatus = financeStatus===financeLabels.outright && (answers.pledged==='Yes' || answers.released)
    ? financeLabels.no : financeStatus;
  if (section === 'finance' && financeQuestionApplies('securityPurpose',reportStatus,shared,answers)) {
    additionalFacilities(answers.legacySecuredFacilities).forEach((facility, i) => {
      const label = 'Secured facility ' + (i + 2);
      row[label] = pledgeLabels[facility.purpose];
      if (facility.description) row[label + ' · Description'] = facility.description;
      if (facility.holder) row[label + ' · Lender'] = facility.holder;
      if (facility.reference) row[label + ' · Reference'] = facility.reference;
    });
  }
  if (section) for (const field of paperworkFields[section].flat()) {
    if (field.key==='coverTerms') {
      if (visibleQuestion(field,answers)) {
        const active=new Set((answers.cover || '').split('\n'));
        const terms=coverTerms(answers.coverTerms).filter(term=>!answers.scheduleEntryId || active.has(term.cover));
        for (const term of terms) row['Cover terms · '+term.cover]=describeCoverTerm(term);
        for (const limit of coverTerms(answers.scheduleCoverLimits)) {
          if (terms.some(term=>term.cover===limit.cover && term.scope!=='Group')) row['Group limit · '+limit.cover]=describeCoverTerm(limit);
        }
      }
      continue;
    }
    if (['financeStatus','groupLimit','policyPremium','policyPremiumPeriod','groupPremium','groupPremiumPeriod','scheduledAmount','financeCurrentOutstandingExVat','insuredValueExVat','licenseStatus','insuranceStatus','licenseRenewalDate','licenseRegistrationNumber','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate','financierName','financeReferenceNumber','acquisitionCost','acquisitionDate'].includes(field.key)) continue;
    // Live agreement terms and notes are read from the asset below, including older records.
    if (field.key === 'insuranceNote' || section==='finance' && field.key.startsWith('finance')) continue;
    if (section === 'finance' && !financeQuestionApplies(field.key,reportStatus,shared,answers)) continue;
    if (visibleQuestion(field,answers)) {
      const value = field.key === 'excess' ? formatInsuranceExcess(answers.excess || '') : answers[field.key];
      row[field.label]=display(field.key==='cover' ? value?.split('\n').map(name=>
        name===agriculturalMotor && answers.agriculturalMotorLevel ? name+' ('+answers.agriculturalMotorLevel+')' : name
      ).join(' · ') : value);
    }
  }
  if (audience === 'Accountant' && answers.vatBasis === 'Including VAT') {
    const net = answers.acquisitionCost ?? spec(asset,'financeBoughtForExVat');
    if (net != null && net !== '') row['Purchase amount incl. VAT'] = purchaseInclVat(String(net), answers.acquisitionGross);
  }
  if (audience==='Accountant' && answers.bookDraft==='Yes' && visibleQuestion(bookFields[0],answers)) {
    if (answers.provisionalBookStatus) row['Book figure status']='Draft';
    if (answers.provisionalDate) row['Draft reporting date']=answers.provisionalDate;
    if (answers.provisionalCarrying) {
      row['Draft carrying amount']=answers.provisionalCarrying;
      row['Draft carrying amount VAT basis']=bookVatLabel(answers.provisionalCarryingVat);
    }
    if (answers.provisionalDepreciation && visibleQuestion(bookFields[2],answers)) {
      row['Draft accumulated depreciation']=answers.provisionalDepreciation;
      row['Draft depreciation VAT basis']=bookVatLabel(answers.provisionalDepreciationVat);
    }
  }
  if (audience==='Accountant' && answers.acquisitionCost && !answers.acquisitionDate) row['Purchase figure']='Provisional · acquisition date to confirm';
  if (audience === 'Accountant') return {...row,'Accounting treatment':display(treatmentLabel(answers.treatment,answers.customTreatment)),'Acquisition date':display(answers.acquisitionDate ?? spec(asset,'financeBoughtWhen')),
    'Acquisition cost excl. VAT':display(answers.acquisitionCost ?? spec(asset,'financeBoughtForExVat')),
    ...Object.fromEntries(bookFields.filter(field=>visibleQuestion(field,answers)).map(field=>[field.reportKey ?? field.label,display(answers[field.key])]))};
  const context=readContextAnswers(asset.specsJson.contextAnswers);
  const valuationDate=display(spec(asset,'valuationLastUpdatedAt'));
  if (audience === 'Insurer') {
    Object.assign(row,{Status:answers.insuranceStatus, 'Last known location':display(asset.lastKnownLocationText),Use:display(context.machineryUse || context.use),
      Mobility:display(spec(asset,'insuranceMobility') || context.leavesPremises),'Replacement value excl. VAT':display(asset.replacementPriceExVat)});
    const liability = liabilityOnly(answers);
    if (liability) delete row['Replacement value excl. VAT'];
    if (answers.insuranceStatus !== 'Insured') {
      if (historical && answers.insuranceStatus==='Unknown' && answers.cover) row['Cover previously recorded']=answers.cover.split('\n').join(' · ');
      return row;
    }
    const group = answers.listing === 'Under a group';
    const exclusive = scheduledAmountExVat(answers.scheduledAmount,answers.vatBasis);
    const exclusiveValue = exclusive === '' ? missing : Number(exclusive);
    return {...row,
    Insurer:display(spec(asset,'insuranceInsurerName')),Policy:display(spec(asset,'insurancePolicyNumber')),
    ...(!liability ? {'Sum insured as recorded':group ? 'Group cover' : display(answers.scheduledAmount),
    'Individual sum insured excl. VAT':group ? 'Group cover' : answers.listing === 'Individually' ? exclusiveValue : missing,
    'Recorded scheduled amount excl. VAT':group ? 'Group cover' : exclusiveValue} : {}),
    Renewal:display(spec(asset,'insuranceRenewalDate')),'Insurance note':display(spec(asset,'insuranceNote'))};
  }
  const balance=spec(asset,'financeCurrentOutstandingExVat');
  const comparable=!shared && balance!=null && balance!=='' && Number.isFinite(Number(balance)) && asset.value>0 &&
    typeof valuationDate==='string' && answers.balanceDate===valuationDate.slice(0,10);
  if (audience === 'Financier') {
    Object.assign(row,{Status:financeStatus,Make:display(asset.brandName),Model:display(asset.modelName || asset.typedModelName),Year:display(asset.yearModel),
      Registration:display(asset.licenseRegistrationNumber || spec(asset,'licenseRegistrationNumber') || spec(asset,'registrationNumber')),'Asset valuation excl. VAT':display(asset.value),'Valuation date':valuationDate});
    if (financeStatus==='Not applicable') {
      const reason=historical ? answers.financeUseReason : financeUseReasons.find(option=>option.value===spec(asset,'financeUseReason'))?.label;
      if (reason) row['Reason for not applicable']=reason;
    }
    if (historical) delete row['Asset valuation excl. VAT'];
    else row['Replacement price excl. VAT']=display(asset.replacementPriceExVat);
    if (financeStatus !== 'Financed' && financeStatus !== 'Paid off') return row;
    Object.assign(row,{
      'Finance note':display(asset.financeNote),Financier:display(spec(asset,'financierName')),Agreement:display(spec(asset,'financeReferenceNumber')),
      'Finance type':shared ? 'Shared facility' : display(spec(asset,'financeType')==='asset_specific' ? 'Asset-specific finance' : undefined),
      'Recorded settlement / expiry date':display(spec(asset,'financeSettlementDate')),
    });
    if (!shared) Object.assign(row,{
      'Original amount excl. VAT':display(spec(asset,'financeOriginalAmountExVat')),...(!answers.paymentFrequency || answers.paymentFrequency==='Monthly' ? {'Monthly instalment excl. VAT':display(spec(asset,'financeMonthlyPaymentExVat'))} : {}),
      'Interest rate %':display(spec(asset,'financeInterestRatePercent')),'Term in months':display(spec(asset,'financeTermMonths')),
      'Balloon excl. VAT':display(spec(asset,'financeBalloonPaymentExVat')),
    });
    if (financeStatus === 'Financed') {
      row['Outstanding balance excl. VAT']=shared ? 'Shared facility' : display(balance);
      if (comparable) row['Indicative loan-to-value %']=Math.round(Number(balance)/asset.value*1000)/10;
    }
    return row;
  }
  if(audience==='Owner')Object.assign(row,{
    'Insurance status':insuranceStatusLabel(asset),
    'Finance status':financeStatus,
    'Licence status':licenceLabels[reportedLicenceStatus(asset,date)],
    'Valuation method':asset.selectedMethod,'Asset type':asset.kind,
    Mapped:Number.isFinite(asset.lastKnownLat)&&Number.isFinite(asset.lastKnownLng)?'Yes':'No',
    'Current value incl. VAT':Math.round(asset.value*1.15)
  });
  return {...row,Make:display(asset.brandName),Model:display(asset.modelName),Year:display(asset.yearModel),
    Usage:formatResolvedAssetUsage(resolveAssetUsage(asset),missing),Condition:display(asset.condition),'Current value excl. VAT':display(asset.value),'Replacement value excl. VAT':display(asset.replacementPriceExVat)};
}

export function reviewReplacement(row:ReportRow) {
  return row.Status==='Insured' && Number.isFinite(Number(row['Individual sum insured excl. VAT'])) &&
    Number.isFinite(Number(row['Replacement value excl. VAT'])) &&
    String(row['Individual sum insured excl. VAT'] ?? '').trim()!=='' && Number(row['Replacement value excl. VAT'])>0 &&
    !Object.entries(row).some(([key,value])=>key.startsWith('Cover terms · ') && /^(First loss|Specific limit)/.test(String(value))) && row['How is it listed?']==='Individually' && ['Excluding VAT','Including VAT','No VAT'].includes(String(row['Scheduled amount VAT basis'])) &&
        /^(replacement|replacement (cost|value))$/i.test(String(row['Valuation basis'])) &&
        row['Individual sum insured excl. VAT']!==missing && row['Replacement value excl. VAT']!==missing &&
        Number(row['Individual sum insured excl. VAT'])!==Number(row['Replacement value excl. VAT']);
}

export function audienceSummary(audience:Audience,rows:Row[],date:string): Row[] {
  const metrics = new Map<string,number>([['Assets',rows.length]]);
  if (audience==='Accountant') {
    const split=accountingAssetCounts(rows,date);
    if (split) {
      metrics.set('Active at reporting date',split.active);
      metrics.set('Disposed by reporting date',split.disposed);
      if (split.future) metrics.set('After reporting date',split.future);
    }
  }
  const count = (key:string) => metrics.set(key,(metrics.get(key) ?? 0)+1);
  // Each amount metric receives at most one value per asset. Only count
  // actual figures in this projection, including a recorded zero.
  const totals = new Map<string,{value:number;assets:number}>();
  const amount = (key:string,value:Cell) => {
    if (value==null || String(value).trim()==='' || !Number.isFinite(Number(value))) return;
    const total=totals.get(key) ?? {value:0,assets:0};
    total.value+=Number(value);
    total.assets++;
    totals.set(key,total);
  };
  const end=new Date(date+'T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1);
  const horizon=end.toISOString().slice(0,10);
  const near=(value:Cell)=>typeof value==='string' && value>=date && value<=horizon;
  const yearStart=date.slice(0,4)+'-01-01';
  const followups:Row[]=[];
  let renewalWithin30=0,assetsWithClaims=0,belowReplacement=0;
  for (const [index,row] of rows.entries()) {
    const follow=(row:Row,reason:string,when:Cell,field?:string,metric?:string)=>followups.push(targetRow({
      Metric:String(row.Asset)+' · '+reason,Count:when,...(audience==='Insurer' || audience==='Accountant' ? {Asset:row.Asset,Action:reason,Date:when} : {})
    },{index,field,metric}));
    if (row.Status) count(String(row.Status));
    if (audience === 'Insurer') {
      if (Object.hasOwn(row,'Outstanding claims')) {
        const claims=Number(row['Outstanding claims']);
        metrics.set('Claims requiring attention',(metrics.get('Claims requiring attention') ?? 0)+claims);
        if (claims>0) {
          assetsWithClaims++;
          follow(row,'Review claims','—','Claims history','Claims requiring attention');
        }
      }
      if (row.Status==='Unknown') follow(row,'Confirm insurance status','—','Status','Unknown');
      if (row.Status !== 'Insured' && !Object.hasOwn(row,'Individual sum insured excl. VAT')) continue;
      const listing=row['How is it listed?'];
      if (listing && listing!==missing) count('Listing · '+listing);
      amount('Individual sums insured excl. VAT',row['Individual sum insured excl. VAT']);
      if (reviewReplacement(row)) {
        if (Number(row['Individual sum insured excl. VAT'])<Number(row['Replacement value excl. VAT'])) belowReplacement++;
        const metric='Scheduled amount differs from replacement value';
        count(metric);follow(row,'Review scheduled amount',row.Renewal,'Sum insured as recorded',metric);
      }
      const days=renewalDays(row.Renewal,date);
      if (days!==null) {
        const metric=days<0 ? 'Renewals to confirm' : 'Upcoming renewals';
        if (days>=0 && days<=30) renewalWithin30++;
        count(metric);follow(row,days<0 ? 'Confirm renewed policy' : 'Policy renewal',row.Renewal,'Renewal',metric);
      }
      const check=(field:string,metric:string,action:string)=>{
        if (!Object.hasOwn(row,field) || (row[field]!==missing && row[field]!=='')) return;
        count(metric);follow(row,action,'—',field,metric);
      };
      check('Insurer','Missing insurer','Add insurer');
      check('Policy','Missing policy number','Add policy number');
      check('Renewal','Missing renewal date','Add renewal date');
      check('How is it listed?','Listing to confirm','Confirm policy listing');
      check('Confirmed cover type','Cover to confirm','Confirm cover');
      if (listing==='Individually' || (!listing && row['Sum insured as recorded']!=='Group cover')) {
        check('Sum insured as recorded','Insured amount missing','Add sum insured');
      }
      if (!Object.hasOwn(row,'Sum insured as recorded')) check('Liability limit','Liability limit missing','Add liability limit');
    } else if (audience === 'Licence renewal partner') {
      if (row.Status === 'Deregistration pending') follow(row,'Deregistration pending',missing);
      if (row.Status === 'Licensed' || row.Status === 'Expired') {
        if (row.Expiry === missing) count('Expiry unknown');
        else if (String(row.Expiry)<date) {count('Expiry date passed');follow(row,String(row.Registration)+' · Expired',row.Expiry);}
        else if(near(row.Expiry)){count('Upcoming expiries');follow(row,String(row.Registration)+' · Renewal due',row.Expiry);}
      }
    } else if (audience === 'Financier') {
      const securityAction=pledgeFollowUp(row);
      if(securityAction) follow(row,securityAction,missing);
      if (row.Status === 'Financed') amount('Recorded asset-specific balances excl. VAT',row['Outstanding balance excl. VAT']);
      if(near(row['Agreement end date']))count('Upcoming agreement ends');
      if(near(row['Settlement quote expiry']))count('Expiring settlement quotes');
      if (row['Pledged as security?'] === 'Yes') count('Pledged');
      if (row.Status === 'Financed' && row['Balance as at'] === missing) count('Statement date missing');
    } else if (audience === 'Accountant') {
      const book=accountingSummaryStatus(row,date);
      if (book.label==='After reporting date') continue;
      const category=row['Asset class']!==missing && row['Asset class'];
      const total=(metric:string,value:Cell)=>{
        amount(metric,value);
        if (category) amount(category+' · '+metric,value);
      };
      const review=(metric:string,reason:string,field:string,day:Cell='—')=>{
        count(metric);
        follow(row,reason,day,field,metric);
      };
      const acquired=row['Acquisition date'];
      const disposed=row['Disposal date'];
      const periodStart=String(row['Financial period start'] || yearStart);
      if (category) count('Class · '+category);
      // Keep purchase history for disposals. Only active assets contribute
      // to net book value and accumulated depreciation at the report date.
      if (reportDay(acquired)!==null) {
        total('Acquisition cost excl. VAT',row['Acquisition cost excl. VAT']);
        if (String(acquired)>=periodStart) {
          review('Additions year to date','Review addition','Acquisition date',acquired);
          amount('Addition costs YTD excl. VAT',row['Acquisition cost excl. VAT']);
        }
      } else if (row['Acquisition cost excl. VAT']!=='' && Number.isFinite(Number(row['Acquisition cost excl. VAT']))) {
        review('Acquisition date missing','Confirm acquisition date','Acquisition date');
      }
      if (book.label==='Disposed') {
        if (reportDay(disposed)===null) review('Disposal date missing','Confirm disposal date','Disposal date');
        else if (String(disposed)>=periodStart) {
          review('Disposals year to date','Review disposal','Disposal date',disposed);
          amount('Disposal proceeds YTD · '+bookVatLabel(row['Disposal proceeds VAT basis']),row['Disposal proceeds']);
        }
        continue;
      }
      if (book.label==='Earlier' || book.label==='Confirmed') {
        total('Net book value · '+book.basis,book.carrying!);
        amount(book.label+' net book value · '+book.basis,book.carrying!);
        if (book.accumulated!=null) {
          total('Accumulated depreciation · '+book.accumulatedBasis,book.accumulated);
          amount(book.label+' accumulated depreciation · '+book.accumulatedBasis,book.accumulated);
          const movement=book.label==='Confirmed' ? depreciationMovement(row) : undefined;
          if (movement!=null) amount('Change in accumulated depreciation YTD · '+book.accumulatedBasis,movement);
        }
        if (book.label==='Confirmed') count('Confirmed book values');
        else review('Earlier book values','Review earlier book value','Carrying amount',book.day);
      } else if (book.label==='Estimated') {
        review('Estimated book values','Confirm estimated book value','Carrying amount',book.day);
      } else if (book.label==='Date to confirm') {
        review('Book dates to confirm','Check reporting date','Book figure date',book.day);
      } else if (book.label==='Missing') {
        review('Net book value missing','Add net book value','Carrying amount');
      }
      if (book.draft) review('Draft book values','Review draft book value','Carrying amount',row['Draft reporting date']);
      if (book.label && row['Fully depreciated?']==='Yes' && row['Still in use?']==='Yes') {
        review('Fully depreciated and still in use','Review continued use','Still in use?',book.day);
      }
    } else {
      amount('Current value excl. VAT',row['Current value excl. VAT']);
      amount('Replacement value excl. VAT',row['Replacement value excl. VAT']);
      if(row['Serial / VIN']===missing)count('Identification missing');
      if(row.Year===missing || row.Condition===missing)count('Valuation inputs missing');
      if(Number(row['Maintenance due'])>0)count('Assets with maintenance due');
      if(Number(row['Unresolved problems'])>0)count('Assets with unresolved problems');
      if(audience==='Owner'){
        for(const key of ['Insurance status','Finance status','Licence status','Asset type','Valuation method']) {
          if(row[key]) count(key+' · '+row[key]);
        }
        amount('Current value incl. VAT',row['Current value incl. VAT']);
        if(row.Mapped==='Yes')count('Mapped assets');
      }
    }
  }
  const amounts:Row[]=[];
  for (const [Metric,total] of totals) {
    // No extra breakdown is needed when every book figure is current.
    if (audience==='Accountant' && !metrics.has('Earlier book values') &&
        /^(Confirmed net book value|Confirmed accumulated depreciation) · /.test(Metric)) continue;
    const line:Row={Metric,Count:'R '+total.value.toLocaleString('en-ZA',{maximumFractionDigits:2})};
    if (total.assets<rows.length) line.Coverage=total.assets+' of '+rows.length+' assets included';
    amounts.push(line);
  }
  const result:Row[]=[...Array.from(metrics,([Metric,Count]) => ({Metric,Count})),...amounts,...followups];
  if (audience==='Insurer') for (const row of result) {
    if (row.Metric==='Upcoming renewals') row.Coverage=renewalWithin30+' within 30 days · '+(Number(row.Count)-renewalWithin30)+' in 31–60 days';
    if (row.Metric==='Claims requiring attention' && assetsWithClaims)
      row.Coverage='Across '+assetsWithClaims+(assetsWithClaims===1 ? ' asset' : ' assets');
    if (row.Metric==='Scheduled amount differs from replacement value')
      row.Coverage=belowReplacement+' below · '+(Number(row.Count)-belowReplacement)+' above';
  }
  if(audience==='Owner') {
    for(const row of result){
      const key=String(row.Metric);
      row.Section=key.startsWith('Asset type ·')?'Asset types':key.startsWith('Valuation method ·') || key==='Valuation inputs missing'?'Valuation':
        key.includes('status ·')?'Status':key==='Assets' || key.includes('VAT')?'Values':'Supporting';
    }
  }
  return result;
}
