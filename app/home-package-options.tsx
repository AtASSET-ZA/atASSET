'use client';

import ContactButton from './contact-us/contact-button';
import { useEffect, useState, type ReactNode } from 'react';
import type { BillingPlan } from '../lib/billing-shared';
import { adminRetainers, rand } from '../lib/hosting-pricing';
import PricingIcon from './pricing/pricing-icon';
import PricingModal from './pricing/pricing-modal';
import styles from './home-owner-packages.module.css';

type Help = 'setup' | 'admin';

const helpTitles = { setup: 'Help with setup', admin: 'Monthly admin help' };

export function OptionalSupport({ plan, audience, onHosting }: { plan: string; audience: string; onHosting: () => void }) {
  const [detail, setDetail] = useState<Help | null>(null);
  return <>
    <div className={styles.support} data-extras>
      <span>Optional extras</span>
      <button type="button" data-business-help="hosting" aria-haspopup="dialog" onClick={onHosting}>
        <PricingIcon name="clients"/>Client hosting
      </button>
      {(['setup', 'admin'] as const).map(topic => <button key={topic} type="button"
        data-business-help={topic}
        aria-haspopup="dialog" onClick={() => setDetail(topic)}>
        {topic === 'admin' ? <PricingIcon name="admin"/> :
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 16V3m-5 5 5-5 5 5"/>
          </svg>}
        {helpTitles[topic]}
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
        <ContactButton inline topic={helpTitles[detail]} plan={plan} audience={audience}/>
      </div>
    </PricingModal>}
  </>;
}

// Record only this history entry's choice, so Back from signup restores it
// while a fresh visit defaults to monthly when available.
export function usePackagePeriod(key: 'businessAnnual', offers?: { monthly?: BillingPlan; annual?: BillingPlan }) {
  const [annual, setAnnual] = useState(() => typeof window !== 'undefined' && window.history.state?.[key] === true);
  function onSelect(offer: BillingPlan) {
    const yearly = offer.interval === 'annual';
    window.history.replaceState({ ...window.history.state, [key]: yearly }, '');
    setAnnual(yearly);
  }
  const selected = annual ? offers?.annual ?? offers?.monthly : offers?.monthly ?? offers?.annual;
  return { selected, onSelect };
}

export function PackageOffers({ audience, children }: {
  audience: 'owner' | 'business';
  children: (plans: BillingPlan[], allowance: number, billingHeld: boolean) => ReactNode;
}) {
  const [pricing, setPricing] = useState<{ plans: BillingPlan[]; allowance: number; billingHeld: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/billing/plans', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const allowance = audience === 'owner' ? data.terms?.trial_days : data.terms?.monthly_credits;
        if (!Array.isArray(data.plans) || data.plans.some((plan: unknown) => !plan || typeof plan !== 'object') ||
          !Number.isSafeInteger(allowance) || allowance < 1) throw new Error();
        if (!controller.signal.aborted) setPricing({ plans: data.plans, allowance, billingHeld: data.billingHeld === true });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, audience]);

  if (error) return <section className={audience === 'owner' ? styles.load : undefined}>
    <p role="alert">We couldn’t load the latest {audience} prices. Please try again or contact us.</p>
    <div className={styles.actions}>
      <button type="button" className={styles.primary} onClick={() => { setError(false); setAttempt(n => n + 1); }}>Try again</button>
      <ContactButton inline topic={audience === 'owner' ? 'Owner package pricing' : 'Business package pricing'}/>
    </div>
  </section>;
  if (!pricing) return <>
    <p className={audience === 'owner' ? styles.load : undefined} role="status">Loading {audience} packages…</p>
    <ContactButton topic={`${audience} packages`}/>
  </>;
  return children(pricing.plans, pricing.allowance, pricing.billingHeld);
}
