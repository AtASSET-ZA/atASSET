import type {ReactNode} from 'react';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import SharedCardValue from './SharedCardValue';
import type {FinanceView} from '../../lib/finance-summary';
import CardVatToggle from '../CardVatToggle';
import folded from '../asset-register/FoldedCard.module.css';
import owner from '../../app/asset-register/page.module.css';
import styles from '../asset-register/SharedAssetCards.module.css';

export default function FinanceCardHeader({expanded, title,classification,status,position,value,followUp,actions,register,view,included,onToggle,amounts,headline}: {
  expanded: boolean;
  view:FinanceView; included:boolean; onToggle:()=>void; amounts:Record<string,number>; headline?:string;
  title:string; classification:string; status:string; position?:string; value:number|null; followUp?:ReactNode; actions:ReactNode; register?:boolean;
}) {
  const assetView=view==='asset';
  const label=assetView ? 'Asset value' : headline?.replace(/ excl\. VAT$/,'');
  const amount=assetView ? value : headline ? amounts[headline] ?? null : null;
  const canToggle=assetView ? Object.keys(amounts).some(key=>key.startsWith('Replacement price') || /^Insured for (incl|excl)/.test(key))
    : Object.keys(amounts).some(key=>!key.startsWith('Insured for') && !/^(Asset valuation|Replacement price)/.test(key) && /VAT$|^Shared facility balance/.test(key));
  const paidOff = position?.startsWith('Paid off on ') && position;
  const [bank, ...type] = classification.split(' · ');
  return <header className={styles.accountingHeader}>
    <div className={styles.accountingOverview}>
      <div className={owner.assetTitleBlock}>
        <h2>{title}</h2>
        <div className={styles.accountingIdentity}>
          <strong className={status==='Financed' ? styles.financedPill : undefined}>{status}</strong>
          {classification && (expanded
            ? <span className={styles.expandedClassification}><AssetDetailIcon kind="finance"/>{classification}</span>
            : <span className={styles.bank}>
                <AssetDetailIcon kind="bank"/><span><b>{bank}</b>{type.length > 0 && ' · '+type.join(' · ')}</span>
              </span>)}
        </div>
        {expanded && paidOff && <p>{paidOff}</p>}
        {expanded && followUp && <p>{followUp}</p>}
      </div>
      {label ? <SharedCardValue finance register={register} value={amount} included={included} onToggle={onToggle}
        label={label} emptyValue="To confirm" allowVat={canToggle}/>
        : canToggle && <CardVatToggle included={included} onToggle={onToggle} showBasis/>}
    </div>
    <div className={expanded ? styles.financeActions : folded.footer}>
      {!expanded && (paidOff || followUp) && <div className={folded.info}>
        {paidOff && <span className={folded.notice} data-tone="success"><AssetDetailIcon kind="status"/>{paidOff}</span>}
        {followUp && <span className={folded.notice} data-tone="warning"><AssetDetailIcon kind="clock"/>{followUp}</span>}
      </div>}
      {actions}
    </div>
  </header>;
}
