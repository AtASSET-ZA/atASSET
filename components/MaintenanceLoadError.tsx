'use client';

import styles from './MaintenanceLoadError.module.css';

export default function MaintenanceLoadError() {
  return (
    <section role="alert" className={styles.panel}>
      <h2>Maintenance couldn’t load</h2>
      <p>Your maintenance records are temporarily unavailable.</p>
      <button type="button" onClick={() => window.location.reload()}>Try again</button>
    </section>
  );
}
