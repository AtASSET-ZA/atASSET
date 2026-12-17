'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {remainingInstalments,nextScheduledDay,agreementEndFromTerm,type repaymentTermsEstimate,formatFinanceDate,financeDay,financeMoney,statementDateIssue,statementDateMinimum,resolvePayments,type PaymentEdits,isDated,localFinanceDay,rand,suggestedFirstDue,type RepaymentData,type DatedPayment} from '../lib/finance-repayments';
import {purchaseInclVat} from '../lib/accounting-paperwork';
import AssetNetAmountField from './asset-register/AssetNetAmountField';
import {VatSwitch,type AssetVatBasis} from './asset-register/AssetVatPicker';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import {pulseRegisterField} from './asset-register/RegisterFieldPulse';
import {usePaperworkGuidance} from './usePaperworkGuidance';
import DateInput from './DateInput';
import ui from './AssetPaperworkFields.module.css';
import styles from '../app/asset-register/page.module.css';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';

function frequencyLabel(value:string) {
  return ({Annually:'Annual','Twice yearly':'Half-yearly'} as Record<string,string>)[value] || value;
}
const frequencyOptions = [
  {value:'Monthly',label:'Monthly',description:'Every month'},
  {value:'Weekly',label:'Weekly',description:'Every week'},
  {value:'Quarterly',label:'Quarterly',description:'Every three months'},
  {value:'Twice yearly',label:'Twice yearly',description:'Every six months'},
  {value:'Annually',label:'Annually',description:'Once a year'},
  {value:'Other',label:'Other',description:'Enter your own dates'},
];

export function AgreementPayments({data,edits,change,initialBasis='Including VAT',showFirstDue=false,focusSchedule=false}:{data:RepaymentData;showFirstDue?:boolean;focusSchedule?:boolean;edits:PaymentEdits;initialBasis?:AssetVatBasis;change:(patch:PaymentEdits)=>void}) {
  const {plan,automatic,proposal}=resolvePayments(data,edits);
  const [basis,setBasis]=useState<AssetVatBasis>(initialBasis);
  function updateRow(index:number,patch:Partial<DatedPayment>) {
    change({dated:plan.dated.map((row,i)=>i===index ? {...row,...patch} : row)});
  }
  if (plan.revolving) return null;
  const nextDay=focusSchedule ? nextScheduledDay(plan,localFinanceDay()) : '';
  return <div className={ui.agreementPayments}>
      {showFirstDue && <template data-question="paymentFrequency"/>}
      <AssetChoiceCards label="How often do you pay?" className={`${ui.field} ${ui.fieldBox}`} singleLine subtitle="Choose the payment frequency in your agreement." confirmLabel="Save choice" value={plan.frequency}
        options={frequencyOptions} placeholder={plan.frequency==='Seasonal' ? 'Seasonal (saved)' : undefined}
        onChange={frequency=>change({frequency,due:suggestedFirstDue(plan.start,frequency)})}/>
      {isDated(plan.frequency) ? <>
        {showFirstDue && plan.frequency==='Other' && <template data-question="paymentFrequencyOther"/>}
        {plan.frequency==='Other' && <label className={`${ui.field} ${ui.fieldBox}`}><span>Payment schedule</span><input maxLength={2000} value={plan.description} onChange={e=>change({description:e.target.value})}/></label>}
        {plan.dated.map((row,i)=><div className={ui.agreementPayments} key={i}>
          <label data-payment-date={nextDay && row.day===nextDay || undefined} className={`${ui.field} ${ui.fieldBox}`}><span>Payment date</span><DateInput value={row.day} onValueChange={day=>updateRow(i,{day})}/></label>
          <AssetNetAmountField label="Payment amount" placeholder="Enter amount" className={`${ui.field} ${ui.fieldBox}`} value={row.amount} onChange={amount=>updateRow(i,{amount})}/>
          <button type="button" className={ui.textAction} onClick={()=>change({dated:plan.dated.filter((_,n)=>i!==n)})}>Remove payment</button>
        </div>)}
        <button type="button" className={ui.textAction} onClick={()=>change({dated:[...plan.dated,{day:'',amount:''}]})}>Add dated payment</button>
      </> : <>
      {(showFirstDue || focusSchedule) && <label data-payment-date={focusSchedule || undefined} className={`${ui.field} ${ui.fieldBox}`}><span>First payment date</span>
        <DateInput aria-label="First payment date" min={plan.start} max={plan.end || agreementEndFromTerm(plan.start,plan.term)} required={showFirstDue} value={edits.due ?? plan.due} onValueChange={due=>change({due})}/>
        {nextDay && <small>Next scheduled payment · {formatFinanceDate(nextDay)}</small>}</label>}
      {showFirstDue && <template data-question="scheduledInstalment"/>}
      <div className={ui.fieldBox}>
        <AssetNetAmountField className={ui.field} inlineVat explainBasis label={frequencyLabel(plan.frequency)+' instalment'} value={plan.instalment}
          basis={basis} onBasisChange={setBasis} onChange={instalment=>change({instalment})}/>
        {!automatic && proposal && <button type="button" className={ui.textAction} onClick={()=>change({instalment:''})}>Use estimate</button>}
      </div></>}
  </div>;
}

type SaveStatement = (version:string, statement:DatedPayment)=>Promise<void>;
type StatementField = 'financeCurrentOutstandingExVat' | 'balanceDate';

function StatementFields({children,field,initialField,review,busy}:{children:ReactNode; field?:string; initialField?:StatementField; review?:string; busy:boolean}) {
  const editor=useRef<HTMLDivElement>(null);
  usePaperworkGuidance(editor,'Balance',field ? {state:'partial',field,caption:'',review} : undefined,{},busy);
  useEffect(()=>{
    if (!initialField) return;
    const frame = requestAnimationFrame(()=>{
      const control = editor.current?.querySelector<HTMLInputElement>(`template[data-question="${initialField}"] + * input:enabled:not([type=hidden])`);
      control?.focus();
      pulseRegisterField(control);
    });
    return ()=>cancelAnimationFrame(frame);
  },[initialField]);
  return <div ref={editor} className={ui.balanceCorrection}>{children}</div>;
}

export function StatementEditor({data,initialBasis,initialField,onExitToCard,onSave,onClose,assetTitle}:{
  onExitToCard?: (dirty:boolean)=>void;
  initialField?:StatementField;
  assetTitle?:string; data:Pick<RepaymentData,'statement'|'version'|'shared'> & {plan:{start:string}}; initialBasis:AssetVatBasis; onSave:SaveStatement; onClose:()=>void;
}) {
  const [original]=useState(()=>({statement:data.statement,version:data.version,start:data.plan.start}));
  const [entry,setEntry]=useState(original.statement);
  const [basis,setBasis]=useState(initialBasis);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const today=localFinanceDay();
  const savedDay=original.statement.day;
  const minimum=statementDateMinimum(savedDay,original.start,today);
  const dateIssue=statementDateIssue(entry.day,savedDay,today,original.start);
  const field=!financeMoney(entry.amount) ? 'financeCurrentOutstandingExVat' : dateIssue ? 'balanceDate' : undefined;
  async function save() {
    if (saving.current) return;
    if (!financeMoney(entry.amount) || dateIssue) {
      setError(!financeMoney(entry.amount) ? 'Enter a valid statement balance.' : dateIssue);
      return;
    }
    saving.current=true;
    setBusy(true);
    setError('');
    try {
      await onSave(original.version,entry);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the statement balance. Try again.');
    } finally {
      saving.current=false;
      setBusy(false);
    }
  }
  return createPortal(<LeadActionDialog title="Statement balance"
    assetTitle={assetTitle || (data.shared ? 'Applies to every asset on this agreement.' : '')}
    busy={busy} closeLabel="Close statement balance"
    onClose={onExitToCard ? ()=>onExitToCard(entry.amount!==original.statement.amount || entry.day!==savedDay) : onClose} footer={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void save()}>{busy ? 'Saving…' : 'Save balance'}</button>
    </>}>
    <StatementFields initialField={initialField} field={field} review={field==='balanceDate' && entry.day ? dateIssue : undefined} busy={busy}>
      <template data-question="financeCurrentOutstandingExVat"/>
      <AssetNetAmountField className={`${ui.field} ${ui.fieldBox}`} inlineVat label="Balance on statement" placeholder="Enter amount"
        basis={basis} onBasisChange={setBasis} disabled={busy} value={entry.amount}
        onChange={amount=>{setEntry(current=>({...current,amount}));setError('');}}/>
      <template data-question="balanceDate"/>
      <label className={`${ui.field} ${ui.fieldBox}`}><span>Statement date</span><DateInput aria-label="Statement date" value={entry.day}
        min={minimum} max={today} disabled={busy} onValueChange={day=>{setEntry(current=>({...current,day}));setError('');}}/></label>
      {error && <p role="alert">{error}</p>}
    </StatementFields>
  </LeadActionDialog>,document.body);
}

export function StatementBalanceAction({data, balanceBasis, disabled, onSave, inclusiveDefault=false, initialField, onExitToCard}:{
  onExitToCard?: (dirty:boolean)=>void;
  initialField?:StatementField;
  data:RepaymentData; balanceBasis:AssetVatBasis; disabled:boolean; onSave:SaveStatement; inclusiveDefault?:boolean;
}) {
  const [editing,setEditing]=useState<boolean | StatementField>(false);
  useEffect(()=>{
    if (initialField && !disabled && !data.needsFacility) setEditing(initialField);
  },[initialField,disabled,data.needsFacility]);
  const hasStatement=Boolean(data.statement.amount || data.statement.day);
  return <>
    <button type="button" className={ui.textAction} data-statement-editor aria-haspopup="dialog"
      disabled={disabled || data.needsFacility} onClick={()=>setEditing(true)}>
      {hasStatement ? 'Edit statement balance' : 'Enter correct balance'}
    </button>
    {editing && <StatementEditor data={data} initialField={editing===true ? undefined : editing} initialBasis={hasStatement || inclusiveDefault ? balanceBasis : 'Excluding VAT'}
      onExitToCard={editing===true ? undefined : onExitToCard} onSave={onSave} onClose={()=>setEditing(false)}/>}
  </>;
}

export function TermsSummary({data,estimate,issue,balloon,balanceBasis,onBalanceBasisChange,asAt,onDateChange,confirmed,confirmation,initialBasis='Including VAT'}:{
  data:RepaymentData; initialBasis?:AssetVatBasis; issue:string; balloon:string; balanceBasis:AssetVatBasis; onBalanceBasisChange:(basis:AssetVatBasis)=>void;
  estimate:ReturnType<typeof repaymentTermsEstimate>; asAt:string; onDateChange:(day:string)=>void; confirmed:boolean; confirmation:ReactNode;
}) {
  const [basis,setBasis]=useState<AssetVatBasis>(initialBasis);
  const {plan,proposal,balance,scheduled}=estimate;
  const show=(net:string,vat:AssetVatBasis)=>rand(vat==='Including VAT' ? purchaseInclVat(net) : net);
  const saved=data.statement;
  const dated=financeDay(saved.day) && financeMoney(saved.amount);
  const balanceLabel=confirmed ? 'Balance on statement' : dated && asAt===saved.day ? 'Outstanding balance' : 'Estimated balance';
  const remaining=!issue && 'amount' in balance && Number(balance.amount)>0 ? remainingInstalments(plan,asAt) : undefined;
  const balloonDue=plan.balloonDate || plan.end || agreementEndFromTerm(plan.start,plan.term);
  const today=localFinanceDay();
  const daysToBalloon=(Date.parse(balloonDue)-Date.parse(today))/86400000;
  const futureStatement=dated && saved.day>today;
  const forecast=asAt>today && 'amount' in balance && !issue;
  return <aside aria-label="Estimates" className={ui.termsEstimate}>
    {!plan.revolving && !isDated(plan.frequency) && <section aria-label="Instalment estimate" className={ui.estimateCard}>
      <h4>{frequencyLabel(plan.frequency)} instalment</h4>
      <div className={ui.estimateRow}>
        <output aria-live="polite">{proposal && !issue ? show(proposal.instalment,basis) : '—'}</output>
        <VatSwitch label="Estimated instalment VAT" value={basis} onChange={setBasis}/>
      </div>
      {(issue || !proposal) && <small>{issue || 'Check the loan amount, annual rate and agreement dates.'}</small>}
      {!data.automaticInstalment && data.plan.instalment && proposal && Number(data.plan.instalment)!==Number(proposal.instalment) && <small>Recorded instalment · {show(data.plan.instalment,basis)}</small>}
    </section>}
    <section data-agreement-balance aria-label={balanceLabel} className={`${ui.estimateCard} ${ui.balanceCard}`}>
      <div>
        <h4>{balanceLabel}</h4>
        <div className={ui.estimateRow}>
          <output aria-live="polite">{!issue && 'amount' in balance ? show(balance.amount,balanceBasis) : '—'}</output>
          <VatSwitch label={confirmed ? 'Balance on statement VAT' : 'Estimated outstanding balance VAT'} value={balanceBasis} onChange={onBalanceBasisChange}/>
        </div>
        {!issue && 'amount' in balance && <>
          {!confirmed && !dated && balance.split && <small>Estimated capital {show(balance.split.capital,balanceBasis)} · Accrued interest {show(balance.split.interest,balanceBasis)}</small>}
          {remaining!==undefined && <small>{remaining} scheduled {remaining===1?'instalment':'instalments'} after this date</small>}
          <small>Ask your lender for a settlement quote.</small>
        </>}
        {futureStatement ? <small>The saved statement is dated in the future.</small> :
          'issue' in balance && !issue && <small>{balance.issue}</small>}
        {dated && !futureStatement && (asAt!==saved.day
          ? <button type="button" className={ui.textAction} onClick={()=>onDateChange(saved.day)}>
              View statement · {formatFinanceDate(saved.day)} · {show(saved.amount,balanceBasis)}
            </button>
          : <small>Statement · {formatFinanceDate(saved.day)}
              {!issue && scheduled && 'amount' in scheduled && ' · Estimate '+show(scheduled.amount,balanceBasis)}</small>)}
        {forecast && <small role="status">Future estimate only. Choose today or an earlier date to confirm.</small>}
      </div>
      {confirmation}
      {balloon && <div>Final balloon · <b>{balloon}</b>
        {daysToBalloon>=0 && daysToBalloon<=60 && <small role="status">{daysToBalloon===0 ? 'Balloon due today' : 'Balloon due in '+daysToBalloon+(daysToBalloon===1?' day':' days')}</small>}</div>}
      <label className={`${ui.field} ${ui.balanceDate}`}><span>{confirmed ? 'Statement date' : 'As at'}</span><DateInput value={asAt} onValueChange={onDateChange}/></label>
      {data.needsFacility && <small>Save the shared agreement first.</small>}
    </section>
  </aside>;
}
