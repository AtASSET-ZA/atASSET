'use client';

import {paperworkPlaceholder} from './paperwork-input-copy';
import {scheduledAmountExVat} from '../lib/insurance-schedule';
import {useId, useRef, useState} from 'react';
import {accountingMoneyBasis, purchaseExVat, purchaseInclVat, treatmentChoices} from '../lib/accounting-paperwork';
import type {Answers, PaperworkField} from '../lib/register-paperwork';
import GroupedCurrencyInput, {formatCurrencyInput} from './GroupedCurrencyInput';
import AssetChoiceCards, {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import choice from './asset-register/AssetChoiceCards.module.css';
import fieldStyle from './AssetDetailChoiceField.module.css';

import {RecordedVatBasis, shortVatBasis, TermsSwitch} from './asset-register/AssetVatPicker';
import layout from '../app/asset-register/asset-update-refinements.module.css';
type Props = {field: PaperworkField; answers: Answers; change: (key: string, value: string) => void};

const descriptions: Record<string,string> = {
  'Fixed asset':'Kept for long-term use', Inventory:'Held as stock for sale', Expensed:'Recorded as an expense',
  'Biological asset':'Living agricultural asset', 'Investment property':'Rent or capital growth',
  Other:'Enter a treatment', 'Needs review':'Confirm later',
};
const accountingCaptions: Record<string, Record<string, string>> = {
  inUse: {Yes:'Still used by the business', No:'No longer in use', Unknown:'Confirm with the owner'},
  disposition: {Held:'Still held by the business', Disposed:'Sold or otherwise disposed of', Unknown:'Confirm with the owner'},
  depreciates: {Yes:'Depreciation applies in the books', No:'No depreciation applies', Unknown:'Confirm with the accountant'},
  fullyDepreciated: {Yes:'Depreciation is complete', No:'Depreciation is incomplete', Unknown:'Check the asset schedule'},
  method: {
    'Straight-line':'Equal amounts over time',
    'Diminishing balance':'A rate on the remaining value',
    'Units of production':'Based on usage or output',
    Other:'Enter the method used',
    'To confirm':'Check the asset schedule',
  },
};

export const accountingHints:Record<string,string> = {
  inUse:'Is the business still using this asset?',
  disposition:'Choose the current disposal status in your records.',
  depreciates:'Check whether depreciation applies under the recorded accounting treatment.',
  fullyDepreciated:'Does the asset schedule show that depreciation is complete?',
  method:'Choose the method used in the asset’s depreciation schedule.',
};

export function accountingChoiceCaption(key: string, value: string) {
  return accountingCaptions[key]?.[value] ?? (key === 'method' ? 'Previously recorded method' : undefined);
}

const inlineMoneyFields = new Set(['acquisitionCost', 'residual', 'carrying', 'accumulated', 'scheduledAmount']);
const documentVatChoices = ['', 'Excluding VAT', 'Including VAT', 'No VAT', 'Unknown'].map(value => ({
  value, label: value || 'Choose VAT',
}));

function DocumentVatControl({label, basis, disabled, onChange}: {
  label:string; basis:string; disabled?:boolean; onChange:(basis:string)=>void;
}) {
  const [choosing,setChoosing] = useState(false);
  const pressedAt = useRef<number | null>(null);
  const hint = 'Click to switch VAT. Hold, right-click or press the down arrow for all recorded VAT bases.';
  return <>
    <div className={ui.documentVatControl}
      onPointerDown={event=>{pressedAt.current=event.button===0 ? event.timeStamp : null;}}
      onPointerCancel={()=>{pressedAt.current=null;}}
      onContextMenu={event=>{event.preventDefault(); if (!disabled) setChoosing(true);}}
      onKeyDown={event=>{
        if (!disabled && (event.key==='ArrowDown' || event.key==='ContextMenu' || (event.shiftKey && event.key==='F10'))) {
          event.preventDefault(); event.stopPropagation(); setChoosing(true);
        }
      }}
      onClickCapture={event=>{
        const held=event.detail>0 && pressedAt.current!==null && event.timeStamp-pressedAt.current>=550;
        pressedAt.current=null;
        if (held && !disabled) { event.stopPropagation(); setChoosing(true); }
      }}>
      <TermsSwitch label={label+' VAT'} checked={basis==='Including VAT'} caption={shortVatBasis(basis)}
        description={hint} disabled={disabled} onChange={included=>onChange(included ? 'Including VAT' : 'Excluding VAT')}/>
    </div>
    {choosing && <AssetChoiceDialog title={label+' VAT basis'} value={basis} options={documentVatChoices}
      onBack={()=>setChoosing(false)} onClose={()=>setChoosing(false)}
      onSelect={next=>{onChange(next);setChoosing(false);}}/>}
  </>;
}

export function PaperworkMoneyField({field, answers, change, disabled, shareTitle, className = ''}: Props & {disabled?:boolean; shareTitle?:string; className?:string}) {
  const id = useId();
  const purchase = field.key === 'acquisitionCost';
  const insurance = field.key === 'scheduledAmount' || field.key === 'assetGroupAmount';
  const basisKey = insurance ? 'vatBasis' : accountingMoneyBasis[field.key];
  const basis = answers[basisKey] ?? ((purchase || insurance) && answers[field.key] ? 'Excluding VAT' : '');
  const groupShare = shareTitle !== undefined;
  const inline = groupShare || inlineMoneyFields.has(field.key);
  const gross = purchase && basis === 'Including VAT';
  const amount = answers[field.key] || '';
  const entryBasis = inline && !basis && !amount ? (insurance ? 'Including VAT' : 'Excluding VAT') : basis;
  const display = gross ? purchaseInclVat(amount, answers.acquisitionGross) : amount;
  const label = groupShare ? 'Insured for' : purchase ? 'Acquisition cost' : field.label;
  // Retain the decimal point and trailing zeroes until the user finishes typing.
  const [draft, setDraft] = useState<{basis:string; amount:string; text:string}>();
  function setBasis(value: string) {
    setDraft(undefined);
    change(basisKey,value);
  }
  function enter(text: string) {
    const entered = text.replace(/\.$/, '');
    const stored = gross ? purchaseExVat(entered) : entered;
    setDraft({basis:entryBasis, amount:stored, text});
    if (purchase) {
      change('acquisitionGross', gross ? entered : '');
    }
    if (purchase || insurance || (entered && entryBasis !== basis)) change(basisKey,entryBasis);
    change(field.key, stored);
  }
  const residual=field.key==='residual';
  const amountHint = field.key === 'carrying' ? 'Carrying amount on the reporting date.' :
    field.key === 'accumulated' ? 'Total depreciation recorded up to that date.' : 'Amount as recorded';
  const amountInput=<div className={inline ? ui.loanAmount : layout.currencyControl}><span aria-hidden="true">R</span>
    <GroupedCurrencyInput disabled={disabled} id={id} maxLength={19} placeholder={paperworkPlaceholder(field.key, answers)} aria-describedby={residual || (!purchase && !insurance) ? id+'-hint' : undefined}
      value={draft?.amount === amount && draft.basis === basis ? draft.text : display}
      onBlur={()=>setDraft(undefined)} onValueChange={enter}/>
  </div>;
  return <div data-group-share={groupShare || undefined} className={`${ui.field} ${groupShare ? '' : layout.vatValueField} ${inline ? ui.inlineMoneyField : ''} ${field.key==='scheduledAmount' ? ui.sumInsured : ''} ${className}`}>
    {groupShare && <strong className={ui.shareAssetName}>{shareTitle}</strong>}
    <label htmlFor={id}>{label}</label>
    <div className={inline ? ui.loanRow : layout.vatValueRow} data-residual={residual || undefined}>
      {amountInput}
      {groupShare ? <TermsSwitch label={label+' VAT'} checked={entryBasis==='Including VAT'}
        caption={shortVatBasis(entryBasis)} disabled={disabled}
        onChange={included=>setBasis(included ? 'Including VAT' : 'Excluding VAT')}/> : inline ? <DocumentVatControl label={label} basis={entryBasis} disabled={disabled} onChange={setBasis}/> :
        <RecordedVatBasis label={label+' VAT'} value={basis} disabled={disabled} onChange={setBasis}/>}
    </div>
    {gross && amount !== '' && <small className={ui.moneyHint}>R {formatCurrencyInput(amount)} excl. VAT</small>}
    {purchase && basis === 'Unknown' && <small className={ui.moneyHint}>Enter the VAT-exclusive amount</small>}
    {insurance && !groupShare && basis === 'Including VAT' && amount && <small className={ui.moneyHint}>R {formatCurrencyInput(scheduledAmountExVat(amount,basis))} excl. VAT at 15%</small>}
    {insurance && basis === 'Unknown' && <small className={ui.moneyHint}>Excluded from VAT-exclusive totals</small>}
    {residual ? <small id={id+'-hint'} className={ui.fieldHelp}>
      {answers.fullyDepreciated!=='Yes' && ['Straight-line','Diminishing balance'].includes(answers.method)
        ? 'For estimates, enter the value at the end of useful life. Enter R0 if zero.'
        : 'Enter the estimated value at the end of the asset’s useful life, if recorded.'}
    </small> :
      !purchase && !insurance && <small id={id+'-hint'} className={ui.moneyHint}>{amountHint}</small>}
  </div>;
}

export function AccountingTreatmentField({answers, change}: Omit<Props,'field'>) {
  const [open,setOpen] = useState(false);
  const current=answers.treatment || '';
  const shown=current==='Other' && answers.customTreatment ? answers.customTreatment : choiceLabel(current);
  return <div className={ui.field}>
    <span>Accounting treatment</span>
    <button type="button" className={fieldStyle.trigger + ' ' + choice.questionTrigger} data-answered={Boolean(current)} aria-haspopup="dialog" aria-expanded={open}
      aria-label={'Accounting treatment — '+(shown || 'Choose an option')} onClick={()=>setOpen(true)}>
      <span>{shown || 'Choose an option'}</span>
    </button>
    {open && <AccountingTreatmentDialog answers={answers} onClose={()=>setOpen(false)} onSave={(value,custom)=>{
      change('treatment',value);
      if (custom || answers.customTreatment) change('customTreatment',custom);
      setOpen(false);
    }}/>}
  </div>;
}

const choiceLabel = (value:string) => value==='Needs review' ? 'Ask my accountant' : value;

export function AccountingTreatmentDialog({answers,onSave,onClose,onExitToCard,pulseOnOpen,busy=false,error}: {
  pulseOnOpen?:boolean;
  onExitToCard?: (dirty:boolean)=>void;
  answers:Answers; onSave:(value:string,custom:string)=>void; onClose:()=>void; busy?:boolean; error?:string;
}) {
  const current = answers.treatment || '';
  const [stage,setStage] = useState<'choice'|'other'|'manual'>('choice');
  const [pending,setPending] = useState(current);
  const [name,setName] = useState(answers.customTreatment || '');
  const id = useId();
  const exit = onExitToCard ? () => onExitToCard(pending !== current || name !== (answers.customTreatment || '')) : onClose;
  const options=treatmentChoices(answers.specialistTreatment,current).map(value=>({value,label:choiceLabel(value),description:descriptions[value]}));
  if (stage==='choice') return <AssetChoiceDialog title="How is this recorded in your books?" subtitle="Choose the treatment used for this asset in your accounts."
    singleLine wrapDescriptions value={pending} options={options} busy={busy} error={error} pulseOnOpen={pulseOnOpen || Boolean(onExitToCard)} onClose={exit} onBack={onClose}
    onSelect={value=>{setPending(value);if(value==='Other')setStage('other');}}
    confirmAction={<button type="button" className={choice.confirmButton} disabled={busy || !pending} onClick={()=>pending==='Other' ? setStage('other') : onSave(pending,'')}>Save choice</button>}/>;
  if (stage==='other') return <AssetChoiceDialog title="Other treatment" subtitle="Select the saved treatment or enter its name as it appears in the books."
    singleLine wrapDescriptions busy={busy} error={error} value="" options={[
      ...(answers.customTreatment ? [{value:'saved',label:answers.customTreatment,description:'Current treatment'}] : []),
      {value:'manual',label:'Enter manually',description:'Enter the treatment name'},
    ]} onSelect={value=>value==='saved' ? onSave('Other',answers.customTreatment) : setStage('manual')} onBack={()=>setStage('choice')} onClose={exit}/>;
  return createPortal(<LeadActionDialog title="Enter treatment" assetTitle="Use the name shown in the accounting records." busy={busy} onClose={exit}
    footer={<><button type="button" disabled={busy} className={choice.back} onClick={()=>setStage('other')}>Back</button>
      <button type="submit" form={id} className={choice.confirmButton} disabled={busy || !name.trim()}>Save treatment</button></>}>
    <form id={id} onSubmit={event=>{event.preventDefault();if(!busy && name.trim())onSave('Other',name.trim());}}>
      <label className={choice.typeName + ' ' + ui.manualField}><span>Treatment name</span><input autoFocus required disabled={busy} maxLength={80} value={name} onChange={event=>setName(event.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
    </form>
  </LeadActionDialog>,document.body);
}
