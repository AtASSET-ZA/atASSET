'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useId, useState, type CSSProperties } from 'react';
import { RoleArtwork } from '../home-artwork';
import { RoleBranches } from '../home-role-selector';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import PackageJourney from './owner-journey';
import PricingModal from './pricing-modal';
import PricingIcon from './pricing-icon';
import { businessHosting, ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import type { BillingPlan } from '../../lib/billing-shared';
import type { PricingAudience } from '../../lib/subscription-options';

function AccountChoice({ title, price, period = 'month', caption, benefit, description, onClick }: {
  title: 'Owner' | 'Free Business' | 'Paid Business';
  price: string;
  period?: 'month' | 'year' | null;
  caption: string;
  benefit?: string;
  description: string[];
  onClick: () => void;
}) {
  const owner = title === 'Owner';
  const team = title === 'Paid Business';
  const id = useId();
  return (
    <button className={`${home.role} ${styles.accountCard}`} type="button"
      aria-haspopup="dialog" aria-labelledby={id + '-title'}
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
      <span id={id + '-price'} className={styles.priceLine} style={{ '--price-length': price.length } as CSSProperties}>
        {owner && period && <span>From </span>}
        <strong>{price}</strong>
        {period && <span> / {period}</span>}
      </span>
      <span id={id + '-caption'} className={styles.annualCaption}>{caption}{benefit && <strong>{benefit}</strong>}</span>
    </button>
  );
}

type PricingProps = {
  signedIn?: boolean;
  initialAudience?: PricingAudience | null;
  offers?: BillingPlan[];
  trialDays?: number;
  freeBusinessCredits?: number;
  referralCredits?: number;
};

export default function PricingContent({ signedIn = false, initialAudience = null, freeBusinessCredits, referralCredits, offers, trialDays }: PricingProps) {
  const [audience, setAudience] = useState<PricingAudience | 'compare-from-free' | 'paid-package' | null>(initialAudience);
  const [ownerTitle, setOwnerTitle] = useState('How many assets?');
  const publishedRate = (key: string, fallback: number) => offers?.find(p => p.key === key)?.amountCents ?? fallback;
  const businessMonthly = rand(publishedRate('business-standard-monthly', businessHosting.monthly));
  const businessAnnual = rand(publishedRate('business-standard-annual', businessHosting.annually));
  const firstBand = ownerPackageOptions(offers ?? [])[0];
  const firstRate = firstBand.monthly ?? firstBand.annual;
  const actionCredits = freeBusinessCredits === 1 ? 'action credit' : 'action credits';
  const monthlyCredits = freeBusinessCredits === undefined ? 'Monthly action credits' : `${freeBusinessCredits} ${actionCredits} per month`;
  return <div className={`${home.home} ${styles.surface}`} data-subscriptions data-compact-phone-actions>
    <div className={`${home.explore} ${styles.shell}`}>
      <h1>Subscriptions</h1>
      <p>Which account is right for you?</p>
      <RoleBranches />
      <section className={`${home.roleGrid} ${styles.pricingChoices}`} aria-label="Choose your account">
        <AccountChoice
          title="Owner"
          price={firstRate ? rand(firstRate.amountCents) : 'Enquire'}
          period={firstRate ? firstBand.monthly ? 'month' : 'year' : null}
          caption={`${firstBand.monthly && firstBand.annual ? rand(firstBand.annual.amountCents) + ' / year · ' : ''}${firstBand.range} active assets`}
          benefit={trialDays && trialDays > 0 ? `${trialDays}-day free trial` : undefined}
          description={['Manage assets you or your', 'business own. Track their value,', 'costs and maintenance.']}
          onClick={() => setAudience('owner')}
        />
        <AccountChoice
          title="Free Business"
          price={rand(0)}
          caption={monthlyCredits}
          benefit="Viewing uses no credits"
          description={['Work with assets', 'your clients share with you,', 'at no monthly cost.']}
          onClick={() => setAudience('free-business')}
        />
        <AccountChoice
          title="Paid Business"
          price={businessMonthly}
          caption={`${businessAnnual} / year`}
          benefit="Staff access included"
          description={['Manage clients and stock', 'with your team,', 'without action limits.']}
          onClick={() => setAudience('business')}
        />
      </section>
    </div>
    <PricingModal owner open={audience === 'owner'} title={ownerTitle} onClose={() => setAudience(null)}><PackageJourney offers={offers} trialDays={trialDays} signedIn={signedIn} onTitleChange={setOwnerTitle} /></PricingModal>
    <PricingModal owner open={audience === 'paid-package'} title={ownerTitle} onClose={() => setAudience(null)}>
      <PackageJourney offers={offers} audience="business" signedIn={signedIn} onTitleChange={setOwnerTitle}
        onBackToComparison={() => setAudience('business')} />
    </PricingModal>
    <PricingModal open={audience === 'business' || audience === 'compare-from-free'} title="Compare Business plans" onClose={() => setAudience(null)}>
      <section className={styles.freeBusiness} data-business-access data-business-comparison>
        <p className={styles.comparisonIntro}>Both plans let you work with assets shared by clients, manage stocklists and publish adverts.</p>
        <table className={styles.comparison} aria-label="Free Business and Paid Business">
          <thead><tr><th scope="col">Plan</th><th scope="col">Free Business</th><th scope="col">Paid Business</th></tr></thead>
          <tbody>
            <tr><th scope="row">Price</th><td>{rand(0)} / month</td><td>{businessMonthly} / month <span>or {businessAnnual} / year</span></td></tr>
            <tr><th scope="row">Actions</th><td>{monthlyCredits}</td><td>Unlimited actions</td></tr>
            <tr><th scope="row">Staff access</th><td>Not included</td><td>Included</td></tr>
          </tbody>
        </table>
        <p className={styles.comparisonIntro}>Viewing records, messaging and sharing links use no credits. Optional client hosting and admin help cost extra.</p>
        <div className={styles.freeActions}>
          <button type="button" onClick={() => setAudience('free-business')}>{audience === 'compare-from-free' ? 'Back' : 'View Free Business'}</button>
          <button type="button" className={styles.button} onClick={() => setAudience('paid-package')}>View Paid Business</button>
        </div>
      </section>
    </PricingModal>
    <PricingModal open={audience === 'free-business'} title="Free Business" onClose={() => setAudience(null)}>
      <section className={styles.freeBusiness} data-free-business aria-label="Free Business access">
        <div className={styles.freeSummary}><span className={styles.accessIcon}><PricingIcon name="link" /></span><div><strong>{monthlyCredits}</strong><p>Your allowance resets monthly. Check your balance in Account.</p></div><strong className={styles.freePrice}>{rand(0)}</strong></div>
        <dl className={styles.freeBenefits}>
          <div><dt>What uses a credit?</dt><dd>Each time you open Manage, save an entry or download a report, you use one credit.</dd></div>
          <div><dt>What stays free?</dt><dd>Viewing records, messaging and sharing links use no credits.</dd></div>
          <div><dt>Your workspace</dt><dd>Manage registers, stocklists and adverts. Update shared assets with your client’s permission.</dd></div>
        </dl>
        {referralCredits !== undefined && referralCredits > 0 && <details className={styles.referral}>
          <summary>Invite an owner</summary>
          <p>Earn {referralCredits} extra {referralCredits === 1 ? 'credit' : 'credits'} when an invited owner verifies their email and adds their first asset.</p>
        </details>}
        <p className={styles.freeUpgrade}>Choose Paid Business for staff access and unlimited actions.</p>
        <div className={styles.freeActions}><button type="button" onClick={() => setAudience('compare-from-free')}>Compare Paid Business</button><Link className={styles.button} href={signedIn ? '/account' : '/auth?accountType=business&offer=free#signup'}>{signedIn ? 'Go to my account' : 'Create free account'}</Link></div>
      </section>
    </PricingModal>
  </div>;
}
