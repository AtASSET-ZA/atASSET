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

type Props = {
  feedback?: { value: Feedback; onChange: (value: Feedback) => void };
  title: string;
  method: string;
  day: string;
  amount: string;
  included?: boolean;
  documents?: number;
  photo?: string | null;
  recipient?: 'buyer' | 'dealer';
  sharing: boolean;
  onShare: (enabled: boolean) => void;
  disabled?: boolean;
};

export default function DisposalConfirmation({ title, method, day, amount, included, documents, photo, recipient, feedback, sharing, onShare, disabled }: Props) {
  const [showInfo, setShowInfo] = useState(false);
  const back = () => setShowInfo(false);
  return <section className={styles.destination} aria-label="Confirm disposal">
    <div className={styles.recordCard}>
      {photo && <img src={photo} className={styles.recordPhoto} alt="" />}
      <div className={styles.recordCopy}>
        <strong id="asset-register-transfer-title" tabIndex={-1} data-disposal-heading>{title}</strong>
        <p>Move from Asset Register to <b>Disposed Assets</b></p>
        <small>Your asset history and documents will be available there.</small>
      </div>
    </div>
    <dl className={styles.confirmFacts}>
      <div><dt>Method</dt><dd>{method}</dd></div>
      <div><dt>Date</dt><dd>{disposalDayLabel(day)}</dd></div>
      <div><dt>Amount</dt><dd>{disposalAmountLabelWithVat(amount, included)}</dd></div>
      {documents !== undefined && <div><dt>Disposal documents</dt><dd>{documents}</dd></div>}
      {recipient && <div><dt>Transfer code</dt><dd>{sharing ? 'Yes' : 'No'}</dd></div>}
    </dl>
    {feedback && <div className={styles.feedback}>
      <strong id="disposal-feedback">Did atASSET help with this outcome? <small>Optional</small></strong>
      <div role="group" aria-labelledby="disposal-feedback" className={styles.answers}>
        {answers.map(([value, label]) => <button key={value} type="button" disabled={disabled}
          aria-pressed={feedback.value === value} onClick={() => feedback.onChange(feedback.value === value ? '' : value)}>
          {label}
        </button>)}
      </div>
    </div>}
    {recipient && <button type="button" role="switch" aria-checked={sharing} disabled={disabled}
      aria-labelledby="disposal-share-label" aria-describedby="disposal-share-help"
      className={styles.shareRow} onClick={() => onShare(!sharing)}>
      <span className={styles.choiceIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg></span>
      <span className={styles.choiceCopy}>
        <strong id="disposal-share-label">{recipient === 'dealer' ? 'Share with dealer or supplier' : 'Share with buyer'}</strong>
        <small id="disposal-share-help">{recipient === 'dealer' ? 'Generate a one-time code so they can add the asset to their inventory.' : 'Generate a one-time code so the buyer can claim the asset.'}</small>
      </span>
      <span className={styles.shareSwitch} aria-hidden="true" />
    </button>}
    {recipient && <button className={transferStyles.info} type="button" aria-haspopup="dialog"
      disabled={disabled} onClick={() => setShowInfo(true)}>What gets transferred?</button>}
    {recipient && showInfo && createPortal(
      <LeadActionDialog title="What gets transferred?" assetTitle={title} className={transferStyles.infoDialog}
        onClose={back} closeLabel="Back to confirmation">
        <TransferExplanation dealer={recipient === 'dealer'} />
        <div className={transferStyles.actions}><button type="button" onClick={back}>Back</button></div>
      </LeadActionDialog>, document.body)}
  </section>;
}
