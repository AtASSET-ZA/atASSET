'use client';

import { useId, useState } from 'react';
import styles from './FuelGuidance.module.css';

export type FuelErrors = Record<string, string | undefined>;
export type FuelGuide = ReturnType<typeof useFuelGuidance>;
export const fuelNext = styles.next;

// Supply errors in screen order. The same rules guide entry and guard navigation.
export function useFuelGuidance(errors: FuelErrors, review = false) {
  const prefix = useId();
  const [attempted, setAttempted] = useState(false);
  const first = Object.keys(errors).find(key => errors[key]);
  const visible = attempted || review;

  function field(key: string, base = '') {
    const invalid = visible && !!errors[key];
    const cue = invalid ? styles.invalid : key === first ? styles.next : '';
    return {
      className: [base, cue].filter(Boolean).join(' ') || undefined,
      'data-fuel-control': prefix + key,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? prefix + key + '-error' : undefined,
    };
  }

  function hint(key: string) {
    return visible && errors[key]
      ? <small className={styles.hint} id={prefix + key + '-error'} role="alert">{errors[key]}</small>
      : null;
  }

  function reject(key: string) {
    setAttempted(true);
    // Wait for a returned step or a newly rendered error to be in the dialog.
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`[data-fuel-control="${prefix + key}"]`);
      if (!field) return;
      const control = field.matches('input, button, select, textarea') ? field
        : field.querySelector<HTMLElement>('input:not([type=file], :disabled)')
          ?? (field.hasAttribute('tabindex') ? field : field.querySelector<HTMLElement>('button:not(:disabled)'));
      control?.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'nearest' });
    });
  }

  function validate() {
    if (first) { reject(first); return false; }
    setAttempted(false);
    return true;
  }

  return { field, hint, validate, reject, reset: () => setAttempted(false), action: first ? '' : fuelNext };
}
