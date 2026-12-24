import type { ReactElement } from 'react';
import styles from './DiscoveryEnquiry.module.css';

type Props = {
  titleId: string;
  assetName: string;
  requesterAccountType: 'owner' | 'dealer' | 'licensing';
  createdAtIso: string;
  message?: string;
  busy: boolean;
  error?: string | null;
  closeButton: ReactElement;
  onDecision: (approve: boolean) => void;
};

// The enquiry form prefixes the optional message with the selected purpose.
const purposes = [
  ['Hire', 'Hire enquiry'],
  ['Contracting', 'Contracting enquiry'],
  ['Purchase offer', 'Purchase offer'],
] as const;

export default function DiscoveryEnquiry({ titleId, assetName, requesterAccountType, createdAtIso, message = '', busy, error, closeButton, onDecision }: Props) {
  const requester = { owner: 'Owner', dealer: 'Business', licensing: 'Licensing' }[requesterAccountType];
  const created = new Date(createdAtIso);
  const purpose = purposes.find(([label]) => message === label || message.startsWith(label + ': '));
  const body = purpose ? message.slice(purpose[0].length + 2) : message;

  return <section className={styles.content} aria-busy={busy}>
    <div className={styles.heading}>
      <span>{purpose?.[1] ?? 'Discovery enquiry'}</span>
      {closeButton}
    </div>
    <div>
      <h2 id={titleId}>{assetName}</h2>
      <p className={styles.context}>{requester}{Number.isFinite(created.getTime()) && <>
        {' · '}<time dateTime={createdAtIso}>{created.toLocaleDateString('en-GB', {
          day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg',
        })}</time>
      </>}</p>
    </div>
    <p className={styles.message}>{body || 'The requester would like access to photos and contact details.'}</p>
    <p className={styles.note}>Approval shares photos and contact details for 3 months.</p>
    {error && <p role="alert">{error}</p>}
    <footer>
      <button type="button" disabled={busy} onClick={() => onDecision(false)}>Decline</button>
      <button type="button" disabled={busy} onClick={() => onDecision(true)}>Approve</button>
    </footer>
  </section>;
}
