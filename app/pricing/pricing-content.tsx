'use client';

import Link from 'next/link';
import { useId, useState, type CSSProperties } from 'react';
import { RoleArtwork } from '../home-artwork';
import { RoleBranches } from '../home-role-selector';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import PackageJourney from './owner-journey';
import PricingModal from './pricing-modal';
import PricingIcon from './pricing-icon';
import { businessHosting, ownerPackageOptions, rand } from '../../lib/hosting-pricing';
import type { BillingPlan } from '../../lib/billing-shared';
import type { PricingAudience } from '../../lib/subscription-options';

function AccountChoice({ title, price, period = 'month', caption, description, onClick }: {
  title: 'Owner' | 'Free Business' | 'Paid Business';
  price: string;
  period?: 'month' | 'year' | null;
  caption: string;
  description: [string, string];
  onClick: () => void;
}) {
  const owner = title === 'Owner';
  const id = useId();
  return (
    <button className={`${home.role} ${styles.accountCard}`} type="button"
      aria-haspopup="dialog" aria-labelledby={id + '-action'}
      aria-describedby={`${id}-description ${id}-price ${id}-caption`} onClick={onClick}>
      <RoleArtwork image={owner ? 'asset-owners' : 'dealers'} paired={title === 'Paid Business'} />
      <strong className={styles.accountTitle}>{title}</strong>
      <span id={id + '-description'} className={styles.accountDescription}><span>{description[0]}</span> <span>{description[1]}</span></span>
      <span id={id + '-price'} className={styles.priceLine} style={{ '--price-length': price.length } as CSSProperties}>
        {owner && period && <span>From </span>}
        <strong>{price}</strong>
        {period && <span> / {period}</span>}
      </span>
      <span id={id + '-caption'} className={styles.annualCaption}>{caption}</span>
      <span id={id + '-action'} className={styles.cardAction}>Explore {title}</span>
    </button>
  );
}

type PricingProps = {
  signedIn?: boolean;
  initialAudience?: PricingAudience | null;
  offers?: BillingPlan[];
  trialDays?: number;
  freeBusinessCredits?: number;
  referralCredits?: number;
};

export default function PricingContent({ signedIn = false, initialAudience = null, freeBusinessCredits, referralCredits, offers, trialDays }: PricingProps) {
  const [audience, setAudience] = useState<PricingAudience | null>(initialAudience);
  const [ownerTitle, setOwnerTitle] = useState('How many assets?');
  const publishedRate = (key: string, fallback: number) => offers?.find(p => p.key === key)?.amountCents ?? fallback;
  const firstBand = ownerPackageOptions(offers ?? [])[0];
  const firstRate = firstBand.monthly ?? firstBand.annual;
  const actionCredits = freeBusinessCredits === 1 ? 'action credit' : 'action credits';
  return <div className={`${home.home} ${styles.surface}`} data-subscriptions data-compact-phone-actions>
    <div className={`${home.explore} ${styles.shell}`}>
      <h1>Subscriptions</h1>
      <p>Which account is right for you?</p>
      <RoleBranches />
      <section className={`${home.roleGrid} ${styles.pricingChoices}`} aria-label="Choose your account">
        <AccountChoice
          title="Owner"
          price={firstRate ? rand(firstRate.amountCents) : 'Enquire'}
          period={firstRate ? firstBand.monthly ? 'month' : 'year' : null}
          caption={`${firstBand.monthly && firstBand.annual ? rand(firstBand.annual.amountCents) + ' / year · ' : ''}${firstBand.range} active assets`}
          description={['Know what you own, what it’s worth', 'and what it costs.']}
          onClick={() => setAudience('owner')}
        />
        <AccountChoice
          title="Free Business"
          price={rand(0)}
          caption={freeBusinessCredits === undefined ? 'Monthly action credits' : `${freeBusinessCredits} ${actionCredits} per month`}
          description={['Work with the assets', 'your clients share with you.']}
          onClick={() => setAudience('free-business')}
        />
        <AccountChoice
          title="Paid Business"
          price={rand(publishedRate('business-standard-monthly', businessHosting.monthly))}
          caption={`${rand(publishedRate('business-standard-annual', businessHosting.annually))} / year`}
          description={['Manage clients and stock with', 'your team, without credit limits.']}
          onClick={() => setAudience('business')}
        />
      </section>
    </div>
    <PricingModal owner open={audience === 'owner'} title={ownerTitle} onClose={() => setAudience(null)}><PackageJourney offers={offers} trialDays={trialDays} signedIn={signedIn} onTitleChange={setOwnerTitle} /></PricingModal>
    <PricingModal owner open={audience === 'business'} title={ownerTitle} onClose={() => setAudience(null)}><PackageJourney offers={offers} audience="business" signedIn={signedIn} onTitleChange={setOwnerTitle} /></PricingModal>
    <PricingModal open={audience === 'free-business'} title="Free Business" onClose={() => setAudience(null)}>
      <section className={styles.freeBusiness} data-free-business aria-label="Free Business access">
        <div className={styles.freeSummary}><span className={styles.accessIcon}><PricingIcon name="link" /></span><div><strong>{freeBusinessCredits} monthly {actionCredits}</strong><p>Check your balance in Account. Your allowance resets each month.</p></div><strong className={styles.freePrice}>{rand(0)}</strong></div>
        <dl className={styles.freeBenefits}>
          <div><dt>What uses a credit?</dt><dd>One action credit covers one completed action. Each time you open Manage, save an entry such as a note, cost or service record, or download a report, you use one credit.</dd></div>
          <div><dt>What stays free?</dt><dd>Viewing records, messaging via WhatsApp or email and sharing links use no credits.</dd></div>
          {referralCredits !== undefined && <div><dt>Invite an owner</dt><dd>Earn {referralCredits} extra {referralCredits === 1 ? 'credit' : 'credits'} when an invited owner verifies their email and adds their first asset.</dd></div>}
          <div><dt>Your workspace</dt><dd>Manage registers, stocklists and adverts. Update shared assets with your client’s permission.</dd></div>
        </dl>
        <p className={styles.freeUpgrade}>Choose Paid Business for staff access and unlimited actions.</p>
        <div className={styles.freeActions}><button type="button" onClick={() => setAudience('business')}>Compare Paid Business</button><Link className={styles.button} href={signedIn ? '/account' : '/auth?accountType=business&offer=free#signup'}>{signedIn ? 'Go to my account' : 'Create free account'}</Link></div>
      </section>
    </PricingModal>
  </div>;
}
