'use client';

import { createContext } from 'react';

export type SummaryJump = {
  assetId: string;
  field?: string;
  onReturn: () => void;
  signal?: AbortSignal;
};

export const SummaryJumpContext = createContext<SummaryJump | null>(null);
