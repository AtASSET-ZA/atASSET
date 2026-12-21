import panel from './TankScanPanel.module.css';

export default function QrAccessChoices({ kind, account, onPin, onLogin }: {
  kind: 'tank' | 'asset' | 'job';
  account?: string;
  onPin?: () => void;
  onLogin: () => void;
}) {
  return (
    <div className={panel.options}>
      {onPin && <button type="button" className={panel.option} onClick={onPin}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="4" y="10" width="16" height="12" rx="3" /><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v3" />
        </svg>
        <strong>{kind === 'tank' ? 'Use fuel PIN' : 'Use PIN'}</strong>
        <small>{kind === 'tank' ? 'Enter the PIN for this tank.' : kind==='job' ? 'General, asset or temporary PIN.' : 'General or asset PIN.'}</small>
      </button>}
      <button type="button" className={panel.option} onClick={onLogin}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
        <strong>{account ? 'Use account' : 'Log in'}</strong>
        <small>{account || 'Use your atASSET account.'}</small>
      </button>
    </div>
  );
}
