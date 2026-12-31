'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { BillingPlan } from '../lib/billing-shared';
import { ownerHosting, rand } from '../lib/hosting-pricing';
import { OptionalSupport, PackageOffers, usePackagePeriod } from './home-package-options';
import { Arrow, Branches, Cubes, PeriodCards } from './pricing/owner-package-cards';
import PricingModal from './pricing/pricing-modal';
import styles from './home-owner-packages.module.css';
import business from './home-business-packages.module.css';

type Props = {
  paid: boolean;
  description?: string;
  onSelect: () => void;
  signedIn: boolean;
};

const freeSignup = '/auth?accountType=business&offer=free#signup';

function businessOffers(plans: BillingPlan[]) {
  const find = (interval: 'monthly' | 'annual') => plans.find(plan =>
    plan.accountType === 'business' && plan.enabled && plan.interval === interval &&
    plan.key === 'business-standard-' + interval &&
    Number.isSafeInteger(plan.amountCents) && plan.amountCents > 0);
  const monthly = find('monthly');
  const annual = find('annual');
  const saving = monthly && annual ? Math.max(0, monthly.amountCents * 12 - annual.amountCents) : 0;
  return { monthly, annual, saving };
}

type Offers = ReturnType<typeof businessOffers>;

function Compare({ offers, credits, signedIn, onSelect, description }: Pick<Props, 'signedIn' | 'onSelect' | 'description'> & {
  offers: Offers; credits: number;
}) {
  const rate = offers.monthly ?? offers.annual;
  const freeLocation = signedIn ? '/account' : freeSignup;
  return <>
    <h2>Who will use atASSET?</h2>
    <p>{description ?? 'Both packages let you manage stock, track maintenance and publish adverts.'}</p>
    <Branches count={2}/>
    <div className={styles.ranges} role="group" aria-label="Business plans">
      <Link className={styles.card} data-business-option="free" href={freeLocation}>
        <Cubes index={0}/>
        <strong className={styles.range}>Free Business</strong>
        <span className={styles.price}><b>R0</b> / month</span>
        <span>Upgrade at any time</span>
        <span className={business.details}>
          <span>One user</span>
          <strong>{credits} {credits === 1 ? 'credit' : 'credits'} each month</strong>
        </span>
        <Arrow/>
      </Link>
      <button className={styles.card} type="button" data-business-option="paid" onClick={onSelect}>
        <Cubes index={2}/>
        <strong className={styles.range}>Paid Business</strong>
        {rate ? <>
          <span className={styles.price}><b>{rand(rate.amountCents)}</b> / {offers.monthly ? 'month' : 'year'}</span>
          {offers.monthly && offers.annual ?
            <span>or <strong>{rand(offers.annual.amountCents)}</strong> / year</span> :
            <span>{offers.monthly ? 'Monthly' : 'Yearly'} billing</span>}
        </> : <>
          <strong className={styles.quote}>Contact us</strong>
          <span>Ask about availability</span>
        </>}
        <span className={business.details}>
          <span>Staff access included</span>
          <strong>No monthly credit limit</strong>
        </span>
        <Arrow/>
      </button>
    </div>
    <div className={styles.actions}>
      <Link className={styles.primary} href={freeLocation} data-business-free={!signedIn || undefined}>
        {signedIn ? 'Go to my account' : 'Create a free business account'} <Arrow/>
      </Link>
    </div>
    <p className={styles.note}>Viewing is free. You use one credit each time you open <strong>Manage</strong>, save an entry or download a report.</p>
  </>;
}

function ClientHosting({ onClose }: { onClose: () => void }) {
  // These are the published hosting estimates. The enquiry does not add
  // registers, change a subscription or create a billing agreement.
  return <PricingModal open compact title="Client hosting" closeLabel="Close client hosting" onClose={onClose}>
    <div className={business.hosting} data-hosting="cards">
      <p className={business.intro}>Manage assets for your clients. They don’t need an atASSET account.</p>
      <p className={business.rule}>We quote <strong>one fee per client</strong>, based on their total active assets across all registers.</p>
      <Branches count={4}/>
      <div className={styles.ranges} role="group" aria-label="Estimated client hosting fees">
        {[...ownerHosting, null].map((band, index) => <div className={styles.card} data-band key={index}>
          <Cubes index={index}/>
          <strong className={styles.range}>{band?.range ?? '301+'} assets</strong>
          {band ? <>
            <span className={styles.price}><b>{rand(band.monthly / 4)}</b> / month</span>
            <span>or <strong>{rand(band.annually / 4)}</strong> / year</span>
          </> : <>
            <strong className={styles.quote}>Custom quote</strong>
            <span>Based on asset count</span>
          </>}
        </div>)}
      </div>
      <p className={business.more}>You pay no hosting fee for your own stock or assets clients share with you.</p>
      <Link className={styles.primary} href="/contact-us">Enquire about hosting <Arrow/></Link>
      <p className={business.confirm}>Hosting is separate from Paid Business. We’ll confirm the fee and start date with you first.</p>
    </div>
  </PricingModal>;
}

function Paid({ offers, signedIn }: { offers: Offers; signedIn: boolean }) {
  const { selected, onSelect } = usePackagePeriod('businessAnnual', offers);
  const [hosting, setHosting] = useState(false);
  return <>
    <h2>{selected ? 'How often would you like to pay?' : 'Contact us for pricing'}</h2>
    <p>Set staff permissions and work without a monthly credit limit.</p>
    {selected && <>
      <Branches count={offers.monthly && offers.annual ? 2 : 1}/>
      <PeriodCards audience="business" item={offers} selected={selected} onSelect={onSelect}/>
    </>}
    <OptionalSupport onHosting={() => setHosting(true)}/>
    {hosting && <ClientHosting onClose={() => setHosting(false)}/>}
    <div className={styles.actions}>
      {signedIn ? <Link className={styles.secondary} href="/account">Go to my account</Link> :
        <Link className={styles.secondary} href={freeSignup} data-business-free>Start with Free Business</Link>}
      {!signedIn && selected?.key ?
        <Link className={styles.primary} href={`/auth?accountType=business&offer=${selected.key}#signup`} data-business-signup>
          Continue to sign up <Arrow/>
        </Link> :
        <Link className={styles.primary} href="/contact-us" data-business-quote>Discuss my package <Arrow/></Link>}
    </div>
    <p className={styles.note}>No VAT added. No payment is taken on this page.</p>
  </>;
}

export default function HomeBusinessPackages({ paid, onSelect, signedIn, description }: Props) {
  return <section className={paid ? `${styles.review} ${business.paid}` : `${styles.packages} ${business.compare}`}
    data-business={paid ? 'paid' : 'compare'} aria-labelledby="business-package-title">
    <h1 id="business-package-title" tabIndex={-1}>{paid ? 'Paid Business' : 'Business Packages'}</h1>
    <PackageOffers audience="business">{(plans, credits) => {
      const offers = businessOffers(plans);
      return paid ? <Paid offers={offers} signedIn={signedIn}/> :
        <Compare offers={offers} credits={credits} signedIn={signedIn} onSelect={onSelect} description={description}/>;
    }}</PackageOffers>
  </section>;
}
