'use client';

import { useState } from 'react';
import { createPortal } from '../components/WebsitePortal';
import AssetDetailIcon from '../components/asset-register/AssetDetailIcon';
import VatSwitch, { type AssetVatBasis } from '../components/asset-register/AssetVatPicker';
import { useLeadDialog } from '../components/leads/useLeadDialog';
import { financeCardMoney } from '../lib/finance-summary';
import { VAT_RATE } from '../lib/pricing-vat';
import chrome from '../components/AccountDialog.module.css';
import overlay from '../components/DealerAssetCorrectionEditor.module.css';
import styles from '../components/leads/CoverReviewPrompt.module.css';
import demo from './home-finance-comparison.module.css';

const title = '2023 Toyota Hilux Single Cab';
const money = (cents: number) => financeCardMoney(cents / 100, '', false).value;

type Props = { onClose: () => void };

export default function HomeFinanceComparison({ onClose }: Props) {
  return createPortal(
    <div className={demo.comparison}><ComparisonDialog onClose={onClose}/></div>,
    document.body,
  );
}

function ComparisonDialog({ onClose }: Props) {
  const ref = useLeadDialog(onClose);
  const [basis, setBasis] = useState<AssetVatBasis>('Including VAT');
  // Both demo figures are VAT-inclusive. Subtract the amounts shown to the cent.
  const cents = (gross: number) => Math.round(gross * 100 / (basis === 'Including VAT' ? 1 : 1 + VAT_RATE));
  const asset = cents(272723);
  const balance = cents(310000);
  const metric = (label: string, icon: string, value: number) => <div className={styles.metric}>
    <span><AssetDetailIcon kind={icon}/>{label}</span>
    <strong>{money(value)}</strong>
    <div className={styles.bar} aria-hidden="true"><i style={{ width: (100 * value / balance) + '%' }}/></div>
  </div>;

  return (
    <div className={overlay.overlay + ' ' + styles.reviewHost} data-website-overlay data-page-scroll-lock
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={ref} className={chrome.surface + ' ' + styles.dialog} role="dialog" aria-modal="true"
        tabIndex={-1} data-finance-comparison aria-label="Finance comparison">
        <header className={styles.header}>
          <div><h2>Finance comparison</h2><p>{title}</p></div>
          <VatSwitch label="Include VAT in finance comparison" value={basis} onChange={setBasis}/>
          <button className={chrome.close} data-modal-close="true" type="button" aria-label="Close finance comparison" onClick={onClose}>×</button>
        </header>
        <div className={styles.body}>
          <div className={styles.values}>
            <img src="/home/insurance/hilux.webp" className={styles.photo} alt={title}/>
            <div className={styles.amounts}>
              {metric('Estimated asset value', 'market', asset)}
              {metric('Outstanding balance', 'finance', balance)}
            </div>
          </div>
          <dl className={styles.facts}>
            <div><dt><AssetDetailIcon kind="bank"/>Financier</dt><dd>Demo Finance</dd></div>
            <div><dt><AssetDetailIcon kind="registration"/>Agreement</dt><dd>FIN-10458</dd></div>
            <div><dt><AssetDetailIcon kind="year"/>As at</dt><dd>30 November 2026</dd></div>
          </dl>
          <div className={styles.notice} aria-live="polite">
            <AssetDetailIcon kind="alert"/>
            <span>The balance is <b>{money(balance - asset)} above</b> the estimated asset value.</span>
          </div>
        </div>
      </section>
    </div>
  );
}
