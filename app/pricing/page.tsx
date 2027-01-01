import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import AppHeader from '../../components/AppHeader';
import { getAnyServerSession } from '../../lib/auth-session';
import PricingContent from './pricing-content';
import { pricingAudience } from '../../lib/subscription-options';
import { globalBillingControl, listBillingPlans, signupTerms } from '../../lib/billing';

// The shared header reads search params and the visitor's session.
// Match the request-time rendering used by the other public website pages.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata = publicPageMetadata(
  '/pricing',
  'Asset Management Software Pricing in South Africa',
  'Compare Owner, Free Business and Paid Business plans. Check pricing by asset count, monthly action credits and staff access for your team.',
);

export default async function PricingPage({ searchParams }: { searchParams?: { audience?: string } }) {
  const session = await getAnyServerSession();
  const [offers, terms, billing] = await Promise.all([listBillingPlans(), signupTerms(), globalBillingControl()]);
  const initialAudience = pricingAudience(searchParams?.audience);
  return (
    <main>
      <AppHeader active="none" />
      <PricingContent signedIn={Boolean(session?.user?.id)} initialAudience={initialAudience} offers={offers} billingHeld={billing.held} trialDays={terms.trial_days} freeBusinessCredits={terms.monthly_credits} />
      <PublicPageSchema path="/pricing" />
    </main>
  );
}
