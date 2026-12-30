'use client';

import { useRef, useState } from 'react';
import { ownerPackageOptions, rand } from '../../../lib/hosting-pricing';
import type { BillingPlan } from '../../../lib/billing-shared';
import { OwnerRanges, OwnerPeriods } from '../../pricing/owner-package-cards';
import cards from '../../home-owner-packages.module.css';
import styles from './options.module.css';

export default function OwnerSubscriptionOptions({ offers, held, expired }: {
  offers: BillingPlan[];
  held: boolean;
  expired: boolean;
}) {
  const packages = ownerPackageOptions(offers);
  const [index, setIndex] = useState<number | null>(null);
  const [interval, setInterval] = useState<'annual' | 'monthly' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const item = index === null ? undefined : packages[index];
  const selected = interval ? item?.[interval] : undefined;

  function chooseRange(next: number | null) {
    setIndex(next);
    setInterval(null);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return <div className={styles.options}>
    <h2 ref={heading} tabIndex={-1}>{index === null ? 'How many assets do you manage?' :
      `${item?.name ?? 'Enterprise'} · ${item?.range ?? '301+'} active assets`}</h2>
    {index !== null && <button className={styles.change} type="button" onClick={() => chooseRange(null)}>Change asset range</button>}
    <div className={cards.embedded}>
      {index === null ? <OwnerRanges packages={packages} onSelect={chooseRange}/> :
        <OwnerPeriods item={item} selected={selected} onSelect={offer => setInterval(offer.interval === 'annual' ? 'annual' : 'monthly')}/>}
    </div>
    {index !== null && !item?.monthly && !item?.annual && <a href="/contact-us">Request a quote</a>}
    {selected && <div className={styles.confirmation}>
      <input type="hidden" name="offer" value={selected.key + ':' + selected.version}/>
      <input type="hidden" name="reviewedHold" value={held ? 'yes' : 'no'}/>
      <p>{held ? 'Billing is on hold. You can choose your plan now. No invoice or charge will be created.' :
        `Your first invoice is issued ${expired ? 'after you subscribe' : 'when the trial ends'}.`}</p>
      <label>Billing address<input name="address" required maxLength={400}/></label>
      <label key={`${selected.key}:${selected.version}:${held}`} className={styles.consent}>
        <input type="checkbox" required name="consent"/>
        {held ? 'I confirm this plan selection' : 'I accept this subscription price and invoice'} · {rand(selected.amountCents)} per {interval === 'annual' ? 'year' : 'month'}.
      </label>
      <button type="submit">{held ? 'Save plan selection' : 'Subscribe'}</button>
    </div>}
  </div>;
}
