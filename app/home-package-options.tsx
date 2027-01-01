'use client';

import ContactButton from './contact-us/contact-button';
import { useEffect, useState, type ReactNode } from 'react';
import type { BillingPlan } from '../lib/billing-shared';
import styles from './home-owner-packages.module.css';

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

  if (error) return <section className={styles.load}>
    <p role="alert">We couldn’t load the latest {audience} prices. Please try again or contact us.</p>
    <div className={styles.actions}>
      <button type="button" className={styles.primary} onClick={() => { setError(false); setAttempt(n => n + 1); }}>Try again</button>
      <ContactButton inline topic={audience === 'owner' ? 'Owner package pricing' : 'Business package pricing'}/>
    </div>
  </section>;
  if (!pricing) return <>
    <p className={styles.load} role="status">Loading {audience} packages…</p>
    <ContactButton topic={`${audience} packages`}/>
  </>;
  return children(pricing.plans, pricing.allowance, pricing.billingHeld);
}
