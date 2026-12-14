import { fuelPercent, levelErrors, type LevelKey, type FuelLevels } from '../../lib/fuel-recording';
import styles from './page.module.css';

export function FuelLevelFields({ draft, onChange, attempted }: {
  draft: FuelLevels;
  onChange: (key: LevelKey, value: string) => void;
  attempted: boolean;
}) {
  const errors = levelErrors(draft);
  return <div className={styles.pastGrid}>
    {(['assetFuelPercentBefore', 'assetFuelPercentAfter'] as const).map(key => {
      const error = attempted && errors[key];
      return <label key={key}>
        {key === 'assetFuelPercentBefore' ? 'Fuel level before filling (%)' : 'Fuel level after filling (%)'}
        <span className={styles.pastInput}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z" /></svg>
          <input required type="text" inputMode="numeric" value={draft[key]} placeholder="0 – 100"
            data-fuel-slip-field={key} aria-invalid={!!error} aria-describedby={error ? key + '-error' : undefined}
            onChange={e => {
              const next = e.target.value;
              if (!next || fuelPercent(next) !== null) onChange(key, next.trim());
            }} />
          <em aria-hidden="true">%</em>
        </span>
        {error && <small className={styles.fuelSlipRequiredHint} id={key + '-error'}>{error}</small>}
      </label>;
    })}
  </div>;
}

export function RecordingContext({ draft, onChange, showLocation = true }: {
  draft: { note: string; workAreaText: string };
  onChange: (key: 'workAreaText' | 'note', value: string) => void;
  showLocation?: boolean;
}) {
  return <div className={styles.recordingContext}>
    {showLocation && <label>Location / route / work area
      <input value={draft.workAreaText} maxLength={180} placeholder="Optional" onChange={e => onChange('workAreaText', e.target.value)} />
    </label>}
    <label>Notes
      <textarea value={draft.note} rows={3} maxLength={1000} placeholder="Optional" onChange={e => onChange('note', e.target.value)} />
    </label>
  </div>;
}

export function RecordingProgress({ index, count }: { index: number; count: number }) {
  return <small className={styles.recordingProgress} aria-live="polite">Step {index + 1} of {count}
    <span aria-hidden="true">{Array.from({ length: count }, (_, i) => <span key={i} data-filled={i <= index} />)}</span>
  </small>;
}
