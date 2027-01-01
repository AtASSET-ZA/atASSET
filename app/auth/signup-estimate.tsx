import type { BillingPlan } from '../../lib/billing-shared';
import { rand } from '../../lib/hosting-pricing';
import type { PackageEstimate } from '../../lib/subscription-estimate';
import PricingIcon from '../pricing/pricing-icon';
import styles from './owner-signup.module.css';

type Props = {
  plan?: BillingPlan;
  estimate: PackageEstimate | null;
  credits: number;
  loading: boolean;
  error: string;
  held: boolean;
};

// An estimate is a price reference. Only the published software plan is accepted at signup.
export default function BusinessSummary({ plan, estimate, credits, loading, error, held }: Props) {
  const annual = plan?.interval === 'annual';
  const price = plan ? rand(plan.amountCents) + (annual ? ' / year' : ' / month') : 'R0 / month';
  const help = plan && estimate?.audience === 'business' && estimate.offer === plan.key && estimate.services.length
    ? estimate : null;
  const features = plan
    ? ['Manage clients, stocklists and adverts', 'Update shared assets with permission', 'Give your team access']
    : ['Work with assets your clients share', 'Update records with permission', 'View records without using credits'];

  return <aside className={styles.summary} data-business-signup-summary data-signup-estimate={help ? '' : undefined}
    aria-label="Package summary" aria-live="polite">
    {error ? <p role="alert">{error}</p> : loading ? <p role="status">Loading your package…</p> : <>
      <div className={styles.plan}>
        <PricingIcon name="clients"/>
        <div>
          <h2>{plan ? 'Paid Business' : 'Free Business'}</h2>
          <p>{plan ? 'Unlimited actions and staff access'
            : credits + (credits === 1 ? ' action credit' : ' action credits') + ' per month'}</p>
        </div>
      </div>
      <div className={styles.block}>
        <div className={styles.line}>Software<strong>{price}</strong></div>
        {plan && <p>We’ll email your invoices.{!held && Number.isInteger(plan.dueDays) && (plan.dueDays === 0 ? ' Payment is due on issue.'
          : ' Payment is due within ' + plan.dueDays + (plan.dueDays === 1 ? ' day.' : ' days.'))}</p>}
      </div>
      {plan && help ? <div className={styles.block}>
        <h3>Optional help</h3>
        <p>You’ll approve these services separately.</p>
        {help.services.map(service => <div key={service.label} className={styles.service}>
          <div className={styles.line}>{service.label}<strong>{service.price}</strong></div>
        </div>)}
        {help.monthlyAdminCents > 0 && <div className={styles.service}>
          <div className={styles.line}>
            <strong>{help.host ? 'Software + admin' : annual ? 'Recurring costs' : 'Monthly total with admin'}</strong>
            <strong>{annual ? <>
              <span>{price}</span> + <span>{rand(help.monthlyAdminCents)} / month</span>
            </> : rand(plan.amountCents + help.monthlyAdminCents) + ' / month'}</strong>
          </div>
        </div>}
      </div> : <div className={styles.block}>
        <h3>What’s included</h3>
        <ul className={styles.features}>
          {features.map(feature => <li key={feature}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
              <path d="m3 12 6 6L21 5"/>
            </svg>
            {feature}
          </li>)}
        </ul>
      </div>}
    </>}
  </aside>;
}
