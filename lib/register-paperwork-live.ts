import {assetHasEngine} from './asset-engine';
import {pledgeOnDate} from './secured-facilities';
import {siteContext} from './asset-site';
import {readAssetSite} from './asset-site-db';
import {specialistTreatment} from './accounting-paperwork';
import {insuranceCoverProfile,insuranceStatusLabel,liabilityOnly} from './asset-insurance-cover';
import {normalizeFinanceStatusChoice,assetFinanceStatus,financeUseReasons,financeLabels,isGroupFinance} from './asset-finance-status';
import { assetLicenceStatus, licenceLabels, licenceShareRenewalDate } from './licence-share-readiness';
import type {PoolClient} from 'pg';
import {getAssetRegisterItemById,updateAssetRegisterItemStatusDetails,type UpdateAssetRegisterItemStatusDetailsInput} from './asset-register-db';
import {getAssetAcquisitionDetails,saveAssetAcquisitionDetails} from './asset-lifecycle';
import {withDatabaseClient} from './db';
import {settlementChangeIssue} from './finance-repayments';
import {PaperworkValidationError,type Answers,type PaperworkSection} from './register-paperwork';

const financeKeys=['financierName','financeReferenceNumber','financeCurrentOutstandingExVat','financeOriginalAmountExVat','financeMonthlyPaymentExVat',
  'financeInterestRatePercent','financeTermMonths','financeBalloonPaymentExVat','financeNote'];

export function liveFinanceAnswers(asset:{specsJson:Record<string,unknown>; financeNote?:string|null; isFinanced?:boolean}):Answers {
  const specs=asset.specsJson;
  const answers:Answers={financeStatus:financeLabels[assetFinanceStatus(asset)],sharedFacility:isGroupFinance(specs.financeType ?? specs.finance_type) ? 'Yes' : 'No'};
  const type=String(specs.financeType ?? specs.finance_type ?? '');
  answers.financeType=answers.sharedFacility==='Yes' ? 'bulk_group' : ['asset_specific','asset_specific_finance'].includes(type) ? 'asset_specific' : 'unknown';
  for (const key of financeKeys) {
    const value=key==='financeNote' ? asset.financeNote : specs[key] ?? specs[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())];
    answers[key]=String(value ?? '');
  }
  return answers;
}

const liveKeys:Record<PaperworkSection,string[]> = {
  finance:financeKeys,
  insurance:['insuranceStatus','insuredValueExVat','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate','insuranceNote'],
  license:['licenseStatus','licenseRegistrationNumber','licenseRenewalDate','licenseNote','engineNumber','registeredOwner'],
  accounting:['acquisitionDate','acquisitionCost'],
};
const statusLabels:Record<string,Record<string,string>>={
  insurance:{yes:'Insured',no:'Not insured',unknown:'Unknown',not_applicable:'Not applicable'},
  license:licenceLabels,
};

export async function livePaperwork(owner:string,id:string,section:PaperworkSection,client?:PoolClient):Promise<Answers> {
  const asset=await getAssetRegisterItemById(owner,id,client);
  if(!asset)throw Error('Asset unavailable.');
  if(section==='finance')return liveFinanceAnswers(asset);
  const answers:Answers={};
  for(const key of liveKeys[section]) {
    if(key==='engineNumber' && !assetHasEngine(asset)) continue;
    let value=asset.specsJson[key] ?? asset.specsJson[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())];
    if(key==='insuredValueExVat')value=asset.insuredValueExVat ?? value;
    if(key==='licenseRegistrationNumber')value=asset.licenseRegistrationNumber || value || asset.specsJson.licenceRegistrationNumber || asset.specsJson.licence_registration_number || asset.specsJson.registrationNumber || asset.specsJson.registration_number || asset.specsJson.numberPlate || asset.specsJson.number_plate;
    if(key==='licenseNote')value=value ?? asset.specsJson.licenceNote ?? asset.specsJson.licence_note;
    if(key==='licenseRenewalDate')value=licenceShareRenewalDate(asset);
    if(key===section+'Status')value=statusLabels[section][String(value)] ?? (section==='license' && asset.isLicensed?'Licensed':section==='insurance' && asset.isInsured?'Insured':'Unknown');
    if(key==='insuranceStatus') value=insuranceStatusLabel(asset);
    if(key==='insuranceNote') value=value ?? asset.specsJson.insuredNote ?? asset.specsJson.insured_note;
    if(section==='license' && key==='licenseStatus') value=licenceLabels[assetLicenceStatus(asset)];
    answers[key]=String(value ?? '');
  }
  if(section==='insurance') {
    if (typeof asset.specsJson.insuredScheduleAmount === 'string') {
      answers.insuredScheduleAmount=asset.specsJson.insuredScheduleAmount;
      answers.insuredScheduleVatBasis=String(asset.specsJson.insuredScheduleVatBasis || '');
    }
    answers.coverProfile=insuranceCoverProfile(asset);
    Object.assign(answers,siteContext(asset,await readAssetSite(owner,id,client)));
  }
  if(section==='accounting'){
    answers.specialistTreatment = specialistTreatment(asset);
    const acquisition=await getAssetAcquisitionDetails(owner,id);
    answers.acquisitionDate=acquisition?.acquisitionDate || String(asset.specsJson.financeBoughtWhen ?? '');
    answers.acquisitionCost=String(acquisition?.acquisitionAmountExVat ?? asset.specsJson.financeBoughtForExVat ?? '');
  }
  return answers;
}

export async function applyLivePaperwork(db:PoolClient,owner:string,id:string,section:PaperworkSection,previous:Answers,next:Answers,confirmedStatus=false) {
  if (section==='finance') {
    const issue=settlementChangeIssue(previous,next);
    if (issue) throw new PaperworkValidationError(issue);
  }
  const specs:Record<string,unknown>={};
  const patch:UpdateAssetRegisterItemStatusDetailsInput={assetId:id,specsJson:specs};
  // Earlier versions retained hidden sums. Replace the physical amount when
  // leaving liability-only cover even if the visible amount was already blank.
  const liabilityGroup = section==='insurance' && next.listing==='Under a group' && liabilityOnly(next);
  const resetGroupValue = section==='insurance' && previous.listing==='Under a group' &&
    liabilityOnly(previous) && !liabilityGroup;
  // A legacy member's status might have been inferred solely from the sum.
  if (liabilityGroup && previous.insuredValueExVat) confirmedStatus = true;
  function pair(key:string,value:unknown){specs[key]=value;specs[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())]=value;}
  for(const key of liveKeys[section]) {
    // An undated invoice stays in paperwork until its acquisition date is confirmed.
    if (section==='accounting' && key==='acquisitionCost' && !next.acquisitionDate) continue;
    const confirmingPurchase=section==='accounting' && key==='acquisitionCost' && !previous.acquisitionDate && next.acquisitionDate && next.acquisitionCost;
    // Persist explicit status choices even when they match an inferred default.
    if(!confirmingPurchase && !(key===section+'Status' && confirmedStatus) &&
       !(key==='insuredValueExVat' && resetGroupValue) && (previous[key] || '')===(next[key] || ''))continue;
    const text=next[key] || '';
    if (key==='financeBalloonPaymentExVat' && Number(previous[key])!==Number(text)) specs.financeBalloonBasis=null;
    if(key===section+'Status') {
      const status=Object.entries(statusLabels[section]).find(([,label])=>label===text)?.[0] || 'unknown';
      pair(key,status);
      if(section==='insurance'){patch.isInsured=status==='yes'; pair('insuredStatus',status);}else {
        patch.isLicensed=status==='yes';
        for (const alias of ['licensedStatus','licenceStatus','licencedStatus']) pair(alias,status);
      }
    } else if(key==='insuredValueExVat'){patch.insuredValueExVat=text ? Number(text) : null;for(const alias of [key,'insuredValue','insuranceValue','insuranceValueExVat']) pair(alias,patch.insuredValueExVat);}
    else if(key==='financeNote')patch.financeNote=text;
    else if(section==='finance' && (key.endsWith('ExVat') || key==='financeTermMonths' || key==='financeInterestRatePercent'))pair(key,text ? Number(text) : null);
    else if(key==='insuranceNote'){pair(key,text);pair('insuredNote',text);}
    else if(key==='engineNumber' || key==='registeredOwner') specs[key]=text;
    else if(key==='licenseNote'){pair(key,text);pair('licenceNote',text);}
    else if(key==='licenseRegistrationNumber'){
      patch.licenseRegistrationNumber=text;
      for (const alias of [key,'licenceRegistrationNumber','registrationNumber','numberPlate','licenseRegistration','licenceRegistration']) pair(alias,text);
    } else if(key==='licenseRenewalDate'){pair(key,text || null);pair('licenceRenewalDate',text || null);}
    else if(key==='acquisitionDate')pair('financeBoughtWhen',text);
    else if(key==='acquisitionCost')pair('financeBoughtForExVat',text?Number(text):null);
    else pair(key,text || null);
  }
  if (section==='insurance' && (resetGroupValue || previous.scheduledAmount !== next.scheduledAmount || previous.vatBasis !== next.vatBasis)) {
    specs.insuredScheduleAmount=next.scheduledAmount || '';
    specs.insuredScheduleVatBasis=next.vatBasis || '';
  }
  if(section==='finance' && next.financeType && next.financeType!==previous.financeType) pair('financeType',next.financeType);
  if(section==='finance' && next.financeStatus && (next.financeStatus!==previous.financeStatus || next.financeUseReason!==previous.financeUseReason)) {
    const status=normalizeFinanceStatusChoice(next.financeStatus);
    pair('financeStatus',status);
    pair('financeUseReason',status==='not_applicable' ? financeUseReasons.find(reason=>reason.label===next.financeUseReason)?.value ?? null : null);
    patch.isFinanced=status==='yes';
  }
  if(section==='finance' && next.settled && next.settled!==previous.settled){
    patch.isFinanced=false;
    pair('financeStatus','paid');
    pair('financeCurrentOutstandingExVat',null);
    next.financeStatus='Paid off';
    next.financeCurrentOutstandingExVat='';
  }
  if(section==='finance' && next.released && next.released!==previous.released)next.pledged=pledgeOnDate(next.released);
  if(Object.keys(specs).length || patch.financeNote!==undefined)await updateAssetRegisterItemStatusDetails(owner,patch,db);
  if(section==='accounting' && (Object.hasOwn(specs,'financeBoughtWhen')||Object.hasOwn(specs,'financeBoughtForExVat'))){
    if(!next.acquisitionDate)throw Error('Keep the recorded acquisition date or enter a replacement.');
    await withDatabaseClient(db,async()=>{
      const current=await getAssetAcquisitionDetails(owner,id);
      await saveAssetAcquisitionDetails({ownerUserId:owner,assetId:id,newlyAcquired:current?.newlyAcquired ?? false,acquisitionDate:next.acquisitionDate,
        acquisitionAmountExVat:next.acquisitionCost,note:current?.note,sourceDocumentReference:current?.sourceDocumentReference});
    });
  }
}
