'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './contact-us.module.css';

export default function CopyContact({ value, label }: { value: string; label: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copied = status === 'copied';

  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), copied ? 2200 : 8000);
    return () => clearTimeout(timer);
  }, [status, copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      // In browsers without clipboard permission, leave the value selectable.
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
      setStatus('manual');
    }
  }

  return (
    <span className={styles.detail}>
      <span ref={text} className={status === 'manual' ? styles.selectable : undefined}>{value}</span>
      <button
        type="button"
        className={styles.copyButton}
        aria-label={`Copy ${label}`}
        data-tooltip={`Copy ${label}`}
        onClick={copy}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {copied ? <path d="m4 12 5 5L20 6" /> : <>
            <rect x="3" y="9" width="12" height="12" rx="2" />
            <path d="M9 9V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4" />
          </>}
        </svg>
      </button>
      <span className={styles.status} role="status">
        {copied ? 'Copied' : status === 'manual' ? 'Copy the selected text manually.' : ''}
      </span>
    </span>
  );
}
