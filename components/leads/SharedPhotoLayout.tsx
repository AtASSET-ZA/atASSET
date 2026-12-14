'use client';

import { useId, useState, type ReactNode } from 'react';
import AssetPhotoPanel from '../asset-register/AssetPhotoPanel';
import styles from '../asset-register/AssetCardDetails.module.css';

type Props = {
  id?: string;
  className: string;
  gallery: ReactNode;
  children: ReactNode;
  view?: string;
  compact?: boolean;
};

/** Keep each card independent and preserve its photo when changing specialist views. */
export default function SharedPhotoLayout({ id, className, gallery, children, view, compact }: Props) {
  const galleryId = useId();
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className={styles.sharedFrame}>
      <div id={id} className={`${className} ${styles.sharedBody}`}
        data-financier-view={view} data-gallery={Boolean(gallery)}
        data-compact-gallery={compact || undefined}
        data-photos-collapsed={gallery ? collapsed : undefined}>
        {gallery && (
          <AssetPhotoPanel galleryId={galleryId} collapsed={collapsed}
            onToggle={() => setCollapsed(current => !current)}>
            {gallery}
          </AssetPhotoPanel>
        )}
        {children}
      </div>
    </div>
  );
}
