import type { ReactNode } from 'react';
import styles from './AssetCardDetails.module.css';

type Props = {
  galleryId: string;
  galleryClassName?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
};

export default function AssetPhotoPanel({ galleryId, galleryClassName, collapsed, onToggle, children }: Props) {
  const label = collapsed ? 'Show photos' : 'Hide photos';
  return (
    <div className={styles.photoPanel}>
      <button type="button" className={styles.photoToggle} onClick={onToggle}
        aria-expanded={!collapsed} aria-controls={galleryId} aria-label={label} data-tooltip={label}>
        <svg className={styles.chevrons} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d={collapsed ? 'M5 5l7 7-7 7M13 5l7 7-7 7' : 'M19 5l-7 7 7 7M11 5l-7 7 7 7'} />
        </svg>
        <svg className={styles.photoSymbol} aria-hidden="true" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <circle cx="8" cy="9" r="1.5" />
          <path d="m3 18 5-5 4 4 5-6 5 5" />
        </svg>
      </button>
      <div id={galleryId} className={galleryClassName ? `${galleryClassName} ${styles.gallery}` : styles.sharedGallery}>{children}</div>
    </div>
  );
}
