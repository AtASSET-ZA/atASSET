'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { SIGNUP_ACCOUNT_SUBTYPE_OPTIONS } from '../../../lib/account-type-options';
import { signupDiscovery } from '../../../lib/discovery-client';
import { sharedEnquiryReturnTo } from '../../../lib/external-share-permissions';
import { businessOffers, rand } from '../../../lib/hosting-pricing';
import { LEGAL_VERSION } from '../../../lib/legal-version';
import { contactNumberError, isSignupContactNumber } from '../../../lib/signup-contact';
import { introducedByFields } from '../../../lib/signup-introducer-options';
import { estimateCode, readEstimate } from '../../../lib/subscription-estimate';
import { isEmailLogin } from '../../../lib/team-access-policy';
import { InvoiceEditor, PackageEditor } from '../../auth/business-editors';
import BusinessVerification from '../../auth/business-verification';
import BusinessSummary from '../../auth/signup-estimate';
import { postAuth, useSignupPricing } from '../../auth/signup-requests';
import CustomSelect from '../../auth/signup-select';
import PackageSignup, { packageReturnHref } from '../../auth/package-signup';
import JourneyNavigation from '../../journey-navigation';
import auth from '../../auth/page.module.css';
import panel from '../../auth/owner-signup.module.css';
import styles from '../../auth/business-signup.module.css';

type Props = {
  pricing?: ReturnType<typeof useSignupPricing>;
  returnTo: string | null;
  sender?: string | null;
  initialEmail?: string;
  initialBusinessType?: string;
  initialOffer?: string | null;
  initialEstimate?: string;
  onPackageChange?: (offer: string, code?: string) => void;
  service?: string | null;
  exitHref?: string;
  onBack?: () => void;
  invited?: boolean;
};

// The public join page and /auth share the same form. Only /auth already has pricing.
export default function BusinessSignup(props: Props) {
  return props.pricing ? <BusinessForm {...props} pricing={props.pricing}/> : <Join {...props}/>;
}

function Join(props: Props) {
  const pricing = useSignupPricing();
  return <BusinessForm {...props} pricing={pricing} invited initialOffer="free"/>;
}

const industries = SIGNUP_ACCOUNT_SUBTYPE_OPTIONS.business;

function BusinessForm({ pricing, initialOffer, initialEstimate, onPackageChange, service, initialBusinessType, initialEmail = '',
  returnTo, sender, exitHref = '/', onBack, invited }: Props & {pricing: ReturnType<typeof useSignupPricing>}) {
  const target = sharedEnquiryReturnTo(returnTo);
  const team = target === '/team';
  const { plans, held, pricingError, terms } = pricing;
  const offers = businessOffers(plans);
  const [step, setStep] = useState(1);
  const [details, setDetails] = useState({ businessName: '', name: '', phone: '', email: initialEmail, password: '', address: '' });
  const [industry, setIndustry] = useState(() => industries.find(item => item.value === initialBusinessType ||
    item.value === service + '-services')?.value ?? '');
  const [invoice, setInvoice] = useState({name: '', email: ''});
  const [selection, setSelection] = useState({offer: initialOffer ?? 'free', code: initialEstimate});
  const [dialog, setDialog] = useState<'package' | 'invoice' | null>(null);
  const [changed, setChanged] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{email: string; userId: string; sent: boolean} | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  const phoneInput = useRef<HTMLInputElement>(null);
  const packageUrl = useRef<string>();
  const canAdvance = Boolean(details.name.trim() && (team || (industry && details.businessName.trim() && isSignupContactNumber(details.phone))));
  const {offer, code} = selection;
  const paid = offer !== 'free';
  const plan = paid ? [offers.monthly, offers.annual].find(item => item?.key === offer) : undefined;
  const estimate = paid ? readEstimate(code ?? estimateCode(offer,'self','self',false), offer) : null;
  const loading = !terms.version && !pricingError;
  const invalid = paid ? !plan || estimate?.audience !== 'business' : Boolean(code);
  const packageError = pricingError || (!loading && invalid ? 'This package is unavailable. Go back to choose a Business package.' : '');
  const blocked = loading || Boolean(packageError);
  const billingName = invoice.name || details.businessName.trim();
  const billingEmail = invoice.email || details.email.trim();
  const destination = paid ? '/pending-payment' + (target ? '?returnTo=' + encodeURIComponent(target) : '') : target || '/business';
  const editHref = !paid ? '/pricing?audience=free-business' : !invalid && estimate ? estimate.editHref : '/pricing?audience=business';

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    title.current?.focus({preventScroll:true});
    if ((shell.current?.getBoundingClientRect().top ?? 0) < 0) shell.current?.scrollIntoView({block:'start'});
  }, [step, created]);

  // Both steps belong to one mounted form. History contains only the step number
  // and Next's existing state. Credentials, contact details and consent stay in React.
  useEffect(() => {
    if (created || busy) return;
    const path = window.location.pathname;
    function restoreStep(event: PopStateEvent) {
      const next = event.state?.businessSignupStep;
      if (window.location.pathname !== path || (next !== 1 && next !== 2)) return;
      if (next === 2 && !canAdvance) {
        // The user edited a required field after going back. Forward can't skip validation.
        window.history.back();
        return;
      }
      if (packageUrl.current && window.location.href !== packageUrl.current) {
        window.history.replaceState(event.state, '', packageUrl.current);
      }
      setDialog(null);
      setShowPassword(false);
      setError('');
      setStep(next);
    }
    window.addEventListener('popstate', restoreStep);
    return () => window.removeEventListener('popstate', restoreStep);
  }, [created, busy, canAdvance]);

  function goToAccount() {
    const history = window.history;
    history.replaceState({ ...history.state, businessSignupStep: 1 }, '');
    history.pushState({ ...history.state, businessSignupStep: 2 }, '');
    setStep(2);
  }

  function backToBusiness() {
    if (busy) return;
    if (window.history.state?.businessSignupStep === 2) {
      window.history.back();
      return;
    }
    setError('');
    setShowPassword(false);
    setStep(1);
  }

  function update(key: keyof typeof details, value: string) {
    setDetails(current => ({ ...current, [key]: value }));
    setError('');
  }
  function changePackage(nextOffer: string, nextCode?: string) {
    if (!nextCode && nextOffer !== 'free' && estimate) {
      nextCode = estimateCode(nextOffer, estimate.setup, estimate.admin, estimate.host, estimate.hostRange);
    }
    if (nextOffer !== offer) {
      setAccepted(false);
      setChanged(paid && nextOffer !== 'free' && step === 2);
    }
    setSelection({offer: nextOffer, code: nextCode});
    setError('');
    setDialog(null);
    if (initialOffer) {
      // Keep reload and back navigation in sync. Never put personal form fields in history.
      onPackageChange?.(nextOffer, nextCode);
      const url = new URL(window.location.href);
      url.searchParams.set('offer', nextOffer);
      if (nextCode) url.searchParams.set('estimate', nextCode);
      else url.searchParams.delete('estimate');
      packageUrl.current = url.href;
      window.history.replaceState(window.history.state, '', url);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || blocked || created) return;
    const businessName = details.businessName.trim() || (team ? details.name.trim() : '');
    const name = details.name.trim();
    const phone = details.phone.trim();
    const email = details.email.trim().toLowerCase();
    if (!businessName || !name || (!team && (!phone || !industry))) {
      setStep(1);
      if (!team && !industry) document.getElementById('accountSubtype-dropdown-button')?.focus();
      return setError(!team && !industry ? 'Select your industry.' : 'Complete your business details.');
    }
    if (!team && !isSignupContactNumber(phone)) {
      phoneInput.current?.focus();
      return setError(contactNumberError);
    }
    setError('');
    if (step === 1) { goToAccount(); return; }
    if (!isEmailLogin(email)) return setError('Enter a valid email address.');
    if (details.password.length < 8) return setError('Use at least 8 characters for your password.');
    if (plan && !details.address.trim()) return setError('Enter your billing address.');
    if (plan && billingName.length > 180) return setError('Choose Change and shorten the name on invoices to 180 characters.');
    if (!termsAccepted || (paid && (!plan || !accepted))) return;

    setBusy(true);
    let userId = '';
    try {
      const result = await postAuth('/sign-up/email', {
        name, email, password: details.password, businessName, phone,
        accountType: 'business', accountSubtype: team ? 'contributor' : industry,
        legalVersion: LEGAL_VERSION, acceptedTerms: true, termsVersion: terms.version,
        partnerDirectoryEnabled: false,
        ...introducedByFields(sender ? 'sender' : 'direct', '', sender),
        callbackURL: destination, discovery: signupDiscovery(),
        ...(plan ? {
          signupPlan: 'paid', accountAccess: 'desktop', planKey: plan.key, billingPlanVersion: plan.version,
          billingName, billingEmail, billingAddress: details.address.trim(), billingAccepted: true,
          ...(estimate?.services.length && code ? {businessEstimate: code} : {}),
        } : { signupPlan: 'free', accountAccess: 'free' }),
      });
      if (typeof result?.user?.id === 'string') userId = result.user.id;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create your account. Please try again.');
      setBusy(false);
      return;
    }
    // From here on, a failed delivery can only retry verification, never registration.
    update('password', '');
    let sent = true;
    try { await postAuth('/send-verification-email', { email, callbackURL: destination }); }
    catch { sent = false; }
    if (paid) {
      window.location.replace(destination + (sent ? '' : (target ? '&' : '?') + 'verification=failed'));
      return;
    }
    setCreated({ email, userId, sent });
    setBusy(false);
  }

  const navigation = created ? null : step === 2
    ? <JourneyNavigation destination="your business" onBack={backToBusiness}/>
    : exitHref !== '/' || invited ? <JourneyNavigation destination={target ? 'invitation' : 'home'} backHref={target || exitHref}/>
    : !initialOffer && onBack ? <JourneyNavigation destination="account type" onBack={onBack}/>
    : <JourneyNavigation destination="my package" backHref={packageReturnHref(editHref)}/>;

  return <PackageSignup join={invited ? {returnTo: target} : undefined} navigation={navigation} titleId="business-heading" flowRef={shell}>
    <div className={styles.account}>
      {created ? <BusinessVerification {...created} destination={destination}/> :
      <form data-business-signup-form data-invite-signup={invited || undefined} onSubmit={submit} aria-busy={busy}>
        <div className={styles.step}>Step {step} of 2</div>
        <h1 id="business-heading" ref={title} tabIndex={-1} className={panel.title}>
          {step === 1 ? team ? 'Join your team' : 'Your business' : 'Create your account'}
        </h1>
        <fieldset disabled={busy} className={panel.form}>
          {step === 1 ? <>
            <label className={auth.field}><span>Business name{team ? ' (optional)' : ''}</span>
              <input className={auth.input} name="businessName" autoComplete="organization" required={!team} maxLength={paid ? 180 : 200}
                value={details.businessName} onChange={e => update('businessName',e.target.value)}/></label>
            {!team && <div className={auth.field}>
              <label htmlFor="accountSubtype-dropdown-button">Industry</label>
              <CustomSelect name="accountSubtype" ariaLabel="Industry" placeholder="Select your industry" options={industries}
                invalid={!industry && Boolean(error)} value={industry} onChange={v => {setIndustry(v); setError('');}}/>
            </div>}
            <label className={auth.field}><span>Full name</span>
              <input className={auth.input} name="name" autoComplete="name" required maxLength={150}
                value={details.name} onChange={e => update('name', e.target.value)}/></label>
            {!team && <label className={auth.field}><span>Contact number</span>
              <input ref={phoneInput} className={auth.input} type="tel" name="phone" autoComplete="tel" placeholder="Phone or WhatsApp"
                aria-invalid={error === contactNumberError} aria-describedby={error === contactNumberError ? 'signup-error-phone' : undefined}
                required maxLength={40} value={details.phone} onChange={e => update('phone',e.target.value)}/></label>}
          </> : <>
            <label className={auth.field}><span>{paid ? 'Account email' : 'Email address'}</span>
              <input className={auth.input} type="email" name="email" autoComplete="username" required maxLength={254}
                value={details.email} onChange={e => update('email',e.target.value)}/></label>
            <div className={auth.field}>
              <label htmlFor="business-password">Password</label>
              <div className={auth.passwordWrap}>
                <input id="business-password" className={auth.input} type={showPassword ? 'text' : 'password'} name="password"
                  autoComplete="new-password" minLength={8} maxLength={128} required placeholder="At least 8 characters"
                  value={details.password} onChange={e => update('password',e.target.value)}/>
                <button type="button" className={panel.eye} aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-controls="business-password" onClick={() => setShowPassword(v => !v)}>
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>
                    {showPassword && <path d="M3 3l18 18"/>}
                  </svg>
                </button>
              </div>
            </div>
            {plan && <>
              <div>
                <label className={auth.field}><span>Billing address</span>
                  <input className={auth.input} name="billingAddress" autoComplete="billing street-address" maxLength={600} required
                    value={details.address} onChange={e => update('address',e.target.value)}/></label>
                <div className={styles.bill}>
                  <span>Invoices for <strong>{billingName}</strong> go to <strong>{billingEmail || 'your account email'}</strong></span>
                  <button type="button" className={panel.billingToggle} aria-haspopup="dialog" onClick={() => setDialog('invoice')}>Change</button>
                </div>
              </div>
              <label className={auth.checkboxRow}>
                <input className={auth.checkbox} type="checkbox" required name="billingAccepted" checked={accepted}
                  onChange={e => {setAccepted(e.target.checked);setChanged(false);}}/>
                <span>I agree to pay {rand(plan.amountCents)} per {plan.interval === 'annual' ? 'year' : 'month'} for the software by invoice.</span>
              </label>
            </>}
            <label className={auth.checkboxRow}>
              <input className={auth.checkbox} type="checkbox" name="terms" required checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)}/>
              <span>I agree to the <Link href="/terms-of-service" target="_blank">Terms of Service</Link> and acknowledge the <Link href="/privacy-policy" target="_blank">Privacy Policy</Link>.</span>
            </label>
          </>}
          {error && <p role="alert" id={error === contactNumberError ? 'signup-error-phone' : 'signup-error-accountSubtype'} className={auth.fieldError}>{error}</p>}
          <button type="submit" data-local-step-style className={auth.primaryButton} disabled={blocked || busy}>
            {busy ? 'Creating account…' : step === 1 ? 'Continue' : 'Create my account'}
          </button>
        </fieldset>
      </form>}
    </div>
    <BusinessSummary plan={plan} estimate={estimate} loading={loading} error={packageError} held={held} credits={terms.monthly_credits}
      changed={changed} onEdit={busy || created ? undefined : () => setDialog('package')}>
      {!initialOffer && !created && <select name="offer" aria-label="Business package" value={offer} disabled={busy}
        onChange={e => changePackage(e.target.value)}>
        <option value="free">Free Business</option>
        {offers.monthly && <option value={offers.monthly.key}>Paid Business · Monthly</option>}
        {offers.annual && <option value={offers.annual.key}>Paid Business · Yearly</option>}
      </select>}
    </BusinessSummary>
    {dialog === 'invoice' && <InvoiceEditor accountEmail={details.email.trim()} value={{name: billingName, email: billingEmail}}
      close={() => setDialog(null)} save={next => {
        setInvoice({name: next.name === details.businessName.trim() ? '' : next.name, email: next.email === details.email.trim() ? '' : next.email});
        setError(''); setDialog(null);
      }}/>}
    {dialog === 'package' && estimate && <PackageEditor value={estimate} offers={offers} close={() => setDialog(null)}
      save={next => changePackage(next.split('.')[0],next)}/>}
  </PackageSignup>;
}
