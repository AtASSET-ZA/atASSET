'use client';

import { useState } from 'react';
import { transferDate } from '../lib/transfer-instructions';
import LeadActionDialog from './leads/LeadActionDialog';
import styles from './ManageTransfer.module.css';

type View = 'summary' | 'info' | 'cancel' | 'replace';

type Props = {
  title: string;
  identifier?: string | null;
  status: string;
  created: string;
  expires: string;
  codeHint: string;
  dealer: boolean;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onCancel: () => void;
  onReplace: () => void;
};

export function TransferExplanation({dealer}: {dealer: boolean}) {
  return <p>When the {dealer ? 'dealer or supplier' : 'buyer'} claims the asset, it moves to their register with its photos, maintenance history and eligible documents. You keep the disposal receipt. Private invoices, insurance and finance details stay with you.</p>;
}

export default function ManageTransfer({title, identifier, status, created, expires, codeHint, dealer, busy, error, onClose, onCancel, onReplace}: Props) {
  const [view, setView] = useState<View>('summary');
  const summary = view === 'summary';
  const cancel = view === 'cancel';
  const expired = Date.parse(expires) <= Date.now() || status === 'Code expired';
  const back = () => setView('summary');
  const heading = {
    summary: 'Manage transfer', info: 'What gets transferred?',
    cancel: 'Cancel transfer?', replace: 'Replace code?',
  }[view];

  return <LeadActionDialog key={view} title={heading} assetTitle={title}
    className={styles.dialog} busy={busy} onClose={summary ? onClose : back}
    closeLabel={summary ? 'Close transfer' : 'Back to transfer'}>
    {summary ? <>
      <dl className={styles.facts}>
        <div><dt>Status</dt><dd><span className={styles.dot} data-expired={expired} />{expired ? 'Code expired' : status}</dd></div>
        <div><dt>Created</dt><dd>{transferDate(created)}</dd></div>
        <div><dt>{expired ? 'Expired' : 'Expires'}</dt><dd>{transferDate(expires)}</dd></div>
        <div><dt>Transfer code</dt><dd>{codeHint ? '•••• – ' + codeHint.slice(-4) : 'Unavailable'}</dd></div>
      </dl>
      <button className={styles.info} type="button" onClick={() => setView('info')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/><path d="M12 10v7M12 6v2"/>
        </svg>
        What gets transferred?
      </button>
      <div className={styles.actions}>
        <button type="button" className={styles.danger} onClick={() => setView('cancel')}>Cancel transfer</button>
        <button type="button" className={styles.primary} onClick={() => setView('replace')}>Replace code</button>
      </div>
    </> : view === 'info' ? <>
      <TransferExplanation dealer={dealer}/>
      <div className={styles.actions}><button type="button" onClick={back}>Back</button></div>
    </> : <>
      {identifier && <strong className={styles.identifier}>{identifier}</strong>}
      <p>{cancel ? 'The code will stop working. The asset will stay in Disposed assets.'
        : 'The previous code will stop working. You’ll need to share the new code with the ' + (dealer ? 'dealer or supplier.' : 'buyer.')}</p>
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={back}>{cancel ? 'Keep transfer' : 'Back'}</button>
        <button type="button" disabled={busy} className={cancel ? styles.danger : styles.primary}
          onClick={cancel ? onCancel : onReplace}>
          {cancel ? (busy ? 'Cancelling…' : 'Confirm cancellation') : (busy ? 'Replacing…' : 'Confirm replacement')}
        </button>
      </div>
    </>}
  </LeadActionDialog>;
}
