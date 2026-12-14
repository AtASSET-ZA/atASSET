import type {ReactNode} from 'react';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import SharedCardValue from './SharedCardValue';
import type {FinanceView} from '../../lib/finance-summary';
import CardVatToggle from '../CardVatToggle';
import folded from '../asset-register/FoldedCard.module.css';
import owner from '../../app/asset-register/page.module.css';
import styles from '../asset-register/SharedAssetCards.module.css';

export default function FinanceCardHeader({expanded, title,classification,status,position,value,followUp,actions,register,view,included,onToggle,amounts,headline,insurance,accounting,dealer}: {
  dealer?:{label:string; onOpen?:()=>void; allowVat:boolean; urgent:boolean};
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
      {dealer ? (value!=null || dealer.onOpen ? <SharedCardValue finance register value={value} included={included} onToggle={onToggle}
        label={dealer.label} onOpen={dealer.onOpen} emptyValue="Add value"/> : dealer.allowVat && <CardVatToggle included={included} onToggle={onToggle} showBasis/>)
        : accounting ? <SharedCardValue finance register value={null} included={included} onToggle={onToggle}
        label={accounting.caption} recorded={accounting}/>
        : label ? <SharedCardValue finance register={register} value={amount} included={included} onToggle={onToggle}
        label={label} emptyValue={policy ? policy.price(included) : 'To confirm'} allowVat={canToggle}/>
        : canToggle && <CardVatToggle included={included} onToggle={onToggle} showBasis/>}
    </div>
    <div className={expanded ? styles.financeActions : folded.footer}>
      {!expanded && (paidOff || followUp) && <div className={folded.info}>
        {paidOff && <span className={folded.notice} data-tone="success"><AssetDetailIcon kind="status"/>{paidOff}</span>}
        {followUp && <span className={folded.notice} data-tone={dealer && !dealer.urgent || insurance && !insurance.urgent ? undefined : "warning"}><AssetDetailIcon kind="clock"/>{followUp}</span>}
      </div>}
      {actions}
    </div>
  </header>;
}
