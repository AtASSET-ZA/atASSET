'use client';

import { useEffect, useId, useState } from 'react';
import pulse from './RegisterFieldPulse.module.css';
import styles from './ManualField.module.css';

// Each field has its own lifetime. The shortcut helper intentionally cancels
// other pulses, which would leave only the last amount highlighted here.
export function useManualField(active: boolean, value: string, problem: string) {
  const id = useId();
  const [settled, setSettled] = useState(false);
  const [attempted, setAttempted] = useState(false);
  useEffect(() => {
    if (!active) {
      setSettled(false);
      setAttempted(false);
      return;
    }
    const timer = window.setTimeout(() => setSettled(true), 6000);
    return () => window.clearTimeout(timer);
  }, [active]);

  const invalid = active && attempted && Boolean(problem);
  const pulsing = active && !settled && !invalid && !value.trim();
  const errorId = id + '-error';
  return {
    input: active ? {
      id,
      'aria-required': true,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? errorId : undefined,
      onInput: () => { setSettled(true); setAttempted(false); },
    } : {},
    ring: pulsing ? pulse.target : invalid ? styles.invalid : '',
    pulse: pulsing ? '' : undefined,
    error: invalid ? <small className={styles.error} id={errorId} role="alert">{problem}</small> : null,
    check() {
      if (!active || !problem) return true;
      setAttempted(true);
      setSettled(true);
      return false;
    },
    focus() {
      const input = document.getElementById(id);
      input?.focus({preventScroll: true});
      input?.scrollIntoView({block:'nearest', inline:'nearest'});
    },
  };
}

export function checkManualFields(...fields: ReturnType<typeof useManualField>[]) {
  const invalid = fields.filter(field => !field.check());
  invalid[0]?.focus();
  return !invalid.length;
}
