'use client';

import styles from '../../app/documents/page.module.css';
import inbox from '../../app/leads/shared-assets.module.css';

export default function SharedAssetOpenLink({ href, title }: { href: string; title: string }) {
  return <a className={styles.disclosureAction} href={href} target="_blank" rel="noopener noreferrer"
    aria-label={'Open ' + title + ' in a new tab'} data-tooltip="Open in a new tab"
    onClick={event => { if (event.detail > 1) event.preventDefault(); }}
    onKeyDown={event => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }}>
    <span aria-hidden="true" className={inbox.openSurface} />
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    Open
  </a>;
}
