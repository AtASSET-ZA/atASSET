'use client';

import Image from 'next/image';
import { useEffect, useId, useState, type CSSProperties } from 'react';
import { RoleArtwork } from '../home-artwork';
import { RoleBranches } from '../home-role-selector';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import PackageJourney from './owner-journey';
import PricingModal from './pricing-modal';
import ContactButton from '../contact-us/contact-button';
import { FreeBusiness } from './free-business';
import { readEstimate, type PackageEstimate } from '../../lib/subscription-estimate';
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
};

export default function PricingContent({ signedIn = false, initialAudience = null, freeBusinessCredits, offers, trialDays }: PricingProps) {
  const [audience, setAudience] = useState<PricingAudience | 'compare-from-free' | 'compare-from-paid' | null>(initialAudience);
  const [ownerTitle, setOwnerTitle] = useState('How many assets?');
  const [resume, setResume] = useState<PackageEstimate | null>(null);
  const [paidYearly, setPaidYearly] = useState<boolean>();
  // The same link works after browser Back and via Edit services in signup.
  useEffect(() => {
    const saved = readEstimate(new URLSearchParams(window.location.search).get('resume'));
    if (saved) {
      setResume(saved);
      setAudience(saved.audience);
    }
  }, []);
  function discardEstimate() {
    setResume(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('resume')) {
      url.searchParams.delete('resume');
      window.history.replaceState(window.history.state, '', url);
    }
  }
  function close() {
    discardEstimate();
    setPaidYearly(undefined);
    setAudience(null);
  }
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
    {!audience && <ContactButton topic="subscription options" />}
    <PricingModal owner open={audience === 'owner'} title={ownerTitle} contactTopic="the Owner subscription" onClose={close}>
      <PackageJourney offers={offers} trialDays={trialDays} signedIn={signedIn} onTitleChange={setOwnerTitle}
        resume={resume?.audience === 'owner' ? resume : null} onDiscardEstimate={discardEstimate} />
    </PricingModal>
    <PricingModal owner open={audience === 'business'} title={ownerTitle} contactTopic="the Paid Business subscription" onClose={close}>
      <PackageJourney offers={offers} audience="business" signedIn={signedIn} onTitleChange={setOwnerTitle}
        resume={resume?.audience === 'business' ? resume : null} initialYearly={paidYearly} onDiscardEstimate={discardEstimate}
        onCompare={yearly => { setPaidYearly(yearly); setAudience('compare-from-paid'); }} />
    </PricingModal>
    <PricingModal open={audience === 'compare-from-paid' || audience === 'compare-from-free'} title="Compare Business plans" contactTopic="the differences between Free Business and Paid Business" onClose={close}>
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
          <button type="button" className={styles.button} onClick={() => setAudience('business')}>View Paid Business</button>
        </div>
      </section>
    </PricingModal>
    <PricingModal open={audience === 'free-business'} title="Free Business" onClose={close}>
      <FreeBusiness freeBusinessCredits={freeBusinessCredits} signedIn={signedIn} onCompare={() => setAudience('compare-from-free')} />
    </PricingModal>
  </div>;
}
