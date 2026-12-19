'use client';

import { useState } from 'react';
import LeadActionDialog from '../leads/LeadActionDialog';
import actions from '../MaintenanceDialog.module.css';
import styles from './OwnerProblemDialog.module.css';

export type OwnerProblem = {
  id: string;
  assetId: string;
  title: string;
  note: string;
  operatorName?: string;
  createdAtIso?: string;
  photoUrls?: string[];
};

function ReportPhotos({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const label = 'Photo ' + (index + 1) + ' of ' + urls.length;

  return <div className={styles.gallery}>
    <strong aria-live="polite">{label}</strong>
    <div className={styles.stage}>
      {failed ? <span role="status">This photo could not be loaded.</span> :
        <img key={index} src={urls[index]} alt={'Reported problem, ' + label} onError={() => setFailed(true)} />}
    </div>
    {urls.length > 1 && <div className={styles.choices}>
      {urls.map((url, i) => (
        <button key={i} type="button" aria-label={'Show photo ' + (i + 1)} aria-pressed={index === i}
          onClick={() => { setFailed(false); setIndex(i); }}>
          <img src={url} alt="" />
        </button>
      ))}
    </div>}
  </div>;
}

export default function OwnerProblemDialog({ problem, busy, onClose, onResolve }: {
  problem: OwnerProblem;
  busy: boolean;
  onClose: () => void;
  onResolve: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const date = Date.parse(problem.createdAtIso || '');
  const metadata = [
    problem.operatorName && 'Reported by ' + problem.operatorName,
    Number.isFinite(date) && new Date(date).toLocaleDateString('en-ZA', { dateStyle: 'medium' }),
  ].filter(Boolean).join(' · ');

  async function resolve() {
    setError('');
    try {
      await onResolve();
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : 'Could not resolve the problem. Please retry.');
    }
  }

  return <LeadActionDialog title="Reported problem" assetTitle={problem.title} assetSubtitle={metadata}
    className={styles.dialog} closeLabel="Close reported problem" busy={busy} onClose={onClose}
    footer={<>
      {error && <span className={styles.error} role="alert">{error}</span>}
      <button type="button" className={actions.cancelAction} disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className={actions.primaryAction} disabled={busy} onClick={resolve}>
        {busy ? 'Saving…' : 'Mark as resolved'}
      </button>
    </>}>
    <p className={styles.note}>{problem.note}</p>
    {problem.photoUrls?.length ? <ReportPhotos urls={problem.photoUrls} /> : null}
  </LeadActionDialog>;
}
