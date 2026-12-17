import type {FinanceAgreementRecord} from './accounting-collaboration';
import type {PermissionSelection} from './asset-permissions';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {getDb} from './db';
import {readFinanceFacility} from './register-finance-facility';
import {lockLinkedPaperwork, readPaperwork, writePaperwork} from './register-paperwork-db';
import {PaperworkValidationError, validateAnswers, type Answers} from './register-paperwork';
import {agreementEndFromTerm,resolvePayments,type PaymentEdits,repaymentTermsEstimate,sameDatedBalance,matchingBalloonBasis, financeMoney, statementDateIssue, type FacilityStatementRevision, localFinanceDay, nextScheduledDay, scheduleIssue, type RepaymentAction, type RepaymentData, type RepaymentPlan} from './finance-repayments';

type Db=Pick<PoolClient,'query'>;
const frequencyCodes:Record<string,string>={Monthly:'monthly',Weekly:'weekly',Quarterly:'quarterly','Twice yearly':'six_monthly',Annually:'annual',Seasonal:'seasonal',Other:'other'};
function fail(message:string):never { throw new PaperworkValidationError(message); }

type StoredSchedule = {
  revolving?:boolean; automaticAmount?:string; confirmedDue?:string; scheduleNext?:string;
  term?:string; balloonDate?:string; description?:string; dated?:RepaymentPlan['dated'];
};
type FacilityTerms = {facility:Awaited<ReturnType<typeof readFinanceFacility>> | null; agreement:Record<string,string> | null};

function repaymentInputs(answers:Answers,extra:StoredSchedule,savedBasis:unknown,group?:FacilityTerms) {
  const shared=Boolean(group);
  const facility=group?.facility, agreement=group?.agreement;
  const frequency=shared ? Object.keys(frequencyCodes).find(key=>frequencyCodes[key]===agreement?.instalment_frequency) || '' : answers.paymentFrequency || '';
  const due=shared || extra.scheduleNext===(answers.nextPayment || '') ? extra.confirmedDue || '' : answers.nextPayment || '';
  const balloon=(shared ? agreement?.balloon_amount : answers.financeBalloonPaymentExVat) || '';
  const plan:RepaymentPlan={
    revolving:extra.revolving ?? /overdraft|revolving/i.test(agreement?.agreement_type || ''),frequency,
    instalment:(shared ? agreement?.instalment_amount : frequency==='Monthly' || !frequency && answers.financeMonthlyPaymentExVat ? answers.financeMonthlyPaymentExVat : answers.scheduledInstalment) || '',
    original:(shared ? agreement?.original_amount : answers.financeOriginalAmountExVat) || '',
    start:answers.agreementStart || '',end:answers.agreementEnd || '',term:(shared ? extra.term : answers.financeTermMonths) || '',
    rate:(shared ? agreement?.interest_rate : answers.financeInterestRatePercent) || '',
    balloon,balloonBasis:matchingBalloonBasis(savedBasis,balloon),
    balloonDate:Number(shared ? agreement?.balloon_amount : answers.financeBalloonPaymentExVat)>0 ? (shared ? agreement?.balloon_date : extra.balloonDate) || '' : '',
    description:(shared ? extra.description : answers.paymentFrequencyOther) || '',due,dated:extra.dated || [],
  };
  const statement={amount:(shared ? facility?.balance : answers.financeCurrentOutstandingExVat) || '',day:(shared ? facility?.day : answers.balanceDate) || ''};
  return {plan,statement,automaticInstalment:!!extra.automaticAmount && Number(extra.automaticAmount)===Number(plan.instalment),
    firstDueConfirmed:!!due && extra.confirmedDue===due};
}

export function individualBalanceEstimate(answers:Answers,extra:StoredSchedule,savedBasis:unknown,date:string) {
  const data=repaymentInputs(answers,extra,savedBasis);
  const {balance,scheduled}=repaymentTermsEstimate(data,date);
  return scheduled && 'amount' in scheduled ? scheduled : balance;
}

// The stored next date is a snapshot from the last schedule edit. Recompute only
// while it still matches, so a manual due date (including arrears) stays intact.
export function individualNextPayment(answers:Answers,extra:StoredSchedule,date:string) {
  if (!extra.scheduleNext || extra.scheduleNext!==answers.nextPayment) return answers.nextPayment;
  const {plan}=repaymentInputs(answers,extra,undefined);
  return nextScheduledDay(plan,date);
}

// Apply the same frequency mapping, month-end rule and custom due dates as
// the facility editor without fetching its members or a second balance.
export function facilityReportSchedule(facility:FinanceAgreementRecord,extra:StoredSchedule,date:string,answers:Answers) {
  const agreement={instalment_frequency:facility.instalmentFrequency,agreement_type:facility.agreementType};
  const {plan}=repaymentInputs({
    agreementStart:facility.startDate || answers.agreementStart || '',
    agreementEnd:facility.maturityDate || answers.agreementEnd || '',
  },extra,undefined,{facility:null,agreement});
  return {frequency:plan.frequency,due:nextScheduledDay(plan,date),end:plan.end || agreementEndFromTerm(plan.start,plan.term)};
}

async function repaymentState(db:Db,owner:string,assetId:string,answers:Answers,knownFacility?:Awaited<ReturnType<typeof readFinanceFacility>>) {
  const shared=answers.sharedFacility==='Yes';
  const facility=shared ? knownFacility ?? await readFinanceFacility(owner,assetId,db) : null;
  const facilityId=facility?.id || null;
  const result=await db.query(`SELECT id::text,details,agreed FROM asset_finance_repayment_history
    WHERE owner_id=$1 AND (asset_id=$2 OR facility_id=$3) ORDER BY id DESC LIMIT 1`,[owner,shared ? null : assetId,facilityId]);
  const extra=result.rows[0]?.details ?? {};
  const agreement=facilityId ? (await db.query(`SELECT original_amount::text,interest_rate::text,instalment_amount::text,
    instalment_frequency,balloon_amount::text,balloon_date::text,agreement_type FROM asset_finance_agreements WHERE owner_user_id=$1 AND id=$2`,[owner,facilityId])).rows[0] : null;
  const savedBasis=shared ? facility?.terms.basis : Number(answers.financeBalloonPaymentExVat)>0 ?
    (await db.query("SELECT specs_json->'financeBalloonBasis' AS basis FROM asset_register_items WHERE user_id=$1 AND id=$2",[owner,assetId])).rows[0]?.basis : null;
  const inputs=repaymentInputs(answers,extra,savedBasis,shared ? {facility,agreement} : undefined);
  const {plan,statement}=inputs;
  const agreed=result.rows[0]?.agreed ?? null;
  const version=createHash('sha256').update(JSON.stringify([owner, shared ? facilityId : assetId, facility?.members,answers.financeStatus,
    answers.financierName,answers.financeReferenceNumber,plan,statement,result.rows[0]?.id])).digest('hex');
  const data:RepaymentData={shared,needsFacility:shared && !facilityId,version,agreed,...inputs};
  return {data,facilityId,facilityVersion:facility?.version ?? '',extra};
}
export async function sharedFacilityRepayments(owner:string,assetId:string,facility:Awaited<ReturnType<typeof readFinanceFacility>>) {
  const answers={...facility.details,financeStatus:'Financed',sharedFacility:'Yes'};
  return (await repaymentState(getDb(),owner,assetId,answers,facility)).data;
}
export async function ownerRepayments(owner:string,assetId:string,answers:Answers) {
  if (answers.financeStatus!=='Financed') return undefined;
  return (await repaymentState(getDb(),owner,assetId,answers)).data;
}

type SharedRepaymentAccess = {actor:string; selection?:PermissionSelection; lock:(db:PoolClient)=>Promise<void>};
type ScheduleEdits = {kind:'editSchedule'; edits:PaymentEdits};

export async function readSharedRepayments(owner:string,assetId:string,access:SharedRepaymentAccess) {
  const db=await getDb().connect();
  try {
    await db.query('BEGIN');
    await access.lock(db);
    const record=await readPaperwork(owner,assetId,'finance',db);
    if (record.answers.financeStatus!=='Financed' || record.answers.sharedFacility==='Yes') fail('Choose an individual financed asset.');
    const {data,extra}=await repaymentState(db,owner,assetId,record.answers);
    await db.query('COMMIT');
    const {balloonBasis,...plan}=data.plan;
    const currentDue=individualNextPayment(record.answers,extra,localFinanceDay());
    return {...data,plan,currentDue};
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

export async function saveRepayment(owner:string,assetId:string,version:string,input:RepaymentAction|ScheduleEdits,access?:SharedRepaymentAccess) {
  if (!input || !['agree','clearAgreement','statement','schedule','editSchedule'].includes(input.kind)) fail('Choose a repayment action.');
  if (access && input.kind==='schedule') fail('Choose individual repayment fields.');
  const db=await getDb().connect();
  try {
    await db.query('BEGIN');
    await lockLinkedPaperwork(db,owner,'finance');
    const asset=await db.query("SELECT id FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
    if (!asset.rowCount) fail('Asset unavailable.');
    if (access) await access.lock(db);
    const record=await readPaperwork(owner,assetId,'finance',db);
    if (access && record.answers.sharedFacility==='Yes') fail('Choose an individual financed asset.');
    if (record.answers.financeStatus!=='Financed') fail('Choose an active finance agreement.');
    const {data,facilityId,facilityVersion,extra}=await repaymentState(db,owner,assetId,record.answers);
    if (version!==data.version) throw Error('Another user updated the repayments. Reopen the agreement to review the latest figures.');
    if (data.needsFacility) fail('Save the shared facility and its assets before recording repayments.');
    let action:RepaymentAction;
    if (input.kind==='editSchedule') {
      const edits=input.edits;
      if (!edits || typeof edits!=='object' || Array.isArray(edits) || Object.entries(edits).some(([key,value])=>
        key==='dated' ? !Array.isArray(value) || value.length>240 || value.some(row=>!row || typeof row!=='object' ||
          Object.keys(row).some(field=>field!=='amount' && field!=='day') || typeof row.amount!=='string' || typeof row.day!=='string') :
        !['frequency','description','instalment','due'].includes(key) || typeof value!=='string')) fail('Review the repayment fields.');
      const {plan,automatic}=resolvePayments(data,edits);
      action={kind:'schedule',plan,automaticInstalment:automatic};
    } else action=input;
    let details=extra, agreed=data.agreed;
    let patch:Answers={};
    let facilityRevision:FacilityStatementRevision | undefined;
    if (action.kind==='statement' || action.kind==='agree') {
      const entry=action.kind==='statement' ? action.statement : action;
      if (!entry || !financeMoney(entry.amount)) fail('Enter a valid statement balance.');
      const issue=statementDateIssue(entry.day,data.statement.day,undefined,data.plan.start);
      if (issue) fail(issue);
      if (action.kind==='agree') {
        const estimate=repaymentTermsEstimate(data,entry.day).balance;
        if ('issue' in estimate) fail(estimate.issue);
        if (estimate.amount!==entry.amount) fail('Review the recalculated balance before agreeing.');
        agreed={amount:estimate.amount,day:entry.day};
      }
      if (!sameDatedBalance(entry,data.statement)) {
        if (facilityId) {
          await db.query(`INSERT INTO asset_finance_agreement_snapshots(owner_user_id,finance_agreement_id,outstanding_balance,
            outstanding_balance_date,recorded_by_user_id,settlement_amount,settlement_valid_date)
            SELECT $1,$2,$3,$4,$1,s.settlement_amount,s.settlement_valid_date FROM (SELECT 1) anchor
            LEFT JOIN LATERAL (SELECT settlement_amount,settlement_valid_date FROM asset_finance_agreement_snapshots
              WHERE owner_user_id=$1 AND finance_agreement_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1) s ON true`,
            [owner,facilityId,entry.amount,entry.day]);
          facilityRevision={before:facilityVersion,after:(await readFinanceFacility(owner,assetId,db)).version};
        } else patch={financeCurrentOutstandingExVat:entry.amount,balanceDate:entry.day};
      }
    } else if (action.kind==='clearAgreement') {
      if (!agreed || !sameDatedBalance(agreed,action)) fail('Review the latest balance confirmation before changing it.');
      agreed=null;
    } else {
      const p=action.plan;
      const issue=scheduleIssue(p);
      if (issue) fail(issue);
      details={automaticAmount:action.automaticInstalment ? p.instalment : null,revolving:p.revolving,dated:p.dated,confirmedDue:p.due,balloonDate:p.balloonDate};
      if (facilityId) {
        Object.assign(details,{term:p.term,description:p.description});
        patch={agreementStart:p.start,agreementEnd:p.end};
        await db.query(`UPDATE asset_finance_agreements SET original_amount=$3,interest_rate=$4,instalment_amount=$5,
          instalment_frequency=$6,balloon_basis=CASE WHEN balloon_amount IS DISTINCT FROM $7::numeric THEN NULL ELSE balloon_basis END,balloon_amount=$7,balloon_date=$8,updated_at=now(),updated_by_user_id=$1
          WHERE owner_user_id=$1 AND id=$2`,[owner,facilityId,p.original || null,p.rate || null,p.instalment || null,frequencyCodes[p.frequency] || null,
          p.balloon || null,p.balloonDate || null]);
      } else {
        const nextPayment=nextScheduledDay(p,localFinanceDay());
        details.scheduleNext=nextPayment;
        patch={paymentFrequency:p.frequency,paymentFrequencyOther:p.frequency==='Other' ? p.description : '',nextPayment,
          financeOriginalAmountExVat:p.original,agreementStart:p.start,agreementEnd:p.end,financeTermMonths:p.term,financeInterestRatePercent:p.rate,
          financeBalloonPaymentExVat:p.balloon,financeMonthlyPaymentExVat:p.frequency==='Monthly' ? p.instalment : '',
          scheduledInstalment:p.frequency==='Monthly' ? '' : p.instalment};
      }
    }
    const changes=Object.fromEntries(Object.entries(patch).filter(([key,value])=>value!==(record.answers[key] || '')));
    if (Object.keys(changes).length) await writePaperwork(db,owner,assetId,access?.actor ?? owner,'finance',validateAnswers('finance',changes),record.version,{selection:access?.selection});
    if (action.kind==='schedule' || !sameDatedBalance(agreed,data.agreed)) await db.query(`INSERT INTO asset_finance_repayment_history(owner_id,asset_id,facility_id,details,agreed)
      VALUES($1,$2,$3,$4,$5)`,[owner,facilityId ? null : assetId,facilityId,JSON.stringify(details),agreed ? JSON.stringify(agreed) : null]);
    await db.query('COMMIT');
    return facilityRevision;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
