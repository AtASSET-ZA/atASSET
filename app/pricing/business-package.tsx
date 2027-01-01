'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import ContactButton, { businessContactPlan } from '../contact-us/contact-button';
import type { BillingPlan } from '../../lib/billing-shared';
import { businessOffers, ownerHosting, rand } from '../../lib/hosting-pricing';
import { estimateCode, uploadRates, type PackageEstimate } from '../../lib/subscription-estimate';
import { Price, RecurringTotal, Selector } from './owner-packages';
import { adminOption } from './owner-options';
import { Cubes } from './owner-package-cards';
import BusinessOptions, { setupOption, type BusinessPanel } from './business-package-options';
import styles from '../home-owner-packages.module.css';
import css from './business-package.module.css';

type Props = {
  offers: BillingPlan[];
  signedIn: boolean;
  initial: PackageEstimate | null;
  hosting: boolean;
  onHosting: (code: string) => void;
  onReturn: (code: string) => void;
  onChange: (code: string) => void;
  onCompare: () => void;
  signupHref: (code: string) => string;
  audience: string;
};

const ranges = [...ownerHosting.map(band => band.range), '301+'];

// The combined range is a request for a quote. A client's billed rate still
// depends on their own register, never on this combined count.
function HostingRanges({ initial, onApply }: { initial?: number; onApply: (range?: number) => void }) {
  const [selected, setSelected] = useState(initial);
  return <>
    <h2>How many active assets will you host across all your clients?</h2>
    <p>Exclude your own stock and assets clients share with you.</p>
    <div className={styles.ranges} role="group" aria-label="Active assets across all clients">
      {ranges.map((range, index) => {
        const band = index + 1;
        const active = selected === band;
        return <button type="button" className={styles.card} key={band} data-band={band} aria-pressed={active}
          onClick={() => setSelected(band)}>
          <span className={styles.check} aria-hidden="true">{active && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.7">
            <path d="m5 12 4 4 10-10"/>
          </svg>}</span>
          <Cubes index={index}/>
          <strong className={styles.range}>{range} assets</strong>
        </button>;
      })}
    </div>
    <p className={styles.note}>We’ll quote for hosting separately, based on each client’s active assets.</p>
    <div className={styles.ownerActions}>
      <button type="button" className={styles.primary} data-business-use-range disabled={!selected}
        onClick={() => onApply(selected)}>Use this range</button>
      <button type="button" className={styles.textLink} data-business-no-hosting onClick={() => onApply()}>I don’t need hosting</button>
    </div>
  </>;
}

export default function BusinessPackage({ offers, signedIn, initial, hosting, onHosting, onReturn, onChange,
  onCompare, signupHref, audience }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [panel, setPanel] = useState<BusinessPanel | null>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [hosting]);

  const item = businessOffers(offers);
  const saved = initial?.audience === 'business' ? initial : null;
  const rate = (saved?.yearly ? item.annual : item.monthly) ?? item.monthly ?? item.annual;
  const plan = businessContactPlan(rate?.interval);
  const annual = rate?.interval === 'annual';
  const setup = saved?.setup ?? 'self';
  const admin = saved?.admin ?? 'self';
  const help = adminOption(admin);
  const host = saved?.host ?? false;
  const range = saved?.hostRange;
  const hostLabel = range ? ranges[range - 1] + ' assets' : host ? 'Host client registers' : 'No hosting needed';
  const key = rate?.key;
  const code = key && estimateCode(key, setup, admin, host, range);

  if (hosting && key) return <section className={styles.packages + ' ' + css.hosting} data-business="hosting" aria-labelledby="business-package-title">
    <h1 ref={heading} id="business-package-title" tabIndex={-1}>Client register hosting</h1>
    <HostingRanges initial={range} onApply={next => onReturn(estimateCode(key, setup, admin, !!next, next))}/>
    <ContactButton plan={plan} audience={audience} topic="client hosting"/>
  </section>;

  return <section className={styles.review + ' ' + css.paid} data-business="paid" aria-labelledby="business-package-title">
    <h1 ref={heading} id="business-package-title" tabIndex={-1}>Paid Business</h1>
    <div className={styles.intro}>
      Staff access and unlimited actions.{' '}
      <button type="button" className={styles.textLink} data-business-help="included" aria-haspopup="dialog"
        onClick={() => setPanel('included')}>What’s included?</button>
    </div>
    {rate && key && code && <div className={styles.rows + ' ' + css.config}>
      <Selector business panel="billing" label="Software" value={annual ? 'Yearly' : 'Monthly'} onOpen={setPanel}>
        <Price cents={rate.amountCents} annual={annual}/>
        {annual && item.saving > 0 && <small className={styles.saving}>Save {rand(item.saving)} a year</small>}
      </Selector>
      <Selector business panel="setup" label="Setup assistance" value={setupOption(setup).title} onOpen={setPanel}>
        {setup === 'self' ? 'No extra cost' : setup === 'assisted' ? <>
          <b>{uploadRates.remote}</b> / hour<small>One-off setup</small>
        </> : 'Custom quote'}
      </Selector>
      <Selector business panel="admin" label="Monthly admin" value={help.title} onOpen={setPanel}
        onClear={admin === 'self' ? undefined : () => onChange(estimateCode(key, setup, 'self', host, range))}>
        {help.cents ? <Price cents={help.cents}/> : help.price}
      </Selector>
      <Selector business panel="hosting" label="Client register hosting" value={hostLabel} onOpen={() => onHosting(code)}>
        {host ? 'Separate quote' : 'No extra cost'}
      </Selector>
      <RecurringTotal rate={rate} adminCents={help.cents} business/>
    </div>}
    <div className={styles.ownerActions}>
      {code && !signedIn
        ? <Link className={styles.primary} href={signupHref(code)} data-business-signup>Continue to sign up</Link>
        : <div className={css.enquiry} data-business-quote>
          <ContactButton inline label="Discuss my package" plan={plan} audience={audience}/>
          {signedIn && <Link className={styles.secondary} href="/account">Go to my account</Link>}
        </div>}
      <div className={css.links}>
        <button type="button" className={styles.textLink} data-business-compare onClick={onCompare}>Compare with Free Business</button>
        <button type="button" className={styles.textLink} data-business-help="fees" aria-haspopup="dialog"
          onClick={() => setPanel('fees')}>Services &amp; fees</button>
      </div>
    </div>
    {code && !signedIn && <ContactButton plan={plan} audience={audience}/>}
    {panel && <BusinessOptions panel={panel} item={item} rate={rate} setup={setup} admin={admin}
      onClose={() => setPanel(null)} onApply={next => {
        if (next.rate.key) onChange(estimateCode(next.rate.key, next.setup, next.admin, host, range));
        setPanel(null);
      }}/>}
  </section>;
}
