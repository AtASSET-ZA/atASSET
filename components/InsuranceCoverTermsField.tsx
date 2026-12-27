'use client';
import AtAssetSelect from './AdminSelect';
import PaperworkDiscardDialog from './PaperworkDiscardDialog';
import {useEffect,useId,useRef,useState, type ReactNode} from 'react';
import {pulseRegisterField} from './asset-register/RegisterFieldPulse';
import type {Answers} from '../lib/register-paperwork';
import {agriculturalMotor,liabilityOnly} from '../lib/asset-insurance-cover';
import {termCopy} from './insurance-paperwork-copy';
import {coverTerms,describeCoverTerm,coverTermChoices,replaceCoverTerm,withoutVehicleValues,type CoverTerm} from '../lib/insurance-cover-terms';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import InsuranceExcessInput from './InsuranceExcessInput';
import {formatInsuranceExcess} from '../lib/insurance-excess';
import {scheduleVatLabel} from '../lib/insurance-schedule';
import GroupedCurrencyInput, {formatCurrencyInput} from './GroupedCurrencyInput';
import {paperworkDate} from '../lib/paperwork-date';
import DateInput from './DateInput';
import controls from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import cards from '../app/my-invoices/cost-categories.module.css';

import editor from './InsuranceCoverTermsField.module.css';

export type CoverTermSaveControls = {save:(value:string)=>Promise<boolean>; error?:string};

function LimitBasisPicker({term, onChange, label}:{term:CoverTerm;onChange:(value:CoverTerm)=>void;label:string}) {
  const [next,setNext] = useState('');
  function apply(basis:string,keep:boolean) {
    const updated={...term,basis};
    if (!keep) { delete updated.limit; delete updated.percent; delete updated.percentOf; }
    if (basis!=='Other') delete updated.basisWording;
    if (basis==='No separate limit shown') {
      delete updated.limit; delete updated.percent; delete updated.percentOf; delete updated.declared;
      delete updated.scope; delete updated.period;
    }
    onChange(updated);
    setNext('');
  }
  const captions:Record<string,string> = termCopy.basis.captions;
  return <>
    <AssetChoiceCards className={ui.field+" "+editor.basis} singleLine wrapDescriptions label={label}
      value={term.basis || ''} placeholder="Choose the limit basis" subtitle={termCopy.basis.subtitle}
      options={coverTermChoices.basis.map(value=>({value,label:value==='To confirm' ? 'Unsure' : value,description:captions[value]}))}
      onChange={basis=>{
        if (basis!==term.basis && (term.limit || term.percent || basis==='No separate limit shown' && (term.declared || term.scope || term.period))) setNext(basis);
        else apply(basis,true);
      }}/>
    {next && <AssetChoiceDialog title={next==='No separate limit shown' ? 'Clear the recorded limit details?' : 'Does the existing limit still apply?'} subtitle={
      next==='No separate limit shown' ? 'Clear the figures and scope previously recorded for this cover.' : [term.limit && 'R '+Number(term.limit).toLocaleString('en-ZA'),term.percent && term.percent+'%'].filter(Boolean).join(' · ')+' is recorded. Check the schedule for '+next+'.'}
      singleLine wrapDescriptions value="" options={[
        {value:'keep',label:'Keep existing limit',description:'The schedule confirms the same limit'},
        {value:'clear',label:'Clear existing limit',description:'Enter a new limit if one applies'},
      ].filter(option=>next!=='No separate limit shown' || option.value==='clear')} onSelect={v=>apply(next,v==='keep')} onBack={()=>setNext('')} onClose={()=>setNext('')}/>}
  </>;
}

type FigureKey = 'limit' | 'percent' | 'declared';

function figureError(key:FigureKey, value='') {
  if (!value) return '';
  if (key==='percent') {
    return /^\d{1,12}(\.\d{1,2})?$/.test(value) && Number(value)<=100 ? '' : 'Enter 0 to 100, with up to two decimal places.';
  }
  return /^\d{1,12}(\.\d{1,2})?$/.test(value) ? '' : 'Enter a rand amount with up to 12 digits and two decimal places.';
}

function FigureField({name,label,value,onChange,units}:{name:FigureKey;label:string;value?:string;onChange:(value:string)=>void;units?:ReactNode}) {
  const id=useId();
  const hintId=id+'-error';
  const error=figureError(name,value);
  const props={id,name,'aria-invalid':Boolean(error) || undefined,'aria-describedby':error ? hintId : undefined};
  return <div className={editor.field}>
    <label htmlFor={id}>{label}</label>
    <div className={units ? editor.limitInput : editor.figure}>
      {!units && <span aria-hidden="true">{name==='percent' ? '%' : 'R'}</span>}
      {name==='percent'
        ? <input {...props} inputMode="decimal" placeholder="Enter percentage" value={value ?? ''} onChange={event=>onChange(event.target.value.replace(',','.'))}/>
        : <GroupedCurrencyInput {...props} placeholder="Enter amount" value={value} onValueChange={onChange}/>}
      {units}
    </div>
    {error && <small id={hintId} className={ui.fieldError}>{error}</small>}
  </div>;
}

function LimitFigures({term,onChange}:{term:CoverTerm;onChange:(key:FigureKey,value:string)=>void}) {
  const [unit,setUnit]=useState<'limit'|'percent'>(term.percent && !term.limit ? 'percent' : 'limit');
  const other=unit==='limit' ? 'percent' : 'limit';
  const label=term.basis==='First loss' ? 'First-loss limit' : 'Scheduled limit';
  return <div className={editor.limits}>
    <FigureField name={unit} label={label} value={term[unit]} onChange={value=>onChange(unit,value)} units={
      <div className={editor.units} role="group" aria-label="Limit unit">
        <button type="button" aria-label="Rand" aria-pressed={unit==='limit'} onClick={()=>setUnit('limit')}>R</button>
        <button type="button" aria-label="Percentage" aria-pressed={unit==='percent'} onClick={()=>setUnit('percent')}>%</button>
      </div>}/>
    {term[other] && <FigureField name={other} label={other==='limit' ? 'Additional rand limit' : 'Additional percentage'}
      value={term[other]} onChange={value=>onChange(other,value)}/>}
  </div>;
}

function TermGroup({title,summary,initiallyOpen=false,children}:{title:string;summary:string;initiallyOpen?:boolean;children:ReactNode}) {
  return <details className={editor.group} open={initiallyOpen}>
    <summary><strong>{title}</strong><small>{summary || 'Optional'}</small></summary>
    <div className={editor.groupBody}>{children}</div>
  </details>;
}

function OptionalCoverField({action,value,children}:{action:string;value?:string;children:ReactNode}) {
  const [editing,setEditing]=useState(Boolean(value));
  const field=useRef<HTMLDivElement>(null);
  return <div ref={field}>
    {editing || value ? children : <button type="button" className={editor.addTerm} onClick={()=>{
      setEditing(true);
      requestAnimationFrame(()=>field.current?.querySelector('input')?.focus());
    }}>{action}</button>}
  </div>;
}

export default function InsuranceCoverTermsField({covers,value,onChange,allowGroup,policy,openOnMount,shortcut,onExit,coverTermSave}:{
  covers:string; value:string; onChange:(value:string)=>void; allowGroup:boolean; policy:Answers;
  openOnMount?:boolean; shortcut?:string; onExit?:()=>void; coverTermSave?:CoverTermSaveControls;
}) {
  const formId=useId();
  const names=covers.split('\n').filter(Boolean);
  const singleCover=names.length===1 ? names[0] : '';
  const terms=coverTerms(value);
  // Only a cover that still belongs to this recipient's live record can be opened directly.
  const requested=shortcut?.startsWith('Cover terms · ') ? shortcut.slice('Cover terms · '.length) : '';
  const entry=requested ? names.find(name=>name===requested) || '' : singleCover;
  const [view,setView]=useState<'closed'|'choose'|'edit'>(openOnMount ? (entry ? 'edit' : 'choose') : 'closed');
  const [draft,setDraft]=useState<CoverTerm>(()=>terms.find(t=>t.cover===entry) || {cover:entry});
  useEffect(()=>{
    if (!shortcut || !entry) return;
    const frame=requestAnimationFrame(()=>{
      const target=document.getElementById(formId)?.querySelector<HTMLElement>('details[open] button:enabled,details:not([open]) summary');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'nearest'});
      pulseRegisterField(target);
    });
    return ()=>cancelAnimationFrame(frame);
  },[shortcut,entry,formId]);
  const [error,setError]=useState('');
  const [confirmDiscard,setConfirmDiscard]=useState(false);
  const savingRef=useRef(false);
  const [saving,setSaving]=useState(false);
  function change(key:Exclude<keyof CoverTerm,'cover'>,text:string) {
    setDraft(previous=>{
      const next={...previous,[key]:text};
      if (!text) {
        delete next[key];
        if (key==='percent') delete next.percentOf;
        if (key==='excess') delete next.excessMode;
      }
      return next;
    });
    setError('');
  }
  const close=()=>{setView('closed');setError('');if (openOnMount) onExit?.();};
  function requestClose() {
    const saved = terms.find(term => term.cover === draft.cover) || {cover:draft.cover};
    const keys = Object.keys({...saved,...draft}) as (keyof CoverTerm)[];
    if (coverTermSave && keys.some(key => (draft[key] || '') !== (saved[key] || ''))) setConfirmDiscard(true);
    else close();
  }
  async function applyTerms() {
    if (savingRef.current) return;
    try {
      if (!vehicleLiability) {
        const invalid=(['limit','percent','declared'] as const).find(key=>figureError(key,draft[key]));
        if (invalid) {
          const input=document.getElementById(formId)?.querySelector<HTMLInputElement>('input[name="'+invalid+'"]');
          const group=input?.closest('details');
          if (group) group.open=true;
          input?.focus();
          return;
        }
      }
      const updated=replaceCoverTerm(terms,vehicleLiability ? withoutVehicleValues(draft) : draft);
      if (coverTermSave) {
        savingRef.current=true;
        setSaving(true);
        setError('');
        if (await coverTermSave.save(updated)) setView('closed');
      } else {
        onChange(updated);
        close();
      }
    } catch(e) {setError(e instanceof Error ? e.message : 'Check the terms.');}
    finally {savingRef.current=false; setSaving(false);}
  }
  function choice(key:keyof typeof coverTermChoices,label:string) {
    const copy:{subtitle:string;captions:Record<string,string>} = termCopy[key];
    return <AssetChoiceCards singleLine wrapDescriptions subtitle={copy.subtitle} className={ui.field+" "+ui.fieldBox} label={label} value={draft[key] || ''}
      options={coverTermChoices[key].filter(v=>v!=='Group' || allowGroup).map(v=>({value:v,label:v,description:copy.captions[v]}))}
      confirmLabel="Save choice" onChange={text=>change(key,text)}/>;
  }
  function editCover(name:string) {
    setDraft(terms.find(term=>term.cover===name) || {cover:name});
    setView('edit');
  }
  const isLiability=liabilityOnly({...policy,cover:draft.cover});
  const vehicleLiability=draft.cover==='Third party only' || draft.cover===agriculturalMotor && policy.agriculturalMotorLevel==='Third party only';
  const hasLimit=Boolean(draft.limit || draft.percent || draft.scope || draft.period);
  const sum=(policy.cover || '').split('\n').filter(name=>!liabilityOnly({...policy,cover:name})).length===1 && policy.listing==='Individually' && policy.scheduledAmount
    ? 'R '+formatCurrencyInput(policy.scheduledAmount) : '';
  const sharedLimit = policy.listing==='Under a group' && draft.scope!=='Group'
    ? coverTerms(policy.scheduleCoverLimits).find(term=>term.cover===draft.cover) : undefined;
  const vatLabel=scheduleVatLabel(policy.vatBasis);
  const showFigures=draft.basis!=='No separate limit shown' && (['First loss','Specific limit','Other'].includes(draft.basis || '') ||
    draft.basis==='Full value' && !sum || Boolean(draft.limit || draft.percent));
  const policyDate=policy.insuranceStartDate;
  const limitSummary=[draft.basis==='To confirm' ? 'Unsure' : draft.basis,
    draft.limit && 'R '+formatCurrencyInput(draft.limit),draft.percent && draft.percent+'%'].filter(Boolean).join(' · ');
  const specialSummary=[draft.wording && 'Wording',draft.excess && 'Cover excess',draft.effective && 'Start date'].filter(Boolean).join(' · ');
  const motorLevel=draft.cover===agriculturalMotor && policy.agriculturalMotorLevel;
  if (!names.length) return <p>The owner manages these group terms.</p>;
  return <div className={ui.field}>
    {!openOnMount && <button type="button" className={controls.secondaryButton} onClick={()=>singleCover ? editCover(singleCover) : setView('choose')}>
      {singleCover ? 'Edit '+singleCover+' terms' : 'Choose cover'}
    </button>}
    {view==='choose' && <AssetChoiceDialog pulseOnOpen={!!shortcut} title="Cover terms" subtitle="Choose a confirmed cover to record its limits, wording or dates." singleLine wrapDescriptions value="" options={names.map(name=>({value:name,label:name,description:terms.find(t=>t.cover===name)?.basis || (terms.some(t=>t.cover===name) ? 'Review recorded terms' : 'Add terms from the schedule')}))}
      onSelect={editCover} onClose={close} onBack={close}/>}
    {view==='edit' && createPortal(<LeadActionDialog className={cards.categoryDialog+' '+editor.dialog}
      title={draft.cover+' terms'} assetTitle="Use the terms on your policy schedule."
      busy={saving} onClose={requestClose} footer={coverTermSave ? <>
        <button type="submit" form={formId} data-cover-terms-save className={controls.primaryButton} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </> : <><button type="button" className={controls.secondaryButton} onClick={()=>{setError('');setView(singleCover ? 'closed' : 'choose');}}>Back</button>
        <button type="submit" form={formId} className={controls.primaryButton}>Apply terms</button></>}>
      <form id={formId} className={editor.form} onSubmit={event=>{event.preventDefault();event.stopPropagation();void applyTerms();}}>
        <fieldset className={editor.fields} disabled={saving}>
        <dl className={editor.primary} aria-label="Saved policy details">
          {[
            ['Motor cover level',motorLevel],
            ['Valuation basis',!isLiability && (policy.basis || 'Unrecorded')],
            ['Asset excess',formatInsuranceExcess(policy.excess || '') || 'Unrecorded'],
            ['Liability limit',isLiability && policy.liabilityLimit && 'R '+formatCurrencyInput(policy.liabilityLimit)],
            ['Asset sum insured',!isLiability && sum && sum+' '+vatLabel],
            ['Shared cover limit',sharedLimit && describeCoverTerm(sharedLimit)],
            ['Schedule group',policy.listing==='Under a group' && policy.group],
            ['Group limit',policy.listing==='Under a group' && policy.groupLimit && 'R '+formatCurrencyInput(policy.groupLimit)],
          ].map(([label,detail])=>detail ? <div key={String(label)}><dt>{label}</dt><dd>{detail}</dd></div> : null)}
          {(draft.effective || policyDate) && <div><dt>Effective from</dt><dd>{paperworkDate(draft.effective || policyDate)}
            {!draft.effective && <small>Policy start date</small>}</dd></div>}
        </dl>
        {draft.scope==='Group' && policy.groupAssetIds?.includes(',') &&
          <small>Changes to this limit apply to all {policy.groupAssetIds.split(',').length} assets on this schedule entry.</small>}
        {!isLiability && <TermGroup title="Cover limit" summary={limitSummary} initiallyOpen>
          <div className={editor.grid}>
            <LimitBasisPicker label="Limit basis" term={draft} onChange={setDraft}/>
            {showFigures && <LimitFigures key={draft.basis} term={draft} onChange={change}/>}
          </div>
          {draft.basis==='Other' && <label className={editor.field+" "+ui.fieldBox}><span>Limit basis as worded on the schedule</span>
            <input maxLength={600} value={draft.basisWording || ''} onChange={e=>change('basisWording',e.target.value)}/></label>}
          {draft.basis==='Full value' && !draft.limit && !draft.percent && sum && <p className={editor.recordedSum}>Recorded sum insured <span><strong>{sum}</strong> {vatLabel}</span></p>}
          {draft.percent && <label className={editor.field+" "+ui.fieldBox}><span>What does this percentage apply to?</span>
            <input maxLength={600} placeholder="e.g. the declared value of the group" value={draft.percentOf || ''} onChange={e=>change('percentOf',e.target.value)}/></label>}
          {(draft.basis==='First loss' || draft.declared) && <FigureField name="declared" label="Total declared value, if shown on the schedule" value={draft.declared} onChange={value=>change('declared',value)}/>}
          {(hasLimit || draft.basis==='Full value' && sum) && <div className={editor.grid}>
            {choice('scope','Applies to')}{choice('period','Limit period')}
          </div>}
        </TermGroup>}
        {isLiability && (!vehicleLiability || policy.liabilityLimit || draft.scope || draft.period) && <TermGroup title="Liability limit details" summary={[limitSummary,draft.scope,draft.period].filter(Boolean).join(' · ')}>
          {!vehicleLiability && <LimitFigures term={draft} onChange={change}/>}
          {!vehicleLiability && draft.percent && <label className={editor.field+" "+ui.fieldBox}><span>What does this percentage apply to?</span>
            <input maxLength={600} value={draft.percentOf || ''} onChange={e=>change('percentOf',e.target.value)}/></label>}
          {(hasLimit || policy.liabilityLimit) && <div className={editor.grid}>
            {choice('scope','Applies to')}{choice('period','Limit period')}
          </div>}
        </TermGroup>}
        <TermGroup title="Special terms" summary={specialSummary}>
          <label className={editor.field+" "+ui.fieldBox}><span>Special conditions for this cover</span>
            <textarea name="wording" placeholder="Enter the wording from your schedule" maxLength={600} rows={2} value={draft.wording || ''} onChange={e=>change('wording',e.target.value)}/>
          </label>
          <div className={editor.grid}>
            <OptionalCoverField action="Add cover excess" value={draft.excess}>
              <label className={editor.field}><span>Cover excess</span>
                <InsuranceExcessInput value={draft.excess || ''} maxLength={600} onChange={text=>change('excess',text)}/>
              </label>
            </OptionalCoverField>
            {draft.excess && <label className={editor.field+" "+ui.fieldBox}><span>How does this excess apply?</span>
              <AtAssetSelect value={draft.excessMode || ''} onChange={event=>change('excessMode',event.target.value)}>
                <option value="">Choose if known</option>
                <option value="Replaces">Replaces the asset excess</option>
                <option value="Additional">Adds to the asset excess</option>
              </AtAssetSelect>
            </label>}
            <OptionalCoverField action={policyDate ? 'Change start date' : 'Add start date'} value={draft.effective}>
              <label className={editor.field}><span>Cover start date</span>
                <DateInput value={draft.effective || ''} onValueChange={text=>change('effective',text)}/></label>
            </OptionalCoverField>
          </div>
        </TermGroup>
        {draft.confirmed && <small>Last confirmed · {paperworkDate(draft.confirmed)}</small>}
        {draft.updated && <small>Last updated · {paperworkDate(draft.updated)}</small>}
        </fieldset>
        {(error || coverTermSave?.error) && <p className={ui.fieldError} role="alert">{error || coverTermSave?.error}</p>}
      </form>
    </LeadActionDialog>,document.body)}
    {confirmDiscard && <PaperworkDiscardDialog onKeep={()=>setConfirmDiscard(false)} onDiscard={()=>{setConfirmDiscard(false);close();}}/>}
  </div>;
}
