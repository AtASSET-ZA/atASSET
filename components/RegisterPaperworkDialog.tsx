'use client';
import {editorQuestionVisible} from '../lib/paperwork-permissions';
import PaperworkDiscardDialog from './PaperworkDiscardDialog';
import {insuranceTopic,insuranceTopics} from '../lib/shared-insurance-card';
import {formatCurrencyInput} from '../lib/grouped-currency';
import {scheduleVatLabel} from '../lib/insurance-schedule';
import {insuranceChangeIssue} from '../lib/insurance-validation';
import {liabilityOnly} from '../lib/asset-insurance-cover';
import SharedPaperworkDialog from './leads/SharedPaperworkDialog';
import {insuranceReview} from '../lib/paperwork-review';
import {usePaperworkGuidance,useSharedPaperworkShortcut} from './usePaperworkGuidance';
import { Fragment, useEffect, useState, useRef } from 'react';
import { createPortal } from './WebsitePortal';
import SharedPaperworkDocuments from './documents/SharedPaperworkDocuments';
import {PaperworkCardContext} from './asset-register/paperworkCardLayout';
import {useLeadDialog} from './leads/useLeadDialog';
import {PaperworkPanel,QUICK_INSURANCE_STATUS_OPTIONS,taskQuestions} from './AssetPaperworkFields';
import PaperworkTaskHeader from './PaperworkTaskHeader';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import layout from '../app/asset-register/asset-update-refinements.module.css';
import account from '../app/account/page.module.css';
import { RegisterPaperworkField } from './RegisterPaperworkRecord';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import { actionFields, paperworkFields, includeInsurancePremiumPeriods, validateAnswers, type Answers } from '../lib/register-paperwork';
import ui from './AssetPaperworkFields.module.css';

import styles from '../app/asset-register/page.module.css';

type InsuranceRecord = {answers:Answers;version:string;linkedSchedule?:boolean;allowedFields?:string[]};

function conflictValue(key:string, answers:Answers) {
  if (key!=='scheduledAmount' && key!=='assetGroupAmount') return answers[key] || 'Empty';
  const amount=answers[key] ? 'R '+formatCurrencyInput(answers[key]) : 'No amount';
  return amount+' '+scheduleVatLabel(answers.vatBasis);
}
type Props = {
  shortcutField?:string;
  asset:{id:string;title:string}; subtitle?:string; section:'insurance'|'finance'|'accounting'; canUploadDocuments?:boolean; canDownload?:boolean;
  onClose:()=>void; onSaved:(asset?:RegisterAsset)=>void; share:{token:string;action:string;field?:string};
};

export default function RegisterPaperworkDialog(props:Props) {
  if (props.section==='finance' || props.section==='accounting') {
    const {asset,share,onClose,onSaved}=props;
    return <SharedPaperworkDialog shortcutField={props.shortcutField} title={asset.title} subtitle={props.subtitle} assetId={asset.id}
      endpoint={'/api/asset-share-links/'+share.token+'/assets/'+asset.id} finance={props.section==='finance' ? share : undefined} accounting={props.section==='accounting' ? share : undefined}
      canUploadDocuments={Boolean(props.canUploadDocuments)} canDownload={Boolean(props.canDownload)}
      onClose={saved=>saved ? onSaved() : onClose()}/>;
  }
  return <InsurancePaperworkDialog {...props} section={props.section}/>;
}

function InsurancePaperworkDialog({shortcutField,asset,section,onClose,onSaved,share,canUploadDocuments=false,canDownload=false}:Props & {section:'insurance'}) {
  const [record,setRecord] = useState<InsuranceRecord | null>(null);
  const initial=useRef<Answers>({});
  const saving=useRef(false);
  const savedOnPage=useRef(false);
  const needsRefresh=useRef(false);
  const [conflicts,setConflicts]=useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [followUp,setFollowUp] = useState('');
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const permitted=actionFields(section,share.action).filter(key=>!record?.allowedFields || record.allowedFields.includes(key));
  const endpoint = '/api/asset-share-links/'+share.token+'/assets/'+asset.id+'/role-paperwork?action='+encodeURIComponent(share.action);
  useEffect(() => {
    const controller = new AbortController();
    savedOnPage.current=false;
    needsRefresh.current=false;
    setFollowUp('');
    setConflicts([]);
    setRecord(null);
    setError('');
    fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async response => {
      if (!response.ok) throw Error('Could not load the saved details.');
      const data=await response.json();initial.current=data.answers;setRecord(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  },[endpoint,attempt]);
  function change(key:string,value:string) {
    setFollowUp('');
    setRecord(previous => previous && {...previous,answers:{...previous.answers,[key]:value}});
    setError('');
  }
  const [discard,setDiscard]=useState(false);
  function finish() {
    if (savedOnPage.current) onSaved();
    else onClose();
  }
  function exit() {
    if (record && permitted.some(key=>(record.answers[key] ?? '')!==(initial.current[key] ?? ''))) setDiscard(true);
    else finish();
  }
  async function save(overrides:Answers = {}):Promise<boolean> {
    if (!record || saving.current || conflicts.length) return false;
    // A partially typed date emits an empty value. Never submit that as a deletion.
    if (editor.current?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity()===false) return false;
    saving.current=true;
    setBusy(true);
    try {
      const submitted={...record.answers,...overrides};
      const answers = Object.fromEntries(Object.entries(submitted).filter(([key])=>permitted.includes(key) && fields.some(field=>field.key===key && editorQuestionVisible(section,field,submitted,record.allowedFields))));
      const changes = Object.fromEntries(Object.entries(answers).filter(([key,value])=>value!==(initial.current[key] ?? '')));
      includeInsurancePremiumPeriods(changes,answers);
      // A different VAT basis changes the meaning of the amount, even when only one field was edited.
      const amountKey=submitted.listing==='Under a group' || (!submitted.listing && record.allowedFields?.includes('assetGroupAmount')) ? 'assetGroupAmount' : 'scheduledAmount';
      const amountPair=[amountKey,'vatBasis'];
      const editsAmount=amountPair.some(key=>Object.hasOwn(changes,key));
      if (editsAmount) {
        if (!amountPair.every(key=>permitted.includes(key))) throw Error('Reopen the asset to check your insurance permissions.');
        for (const key of amountPair) changes[key]=answers[key] ?? '';
      }
      validateAnswers(section,changes);
      const issue=insuranceChangeIssue(initial.current,submitted);
      if (issue) throw Error(issue);
      if (!Object.keys(changes).length) {
        if (needsRefresh.current && await refreshSavedRecord()) return true;
        if (savedOnPage.current) onSaved();
        else onClose();
        return true;
      }
      const expected=editsAmount ? Object.fromEntries(Object.keys(changes).map(key=>[key,initial.current[key] ?? ''])) : undefined;
      const response = await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({version:record.version,answers:changes,expected})});
      const result = await response.json();
      if (response.status===409) {
        const latest=await fetch(endpoint,{cache:'no-store'});
        if (!latest.ok) throw Error(result.error);
        const fresh:InsuranceRecord=await latest.json();
        const clash=Object.keys(changes).filter(key=>(fresh.answers[key] || '')!==(initial.current[key] || '') && (fresh.answers[key] || '')!==changes[key]);
        if (editsAmount && (fresh.answers.listing!==submitted.listing || fresh.answers.insuranceStatus!=='Insured' || liabilityOnly(fresh.answers))) {
          initial.current=fresh.answers;
          setRecord(fresh);
          throw Error('The policy cover or listing changed. Reopen the asset to review the current amount.');
        }
        if (editsAmount && amountPair.some(key=>clash.includes(key))) {
          for (const key of amountPair) if (!clash.includes(key)) clash.push(key);
        }
        initial.current=fresh.answers;
        setRecord({...fresh,answers:{...fresh.answers,...changes}});
        setConflicts(clash);
        throw Error(clash.length ? 'Another edit changed the same information. Review the saved and entered values.' : 'Newer information loaded. Your edits are ready to save.');
      }
      if (!response.ok) throw Error(result.error || 'Could not save paperwork.');
      savedOnPage.current=true;
      initial.current=submitted;
      setRecord({...record,answers:submitted,version:result.version});
      needsRefresh.current=true;
      if (!await refreshSavedRecord()) onSaved(result.item);
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.'); return false; }
    finally {saving.current=false;setBusy(false);}
  }
  async function refreshSavedRecord() {
    const refreshed=await fetch(endpoint,{cache:'no-store'});
    if (!refreshed.ok) throw Error('The changes were saved. Retry to load the latest details.');
    const latest=await refreshed.json();
    initial.current=latest.answers;
    setRecord(latest);
    needsRefresh.current=false;
    setError('');
    const next=fieldsForRecord(latest).find(field=>!visibleFields.some(previous=>previous.key===field.key) && !latest.answers[field.key]);
    setFollowUp(next ? 'Saved. Continue with '+next.label.toLowerCase()+'.' : '');
    return Boolean(next);
  }
  const fields = paperworkFields.insurance.flat();
  const topic=share.field ? insuranceTopic(share.field) : undefined;
  const topicFields=share.field ? topic?.fields ?? [] : insuranceTopics.flatMap(item=>[...item.fields]);
  function fieldsForRecord(current:InsuranceRecord) {
    const allowed=actionFields(section,share.action).filter(key=>!current.allowedFields || current.allowedFields.includes(key));
    return topicFields.flatMap(key=>fields.filter(field=>
      field.key===key && allowed.includes(key) && editorQuestionVisible(section,field,current.answers,current.allowedFields)));
  }
  const visibleFields=record ? fieldsForRecord(record) : [];
  const editor=useRef<HTMLDivElement>(null);
  const answers=record?.answers || {};
  const editable=new Set(visibleFields.map(f=>f.key));
  const review=['Insurance status','Policy details','Group cover'].map(title=>insuranceReview(title,answers))
    .find(item=>item && editable.has(item.field));
  const missing=['insuranceStatus','listing','cover','agriculturalMotorLevel','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate',
    ...(liabilityOnly(answers) ? ['liabilityLimit'] : ['scheduledAmount','groupAllocation','basis'])]
    .find(key=>editable.has(key) && (!answers[key] || ['Unknown','To confirm'].includes(answers[key])));
  usePaperworkGuidance(editor,share.field || 'Insurance',review || missing ?
    {state:'partial',caption:'',field:missing,...review} : undefined,answers,busy || discard || Boolean(conflicts.length));
  useSharedPaperworkShortcut(editor,shortcutField,Boolean(record && !busy && !discard && !conflicts.length));
  const dialog=useLeadDialog(exit,busy || discard);
  const title=topic ? taskQuestions[topic.label] || topic.label : 'Insurance paperwork';
  const linked=record?.linkedSchedule && ['insuranceInsurerName','listing','group'].includes(topic?.key || '');
  const hint=linked ? 'Shared policy fields apply to all assets on this schedule entry. Editing them requires access to every linked asset.'
    : topic?.key==='basis' ? asset.title : undefined;
  const saveButton=<button type="button" data-paperwork-save className={styles.primaryButton}
    disabled={busy || Boolean(conflicts.length) || !visibleFields.length} onClick={()=>void save()}>{busy ? 'Saving…' : topic?.key==='insuranceStatus' ? 'Save status' : 'Save'}</button>;
  if(record && topic?.key==='insuranceStatus' && visibleFields.length && !conflicts.length) {
    const choice=QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===answers.insuranceStatus)?.value || '';
    return <PaperworkCardContext.Provider value><AssetChoiceDialog pulseOnOpen={shortcutField==='insuranceStatus'} title="Is this asset insured?" groupLabel="Insurance status" singleLine wrapDescriptions
      options={QUICK_INSURANCE_STATUS_OPTIONS} value={choice} busy={busy} error={error}
      subtitle={initial.current.insuranceStatus==='Insured' && choice!=='yes' ? 'Saving this status clears the current policy and cover details. Your notes and documents stay with the asset.' : ''}
      onSelect={value=>change('insuranceStatus',QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.value===value)!.label)}
      onClose={finish} onBack={finish} confirmAction={saveButton}/></PaperworkCardContext.Provider>;
  }
  return createPortal(<PaperworkCardContext.Provider value>
    <div className={styles.modalOverlay} data-website-overlay data-account-asset-modal>
      <div className={styles.modalBackdrop} data-website-overlay onClick={()=>{if(!busy && !discard)exit();}}/>
      <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`${styles.modalCard} ${styles.assetFormModal} ${layout.pagedDialog} ${styles.managementAccountModal} ${account.modalTheme} ${styles.assetUpdateModal}`}>
        <div className={`${styles.modalHeader} ${styles.assetFormModalHeader} ${styles.manualWizardHeader} ${styles.assetFormModalChromeHeader}`}>
          <div className={styles.assetUpdateHeaderContent}><div className={styles.assetUpdateIdentity}>
            <div className={ui.overviewHeader} data-paperwork-header><PaperworkTaskHeader title={title} hint={hint}/></div>
          </div></div>
          <button type="button" className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`} onClick={exit}
            disabled={busy || discard} aria-label="Back to insurance management" data-modal-close="true">×</button>
        </div>
        <div className={`${styles.modalScrollBody} ${styles.manualStepScrollBody} ${layout.pagedBody}`}>
          <form className={`${styles.modalForm} ${styles.manualAssetForm} ${styles.manualStepForm}`} onSubmit={e=>e.preventDefault()}>
          <PaperworkPanel section="insurance">
            {followUp && <p role="status">{followUp}</p>}
            {error && <p role="alert">{error}</p>}
            {error && record && !busy && !conflicts.length && <button type="button" className={styles.secondaryButton} onClick={()=>savedOnPage.current ? onSaved() : onClose()}>Leave without saving these edits</button>}
            {!record ? error ? <button type="button" onClick={() => setAttempt(attempt+1)}>Retry</button> : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p> :
              conflicts.length ? <div role="group" aria-label="Review changes" className={ui.editor}>
                {conflicts.filter(key=>key!=='vatBasis').map(key=><div key={key}>
                  <strong>{fields.find(f=>f.key===key)?.label || key}</strong>
                  <p>Saved · {conflictValue(key,initial.current)}</p>
                  <p>Yours · {conflictValue(key,record.answers)}</p>
                </div>)}
                <button type="button" className={styles.secondaryButton} onClick={()=>{setConflicts([]);setError('');}}>Keep my edits</button>
                <button type="button" className={styles.secondaryButton} onClick={()=>{setRecord({...record,answers:{...record.answers,...Object.fromEntries(conflicts.map(key=>[key,initial.current[key] || '']))}});setConflicts([]);setError('');}}>Use saved values</button>
              </div> :
              <div ref={editor} className={ui.editor}>{review && <p className={ui.reviewMessage} role="status">{review.review}</p>}<fieldset aria-label={topic?.label} data-insurance-layout={topic && ['insuranceInsurerName','group','basis'].includes(topic.key) ? topic.label : undefined} className={ui.fields} disabled={busy}>
                {!visibleFields.length && <p>This detail is no longer available to edit.</p>}
                {visibleFields.filter(field=>field.key!=='assetPremiumPeriod' && field.key!=='vatBasis').map(field =>
                  <Fragment key={field.key}><template data-question={field.key}/><RegisterPaperworkField insurance={{answers:record.answers,change,assetTitle:answers.listing==='Under a group' ? asset.title : undefined,
                    openCoverTerms:topic?.key==='coverTerms',onCloseTerms:exit,
                    coverShortcut:topic?.key==='coverTerms' ? shortcutField : undefined,coverTermSave:{
                    save:raw=>save({coverTerms:raw}),error,
                  }}} coverProfile={record.answers.coverProfile} pagedChoices key={field.key} field={field} value={record.answers[field.key] ?? ''} onChange={value => change(field.key,value)} /></Fragment>
                )}
                {!share.field && canUploadDocuments && visibleFields.length>0 && <div className={ui.wide}>
                  <h3 className={ui.heading}>Documents</h3>
                  <SharedPaperworkDocuments section={section} assetId={asset.id} assetTitle={asset.title} specialist canView
                    allowDownload={canDownload} endpoint={`/api/asset-share-links/${share.token}/assets/${asset.id}/documents`}/>
                </div>}
              </fieldset></div>}
          </PaperworkPanel>
          </form>
        </div>
        <div className={styles.assetUpdateFooter}>
          <span className={styles.assetUpdateSaveText} role="status">{busy ? 'Saving…' : ''}</span>
          <div><div className={styles.assetUpdateFooterActions}>{record && visibleFields.length>0 && saveButton}</div></div>
        </div>
      </section>
    </div>
    {discard && <PaperworkDiscardDialog onKeep={()=>setDiscard(false)} onDiscard={finish}/>}
    </PaperworkCardContext.Provider>,document.body);
}
