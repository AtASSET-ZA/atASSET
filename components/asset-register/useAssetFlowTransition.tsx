'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './AssetFlowTransition.module.css';

export function FlowFeedback({ label, passive }: { label: string; passive?: boolean }) {
  return (
    <div className={styles.cover} style={passive ? {pointerEvents: "none"} : undefined} role="status" aria-live="polite">
      <span className={styles.badge}><i aria-hidden="true" />{label}</span>
    </div>
  );
}

// Key by step so validation and ordinary field edits never replay the indicator.
export function StepFeedback({ label }: { label: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 250);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <FlowFeedback passive label={label} /> : null;
}

export function useAssetFlowTransition(duration = 500) {
  const [pending, setPending] = useState<{ dialog: Element; label: string } | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  function start(source: Element | null, label: string, proceed: () => void) {
    if (timer.current !== null) return;
    const dialog = source?.closest('[role="dialog"]');
    if (!dialog) return proceed();
    setPending({ dialog, label });
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setPending(null);
      if (dialog.isConnected) proceed();
    }, duration);
  }

  const feedback = pending && createPortal(
    <FlowFeedback label={pending.label} />,
    pending.dialog,
  );
  return { start, feedback, pending: Boolean(pending) };
}
