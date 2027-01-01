'use client';

import { useState, type ReactNode } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';
import { adminRetainers, rand } from '../../lib/hosting-pricing';
import { uploadRates, type Setup, type Admin } from '../../lib/subscription-estimate';
import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import { WHATSAPP_URL } from '../contact-us/contact-channels';
import { PeriodCards, type OwnerPackage } from './owner-package-cards';
import PricingIcon, { type PricingIconName } from './pricing-icon';
import PricingModal from './pricing-modal';
import styles from '../home-owner-packages.module.css';
import css from './owner-options.module.css';

export type Panel = 'billing' | 'setup' | 'admin' | 'included' | 'quote';
export type Channel = 'WhatsApp' | 'Email';
type Selection = { setup: Setup; admin: Admin; rate?: BillingPlan };
type OptionsProps = Selection & {
  panel: Panel; billingHeld?: boolean; item?: OwnerPackage; count: number; channel: Channel;
  onClose: () => void; onApply: (choice: Selection) => void;
};

const { remote: remoteRate, visit: visitRate, travel: travelRate } = uploadRates;
type Upload = { short: string; rate: string; travel?: string; request: string };
export const uploadOptions: Record<Setup, Upload> = {
  self: { short: 'I’ll upload my assets', rate: 'Included', request: 'I’ll upload the assets myself.' },
  assisted: {
    short: 'I’ll send my list via WhatsApp', rate: remoteRate + ' / hour',
    request: 'Please include a once-off estimate for remote uploading at ' + remoteRate + ' per hour.',
  },
  visit: {
    short: 'On-site visit', rate: visitRate + ' / hour', travel: '+ ' + travelRate + ' / km return travel',
    request: 'Please estimate an on-site visit at ' + visitRate + ' per hour plus ' + travelRate + ' per kilometre for the return trip.',
  },
  // Keep previously saved requests readable when opening an older Edit package link.
  inspection: { short: 'Inspection or valuation', rate: 'Separate quote', request: 'Please quote for an inspection or valuation.' },
  custom: { short: 'Custom upload', rate: 'Separate quote', request: 'Please quote for setup.' },
};
const uploads = [
  ['self', 'workspace', uploadOptions.self.short, 'Add assets one at a time or upload a list.'],
  ['assisted', 'upload', uploadOptions.assisted.short, 'We’ll add your assets and attach your photos.'],
  ['visit', 'visit', 'Arrange an on-site visit', 'We’ll photograph each asset and record its details.'],
] as const;
const features: [PricingIconName, string, string][] = [
  ['stock', 'Asset register', 'Upload your list and keep photos and documents with each asset.'],
  ['savings', 'Costs and fuel', 'Track expenses and fuel use for each asset.'],
  ['services', 'Maintenance', 'Keep service records and see what’s due next.'],
  ['clients', 'Sharing and reports', 'Choose who can view or update records and export reports.'],
];
const adminOptions: Admin[] = [...adminRetainers.map(r => String(r.hours) as Admin), 'custom'];
export function adminOption(value: Admin) {
  const tier = adminRetainers.find(r => String(r.hours) === value);
  if (tier) return { title: 'Up to ' + tier.hours + ' hours', cents: tier.cents, price: rand(tier.cents) + ' / month' };
  return value === 'custom'
    ? { title: 'More than 10 hours', cents: 0, price: 'Custom quote' }
    : { title: 'I’ll manage it myself', cents: 0, price: 'No extra cost' };
}

export function Choice({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return <button type="button" className={css.choice} aria-pressed={active} onClick={onClick}>
    <span className={css.check} aria-hidden="true">
      {active && <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3 8 3 3 7-7"/>
      </svg>}
    </span>
    {children}
  </button>;
}

export function AdminChoices({ selected, onSelect }: { selected: Admin; onSelect: (id: Admin) => void }) {
  return <div className={css.admin} role="group" aria-label="Monthly admin options">
    {adminOptions.map(id => {
      const option = adminOption(id);
      return <Choice key={id} active={id === selected} onClick={() => onSelect(id)}>
        <strong>{option.title}</strong>
        <span className={css.cost}>{option.cents ? <><b>{rand(option.cents)}</b> / month</> : option.price}</span>
      </Choice>;
    })}
  </div>;
}

export function Channels({ label, value, onChange }: { label: string; value: Channel; onChange: (channel: Channel) => void }) {
  return <div className={css.channels} role="group" aria-label={label}>
    <strong>{label}</strong>
    <div className={css.grid}>
      {(['WhatsApp', 'Email'] as const).map(channel =>
        <Choice key={channel} active={channel === value} onClick={() => onChange(channel)}>{channel}</Choice>)}
    </div>
  </div>;
}

function Draft({ channel, subject, message, back, onBack }: {
  channel: Channel; subject: string; message: string; back: string; onBack: () => void;
}) {
  const body = encodeURIComponent(message);
  const href = channel === 'Email'
    ? 'mailto:' + ATASSET_CONTACT_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + body
    : WHATSAPP_URL + '?text=' + body;
  return <>
    {channel === 'Email' && <p><strong>Subject</strong> · {subject}</p>}
    <p className={css.message}>{message}</p>
    <p className={css.note}>Nothing has been sent. Review and send this message in {channel === 'Email' ? 'your email app' : 'WhatsApp'}.</p>
    <footer>
      <button type="button" className={styles.textLink} onClick={onBack}>{back}</button>
      <a className={styles.primary} href={href} target={channel === 'WhatsApp' ? '_blank' : undefined} rel="noopener noreferrer">Open {channel}</a>
    </footer>
  </>;
}

function quoteMessage(count: number, setup: Setup, admin: Admin) {
  const help = adminOption(admin);
  const request = admin === 'custom' ? 'Please quote for more than 10 hours of admin help per month.' :
    admin === 'self' ? 'I’ll manage the admin myself.' :
      'Please include ' + help.title.toLowerCase() + ' of monthly admin help at ' + rand(help.cents) + ' per month.';
  return ['Hi atASSET, please quote for Owner Enterprise with ' + count + ' active assets.', uploadOptions[setup].request, request].join('\n\n');
}

// Pending selections live only inside the open dialog. Closing it cancels the edit.
export function OwnerOptions({ panel, billingHeld, item, count, channel, onClose, onApply, ...selected }: OptionsProps) {
  const [choice, setChoice] = useState(selected);
  const { rate, admin, setup } = choice;
  const range = item?.range ?? '301+';
  const title = 'Owner ' + (item?.name ?? 'Enterprise');
  const headings = {
    billing: 'How often should we invoice you?', setup: 'How would you like to add your assets?',
    admin: 'How much admin help do you need each month?', included: 'What’s included?', quote: 'Review your quote request',
  };
  const actions = (label: string, disabled = false) => <footer>
    <button type="button" className={styles.textLink} onClick={onClose}>Back to package</button>
    <button type="button" data-owner-apply className={styles.primary} disabled={disabled} onClick={() => onApply(choice)}>{label}</button>
  </footer>;

  return <PricingModal open title={headings[panel]} closeLabel="Close package options" onClose={onClose}>
    <div data-owner-options={panel} className={css.options}>
      {panel === 'included' && <>
        <p>{title} covers {range} active assets across unlimited registers.</p>
        {features.map(([icon, name, description]) => <div key={name} className={css.feature}>
          <PricingIcon name={icon}/><div><strong>{name}</strong>{description}</div>
        </div>)}
        <footer>
          <button type="button" className={styles.primary} onClick={onClose}>Back to package</button>
        </footer>
      </>}
      {panel === 'billing' && item && rate && <>
        <p>{title} · {range} active assets</p>
        <div className={styles.embedded}>
          <PeriodCards audience="owner" item={item} selected={rate} onSelect={rate => setChoice({ ...choice, rate })}/>
        </div>
        <p className={css.note}>{!billingHeld && 'We’ll email your software invoice. '}Any admin help is invoiced monthly.</p>
        {actions(rate.interval === 'annual' ? 'Use yearly billing' : 'Use monthly billing')}
      </>}
      {panel === 'setup' && <>
        <p>Start with what you have. Add missing details later.</p>
        <div className={css.uploads} role="group" aria-label="Asset upload options">
          {uploads.map(([id, icon, label, description]) => <Choice key={id} active={setup === id} onClick={() => setChoice({ ...choice, setup: id })}>
            <PricingIcon name={icon}/>
            <span><strong>{label}</strong>{description}</span>
            <span className={css.cost}><strong>{uploadOptions[id].rate}</strong>{uploadOptions[id].travel}</span>
          </Choice>)}
        </div>
        {actions('Use this option', !uploads.some(([id]) => id === setup))}
      </>}
      {panel === 'admin' && <>
        <p>Send us your invoices and photos. We’ll keep your asset register up to date.</p>
        <AdminChoices selected={admin} onSelect={admin => setChoice({ ...choice, admin })}/>
        {actions('Use this option', admin === 'self')}
      </>}
      {panel === 'quote' && <>
        <p>Owner Enterprise · {count} active assets · {channel}</p>
        <Draft channel={channel} subject={'Owner Enterprise quote for ' + count + ' active assets'}
          message={quoteMessage(count, setup, admin)} back="Edit request" onBack={onClose}/>
      </>}
    </div>
  </PricingModal>;
}
