'use client';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import styles from './ShareDisclaimer.module.css';

export default function ShareDisclaimer({accepted, onChange, disabled = false, publicLink = false, ownerApproval = false, standalone = false, disclosure, assetAccess}: {
  accepted: boolean; onChange: (accepted: boolean) => void; disabled?: boolean; publicLink?: boolean; ownerApproval?: boolean; standalone?: boolean; disclosure?: string; assetAccess?: AssetLinkAccess;
}) {
  return <div className={standalone ? styles.review : styles.notice}>
    {!standalone && !ownerApproval && <strong>Before you share</strong>}
    <p>{disclosure || (publicLink
      ? 'Recipients sign in with a business account to view the selected asset details and included photos. They can forward the link. Any contact details you choose to include will also be visible. Reports keep their separate access restrictions.'
      : 'The recipient can view the latest saved asset details and any photos or reports you include. They may save or forward this information.')}</p>
    {assetAccess && <p><strong>{assetAccess === 'allow-updating' ? 'Allow updating' : 'View only'}</strong>{assetAccess === 'allow-updating'
      ? ' lets the recipient edit only the categories you marked for updates. Saved changes can affect your asset register.'
      : ' lets the recipient see the details you selected.'}</p>}
    <p>Only share information you have permission to disclose. {assetAccess ? 'Check the assets, recipient and access level before continuing.' : 'Check your selection and recipient before continuing.'} Sharing does not create a sales, finance, insurance or service agreement. {assetAccess ? 'Revoking access stops future use of the link. Copies already saved and changes already made may remain.' : 'Disabling access later cannot remove copies already saved.'}</p>
    {ownerApproval && <p>Reports and selected actions stay locked until the recipient signs in with a verified account and you approve their access request. Updates and documents are sent for your review.</p>}
    <label><input type="checkbox" data-share-consent checked={accepted} disabled={disabled} onChange={event => onChange(event.target.checked)} /><span>I have permission to share this information and accept the disclaimer.</span></label>
  </div>;
}
