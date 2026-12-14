import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import Link from 'next/link';
import AppHeader from '../../components/AppHeader';
import FeeGuide from './FeeGuide';
import styles from './selling-fees.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = publicPageMetadata(
  '/selling-fees',
  'Machinery & Equipment Selling Fees South Africa',
  'Calculate your estimated proceeds from selling machinery or equipment in South Africa. Check flat success fees, included services and payment terms.',
);

export default function SellingFeesPage() {
  return (
    <main className={styles.page}>
      <AppHeader active="none" />
      <div className={styles.shell}>
        <section className={styles.panel} aria-labelledby="selling-title">
          <header className={styles.introduction}>
            <div>
              <h1 id="selling-title">Sell with confidence.</h1>
              <p className={styles.subtitle}>A fair price for your asset. A clear flat fee for our help.</p>
            </div>
            <div className={styles.contactAction}>
              <Link href="/contact-us" className={styles.primary}>Discuss your asset sale</Link>
              <span>Agree on the fee before marketing begins.</span>
            </div>
            <p className={styles.purpose}>We help owners work towards the best possible selling price while giving buyers a fair deal. Our agreed flat fees cover valuation, marketing and sale coordination, without percentage commissions. We believe realistic asset values support fair trade and help avoid unnecessary financial strain.</p>
          </header>

          <FeeGuide />

          <details className={styles.details}>
            <summary>Payment &amp; additional costs <span aria-hidden="true">+</span></summary>
            <div className={styles.detailsContent}>
              <p><strong>Payment.</strong> The buyer pays you directly. Our fee is due after cleared payment and the agreed completion conditions are met. No additional buyer agency fee.</p>
              <p><strong>Extra costs.</strong> Travel, inspections, transport and paid advertising need your approval before costs are incurred.</p>
            </div>
          </details>
        </section>
      </div>
      <PublicPageSchema path="/selling-fees" />
    </main>
  );
}
