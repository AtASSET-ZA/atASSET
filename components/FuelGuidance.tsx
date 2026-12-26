'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './FuelGuidance.module.css';

export type FuelErrors = Record<string, string | undefined>;
export type FuelGuide = ReturnType<typeof useFuelGuidance>;
type Prompts = Record<string, boolean>;
export const fuelNext = styles.next;

// Prompts follow the order of the visible inputs. Only errors block continuation.
export function useFuelGuidance(errors: FuelErrors, review = false, prompts: Prompts = {}) {
  const prefix = useId();
  const [attempted, setAttempted] = useState(false);
  const [through, setThrough] = useState(-1);
  const [typing, setTyping] = useState(false);
  const [rejection, setRejection] = useState<{ key: string; message: string } | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(idle.current), []);

  const issues = rejection ? { ...errors, [rejection.key]: rejection.message } : errors;
  const first = Object.keys(issues).find(key => issues[key]);
  const visible = attempted || review;
  const order = Object.keys(prompts);
  const next = visible && first ? first : order.find((key, index) =>
    issues[key] || (index > through && prompts[key])) ?? first;

  function finishTyping() {
    clearTimeout(idle.current);
    setTyping(false);
  }

  function reset() {
    finishTyping();
    setThrough(-1);
    setAttempted(false);
    setRejection(null);
  }

  function clearRejection(...keys: string[]) {
    setRejection(current => current && keys.includes(current.key) ? null : current);
  }

  function field(key: string, base = '', { choice = false, populated = false } = {}) {
    const invalid = (visible || populated) && !!issues[key];
    const index = order.indexOf(key);
    const cue = choice ? '' : invalid ? styles.invalid : !typing && key === next ? styles.next : '';
    return {
      className: [base, cue, !choice && invalid && !typing && key === first && styles.attention].filter(Boolean).join(' ') || undefined,
      'data-fuel-control': prefix + key,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? prefix + key + '-error' : undefined,
      onFocusCapture: () => {
        if (index > 0) setThrough(current => Math.max(current, index - 1));
      },
      onInput: (event: React.FormEvent<HTMLElement>) => {
        if (rejection?.key === key) setRejection(null);
        if (choice || !event.currentTarget.matches('input:not([type=radio], [type=checkbox], [type=file]), textarea')) return;
        // A first digit can make a value valid while the user is still typing.
        clearTimeout(idle.current);
        setTyping(true);
        idle.current = setTimeout(() => setTyping(false), 1100);
      },
      onBlurCapture: () => {
        finishTyping();
        if (index >= 0) setThrough(current => Math.max(current, index));
      },
    };
  }

  function hint(key: string, populated = false) {
    return (visible || populated) && issues[key]
      ? <small className={styles.hint} id={prefix + key + '-error'} role="alert">{issues[key]}</small>
      : null;
  }

  function reject(key: string, message?: string) {
    finishTyping();
    setAttempted(true);
    if (message) setRejection({ key, message });
    // Wait for a returned step or a newly rendered error to be in the dialog.
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-fuel-control="${prefix + key}"]`);
      if (!target) return;
      const control = target.matches('input, button, select, textarea') ? target
        : target.querySelector<HTMLElement>('input:not([type=file], :disabled)')
          ?? (target.hasAttribute('tabindex') ? target : target.querySelector<HTMLElement>('button:not(:disabled)'));
      control?.focus({ preventScroll: true });
      // Keep a wrapping field's label and error visible together on narrow screens.
      (target.closest('label') ?? target).scrollIntoView({ block: 'nearest' });
    });
  }

  function validate() {
    if (first) { reject(first); return false; }
    reset();
    return true;
  }

  return { field, hint, validate, reject, reset, clearRejection, typing, action: typing || next ? '' : fuelNext };
}
