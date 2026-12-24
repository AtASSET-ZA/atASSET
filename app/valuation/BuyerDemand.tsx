'use client';

import { useId, useState, type ReactNode } from 'react';
import ValuationNumberDialog from './ValuationNumberDialog';
import styles from './BuyerDemand.module.css';

import ownerStyles from './OwnerGuidance.module.css';

export const generalDemandQuestion = 'How popular is this make and model generally?';
const ratings = ['Very low', 'Low', 'Average', 'High', 'Very high'] as const;
export const demandQuestion = 'How sought-after is this make and model in your market?';

export function demandSummary(rating: number) {
  return `${rating} / 5 · ${ratings[rating - 1]}`;
}

export function BuyerDemandChoices({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
  const groupName = useId();
  return (
    <div className={styles.panel}>
      <div className={styles.choices} role="radiogroup" aria-label="Buyer demand">
        {ratings.map((label, index) => {
          const rating = index + 1;
          return (
            <label key={rating} className={styles.option}>
              <input type="radio" name={groupName} value={rating} checked={value === rating}
                aria-label={`${rating} of 5, ${label}`} onChange={() => onChange(rating)} />
              <span className={styles.tile}>
                <strong>{rating}</strong>
                <span>{label}</span>
                {value === rating && <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4 10-10" /></svg>}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function BuyerDemandDialog({ savedRating, unsure, icon, onBack, onSave }: {
  savedRating: number; unsure: boolean; icon: ReactNode; onBack: () => void; onSave: (rating: number, unsure: boolean) => void;
}) {
  const [draft, setDraft] = useState(unsure ? -1 : savedRating);
  return (
    <ValuationNumberDialog titleId="buyer-demand-title" title="Buyer demand" icon={icon}
      hint={generalDemandQuestion}
      onBack={onBack} canContinue={draft === -1 || (Number.isInteger(draft) && draft >= 1 && draft <= ratings.length)}
      onContinue={() => onSave(draft === -1 ? 3 : draft, draft === -1)}>
      <BuyerDemandChoices value={draft} onChange={setDraft} />
      <button type="button" className={ownerStyles.unsure} aria-pressed={draft === -1}
        onClick={() => setDraft(-1)}>I’m not sure · Use average (3/5)</button>
    </ValuationNumberDialog>
  );
}
