import Link from 'next/link';
import ContactButton from '../contact-us/contact-button';
import { rand } from '../../lib/hosting-pricing';
import PricingIcon from './pricing-icon';
import styles from './pricing.module.css';

type FreeBusinessProps = {
  freeBusinessCredits?: number;
  signedIn: boolean;
  onCompare: () => void;
};

export function FreeBusiness({ freeBusinessCredits, signedIn, onCompare }: FreeBusinessProps) {
  const credits = freeBusinessCredits === undefined
    ? 'Monthly action credits'
    : `${freeBusinessCredits} action ${freeBusinessCredits === 1 ? 'credit' : 'credits'} per month`;

  return (
    <section className={styles.freeBusiness} data-free-business aria-label="Free Business access">
      <div className={styles.freeSummary}>
        <span className={styles.accessIcon}><PricingIcon name="admin" /></span>
        <div>
          <strong>{credits}</strong>
          <p>Your allowance resets monthly on the 1st. Check your balance in Account.</p>
        </div>
        <strong className={styles.freePrice}>{rand(0)} <span>/ month</span></strong>
      </div>
      <dl className={styles.freeBenefits}>
        <div>
          <dt>Your workspace</dt>
          <dd>Manage registers, stocklists and adverts. Update shared assets with permission.</dd>
        </div>
        <div>
          <dt>Always free</dt>
          <dd>Viewing records, messaging and sharing links use no credits.</dd>
        </div>
        <div>
          <dt>How credits work</dt>
          <dd>If you open Manage, save an entry and download a report, you use <strong>3 credits</strong> in total. Each action uses one credit.</dd>
        </div>
        <div>
          <dt>At zero credits</dt>
          <dd>You can still view shared assets. Wait for the monthly reset or upgrade.</dd>
        </div>
      </dl>
      <div className={styles.freeActions}>
        <ContactButton inline topic="Free Business" />
        <div>
          <p className={styles.freeUpgrade}>Choose Paid Business for staff access and unlimited actions.</p>
          <button type="button" className={styles.compareAction} onClick={onCompare}>Compare Paid Business</button>
        </div>
        <Link className={styles.button} href={signedIn ? '/account' : '/auth?accountType=business&offer=free#signup'}>
          {signedIn ? 'Go to my account' : 'Create free account'}
        </Link>
      </div>
    </section>
  );
}
