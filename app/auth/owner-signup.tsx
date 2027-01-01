"use client";
import { LEGAL_VERSION } from '../../lib/legal-version';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import AppHeader from '../../components/AppHeader';
import { useDefaultBackground } from '../../components/BackgroundToggle';
import SignupVerification from '../../components/SignupVerification';
import type { BillingPlan } from '../../lib/billing-shared';
import { ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import { estimateCode, readEstimate } from '../../lib/subscription-estimate';
import { isEmailLogin } from '../../lib/team-access-policy';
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
    const focusName = !createdEmail && initialOffer === 'free' && !window.matchMedia('(pointer: coarse)').matches;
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
        <h1 className={styles.title} id="owner-signup-title" tabIndex={-1} ref={heading}>{title}</h1>
        {createdEmail ? <>
          <SignupVerification email={createdEmail} sent={sent} busy={busy} destination={destination}
            message={error || undefined} resend={() => void sendLink(createdEmail)}/>
          {(plan || hasHelp) && <div className={styles.note}>
            {plan && <p>{held ? 'Billing is on hold. No invoice will be sent now.'
              : 'We’ll email your software invoice. Access may require payment or approval after verification.'}</p>}
            {hasHelp && <p>Our team will contact you to confirm the work and its cost before you approve any help.</p>}
          </div>}
        </> : <form data-owner-signup-form onSubmit={submit} aria-busy={busy}
          onInput={() => { if (error) setError(''); }}>
          <fieldset className={styles.form} disabled={busy}>
            {pricingError ? <p role="alert" className={auth.fieldError}>{pricingError}</p>
              : !ready ? <p role="status">Loading your package…</p>
              : invalidPackage ? <p role="alert" className={styles.note}>This package is unavailable. <Link href="/pricing?audience=owner">Choose another package</Link></p>
              : <div className={styles.note}>
                {plan && tier ? <>
                  <div className={styles.line}>
                    <strong>Owner {tier.name} · <span>{price(plan)}</span></strong>
                    {initialOffer && <Link href={editHref}>Edit package</Link>}
                  </div>
                  <p>{held ? 'Billing is on hold. No invoice will be sent now.' : 'We’ll email your software invoice.'} No automatic deductions.</p>
                  {hasHelp && <p>You’ll approve any paid help separately.</p>}
                  <details data-signup-estimate>
                    <summary>View my package</summary>
                    <dl>
                      <div><dt>Software · {tier.range} active assets</dt><dd>{price(plan)}</dd></div>
                      {requested?.services.map(service => <div key={service.label}><dt>{service.label}</dt><dd>{service.price}</dd></div>)}
                      {requested && requested.monthlyAdminCents > 0 && <div className={styles.total}>
                        <dt>{plan.interval === 'annual' ? 'Recurring costs' : 'Monthly total'} if approved</dt>
                        <dd>{plan.interval === 'annual'
                          ? price(plan) + ' + ' + rand(requested.monthlyAdminCents)
                          : rand(plan.amountCents + requested.monthlyAdminCents)} / month</dd>
                      </div>}
                    </dl>
                    {requested && requested.setup !== 'self' && <p>Once-off costs are separate. You’ll approve an estimate first.</p>}
                  </details>
                </> : <p>{terms.trial_days} {terms.trial_days === 1 ? 'day' : 'days'} free. No payment details required.</p>}
                {!initialOffer && options.some(item => item.monthly || item.annual) && <details>
                  <summary>{trial ? 'Choose a paid package' : 'Change package'}</summary>
                  <select name="offer" aria-label="Owner package" className={auth.select} value={offer} disabled={busy}
                    onChange={event => { setOffer(event.target.value); setSeparateEmail(false); }}>
                    {trialAvailable && <option value="free">{terms.trial_days}-day free trial</option>}
                    {options.map(item => [item.monthly, item.annual].map(option => option &&
                      <option key={option.key} value={option.key}>{item.name} · {item.range} assets · {price(option)}</option>))}
                  </select>
                </details>}
              </div>}
            <label className={auth.field}>
              <span className={auth.label}>Full name</span>
              <input ref={name} className={auth.input} name="name" autoComplete="name" maxLength={180} required/>
            </label>
            <label className={auth.field}>
              <span className={auth.label}>Email address</span>
              <input className={auth.input} name="email" type="email" autoComplete="email" maxLength={254} defaultValue={initialEmail} required/>
            </label>
            {plan && !invalidPackage && <label className={auth.checkboxRow}>
              <input className={auth.checkbox} type="checkbox" name="separateEmail" checked={separateEmail}
                onChange={event => setSeparateEmail(event.target.checked)}/>
              Send invoices to a different email address
            </label>}
            {plan && separateEmail && <label className={auth.field}>
              <span className={auth.label}>Invoice email address</span>
              <input className={auth.input} type="email" name="billingEmail" autoComplete="billing email" maxLength={254} required/>
            </label>}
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
              I agree to pay {rand(plan.amountCents)} per {plan.interval === 'annual' ? 'year' : 'month'} for the Owner software by invoice.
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
      </section>
    </div>
  </main>;
}
