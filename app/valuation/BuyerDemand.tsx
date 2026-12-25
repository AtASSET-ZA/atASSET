'use client';

import { useId, useState, type ReactNode } from 'react';
import ValuationNumberDialog, { DialogAlternative } from './ValuationNumberDialog';
import styles from './BuyerDemand.module.css';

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

export function BuyerDemandDialog({ savedRating, assumed, icon, onBack, onSave }: {
  savedRating: number; assumed: boolean; icon: ReactNode; onBack: () => void; onSave: (rating: number, assumed: boolean) => void;
}) {
  const [draft, setDraft] = useState(savedRating);
  const [useAverage, setUseAverage] = useState(assumed);
  return (
    <ValuationNumberDialog titleId="buyer-demand-title" title="Buyer demand" icon={icon}
      hint="How popular is this make and model generally? Current selling conditions are assessed separately."
      onBack={onBack} canContinue={Number.isInteger(draft) && draft >= 1 && draft <= ratings.length} onContinue={() => onSave(draft, useAverage)}>
      <BuyerDemandChoices value={useAverage ? 0 : draft} onChange={value => { setUseAverage(false); setDraft(value); }} />
      <DialogAlternative icon="unknown" onClick={() => { setUseAverage(true); setDraft(3); }}>
        {useAverage ? 'Average demand assumed (3/5)' : 'I’m not sure — use average demand'}
      </DialogAlternative>
    </ValuationNumberDialog>
  );
}
