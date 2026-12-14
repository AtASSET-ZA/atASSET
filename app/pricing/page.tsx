import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import AppHeader from '../../components/AppHeader';
import { getAnyServerSession } from '../../lib/auth-session';
import PricingContent from './pricing-content';
import { pricingAudience } from '../../lib/subscription-options';
import { listBillingPlans, signupTerms } from '../../lib/billing';
import styles from './pricing.module.css';

// The shared header reads search params and the visitor's session.
// Match the request-time rendering used by the other public website pages.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = publicPageMetadata(
  '/pricing',
  'Asset Management Software Pricing South Africa',
  'Compare atASSET Owner, Free Business and Paid Business subscriptions, client hosting and optional assistance in South Africa.',
);

export default async function PricingPage({ searchParams }: { searchParams?: { audience?: string } }) {
  const session = await getAnyServerSession();
  const [offers,terms]=await Promise.all([listBillingPlans(),signupTerms()]);
  const initialAudience = pricingAudience(searchParams?.audience);
  return (
    <main className={styles.page}>
      <AppHeader active="none" />
      <PricingContent signedIn={Boolean(session?.user?.id)} initialAudience={initialAudience} offers={offers} trialDays={terms.trial_days} freeBusinessCredits={terms.monthly_credits} referralCredits={terms.referral_credits} />
      <PublicPageSchema path="/pricing" />
    </main>
  );
}
