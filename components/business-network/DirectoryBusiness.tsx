'use client';

import SettingsDetailIcon from '../SettingsDetailIcon';
import AtAssetSelect from '../AdminSelect';
import { useId, useRef, useState, useEffect } from 'react';
import { provinces, specificEntries, splitEntries, uniqueEntries } from '../../lib/directory-options';
import { partnerDirectoryCopy } from '../../lib/partner-directory-copy';
import type { Audience } from '../../lib/register-paperwork';
import styles from './PartnerDirectory.module.css';

export function ProvinceFilter({value, change}: {value: string; change: (area: string) => void}) {
  return <AtAssetSelect menuVariant="province" className={styles.province} aria-label="Province" value={value} onChange={event => change(event.target.value)}>
    <option value="">All areas</option>
    {provinces.map(name => <option key={name}>{name}</option>)}
  </AtAssetSelect>;
}

export function DirectoryReset({area, search, reset}: {
  area: string; search: string; reset: () => void;
}) {
  if (!area && !search.trim()) return null;
  const label = area ? (search.trim() ? 'Clear filters' : 'Search all areas') : 'Clear search';
  return <button type="button" className={styles.reset} onClick={reset}>{label}</button>;
}

type Listing = {
  partnerType?: string;
  businessName: string; displayName?: string; townCity?: string; province?: string; logoUrl?: string;
  addressLine1?: string; serviceAreaNotice?: string; description?: string; services?: string;
  brandFocus?: string; phone?: string; email?: string; websiteUrl?: string;
  isExternalBusiness?: boolean; shareAudience?: Audience; accountSubtype?: string;
};

export function DirectorySearch({value, change}: {value: string; change: (value: string) => void}) {
  return <label className={styles.search}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
    </svg>
    <input type="search" aria-label="Search businesses" value={value} onChange={event => change(event.target.value)}
      placeholder="Business, service, speciality or location" />
  </label>;
}

const categories: Record<string, Audience> = {
  dealer: 'Dealer', insurance: 'Insurer', finance: 'Financier', licensing: 'Licence renewal partner',
};

function website(raw = '') {
  if (!raw.trim()) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    return !url.username && !url.password && url.hostname.includes('.') ? url.href : '';
  } catch { return ''; }
}

export function DirectoryBusiness({partner: p, selected, choose, action = 'Select'}: {
  partner: Listing; selected: boolean; choose: () => void; action?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const name = p.businessName || p.displayName || 'Business';
  const audience = p.shareAudience ?? (p.isExternalBusiness ? categories[p.partnerType || ''] : undefined);
  const copy = partnerDirectoryCopy(audience, p.accountSubtype || '');
  const category = audience === 'Insurer' ? 'Insurer or Broker'
    : audience && audience !== 'Dealer' && audience !== 'Owner' ? audience : copy.title;
  const location = [p.townCity, p.province].filter(Boolean).join(', ');
  const phone = p.phone?.replace(/\D/g,'') || '';
  const whatsapp = phone.replace(/^00/, '').replace(/^0(?=\d{9}$)/,'27');
  const url = website(p.websiteUrl);
  const services = uniqueEntries(splitEntries(p.services), ['Trade-ins']).join(', ');
  const focus = specificEntries(p.brandFocus || '', copy.all).join(', ') || (p.brandFocus ? copy.all : '');
  const details = [
    ['Address', [p.addressLine1, location].filter(Boolean).join(', '), <SettingsDetailIcon key="pin" name="location" />],
    ['Areas serviced', p.serviceAreaNotice, <svg key="map" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15"/></svg>],
    ['Services', services, <SettingsDetailIcon key="service" name="maintenance" />],
    [copy.focus, focus, <svg key="tag" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 3h9l10 10-9 9L3 12Z"/><circle cx="8" cy="8" r="1"/></svg>],
  ] as const;
  const identity = <div className={styles.identity}>
    {p.logoUrl ? <img src={p.logoUrl} alt="" /> : <span className={styles.initial} aria-hidden="true">{name.charAt(0)}</span>}
    <div><strong>{name}</strong><small>{category}</small></div>
  </div>;
  const label = selected ? 'Selected ✓' : action;
  return <article className={styles.row + (selected ? ' ' + styles.selected : '')}>
    {identity}
    <div className={styles.description}>
      <span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>{location || p.serviceAreaNotice || 'Location not provided'}</span>
      <small>{services}</small>
    </div>
    <div className={styles.rowActions}>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>View business</button>
      <button type="button" aria-pressed={selected} onClick={choose}>{label}</button>
    </div>
    {open && <dialog onClose={() => setOpen(false)} role="dialog" aria-modal="true" ref={dialog} className={styles.profile} aria-labelledby={title} onKeyDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <header><h3 id={title}>Business profile</h3><button type="button" data-modal-close="true" aria-label="Close business profile" onClick={() => dialog.current?.close()}>×</button></header>
      <section>
        {identity}
        {p.description && <p>{p.description}</p>}
        <dl>{details.map(([key,value,icon]) => value && <div key={key}><dt>{icon}{key}</dt><dd>{value}</dd></div>)}</dl>
        <div className={styles.contacts}>
          {phone && <a href={'tel:' + (p.phone?.startsWith('+') ? '+' : '') + phone}><SettingsDetailIcon name="handset" />{p.phone}</a>}
          {whatsapp && <a href={'https://wa.me/' + whatsapp} target="_blank" rel="noreferrer">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
              <path d="M4 17a10 10 0 1 1 3 3L2 22Z"/><path fill="currentColor" stroke="none" d="M8 6.5q1-.6 1.5.3l1.1 2.4q.2.5-.9 1.6 1.1 2.2 3.6 3.3l1.1-1.3 2.9 1.4q.4 2.3-2.6 2.8-5.3-.7-8-7.2Q6.3 8 8 6.5Z"/>
            </svg>WhatsApp</a>}
          {p.email && <a href={'mailto:' + encodeURIComponent(p.email).replace('%40','@')}><SettingsDetailIcon name="email" /><span>{p.email}</span></a>}
          {url && <a href={url} target="_blank" rel="noreferrer"><SettingsDetailIcon name="globe" />Website</a>}
        </div>
      </section>
      <footer><button type="button" onClick={() => dialog.current?.close()}>Back</button>
        <button type="button" onClick={() => { dialog.current?.close(); choose(); }}>{selected ? 'Deselect' : action === 'Select' ? 'Select business' : action}</button>
      </footer>
    </dialog>}
  </article>;
}
