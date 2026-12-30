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

// The faces share a 30° isometric grid. Draw the far pieces of each layer first.
function Cubes({ index }: { index: number }) {
  const id = useId();
  const layers = [[1], [2], [2, 1], [3, 2, 1]][index];
  const zoom = [1.82, 1.27, 1.2, .87][index];
  return <svg className={styles.cubes} viewBox="0 0 184 124" aria-hidden="true">
    <defs>
      <radialGradient id={id + 'shadow'}>
        <stop stopColor="#003527" stopOpacity=".34"/><stop offset="1" stopColor="#006635" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id + 'lid'} x1=".04" y1=".7" x2=".96" y2=".25">
        <stop stopColor="#d2ffda"/><stop offset=".45" stopColor="#5ae897"/><stop offset="1" stopColor="#00a35e"/>
      </linearGradient>
      <linearGradient id={id + 'side'} x1=".75" y1="0" x2=".45" y2="1">
        <stop stopColor="#05a663"/><stop offset=".32" stopColor="#006f45"/>
        <stop offset=".86" stopColor="#003c2b"/><stop offset="1" stopColor="#00734a"/>
      </linearGradient>
      <linearGradient id={id + 'front'} x1=".1" y1="0" x2=".4" y2="1">
        <stop stopColor="#65f19d"/><stop offset=".23" stopColor="#11bb68"/>
        <stop offset=".86" stopColor="#006339"/><stop offset="1" stopColor="#04844b"/>
      </linearGradient>
      <g id={id + 'cube'} strokeLinejoin="round" strokeWidth=".7" stroke="#007046">
        <path fill={`url(#${id}front)`} d="M0 0 -20 -11.55V-34.65L0 -23.1Z"/>
        <path fill={`url(#${id}side)`} d="M0 0 20 -11.55V-34.65L0 -23.1Z"/>
        <path fill={`url(#${id}lid)`} d="M0 -23.1 -20 -34.65 0 -46.2 20 -34.65Z"/>
        <path fill="#effff5" opacity=".26" stroke="none" d="M-20 -34.65 0 -46.2 12 -39.27Q-2 -38 -9 -28.3Z"/>
        <path fill="#effff5" opacity=".14" stroke="none" d="M-20 -34.65 0 -23.1V-19Q-10 -24 -20 -21Z"/>
        <path fill="none" stroke="#9fffd7" opacity=".43" strokeWidth=".4" d="M4 -2.31v-23.1M8 -4.62v-23.1M12 -6.93v-23.1M16 -9.24v-23.1M0 -4.62l20 -11.55M0 -9.24l20 -11.55M0 -13.86l20 -11.55M0 -18.48l20 -11.55"/>
        <path fill="none" stroke="#e8fff0" strokeWidth=".9" d="M-20 -34.65 0 -23.1 20 -34.65M0 -23.1V-.4"/>
      </g>
    </defs>
    <ellipse cx="92" cy="99" rx={index === 0 ? 51 : 69} ry="16" fill={`url(#${id}shadow)`}/>
    <g transform={`translate(92,${[102, 108, 111, 114][index]}) scale(${zoom})`}>
      {layers.map((width, level) => <g key={level} className={styles.layer}>
        {Array.from({ length: width * width }, (_, n) => {
          const x = n % width;
          const y = Math.floor(n / width);
          return <use key={n} href={'#' + id + 'cube'} x={(x - y) * 22}
            y={(x + y - width * 2 + 2) * 12.7 - level * 37} />;
        })}
      </g>)}
    </g>
  </svg>;
}

function Branches({ count }: { count: 1 | 2 | 4 }) {
  const points = count === 4 ? [185, 575, 965, 1355] : count === 2 ? [252, 788] : [520];
  const centre = count === 4 ? 770 : 520;
  return <svg className={styles.branches} aria-hidden="true" fill="currentColor"
    viewBox={`0 0 ${centre * 2} 86`}>
    <g stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" fill="none">
      <path pathLength={1} d={`M${centre} 10V${count === 1 ? 86 : 43}`}/>
      {count > 1 && points.map((x, index) => {
        const outer = index === 0 || index === count - 1;
        const inset = x < centre ? 22 : -22;
        return <path key={x} className={outer ? styles.arm : styles.twig} pathLength={1}
          d={outer ? `M${centre} 43H${x + inset}Q${x} 43 ${x} 65V86` : `M${x} 43V86`}/>;
      })}
    </g>
    <circle cx={centre} cy="10" r="8"/>
    <g className={styles.nodes}>
      {points.map(x => <circle key={x} cx={x} cy={86} r="8"/>)}
    </g>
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
