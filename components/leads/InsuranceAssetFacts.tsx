import SharedDetailRow,{type InlineTarget} from './SharedDetailRow';
import CoverReviewPrompt from './CoverReviewPrompt';
import type {PermissionSelection} from '../../lib/asset-permissions';
import {allowedPaperworkField} from '../../lib/paperwork-permissions';
import type {ReportRow} from '../../lib/register-audience-report';
import {savedDetail} from '../../lib/asset-display-details';
import {financeAmount,financeCardMoney} from '../../lib/finance-summary';
import {insuranceDate,insuranceMoney,type InsuranceCard} from '../../lib/shared-insurance-card';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import {DisclosureHeading} from './AccountantAssetFacts';
import card from '../asset-register/AssetCardDetails.module.css';
import owner from '../../app/asset-register/page.module.css';
import styles from './FinanceDetails.module.css';

export default function InsuranceAssetFacts({inlineTarget,values,model,included,editorFor,onEdit,permissionSelection,title,photo,documentsEndpoint}:{
  title:string;photo?:string;documentsEndpoint?:string;
  permissionSelection?:PermissionSelection;
  values:ReportRow;model:InsuranceCard;included:boolean;
  editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  inlineTarget?:InlineTarget;
  onEdit:(editor:FactEditor,trigger:HTMLButtonElement)=>void;
}) {
  const text=(key:string)=>savedDetail(values[key]);
  function row(key:string,label:string,icon:string,value=text(key),required=false) {
    if(!value && !required) return null;
    const editKey=key==='Scheduled amount VAT basis' ? model.key : key;
    const editor=editorFor?.(editKey,values[editKey] ?? '');
    const cells=<><span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>
      <strong>{value || 'Not recorded'}</strong></>;
    const classes=owner.assetDetailRow+' '+styles.insuranceRow;
    return editor ? <SharedDetailRow key={key} target={model.grouped && editor.action==='cover' ? undefined : inlineTarget}
      editor={key==='Scheduled amount VAT basis' ? {...editor,focusKey:'vatBasis'} : editor} value={values[editKey] ?? ''} label={label} icon={icon} className={classes+' '+owner.assetDetailRowButton}
      ariaLabel={(value ? 'Edit ' : 'Add ')+label} onEdit={onEdit}>{cells}</SharedDetailRow>
      : <div key={key} className={classes}>{cells}</div>;
  }
  function premium(key:string,period:string) {
    const money=insuranceMoney(values[key]);
    const frequency=text(period);
    return money && money+(frequency==='Monthly' ? ' / month' : frequency==='Annual' ? ' / year' : frequency ? ' · '+frequency : '');
  }
  function comparison(key:string,label:string,icon:string) {
    const amount=financeAmount(values[key]);
    if(amount===null) return null;
    const money=financeCardMoney(amount,key,included);
    return row(key,label,icon,money.value+' · '+money.basis);
  }
  const {active,grouped,liability}=model;
  const amountRow=model.showAmount
    ? row(model.key,model.label,'finance',model.price(included)) : null;
  const policy=[
    row('Register','Register','cube'),
    row('Policy start date','Start date','year',insuranceDate(text('Policy start date'))),
    row('How is it listed?','Listing','registration'),
    row('Group reference','Group reference','registration'),
    row('Policy section or schedule item','Schedule reference','registration'),
    row('Confirmed cover type','Cover','insurance'),
    row('Cover previously recorded','Previous cover','insurance'),
    ...Object.keys(values).filter(k=>k.startsWith('Cover terms · ')).map(k=>row(k,k.slice('Cover terms · '.length),'insurance')),
    row('Insurance note','Notes','info'),
  ];
  // Keep the original basis legible when the card is switched to the other VAT view.
  const recordedBasis=text('Scheduled amount VAT basis');
  const oppositeBasis=included ? 'Excluding VAT' : 'Including VAT';
  const recordedValue=recordedBasis===oppositeBasis && insuranceMoney(values[model.key]);
  const costs=[
    comparison('Asset valuation excl. VAT','Asset value','market'),
    comparison('Replacement value excl. VAT','Replacement value','replacement'),
    model.showAmount && !liability && row('Scheduled amount VAT basis','VAT basis','calculator',recordedValue ? recordedValue+' · '+recordedBasis : recordedBasis),
    !liability && row('Liability limit','Liability limit','insurance',insuranceMoney(values['Liability limit'])),
    grouped && row('Group limit','Group limit','finance',insuranceMoney(values['Group limit'])),
    row('Total policy premium','Policy premium','recurring',premium('Total policy premium','Policy premium frequency')),
    grouped && row('Shared group premium','Group premium','recurring',premium('Shared group premium','Group premium frequency')),
    ...Object.keys(values).filter(k=>k.startsWith('Group limit · ')).map(k=>row(k,k,'insurance')),
  ];
  const risk=[row('Usual location','Usual location','location'),row('Last known location','Last location','location'),
    row('Use','Use','usage'),row('Mobility','Mobility','location')];
  const sections=[{title:'Policy & cover',icon:'insurance',rows:policy},{title:'Values & costs',icon:'finance',rows:costs},
    {title:'Risk information',icon:'location',rows:risk}].filter(group=>group.rows.some(Boolean));
  return <>
    {model.prompts.length>0 && <div className={styles.insurancePrompts} aria-label="Insurance items to review">
      {model.prompts.map(({field,label,comparison})=>comparison
        ? <CoverReviewPrompt key={label} label={label} comparison={comparison} title={title} photo={photo}
          insurer={model.insurer} policy={model.policy} valuationBasis={text('Valuation basis')} documentsEndpoint={documentsEndpoint}
          editor={inlineTarget && editorFor?.(model.key,values[model.key] ?? '')} onEdit={onEdit}/>
        : editorFor && allowedPaperworkField(permissionSelection,'insurance',field)
        ? <button key={label} type="button" onClick={event=>onEdit({action:'cover',paperworkKey:field},event.currentTarget)}>{label} ›</button>
        : <span key={label}>{label}</span>)}
    </div>}
    <div className={owner.assetPrimaryDetails}>
      {row('Owner','Owner','sharedBy',text('Owner'),Object.hasOwn(values,'Owner'))}
      {row('Serial / VIN','Serial / VIN','serial')}
      {row('Location','Location','location')}
      {!active && row('Status','Status','status',model.status)}
      {active && <>
        {model.policyVisible && row('Insurer','Insurer','insurance',text('Insurer'),true)}
        {model.policyVisible && row('Policy','Policy number','registration',text('Policy'),true)}
        {amountRow}
        {!liability && row('Valuation basis','Valuation basis','calculator')}
        {row('Premium for this asset','Asset premium','recurring',premium('Premium for this asset','Asset premium frequency'))}
        {row('Excess for this asset','Excess','finance')}
        {model.policyVisible && row('Renewal','Renewal date','year',model.renewal,true)}
      </>}
    </div>
    {sections.length>0 && <details className={styles.disclosure}>
      <DisclosureHeading label="See more insurance details" icon="insurance"/>
      <div className={styles.supportingFacts}>{sections.map(({title,icon,rows})=>
        <details key={title} className={styles.disclosure}>
          <DisclosureHeading label={title} icon={icon}/>
          <div className={styles.supportingFacts}>{rows}</div>
        </details>)}</div>
    </details>}
  </>;
}
