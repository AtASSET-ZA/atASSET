import styles from '../app/business-network/accept/page.module.css';

export default function SharedAssetUnavailable({ maintenance = false }: { maintenance?: boolean }) {
  return (
    <main className={`${styles.page} ${styles.welcome}`}>
      <div className={`${styles.layout} ${styles.enquiryLayout} ${styles.unavailable}`}>
        <section className={styles.copy}>
          <h1><span>Oops!</span>{' '}<span>This asset is no</span>{' '}<span>longer available.</span></h1>
          <p className={styles.sender}>{maintenance
            ? 'The owner may have deleted the asset or stopped sharing it with you.'
            : 'The owner may have revoked this link or deleted the asset.'}</p>
        </section>
        <a className={styles.action} href={maintenance ? '/tracking' : '/'}>
          <span className={styles.actionIcon} aria-hidden="true">
            <svg viewBox="0 0 32 32"><path d="M27 16H5m10-10L5 16l10 10" /></svg>
          </span>
          <strong>Back to{' '}<span>{maintenance ? 'Maintenance' : 'Home'}</span></strong>
        </a>
      </div>
    </main>
  );
}
