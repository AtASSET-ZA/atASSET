'use client';

import { useState, type ReactNode } from 'react';
import type { AssetTransferReceipt } from '../lib/asset-transfers';
import { transferDate, transferMessage } from '../lib/transfer-instructions';
import LeadActionDialog from './leads/LeadActionDialog';
import styles from './TransferReady.module.css';

type Props = {
  receipt: AssetTransferReceipt;
  onClose: () => void;
  children?: ReactNode;
} & ({manageHref: string; onManage?: never} | {onManage: () => void; manageHref?: never});

export default function TransferReady({receipt, onClose, onManage, manageHref, children}: Props) {
  const [copyState,setCopyState] = useState<'idle'|'copied'|'manual'>('idle');
  const message = transferMessage(receipt);
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }
  return <LeadActionDialog title="Asset ready to send" assetTitle={receipt.assetTitle}
    className={styles.dialog} onClose={onClose} closeLabel="Close transfer details"
    footer={<div className={styles.actions}>
      {onManage ? <button type="button" onClick={onManage}>Manage transfers</button>
        : <a href={manageHref}>Manage transfers</a>}
      <button type="button" className={styles.copy} onClick={copy} aria-live="polite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>
        </svg>
        {copyState==='copied' ? 'Message copied' : receipt.transferReason==='traded_in' ? 'Copy dealer message' : 'Copy buyer message'}
      </button>
    </div>}>
    <dl className={styles.details}>
      <div><dt>{receipt.assetIdentifierLabel}</dt><dd>{receipt.assetIdentifier}</dd></div>
      <div><dt>Transfer code</dt><dd>{receipt.transferCode}</dd></div>
    </dl>
    <p className={styles.expiry}>Expires {transferDate(receipt.expiresAtIso)}</p>
    {copyState==='manual' && <label role="alert">Select and copy the message below.
      <textarea className={styles.manual} readOnly onFocus={event=>event.target.select()} value={message} />
    </label>}
    {children}
  </LeadActionDialog>;
}
