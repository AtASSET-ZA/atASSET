'use client';
import { useEffect, useRef, useState } from 'react';
import type { BudgetSuggestion } from '../../lib/cost-budgets';

type Result = { key: string; rows: BudgetSuggestion[]; failed?: boolean };

// Keep the same preview through review. Stale requests must never change another selection.
export function useBudgetSuggestions(request: typeof fetch, key: string) {
  const latestRequest = useRef(request);
  latestRequest.current = request;
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (!key) { setResult(undefined); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let active = true;
    void latestRequest.current('/api/my-invoices/budgets/suggestions', {
      method: 'POST', credentials: 'include', cache: 'no-store',
      signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: key,
    }).then(async response => {
      if (!response.ok) throw Error();
      const { suggestions } = await response.json();
      if (!Array.isArray(suggestions)) throw Error();
      if (active) setResult({ key, rows: suggestions });
    }).catch(() => {
      if (active) setResult({ key, rows: [], failed: true });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [key]);
  return result?.key === key ? result : undefined;
}

export function suggestionBasis(suggestion: BudgetSuggestion, annual: boolean, shared: boolean) {
  const { months, projected } = suggestion;
  const span = shared && months < 12 ? 'at least ' + months : String(months);
  const history = span + ' completed ' + (months === 1 ? 'month' : 'months');
  if (!annual) return 'Monthly average over ' + history + (shared ? ' per asset' : '');
  return projected ? 'Annual projection from ' + history + (shared ? ' per asset' : '')
    : 'Total spent over the last 12 completed months';
}
