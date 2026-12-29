'use client';

import AtAssetSelect from '../AdminSelect';
import { useId, useRef, useState, useEffect } from 'react';
import { provinces, specificEntries, splitEntries, uniqueEntries } from '../../lib/directory-options';
import { partnerDirectoryCopy } from '../../lib/partner-directory-copy';
import type { Audience } from '../../lib/register-paperwork';
import styles from './PartnerDirectory.module.css';

export function ProvinceFilter({value, change}: {value: string; change: (area: string) => void}) {
  return <AtAssetSelect className={styles.province} aria-label="Province" value={value} onChange={event => change(event.target.value)}>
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
  businessName: string; displayName?: string; townCity?: string; province?: string; logoUrl?: string;
  addressLine1?: string; serviceAreaNotice?: string; description?: string; services?: string;
  brandFocus?: string; phone?: string; email?: string; websiteUrl?: string;
  isExternalBusiness?: boolean; shareAudience?: Audience; accountSubtype?: string;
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
  const copy = partnerDirectoryCopy(p.shareAudience, p.accountSubtype || '');
  const location = [p.townCity, p.province].filter(Boolean).join(', ');
  const phone = p.phone?.replace(/\D/g,'') || '';
  const whatsapp = phone.replace(/^00/, '').replace(/^0(?=\d{9}$)/,'27');
  const url = website(p.websiteUrl);
  const services = uniqueEntries(splitEntries(p.services), ['Trade-ins']).join(', ');
  const focus = specificEntries(p.brandFocus || '', copy.all).join(', ') || (p.brandFocus ? copy.all : '');
  const details = [
    ['Address', [p.addressLine1, location].filter(Boolean).join(', ')],
    ['Areas serviced', p.serviceAreaNotice], ['Services', services], [copy.focus, focus],
  ];
  const identity = <div className={styles.identity}>
    {p.logoUrl ? <img src={p.logoUrl} alt="" /> : <span className={styles.initial} aria-hidden="true">{name.charAt(0)}</span>}
    <div><strong>{name}</strong><small>{p.isExternalBusiness ? 'Directory listing' : 'atASSET account'}</small></div>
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
        <dl>{details.map(([key,value]) => value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        <div className={styles.contacts}>
          {phone && <a href={'tel:' + (p.phone?.startsWith('+') ? '+' : '') + phone}>{p.phone}</a>}
          {whatsapp && <a href={'https://wa.me/' + whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}
          {p.email && <a href={'mailto:' + encodeURIComponent(p.email).replace('%40','@')}>{p.email}</a>}
          {url && <a href={url} target="_blank" rel="noreferrer">Website</a>}
        </div>
      </section>
      <footer><button type="button" onClick={() => dialog.current?.close()}>Back</button>
        <button type="button" onClick={() => { dialog.current?.close(); choose(); }}>{selected ? 'Deselect' : action}</button>
      </footer>
    </dialog>}
  </article>;
}
