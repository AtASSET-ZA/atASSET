import { serviceIcon } from '../../lib/maintenance-units';
import type {ReactNode} from 'react';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import SharedCardValue from './SharedCardValue';
import type {FinanceView} from '../../lib/finance-summary';
import CardVatToggle from '../CardVatToggle';
import folded from '../asset-register/FoldedCard.module.css';
import owner from '../../app/asset-register/page.module.css';
import styles from '../asset-register/SharedAssetCards.module.css';

type DealerHeader = {
  label:string; onOpen?:()=>void; allowVat:boolean; owner?:string; sender?:string;
  reminder:string; reading?:string; next?:string|number; serviceStatus?:string|number; problems:number; maintenance?:number;
};

function DealerService({dealer}:{dealer:DealerHeader}) {
  const {reminder,next,serviceStatus}=dealer;
  if (!reminder && !next) return null;
  const estimated=reminder.startsWith('Estimated · ');
  const message=reminder.replace(/^Estimated · /,'');
  const overdue=message.startsWith('Service overdue by ');
  const dueToday=message==='Service due today';
  const due=dueToday || message==='Service due now';
  const upcoming=message.startsWith('Next service in ');
  const amount=dueToday ? 'Due today' : due ? 'Due now' : message.replace(/^(Service overdue by |Next service in )/,'') || next;
  const caption=overdue ? 'Service overdue by' : upcoming ? 'Until next service' : 'Next service';
  const tone=overdue || due ? 'danger' : !upcoming ? undefined : serviceStatus==='Upcoming' ? 'success' : 'warning';
  const icon = serviceIcon(due ? next : amount);
  const target = next && next !== 'Scheduled' && (upcoming || overdue || due)
    ? [
        `Next service ${icon === 'usage' ? 'at' : 'on'} ${next}`,
        icon === 'usage' && dealer.reading && `Current reading: ${dealer.reading}`,
      ].filter(Boolean).join('\n')
    : undefined;
  return <div className={styles.dealerService} title={target}>
    <strong className={folded.notice} data-tone={tone}><AssetDetailIcon kind={icon}/>{amount}</strong>
    <span>{estimated && 'Estimated · '}{caption}</span>
  </div>;
}

export default function FinanceCardHeader({expanded, title,classification,status,position,value,followUp,actions,register,view,included,onToggle,amounts,headline,insurance,accounting,dealer,hideValue}: {
  hideValue?:boolean;
  dealer?:DealerHeader;
  accounting?:{amount:string; caption:string; edit?:{label:string;onClick:(button:HTMLButtonElement)=>void}};
  insurance?:import('../../lib/shared-insurance-card').InsuranceCard;
  expanded: boolean;
  view:FinanceView; included:boolean; onToggle:()=>void; amounts:Record<string,number>; headline?:string;
  title:string; classification:string; status:string; position?:string; value:number|null; followUp?:ReactNode; actions:ReactNode; register?:boolean;
}) {
  const assetView=view==='asset';
  const policy=insurance && !assetView ? insurance : undefined;
  const label=assetView ? (insurance && value==null ? undefined : 'Asset value') : policy ? (policy.showAmount ? policy.label : undefined) : headline?.replace(/ excl\. VAT$/,'');
  const amount=assetView ? value : policy ? policy.netAmount : headline ? amounts[headline] ?? null : null;
  const canToggle=policy ? policy.hasComparison : assetView ? Object.keys(amounts).some(key=>key.startsWith('Replacement price') || /^Insured for (incl|excl)/.test(key))
    : Object.keys(amounts).some(key=>!key.startsWith('Insured for') && !/^(Asset valuation|Replacement price)/.test(key) && /VAT$|^Shared facility balance/.test(key));
  const paidOff = position?.startsWith('Paid off on ') && position;
  const active=!!dealer || status==='Financed' || status==='Insured' || (accounting && (status==='In use' || status.includes('Still in use') || status==='Held'));
  const [bank, ...type] = classification.split(' · ');
  return <header className={styles.accountingHeader}>
    <div className={styles.accountingOverview}>
      <div className={owner.assetTitleBlock}>
        <h2>{title}</h2>
        <div className={styles.accountingIdentity}>
          {status && <strong className={active ? styles.financedPill : undefined}>{status}</strong>}
          {classification && (expanded
            ? <span className={styles.expandedClassification}><AssetDetailIcon kind={dealer ? "usage" : accounting ? "cube" : insurance ? "insurance" : "finance"}/>{classification}</span>
            : <span className={styles.bank}>
                <AssetDetailIcon kind={dealer ? "usage" : accounting ? "cube" : insurance ? "insurance" : "bank"}/><span><b>{bank}</b>{type.length > 0 && ' · '+type.join(' · ')}</span>
              </span>)}
        </div>
        {expanded && paidOff && <p>{paidOff}</p>}
        {expanded && followUp && <p>{followUp}</p>}
      </div>
      {dealer && !expanded ? <DealerService dealer={dealer}/> : hideValue ? null : dealer ? (value!=null || dealer.onOpen ? <SharedCardValue finance register value={value} included={included} onToggle={onToggle}
        label={dealer.label} onOpen={dealer.onOpen} emptyValue="Add value"/> : dealer.allowVat && <CardVatToggle included={included} onToggle={onToggle} showBasis/>)
        : accounting ? <SharedCardValue finance register value={null} included={included} onToggle={onToggle}
        label={accounting.caption} recorded={accounting}/>
        : label ? <SharedCardValue finance register={register} value={amount} included={included} onToggle={onToggle}
        label={label} emptyValue={policy ? policy.price(included) : 'To confirm'} allowVat={canToggle}/>
        : canToggle && <CardVatToggle included={included} onToggle={onToggle} showBasis/>}
    </div>
    <div className={expanded ? styles.financeActions : folded.footer}>
      {!expanded && dealer && (dealer.owner || dealer.sender || dealer.maintenance || dealer.problems>0) && <div className={folded.info}>
        {(dealer.owner || dealer.sender) && <span className={folded.notice}>
          <AssetDetailIcon kind="sharedBy"/>{dealer.owner ? 'Owner' : 'Shared by'}
          <strong className={styles.dealerOwner}>{dealer.owner || dealer.sender}</strong>
        </span>}
        {!!dealer.maintenance && <span className={folded.notice} data-tone="warning">
          <AssetDetailIcon kind="clock"/>{dealer.maintenance} maintenance {dealer.maintenance===1 ? 'alert' : 'alerts'}
        </span>}
        {dealer.problems>0 && <span className={folded.notice} data-tone="danger">
          <AssetDetailIcon kind="alert"/>{dealer.problems} open {dealer.problems===1 ? 'problem' : 'problems'}
        </span>}
      </div>}
      {!expanded && !dealer && (paidOff || followUp) && <div className={folded.info}>
        {paidOff && <span className={folded.notice} data-tone="success"><AssetDetailIcon kind="status"/>{paidOff}</span>}
        {followUp && <span className={folded.notice} data-tone={insurance && !insurance.urgent ? undefined : "warning"}><AssetDetailIcon kind="clock"/>{followUp}</span>}
      </div>}
      {actions}
    </div>
  </header>;
}
