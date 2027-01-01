import AppHeader from '../../components/AppHeader';
import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import FeeGuide from './FeeGuide';
import styles from './selling-fees.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = publicPageMetadata(
  '/selling-fees',
  'Asset Sale Fees & Proceeds Calculator in South Africa',
  'Calculate your estimated proceeds after a flat success fee. See what atASSET includes when helping you value, market and sell machinery or equipment.',
);

function SaleIntroduction() {
  return (
    <div className={styles.introduction}>
      <h1 id="selling-title">Sell with confidence.</h1>
      <p>We help you value, market and sell your asset for an agreed flat fee. No percentage commission.</p>
      <h2 id="included-title">Included in our fee</h2>
      <div className={styles.branches} aria-hidden="true" />
      <ul className={styles.services} aria-labelledby="included-title">
        <li>
          <svg viewBox="0 0 64 56" aria-hidden="true">
            <path d="m26 44-4 4a4 4 0 0 1-6 0L4 36a4 4 0 0 1 0-6L28 6a7 7 0 0 1 5-2h13a5 5 0 0 1 5 5v13" />
            <circle cx="40" cy="15" r="4" />
            <circle cx="43" cy="37" r="11" />
            <path d="m51 45 9 9" />
          </svg>
          Valuation &amp;<br />pricing
        </li>
        <li>
          <svg viewBox="0 0 64 56" aria-hidden="true">
            <g transform="rotate(-10 32 28)">
              <path d="M16 18H9a8 8 0 0 0 0 16h7c9 0 18 5 26 11V7c-8 6-17 11-26 11Zm0 0v16m-7 0 3 14a4 4 0 0 0 8-2l-3-12M42 19a7 7 0 0 1 0 14" />
              <path d="M54 26h8m-10-9 6-5m-6 23 6 5" />
            </g>
          </svg>
          Marketing &amp;<br />negotiations
        </li>
        <li>
          <svg viewBox="0 0 64 56" aria-hidden="true">
            <path d="M2 24 16 7l7 5L9 30Zm60 0L48 7l-7 5 14 18Z" />
            <path d="M22 13h8m12 1-6-1q-4-1-7 2l-8 8q3 5 8 2l4-3 15 12q3 3-1 6l-2 1m-6-6 6 5q3 3-2 6l-3-1m-6-5 6 5q2 5-4 5l-6-5m22-17-5 5M11 28l4 4" />
            <path d="m15 32 2-2a3.5 3.5 0 0 1 5 5l-2 2a3.5 3.5 0 0 1-5-5Zm5 5 3-3a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5-5Zm5 5 2-2a3.5 3.5 0 0 1 5 5l-2 2a3.5 3.5 0 0 1-5-5Z" />
          </svg>
          Sale<br />coordination
        </li>
      </ul>
    </div>
  );
}

function PaymentTerms() {
  return (
    <details className={styles.details}>
      <summary>Payment &amp; additional costs <span aria-hidden="true">+</span></summary>
      <div className={styles.detailsContent}>
        <p><strong>Payment.</strong> The buyer pays you directly. Our fee is due after cleared payment and the agreed completion conditions are met. No additional buyer agency fee.</p>
        <p><strong>Extra costs.</strong> Travel, inspections, transport and paid advertising need your approval before costs are incurred.</p>
      </div>
    </details>
  );
}

export default function SellingFeesPage() {
  return (
    <main data-selling-fees-page>
      <AppHeader active="none" />
      <FeeGuide introduction={<SaleIntroduction />} paymentTerms={<PaymentTerms />} />
      <PublicPageSchema path="/selling-fees" />
    </main>
  );
}
