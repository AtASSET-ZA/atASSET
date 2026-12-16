import {allowedPaperworkField} from './paperwork-permissions';
import {canView,type PermissionSelection} from './asset-permissions';
import {insuranceChangeIssue,exceedsGroupLimit} from './insurance-validation';
import {statementDateIssue} from './finance-repayments';
import {readFinanceFacility} from './register-finance-facility';
import {readFinanceSecurity} from './secured-facilities';
import {liabilityOnly} from './asset-insurance-cover';
import {coverTerms,withoutVehicleValues} from './insurance-cover-terms';
import {scheduleMembers,updateScheduleMembers} from './insurance-schedule-members';
import {clearLiabilityOnlyValues, scheduleFields, sharedCoverLimits, withScheduleDetails, withoutScheduleLink} from './insurance-schedule-details';
import {insurancePolicyKey} from './insurance-policy-key';
import {readPolicyPremiums,writePolicyPremium} from './insurance-policy-premiums';
import {insuranceGroupScope} from './insurance-group-scope';
import {isNoBase, siteContextKeys} from './asset-site';
import {writeAssetSite} from './asset-site-db';
import {insuranceSchedule, scheduledAmountExVat} from './insurance-schedule';
import {isNewFixedAssetDisposal, purchaseExVat} from './accounting-paperwork';
import {financeQuestionApplies, isGroupFinance, ownFinancePledge, pledgePurpose} from './asset-finance-status';
import { licenceApplies } from './licence-share-readiness';
import type { PoolClient } from 'pg';
import { getDb } from './db';
import {applyLivePaperwork,livePaperwork} from './register-paperwork-live';
import {setAssetHistoryActor} from './asset-history-schema';
import { PaperworkValidationError, validateDepreciationDates, validateLicenceDates, isRetiredPaperworkField, paperworkFields, visibleQuestion, bookFields, validateAnswers, type Answers, type PaperworkSection } from './register-paperwork';

export async function readBookFigures(owner: string, assetId: string, asAt?: string, db: Pick<PoolClient,'query'> = getDb()): Promise<Answers> {
  const {rows} = await db.query(`SELECT amount::text, depreciation::text, day::text, carrying_vat_basis, depreciation_vat_basis FROM (
    SELECT accounting_book_value AS amount, accumulated_depreciation AS depreciation, book_value_date AS day,
      created_at AS recorded, carrying_vat_basis, depreciation_vat_basis FROM asset_accounting_value_snapshots WHERE owner_user_id=$1 AND asset_register_item_id=$2
    UNION ALL
    SELECT carrying_value, accumulated_depreciation, as_at_date, updated_at, NULL, NULL FROM asset_accounting_values
      WHERE owner_user_id=$1 AND asset_register_item_id=$2) figures
    WHERE ($3::date IS NULL OR day <= $3::date) ORDER BY day DESC, recorded DESC LIMIT 1`,[owner,assetId,asAt || null]);
  const row = rows[0];
  return row ? {carrying:row.amount, accumulated:row.depreciation ?? '', bookDate:row.day, carryingVat:row.carrying_vat_basis ?? '', accumulatedVat:row.depreciation_vat_basis ?? ''} : {};
}

export async function bookFiguresOnDate(owner:string, assetId:string, date:string) {
  try {
    if (!date || !validateAnswers('accounting',{bookDate:date}).bookDate) throw Error();
  } catch { throw new PaperworkValidationError('Enter a valid reporting date.'); }
  const figures = await readBookFigures(owner,assetId,date);
  return figures.bookDate === date ? figures : null;
}

async function readAssetPaperwork(owner: string, assetId: string, section: PaperworkSection, db: Pick<PoolClient,'query'> = getDb(), includeFacility=true) {
  const {rows} = await db.query('SELECT r.id::text AS version, r.answers FROM asset_paperwork_revisions r WHERE owner_id=$1 AND asset_id=$2 AND section=$3 ORDER BY r.id DESC LIMIT 1',[owner,assetId,section]);
  const saved: Answers = rows[0]?.answers ?? {};
  const live = await livePaperwork(owner,assetId,section,'release' in db ? db as PoolClient : undefined);
  const answers = {...(section==='finance' ? readFinanceSecurity(saved) : saved),...live};
  if (section==='license' && !Object.hasOwn(live,'engineNumber')) delete answers.engineNumber;
  for (const key of Object.keys(answers)) {
    if (isRetiredPaperworkField(section,key)) delete answers[key];
  }
  if (section === 'insurance') {
    delete answers.requested;
    delete answers.insuredScheduleAmount;
    delete answers.insuredScheduleVatBasis;
    Object.assign(answers, insuranceSchedule(saved, live.insuredValueExVat, live));
    clearLiabilityOnlyValues(answers);
  }
  if (includeFacility && section==='finance' && answers.sharedFacility==='Yes' && answers.financeStatus==='Financed') {
    const facility=await readFinanceFacility(owner,assetId,db);
    if (facility.details) Object.assign(answers,facility.details);
  }
  if (section === 'finance' && (answers.securityPurpose || answers.securityAgreement)) {
    answers.securityPurpose = pledgePurpose(answers.securityPurpose, answers.securityAgreement);
    delete answers.securityAgreement;
  }
  if(section==='finance' && !answers.paymentFrequency && answers.financeMonthlyPaymentExVat) answers.paymentFrequency='Monthly';
  if(section==='insurance' && answers.insuranceStatus==='Insured' && answers.group && answers.listing==='Under a group'){
    const group=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',[owner,insuranceGroupScope(assetId,answers)]);
    answers.groupLimit=group.rows[0]?.amount || '';
  }
  if (section === 'accounting') {
    if (saved.acquisitionDate!==answers.acquisitionDate) delete answers.earlyStartConfirmed;
    // Older disposal records could carry the pre-disposal use answer forward.
    if (answers.treatment === 'Fixed asset' && answers.disposition === 'Disposed' && answers.inUse === 'Yes' && !saved.disposedUseConfirmed)
      answers.inUse = '';
    if (saved.acquisitionCost && !live.acquisitionDate && !live.acquisitionCost) answers.acquisitionCost=saved.acquisitionCost;
    if (saved.bookDraft !== 'Yes') Object.assign(answers, await readBookFigures(owner,assetId,undefined,db));
  }
  return {answers,version:String(rows[0]?.version ?? '')};
}

// Earlier selections had membership rows but only the editing asset had the schedule answers.
async function legacySchedule(db: Pick<PoolClient,'query'>, owner:string, assetId:string, local:Answers) {
  const {rows} = await db.query(`SELECT source.asset_id,source.answers FROM insurance_schedule_members anchor
    JOIN insurance_schedule_members member USING(owner_id,entry_id)
    JOIN asset_register_items a ON a.user_id=member.owner_id AND a.id=member.asset_id AND a.lifecycle_state='active'
    JOIN LATERAL (SELECT r.id,r.asset_id,r.answers FROM asset_paperwork_revisions r
      WHERE r.owner_id=member.owner_id AND r.asset_id=member.asset_id AND r.section='insurance'
      ORDER BY r.id DESC LIMIT 1) source ON true
    WHERE anchor.owner_id=$1 AND anchor.asset_id=$2 AND source.answers->>'listing'='Under a group'
    ORDER BY source.id DESC LIMIT 1`,[owner,assetId]);
  if (!rows.length) return local;
  const source:Answers = rows[0].answers;
  const projected = withScheduleDetails(local,source,'',sharedCoverLimits(source,source));
  delete projected.scheduleEntryId;
  if (source.group) {
    const limit=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',
      [owner,insuranceGroupScope(rows[0].asset_id,source)]);
    projected.groupLimit=limit.rows[0]?.amount ?? '';
  }
  return projected;
}

export async function readPaperwork(owner:string,assetId:string,section:PaperworkSection,db:Pick<PoolClient,'query'>=getDb()) {
  const record = await readAssetPaperwork(owner,assetId,section,db);
  if (section==='insurance' && !record.answers.scheduleEntryId) record.answers = await legacySchedule(db,owner,assetId,record.answers);
  return record;
}

function storedInsuranceAnswers(answers:Answers) {
  const stored = {...answers};
  for (const key of [...siteContextKeys,'coverProfile','groupLimit']) delete stored[key];
  return stored;
}

// Changing a status, classification or cover can implicitly erase other
// categories. Verify the merged revision before it reaches any live asset.
function protectUnsharedAnswers(selection:PermissionSelection|undefined,section:PaperworkSection,current:Answers,next:Answers) {
  if (!selection) return;
  const fields=section==='accounting' ? [...paperworkFields.accounting.flat(),...bookFields] : paperworkFields[section].flat();
  for (const {key,type} of fields) {
    if (allowedPaperworkField(selection,section,key) || (current[key] || '')===(next[key] || '')) continue;
    if (type==='money' && current[key] && next[key] && Number(current[key])===Number(next[key])) {
      next[key]=current[key];
      continue;
    }
    // These are display-only values, resolved separately from stored data.
    if (section==='license' && key==='titleholder' && current.titleholderSameAsOwner==='Yes') continue;
    if (section==='insurance' && key==='groupLimit') continue;
    if (!current[key]) {
      // Reject implicit defaults for other categories while keeping the rest of the patch.
      if (Object.hasOwn(current,key)) next[key]=current[key];
      else delete next[key];
      continue;
    }
    throw new PaperworkValidationError('This change affects fields outside your update permissions. Ask the owner to review it.');
  }
}

async function saveLinkedInsurance(db:PoolClient,owner:string,id:string,actor:string,source:Answers,removed:boolean,limitChanged=false,selection?:PermissionSelection) {
  const current = await readAssetPaperwork(owner,id,'insurance',db);
  const next = removed ? {...withoutScheduleLink(current.answers), listing:'Unknown', group:''}
    : withScheduleDetails(current.answers,source,source.scheduleEntryId,source.scheduleCoverLimits);
  if (!removed && (limitChanged || current.answers.scheduleEntryId!==source.scheduleEntryId) &&
      exceedsGroupLimit({...next,groupLimit:source.groupLimit}))
    throw new PaperworkValidationError('Another asset’s share exceeds the group limit. Check the linked assets and VAT basis.');
  protectUnsharedAnswers(selection,'insurance',current.answers,next);
  const stored = storedInsuranceAnswers(next);
  if (JSON.stringify(stored)===JSON.stringify(storedInsuranceAnswers(current.answers))) return;
  if (!current.version && [...scheduleFields,'scheduledAmount'].some(key=>current.answers[key] && current.answers[key]!==next[key])) {
    await db.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,'insurance',$3,$4)",
      [owner,id,JSON.stringify(storedInsuranceAnswers(current.answers)),actor]);
  }
  await applyLivePaperwork(db,owner,id,'insurance',current.answers,next);
  await db.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,'insurance',$3,$4)",
    [owner,id,JSON.stringify(stored),actor]);
}

export async function readOwnerPaperwork(owner:string,assetId:string,section:PaperworkSection) {
  const record=await readPaperwork(owner,assetId,section);
  if (section==='insurance') {
    const members=await scheduleMembers(getDb(),owner,assetId);
    record.answers.groupAssetIds=members.ids.join(',');
    const key = insurancePolicyKey(record.answers);
    if (key && record.answers.insuranceStatus==='Insured')
      Object.assign(record.answers,(await readPolicyPremiums(getDb(),owner,[key])).get(key));
  }
  return record;
}

export async function savePaperwork(owner: string, assetId: string, actor: string, section: PaperworkSection, answers: Answers, version: string, lock?: (db:PoolClient)=>Promise<void>, action?: string, expected?: Answers, expectedAssetSite?: string, expectedGroupLimit?: string, membership?:{ids:string[];expected:string}, authorizeMembers?:(db:PoolClient,ids:string[])=>Promise<void>, fullFinance=false, selection?:PermissionSelection) {
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    const result = await writePaperwork(db,owner,assetId,actor,section,answers,version,{lock,action,expected,expectedAssetSite,expectedGroupLimit,membership,authorizeMembers,fullFinance,selection});
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

type MemberAccess = (db:PoolClient,ids:string[])=>Promise<void>;
type WriteOptions = {
  lock?:(db:PoolClient)=>Promise<void>; action?:string; expected?:Answers; expectedAssetSite?:string;
  expectedGroupLimit?:string; membership?:{ids:string[];expected:string}; authorizeMembers?:MemberAccess; fullFinance?:boolean; selection?:PermissionSelection;
};

export async function lockLinkedPaperwork(db:PoolClient,owner:string,section:string) {
  if (section==='finance') await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['asset-finance:'+owner]);
  if (section==='insurance') await db.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext('insurance schedule members'))",[owner]);
}

// Older status forms edit the live register columns directly. Route changes to linked fields
// through the same paperwork write before applying the rest of the asset's status update.
export async function syncLinkedStatus(db:PoolClient,owner:string,actor:string,section:string,id:string,specs:Record<string,unknown>,authorizeMembers?:MemberAccess) {
  if (section!=='insurance' && section!=='finance') return;
  if (section==='insurance' && !(await scheduleMembers(db,owner,id)).entryId) return;
  if (section==='finance' && (specs.financeStatus!=='yes' || !isGroupFinance(specs.financeType))) return;
  const current=await readPaperwork(owner,id,section,db);
  if (section==='finance' && current.answers.sharedFacility!=='Yes') return;
  const patch:Answers={};
  const keys=section==='finance' ? ['financierName','financeReferenceNumber'] : ['insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate'];
  for (const key of keys) {
    const value=String(specs[key] ?? '');
    if (Object.hasOwn(specs,key) && value!==(current.answers[key] || '')) patch[key]=value;
  }
  if (section==='insurance' && specs.insuranceStatus!=='yes') {
    const status=specs.insuranceStatus==='no' ? 'Not insured' : specs.insuranceStatus==='not_applicable' ? 'Not applicable' : 'Unknown';
    patch.insuranceStatus=status;
  }
  if (Object.keys(patch).length) await writePaperwork(db,owner,id,actor,section,patch,current.version,{authorizeMembers});
}

export async function writePaperwork(db:PoolClient,owner:string,assetId:string,actor:string,section:PaperworkSection,answers:Answers,version:string,
    {lock,action,expected,expectedAssetSite,expectedGroupLimit,membership,authorizeMembers,fullFinance,selection}:WriteOptions) {
    if (selection && Object.keys(answers).some(key=>!allowedPaperworkField(selection,section,key)))
      throw new PaperworkValidationError('These fields were not shared for updates.');
    if (section==='insurance' || section==='finance' && ['financeType','financierName','financeReferenceNumber','agreementStart','agreementEnd'].some(key=>Object.hasOwn(answers,key)))
      await lockLinkedPaperwork(db,owner,section);
    const asset = await db.query("SELECT id, to_jsonb(asset_register_items)->>'kind' AS kind FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
    if (!asset.rowCount) throw Error('Asset unavailable.');
    if(lock)await lock(db);
    await setAssetHistoryActor(db,actor,actor,'Paperwork');
    const physical = await readAssetPaperwork(owner,assetId,section,db);
    const current = {...physical};
    let schedule = section==='insurance' ? await scheduleMembers(db,owner,assetId) : undefined;
    if (schedule?.entryId && !current.answers.scheduleEntryId) {
      current.answers = await legacySchedule(db,owner,assetId,current.answers);
    }
    if (section==='insurance' && ('policyPremium' in answers || 'policyPremiumPeriod' in answers)) {
      if (actor!==owner || action) throw new PaperworkValidationError('Only the owner can change the whole policy premium.');
      const {policyPremium,policyPremiumPeriod,...assetPatch}=answers;
      validateAnswers('insurance',{policyPremium,policyPremiumPeriod});
      await writePolicyPremium(db,owner,current.answers,answers,expected);
      answers=assetPatch;
    }
    let removedMembers:string[] = [];
    let syncSchedule = false;
    if (current.version !== version || expected && Object.keys(answers).some(key=>(current.answers[key] ?? '')!==expected[key])) throw Error('Another user updated these details. Reopen the section to review their changes.');
    if (section==='finance' && (action==='statement' || answers.balanceDate ||
        (answers.financeCurrentOutstandingExVat && answers.balanceDate===undefined && current.answers.balanceDate))) {
      const day=action==='statement' ? answers.balanceDate : answers.balanceDate ?? current.answers.balanceDate;
      const issue=statementDateIssue(day,current.answers.balanceDate || '',undefined,answers.agreementStart ?? current.answers.agreementStart);
      if (issue && !canView(selection,'agreement')) throw new PaperworkValidationError('Check the statement date against the current agreement.');
      if (issue || (action==='statement' && !answers.financeCurrentOutstandingExVat))
        throw new PaperworkValidationError(issue || 'Enter the balance on the lender statement.');
    }
    if(section==='finance' && action==='confirmStatus' && (
      !['Financed','Paid off','Bought outright','Not applicable'].includes(answers.financeStatus) ||
      (answers.financeStatus==='Not applicable')!==Boolean(answers.financeUseReason))) {
      throw new PaperworkValidationError('Choose a finance status and select a reason when finance is not applicable.');
    }
    const changingCover=section==='finance' && Object.hasOwn(answers,'financeType');
    if (changingCover && (!fullFinance || action!=='agreementDetails' || current.answers.financeStatus!=='Financed'))
      throw new PaperworkValidationError('Agreement cover is unavailable for this asset.');
    const updatingStatus=fullFinance && section==='finance' && action==='confirmStatus' && current.answers.sharedFacility!=='Yes';
    if (!updatingStatus && section==='finance' && Object.hasOwn(answers,'financeStatus') && (action!=='confirmStatus' || current.answers.financeStatus!=='Unknown' || current.answers.sharedFacility==='Yes'))
      throw Error('The owner must change an existing finance status.');
    if (section==='finance' && action==='security' && current.answers.pledged==='Yes' && Object.hasOwn(answers,'pledged') && answers.pledged!=='Yes')
      throw Error('Record the security release using the release action.');
    if (section === 'finance' && action && Object.keys(answers).some(key =>
        !(changingCover && key==='financeType') && !(updatingStatus && (key==='financeStatus' || key==='financeUseReason')) && !financeQuestionApplies(key,current.answers.financeStatus,current.answers.sharedFacility==='Yes',{...current.answers,...answers})))
      throw Error('The finance status has changed. Reopen the asset to review its available actions.');
    if (section==='finance' && answers.settled && answers.settled!==current.answers.settled &&
        !financeQuestionApplies('settled',current.answers.financeStatus,current.answers.sharedFacility==='Yes'))
      throw Error('This field does not apply to the current finance status.');
    if(actor!==owner && current.answers.sharedFacility==='Yes' && answers.financeCurrentOutstandingExVat!==undefined && answers.financeCurrentOutstandingExVat!==current.answers.financeCurrentOutstandingExVat)throw Error('Record a facility balance in the finance agreement.');
    const confirmedStatus = (section === 'insurance' || section === 'license') && Object.hasOwn(answers,section+'Status');
    let groupLimitPatch = answers.groupLimit;
    const bookUpdate = section === 'accounting' && bookFields.some(field=>Object.hasOwn(answers,field.key));
    if (section === 'insurance' || section === 'accounting') {
      const next = {...current.answers,...answers};
      if (section === 'insurance' && next.insuranceStatus === 'Insured' && next.listing === 'Under a group' &&
          (Object.hasOwn(answers,'group') || Object.hasOwn(answers,'groupLimit')) &&
          next.groupLimit && !next.group?.trim()) throw Error('Enter the group reference before saving a group limit.');
      // Accept the field used for schedule entry by earlier clients.
      if (section === 'insurance' && answers.insuredValueExVat !== undefined && answers.scheduledAmount === undefined) {
        next.scheduledAmount = answers.insuredValueExVat;
      }
      if (section === 'accounting') {
        validateDepreciationDates(next, answers);
        if ((next.start!==current.answers.start || next.acquisitionDate!==current.answers.acquisitionDate) &&
            !Object.hasOwn(answers,'earlyStartConfirmed')) next.earlyStartConfirmed='';
        if (isNewFixedAssetDisposal(current.answers,next) && !Object.hasOwn(answers,'inUse')) next.inUse = '';
        if (next.disposition !== 'Disposed' || next.inUse !== 'Yes') delete next.disposedUseConfirmed;
        else if (answers.inUse === 'Yes') next.disposedUseConfirmed = 'Yes';
        const treatment = next.treatment;
        if (['Biological asset','Investment property'].includes(treatment) && treatment !== current.answers.treatment && treatment !== current.answers.specialistTreatment)
          throw Error('This field does not apply to this asset type.');
        if (treatment === 'Other' && !next.customTreatment?.trim() && (current.answers.treatment !== 'Other' || Object.hasOwn(answers,'customTreatment')))
          throw Error('Enter a treatment name.');
        if (treatment !== 'Other') next.customTreatment = '';
        if (current.answers.treatment && treatment !== current.answers.treatment && !Object.hasOwn(answers,'depreciates')) next.depreciates = '';
      }
      if (section === 'accounting' && next.acquisitionGross && (next.vatBasis !== 'Including VAT' ||
          !next.acquisitionCost || Number(purchaseExVat(next.acquisitionGross)) !== Number(next.acquisitionCost))) next.acquisitionGross = '';
      const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
      for (const field of fields) {
        const ownerNote = section === 'insurance' && field.key === 'insuranceNote';
        if (visibleQuestion(field,next,ownerNote && actor === owner && !action)) continue;
        // Joining a schedule must preserve an asset's own recorded figures, even when the group form hides them.
        if (section==='insurance' && next.insuranceStatus==='Insured' && next.listing==='Under a group' &&
            !Object.hasOwn(answers,field.key) && ['scheduledAmount','insuredValueExVat','basis','vatBasis','assetGroupAmount','liabilityLimit'].includes(field.key)) continue;
        if (answers[field.key]) throw Error('This field does not apply to the selection: '+field.label+'.');
        // A partner updating an inactive policy cannot replace or clear the owner's note.
        if (ownerNote) {
          next.insuranceNote = current.answers.insuranceNote || '';
          continue;
        }
        const pendingListing=field.insurance==='individual' && next.insuranceStatus==='Insured' && next.listing!=='Under a group' && !liabilityOnly(next);
        if ((section === 'insurance' && !pendingListing) || ['proceeds','proceedsVat','disposalDate','disposalReference'].includes(field.key)) next[field.key] = '';
      }
      if (section === 'insurance') {
        if (membership) {
          if (actor!==owner || action || next.listing!=='Under a group' || next.insuranceStatus!=='Insured')
            throw new PaperworkValidationError('Choose a grouped schedule entry first.');
          const updated = await updateScheduleMembers(db,owner,assetId,membership.ids,membership.expected);
          schedule = updated;
          removedMembers = updated.removed;
        } else if ((Object.hasOwn(answers,'listing') && next.listing!=='Under a group') ||
            (Object.hasOwn(answers,'insuranceStatus') && next.insuranceStatus!=='Insured')) {
          await db.query('DELETE FROM insurance_schedule_members WHERE owner_id=$1 AND asset_id=$2',[owner,assetId]);
          Object.assign(next,withoutScheduleLink(next));
          delete next.scheduleEntryId;
          delete next.scheduleCoverLimits;
          schedule=undefined;
        }
        const names=new Set((next.cover || '').split('\n'));
        let terms=coverTerms(next.coverTerms);
        if (Object.hasOwn(answers,'coverTerms') && action) {
          const restricted=coverTerms(current.answers.coverTerms).filter(term=>term.scope==='Group');
          if (terms.some(term=>term.scope==='Group' || restricted.some(existing=>existing.cover===term.cover)))
            throw Error('Group limits are managed by the owner.');
          terms=[...terms,...restricted];
        }
        terms=terms.filter(term=>names.has(term.cover));
        if (schedule?.entryId) {
          // Keep private terms when this schedule temporarily stops listing their cover.
          terms.push(...coverTerms(withScheduleDetails(current.answers,current.answers,'','').coverTerms).filter(term=>!names.has(term.cover)));
        }
        if (next.agriculturalMotorLevel==='Third party only' && (Object.hasOwn(answers,'agriculturalMotorLevel') || Object.hasOwn(answers,'coverTerms'))) {
          terms=terms.map(term=>{
            if (term.cover!=='Agricultural motor' || (action && term.scope==='Group')) return term;
            return withoutVehicleValues(term);
          });
        }
        terms=terms.filter(term=>Object.entries(term).some(([key,value])=>key!=='cover' && key!=='updated' && value));
        if (Object.hasOwn(answers,'coverTerms')) {
          const savedTerms=coverTerms(current.answers.coverTerms);
          const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
          terms=terms.map(({updated:ignored,...term})=>{
            const saved=savedTerms.find(t=>t.cover===term.cover);
            const fields=new Set([...Object.keys(term),...Object.keys(saved || {})]);
            fields.delete('updated');
            const changed=[...fields].some(k=>term[k as keyof typeof term]!==saved?.[k as keyof typeof saved]);
            const updated=changed ? today : saved?.updated;
            return updated ? {...term,updated} : term;
          });
        }
        next.coverTerms=terms.length ? JSON.stringify(terms) : '';
        if (schedule?.entryId) {
          const limits = sharedCoverLimits(current.answers,next);
          const firstLink = !physical.answers.scheduleEntryId;
          if (firstLink && groupLimitPatch===undefined && next.group && current.answers.groupLimit)
            groupLimitPatch=current.answers.groupLimit;
          syncSchedule = Boolean(membership || firstLink || groupLimitPatch!==undefined ||
            scheduleFields.some(key=>(next[key] || '')!==(current.answers[key] || '')) || limits!==(current.answers.scheduleCoverLimits || ''));
          next.scheduleEntryId=schedule.entryId;
          next.scheduleCoverLimits=limits;
          if (syncSchedule && actor!==owner && schedule.ids.length>1) {
            if (!authorizeMembers) throw new PaperworkValidationError('Permission is required for every asset on this schedule entry.');
            await authorizeMembers(db,schedule.ids);
          }
        }
        if (Object.hasOwn(answers,'usualLocation') && isNoBase(next.usualLocation) && next.usualLocation !== current.answers.usualLocation && current.answers.siteAllowsNoBase === 'no')
          throw Error('This field does not apply to a fixed site.');
        if (expectedAssetSite !== undefined) {
          if (actor !== owner || action || !Object.hasOwn(answers,'usualLocation') || !next.usualLocation || next.insuranceStatus !== 'Insured')
            throw Error('This field does not apply to the current insurance record.');
          await writeAssetSite(db,owner,assetId,expectedAssetSite,next.usualLocation);
        }
        if (next.insuranceStatus==='Insured' && next.listing==='Under a group') {
          if (liabilityOnly(next)) clearLiabilityOnlyValues(next);
          else {
            next.scheduledAmount = answers.assetGroupAmount ?? next.scheduledAmount ?? '';
            next.assetGroupAmount = next.scheduledAmount;
          }
        }
        // A change of policy or group can select a different limit. Never use the old scope's amount.
        if (next.insuranceStatus==='Insured' && next.listing==='Under a group' && next.group && groupLimitPatch===undefined &&
            JSON.stringify(insuranceGroupScope(assetId,current.answers))!==JSON.stringify(insuranceGroupScope(assetId,next))) {
          const limit=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',
            [owner,insuranceGroupScope(assetId,next)]);
          next.groupLimit=limit.rows[0]?.amount ?? '';
        }
        const issue=insuranceChangeIssue(current.answers,next);
        if (issue) throw new PaperworkValidationError(issue);
        if (next.scheduledAmount && !next.vatBasis) next.vatBasis = 'Excluding VAT';
        next.insuredValueExVat = scheduledAmountExVat(next.scheduledAmount, next.vatBasis);
      }
      if (section === 'insurance' && !current.version && Object.keys(current.answers).some(key =>
        key !== 'coverProfile' && current.answers[key] && next[key] === '')) {
        const {coverProfile, groupLimit, ...history} = current.answers;
        for (const key of siteContextKeys) delete history[key];
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(history),actor]);
      }
      answers = next;
    }
    if (section === 'license') {
      const next = {...current.answers, ...answers};
      if (!Object.hasOwn(current.answers,'engineNumber') && Object.hasOwn(answers,'engineNumber'))
        throw Error('Engine number does not apply to this asset.');
      if (asset.rows[0].kind && !licenceApplies(asset.rows[0].kind) && next.licenseStatus !== 'Not applicable')
        throw Error('This field does not apply to the current licence status.');
      for (const field of paperworkFields.license.flat()) {
        if (visibleQuestion(field,next,actor === owner && !action)) continue;
        if (answers[field.key] && answers[field.key] !== current.answers[field.key])
          throw Error('This field does not apply to the current licence status.');
        if (['engineNumber','registeredOwner','licenseRegistrationNumber','titleholder','titleholderSameAsOwner','type'].includes(field.key)) {
          if (Object.hasOwn(current.answers,field.key)) next[field.key]=current.answers[field.key];
          continue;
        }
        // Keep the owner’s note across status changes.
        if (field.key === 'licenseNote') next.licenseNote = current.answers.licenseNote || '';
        else next[field.key] = '';
      }
      // Resolve linked names from the live owner on read, never store a second copy.
      if (next.titleholderSameAsOwner==='Yes') next.titleholder='';
      validateLicenceDates(next, answers);
      if (!current.version && current.answers.licenseStatus && next.licenseStatus !== current.answers.licenseStatus &&
          Object.entries(current.answers).some(([key,value]) => key !== 'licenseStatus' && value)) {
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(current.answers),actor]);
      }
      answers = next;
    } else if (section === 'finance') {
      const next = {...current.answers,...answers};
      if (changingCover) next.sharedFacility=next.financeType==='bulk_group' ? 'Yes' : 'No';
      if (updatingStatus) {
        if (answers.financeStatus!=='Not applicable') next.financeUseReason='';
        if (answers.financeStatus!=='Paid off') next.settled='';
        if (answers.financeStatus!=='Financed') {
          next.financeCurrentOutstandingExVat='';
          next.balanceDate='';
        }
      }
      const renewedPledge = answers.pledged==='Yes' && current.answers.pledged!=='Yes';
      if (answers.securityPurpose === ownFinancePledge && !['Financed', 'Paid off'].includes(next.financeStatus)) {
        throw new PaperworkValidationError('Choose a pledge that applies to the current finance status.');
      }
      if (answers.paymentFrequency!==undefined) {
        if (!current.answers.paymentFrequency && next.paymentFrequency==='Monthly' && !next.financeMonthlyPaymentExVat)
          next.financeMonthlyPaymentExVat=current.answers.scheduledInstalment || '';
        if (next.paymentFrequency && next.paymentFrequency!=='Monthly') next.financeMonthlyPaymentExVat='';
        else if (next.paymentFrequency==='Monthly') next.scheduledInstalment='';
        if (next.paymentFrequency!=='Other') next.paymentFrequencyOther='';
      }
      for (const key of ['scheduledInstalment','financeMonthlyPaymentExVat','paymentFrequencyOther']) {
        const field=paperworkFields.finance.flat().find(field=>field.key===key)!;
        if (answers[key] && !visibleQuestion(field,next)) throw Error('This field does not apply to the payment schedule.');
      }
      if ((answers.agreementStart || answers.agreementEnd) && next.agreementStart && next.agreementEnd && next.agreementEnd<next.agreementStart)
        throw Error('Agreement end must be on or after the start date.');
      if (Object.hasOwn(answers,'pledged') && (!Object.hasOwn(answers,'released') || answers.pledged !== 'Yes') &&
          answers.pledged !== current.answers.pledged) next.released='';
      if (current.answers.released && answers.released==='' && !Object.hasOwn(answers,'pledged')) next.pledged='Yes';
      const keepPledge = next.pledged==='Yes' || Boolean(next.released);
      if (renewedPledge || !keepPledge) delete next.legacySecuredFacilities;
      for (const field of paperworkFields.finance.flat()) {
        if (!field.key.startsWith('security')) continue;
        if (!keepPledge || !visibleQuestion(field,next)) {
          if (answers[field.key]) throw Error('This field does not apply to the current pledge.');
          next[field.key]='';
        } else if (renewedPledge && !Object.hasOwn(answers,field.key)) next[field.key]='';
      }
      if (next.sharedFacility!=='Yes' && (!keepPledge || renewedPledge) && !Object.hasOwn(answers,'facility')) next.facility='';
      if (current.answers.sharedFacility==='Yes' && next.sharedFacility==='Yes' && ['financierName','financeReferenceNumber','agreementStart','agreementEnd']
          .some(key=>Object.hasOwn(answers,key) && current.answers[key]!==next[key])) {
        const facility=await readFinanceFacility(owner,assetId,db);
        if (facility.members.length>1 && actor!==owner) {
          if (!authorizeMembers) throw new PaperworkValidationError('Permission is required for every asset on this agreement.');
          await authorizeMembers(db,facility.members);
        }
        if (facility.id) {
          await db.query(`UPDATE asset_finance_agreements SET financier_name=$3,agreement_reference=$4,start_date=$5,
            maturity_date=$6,updated_by_user_id=$7,updated_at=now() WHERE owner_user_id=$1 AND id=$2`,
            [owner,facility.id,next.financierName || null,next.financeReferenceNumber || null,next.agreementStart || null,next.agreementEnd || null,actor]);
        }
        for (const member of facility.members) {
          if (member===assetId) continue;
          const peer=await readAssetPaperwork(owner,member,'finance',db,false);
          const linked={...peer.answers,financierName:next.financierName,financeReferenceNumber:next.financeReferenceNumber,
            agreementStart:next.agreementStart || '',agreementEnd:next.agreementEnd || ''};
          await applyLivePaperwork(db,owner,member,'finance',peer.answers,linked);
          await db.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,'finance',$3,$4)",
            [owner,member,JSON.stringify(linked),actor]);
        }
      }
      answers=next;
    }
    if (section==='insurance' && groupLimitPatch !== undefined && actor===owner && answers.insuranceStatus==='Insured' && answers.listing==='Under a group') {
      if (groupLimitPatch && !answers.group) throw Error('Enter the group reference before saving a group limit.');
      const scope = insuranceGroupScope(assetId,answers);
      // Several assets can edit one policy limit. Lock the shared scope, then
      // compare against the amount shown when the owner opened the form.
      if (answers.group) {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[owner,JSON.stringify(scope)]);
        if (expectedGroupLimit!==undefined && (!answers.scheduleEntryId || current.answers.scheduleEntryId)) {
          const latest=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',[owner,scope]);
          const amount=latest.rows[0]?.amount ?? '';
          if ((amount==='')!==(expectedGroupLimit==='') || Number(amount)!==Number(expectedGroupLimit))
            throw Error('Another user updated this group limit. Reopen to review the saved amount.');
        }
      }
      if (answers.group && (groupLimitPatch !== current.answers.groupLimit || JSON.stringify(scope)!==JSON.stringify(insuranceGroupScope(assetId,current.answers)))) {
        await db.query('INSERT INTO insurance_group_limit_history(owner_id,scope,amount) VALUES($1,$2,$3)',[owner,scope,groupLimitPatch || null]);
      }
    }
    protectUnsharedAnswers(selection,section,current.answers,answers);
    delete answers.policyPremium;
    delete answers.policyPremiumPeriod;
    for (const key of siteContextKeys) delete answers[key];
    delete answers.coverProfile;
    delete answers.specialistTreatment;
    if (syncSchedule && schedule) {
      for (const id of removedMembers) await saveLinkedInsurance(db,owner,id,actor,answers,true,false,selection);
      for (const id of schedule.ids) if (id!==assetId) await saveLinkedInsurance(db,owner,id,actor,answers,false,groupLimitPatch!==undefined,selection);
    }
    delete answers.groupLimit;
    await applyLivePaperwork(db,owner,assetId,section,physical.answers,answers,confirmedStatus);
    if (bookUpdate) answers.bookDraft=(answers.bookDate && answers.carrying) ? 'No' : 'Yes';
    if (bookUpdate && answers.bookDraft==='No' && (current.answers.bookDraft==='Yes' || bookFields.some(({key}) => (answers[key] ?? '') !== (current.answers[key] ?? '')))) {
      await db.query(`INSERT INTO asset_accounting_value_snapshots(owner_user_id,asset_register_item_id,accounting_book_value,
        book_value_date,accumulated_depreciation,recorded_by_user_id,carrying_vat_basis,depreciation_vat_basis) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [owner,assetId,answers.carrying,answers.bookDate,visibleQuestion(bookFields[2],answers) ? answers.accumulated || null : null,actor,answers.carryingVat || null,
          visibleQuestion(bookFields[2],answers) && answers.accumulated ? answers.accumulatedVat || null : null]);
    }
    const {rows} = await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5) RETURNING id::text',[owner,assetId,section,JSON.stringify(answers),actor]);
    return rows[0].id as string;
}
