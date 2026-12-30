'use client';

import { useRef, useState } from 'react';
import type { BudgetSuggestion } from '../../lib/cost-budgets';
import { budgetAmountLabel as money } from '../../lib/budget-tracking';
import { validLimit, limitValue } from '../../lib/budget-limits';
import styles from '../my-invoices/page.module.css';
import fuel from '../fuel/page.module.css';
import guidance from '../../components/FuelGuidance.module.css';

export function Calculation({ suggestion, annual, assets }: {
  suggestion: BudgetSuggestion;
  annual: boolean;
  assets?: ReadonlyMap<string, string>;
}) {
  const { history, amount } = suggestion;
  if (!history?.length) return null;
  const multiple = history.length > 1;
  const total = history.reduce((sum, item) => sum + Math.round(item.total * 100), 0) / 100;
  return <details className={styles.limitCalculation}>
    <summary>How is this calculated?</summary>
    <p>Only completed months count, including quiet months since the first cost. We use up to 12 months.</p>
    <strong>Past spending · {money(total)}</strong>
    <ul>
      {history.map(row => {
        const project = annual && row.months < 12;
        return <li key={row.assetId}>
          {multiple && <strong>{assets?.get(row.assetId) ?? 'Asset'} · </strong>}
          {annual && !project ? money(row.total) + ' over 12 months'
            : money(row.total) + ' ÷ ' + row.months + (row.months === 1 ? ' month' : ' months') + (project ? ' × 12' : '')}
        </li>;
      })}
    </ul>
    <strong>{annual ? suggestion.projected ? 'Projected annual limit' : 'Annual limit' : 'Monthly average'} · {money(amount)}</strong>
    {multiple && <p>Each asset is calculated separately, then added before rounding.</p>}
  </details>;
}

export function FillBlanks({ count, format, apply, disabled }: {
  count: number;
  disabled: boolean;
  format: (text: string) => string;
  apply: (text: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  function confirm() {
    if (!validLimit(limitValue(text))) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    dialog.current?.close();
    apply(text);
  }
  return <>
    <button type="button" className={styles.fillEmpty} disabled={disabled || !count} onClick={() => {
      dialog.current?.showModal();
      input.current?.focus();
    }}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="7" width="14" height="14" rx="3" /><path d="M7 7V6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-1" />
      </svg>
      Fill empty amounts
    </button>
    <dialog className={fuel.slipDiscard} ref={dialog} aria-labelledby="blank-limits-title" onClose={() => {
      setInvalid(false);
      setText('');
    }}>
      <div className={fuel.modalHeader}>
        <h3 id="blank-limits-title">Fill empty amounts</h3>
        <button type="button" data-modal-close="true" aria-label="Close remaining amounts" onClick={() => dialog.current?.close()}>×</button>
      </div>
      <p>Apply one limit to {count === 1 ? 'the last empty field' : count + ' empty fields'}. Existing amounts stay the same.</p>
      <div className={styles.budgetLimitGrid}>
        <div className={styles.budgetField}>
          <label htmlFor="fill-budget-amount">Limit per asset</label>
          <div className={[styles.budgetMoneyInput, invalid ? guidance.invalid + ' ' + guidance.attention : ''].join(' ')}>
            <span aria-hidden="true">R</span>
            <input id="fill-budget-amount" inputMode="decimal" type="text" ref={input} placeholder="Enter amount"
              aria-invalid={invalid || undefined} aria-describedby={invalid ? 'fill-budget-error' : undefined}
              value={text} onChange={event => { setText(format(event.target.value)); setInvalid(false); }}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }} />
          </div>
          {invalid && <p id="fill-budget-error" role="alert">Enter a limit from R 1 to R 999 999 999 999,99.</p>}
        </div>
      </div>
      <div className={[fuel.deleteConfirmActions, styles.fillLimitActions].join(' ')}>
        <button type="button" className={fuel.secondaryButton} onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="button" className={styles.primaryButton} onClick={confirm}>Apply</button>
      </div>
    </dialog>
  </>;
}
