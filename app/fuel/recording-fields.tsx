import type { FuelGuide } from '../../components/FuelGuidance';
import { type LevelKey, type FuelLevels } from '../../lib/fuel-recording';
import styles from './page.module.css';

export function FuelLevelFields({ draft, onChange, guide }: {
  draft: FuelLevels;
  onChange: (key: LevelKey, value: string) => void;
  guide: FuelGuide;
}) {
  return <div className={styles.pastGrid}>
    {(['assetFuelPercentBefore', 'assetFuelPercentAfter'] as const).map(key => {
      return <label key={key}>
        {key === 'assetFuelPercentBefore' ? 'Fuel level before filling (%)' : 'Fuel level after filling (%)'}
        <span className={styles.pastInput}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z" /></svg>
          <input required type="text" inputMode="numeric" value={draft[key]} placeholder="0 – 100"
            data-fuel-slip-field={key} {...guide.field(key)}
            onChange={event => onChange(key, event.target.value.trim())} />
          <em aria-hidden="true">%</em>
        </span>
        {guide.hint(key)}
      </label>;
    })}
  </div>;
}

export function RecordingContext({ draft, onChange, guide, showLocation = true }: {
  guide: FuelGuide;
  draft: { note: string; workAreaText: string };
  onChange: (key: 'workAreaText' | 'note', value: string) => void;
  showLocation?: boolean;
}) {
  return <div className={styles.recordingContext}>
    {showLocation && <label>Location / route / work area
      <input {...guide.field('workAreaText')} required data-fuel-slip-field="workAreaText" value={draft.workAreaText} maxLength={180} placeholder="Block 4 or Route 62" onChange={e => onChange('workAreaText', e.target.value)} />
      {guide.hint('workAreaText')}
    </label>}
    <label>Notes
      <textarea {...guide.field('note')} value={draft.note} rows={3} maxLength={1000} placeholder="Optional" onChange={e => onChange('note', e.target.value)} />
    </label>
  </div>;
}

export function RecordingProgress({ index, count, announce = true }: { index: number; count: number; announce?: boolean }) {
  return <small className={styles.recordingProgress} aria-live={announce ? 'polite' : undefined} aria-hidden={!announce || undefined}>Step {index + 1} of {count}
    <span aria-hidden="true">{Array.from({ length: count }, (_, i) => <span key={i} data-filled={i <= index} />)}</span>
  </small>;
}
