'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import ContactButton, { ownerContactPlan } from '../contact-us/contact-button';
import type { BillingPlan } from '../../lib/billing-shared';
import { ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import { estimateCode, type PackageEstimate } from '../../lib/subscription-estimate';
import { OwnerRanges, trialUrl } from './owner-package-cards';
import { OwnerOptions, Channels, adminOption, uploadOptions, type Channel, type Panel } from './owner-options';
import styles from '../home-owner-packages.module.css';

type Props = {
  offers: BillingPlan[];
  plan: number | null;
  onSelect: (index: number, code: string) => void;
  resume: PackageEstimate | null;
  onChange: (code: string) => void;
  signedIn: boolean;
  trialDays?: number;
  billingHeld?: boolean;
  standalone?: boolean;
};

function Selector({ label, value, panel, onOpen, children }: {
  label: string; value: string; panel: Panel; onOpen: (panel: Panel) => void; children: ReactNode;
}) {
  return <div className={styles.row}>
    <strong>{label}</strong>
    <button type="button" className={styles.select} data-owner-help={panel} aria-label={label + ', ' + value}
      aria-haspopup="dialog" onClick={() => onOpen(panel)}>
      {value}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m3 7 7 7 7-7" stroke="currentColor" fill="none" strokeWidth="2"/></svg>
    </button>
    <span>{children}</span>
  </div>;
}

function Price({ cents, annual = false }: { cents: number; annual?: boolean }) {
  return <><b>{rand(cents)}</b> / {annual ? 'year' : 'month'}</>;
}

export default function OwnerPackages({ offers, plan, onSelect, resume, onChange, signedIn, trialDays, billingHeld, standalone = false }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [channel, setChannel] = useState<Channel>('WhatsApp');
  const [count, setCount] = useState('');
  // Home maps document scroll distance to the current story step. Resetting
  // that distance would navigate back to the first Owner slide after loading.
  // Move focus before a visitor can open the new package's contact options.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (standalone) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [plan, standalone]);

  const packages = ownerPackageOptions(offers);
  const trial = !signedIn && trialDays !== undefined && trialDays > 0;
  if (plan === null) return <section className={styles.packages} aria-labelledby="owner-package-title">
    <h1 tabIndex={-1} ref={heading} id="owner-package-title">Owner Packages</h1>
    <h2>Select your asset range to explore your package.</h2>
    <p>Count active assets across all registers. Exclude sold and archived assets.</p>
    <OwnerRanges publicPage packages={packages} onSelect={index => {
      // Changing range keeps the requested services, but must use the new range's offer.
      const previous = resume?.audience === 'owner' ? resume : null;
      const band = packages[index];
      const annual = band?.annual && (!band.monthly || previous?.yearly);
      const key = band ? 'owner-band-' + (index + 1) + (annual ? '-annual' : '-monthly') : 'owner-enterprise';
      onSelect(index, estimateCode(key, previous?.setup ?? 'self', previous?.admin ?? 'self', false));
    }}/>
    <div className={styles.ownerActions}>
      <ContactButton inline topic="the Owner subscription" />
      {trial && <>
        <Link className={styles.primary} href={trialUrl} data-owner-trial>Start your {trialDays}-day free trial</Link>
        <p className={styles.note}>Choose your package later.</p>
      </>}
    </div>
  </section>;

  const item = packages[plan];
  const saved = resume?.audience === 'owner' && resume.band === plan ? resume : null;
  const rate = (saved?.yearly ? item?.annual : item?.monthly) ?? item?.monthly ?? item?.annual;
  const annual = rate?.interval === 'annual';
  const setup = saved?.setup ?? 'self';
  const admin = saved?.admin ?? 'self';
  const upload = uploadOptions[setup];
  const help = adminOption(admin);
  const title = 'Owner ' + (item?.name ?? 'Enterprise');
  const code = estimateCode(rate?.key ?? 'owner-enterprise', setup, admin, false);
  const contactPlan = ownerContactPlan(item, rate?.interval);
  const trialLink = trial && <Link className={styles.textLink} href={trialUrl} data-owner-trial>Try the software free for {trialDays} days</Link>;

  return <section className={styles.review} aria-labelledby="owner-package-title">
    <h1 tabIndex={-1} ref={heading} id="owner-package-title">{title}</h1>
    <div className={styles.intro}>
      {item ? item.range + ' active assets across unlimited registers.' : '301+ active assets · Custom quote.'}{' '}
      <button type="button" aria-haspopup="dialog" className={styles.textLink} onClick={() => setPanel('included')}>What’s included?</button>
    </div>
    {item && !rate ? <div className={styles.actions}>
      <ContactButton inline label="Contact us for pricing" plan={contactPlan} topic="pricing" />
    </div> : <form onSubmit={event => {
      event.preventDefault();
      if (!item) setPanel('quote');
    }}>
      <div className={styles.rows}>
        {rate ? <Selector panel="billing" label="Software" value={annual ? 'Yearly' : 'Monthly'} onOpen={setPanel}>
          <Price cents={rate.amountCents} annual={annual}/>
        </Selector> : <label className={styles.row}>
          <strong>Active assets</strong>
          <input type="number" aria-label="Exact number of active assets" inputMode="numeric" autoComplete="off"
            placeholder="301 or more" min={301} max={Number.MAX_SAFE_INTEGER} step={1} required
            value={count} onChange={event => setCount(event.target.value)}/>
          <span>Custom quote</span>
        </label>}
        <h2>Need help managing your assets?</h2>
        <Selector panel="setup" label="Asset uploading" value={upload.short} onOpen={setPanel}>
          {setup === 'self' ? 'No extra cost' : upload.rate}{upload.travel && <small>{upload.travel}</small>}
        </Selector>
        <Selector panel="admin" label="Monthly admin" value={help.title} onOpen={setPanel}>
          {help.cents ? <Price cents={help.cents}/> : help.price}
        </Selector>
        {rate && !annual && help.cents > 0 && <div className={styles.total} data-owner-total aria-live="polite">
          <strong>Monthly total once approved</strong>
          <span><Price cents={rate.amountCents + help.cents}/></span>
        </div>}
      </div>
      {rate ? <>
        {signedIn ? <div className={styles.ownerActions}>
          <ContactButton inline label="Discuss my package" plan={contactPlan} />
          <Link className={styles.secondary} href="/account">Go to my account</Link>
        </div> : <>
          <p className={styles.invoice} aria-live="polite">
            {billingHeld ? 'Billing is on hold. No invoice will be sent now.' : 'We’ll email your ' + rand(rate.amountCents) + ' software invoice.'}
            {admin === 'custom' ? <><br/>You can sign up now and approve the {setup !== 'self' && 'upload estimate and '}admin quote later.</> :
              (setup !== 'self' || admin !== 'self') && <><br/>{annual && help.cents > 0 && 'Admin stays monthly. '}You’ll approve any paid help separately.</>}
          </p>
          <div className={styles.ownerActions}>
            <ContactButton inline plan={contactPlan} />
            <Link className={styles.primary} href={'/auth?accountType=owner&offer=' + rate.key + '&estimate=' + encodeURIComponent(code) + '#signup'}
              data-owner-signup>Continue to sign up</Link>
            {trialLink}
          </div>
        </>}
      </> : <>
        <Channels label="How would you like to request your quote?" value={channel} onChange={setChannel}/>
        <p className={styles.invoice}>Review your message before sending.</p>
        <button type="submit" aria-haspopup="dialog" className={styles.primary} data-owner-quote>Preview {channel} request</button>
      </>}
    </form>}
    {!rate && trialLink}
    {panel && <OwnerOptions panel={panel} billingHeld={billingHeld} item={item} rate={rate} setup={setup} admin={admin} channel={channel} count={Number(count)}
      onClose={() => setPanel(null)} onApply={next => {
        onChange(estimateCode(next.rate?.key ?? 'owner-enterprise', next.setup, next.admin, false));
        setPanel(null);
      }}/>}
  </section>;
}
