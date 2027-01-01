import Link from 'next/link';
import ContactButton from '../contact-us/contact-button';
import PricingIcon from './pricing-icon';
import { creditAllowance } from './subscription-choices';
import styles from '../home-owner-packages.module.css';
import css from './free-business.module.css';

type Props = {
  credits?: number;
  signedIn: boolean;
  signupHref: string;
  onCompare: () => void;
};

function Actions({ heading, items }: { heading: string; items: string[] }) {
  return <div>
    <h2>{heading}</h2>
    <ul>{items.map(text => <li key={text}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12 4 4 10-10"/>
      </svg>
      {text}
    </li>)}</ul>
  </div>;
}

export function FreeBusiness({ credits, signedIn, signupHref, onCompare }: Props) {
  return <section className={styles.packages + ' ' + css.free} data-free-business aria-labelledby="free-title">
    <h1 id="free-title">Free Business</h1>
    <h2>Work with assets your clients share with you.</h2>
    <p>View their details and update records with permission.</p>
    <div className={styles.summary + ' ' + css.card}>
      <div className={css.allowance}>
        <PricingIcon name="admin"/>
        <div><strong>{creditAllowance(credits)}</strong><p>Credits reset on the 1st of each month.</p></div>
        <span><b>R0</b> / month</span>
      </div>
      <div className={css.actions}>
        <Actions heading="Always free" items={['View shared assets', 'Send messages', 'Share links']}/>
        <Actions heading="1 credit per action" items={['Open Manage', 'Save an entry', 'Download a report']}/>
      </div>
    </div>
    <p className={styles.note}>You can still view shared assets when you run out of credits.</p>
    <div className={styles.ownerActions}>
      <Link href={signedIn ? '/account' : signupHref} className={styles.primary} data-business-free>
        {signedIn ? 'Go to my account' : 'Create free account'}
      </Link>
      <button type="button" className={styles.textLink} data-business-compare onClick={onCompare}>Compare with Paid Business</button>
    </div>
    <ContactButton topic="Free Business"/>
  </section>;
}
