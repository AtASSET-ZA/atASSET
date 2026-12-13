import {accountingRows, type AccountantIdentityFact} from '../../lib/accountant-card';
import type {ReportRow} from '../../lib/register-audience-report';
import {sharedFactEditor,type FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import owner from '../asset-register/AssetCardDetails.module.css';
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
    <span className={owner.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>
    <span className={pulse ? styles.pulseIndicator : styles.indicator} aria-hidden="true"><i className={styles.chevron}/></span>
  </summary>;
}

export function AccountantAssetIdentity({facts}: {facts: AccountantIdentityFact[]}) {
  if (!facts.length) return null;
  return <details className={styles.identityDisclosure} open>
    <DisclosureHeading label="Asset details" icon="cube"/>
    <div className={styles.compactFacts}>
      {facts.map(fact => <div key={fact.icon} className={styles.row}>
        <span className={owner.detailLabel}><AssetDetailIcon kind={fact.icon}/>{fact.label}</span>
        <strong>{fact.value || 'Not recorded'}</strong>
      </div>)}
    </div>
  </details>;
}

export default function AccountantAssetFacts({row,purchase,actions,onEdit}: {
  row:ReportRow; purchase:boolean; actions:string[];
  onEdit:(editor:FactEditor,button:HTMLButtonElement)=>void;
}) {
  const rows=accountingRows(row);
  const ownerName=String(row['Owner'] || 'Not recorded');
  const ownerEditor=sharedFactEditor('Accountant','Owner',actions,ownerName);
  const ownerContent=<><span className={owner.detailLabel}><AssetDetailIcon kind="sharedBy"/>Owner</span><strong>{ownerName}</strong></>;
  function render(fact:(typeof rows.purchase)[number]) {
    const label=<span className={owner.detailLabel}><AssetDetailIcon kind={fact.icon}/>{fact.label}</span>;
    const topic=topicFor[fact.key];
    if (topic && sharedFactEditor('Accountant',fact.key,actions,fact.value)) {
      const reference=fact.key==='Accounting reference' && !fact.value;
      return <button key={fact.key} type="button" className={styles.row}
        aria-label={reference ? 'Add reference' : 'Edit '+fact.label.toLowerCase()} onClick={e=>onEdit({action:'accountingPaperwork',accountingTopic:topic},e.currentTarget)}>
        {label}<strong>{fact.value || <span className={styles.gapAction}>{reference ? '+ Add reference' : 'Add '+fact.label.toLowerCase()}</span>}</strong>
      </button>;
    }
    return <div key={fact.key} className={styles.row}>{label}<strong>{fact.value || 'Not recorded'}</strong></div>;
  }
  const reviewDates=sharedFactEditor('Accountant','Depreciation start date',actions,'');
  return <div className={purchase ? styles.compactFacts : styles.facts}>
    {!purchase && Object.hasOwn(row,'Owner') && (ownerEditor
      ? <button type="button" className={styles.row} aria-label="Edit owner" onClick={event=>onEdit(ownerEditor,event.currentTarget)}>{ownerContent}</button>
      : <div className={styles.row}>{ownerContent}</div>)}
    {!purchase && rows.earlyStart && <div className={styles.accountingNotice}>
      <AssetDetailIcon kind="alert"/><span>Depreciation starts before acquisition.</span>
      {reviewDates && <button type="button" onClick={e=>onEdit({action:'accountingPaperwork',accountingTopic:'Depreciation setup'},e.currentTarget)}>Review dates</button>}
    </div>}
    {(purchase ? rows.purchase : rows.primary).map(render)}
    {!purchase && rows.draft.length>0 && <div className={styles.compactFacts} role="group" aria-label="Draft figures">{rows.draft.map(render)}</div>}
    {!purchase && <details className={styles.disclosure}>
      <DisclosureHeading label="See more accounting details" icon="info" pulse/>
      {rows.more.length ? <div className={styles.compactFacts}>{rows.more.map(render)}</div> : <p>No further accounting details recorded.</p>}
    </details>}
  </div>;
}
