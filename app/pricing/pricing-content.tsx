'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { RoleArtwork } from '../home-artwork';
import { ChoiceArrow, RoleBranches } from '../home-role-selector';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import PackageJourney from './owner-journey';
import PricingModal from './pricing-modal';
import ServiceFees from './service-fees';
import PricingIcon from './pricing-icon';
import { businessHosting, ownerHosting, ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import type { BillingPlan } from '../../lib/billing-shared';
import type { PricingAudience } from '../../lib/subscription-options';

function AccountChoice({ title, price, period = 'month', caption, description, features, note, onClick }: {
  title: 'Owner' | 'Free Business' | 'Paid Business';
  price: string;
  period?: 'month' | 'year' | null;
  caption: string;
  description: string;
  features: [string, string, string];
  note: ReactNode;
  onClick: () => void;
}) {
  const owner = title === 'Owner';
  return (
    <button className={`${home.role} ${styles.accountCard}`} type="button" aria-haspopup="dialog" onClick={onClick}>
      <RoleArtwork image={owner ? 'asset-owners' : 'dealers'} paired={title === 'Paid Business'} />
      <strong className={styles.accountTitle}>{title}</strong>
      <span className={styles.accountDescription}>{description}</span>
      <span className={styles.priceLine}>
        {owner && period && <span>From</span>}
        <strong>{price}</strong>
        {period && <span>/ {period}</span>}
      </span>
      <span className={styles.annualCaption}>{caption}</span>
      <span className={styles.planFeatures}>
        {features.map(feature => <span key={feature}><span aria-hidden="true">✓</span>{feature}</span>)}
      </span>
      <span className={styles.cardNote}>{note}</span>
      <span className={styles.cardAction}>Explore {title}<ChoiceArrow /></span>
    </button>
  );
}

export default function PricingContent({ signedIn = false, initialAudience = null, freeBusinessCredits,referralCredits,offers,trialDays=30 }: { offers?:BillingPlan[];trialDays?:number;signedIn?: boolean; initialAudience?: PricingAudience | null; referralCredits?:number; freeBusinessCredits?: number }) {
  const [audience, setAudience] = useState<PricingAudience | null>(initialAudience);
  const [feesOpen, setFeesOpen] = useState(false);
  const [feesTopic, setFeesTopic] = useState<'commission' | undefined>();
  const [ownerTitle, setOwnerTitle] = useState('How many assets?');
  const publishedRate=(key:string,fallback:number)=>offers?.find(p=>p.key===key)?.amountCents??fallback;
  const firstBand = ownerPackageOptions(offers ?? [])[0];
  const firstRate = firstBand.monthly ?? firstBand.annual;
  const creditsLabel = freeBusinessCredits === undefined ? 'Monthly action credits' : `${freeBusinessCredits} monthly action credits`;
  const showFees = (topic?: 'commission') => { setFeesTopic(topic); setFeesOpen(true); };
  return <div className={`${home.home} ${styles.surface}`} data-subscriptions>
    <div className={`${home.explore} ${styles.shell}`}>
      <h1>Subscriptions</h1>
      <p>Which account is right for you?</p>
      <RoleBranches />
      <section className={`${home.roleGrid} ${styles.pricingChoices}`} aria-label="Choose your account">
        <AccountChoice
          title="Owner"
          price={firstRate ? rand(firstRate.amountCents) : 'Enquire'}
          period={firstRate ? firstBand.monthly ? 'month' : 'year' : null}
          caption={`${firstBand.monthly && firstBand.annual ? rand(firstBand.annual.amountCents) + '/year · ' : ''}${firstBand.range} active assets`}
          description="Know what you own, what it’s worth and what it costs."
          features={['Track asset values and costs', 'Stay ahead of maintenance', 'Share assets and documents']}
          note={!signedIn && trialDays > 0 ? `${trialDays}-day free trial available` : 'Unlimited registers. Only active assets count.'}
          onClick={() => setAudience('owner')}
        />
        <AccountChoice
          title="Free Business"
          price="R0"
          caption={freeBusinessCredits === undefined ? creditsLabel : `${freeBusinessCredits} action credits per month`}
          description="Work with the assets your clients share."
          features={['Access shared asset details', 'Update records with permission', 'Respond to client enquiries']}
          note="Viewing, messaging and sharing are free"
          onClick={() => setAudience('free-business')}
        />
        <AccountChoice
          title="Paid Business"
          price={rand(publishedRate('business-standard-monthly', businessHosting.monthly))}
          caption={`${rand(publishedRate('business-standard-annual', businessHosting.annually))}/year`}
          description="Manage your clients, stock and team in one place."
          features={['No monthly credit limit', 'Set staff access and permissions', 'Host clients’ asset registers']}
          note={<>Optional hosting from <span className={styles.rate}>{rand(ownerHosting[0].monthly / 4)} per client/month.</span></>}
          onClick={() => setAudience('business')}
        />
      </section>
      <footer className={styles.closing}>
        <span>No VAT added.</span>
        <div className={styles.serviceActions}>
          <button type="button" aria-haspopup="dialog" onClick={() => showFees()}>Services &amp; success fees</button>
          <button type="button" aria-haspopup="dialog" onClick={() => showFees('commission')}>Partner earnings</button>
        </div>
        <span>Need help choosing? <Link href="/contact-us">Talk to atASSET <span aria-hidden="true">→</span></Link></span>
      </footer>
    </div>
    <PricingModal owner open={audience === 'owner'} title={ownerTitle} onClose={() => setAudience(null)}><PackageJourney offers={offers} trialDays={trialDays} signedIn={signedIn} onTitleChange={setOwnerTitle} /></PricingModal>
    <PricingModal owner open={audience === 'business'} title={ownerTitle} onClose={() => setAudience(null)}><PackageJourney offers={offers} audience="business" signedIn={signedIn} onTitleChange={setOwnerTitle} /></PricingModal>
    <PricingModal open={audience === 'free-business'} title="Free Business" onClose={() => setAudience(null)}>
      <section className={styles.freeBusiness} data-free-business aria-label="Free Business access">
        <div className={styles.freeSummary}><span className={styles.accessIcon}><PricingIcon name="link" /></span><div><strong>Shared assets. No subscription fee.</strong><p>Work with records your clients choose to share.</p></div><strong className={styles.freePrice}>R0</strong></div>
        <dl className={styles.freeBenefits}>
          <div><dt>Shared Assets</dt><dd>View client assets and enquiries. Manage, message and share where the sender’s permissions allow.</dd></div>
          <div><dt>{creditsLabel}</dt><dd>Opening Manage, downloading a report or saving an entry uses one credit each time. Viewing uses no credits. Sharing links is free. Check your balance in Account.</dd></div>
          <div><dt>Invite an owner</dt><dd>Earn {referralCredits ?? 50} extra credits when an invited owner verifies their email and adds their first asset.</dd></div>
          <div><dt>Business workspace</dt><dd>Manage registers, stocklists, your showroom and adverts from your personal workspace.</dd></div>
        </dl>
        <p className={styles.freeUpgrade}>Choose Paid Business for staff access and unlimited actions.</p>
        <div className={styles.freeActions}><button type="button" onClick={() => setAudience('business')}>Compare Paid Business</button><Link className={styles.button} href={signedIn ? '/account' : '/auth?accountType=business&offer=free#signup'}>{signedIn ? 'Go to my account' : 'Create free account'}</Link></div>
      </section>
    </PricingModal>
    <PricingModal open={feesOpen} title="Success fees & services" onClose={() => setFeesOpen(false)}><ServiceFees initialTopic={feesTopic} /></PricingModal>
  </div>;
}
