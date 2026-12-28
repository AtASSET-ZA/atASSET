'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { TransferExplanation } from '../ManageTransfer';
import LeadActionDialog from '../leads/LeadActionDialog';
import transferStyles from '../ManageTransfer.module.css';
import { disposalDayLabel } from '../../lib/disposal-rules';
import {disposalAmountLabelWithVat} from '../../lib/disposal-summary';
import styles from './AssetDisposal.module.css';

type Feedback = 'yes' | 'no' | 'unsure' | '';
const answers = [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']] as const;

export function DisposalFeedback({ value, onChange, disabled }: {
  value: Feedback;
  onChange: (value: Feedback) => void;
  disabled: boolean;
}) {
  return <section className={styles.feedback} id="disposal-feedback" data-disposal-heading tabIndex={-1} aria-label="Required feedback" data-unanswered={!value || undefined}>
    <div role="group" aria-label="Did atASSET help with this outcome?" className={styles.answers}>
      {answers.map(([answer, label]) => <button key={answer} type="button" disabled={disabled}
        aria-pressed={value === answer} onClick={() => onChange(answer)}>
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="16" cy="16" r="14" />
          <path d={answer === 'yes' ? 'm9 16 5 5 9-10' : answer === 'no' ? 'M11 11l10 10m0-10L11 21' : 'M12 12a4 4 0 1 1 6 3.5Q16 17 16 19M16 23h.01'} />
        </svg>
        {label}
      </button>)}
    </div>
    <p>Choose one option to continue.</p>
  </section>;
}

type Props = {
  existing?: { transferStatus?: string; pendingFiles: string[] };
  transaction?: 'Sale' | 'Trade-in';
  title: string;
  method: string;
  day: string;
  amount: string;
  included?: boolean;
  documents?: number;
  note?: string;
  photo?: string | null;
  recipient?: 'buyer' | 'dealer';
  sharing: boolean;
  onShare: (enabled: boolean) => void;
  disabled?: boolean;
};

export default function DisposalConfirmation({ title, method, day, amount, included, documents, note, photo, recipient, existing, transaction, sharing, onShare, disabled }: Props) {
  const [showInfo, setShowInfo] = useState(false);
  const back = () => setShowInfo(false);
  return <section className={styles.destination} aria-label="Confirm disposal">
    {transaction ? <>
      <dl id="asset-register-transfer-title" tabIndex={-1} data-disposal-heading aria-label={title} className={styles.transactionFacts}>
        <div><dt>{transaction} date</dt><dd>{disposalDayLabel(day)}</dd></div>
        <div><dt>{transaction} amount</dt><dd>{disposalAmountLabelWithVat(amount, included)}</dd></div>
        {documents !== undefined && <div><dt>Disposal documents</dt><dd>{documents}</dd></div>}
      </dl>
      <div>{existing ? <>This record is in <b>Disposed Assets</b>.</> : <>This asset will move to <b>Disposed Assets</b>.</>}</div>
    </> : <>
    <div className={styles.recordCard}>
      {photo && <img src={photo} className={styles.recordPhoto} alt="" />}
      <div className={styles.recordCopy}>
        <strong id="asset-register-transfer-title" tabIndex={-1} data-disposal-heading>{title}</strong>
        <p>{existing ? <>This record is in <b>Disposed Assets</b>.</> : <>Move from Asset Register to <b>Disposed Assets</b></>}</p>
        <small>Your asset history and documents {existing ? 'are' : 'will be'} available there.</small>
      </div>
    </div>
    <dl className={styles.confirmFacts}>
      <div><dt>Method</dt><dd>{method}</dd></div>
      <div><dt>Date</dt><dd>{disposalDayLabel(day)}</dd></div>
      <div><dt>Amount</dt><dd>{disposalAmountLabelWithVat(amount, included)}</dd></div>
      {documents !== undefined && <div><dt>Disposal documents</dt><dd>{documents}</dd></div>}
    </dl>
    </>}
    {note?.trim() && <dl className={styles.confirmFacts}>
      <div><dt>Reference or note</dt><dd style={{ whiteSpace: 'pre-wrap', minWidth: 0 }}>{note.trim()}</dd></div>
    </dl>}
    {existing?.transferStatus && <div className={styles.sharePanel}>
      <strong>Transfer status</strong> · {existing.transferStatus}
    </div>}
    {existing && existing.pendingFiles.length > 0 && <p className={styles.reviewHint}>
      <strong>Documents ready to save</strong> · {existing.pendingFiles.join(', ')}
    </p>}
    {recipient && <div className={styles.sharePanel}>
    <button type="button" role="switch" aria-checked={sharing} disabled={disabled}
      aria-labelledby="disposal-share-label" aria-describedby="disposal-share-help"
      className={styles.shareRow} onClick={() => onShare(!sharing)}>
      <span className={styles.choiceIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg></span>
      <span className={styles.choiceCopy}>
        <strong id="disposal-share-label">{recipient === 'dealer' ? 'Share with dealer or supplier' : 'Share with buyer'}</strong>
        <small id="disposal-share-help">{recipient === 'dealer' ? 'Generate a one-time code so they can add the asset to their inventory.' : 'Generate a one-time code so the buyer can claim the asset.'}</small>
      </span>
      <span className={styles.shareSwitch} aria-hidden="true" />
    </button>
    <button className={styles.transferInfo} type="button" aria-haspopup="dialog"
      disabled={disabled} onClick={() => setShowInfo(true)}>What gets transferred?</button>
    </div>}
    {recipient && showInfo && createPortal(
      <LeadActionDialog title="What gets transferred?" assetTitle={title} className={transferStyles.infoDialog}
        onClose={back} closeLabel="Back to confirmation">
        <TransferExplanation dealer={recipient === 'dealer'} />
        <div className={transferStyles.actions}><button type="button" onClick={back}>Back</button></div>
      </LeadActionDialog>, document.body)}
  </section>;
}
