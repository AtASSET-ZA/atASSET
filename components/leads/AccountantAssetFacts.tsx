import {accountingRows, type AccountantIdentityFact} from '../../lib/accountant-card';
import type {ReportRow} from '../../lib/register-audience-report';
import {sharedFactEditor,type FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import owner from '../asset-register/AssetCardDetails.module.css';
import styles from './FinanceDetails.module.css';

const topicFor:Record<string,FactEditor['accountingTopic']> = {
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
  const ownerName=String(row['Registered owner'] || 'Not recorded');
  const ownerEditor=sharedFactEditor('Accountant','Registered owner',actions,ownerName);
  const ownerContent=<><span className={owner.detailLabel}><AssetDetailIcon kind="sharedBy"/>Registered owner</span><strong>{ownerName}</strong></>;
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
  return <div className={purchase ? styles.compactFacts : styles.facts}>
    {!purchase && Object.hasOwn(row,'Registered owner') && (ownerEditor
      ? <button type="button" className={styles.row} aria-label="Edit registered owner" onClick={event=>onEdit(ownerEditor,event.currentTarget)}>{ownerContent}</button>
      : <div className={styles.row}>{ownerContent}</div>)}
    {(purchase ? rows.purchase : rows.primary).map(render)}
    {!purchase && <details className={styles.disclosure}>
      <DisclosureHeading label="See more accounting details" icon="info" pulse/>
      <div className={styles.facts}>{rows.more.length ? rows.more.map(render) : <p>No further accounting details recorded.</p>}</div>
    </details>}
  </div>;
}
