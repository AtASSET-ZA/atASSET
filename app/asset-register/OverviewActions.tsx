'use client';

import { createContext, useState, type ReactNode } from 'react';

export type BudgetWarning = {id: string; assetId: string; status: 'warning' | 'over_budget'; periodKey?: string};
export type AssetActions = {
  estimate?: 'details' | 'update';
  suggestion: boolean;
  correction?: {id: string; valuation: boolean; headline: string};
  open: (action: 'problem' | 'licence' | 'estimate' | 'suggestion', issueId: string) => void;
};
export type RegisterActions = {
  byAsset: Map<string, AssetActions>;
  owner: boolean;
  budgets: BudgetWarning[];
  budgetState: 'loading' | 'ready' | 'error';
};

export const Actions = createContext<RegisterActions | null>(null);
export const PublishActions = createContext<((value: RegisterActions | null) => void) | null>(null);

// Keep permissions, budget data and the original editors scoped to this register.
export default function OverviewActions({children}: {children: ReactNode}) {
  const [actions, publish] = useState<RegisterActions | null>(null);
  return <PublishActions.Provider value={publish}>
    <Actions.Provider value={actions}>{children}</Actions.Provider>
  </PublishActions.Provider>;
}
