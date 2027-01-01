'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { readEstimate } from '../../lib/subscription-estimate';
import PackageSignup from '../auth/package-signup';
import BusinessSummary from '../auth/signup-estimate';
import { postAuth } from '../auth/signup-requests';
import panel from '../auth/owner-signup.module.css';
import styles from './business-pending.module.css';

type Props = {
  businessName: string;
  email: string;
  invoiceEmail: string;
  verified: boolean;
  verificationFailed: boolean;
  destination: string;
  plan: BillingPlan;
  held: boolean;
  estimate?: string;
  hasInvoices: boolean;
};

export default function BusinessPending({
  businessName, email, invoiceEmail, verified, verificationFailed, destination, plan, held, estimate, hasInvoices,
}: Props) {
  const router = useRouter();
  const [link, setLink] = useState<'idle' | 'sending' | 'sent' | 'failed'>(verificationFailed ? 'failed' : 'idle');

  useEffect(() => {
    // Returning from the verification or activation email may change the server-side destination.
    const refresh = () => router.refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [router]);

  async function resend() {
    if (link === 'sending' || verified) return;
    setLink('sending');
    try {
      await postAuth('/send-verification-email', { email, callbackURL: destination });
      setLink('sent');
    } catch {
      setLink('failed');
    }
  }

  return <PackageSignup titleId="business-created" navigation={null}>
    <div className={styles.status} data-business-pending>
      <svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>
      </svg>
      <h1 id="business-created" className={panel.title}>Account created</h1>
      <p><strong>{businessName || 'Your business'}</strong> is awaiting activation. We’ll email you when you can log in.</p>
      <dl>
        <dt>Activation email</dt><dd>{email}</dd>
        <dt>Invoices</dt><dd>{invoiceEmail}</dd>
      </dl>
      {!verified && <div className={styles.verify} role="status">
        {link === 'failed' ? 'We couldn’t send your verification link. Please try again.'
          : link === 'sent' ? 'A new verification link has been sent.'
          : 'Check your inbox to verify your account email.'}{' '}
        <button type="button" className={panel.billingToggle} disabled={link === 'sending'} onClick={resend}>
          {link === 'sending' ? 'Sending…' : 'Resend link'}
        </button>
      </div>}
      <Link className={styles.home} href="/">Back to home</Link>
      <div className={styles.links}>
        {hasInvoices && <Link href="/billing">View invoices</Link>}
        <Link href="/contact-us">Contact us</Link>
      </div>
    </div>
    <BusinessSummary plan={plan} credits={0} estimate={readEstimate(estimate, plan.key)} held={held} loading={false} error=""/>
  </PackageSignup>;
}
