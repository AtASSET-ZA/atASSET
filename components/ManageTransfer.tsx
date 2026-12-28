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
  return <>
    <p className={styles.intro}>Once claimed, the asset moves to the {dealer ? 'dealer or supplier’s' : 'buyer’s'} register.</p>
    <div className={styles.comparison}>
      <section>
        <h3>{dealer ? 'The dealer or supplier receives' : 'The buyer receives'}</h3>
        <ul>{['Asset details', 'Photos', 'Maintenance history', 'Warranty documents'].map(label =>
          <li key={label}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5L20 6" /></svg>
            {label}
          </li>)}</ul>
      </section>
      <section>
        <h3>You keep</h3>
        <ul>{['Your historical asset and receipt', 'Invoices and licences', 'Insurance and finance details', 'All other documents'].map(label =>
          <li key={label}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>
            </svg>
            {label}
          </li>)}</ul>
      </section>
    </div>
  </>;
}

export default function ManageTransfer({title, identifier, status, created, expires, codeHint, dealer, busy, error, onClose, onCancel, onReplace}: Props) {
  const [view, setView] = useState<View>('summary');
  const summary = view === 'summary';
  const cancel = view === 'cancel';
  const expired = Date.parse(expires) <= Date.now() || status === 'Code expired';
  const back = () => setView('summary');
  const heading = {
    summary: 'Manage transfer', info: 'What gets transferred?',
    cancel: 'Cancel transfer?', replace: 'Replace transfer code?',
  }[view];

  return <LeadActionDialog key={view} title={heading} assetTitle={title}
    assetSubtitle={cancel || view === 'replace' ? identifier || undefined : undefined}
    className={view === 'info' ? styles.infoDialog : styles.dialog} busy={busy} onClose={summary ? onClose : back}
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
      <div className={styles.warning} data-cancel={cancel}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10.3 4a2 2 0 0 1 3.4 0l8.2 14a2 2 0 0 1-1.7 3H3.8a2 2 0 0 1-1.7-3Z M12 10v4m0 3v.1"/>
        </svg>
        <div>
          <strong>{expired ? (cancel ? 'This transfer will be cancelled.' : 'The current code has expired.') : 'The current code will stop working.'}</strong>
          {cancel ? 'The asset will stay in Disposed assets.' : 'Share the new code with the ' + (dealer ? 'dealer or supplier.' : 'buyer.')}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={back}>{cancel ? 'Keep transfer' : expired ? 'Back' : 'Keep current code'}</button>
        <button type="button" disabled={busy} className={cancel ? styles.confirmCancel : styles.primary}
          onClick={cancel ? onCancel : onReplace}>
          {cancel ? (busy ? 'Cancelling…' : 'Cancel transfer') : (busy ? 'Replacing…' : 'Replace code')}
        </button>
      </div>
    </>}
  </LeadActionDialog>;
}
