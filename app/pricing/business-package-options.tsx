'use client';

import { useState } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import type { businessOffers } from '../../lib/hosting-pricing';
import { uploadRates, type Admin, type Setup } from '../../lib/subscription-estimate';
import { AdminChoices, Choice } from './owner-options';
import { PeriodCards } from './owner-package-cards';
import PricingIcon from './pricing-icon';
import PricingModal from './pricing-modal';
import ServiceFees from './service-fees';
import styles from '../home-owner-packages.module.css';
import css from './owner-options.module.css';

const headings = {
  billing: 'How often should we invoice you?',
  setup: 'How would you like to get set up?',
  admin: 'How much admin help do you need each month?',
  included: 'What’s included in Paid Business?',
  fees: 'Success fees & services',
};
export type BusinessPanel = keyof typeof headings;

const features = [
  ['link', 'Shared assets', 'Access and update client assets with permission.'],
  ['clients', 'Staff access', 'Control what each team member can view and update.'],
  ['workspace', 'Unlimited actions', 'Work without monthly action credit limits.'],
  ['stock', 'Stocklists and adverts', 'Manage stock and advertise on the Marketplace.'],
  ['admin', 'Reports and records', 'Maintain records and download reports.'],
] as const;

const options = [
  {
    id: 'self', icon: 'workspace', title: 'I’ll set it up myself', price: 'Included',
    description: 'Upload your own records, photos and documents.',
  },
  {
    id: 'assisted', icon: 'upload', title: 'I’ll send my records via WhatsApp', price: uploadRates.remote + ' / hour',
    description: 'We’ll upload and organise your records for you.',
  },
  {
    id: 'custom', icon: 'support', title: 'I need additional assistance', price: 'Custom quote',
    description: 'Tell us what you need and we’ll provide a quote.',
  },
] as const;

export function setupOption(setup: Setup) {
  return options.find(option => option.id === setup) ?? options[0];
}

type Selection = { rate: BillingPlan; setup: Setup; admin: Admin };
type Props = Omit<Selection, 'rate'> & {
  rate?: BillingPlan;
  item: ReturnType<typeof businessOffers>;
  panel: BusinessPanel;
  onClose: () => void;
  onApply: (selection: Selection) => void;
};

export default function BusinessOptions({ panel, item, onClose, onApply, ...initial }: Props) {
  const [choice, setChoice] = useState(initial);
  const { rate, setup, admin } = choice;
  const information = panel === 'included' || panel === 'fees';
  const action = panel === 'billing' ? (rate?.interval === 'annual' ? 'Use yearly billing' : 'Use monthly billing') : 'Use this option';

  return <PricingModal open title={headings[panel]} closeLabel="Close package options" onClose={onClose}>
    <div data-business-options={panel} className={css.options}>
      {panel === 'fees' && <ServiceFees/>}
      {panel === 'included' && features.map(([icon, name, description]) =>
        <div key={name} className={css.feature}>
          <PricingIcon name={icon}/><div><strong>{name}</strong>{description}</div>
        </div>)}
      {panel === 'billing' && <>
        <div className={styles.embedded}>
          <PeriodCards audience="business" item={item} selected={rate} onSelect={rate => setChoice({ ...choice, rate })}/>
        </div>
        <p className={css.note}>We’ll email your invoices. Optional admin is billed monthly.</p>
      </>}
      {panel === 'setup' && <div className={css.uploads} role="group" aria-label="Setup assistance">
        {options.map(option => <Choice key={option.id} active={setup === option.id} onClick={() => setChoice({ ...choice, setup: option.id })}>
          <PricingIcon name={option.icon}/>
          <span><strong>{option.title}</strong>{option.description}</span>
          <span className={css.cost}><strong>{option.price}</strong></span>
        </Choice>)}
      </div>}
      {panel === 'admin' && <>
        <p>Send us your documents and updates. We’ll keep your records up to date.</p>
        <AdminChoices selected={admin} onSelect={admin => setChoice({ ...choice, admin })}/>
      </>}
      <footer>
        <button type="button" className={information ? styles.primary : styles.textLink} onClick={onClose}>Back to package</button>
        {!information && <button type="button" data-business-apply className={styles.primary}
          disabled={!rate || panel === 'admin' && admin === 'self'}
          onClick={() => rate && onApply({ rate, setup, admin })}>{action}</button>}
      </footer>
    </div>
  </PricingModal>;
}
