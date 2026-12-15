'use client';

import { useEffect, useState } from 'react';
import { costCategories } from '../../../lib/cost-categories';
import AccountActionIcon from '../AccountActionIcon';
import styles from './accounting.module.css';

const categories = [...costCategories].sort((a, b) => a.label.localeCompare(b.label, 'en-ZA'));

export default function CostCodes() {
  const [feedback, setFeedback] = useState<{ code: string; copied: boolean } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), feedback.copied ? 1800 : 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback({ code, copied: true });
    } catch {
      setFeedback({ code, copied: false });
    }
  }

  return <>
    <p className={styles.copyHint} role="status">
      {!feedback ? 'Click a code to copy' : feedback.copied ? `Copied ${feedback.code}` :
        <>Copy manually: <code>{feedback.code}</code></>}
    </p>
    <dl className={styles.codeList} aria-label="Cost categories and codes">
      {categories.map(({ label, code }) => (
        <div key={code}>
          <dt>{label}</dt>
          <dd>
            <button type="button" onClick={() => copy(code)} aria-label={`Copy ${code} for ${label}`}>
              <code>{code}</code>
              {feedback?.copied && feedback.code === code
                ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m4 12 5 5 11-11" /></svg>
                : <AccountActionIcon name="copy" />}
            </button>
          </dd>
        </div>
      ))}
    </dl>
  </>;
}
