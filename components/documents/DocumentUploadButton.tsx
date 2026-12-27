import styles from '../../app/documents/page.module.css';

export default function DocumentUploadButton({onClick, disabled, className = `${styles.headerButton} ${styles.primaryHeaderButton}`}: {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return <button type="button" className={className} onClick={onClick} disabled={disabled}
    data-tooltip="Upload documents to your account and link them to assets." data-tooltip-style="description">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 4v16M4 12h16" />
    </svg>
    Add documents
  </button>;
}
