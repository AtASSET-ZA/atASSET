'use client';

import styles from '../../app/documents/page.module.css';
import inbox from '../../app/leads/shared-assets.module.css';

export default function SharedAssetOpenLink({ href, title }: { href: string; title: string }) {
  return <a className={styles.disclosureAction} href={href} target="_blank" rel="noopener noreferrer"
    aria-label={'Open ' + title + ' in a new tab'} data-tooltip="Open in a new tab"
    onClick={event => { if (event.detail > 1) event.preventDefault(); }}
    onKeyDown={event => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }}>
    <span aria-hidden="true" className={inbox.openSurface} />
    <svg className={inbox.folderIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 19a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v2M3 19h16l3-9H6Z" />
    </svg>
    Open
  </a>;
}
