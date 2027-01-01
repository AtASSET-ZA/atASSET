import Image from 'next/image';
import { useId, type CSSProperties } from 'react';
import { RoleArtwork } from '../home-artwork';
import { RoleBranches } from '../home-role-selector';
import ContactButton from '../contact-us/contact-button';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import { businessOffers, ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import type { BillingPlan } from '../../lib/billing-shared';

function AccountChoice({ title, price, period = 'month', caption, description, onClick }: {
  title: 'Owner' | 'Business' | 'Free Business' | 'Paid Business';
  price: string;
  period?: 'month' | 'year' | null;
  caption: string;
  description: string[];
  onClick: () => void;
}) {
  const owner = title === 'Owner';
  const team = title !== 'Free Business';
  const id = useId();
  return (
    <button className={`${home.role} ${styles.accountCard}`} type="button"
      data-business-option={title === 'Free Business' ? 'free' : title === 'Paid Business' ? 'paid' : undefined} aria-labelledby={id + '-title'}
      aria-describedby={`${id}-description ${id}-price ${id}-caption`} onClick={onClick}>
      {owner ? <RoleArtwork image="asset-owners" /> : (
        <Image className={styles.businessArt} alt="" unoptimized
          src={team ? '/home/business-team.webp' : '/home/business-individual.webp'}
          width={team ? 308 : 208} height={172} />
      )}
      <strong id={id + '-title'} className={styles.accountTitle}>{title}</strong>
      <span id={id + '-description'} className={styles.accountDescription}>
        <span>{description.map((line, i) => <span key={line}>{i > 0 && ' '}{line}</span>)}</span>
      </span>
      <span id={id + '-price'} className={styles.priceLine} data-free-plan={title === 'Business' || undefined} style={{ '--price-length': price.length } as CSSProperties}>
        {owner && period && <span>From </span>}
        <strong>{price}</strong>
        {period && <span> / {period}</span>}
      </span>
      <span id={id + '-caption'} className={styles.annualCaption}><strong>{caption}</strong></span>
    </button>
  );
}

type Props = {
  offers: BillingPlan[];
  credits?: number;
  trialDays?: number;
} & (
  | { business: true; onSelect: (screen: 'free' | 'paid') => void }
  | { business: false; onSelect: (screen: 'owner' | 'business') => void }
);

export function creditAllowance(credits?: number, free = false) {
  return credits === undefined ? 'Monthly action credits'
    : `${credits} ${free ? 'free ' : ''}action ${credits === 1 ? 'credit' : 'credits'} per month`;
}

export default function SubscriptionChoices(props: Props) {
  const { business, offers, credits, trialDays } = props;
  const options = business ? businessOffers(offers) : ownerPackageOptions(offers)[0];
  const rate = options.monthly ?? options.annual;
  const price = rate ? rand(rate.amountCents) : 'Enquire';
  const period = rate ? rate.interval === 'monthly' ? 'month' : 'year' : null;
  return <>
    <div className={`${home.explore} ${styles.shell}`} data-business={business ? 'compare' : undefined}>
      <h1>{business ? 'Business Packages' : 'Subscriptions'}</h1>
      <p>{business ? 'Which Business package suits you?' : 'Which account is right for you?'}</p>
      <RoleBranches count={2}/>
      <section className={`${home.roleGrid} ${styles.pricingChoices}`} aria-label="Choose your account">
        {props.business ? <>
          <AccountChoice title="Free Business" price={rand(0)} caption="Viewing uses no credits"
            description={['Single-user access', creditAllowance(credits)]}
            onClick={() => props.onSelect('free')}/>
          <AccountChoice title="Paid Business" price={price} period={period}
            caption={options.monthly && options.annual ? 'or ' + rand(options.annual.amountCents) + ' / year' : rate ? 'One billing option available' : 'Contact us for pricing'}
            description={['Staff access included', 'Unlimited actions']}
            onClick={() => props.onSelect('paid')}/>
        </> : <>
          <AccountChoice title="Owner" price={price} period={period}
            caption={trialDays && trialDays > 0 ? trialDays + '-day free trial' : 'Explore Owner packages'}
            description={['Manage assets you or', 'your business own.']}
            onClick={() => props.onSelect('owner')}/>
          <AccountChoice title="Business" price="Free plan available" period={null}
            caption={creditAllowance(credits, true)}
            description={['Work with clients’ assets, manage stock', 'or provide asset-related services.']}
            onClick={() => props.onSelect('business')}/>
        </>}
      </section>
    </div>
    <ContactButton topic={business ? 'Business packages' : 'subscription options'} />
  </>;
}
