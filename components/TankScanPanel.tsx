import type { ReactNode } from 'react';
import styles from './TankScanPanel.module.css';

export default function TankScanPanel({ tank, title, children, tankAccess, onClose }: {
  tank: string;
  title: string;
  tankAccess?: boolean;
  children?: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className={styles.overlay} data-tank-access={tankAccess} data-website-overlay data-compact-phone-actions role="dialog"
      aria-modal="true" aria-labelledby="tank-scan-title" aria-describedby="tank-scan-name">
      <section className={styles.panel}>
        <header className={styles.header} data-modal-close-row={onClose ? true : undefined}>
          <div>
            <h2 id="tank-scan-title">{title}</h2>
            <p id="tank-scan-name">{tank}</p>
          </div>
          {onClose && <button type="button" data-modal-close="true" aria-label="Close dialog" onClick={onClose}>×</button>}
        </header>
        {children}
      </section>
    </div>
  );
}
