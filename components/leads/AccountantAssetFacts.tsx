import SharedDetailRow,{type InlineTarget} from './SharedDetailRow';
import {canView,type PermissionSelection} from '../../lib/asset-permissions';
import {accountingRows} from '../../lib/accountant-card';
import type {ReportRow} from '../../lib/register-audience-report';
import {sharedFactEditor,type FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import AssetPriceRow from '../asset-register/AssetPriceRow';
import {factStatusMark} from './SharedAssetFacts';
import owner from '../../app/asset-register/page.module.css';
import card from '../asset-register/AssetCardDetails.module.css';
import styles from './FinanceDetails.module.css';

const topicFor:Record<string,FactEditor['accountingTopic']> = {
  'Accounting treatment':'Accounting treatment','Does depreciation apply?':'Depreciation setup',
  'Available for use':'Depreciation setup','Depreciation start date':'Depreciation setup',
  'Annual rate (%)':'Depreciation terms','Expected lifetime units':'Depreciation terms','Unit of measure':'Depreciation terms',
  'Draft reporting date':'Value in your accounts','Draft carrying amount':'Value in your accounts','Draft accumulated depreciation':'Value in your accounts',
  'Acquisition date':'Acquisition details', 'Acquisition cost excl. VAT':'Acquisition details', Supplier:'Acquisition details',
  'Accounting reference':'Acquisition details','Accumulated depreciation':'Value in your accounts','Depreciation method':'Depreciation setup',
  'Useful life in years':'Depreciation terms','Residual value':'Depreciation terms','Accounting note':'Notes',
  'Disposal date':'Disposal details','Disposal proceeds':'Disposal details','Disposal reference':'Disposal details',
};

export function DisclosureHeading({label, icon, pulse = false}: {label: string; icon: string; pulse?: boolean}) {
  return <summary className={styles.disclosureHeading}>
    <span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>
    <span className={pulse ? styles.pulseIndicator : styles.indicator} aria-hidden="true"><i className={styles.chevron}/></span>
  </summary>;
}

export default function AccountantAssetFacts({inlineTarget,row,actions,onEdit,permissionSelection}: {
  permissionSelection?:PermissionSelection;
  row:ReportRow; actions:string[];
  inlineTarget?:InlineTarget;
  onEdit:(editor:FactEditor,button:HTMLButtonElement)=>void;
}) {
  const rows=accountingRows(row);
  const purchase=canView(permissionSelection,'purchase');
  type Fact=(typeof rows.primary)[number];
  function editorFor({key,value}:Fact) {
    const grant=sharedFactEditor('Accountant',key,actions,value,permissionSelection);
    if(key==='Owner') return grant;
    const accountingTopic=topicFor[key];
    return grant && accountingTopic ? {action:'accountingPaperwork',accountingTopic,paperworkKey:grant.paperworkKey} : undefined;
  }
  function detail(fact:Fact) {
    const editor=editorFor(fact);
    const label=fact.key==='Accounting reference' ? 'Reference' : fact.key==='Depreciation method' ? 'Method' : fact.label;
    const action=fact.value ? 'Edit '+fact.label.toLowerCase() : 'Add '+label.toLowerCase();
    const cells=<><span className={card.detailLabel} data-short-label={label==='Reference' || undefined}>
      <AssetDetailIcon kind={fact.icon}/>{label}</span><strong>{fact.value || (editor ? '+ '+action : 'To confirm')}</strong></>;
    const classes=owner.assetDetailRow+' '+styles.supportRow;
    return editor ? <SharedDetailRow key={fact.key} target={inlineTarget} editor={editor} value={fact.value} label={label} icon={fact.icon}
      className={classes+' '+owner.assetDetailRowButton} ariaLabel={action} onEdit={onEdit}>{cells}</SharedDetailRow>
      : <div className={classes} key={fact.key}>{cells}</div>;
  }
  function amount(fact:Fact) {
    const editor=editorFor(fact);
    const [value,basis]=fact.icon==='finance' ? fact.value.split(' · ') : [fact.value];
    return <AssetPriceRow key={fact.key} label={fact.label} icon={fact.icon}
      aria-label={editor ? (value ? 'Edit ' : 'Add ')+fact.label.toLowerCase() : undefined}
      onClick={editor ? e=>onEdit(editor,e.currentTarget) : undefined}>
      <strong>{value || 'To confirm'}</strong>{basis && <small>{basis}</small>}
    </AssetPriceRow>;
  }
  function status(label:string,icon:string,value:unknown) {
    if(value!=='Yes' && value!=='No') return null;
    return <div className={owner.assetStatusRow+' '+styles.accountingStatus}><span className={card.detailLabel}>
      <AssetDetailIcon kind={icon}/>{label}</span>{factStatusMark(value)}</div>;
  }
  const use=status('In use','status',row['Still in use?']);
  const depreciation=status('Depreciates','calculator',row['Does depreciation apply?']);
  const held=status('Held','cube',row['Disposal status']==='Held' ? 'Yes' : row['Disposal status']==='Disposed' ? 'No' : undefined);
  const editAcquisition=sharedFactEditor('Accountant','Acquisition date',actions,'',permissionSelection);
  const reviewDates=sharedFactEditor('Accountant','Depreciation start date',actions,'',permissionSelection);
  return <>
    <div className={owner.assetDetailsGrid+' '+styles.accountingFacts}>
      <div className={owner.assetPrimaryDetails}>
        {Object.hasOwn(row,'Owner') && detail({key:'Owner',label:'Owner',icon:'sharedBy',value:String(row.Owner || 'Not recorded')})}
        {row.Location && detail({key:'Location',label:'Location',icon:'location',value:String(row.Location)})}
        {purchase && rows.purchase.map(detail)}
        {rows.primary.filter(fact=>fact.icon!=='finance').map(detail)}
      </div>
      {(use || depreciation || held) && <div className={owner.assetStatusDetails}>{use}{depreciation}{held}</div>}
    </div>
    {rows.primary.filter(fact=>fact.icon==='finance' && (purchase || fact.key!=='Acquisition cost excl. VAT')).map(amount)}
    {rows.draft.map(amount)}
    {(rows.earlyStart || rows.earlyAvailability) && <div className={styles.accountingNotice}>
      <AssetDetailIcon kind="alert"/><span>{rows.earlyStart ? 'Depreciation starts before acquisition.' : 'Ready for use before acquisition.'}</span>
      {editAcquisition && <button type="button" onClick={e=>onEdit({action:'accountingPaperwork',accountingTopic:'Acquisition details',paperworkKey:'acquisitionDate'},e.currentTarget)}>Edit acquisition date</button>}
      {reviewDates && <button type="button" onClick={e=>onEdit({action:'accountingPaperwork',accountingTopic:'Depreciation setup',paperworkKey:'start'},e.currentTarget)}>Review dates</button>}
    </div>}
    {rows.more.length>0 && <details className={styles.disclosure}>
      <DisclosureHeading label="See more accounting details" icon="calculator" pulse/>
      <div className={styles.supportingFacts}>{rows.more.map(amount)}</div>
    </details>}
  </>;
}
