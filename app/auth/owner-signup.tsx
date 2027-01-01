"use client";
import { LEGAL_VERSION } from '../../lib/legal-version';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import AppHeader from '../../components/AppHeader';
import { useDefaultBackground } from '../../components/BackgroundToggle';
import SignupVerification from '../../components/SignupVerification';
import type { BillingPlan } from '../../lib/billing-shared';
import { ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import { estimateCode, readEstimate, uploadRates, type PackageEstimate } from '../../lib/subscription-estimate';
import { isEmailLogin } from '../../lib/team-access-policy';
import PricingIcon from '../pricing/pricing-icon';
import auth from './page.module.css';
import styles from './owner-signup.module.css';

type Props = {
  plans: BillingPlan[];
  terms: { trial_days: number; version: number };
  held: boolean;
  pricingError: string;
  initialOffer: string | null;
  estimate?: string;
  initialEmail?: string;
  destination: string;
  exitHref: string;
  onBack: () => void;
  create: (fields: Record<string, unknown> & {email: string}) => Promise<unknown>;
  verify: (email: string) => Promise<unknown>;
};

function price(plan: BillingPlan) {
  return rand(plan.amountCents) + (plan.interval === 'annual' ? ' / year' : ' / month');
}

const features = [
  'Unlimited asset registers',
  'Cost and fuel tracking',
  'Maintenance reminders',
  'Asset sharing and reports',
];

function IncludedFeatures() {
  return <div className={styles.block}>
    <h3>What’s included</h3>
    <ul className={styles.features}>
      {features.map(feature => <li key={feature}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="m3 12 6 6L21 5"/>
        </svg>
        {feature}
      </li>)}
    </ul>
  </div>;
}

// Optional services are a request for follow-up, separate from software consent.
function OptionalHelp({ plan, requested }: { plan: BillingPlan; requested: PackageEstimate }) {
  const { setup, admin, monthlyAdminCents } = requested;
  const annual = plan.interval === 'annual';
  const adminPrice = rand(monthlyAdminCents) + ' / month';
  return <div className={styles.block}>
    <h3>Optional help</h3>
    <p>You’ll approve these services separately.</p>
    {admin === 'custom' && <div className={styles.service}>
      <div className={styles.line}>Admin · more than 10 hours<strong>Custom quote</strong></div>
    </div>}
    {monthlyAdminCents > 0 && <>
      <div className={styles.service}>
        <div className={styles.line}>Admin · up to {admin} hours<strong>{adminPrice}</strong></div>
      </div>
      <div className={styles.service}>
        <div className={styles.line}>
          <strong>{annual ? 'Recurring costs' : 'Monthly total with admin'}</strong>
          <strong>{annual ? <>
            <span>{price(plan)}</span> + <span>{adminPrice}</span>
          </> : rand(plan.amountCents + monthlyAdminCents) + ' / month'}</strong>
        </div>
      </div>
    </>}
    {setup === 'assisted' && <div className={styles.service}>
      <div className={styles.line}>WhatsApp upload<strong>{uploadRates.remote} / hour</strong></div>
      <p>One-off setup, subject to your approval.</p>
    </div>}
    {setup === 'visit' && <div className={styles.service}>
      <div className={styles.line}>On-site visit<strong>{uploadRates.visit} / hour</strong></div>
      <p>One-off setup + {uploadRates.travel} / km return travel.</p>
    </div>}
    {setup === 'inspection' && <div className={styles.service}>
      <div className={styles.line}>Inspection or valuation<strong>Separate quote</strong></div>
    </div>}
  </div>;
}

export default function OwnerSignup({
  plans, terms, held, pricingError, initialOffer, estimate, initialEmail, destination, exitHref,
  onBack, create, verify,
}: Props) {
  useDefaultBackground('light');
  const [offer, setOffer] = useState(initialOffer ?? 'free');
  const [showPassword, setShowPassword] = useState(false);
  const [separateEmail, setSeparateEmail] = useState(false);
  const [createdEmail, setCreatedEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusName = !createdEmail && !window.matchMedia('(pointer: coarse)').matches;
    (focusName ? name : heading).current?.focus({ preventScroll: true });
  }, [createdEmail, initialOffer]);

  const trial = offer === 'free';
  const options = ownerPackageOptions(plans);
  const tier = options.find(item => item.monthly?.key === offer || item.annual?.key === offer);
  const plan = tier?.monthly?.key === offer ? tier.monthly : tier?.annual;
  const ready = terms.version > 0 && !pricingError;
  const requested = plan && offer === initialOffer && estimate ? readEstimate(estimate, offer) : null;
  const packageCode = plan ? (requested ? estimate : estimateCode(offer, 'self', 'self', false)) : undefined;
  const hasHelp = Boolean(requested?.services.length);
  const trialAvailable = terms.trial_days > 0;
  const invalidPackage = ready && (trial ? !trialAvailable : !plan || (Boolean(estimate) && !requested));
  const canChoose = !initialOffer && !createdEmail && ready && options.some(item => item.monthly || item.annual);
  const mustChoose = canChoose && trial && !trialAvailable;
  const editHref = !invalidPackage && packageCode ? '/pricing?resume=' + encodeURIComponent(packageCode) : '/pricing?audience=owner';
  const title = createdEmail ? 'Check your email' : 'Create your Owner account';

  async function sendLink(email: string) {
    setBusy(true);
    setError('');
    try {
      await verify(email);
      setSent(true);
    } catch {
      setError(sent ? 'We couldn’t send another link. Check your inbox or try again.'
        : 'Your account was created, but the verification email could not be sent. Please resend it below.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || createdEmail || !ready || invalidPackage) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim().toLowerCase();
    const password = String(data.get('password') ?? '');
    const billingEmail = plan && separateEmail ? String(data.get('billingEmail') ?? '').trim() : email;
    if (!name) return setError('Enter your full name.');
    if (!isEmailLogin(email)) return setError('Enter a valid email address.');
    if (!isEmailLogin(billingEmail)) return setError('Enter a valid invoice email address.');
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (!data.has('acceptTerms') || (plan && !data.has('billingAccepted'))) return;
    setBusy(true);
    setError('');
    try {
      await create({
        name, email, password, accountType: 'owner', accountSubtype: 'other-owner', ownerQuickSignup: true,
        legalVersion: LEGAL_VERSION, acceptedTerms: true, termsVersion: terms.version,
        ...(plan ? {
          signupPlan: 'paid', accountAccess: 'desktop', planKey: plan.key, billingPlanVersion: plan.version,
          billingName: name, billingEmail, billingAccepted: true, ownerEstimate: packageCode,
        } : { signupPlan: 'free', accountAccess: 'trial' }),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create your account. Please try again.');
      setBusy(false);
      return;
    }
    // Registration succeeded. A retry must send only the verification email.
    setCreatedEmail(email);
    await sendLink(email);
  }

  return <main className={styles.page}>
    <AppHeader active="none" signupHref="#signup" loginHref="#login"/>
    <div className={styles.shell}>
      <div className={styles.nav}>
        {createdEmail || exitHref !== '/' ? <Link href={exitHref}>← {exitHref === '/' ? 'Back to home' : 'Back to access'}</Link>
          : initialOffer ? <Link href={editHref}>← {plan && !invalidPackage ? 'Back to my package' : 'Owner packages'}</Link>
          : <button type="button" disabled={busy} onClick={onBack}>← Back to account type</button>}
      </div>
      <section className={styles.panel} aria-labelledby="owner-signup-title">
        <div className={styles.account}>
          <h1 className={styles.title} id="owner-signup-title" tabIndex={-1} ref={heading}>{title}</h1>
          {createdEmail ? <>
            <SignupVerification email={createdEmail} sent={sent} busy={busy} destination={destination}
              message={error || undefined} resend={() => void sendLink(createdEmail)}/>
            {hasHelp && <p>Our team will contact you to confirm the work and its cost before you approve any help.</p>}
          </> : <form data-owner-signup-form onSubmit={submit} aria-busy={busy}
            onInput={() => { if (error) setError(''); }}>
            <fieldset className={styles.form} disabled={busy}>
              {pricingError ? <p role="alert" className={auth.fieldError}>{pricingError}</p>
                : !ready ? <p role="status">Loading your package…</p>
                : invalidPackage && !mustChoose && <p role="alert">This package is unavailable. <Link href="/pricing?audience=owner">Choose another package</Link></p>}
              <label className={auth.field}>
                <span className={auth.label}>Full name</span>
                <input ref={name} className={auth.input} name="name" autoComplete="name" maxLength={180} required/>
              </label>
              <div className={styles.emails}>
                <div>
                  <label className={auth.field}>
                    <span className={auth.label}>Email address</span>
                    <input className={auth.input} name="email" type="email" autoComplete="email" maxLength={254} defaultValue={initialEmail} required/>
                  </label>
                  {plan && !invalidPackage && <button className={styles.billingToggle} type="button" name="separateEmail"
                    aria-expanded={separateEmail} onClick={() => setSeparateEmail(value => !value)}>
                    {separateEmail ? 'Use my account email' : 'Use a different billing email'}
                  </button>}
                </div>
                {plan && separateEmail && <label className={auth.field}>
                  <span className={auth.label}>Invoice email address</span>
                  <input className={auth.input} type="email" name="billingEmail" autoComplete="billing email" maxLength={254} required/>
                </label>}
              </div>
              <div className={auth.field}>
                <label htmlFor="owner-password" className={auth.label}>Password</label>
                <div className={auth.passwordWrap}>
                  <input id="owner-password" className={[auth.input, auth.passwordInput].join(' ')} name="password"
                    type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128}
                    placeholder="At least 8 characters" required/>
                  <button type="button" className={styles.eye} aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-controls="owner-password" onClick={() => setShowPassword(show => !show)}>
                    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/>
                      <circle cx="12" cy="12" r="3"/>
                      {showPassword && <path d="M3 3l18 18"/>}
                    </svg>
                  </button>
                </div>
              </div>
              {plan && !invalidPackage && <label key={offer} className={auth.checkboxRow}>
                <input className={auth.checkbox} type="checkbox" name="billingAccepted" required/>
                I agree to pay {rand(plan.amountCents)} per {plan.interval === 'annual' ? 'year' : 'month'} by invoice{held ? ' when billing starts' : ''}.
              </label>}
              <label className={auth.checkboxRow}>
                <input className={auth.checkbox} type="checkbox" name="acceptTerms" required/>
                <span>I agree to the <a href="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</a> and acknowledge the <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</span>
              </label>
              {error && <p className={auth.fieldError} role="alert">{error}</p>}
              <button type="submit" className={auth.primaryButton} disabled={busy || !ready || invalidPackage}>
                {busy ? 'Creating your account…' : trial && trialAvailable ? 'Start my free trial' : 'Create my account'}
              </button>
            </fieldset>
          </form>}
        </div>
        <aside className={styles.summary} data-owner-signup-summary data-signup-estimate={plan && !invalidPackage ? '' : undefined}
          aria-label="Package summary" aria-live="polite">
          <div className={styles.plan}>
            <PricingIcon name="stock"/>
            <div>
              <h2>{!ready || invalidPackage ? 'Owner packages' : plan && tier ? 'Owner ' + tier.name : 'Owner free trial'}</h2>
              {ready && !invalidPackage && (plan && tier
                ? <p>{tier.range} active assets</p>
                : <p>{terms.trial_days} {terms.trial_days === 1 ? 'day' : 'days'} free. No payment details required.</p>)}
            </div>
          </div>
          {canChoose && <details open={mustChoose || undefined}>
            <summary>{trial ? 'Choose a paid package' : 'Change package'}</summary>
            <select name="offer" aria-label="Owner package" className={auth.select} value={offer} disabled={busy}
              onChange={event => { setOffer(event.target.value); setSeparateEmail(false); setError(''); }}>
              <option value="free" disabled={!trialAvailable}>{trialAvailable ? terms.trial_days + '-day free trial' : 'Choose a package'}</option>
              {options.map(item => [item.monthly, item.annual].map(option => option &&
                <option key={option.key} value={option.key}>{item.name} · {item.range} assets · {price(option)}</option>))}
            </select>
          </details>}
          {ready && !invalidPackage && <>
            {plan && <div className={styles.block}>
              <div className={styles.line}>Software<strong>{price(plan)}</strong></div>
              <p>{held ? 'No payment today. We’ll email your invoices.' : 'We’ll email your software invoice. No automatic deductions.'}</p>
              {createdEmail && !held && <p>Access may require payment or approval after verification.</p>}
            </div>}
            {plan && requested && hasHelp ? <OptionalHelp requested={requested} plan={plan}/> : <IncludedFeatures/>}
          </>}
        </aside>
      </section>
    </div>
  </main>;
}
