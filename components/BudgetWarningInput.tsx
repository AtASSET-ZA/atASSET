'use client';

import guidanceStyles from './FuelGuidance.module.css';
import styles from './BudgetWarningInput.module.css';

export default function BudgetWarningInput({ value, onChange, errorId, disabled = false }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  errorId?: string;
}) {
  const parsed = Number(value);
  const current = value.trim() && Number.isFinite(parsed) ? parsed : 80;
  const adjust = (delta: number) => onChange(String(Math.max(1, Math.min(99, Math.round(current) + delta))));
  return <div className={styles.field}>
    <span className={styles.label}>Warning level</span>
    <div className={errorId ? `${styles.control} ${guidanceStyles.invalid} ${guidanceStyles.attention}` : styles.control}>
      <button type="button" aria-label="Decrease warning level" disabled={disabled || current <= 1} onClick={() => adjust(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
      <div className={styles.reading}>
        <input type="number" inputMode="numeric" min="1" max="99" step="1" required
          aria-invalid={errorId ? true : undefined} aria-describedby={errorId}
          aria-label="Warning level percentage, from 1 to 99"
          value={value} disabled={disabled} onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => onChange(event.target.value)} />
        <span aria-hidden="true">%</span>
      </div>
      <button type="button" aria-label="Increase warning level" disabled={disabled || current >= 99} onClick={() => adjust(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
      </button>
    </div>
  </div>;
}
