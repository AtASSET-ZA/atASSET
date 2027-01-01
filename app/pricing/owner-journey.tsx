'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import ContactButton, { businessContactPlan, ownerContactPlan } from '../contact-us/contact-button';
import styles from './owner-journey.module.css';
import DealerDetails from './dealer-details';
import ServiceFees from './service-fees';
import PricingIcon, { type PricingIconName } from './pricing-icon';
import { Branches, OwnerPeriods, OwnerRanges, PeriodCards, trialUrl } from './owner-package-cards';
import packageStyles from '../home-owner-packages.module.css';
import { adminRetainers, businessHosting, businessOffers, ownerHosting, ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import { estimateCode, type Admin, type PackageEstimate, type Setup } from '../../lib/subscription-estimate';

const adminPlans = adminRetainers.map(plan => ({ hours: plan.hours, price: plan.cents / 100 }));
const money = (amount: number) => rand(Math.round(amount * 100));
const supportTopics: Partial<Record<number, string>> = {
  4: 'monthly admin help',
  5: 'help with setup',
  6: 'client hosting',
  7: 'optional support',
  8: 'help with setup',
};

function support(setup: Setup | null, admin: Admin | null) {
  if (setup && setup !== 'self') return admin && admin !== 'self' ? 'both' : 'setup';
  return admin && admin !== 'self' ? 'admin' : 'none';
}

function Choice({ selected, onClick, title, children, icon }: { selected: boolean; onClick: () => void; title: string; children: ReactNode; icon?: PricingIconName }) {
  return <button type="button" className={styles.choice} aria-pressed={selected} onClick={onClick}>
    <span className={styles.choiceTitle}><span className={styles.choiceLabel}>{icon && <span className={styles.choiceIcon}><PricingIcon name={icon} /></span>}{title}</span><span className={styles.selection} aria-hidden="true">{selected && <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8 3 3 7-7" /></svg>}</span></span>
    <span className={styles.choiceCopy}>{children}</span>
  </button>;
}

export default function PackageJourney({ offers, trialDays, onTitleChange, onCompare, initialYearly, resume, onDiscardEstimate, audience = 'owner', signedIn = false }: {
  trialDays?: number;
  offers?: import('../../lib/billing-shared').BillingPlan[];
  signedIn?: boolean;
  onTitleChange?: (title: string) => void;
  onCompare?: (yearly: boolean) => void;
  initialYearly?: boolean;
  resume?: PackageEstimate | null;
  onDiscardEstimate: () => void;
  audience?: 'owner' | 'business';
}) {
  const dealer = audience === 'business';
  const packages = ownerPackageOptions(offers ?? []);
  const business = businessOffers(offers ?? []);
  const firstStep = dealer ? 6 : 0;
  const startBand = resume?.band ?? null;
  const initialRates = dealer ? business : startBand === null ? undefined : packages[startBand];
  const preferAnnual = initialYearly ?? resume?.yearly ?? false;
  const startAnnual = !!initialRates?.annual && (!initialRates.monthly || preferAnnual);
  // Business users can choose a billing period and sign up before adding any services.
  const [step, setStep] = useState(dealer || resume ? 3 : firstStep);
  const [detail, setDetail] = useState<'funding' | 'setup' | 'admin' | 'billing' | 'fees' | null>(null);
  const [detailReturn, setDetailReturn] = useState(firstStep);
  const [editing, setEditing] = useState(false);
  const [assetBand, setAssetBand] = useState<number | null>(startBand);
  const [yearly, setYearly] = useState(startAnnual);
  const [setup, setSetup] = useState<Setup | null>(resume?.setup ?? 'self');
  const [help, setHelp] = useState<'none' | 'setup' | 'admin' | 'both' | null>(resume ? support(resume.setup, resume.admin) : null);
  const [customers, setCustomers] = useState<'self' | 'customers' | null>(
    resume?.host ? 'customers' : dealer && resume?.services.length ? 'self' : null
  );
  const [admin, setAdmin] = useState<Admin | null>(resume?.admin ?? 'self');
  const previousChoices = useRef({ setup, admin, customers, help });
  function edit(next: number) {
    previousChoices.current = { setup, admin, customers, help };
    setEditing(true);
    move(next);
  }
  const standardBusiness = dealer && step === 3 && customers === null;
  const heading = useRef<HTMLHeadingElement>(null);
  const previousPanel = useRef(detail ?? step);
  // Settle focus before the new panel accepts input. Delayed heading focus
  // would dismiss a contact menu opened immediately after selecting a range.
  useLayoutEffect(() => {
    const panel = detail ?? step;
    if (previousPanel.current === panel) return;
    previousPanel.current = panel;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('[data-pricing-content]')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [detail, step]);
  const band = assetBand === null ? undefined : packages[assetBand];
  const ownerRate = yearly ? band?.annual : band?.monthly;
  const dealerPlan = {
    monthly: (business.monthly?.amountCents ?? businessHosting.monthly) / 100,
    yearly: (business.annual?.amountCents ?? businessHosting.annually) / 100,
  };
  const dealerSaving = business.saving / 100;
  const clientRate = rand(ownerHosting[0][yearly ? 'annually' : 'monthly'] / 4);
  const offerKey = dealer ? 'business-standard-' + (yearly ? 'annual' : 'monthly') : ownerRate?.key;
  const signupAvailable = dealer ? Boolean(yearly ? business.annual : business.monthly) : Boolean(offerKey);
  const customQuote = !dealer && !signupAvailable;
  const contactPlan = dealer
    ? businessContactPlan((yearly ? business.annual : business.monthly)?.interval)
    : ownerContactPlan(band, ownerRate?.interval);
  const enquiryOnly = signedIn || !signupAvailable;
  const hasExtras = setup !== 'self' || admin !== 'self';
  const estimate = step === 3 && setup && admin && (signupAvailable || assetBand === packages.length)
    ? estimateCode(offerKey ?? 'owner-enterprise', setup, admin, customers === 'customers') : null;
  function withEstimate(link: string) {
    if (!estimate || (!hasExtras && customers !== 'customers')) return link;
    return link.replace('#signup', '&estimate=' + encodeURIComponent(estimate) + '#signup');
  }
  function rememberPackage(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!estimate || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(window.location.href);
    url.searchParams.set('resume', estimate);
    window.history.replaceState(window.history.state, '', url);
  }
  const trial = !dealer && !signedIn && trialDays && trialDays > 0
    ? <Link href={withEstimate(trialUrl)} onClick={rememberPackage} className={styles.secondary} data-owner-trial>Start your {trialDays}-day free trial</Link>
    : null;
  const adminPlan = adminPlans.find(item => String(item.hours) === admin);
  const hosting = dealer ? yearly ? dealerPlan.yearly : dealerPlan.monthly : ownerRate ? ownerRate.amountCents / 100 : null;
  const packagePrice = hosting === null ? null : hosting + (yearly ? 0 : adminPlan?.price ?? 0);
  const ready = step === 7 ? help !== null
    : step === 6 ? customers !== null
    : step === 5 || step === 8 ? setup !== null
    : admin !== null && (dealer || admin !== 'self');
  const titles = ['How many assets do you manage?', 'How will you add your assets?', dealer ? 'Who will manage the records?' : 'Who will manage your register?', dealer ? 'Your Paid Business package' : 'Your Owner package', dealer ? 'Choose monthly admin help' : 'How much admin help do you need?', 'What help do you need?', 'Will you host asset registers for clients?', 'Choose your support', 'Choose setup help'];
  const detailTitles = { funding: 'Client hosting rates', setup: 'Setup details', admin: 'Monthly admin help', billing: 'What your hosting includes', fees: 'Success fees & services' };
  useEffect(() => { onTitleChange?.(detail ? detailTitles[detail] : titles[step]); }, [step, detail, onTitleChange, dealer]);
  const move = (next: number) => {
    if (next === 3) setEditing(false);
    setDetail(null);
    setStep(next);
  };
  const nextStep = () => {
    if (dealer) {
      if (step === 6) return editing ? 3 : 7;
      if (step === 7) return help === 'setup' || help === 'both' ? 8 : help === 'admin' ? 4 : 3;
      if (step === 8) return help === 'both' ? 4 : 3;
      return 3;
    }
    return 3;
  };
  const previousStep = () => {
    if (dealer) {
      if (step === 7) return 6;
      if (step === 8) return 7;
      if (step === 4) return help === 'both' ? 8 : 7;
      if (step === 3) return help === 'admin' || help === 'both' ? 4 : help === 'setup' ? 8 : 7;
      return 6;
    }
    return step === 3 ? 0 : 3;
  };
  const billing = <div className={styles.billing} role="group" aria-label="Business billing period">
    <button type="button" aria-pressed={!yearly} disabled={!business.monthly} onClick={() => setYearly(false)}>Monthly</button>
    <button type="button" aria-pressed={yearly} disabled={!business.annual} onClick={() => setYearly(true)}>Yearly</button>
  </div>;
  const setupLabel = setup === 'custom' ? 'Setup help · custom quote' : setup === 'assisted' ? 'Remote upload help' : setup === 'self' ? dealer ? 'No setup help needed' : 'Upload my own assets' : setup === 'visit' ? 'Asset recording visit' : 'Formal inspection / valuation';
  const adminLabel = admin === 'self' ? dealer ? 'No ongoing help needed' : 'Manage it myself' : admin === 'custom' ? 'Custom administration' : `Up to ${adminPlan?.hours} admin hours / month`;

  const openDetail = (next: NonNullable<typeof detail>) => {
    setDetailReturn(step);
    setDetail(next);
  };

  const resetServices = () => {
    onDiscardEstimate();
    setEditing(false);
    setSetup('self');
    setAdmin('self');
    setCustomers(null);
    setHelp(null);
  };
  const restart = () => {
    resetServices();
    setAssetBand(null);
    if (!dealer) setYearly(false);
    move(dealer ? 3 : firstStep);
  };
  const goBack = () => {
    if (editing && (!dealer || step === 6 || step === 7)) {
      const before = previousChoices.current;
      setSetup(before.setup);
      setAdmin(before.admin);
      setCustomers(before.customers);
      setHelp(before.help);
      move(3);
      return;
    }
    if (dealer && step === firstStep) {
      resetServices();
      move(3);
      return;
    }
    move(previousStep());
  };
  const showBack = dealer ? !standardBusiness : step !== 3 && step !== 0;
  const showingFees = detail === 'fees';
  const dealerStage = step === 6 ? 0 : step === 3 ? 2 : 1;

  return <section className={`${styles.journey} ${styles.simpleOwner} ${dealer ? styles.dealerJourney : ''}`} data-dealer-journey={dealer || undefined} data-pricing-view={showingFees ? 'services' : detail ? 'details' : step === 3 ? 'summary' : 'question'} aria-label={`Build your ${dealer ? 'Business' : 'Owner'} package`}>
    <div className={styles.panel}>
      <div className={styles.content} data-pricing-content tabIndex={0} role="region" aria-label="Package options and details" key={detail ?? step}>
      {dealer && !standardBusiness && !detail && <ol className={styles.dealerProgress} aria-label="Business package steps">
        {['Clients', 'Support', 'Package'].map((label, index) => <li key={label} aria-current={dealerStage === index ? 'step' : undefined} data-complete={index < dealerStage || undefined}><span>{index < dealerStage ? '✓' : index + 1}</span>{label}</li>)}
      </ol>}
      <div className={styles.heading}>
        <p>Built around your choices</p>
        <h2 ref={heading} tabIndex={-1}>{detail ? detailTitles[detail] : titles[step]}</h2>
        {!detail && step !== 3 && <p>{[
          'Count active assets across your registers. Sold and archived assets are excluded.',
          'Do it yourself or get help with the initial setup.',
          'Choose self-service or monthly admin help.',
          'Review your hosting and optional services.',
          'Choose a monthly retainer. Unused hours expire each month.',
          'Choose how to add your assets. We confirm any extra costs before work starts.',
          'You can work on records clients share with you without hosting their registers.',
          'Work independently or add the help you need.',
          'Choose remote uploads or another setup service.',
        ][step]}</p>}
      </div>

      {!detail && step === 0 && <div className={packageStyles.embedded}>
        <OwnerRanges packages={packages} onSelect={index => {
          setAssetBand(index);
          const item = packages[index];
          if (item?.monthly || item?.annual) setYearly(!!item.annual && (yearly || !item.monthly));
          move(3);
        }}/>
      </div>}

      {!detail && step === 5 && <>
        <div className={styles.assetChoices} role="group" aria-label="Visit type">
          <Choice selected={setup === 'self'} onClick={() => setSetup('self')} title="Upload myself">
            <span className={styles.choiceRate}>Included in your plan</span>
            <span className={styles.choiceSecondary}>Add your own details, photos and documents.</span>
          </Choice>
          <Choice selected={setup === 'assisted'} onClick={() => setSetup('assisted')} title="Remote upload help">
            <span className={styles.choiceRate}>R250/hour · R62.50 per 15 minutes</span>
            <span className={styles.choiceSecondary}>Send details and photos by WhatsApp.</span>
          </Choice>
          <Choice selected={setup === 'visit'} onClick={() => setSetup('visit')} title="Record my assets">
            <span className={styles.choiceRate}>R450/hour + R7.50/km return travel</span>
            <span className={styles.choiceSecondary}>We record and photograph assets on site.</span>
          </Choice>
          <Choice selected={setup === 'inspection'} onClick={() => setSetup('inspection')} title="Inspection or valuation">
            <span className={styles.choiceRate}>Quoted upfront</span>
            <span className={styles.choiceSecondary}>Request a specialist assessment.</span>
          </Choice>
        </div>
        <details className={styles.setupTerms}><summary>Minimum charges and travel</summary>
          <p>Remote help starts at 15 minutes. On-site work starts at one hour and includes routine uploading and checking. Both are charged in 15-minute increments after the minimum.</p>
          <p>Return travel is charged once per visit. Longer trips, formal inspections and professional valuations are quoted separately.</p>
        </details>
      </>}

      {!detail && step === 4 && <>
          <div className={styles.assetChoices} role="group" aria-label="Admin package">
            {adminPlans.map(item => <Choice key={item.hours} selected={admin === String(item.hours)} onClick={() => setAdmin(String(item.hours) as Admin)} title={`Up to ${item.hours} hours`}><span className={styles.choiceRate}>{money(item.price)}/month</span></Choice>)}
            <Choice selected={admin === 'custom'} onClick={() => setAdmin('custom')} title="More than 10 hours">Custom quote</Choice>
          </div>
          {!dealer && <div className={styles.optionalHelp}><button type="button" onClick={() => { setAdmin('self'); setEditing(false); move(3); }}>No monthly help needed</button><button type="button" onClick={() => openDetail('admin')}>What does admin help include?</button></div>}
      </>}

      {!detail && dealer && step === 6 && <>
        <div className={styles.dealerBase}><span><PricingIcon name="workspace" /><strong>Staff access and unlimited actions</strong></span><span className={styles.baseRates}><strong className={styles.rate}>{money(dealerPlan.monthly)}/month</strong><span className={styles.rate}>or {money(dealerPlan.yearly)}/year</span></span></div>
        <div className={`${styles.choices} ${styles.dealerChoices}`} role="group" aria-label="Customer registers">
          <Choice icon="link" selected={customers === 'self'} onClick={() => setCustomers('self')} title="No, use shared records or stock"><span className={styles.choiceRate}>No client hosting fee</span><span className={styles.choiceSecondary}>Clients keep their own registers and choose what to share.</span></Choice>
          <Choice icon="clients" selected={customers === 'customers'} onClick={() => setCustomers('customers')} title="Yes, host client registers"><span className={styles.choiceRate}>From <span className={styles.rate}>{clientRate} per client/{yearly ? 'year' : 'month'}</span> extra</span><span className={styles.choiceSecondary}>Your business manages the register. Clients don’t get a separate login.</span></Choice>
        </div>
        <div className={styles.clientAssurance}><PricingIcon name="shield" /><p><strong>Your clients stay yours.</strong> atASSET works through your business.</p><button type="button" onClick={() => openDetail('funding')}>View client hosting rates</button></div>
      </>}

      {!detail && dealer && step === 7 && <div className={styles.assetChoices} role="group" aria-label="atASSET assistance">
        {([
          ['none', 'No help needed', 'stock', 'No assistance fee', 'Your team handles setup and records.'],
          ['setup', 'Help getting set up', 'setup', 'From R250/hour', 'Upload help or a custom setup quote.'],
          ['admin', 'Monthly admin help', 'admin', `From ${money(adminPlans[0].price)}/month`, 'Up to 2 hours of agreed admin work.'],
          ['both', 'Setup and monthly help', 'support', 'Choose both services', 'Build your setup and admin package.'],
        ] as const).map(([value, title, icon, price, copy]) => <Choice key={value} icon={icon} selected={help === value} title={title} onClick={() => {
          setHelp(value);
          if (value === 'none' || value === 'admin') setSetup('self');
          else if (setup === 'self') setSetup(null);
          if (value === 'none' || value === 'setup') setAdmin('self');
          else if (admin === 'self') setAdmin(null);
        }}><span className={styles.choiceRate}>{price}</span><span className={styles.choiceSecondary}>{copy}</span></Choice>)}
      </div>}
      {!detail && dealer && step === 8 && <div className={`${styles.choices} ${styles.dealerChoices}`} role="group" aria-label="Setup assistance">
        <Choice icon="workspace" selected={setup === 'assisted'} onClick={() => setSetup('assisted')} title="Upload our records"><span className={styles.choiceRate}>R250/hour <span className={styles.rateQualifier}>· remote help</span></span><span className={styles.choiceSecondary}>We upload the details and photos you supply.</span></Choice>
        <Choice icon="setup" selected={setup === 'custom'} onClick={() => setSetup('custom')} title="Other setup help"><span className={styles.choiceRate}>Quoted upfront</span><span className={styles.choiceSecondary}>We agree the work and cost before starting.</span></Choice>
      </div>}

      {!detail && dealer && step === 3 && <div className={styles.review}>
        {standardBusiness ? <div className={styles.standardBusiness} data-standard-business>
          <div className={packageStyles.embedded}>
            <div className={styles.bandHeader}>
              <strong>Staff access and unlimited actions</strong>
              <button type="button" className={styles.restart} onClick={() => onCompare?.(yearly)}>Compare with Free</button>
            </div>
            {business.monthly || business.annual ? <>
              <Branches count={business.monthly && business.annual ? 2 : 1}/>
              <PeriodCards audience="business" item={business} selected={yearly ? business.annual : business.monthly}
                onSelect={offer => setYearly(offer.interval === 'annual')} />
            </> : <p>Contact us for current pricing.</p>}
          </div>
          <p className={styles.included}>Choose what each staff member can access. Manage shared assets, stock and adverts together.</p>
          <div className={styles.extraServices}>
            <div>
              <strong>Need help or client hosting?</strong>
              <p>Setup, monthly admin and client hosting cost extra.</p>
            </div>
            {(business.monthly || business.annual) && <button type="button" className={styles.secondary} onClick={() => move(firstStep)}>Add optional services</button>}
          </div>
        </div> : <>
        <div className={styles.reviewTotal}>
          <div aria-live="polite">
            <p className={styles.label}>{adminPlan && !yearly ? 'Subscription + admin' : 'Paid Business subscription'}</p>
            <p className={styles.price} data-dealer-package-price>{money(packagePrice ?? 0)}<span>/{yearly ? 'year' : 'month'}</span></p>
            {adminPlan && yearly && <p className={styles.annualAdmin} data-recurring-admin>+ {money(adminPlan.price)}/month admin</p>}
            {adminPlan && !yearly && <p className={styles.totalCaption}>{money(dealerPlan.monthly)}/month subscription + {money(adminPlan.price)}/month admin</p>}
            {admin === 'custom' && <p className={styles.totalCaption}>+ Custom admin retainer, quoted separately.</p>}
            {customers === 'customers' && <p className={styles.totalCaption}>Client hosting is additional. We confirm the cost per client.</p>}

          </div>
          <div className={styles.reviewBilling}>{billing}{dealerSaving > 0 && <p className={styles.yearlySaving}><strong>Save {money(dealerSaving)}/year</strong><span>on yearly hosting</span></p>}</div>
        </div>
        <div className={styles.reviewRows}>
          <div className={styles.reviewRow}><div><span className={styles.rowLabel}>Once-off setup</span><strong>{setupLabel}</strong></div><span>{setup === 'self' ? 'No setup fee' : setup === 'assisted' ? 'R250/hour · once-off' : setup === 'visit' ? 'R450/hour + R7.50/km' : 'Separate quote'}</span><button type="button" aria-label="Change setup" onClick={() => edit(7)}>Edit</button></div>
          <div className={styles.reviewRow}><div><span className={styles.rowLabel}>Client registers</span><strong>{customers === 'customers' ? 'Hosted by our business' : 'Shared records or our own stock'}</strong></div><span>{customers === 'customers' ? `From ${clientRate}/client/${yearly ? 'year' : 'month'}` : 'No client hosting fee'}</span><button type="button" aria-label="Change customer registers" onClick={() => edit(6)}>Edit</button></div>
          <div className={styles.reviewRow}><div><span className={styles.rowLabel}>Admin help</span><strong>{adminLabel}</strong></div><span>{adminPlan ? `${money(adminPlan.price)}/month` : admin === 'self' ? 'No admin fee' : 'Custom quote'}</span><button type="button" aria-label="Change help" onClick={() => edit(7)}>Edit</button></div>
        </div>
        <div className={styles.detailLinks}>
          {customers === 'customers' && <button type="button" onClick={() => openDetail('funding')}>Client hosting rates</button>}
          {setup !== 'self' && <button type="button" onClick={() => openDetail('setup')}>View setup details</button>}
          {admin !== 'self' && <button type="button" onClick={() => openDetail('admin')}>View admin details</button>}
          <button type="button" className={styles.restart} onClick={restart}>Start again</button>
        </div>
        <div className={styles.summaryFooter}><p>Prices in rand · No VAT added · Optional services are confirmed separately.</p></div>
        </>}
      </div>}

      {!detail && !dealer && step === 3 && <div className={styles.review}>
        <div className={packageStyles.embedded}>
          <div className={styles.bandHeader}>
            <strong>{band?.name ?? 'Enterprise'} · {band?.range ?? '301+'} active assets</strong>
            <button type="button" className={styles.restart} onClick={() => move(0)}>Change asset range</button>
          </div>
          <OwnerPeriods item={band} selected={ownerRate} onSelect={offer => setYearly(offer.interval === 'annual')}/>
        </div>
        {!hasExtras && <p className={styles.included}>Upload your own assets and create unlimited registers within your asset limit.</p>}
        {hasExtras && <div className={styles.reviewRows} aria-label="Optional services">
          {setup !== 'self' && <div className={styles.reviewRow}><div><span className={styles.rowLabel}>Once-off assistance</span><strong>{setupLabel}</strong></div><span>{setup === 'assisted' ? 'R250/hour' : setup === 'visit' ? 'R450/hour + R7.50/km' : 'Separate quote'}</span><button type="button" onClick={() => setSetup('self')}>Remove</button></div>}
          {admin !== 'self' && <div className={styles.reviewRow}><div><span className={styles.rowLabel}>Monthly admin</span><strong>{adminLabel}</strong></div><span>{adminPlan ? `${money(adminPlan.price)}/month` : 'Separate quote'}</span><button type="button" onClick={() => setAdmin('self')}>Remove</button></div>}
          {adminPlan && packagePrice !== null && <p className={styles.packageTotal} aria-live="polite">
            <span>Subscription + admin</span>
            <span data-owner-package-price>{money(packagePrice)}/{yearly ? 'year' : 'month'}</span>
            {yearly && <span data-recurring-admin>+ {money(adminPlan.price)}/month admin</span>}
          </p>}
        </div>}
        <div className={styles.optionalHelp} aria-label="Optional help and pricing details">
          <button type="button" onClick={() => edit(5)}>{setup === 'self' ? 'Need help uploading?' : 'Change setup help'}</button>
          <button type="button" onClick={() => edit(4)}>{admin === 'self' ? 'Need monthly admin help?' : 'Change admin help'}</button>
          <button type="button" onClick={() => openDetail('billing')}>What’s included?</button>
        </div>
      </div>}

      {showingFees && <ServiceFees />}
      {detail && !showingFees && <div className={styles.detailPage}>
        {detail === 'billing' && <><dl className={styles.billingNotes}>
          <div><dt>Your tools</dt><dd>Asset records, documents, costs, fuel, maintenance, sharing and reports. Self-service uploads are free.</dd></div>
          <div><dt>Your asset limit</dt><dd>Only active assets count. Sold and archived assets are excluded.</dd></div>
          <div><dt>Account billing</dt><dd>Hosting is billed to your Owner account’s email. Prices are in rand. atASSET is not VAT registered; no VAT is added.</dd></div>
          <div><dt>Optional services</dt><dd>Extra costs are confirmed before work starts.</dd></div>
          <div><dt>No commitment yet</dt><dd>No payment or booking is made here.</dd></div>
        </dl>
        <button type="button" className={styles.restart} onClick={() => openDetail('fees')}>Services &amp; success fees</button></>}
        {detail === 'funding' && <DealerDetails topic="funding" />}
        {detail === 'setup' && <>
          <p>Upload your own details, photos and documents for free. Hosting fees still apply.</p>
          <dl className={styles.dealerRates}>
            <div><dt>Remote / WhatsApp help</dt><dd>R250/hour</dd></div>
            <div><dt>On-site asset recording</dt><dd>R450/hour</dd></div>
            <div><dt>Return travel</dt><dd>R7.50/km</dd></div>
          </dl>
          <p>Remote help has a 15-minute minimum, then R62.50 per 15 minutes. On-site recording has a one-hour minimum, then 15-minute increments; routine office uploading and checking are included.</p>
          <p>Travel is charged once per visit. Longer trips, formal inspections and professional valuations are quoted separately. The same assistance rates apply to owners and businesses.</p>
        </>}
        {detail === 'admin' && <>
          <p>We capture supplied records, organise documents and keep {dealer ? 'your agreed records' : 'your asset register'} up to date.</p>
          <dl className={styles.dealerRates}>{admin === 'self' || admin === null ? adminPlans.map(item => <div key={item.hours}><dt>Up to {item.hours} hours / month</dt><dd>{money(item.price)}/month</dd></div>) : <><div><dt>Your monthly help</dt><dd>{adminLabel}</dd></div><div><dt>Monthly fee</dt><dd>{adminPlan ? money(adminPlan.price) : 'Custom quote'}</dd></div></>}<div><dt>Once-off remote help</dt><dd>R250/hour</dd></div></dl>
          {dealer && <p>We agree which records the work covers before starting. Your business authorises work on its client registers. Admin help covers the agreed scope and hours.</p>}
          <p>Hours expire monthly and do not roll over. If you need more capacity, we agree a higher retainer before extra work starts. No automatic hourly overages. Admin stays monthly when hosting is yearly.</p><p>Travel, formal inspections and professional valuation research are excluded.</p>
        </>}
      </div>}
      </div>
      {step === 0 && !detail ? <nav className={styles.navigation} aria-label="Pricing assistance">
        <ContactButton inline topic="the Owner subscription" />
        {trial && <div className={styles.trial}>{trial}</div>}
      </nav> : <div className={styles.navigation}>
        <ContactButton inline key={detail ?? step} plan={contactPlan}
          topic={detail ? detailTitles[detail] : supportTopics[step]}
          label={!detail && step === 3 && enquiryOnly ? (customQuote ? 'Request a quote' : 'Discuss my package') : undefined} />
        {detail ? <button type="button" className={styles.secondary} onClick={() => showingFees && !dealer ? openDetail('billing') : move(detailReturn)}>{showingFees && !dealer ? 'Back' : detailReturn === 3 ? 'Back to package' : 'Back to choices'}</button> : <>
        {showBack ? <button type="button" className={styles.secondary} onClick={goBack}>{editing && !dealer ? 'Back to package' : 'Back'}</button> :
          step !== 3 && <span className={styles.note}>{editing ? 'Adjust your choice, then update.' : ready ? 'Your base plan is selected.' : 'Choose your asset range.'}</span>}
        {step !== 3 ? <button type="button" className={styles.primary} disabled={!ready} onClick={() => { const next = editing && !dealer ? 3 : nextStep(); if (next === 3) setEditing(false); move(next); }}>{(editing && !dealer) || nextStep() === 3 ? editing ? 'Update package' : 'See my package' : 'Continue'} </button> :
          <div className={styles.finalActions}>
            {standardBusiness && <button type="button" className={styles.restart} onClick={() => openDetail('fees')}>Services &amp; fees</button>}
            {!dealer && hasExtras && <button type="button" className={styles.restart} onClick={restart}>Start again</button>}
            {trial}
            {!enquiryOnly && <Link href={withEstimate(`/auth?accountType=${audience}&offer=${offerKey}#signup`)} onClick={rememberPackage} className={styles.primary}>
              {dealer ? 'Start Paid Business' : 'Start paid plan'}
            </Link>}
          </div>}
        </>}
      </div>}
    </div>
  </section>;
}
