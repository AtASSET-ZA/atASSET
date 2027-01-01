'use client';

import Link from 'next/link';
import { useState } from 'react';
import ContactButton, { businessContactPlan } from './contact-us/contact-button';
import { businessOffers, ownerHosting, rand } from '../lib/hosting-pricing';
import { OptionalSupport, PackageOffers, usePackagePeriod } from './home-package-options';
import { Branches, Cubes, PeriodCards } from './pricing/owner-package-cards';
import PricingModal from './pricing/pricing-modal';
import styles from './home-owner-packages.module.css';
import business from './home-business-packages.module.css';

type Props = {
  audience: string;
  paid: boolean;
  description: string;
  service?: 'accounting' | 'insurance' | 'finance' | 'licensing';
  onSelect: () => void;
  signedIn: boolean;
};

function businessSignup(offer: string, service: Props['service']) {
  const suggestion = service ? '&service=' + service : '';
  return `/auth?accountType=business&offer=${offer}${suggestion}#signup`;
}

type Offers = ReturnType<typeof businessOffers>;

function Compare({ offers, credits, signedIn, onSelect, description, service, audience }: Pick<Props, 'signedIn' | 'onSelect' | 'description' | 'service' | 'audience'> & {
  offers: Offers; credits: number;
}) {
  const rate = offers.monthly ?? offers.annual;
  const freeLocation = signedIn ? '/account' : businessSignup('free', service);
  return <>
    <h2>Will you work alone or with a team?</h2>
    <p>{description}</p>
    <ContactButton topic={`packages for ${audience}`}/>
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
      </button>
    </div>
    <div className={styles.actions}>
      <Link className={styles.primary} href={freeLocation} data-business-free={!signedIn || undefined}>
        {signedIn ? 'Go to my account' : 'Create a free business account'}
      </Link>
    </div>
    <p className={styles.note}>Viewing, messaging and sharing are free. Opening <strong>Manage</strong>, saving an entry and downloading a report each use one credit.</p>
  </>;
}

function ClientHosting({ onClose, plan, audience }: { onClose: () => void; plan: string; audience: string }) {
  // These are the published hosting estimates. The enquiry does not add
  // registers, change a subscription or create a billing agreement.
  return <PricingModal open compact title="Client hosting" closeLabel="Close client hosting" onClose={onClose}>
    <div className={business.hosting} data-hosting="cards">
      <p className={business.intro}>There’s no hosting fee for your own stock or assets clients share with you.</p>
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
      <p className={business.more}>With hosting, you manage the register for your client. They don’t need an atASSET account.</p>
      <p className={business.confirm}>Hosting is separate from Paid Business. We’ll confirm the fee and start date with you first.</p>
      <ContactButton inline topic="Client hosting" plan={plan} audience={audience}/>
    </div>
  </PricingModal>;
}

function Paid({ offers, signedIn, service, audience }: Pick<Props, 'signedIn' | 'service' | 'audience'> & { offers: Offers }) {
  const { selected, onSelect } = usePackagePeriod('businessAnnual', offers);
  const plan = businessContactPlan(selected?.interval);
  const signup = !signedIn && selected?.key;
  const [hosting, setHosting] = useState(false);
  return <>
    <h2>{selected ? 'How often would you like to pay?' : 'Contact us for pricing'}</h2>
    <p>Set staff permissions and work without a monthly credit limit.</p>
    {selected && <>
      <Branches count={offers.monthly && offers.annual ? 2 : 1}/>
      <PeriodCards audience="business" item={offers} selected={selected} onSelect={onSelect}/>
    </>}
    <OptionalSupport plan={plan} audience={audience} onHosting={() => setHosting(true)}/>
    {hosting && <ClientHosting plan={plan} audience={audience} onClose={() => setHosting(false)}/>}
    <div className={styles.actions}>
      {signedIn ? <Link className={styles.secondary} href="/account">Go to my account</Link> :
        <Link className={styles.secondary} href={businessSignup('free', service)} data-business-free>Start with Free Business</Link>}
      {signup ?
        <Link className={styles.primary} href={businessSignup(signup, service)} data-business-signup>
          Continue to sign up
        </Link> :
        <div data-business-quote><ContactButton inline label="Discuss my package" plan={plan} audience={audience}/></div>}
    </div>
    <p className={styles.note}>No VAT added. No payment is taken on this page.</p>
    {signup && <ContactButton plan={plan} audience={audience}/>}
  </>;
}

export default function HomeBusinessPackages({ paid, onSelect, signedIn, description, service, audience }: Props) {
  return <section className={paid ? `${styles.review} ${business.paid}` : `${styles.packages} ${business.compare}`}
    data-business={paid ? 'paid' : 'compare'} aria-labelledby="business-package-title">
    <h1 id="business-package-title" tabIndex={-1}>{paid ? 'Paid Business' : 'Business Packages'}</h1>
    <PackageOffers audience="business">{(plans, credits) => {
      const offers = businessOffers(plans);
      return paid ? <Paid service={service} offers={offers} signedIn={signedIn} audience={audience}/> :
        <Compare service={service} offers={offers} credits={credits} signedIn={signedIn} onSelect={onSelect} description={description} audience={audience}/>;
    }}</PackageOffers>
  </section>;
}
