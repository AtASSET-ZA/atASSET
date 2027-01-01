'use client';

import Link from 'next/link';
import { useLayoutEffect } from 'react';
import ContactButton, { ownerContactPlan } from './contact-us/contact-button';
import { OptionalSupport, PackageOffers, usePackagePeriod } from './home-package-options';
import { OwnerRanges, OwnerPeriods, trialUrl, type OwnerPackage } from './pricing/owner-package-cards';
import { ownerPackageOptions } from '../lib/hosting-pricing';
import styles from './home-owner-packages.module.css';

type Props = {
  plan: number | null;
  onSelect: (index: number) => void;
  signedIn: boolean;
};
type Pricing = { packages: OwnerPackage[]; trialDays: number };

function Ranges({ packages, trialDays, signedIn, onSelect }: Pricing & Pick<Props, 'signedIn' | 'onSelect'>) {
  return <>
    <h2>How many active assets do you manage?</h2>
    <p>Count active assets across all your registers. Leave out sold and archived assets.</p>
    <OwnerRanges packages={packages} onSelect={onSelect}/>
    <ContactButton topic="packages for Asset Owners"/>
    {!signedIn && <>
      <div className={styles.actions}>
        <Link className={styles.primary} href={trialUrl} data-owner-trial>Start your {trialDays}-day free trial</Link>
      </div>
      <p className={styles.note}>No need to choose a package first.</p>
    </>}
  </>;
}

function Review({ item, signedIn, trialDays }: { item?: OwnerPackage; signedIn: boolean; trialDays: number }) {
  // On Back from signup or Contact, history can restore a scroll offset
  // while prices load. Align the completed review once, then let the visitor
  // scroll freely, including when changing period or opening optional help.
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    return () => cancelAnimationFrame(frame);
  }, []);

  const { selected, onSelect } = usePackagePeriod('ownerAnnual', item);
  const plan = ownerContactPlan(item, selected?.interval);
  const signup = !signedIn && selected?.key;
  return <>
    <h2>{item?.name ?? 'Enterprise'} <span>· {item?.range ?? '301+'} active assets</span></h2>
    <p>Unlimited registers and self-service uploads included.</p>
    <OwnerPeriods item={item} selected={selected} onSelect={onSelect}/>
    <OptionalSupport plan={plan}/>
    <div className={styles.actions}>
      {signedIn ? <Link className={styles.secondary} href="/account">Go to my account</Link> :
        <Link className={styles.secondary} href={trialUrl} data-owner-trial>Start a {trialDays}-day free trial</Link>}
      {signup ? <Link className={styles.primary} href={`/auth?accountType=owner&offer=${signup}#signup`} data-owner-signup>
        Continue to sign up
      </Link> : <div data-owner-quote>
        <ContactButton inline label={selected ? 'Discuss my package' : 'Request a quote'} plan={plan}/>
      </div>}
    </div>
    <p className={styles.note}>{selected ? 'No payment is taken on this page.' : 'We’ll confirm pricing with you before you commit.'}</p>
    {signup && <ContactButton plan={plan}/>}
  </>;
}

export default function HomeOwnerPackages({ plan, onSelect, signedIn }: Props) {
  return <section className={plan === null ? styles.packages : styles.review} aria-labelledby="owner-package-title">
    <h1 tabIndex={-1} id="owner-package-title">{plan === null ? 'Owner Packages' : 'Your Owner Package'}</h1>
    <PackageOffers audience="owner">{(plans, trialDays) => {
      const packages = ownerPackageOptions(plans);
      return plan === null ?
        <Ranges packages={packages} trialDays={trialDays} signedIn={signedIn} onSelect={onSelect}/> :
        <Review key={plan} item={packages[plan]} trialDays={trialDays} signedIn={signedIn}/>;
    }}</PackageOffers>
  </section>;
}
