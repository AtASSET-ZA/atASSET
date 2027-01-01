'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { readEstimate } from '../../lib/subscription-estimate';
import PackageSignup from '../auth/package-signup';
import BusinessSummary from '../auth/signup-estimate';
import BusinessVerification from '../auth/business-verification';
import panel from '../auth/owner-signup.module.css';
import styles from './business-pending.module.css';

type Props = {
  userId: string;
  businessName: string;
  email: string;
  invoiceEmail: string;
  verified: boolean;
  verificationFailed: boolean;
  returnTo: string | null;
  plan: BillingPlan;
  held: boolean;
  estimate?: string;
  hasInvoices: boolean;
};

export default function BusinessPending({
  userId, businessName, email, invoiceEmail, verified, verificationFailed, returnTo, plan, held, estimate, hasInvoices,
}: Props) {
  const router = useRouter();

  useEffect(() => {
    // BusinessVerification handles the handoff while the email is still unverified.
    if (!verified) return;
    const refresh = () => router.refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [router, verified]);

  return <PackageSignup titleId="business-heading" navigation={null}>
    <div className={styles.status} data-business-pending>
      {verified ? <>
        <svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>
        </svg>
        <h1 id="business-heading" className={panel.title}>Awaiting activation</h1>
        <p>Your email is verified. We’ll email you when we activate the account for <strong>{businessName || 'your business'}</strong>.</p>
        <dl>
          <dt>Activation email</dt><dd>{email}</dd>
          <dt>Invoices</dt><dd>{invoiceEmail}</dd>
        </dl>
      </> : <>
        <BusinessVerification key={userId} paid userId={userId} email={email}
          sent={!verificationFailed} destination={returnTo}/>
        {invoiceEmail !== email && <dl><dt>Invoices</dt><dd>{invoiceEmail}</dd></dl>}
      </>}
      <Link className={styles.home} href="/">Back to home</Link>
      <div className={styles.links}>
        {hasInvoices && <Link href="/billing">View invoices</Link>}
        <Link href="/contact-us">Contact us</Link>
      </div>
    </div>
    <BusinessSummary plan={plan} credits={0} estimate={readEstimate(estimate, plan.key)} held={held} loading={false} error=""/>
  </PackageSignup>;
}
