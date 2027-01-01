'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import ContactButton, { ownerContactPlan } from '../contact-us/contact-button';
import type { BillingPlan } from '../../lib/billing-shared';
import { ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import { estimateCode, uploadRates, type PackageEstimate } from '../../lib/subscription-estimate';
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
  origin?: 'services' | 'explore';
};

export function Selector<T extends Panel | 'hosting'>({ label, value, panel, onOpen, onClear, children, business = false }: {
  label: string; value: string; panel: T; onOpen: (panel: T) => void; onClear?: () => void; children: ReactNode; business?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className={styles.row}>
    <strong>{label}</strong>
    <div className={styles.field}>
      <button ref={trigger} type="button" className={styles.select} aria-label={label + ', ' + value}
        data-owner-help={business ? undefined : panel} data-business-help={business ? panel : undefined}
        aria-haspopup={panel === 'hosting' ? undefined : 'dialog'} onClick={() => onOpen(panel)}>
        {value}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m3 7 7 7 7-7" stroke="currentColor" fill="none" strokeWidth="2"/></svg>
      </button>
      {onClear && <button type="button" className={styles.clear} data-owner-remove-admin={!business || undefined} data-business-remove-admin={business || undefined}
        aria-label="Remove monthly admin help" title="Remove monthly admin help"
        onClick={() => { onClear(); trigger.current?.focus({ preventScroll: true }); }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
      </button>}
    </div>
    <span>{children}</span>
  </div>;
}

export function Price({ cents, annual = false }: { cents: number; annual?: boolean }) {
  return <><b>{rand(cents)}</b> / {annual ? 'year' : 'month'}</>;
}

export function RecurringTotal({ rate, adminCents, business = false }: {
  rate: BillingPlan; adminCents: number; business?: boolean;
}) {
  if (!adminCents) return null;
  const annual = rate.interval === 'annual';
  return <div className={styles.total} data-owner-total={!business || undefined} data-business-total={business || undefined} aria-live="polite">
    <strong>{annual ? 'Recurring costs' : 'Monthly total'}</strong>
    <span>{annual ? <>
      <Price cents={rate.amountCents} annual/> + <Price cents={adminCents}/>
    </> : <Price cents={rate.amountCents + adminCents}/>}</span>
  </div>;
}

export default function OwnerPackages({ offers, plan, onSelect, resume, onChange, signedIn, trialDays, billingHeld, origin, standalone = false }: Props) {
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
  const context = origin ? '&from=' + origin : '';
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
    {trial && <div className={styles.ownerActions}>
      <Link className={styles.primary} href={trialUrl.replace('#signup', context + '#signup')} data-owner-trial>Start your {trialDays}-day free trial</Link>
      <p className={styles.note}>Choose your package later.</p>
    </div>}
    <ContactButton topic="the Owner subscription" />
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
          {annual && item.saving > 0 && <small className={styles.saving}>Save {rand(item.saving)} a year</small>}
        </Selector> : <label className={styles.row}>
          <strong>Active assets</strong>
          <input type="number" aria-label="Exact number of active assets" inputMode="numeric" autoComplete="off"
            placeholder="301 or more" min={301} max={Number.MAX_SAFE_INTEGER} step={1} required
            value={count} onChange={event => setCount(event.target.value)}/>
          <span>Custom quote</span>
        </label>}
        <Selector panel="setup" label="Need help uploading?" value={upload.short} onOpen={setPanel}>
          {setup === 'self' ? 'No extra cost' : setup === 'assisted' || setup === 'visit' ? <>
            <b>{setup === 'visit' ? uploadRates.visit : uploadRates.remote}</b> / hour
            <small>{upload.travel ?? 'One-off setup'}</small>
          </> : upload.rate}
        </Selector>
        <Selector panel="admin" label="Monthly admin" value={help.title} onOpen={setPanel}
          onClear={admin === 'self' ? undefined : () => onChange(estimateCode(rate?.key ?? 'owner-enterprise', setup, 'self', false))}>
          {help.cents ? <Price cents={help.cents}/> : help.price}
        </Selector>
        {rate && <RecurringTotal rate={rate} adminCents={help.cents}/>}
      </div>
      {rate ? <>
        {signedIn ? <div className={styles.actions}>
          <ContactButton inline label="Discuss my package" plan={contactPlan} />
          <Link className={styles.secondary} href="/account">Go to my account</Link>
        </div> : <div className={styles.ownerActions}>
          <Link className={styles.primary} href={'/auth?accountType=owner&offer=' + rate.key + context + '&estimate=' + encodeURIComponent(code) + '#signup'}
            data-owner-signup>Continue to sign up</Link>
        </div>}
      </> : <>
        <Channels label="How would you like to request your quote?" value={channel} onChange={setChannel}/>
        <p className={styles.invoice}>Review your message before sending.</p>
        <button type="submit" aria-haspopup="dialog" className={styles.primary} data-owner-quote>Preview {channel} request</button>
      </>}
    </form>}
    {rate && !signedIn && <ContactButton plan={contactPlan} />}
    {panel && <OwnerOptions panel={panel} billingHeld={billingHeld} item={item} rate={rate} setup={setup} admin={admin} channel={channel} count={Number(count)}
      onClose={() => setPanel(null)} onApply={next => {
        onChange(estimateCode(next.rate?.key ?? 'owner-enterprise', next.setup, next.admin, false));
        setPanel(null);
      }}/>}
  </section>;
}
