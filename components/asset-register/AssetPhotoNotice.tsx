import styles from './AssetPhotoNotice.module.css';

type Props = {
  className: string;
  shared?: boolean;
  upload?: boolean;
};

export default function AssetPhotoNotice({ className, shared, upload }: Props) {
  return (
    <div className={`${className} ${styles.frame}`} data-upload={upload || undefined}>
      <div className={styles.panel} data-photo-notice>
        <div className={styles.message}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <path d="m3 17 5-5 4 4 4-6 5 7" />
            <circle cx="8" cy="8" r="1.5" />
          </svg>
          <strong>No photos available</strong>
          <span>{shared ? 'No photos have been shared for this asset.' : 'No photos have been added to this asset yet.'}</span>
        </div>
      </div>
    </div>
  );
}
