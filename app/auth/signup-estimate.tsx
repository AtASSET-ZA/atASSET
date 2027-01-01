import type { ReactNode } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { rand } from '../../lib/hosting-pricing';
import type { PackageEstimate } from '../../lib/subscription-estimate';
import PricingIcon from '../pricing/pricing-icon';
import styles from './owner-signup.module.css';
import business from './business-signup.module.css';

type Props = {
  plan?: BillingPlan;
  estimate: PackageEstimate | null;
  credits: number;
  loading: boolean;
  error: string;
  held: boolean;
  onEdit?: () => void;
  changed?: boolean;
  children?: ReactNode;
};

// Only the published software price is agreed to at signup. Extras are separate requests.
export default function BusinessSummary({ plan, estimate, credits, loading, error, held, onEdit, changed, children }: Props) {
  const annual = plan?.interval === 'annual';
  const price = plan ? rand(plan.amountCents) + (annual ? ' / year' : ' / month') : 'R0 / month';
  const help = plan && estimate?.audience === 'business' && estimate.offer === plan.key && estimate.services.length
    ? estimate : null;
  const features = plan
    ? ['Manage clients, stocklists and adverts', 'Update shared assets with permission', 'Give your team access']
    : ['View shared assets without using credits', 'Update records with permission', 'Message clients and share links'];

  return <aside className={styles.summary} data-business-signup-summary data-signup-estimate={help ? '' : undefined}
    aria-label="Package summary" aria-live="polite">
    {error ? <p role="alert">{error}</p> : loading ? <p role="status">Loading your package…</p> : <>
      <div className={styles.plan}>
        <PricingIcon name="clients"/>
        <div className={business.plan}>
          <h2>{plan ? 'Paid Business' : 'Free Business'}</h2>
          {plan && onEdit && <button className={styles.billingToggle} type="button" onClick={onEdit} aria-haspopup="dialog">Edit package</button>}
          <p>{plan ? 'Unlimited actions and staff access'
            : credits + (credits === 1 ? ' action credit' : ' action credits') + ' per month'}</p>
        </div>
      </div>
      {children}
      <div className={styles.block}>
        <div className={styles.line}>{plan ? 'Software subscription' : 'Software · 1 user'}<strong>{price}</strong></div>
        {!plan ? <p>Credits reset on the 1st of each month.</p> : <>
          <p>We’ll email your invoices.{!held && Number.isInteger(plan.dueDays) && (plan.dueDays === 0 ? ' Payment is due on issue.'
            : ' Payment is due within ' + plan.dueDays + (plan.dueDays === 1 ? ' day.' : ' days.'))}</p>
          {changed && <p className={business.changed}>You switched to {annual ? 'yearly' : 'monthly'} billing. Confirm the new price.</p>}
        </>}
      </div>
      {help ? <div className={styles.block}>
        <h3>Optional services</h3>
        <p>You’ll approve these services separately.</p>
        {help.services.map(service => <div key={service.label} className={styles.service}>
          <div className={styles.line}>{service.label === 'Remote upload help' ? 'WhatsApp upload' : service.label.replace('Admin help ·', 'Admin ·')}
            <strong>{service.price.replace('/', ' / ')}</strong>
          </div>
          {service.label === 'Remote upload help' && <p>One-off setup</p>}
        </div>)}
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
