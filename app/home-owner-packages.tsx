'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { adminRetainers, ownerPackageOptions, rand } from '../lib/hosting-pricing';
import PricingIcon from './pricing/pricing-icon';
import PricingModal from './pricing/pricing-modal';
import styles from './home-owner-packages.module.css';

type Props = {
  plan: number | null;
  onSelect: (index: number) => void;
  signedIn: boolean;
};
type Package = ReturnType<typeof ownerPackageOptions>[number];
type Pricing = { packages: Package[]; trialDays: number };
type Help = 'setup' | 'admin';

const helpTitles = { setup: 'Help with setup', admin: 'Monthly admin help' };
const trialUrl = '/auth?accountType=owner&offer=free#signup';

function Arrow() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <path d="M2 12h19m-8-8 8 8-8 8" />
  </svg>;
}

// Each layer is drawn back to front so the grid stays on the right face.
function Cubes({ index }: { index: number }) {
  const id = useId();
  const layers = [[1], [2], [2, 1], [3, 2, 1]][index];
  const zoom = [1.85, 1.3, 1.1, .78][index];
  return <svg className={styles.cubes} viewBox="0 0 184 124" aria-hidden="true">
    <defs>
      <linearGradient id={id + 'lid'} x2="1" y2=".5">
        <stop stopColor="#edfff8"/><stop offset=".56" stopColor="#90eab6"/><stop offset="1" stopColor="#059b53"/>
      </linearGradient>
      <linearGradient id={id + 'side'} x1=".9" y1="0" x2=".4" y2="1">
        <stop stopColor="#008c53"/><stop offset="1" stopColor="#003c2b"/>
      </linearGradient>
      <linearGradient id={id + 'front'} x1="0" y1="0" x2=".6" y2="1">
        <stop stopColor="#3cd87b"/><stop offset="1" stopColor="#006141"/>
      </linearGradient>
      <g id={id + 'cube'} strokeLinejoin="round" stroke="#007046">
        <path fill={`url(#${id}front)`} d="M0 0 -20 -10.7V-33.5L0 -22.8Z"/>
        <path fill={`url(#${id}side)`} d="M0 0 20 -10.7V-33.5L0 -22.8Z"/>
        <path fill={`url(#${id}lid)`} d="M0 -22.8 -20 -33.5 0 -44.2 20 -33.5Z"/>
        <path fill="none" stroke="#e8fff0" d="M-19.7 -33.5 0 -22.8 19.7 -33.5M0 -22.8V-.6"/>
        <path fill="none" stroke="#affece" opacity=".42" strokeWidth=".45" d="M4 -2.14v-22.8M8 -4.28v-22.8M12 -6.42v-22.8M16 -8.56v-22.8M0 -4.56l20 -10.7M0 -9.12l20 -10.7M0 -13.68l20 -10.7M0 -18.24l20 -10.7"/>
      </g>
    </defs>
    <g transform={`translate(92,${[99, 105, 109, 112][index]}) scale(${zoom})`}>
      {layers.map((width, level) => Array.from({ length: width * width }, (_, n) => {
        const x = n % width;
        const y = Math.floor(n / width);
        return <use key={n} href={'#' + id + 'cube'} x={(x - y) * 22.5}
          y={(x + y - width * 2 + 2) * 12 - level * 37.5} />;
      }))}
    </g>
  </svg>;
}

function Branches({ count }: { count: 1 | 2 | 4 }) {
  const points = count === 4 ? [185, 575, 965, 1355] : count === 2 ? [252, 788] : [520];
  const line = count === 4
    ? 'M770 10V43M185 86V65Q185 43 207 43H1333Q1355 43 1355 65V86M575 86V43M965 86V43'
    : count === 2 ? 'M520 10V41M252 86V62Q252 41 273 41H767Q788 41 788 62V86' : 'M520 10V86';
  return <svg className={styles.branches} aria-hidden="true" fill="currentColor"
    viewBox={count === 4 ? '0 0 1540 86' : '0 0 1040 86'}>
    <path stroke="currentColor" strokeWidth="3.8" fill="none" d={line}/>
    <circle cx="50%" cy="10" r="8"/>
    {points.map(x => <circle key={x} cx={x} cy={86} r="8"/>)}
  </svg>;
}

function Ranges({ packages, trialDays, signedIn, onSelect }: Pricing & Pick<Props, 'signedIn' | 'onSelect'>) {
  return <>
    <h2>How many assets do you manage?</h2>
    <p>The same powerful tools, with pricing based on your number of active assets.</p>
    <Branches count={4}/>
    <div className={styles.ranges} role="group" aria-label="Number of active assets">
      {[...packages, null].map((item, index) => {
        const rate = item?.monthly ?? item?.annual;
        return <button key={index} className={styles.card} type="button" data-owner-range={index} onClick={() => onSelect(index)}>
          <Cubes index={index}/>
          <strong className={styles.range}>{item?.range ?? '301+'} assets</strong>
          {rate ? <>
            <span className={styles.price}><b>{rand(rate.amountCents)}</b> / {item?.monthly ? 'month' : 'year'}</span>
            {item?.monthly && item.annual && <span>or <strong>{rand(item.annual.amountCents)}</strong> / year</span>}
          </> : <>
            <strong className={styles.quote}>{item ? 'Contact us' : 'Custom quote'}</strong>
            <span>{item ? 'Ask about availability' : 'Tailored to your asset count'}</span>
          </>}
          <Arrow/>
        </button>;
      })}
    </div>
    {!signedIn && <>
      <div className={styles.actions}>
        <Link className={styles.primary} href={trialUrl} data-owner-trial>Start your {trialDays}-day free trial <Arrow/></Link>
      </div>
      <p className={styles.note}>No need to choose a package first.</p>
    </>}
  </>;
}

function OptionalSupport() {
  const [detail, setDetail] = useState<Help | null>(null);
  return <>
    <div className={styles.support}>
      <span>Optional support</span>
      {(['setup', 'admin'] as const).map(topic => <button key={topic} type="button" data-owner-help={topic}
        aria-haspopup="dialog" onClick={() => setDetail(topic)}>
        {topic === 'admin' ? <PricingIcon name="admin"/> :
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 16V3m-5 5 5-5 5 5"/>
          </svg>}
        {helpTitles[topic]}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>)}
    </div>
    {detail && <PricingModal open compact title={helpTitles[detail]} closeLabel="Close optional support" onClose={() => setDetail(null)}>
      <div className={styles.details}>
        {detail === 'setup' ? <>
          <p>Upload asset details, photos and documents yourself at no extra cost, or ask for help getting started.</p>
          <dl>
            <div><dt>Remote help</dt><dd>R250 / hour</dd></div>
            <div><dt>On-site recording</dt><dd>R450 / hour</dd></div>
            <div><dt>Return travel</dt><dd>R7.50 / km</dd></div>
          </dl>
          <p>The minimum charge is 15 minutes for remote help and one hour for an on-site visit.</p>
        </> : <>
          <p>We can capture records, organise documents and keep your register up to date.</p>
          <dl>{adminRetainers.map(plan =>
            <div key={plan.hours}><dt>Up to {plan.hours} hours</dt><dd>{rand(plan.cents)} / month</dd></div>)}</dl>
          <p>Hours reset each month. For more than 10 hours, ask for a custom quote.</p>
        </>}
        <Link className={styles.primary} href="/contact-us">Contact atASSET <Arrow/></Link>
      </div>
    </PricingModal>}
  </>;
}

function Review({ item, signedIn, trialDays }: { item?: Package; signedIn: boolean; trialDays: number }) {
  // Keep the choice on this history entry so Back from signup restores it.
  // A fresh package visit still defaults to monthly when available.
  const [annual, setAnnual] = useState(() => !item?.monthly || (
    !!item.annual && typeof window !== 'undefined' && window.history.state?.ownerAnnual === true
  ));
  function selectPeriod(yearly: boolean) {
    window.history.replaceState({ ...window.history.state, ownerAnnual: yearly }, '');
    setAnnual(yearly);
  }
  const selected = annual ? item?.annual : item?.monthly;
  const signup = !signedIn && selected?.key;
  const both = item?.monthly && item.annual;
  return <>
    <h2>{item?.name ?? 'Enterprise'} <span>· {item?.range ?? '301+'} active assets</span></h2>
    <p>Unlimited registers and self-service uploads included.</p>
    <Branches count={both ? 2 : 1}/>
    {item && selected ? <div role="group" aria-label="Owner billing period" className={styles.periods}>
      {[item.monthly, item.annual].map(offer => {
        if (!offer) return null;
        const yearly = offer.interval === 'annual';
        const checked = offer === selected;
        return <button type="button" key={offer.key} className={styles.card} data-owner-period={offer.interval}
          aria-pressed={checked} onClick={() => selectPeriod(yearly)}>
          <span className={styles.check}>{checked && <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.7">
            <path d="m5 12 4 4 10-10"/>
          </svg>}</span>
          <strong className={styles.range}>{yearly ? 'Yearly' : 'Monthly'}</strong>
          <span className={styles.price}><b>{rand(offer.amountCents)}</b> / {yearly ? 'year' : 'month'}</span>
          {!yearly && <span>{rand(offer.amountCents * 12)} over 12 months</span>}
          {yearly && item.saving > 0 && <strong className={styles.saving}>Save {rand(item.saving)} a year</strong>}
        </button>;
      })}
    </div> : <div className={styles.enterprise}>
      <Cubes index={3}/>
      <div>
        <h3>{item ? 'Contact us for pricing' : 'Get a custom quote'}</h3>
        <p>Tell us how many assets you manage and what support you need, if any.</p>
      </div>
    </div>}
    <OptionalSupport/>
    <div className={styles.actions}>
      {signedIn ? <Link className={styles.secondary} href="/account">Go to my account</Link> :
        <Link className={styles.secondary} href={trialUrl} data-owner-trial>Start a {trialDays}-day free trial</Link>}
      {signup ? <Link className={styles.primary} href={`/auth?accountType=owner&offer=${signup}#signup`} data-owner-signup>
        Continue to sign up <Arrow/>
      </Link> : <Link className={styles.primary} href="/contact-us" data-owner-quote>
        {selected ? 'Discuss my package' : 'Request a quote'} <Arrow/>
      </Link>}
    </div>
    <p className={styles.note}>{selected ? 'No payment is taken on this page.' : 'We’ll confirm pricing with you before you commit.'}</p>
  </>;
}

export default function HomeOwnerPackages({ plan, onSelect, signedIn }: Props) {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/billing/plans', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const trialDays = data.terms?.trial_days;
        if (!Array.isArray(data.plans) || !Number.isSafeInteger(trialDays) || trialDays < 1) throw new Error();
        if (!controller.signal.aborted) setPricing({ packages: ownerPackageOptions(data.plans), trialDays });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return <section className={plan === null ? styles.packages : styles.review} aria-labelledby="owner-package-title">
    <h1 tabIndex={-1} id="owner-package-title">{plan === null ? 'Owner Packages' : 'Your Owner Package'}</h1>
    {error ? <>
      <p role="alert">We couldn’t load the latest owner prices. Please try again or contact us.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => { setError(false); setAttempt(n => n + 1); }}>Try again</button>
        <Link className={styles.secondary} href="/contact-us">Contact atASSET</Link>
      </div>
    </> : !pricing ? <p role="status">Loading owner packages…</p> : plan === null ?
      <Ranges {...pricing} signedIn={signedIn} onSelect={onSelect}/> :
      <Review key={plan} item={pricing.packages[plan]} trialDays={pricing.trialDays} signedIn={signedIn}/>}
  </section>;
}
