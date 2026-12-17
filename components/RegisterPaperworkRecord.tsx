'use client';

import {editorQuestionVisible} from '../lib/paperwork-permissions';
import { useEffect, useState } from 'react';
import {paperworkPlaceholder} from './paperwork-input-copy';
import {insuranceChangeIssue} from '../lib/insurance-validation';
import {insurancePolicyKey} from '../lib/insurance-policy-key';
import {insuranceGroupScope} from '../lib/insurance-group-scope';
import { depreciationMethods, bookFields, paperworkFields, includeInsurancePremiumPeriods, validateAnswers, validateDepreciationDates, validateLicenceDates, type Answers, type PaperworkSection, type PaperworkField } from '../lib/register-paperwork';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import {RecordedVatBasis} from './asset-register/AssetVatPicker';
import AssetNetAmountField from './asset-register/AssetNetAmountField';
import AssetChoiceCards from './asset-register/AssetChoiceCards';
import {PaperworkMoneyField, AccountingTreatmentField, accountingHints, accountingChoiceCaption} from './AccountingPaperworkField';
import coverStyles from './InsuranceCoverTermsField.module.css';
import InsurancePremiumField from './InsurancePremiumField';
import InsuranceExcessInput from './InsuranceExcessInput';
import InsuranceValuationBasisField from './InsuranceValuationBasisField';
import InsuranceCoverTermsField, {type CoverTermSaveControls} from './InsuranceCoverTermsField';
import InsuranceCoverField from './InsuranceCoverField';
import InsuranceLocationField from './InsuranceLocationField';
import DateInput from './DateInput';
import {licenceStatusOptions} from './licence-paperwork-overview';
import {agriculturalMotorLevelCopy,listingCopy} from './insurance-paperwork-copy';
import {pledgeLabels} from '../lib/secured-facilities';
import { financeChoiceCopy } from './finance-paperwork-copy';
import GroupedCurrencyInput from './GroupedCurrencyInput';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

const termCopy: Record<string,[string,string]> = {
  life:['e.g. 8','How many years does the asset schedule allow for this asset?'],
  depreciationRate:['e.g. 20','Use the annual percentage on the asset schedule.'],
  estimatedUnits:['e.g. 10000','Enter the total usage expected over the asset’s useful life.'],
  unitName:['e.g. hours','Use the same unit as the asset schedule.'],
};

type RecordVersion = { repayments?:import('../lib/finance-repayments').RepaymentData; answers: Answers; version: string; allowedFields?:string[] };

export function usePaperworkRecord(endpoint: string | undefined, section: PaperworkSection, sharedFinance=false, ownerNotes=false) {
  const [record, setRecord] = useState<RecordVersion | null>(null);
  const [edits, setEdits] = useState<Answers>({});
  const [error, setError] = useState('');
  const [conflicts,setConflicts]=useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [saveSiteToAsset,setSaveSiteToAsset] = useState(false);

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    setRecord(null);
    setSaveSiteToAsset(false);
    setConflicts([]);
    setEdits({});
    setError('');
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (response.status === 403 && !controller.signal.aborted) {
          throw Error('You do not have access to these paperwork details.');
        }
        if (!response.ok) throw Error('Could not load the saved details.');
        const data: RecordVersion = await response.json();
        if (!controller.signal.aborted) setRecord(data);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load the saved details.');
      }
    }
    void load(endpoint);
    return () => controller.abort();
  }, [endpoint, attempt]);

  const baseline = {...record?.answers};
  // Start with the same rolling date as the finance card. Keep the stored date
  // in record.answers for optimistic concurrency when a manual edit is saved.
  if (sharedFinance && record?.repayments?.currentDue!==undefined && record.allowedFields?.includes('nextPayment'))
    baseline.nextPayment=record.repayments.currentDue;
  const policyChanged = section==='insurance' && insurancePolicyKey(baseline)!==insurancePolicyKey({...baseline,...edits});
  if (policyChanged) {
    delete baseline.policyPremium;
    delete baseline.policyPremiumPeriod;
  }
  // Confirmation belongs to a date pair. Reconfirming the same option on new dates is a new edit.
  if (section==='accounting' && ['start','acquisitionDate'].some(k=>k in edits && edits[k]!==baseline[k]))
    delete baseline.earlyStartConfirmed;
  const answers = {...baseline,...edits};
  const changes = Object.fromEntries(Object.entries(edits).filter(([key,value])=>value!==(baseline[key] ?? '')));

  function change(key: string, value: string) {
    setEdits(previous => {
      const next = {...previous,[key]:value};
      if (section==='accounting' && (key==='start' || key==='acquisitionDate') &&
          value!==(previous[key] ?? record?.answers[key] ?? '')) delete next.earlyStartConfirmed;
      if (section==='insurance' && (key==='insurancePolicyNumber' || key==='insuranceInsurerName')) {
        const before = insurancePolicyKey({...record?.answers,...previous});
        if (before && before!==insurancePolicyKey({...record?.answers,...next})) {
          delete next.policyPremium;
          delete next.policyPremiumPeriod;
        }
      }
      return next;
    });
    setError('');
  }

  async function save(overrides: Answers = {}, includeField?: (key: string) => boolean): Promise<RegisterAsset | undefined> {
    if (!endpoint || !record) throw Error('Wait for the saved details to load.');
    if (conflicts.length) throw Error('Review the conflicting edits before saving.');

    const updates = Object.fromEntries(Object.entries({ ...changes, ...overrides })
      .filter(([key]) => (!includeField || includeField(key)) && (!record.allowedFields || record.allowedFields.includes(key))));
    const next = { ...baseline, ...updates };
    if (section === 'insurance' && next.insuranceStatus === 'Insured' && next.listing === 'Under a group' && next.groupLimit && !next.group?.trim() &&
        (Object.hasOwn(updates, 'groupLimit') || Object.hasOwn(updates, 'group'))) {
      throw Error('Enter the group reference from the policy schedule to save this limit.');
    }
    for (const field of [...paperworkFields[section].flat(), ...(section==='accounting' ? bookFields : [])]) {
      if (section==='insurance' && field.key==='groupLimit' && updates.groupLimit==='' && next.listing==='Under a group') continue;
      if (!editorQuestionVisible(section,field,next,record.allowedFields,ownerNotes) || section==='finance' && field.key.startsWith('security') && next.pledged!=='Yes' && !record.answers.released) delete updates[field.key];
    }
    const updateAssetSite = saveSiteToAsset && (!includeField || includeField('usualLocation')) && section==='insurance' && next.insuranceStatus==='Insured' && Boolean(edits.usualLocation);
    if (updateAssetSite) updates.usualLocation=edits.usualLocation;
    function clearSubmittedEdits() {
      setEdits(current => Object.fromEntries(Object.entries(current).filter(([key,value]) =>
        (includeField && !includeField(key)) || (edits[key] !== value && overrides[key] !== value))));
    }
    if (!Object.keys(updates).length) {
      clearSubmittedEdits();
      return;
    }
    if (section === 'accounting' && bookFields.some(({ key }) => key in updates)) {
      for (const field of bookFields) {
        if (editorQuestionVisible(section,field,next,record.allowedFields)) updates[field.key] = next[field.key] ?? '';
      }
    }
    setError('');
    const membership=section==='insurance' && next.listing==='Under a group' && next.insuranceStatus==='Insured' && Object.hasOwn(updates,'groupAssetIds')
      ? {ids:updates.groupAssetIds.split(',').filter(Boolean),expected:record.answers.groupAssetIds || ''} : undefined;
    delete updates.groupAssetIds;
    if (section==='insurance') {
      includeInsurancePremiumPeriods(updates,next);
      // Compare and save the amount and its VAT basis together, including VAT-only edits.
      const amountKey=next.listing==='Under a group' ? 'assetGroupAmount' : 'scheduledAmount';
      if (Object.hasOwn(updates,amountKey) || Object.hasOwn(updates,'vatBasis')) {
        for (const key of [amountKey,'vatBasis']) {
          if (!record.allowedFields || record.allowedFields.includes(key)) updates[key]=next[key] ?? '';
        }
      }
    }
    if ('policyPremium' in updates && !insurancePolicyKey(next))
      throw Error('Enter the insurer and policy number before saving a policy premium.');
    const patch = validateAnswers(section, updates);
    if (section==='insurance') {
      const issue=insuranceChangeIssue(baseline,next);
      if (issue) throw Error(issue);
    }
    if (section === 'accounting') validateDepreciationDates(next, patch);
    if (section === 'license') validateLicenceDates(next, patch);
    const expected = sharedFinance || section==='insurance'
      ? Object.fromEntries(Object.keys(patch).map(key=>[key,record.answers[key] ?? ''])) : undefined;
    if (expected && 'policyPremium' in patch) {
      expected.insuranceInsurerName = record.answers.insuranceInsurerName || '';
      expected.insurancePolicyNumber = record.answers.insurancePolicyNumber || '';
    }
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: record.version, answers: patch, membership,
        expected,
        expectedGroupLimit:section==='insurance' && Object.hasOwn(patch,'groupLimit') ?
          (JSON.stringify(insuranceGroupScope('',record.answers))===JSON.stringify(insuranceGroupScope('',next)) ? record.answers.groupLimit || '' : '') : undefined,
        expectedAssetSite:updateAssetSite ? record.answers.assetSite || '' : undefined }),
    });
    const result = await response.json();
    if (response.status===409) {
      const refreshed=await fetch(endpoint,{cache:'no-store'});
      if (!refreshed.ok) throw Error(result.error);
      const fresh:RecordVersion=await refreshed.json();
      const conflicting=[...Object.keys(updates),...(membership ? ['groupAssetIds'] : [])].filter(key=>(fresh.answers[key] || '')!==(record.answers[key] || '') && fresh.answers[key]!==next[key]);
      if(updateAssetSite && fresh.answers.assetSite!==record.answers.assetSite) setSaveSiteToAsset(false);
      setRecord(fresh);
      const movedPolicy = 'policyPremium' in patch && insurancePolicyKey(fresh.answers)!==insurancePolicyKey(record.answers);
      setEdits(previous=>{
        const remaining = {...previous,...overrides};
        if (movedPolicy) {
          delete remaining.policyPremium;
          delete remaining.policyPremiumPeriod;
        }
        return remaining;
      });
      if (movedPolicy) {
        setConflicts(conflicting.filter(key=>key!=='policyPremium' && key!=='policyPremiumPeriod'));
        throw Error('The asset’s policy changed. Review the policy details before entering its premium.');
      }
      if ('policyPremium' in patch && conflicting.some(key=>key==='policyPremium' || key==='policyPremiumPeriod')) {
        for (const key of ['policyPremium','policyPremiumPeriod']) if (!conflicting.includes(key)) conflicting.push(key);
      }
      setConflicts(conflicting);
      throw Error(conflicting.length ? 'Another person changed the same information.' : 'Latest details loaded. Your edits are ready to save.');
    }
    if (!response.ok) throw Error(result.error || 'Could not save paperwork. Try again.');
    if (!includeField || includeField('usualLocation')) setSaveSiteToAsset(false);
    setRecord({ repayments:result.repayments, allowedFields:result.allowedFields ?? record.allowedFields, version: result.version, answers: result.answers ?? { ...record.answers, ...patch } });
    clearSubmittedEdits();
    return result.item;
  }

  const dirtyKeys = Object.keys(changes);
  function changeSite(site:string,alsoSave:boolean) {
    change('usualLocation',site);
    setSaveSiteToAsset(alsoSave && site !== (record?.answers.assetSite || ''));
  }
  function discardChange(key:string) {
    setEdits(previous=>Object.fromEntries(Object.entries(previous).filter(([name])=>name!==key)));
    setConflicts(previous=>previous.filter(name=>name!==key));
    setError('');
  }
  function resolveConflicts(useSaved:boolean) {
    if (useSaved) setEdits(previous=>Object.fromEntries(Object.entries(previous).filter(([key])=>!conflicts.includes(key))));
    setConflicts([]);
    setError('');
  }
  function discardEdits() {
    setEdits({});
    setSaveSiteToAsset(false);
    setConflicts([]);
    setError('');
  }
  async function saveRepaymentAction(version:string,repaymentAction:import('../lib/finance-repayments').RepaymentAction) {
    if (!endpoint) throw Error('Open a saved finance agreement.');
    const response=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,repaymentAction})});
    const result=await response.json();
    if (response.status===409 && repaymentAction.kind!=='schedule') {
      const latest=await fetch(endpoint,{cache:'no-store'});
      if (latest.ok) {
        const fresh:RecordVersion=await latest.json();
        setRecord(previous=>previous && {...previous,repayments:fresh.repayments});
      }
      throw Error('The agreement changed. Close this editor and reopen it to review the latest balance.');
    }
    if (!response.ok) throw Error(result.error || 'Could not save repayments.');
    setRecord(result);
    return {item:result.item as RegisterAsset,repayments:result.repayments as import('../lib/finance-repayments').RepaymentData,
      facilityRevision:result.facilityRevision as import('../lib/finance-repayments').FacilityStatementRevision | undefined};
  }
  async function readRepayments() {
    if (!endpoint) throw Error('Open a saved finance agreement.');
    const response=await fetch(endpoint,{cache:'no-store'});
    if (!response.ok) throw Error('Could not load the saved agreement.');
    const result:RecordVersion=await response.json();
    if (!result.repayments) throw Error('The finance agreement has changed. Reopen it to continue.');
    setRecord(previous=>previous && {...previous,repayments:result.repayments});
    return result.repayments;
  }
  return { version:record?.version ?? '', readRepayments, repayments:record?.repayments, saveRepaymentAction, discardEdits, discardChange, hasRevision:Boolean(record?.version), allowedFields:record?.allowedFields,conflicts,resolveConflicts,saved:record?.answers || {}, loaded: Boolean(record), answers, changeSite, dirtyKeys, dirty: dirtyKeys.length > 0 || saveSiteToAsset, error, setError, change, save, retry: () => { setRecord(null); setAttempt(n => n + 1); } };
}

export function RegisterPaperworkField({ field, value, onChange, coverProfile, accounting, finance, insurance, disabled, pagedChoices = false }: {
  disabled?: boolean;
  finance?: Answers;
  insurance?: {answers: Answers; assetTitle?:string; openCoverTerms?:boolean; coverShortcut?:string; onCloseTerms?:()=>void; coverTermSave?:CoverTermSaveControls; change: (key: string, value: string) => void; changeSite?:(site:string,alsoSave:boolean)=>void};
  accounting?: {answers: Answers; change: (key: string, value: string) => void};
  field: PaperworkField; value: string; onChange: (value: string) => void; pagedChoices?: boolean; coverProfile?: string;
}) {
  const placeholder = paperworkPlaceholder(field.key, finance ?? insurance?.answers ?? accounting?.answers);
  if (insurance && field.key==='usualLocation') return <InsuranceLocationField value={value} context={insurance.answers} allowAssetUpdate={Boolean(insurance.changeSite)} onChange={insurance.changeSite || onChange}/>;
  if (accounting && field.key === 'treatment') return <AccountingTreatmentField {...accounting} />;
  if (insurance && (field.key==='assetPremium' || field.key==='groupPremium' || field.key==='policyPremium')) {
    const label = field.key==='groupPremium' ? 'Group premium' : field.key==='assetPremium' ? 'Asset premium' : field.label;
    return <InsurancePremiumField name={field.key} label={label} value={value} period={insurance.answers[field.key+'Period']}
      disabled={disabled} onChange={(amount, period)=>{
        onChange(amount);
        insurance.change(field.key+'Period',period);
      }}/>;
  }
  const moneyRecord = accounting || (['scheduledAmount','assetGroupAmount'].includes(field.key) ? insurance : undefined);
  if (moneyRecord && field.type === 'money') return <PaperworkMoneyField field={field} {...moneyRecord} disabled={disabled}
    shareTitle={field.key==='assetGroupAmount' ? insurance?.assetTitle : undefined} />;
  if (accounting && field.key === 'start') return <div className={ui.field}>
    <span>{field.label}</span>
    <DateInput aria-label={field.label} value={value} onValueChange={onChange}/>
    {accounting.answers.available && accounting.answers.available !== value && <div>
      <button type="button" className={ui.textAction} onClick={()=>onChange(accounting.answers.available)}>Use ready-for-use date</button>
    </div>}
  </div>;
  if (field.key==='coverTerms' && insurance) return <InsuranceCoverTermsField covers={(insurance.answers.cover || '').split('\n').filter(name=>!(JSON.parse(insurance.answers.ownerManagedCovers || '[]') as string[]).includes(name)).join('\n')} value={value} onChange={onChange} allowGroup={Boolean(insurance.changeSite)} policy={insurance.answers} openOnMount={insurance.openCoverTerms} shortcut={insurance.coverShortcut} onExit={insurance.onCloseTerms} coverTermSave={insurance.coverTermSave}/>;
  if (field.key === 'agriculturalMotorLevel' && insurance) {
    return <AssetChoiceCards label={field.label} className={ui.field} value={value} onChange={onChange}
      singleLine wrapDescriptions subtitle={agriculturalMotorLevelCopy.subtitle} placeholder="Choose the cover level"
      confirmLabel="Save choice" options={field.options!.map(value=>({value,label:value,description:agriculturalMotorLevelCopy.captions[value]}))}/>;
  }
  if (insurance && field.key==='excess') return <label className={ui.field}>
    <span>{field.label}</span>
    <InsuranceExcessInput value={value} maxLength={2000} onChange={onChange} disabled={disabled}/>
  </label>;
  if (insurance && field.key==='liabilityLimit') return <label className={ui.field}>
    <span>{field.label}</span>
    <span className={coverStyles.excessControl}><span aria-hidden="true">R</span>
      <GroupedCurrencyInput name="liabilityLimit" value={value} maxLength={19} placeholder={placeholder} disabled={disabled} onValueChange={onChange}/>
    </span>
  </label>;
  if (insurance && field.key==='basis') return <InsuranceValuationBasisField value={value} profile={coverProfile} onChange={onChange}/>;
  if (field.key === 'cover') return <InsuranceCoverField label={coverProfile==='tractor' ? 'Policy sections and covers' : field.label} value={value} profile={coverProfile} onChange={onChange} />;
  if (field.basisFor || field.key==='vatBasis') return <div className={ui.field}><span>{field.label}</span>
    <RecordedVatBasis label={field.label} value={value} disabled={disabled} onChange={onChange}/></div>;
  if (field.key === 'licenseStatus') return <AssetChoiceCards className={ui.field} label={field.label} value={value}
    placeholder={value || undefined} disabled={disabled} options={licenceStatusOptions.map(({label}) => ({value:label, label}))}
    confirmLabel="Save choice" onChange={onChange}/>;
  if (field.key==='method') return <AssetChoiceCards subtitle={accountingHints.method} singleLine wrapDescriptions className={ui.field} label={field.label} value={value}
    options={[...depreciationMethods,...(value && !depreciationMethods.includes(value) ? [value] : [])].map(name=>({value:name,label:name,description:accountingChoiceCaption('method',name)}))}
    confirmLabel="Save method" onChange={onChange}/>;
  const choiceCopy = finance ? financeChoiceCopy[field.key] : insurance && field.key==='listing' ? listingCopy : undefined;
  if (field.options) return <AssetChoiceCards disabled={disabled} singleLine={pagedChoices} subtitle={accounting ? accountingHints[field.key] : choiceCopy?.subtitle} wrapDescriptions={Boolean(accounting || choiceCopy)} className={ui.field} label={field.label}
    value={field.key==='listing' && value==='Unknown' ? '' : value}
    options={field.options.map(value => ({ value, label: field.key === 'securityPurpose' ? pledgeLabels[value] : field.key==='listing' && value==='Under a group' ? 'Listed together with other assets' : value, description:accounting ? accountingChoiceCaption(field.key,value) : choiceCopy?.captions[value] }))} confirmLabel="Save choice" onChange={onChange} />;
  if (field.type === 'money' && (field.key.endsWith('ExVat') || field.key === 'scheduledInstalment')) {
    return <AssetNetAmountField explainBasis={Boolean(finance)} label={field.label.replace(/ (excl\.|excluding) VAT$/i,'')} value={value}
      className={ui.field} disabled={disabled} onChange={onChange}/>;
  }
  if (field.type === 'money') return <label className={`${styles.field} ${ui.field}`}>
    <span>{field.label}</span><GroupedCurrencyInput name={field.key} value={value} maxLength={19} placeholder={placeholder} onValueChange={onChange}/>
  </label>;
  const note = field.key === 'financeNote' || field.key === 'note' || field.key === 'licenseNote' || field.key === 'insuranceNote';
  const term=accounting ? termCopy[field.key] : undefined;
  const needsReference = field.key === 'group' && Boolean(insurance?.answers.groupLimit);
  const groupReference = field.key==='group' && insurance?.assetTitle !== undefined;
  const shortLabels: Record<string,string> = {
    group:groupReference && !needsReference ? 'Group reference (optional)' : field.label,
    insuranceRenewalDate:'Renewal date',section:'Schedule item',available:'Date ready for use'};
  return <label data-licence-identity={field.key==='engineNumber' || field.key==='registeredOwner' ? field.key : undefined} className={`${styles.field} ${ui.field} ${note ? ui.wide : ''}`}>
    <span>{shortLabels[field.key] || field.label}</span>
    {field.type === 'date' ? <DateInput value={value} onValueChange={onChange} /> : note
      ? <textarea rows={3} value={value} maxLength={2000} placeholder="Optional" onChange={event => onChange(event.target.value)} />
      : <input value={value} aria-required={needsReference || undefined} inputMode={field.type ? 'decimal' : 'text'} maxLength={2000}
        placeholder={needsReference ? 'Required for a group limit' : groupReference ? 'e.g. Fleet A' : term?.[0] || placeholder} onChange={event => onChange(field.key === 'licenseRegistrationNumber' ? event.target.value.toUpperCase() : event.target.value)} />}
    {term && <small className={ui.fieldHelp}>{term[1]}</small>}
  </label>;
}
