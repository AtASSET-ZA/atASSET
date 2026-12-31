import Link from 'next/link';
import type { BillingPlan } from '../../lib/billing-shared';
import { rand } from '../../lib/hosting-pricing';
import type { PackageEstimate } from '../../lib/subscription-estimate';
import styles from './signup-estimate.module.css';

type Props = {
  estimate: PackageEstimate;
  plan?: BillingPlan;
  trialDays: number;
  expanded: boolean;
  onToggle: () => void;
};

export default function SignupEstimate({ estimate, plan, trialDays, expanded, onToggle }: Props) {
  return <section className={styles.estimate} aria-label="Your package" data-signup-estimate>
    <div className={styles.header}>
      <strong>Your package</strong>
      <Link href={estimate.editHref}>Edit package</Link>
    </div>
    <dl>
      <div>
        <dt>{plan ? plan.description : `Owner · ${trialDays}-day free trial`}</dt>
        <dd>{plan ? `${rand(plan.amountCents)}/${plan.interval === 'annual' ? 'year' : 'month'}` : rand(0)}</dd>
      </div>
      {estimate.services.map(service => <div key={service.label}>
        <dt>{service.label}</dt><dd>{service.price}</dd>
      </div>)}
      {plan?.interval === 'monthly' && estimate.monthlyAdminCents > 0 && <div className={styles.subtotal}>
        <dt>Subscription + admin</dt><dd>{rand(plan.amountCents + estimate.monthlyAdminCents)}/month</dd>
      </div>}
    </dl>
    <p>Signup covers only your {plan ? 'subscription' : 'free trial'}. Arrange optional services separately with atASSET.</p>
    <button type="button" aria-expanded={expanded} aria-controls="signup-plan-controls" onClick={onToggle}>
      {expanded ? 'Hide plan options' : 'Change starting plan'}
    </button>
  </section>;
}
