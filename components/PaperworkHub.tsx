'use client';

import {draftGuidance} from './paperworkDraftGuidance';
import type {PaperworkSection} from '../lib/register-paperwork';
import {assetFinanceStatus, financeQuestionApplies, financeLabels} from '../lib/asset-finance-status';
import {canDepreciate, treatmentLabel} from '../lib/accounting-paperwork';
import {liabilityOnly} from '../lib/asset-insurance-cover';
import {licenceTile, type LicenceSection} from './licence-paperwork-overview';
import {paperworkProgress, completionPercentage} from '../lib/paperwork-progress';
import {licenceLabels, licenceShowsRegistration, parseLicenceStatus} from '../lib/licence-share-readiness';
import {usePaperworkRecord} from './RegisterPaperworkRecord';
import type {AssetStatusDraft} from './AssetPaperworkFields';
import {financeSectionSummary, type FinanceOverviewContext, type FinanceSection} from './FinancePaperworkOverview';
import {insuranceTile, type InsuranceOverviewContext, type InsuranceSection} from './insurance-paperwork-overview';
import {accountingTile, type AccountingSection} from './accounting-paperwork-overview';
import AssetUpdateSectionIcon from './asset-register/AssetUpdateSectionIcon';
import RegisterActionButton from './asset-register/RegisterActionButton';
import actions from './leads/ManageActionGrid.module.css';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';

type Section = Exclude<PaperworkSection,'accounting'>;
const labels = {finance:'Finance', insurance:'Insurance', license:'Licence', accounting:'Accounting'};
const noDocuments = {documents:0,queuedDocuments:0};

type ProgressProps = {
  assetId?:string; draft:AssetStatusDraft; showLicence:boolean;
  financeContext?:FinanceOverviewContext; insuranceContext?:InsuranceOverviewContext;
};

function usePaperworkProgress({assetId,draft,showLicence,financeContext,insuranceContext}:ProgressProps) {
  const base = assetId && '/api/asset-register/'+encodeURIComponent(assetId)+'/paperwork?section=';
  const finance = usePaperworkRecord(base && base+'finance','finance');
  const insurance = usePaperworkRecord(base && base+'insurance','insurance');
  const accounting = usePaperworkRecord(base && base+'accounting','accounting');
  const licence = usePaperworkRecord(showLicence && base ? base+'license' : undefined,'license');
  const scores:Partial<Record<PaperworkSection,ReturnType<typeof paperworkProgress>>> = {};
  const captions:Partial<Record<PaperworkSection,string>> = {accounting:accounting.error ? 'Unavailable' : 'Loading…'};

  if (finance.loaded) {
    const status = assetFinanceStatus({specsJson:{financeStatus:draft.financeStatus}});
    const topics:FinanceSection[] = ['Finance status'];
    if (status==='yes' || status==='paid') topics.push('Agreement details');
    if (status==='yes' && ['asset_specific','bulk_group'].includes(draft.financeType)) topics.push('Agreement terms');
    if (status==='yes' && draft.financeType==='bulk_group') topics.push('Shared facility');
    if (financeQuestionApplies('pledged',financeLabels[status],draft.financeType==='bulk_group')) topics.push('Security');
    scores.finance = paperworkProgress(topics.map(title=>({title,...financeSectionSummary(title,draft,status,finance.saved,{
      ...noDocuments,savedDraft:draft,statusRecorded:status!=='unknown',...financeContext,repayments:finance.repayments,
    })})));
  }
  if (insurance.loaded) {
    const a = insurance.saved;
    if (a.insuranceStatus) captions.insurance = a.insuranceStatus;
    const topics:InsuranceSection[] = ['Insurance status'];
    if (a.insuranceStatus==='Insured') {
      topics.push('Policy schedule','Policy details');
      if (a.listing==='Under a group') topics.push('Group cover');
      else if (a.listing==='Individually' && !liabilityOnly(a)) topics.push('Sum insured');
      topics.push('Valuation, excess & premium','Cover terms');
    }
    const recorded = Boolean(insuranceContext?.statusRecorded || a.insuranceStatus==='Insured');
    scores.insurance = paperworkProgress(topics.map(topic=>insuranceTile(topic,a,recorded,{
      ...noDocuments,statusRecorded:recorded,...insuranceContext,
    })));
  }
  if (accounting.loaded) {
    const a = accounting.saved;
    captions.accounting = a.treatment==='Needs review' ? 'Needs review' : treatmentLabel(a.treatment,a.customTreatment) || 'Not recorded';
    const topics:AccountingSection[] = ['Accounting treatment'];
    if (a.treatment && a.treatment!=='Needs review') {
      topics.push('Acquisition details','Asset status');
      if (canDepreciate(a.treatment)) {
        topics.push('Depreciation setup');
        if (a.depreciates==='Yes' && a.method) topics.push('Depreciation terms');
      }
      if (a.disposition==='Disposed') topics.push('Disposal details');
      topics.push('Value in your accounts');
    }
    scores.accounting = paperworkProgress(topics.map(topic=>accountingTile(topic,a,noDocuments)));
  }
  if (licence.loaded && showLicence) {
    const answers = licence.saved;
    const status = parseLicenceStatus(answers.licenseStatus) ?? draft.licenseStatus;
    captions.license = licenceLabels[status];
    const topics:LicenceSection[] = ['Licence status'];
    if (licenceShowsRegistration(status)) topics.push('Licence details');
    if (status==='no') topics.push('First application');
    if (status==='deregistered' || status==='deregistration_pending') topics.push('Deregistration');
    const recorded = status!=='unknown' || licence.hasRevision || Boolean(draft.licenseStatusConfirmed);
    scores.license = paperworkProgress(topics.map(topic=>licenceTile(topic,status,recorded,answers,{...noDocuments,draft:false})));
  }
  const sections:PaperworkSection[] = ['finance','insurance',...(showLicence ? ['license' as const] : []),...(assetId ? ['accounting' as const] : [])];
  if (!assetId) for (const section of sections) {
    scores[section]=paperworkProgress([{title:labels[section],...draftGuidance(section,draft)}]);
  }
  return {sections,scores,captions};
}

export function CompletionPercent({value}:{value:number}) {
  return <b className={ui.completionPercent} aria-label={value+'% complete'}>{value}%</b>;
}

export function PaperworkMenuSummary(props:ProgressProps) {
  const {sections,scores} = usePaperworkProgress(props);
  const loaded = Boolean(props.assetId) && sections.every(section=>scores[section]);
  const totals = Object.values(scores);
  const percent = loaded ? completionPercentage(totals.reduce((n,s)=>n+s.complete,0),totals.reduce((n,s)=>n+s.total,0)) : undefined;
  return <><small>Finance, Insurance, Licence &amp; Accounting</small>
    {percent!==undefined && <CompletionPercent value={percent}/>}</>;
}

export default function PaperworkHub(props:ProgressProps & {
  summaries:Record<Section,string>; busy:boolean; onOpen:(section:PaperworkSection)=>void;
}) {
  const {sections,scores,captions} = usePaperworkProgress(props);
  const {busy,onOpen} = props;
  const priority=sections.find(key=>scores[key]?.review) ?? sections.find(key=>scores[key]?.next);
  const summary = {...props.summaries,...captions};
  return <div className={`${styles.assetUpdateMenuBody} ${styles.ownerCommandModal} ${actions.paperworkHub}`}>
    <div className={`${styles.optionsGrid} ${styles.assetOptionsGrid} ${styles.ownerCommandGrid} ${actions.grid}`} data-manage-actions>
      {sections.map(section=><RegisterActionButton key={section} className={`${ui.hubCard} ${styles.optionActionButton} ${styles.ownerCommandAction}`}
        data-manage-action={section}
        data-state={scores[section]?.review ? 'review' : scores[section]?.next ? 'pending' : scores[section] ? 'complete' : undefined}
        data-guidance={!busy && section===priority ? scores[section]?.review ? 'review' : 'pending' : undefined}
        title={scores[section]?.review?.review || scores[section]?.next?.caption} disabled={busy} onClick={()=>onOpen(section)}>
        <AssetUpdateSectionIcon section={section} className={styles.buttonIcon}/>
        <span><strong>{labels[section]}</strong><small className={ui.hubCaption}>
          {summary[section]}
        </small>{props.assetId && scores[section] && <CompletionPercent value={scores[section].percent}/>}{scores[section]?.review ? ' · Review' : scores[section]?.next ? ' · Incomplete' : ''}</span>
      </RegisterActionButton>)}
    </div>
  </div>;
}
