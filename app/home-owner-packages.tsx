'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Arrow, OwnerRanges, OwnerPeriods, trialUrl, type OwnerPackage } from './pricing/owner-package-cards';
import { adminRetainers, ownerPackageOptions, rand } from '../lib/hosting-pricing';
import PricingIcon from './pricing/pricing-icon';
import PricingModal from './pricing/pricing-modal';
import styles from './home-owner-packages.module.css';

type Props = {
  plan: number | null;
  onSelect: (index: number) => void;
  signedIn: boolean;
};
type Pricing = { packages: OwnerPackage[]; trialDays: number };
type Help = 'setup' | 'admin';

const helpTitles = { setup: 'Help with setup', admin: 'Monthly admin help' };

function Ranges({ packages, trialDays, signedIn, onSelect }: Pricing & Pick<Props, 'signedIn' | 'onSelect'>) {
  return <>
    <h2>How many assets do you manage?</h2>
    <p>The same powerful tools, with pricing based on your number of active assets.</p>
    <OwnerRanges packages={packages} onSelect={onSelect}/>
    {!signedIn && <>
      <div className={styles.actions}>
        <Link className={styles.primary} href={trialUrl} data-owner-trial>Start your {trialDays}-day free trial <Arrow/></Link>
      </div>
      <p className={styles.note}>No need to choose a package first.</p>
    </>}
  </>;
}

function OptionalSupport() {
  const [detail, setDetail] = useState<Help | null>(null);
  return <>
    <div className={styles.support}>
      <span>Optional support</span>
      {(['setup', 'admin'] as const).map(topic => <button key={topic} type="button" data-owner-help={topic}
        aria-haspopup="dialog" onClick={() => setDetail(topic)}>
        {topic === 'admin' ? <PricingIcon name="admin"/> :
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 16V3m-5 5 5-5 5 5"/>
          </svg>}
        {helpTitles[topic]}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>)}
    </div>
    {detail && <PricingModal open compact title={helpTitles[detail]} closeLabel="Close optional support" onClose={() => setDetail(null)}>
      <div className={styles.details}>
        {detail === 'setup' ? <>
          <p>Upload asset details, photos and documents yourself at no extra cost, or ask for help getting started.</p>
          <dl>
            <div><dt>Remote help</dt><dd>R250 / hour</dd></div>
            <div><dt>On-site recording</dt><dd>R450 / hour</dd></div>
            <div><dt>Return travel</dt><dd>R7.50 / km</dd></div>
          </dl>
          <p>The minimum charge is 15 minutes for remote help and one hour for an on-site visit.</p>
        </> : <>
          <p>We can capture records, organise documents and keep your register up to date.</p>
          <dl>{adminRetainers.map(plan =>
            <div key={plan.hours}><dt>Up to {plan.hours} hours</dt><dd>{rand(plan.cents)} / month</dd></div>)}</dl>
          <p>Hours reset each month. For more than 10 hours, ask for a custom quote.</p>
        </>}
        <Link className={styles.primary} href="/contact-us">Contact atASSET <Arrow/></Link>
      </div>
    </PricingModal>}
  </>;
}

function Review({ item, signedIn, trialDays }: { item?: OwnerPackage; signedIn: boolean; trialDays: number }) {
  // On Back from signup or Contact, history can restore a scroll offset
  // while prices load. Align the completed review once, then let the visitor
  // scroll freely, including when changing period or opening optional help.
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Keep the choice on this history entry so Back from signup restores it.
  // A fresh package visit still defaults to monthly when available.
  const [annual, setAnnual] = useState(() => !item?.monthly || (
    !!item.annual && typeof window !== 'undefined' && window.history.state?.ownerAnnual === true
  ));
  function selectPeriod(yearly: boolean) {
    window.history.replaceState({ ...window.history.state, ownerAnnual: yearly }, '');
    setAnnual(yearly);
  }
  const selected = annual ? item?.annual : item?.monthly;
  const signup = !signedIn && selected?.key;
  return <>
    <h2>{item?.name ?? 'Enterprise'} <span>· {item?.range ?? '301+'} active assets</span></h2>
    <p>Unlimited registers and self-service uploads included.</p>
    <OwnerPeriods item={item} selected={selected} onSelect={offer => selectPeriod(offer.interval === 'annual')}/>
    <OptionalSupport/>
    <div className={styles.actions}>
      {signedIn ? <Link className={styles.secondary} href="/account">Go to my account</Link> :
        <Link className={styles.secondary} href={trialUrl} data-owner-trial>Start a {trialDays}-day free trial</Link>}
      {signup ? <Link className={styles.primary} href={`/auth?accountType=owner&offer=${signup}#signup`} data-owner-signup>
        Continue to sign up <Arrow/>
      </Link> : <Link className={styles.primary} href="/contact-us" data-owner-quote>
        {selected ? 'Discuss my package' : 'Request a quote'} <Arrow/>
      </Link>}
    </div>
    <p className={styles.note}>{selected ? 'No payment is taken on this page.' : 'We’ll confirm pricing with you before you commit.'}</p>
  </>;
}

export default function HomeOwnerPackages({ plan, onSelect, signedIn }: Props) {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/billing/plans', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const trialDays = data.terms?.trial_days;
        if (!Array.isArray(data.plans) || !Number.isSafeInteger(trialDays) || trialDays < 1) throw new Error();
        if (!controller.signal.aborted) setPricing({ packages: ownerPackageOptions(data.plans), trialDays });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return <section className={plan === null ? styles.packages : styles.review} aria-labelledby="owner-package-title">
    <h1 tabIndex={-1} id="owner-package-title">{plan === null ? 'Owner Packages' : 'Your Owner Package'}</h1>
    {error ? <>
      <p role="alert">We couldn’t load the latest owner prices. Please try again or contact us.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => { setError(false); setAttempt(n => n + 1); }}>Try again</button>
        <Link className={styles.secondary} href="/contact-us">Contact atASSET</Link>
      </div>
    </> : !pricing ? <p role="status">Loading owner packages…</p> : plan === null ?
      <Ranges {...pricing} signedIn={signedIn} onSelect={onSelect}/> :
      <Review key={plan} item={pricing.packages[plan]} trialDays={pricing.trialDays} signedIn={signedIn}/>}
  </section>;
}
