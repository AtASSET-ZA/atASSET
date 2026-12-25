'use client';

import { useEffect, useState } from 'react';

import { brandResolver, type BasicIdentity } from '../../lib/basic-type-search';

type Identities = Record<string, BasicIdentity>;

// The website dialog forwards clicks to the original option button. Only
// associate the suggested identity for the lifetime of that click.
export const basicSelection = new WeakMap<HTMLButtonElement, BasicIdentity>();

const empty = new Set<string>();
type Result = { key: string; families: Set<string>; identities?: Identities; failed: boolean };

export function useBasicModelSearch(sector: string | undefined, input: string) {
  const [result, setResult] = useState<Result>();
  const q = input.trim().toLowerCase();
  const key = sector && q.length <= 100 && q.replace(/[^a-z0-9]/g, '').length >= 2
    ? new URLSearchParams({ sectorKey: sector, q }).toString() : '';

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/basic-model-search?' + key, { signal: controller.signal });
        if (!response.ok) throw new Error('Model lookup failed');
        const data: { families: string[]; identities?: Identities } = await response.json();
        if (!controller.signal.aborted) setResult({ key, families: new Set(data.families), identities: data.identities, failed: false });
      } catch {
        if (!controller.signal.aborted) setResult({ key, families: empty, failed: true });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  const pending = Boolean(key && result?.key !== key);
  return {
    pending,
    suggestion(family: string, brands: string[] = []): BasicIdentity | undefined {
      if (!sector || !q) return;
      const identity = result?.key === key ? result.identities?.[family] : undefined;
      if (identity?.brand) return identity;
      const { brand } = brandResolver(brands)(q);
      return brand ? { brand, model: '' } : undefined;
    },
    families: result?.key === key ? result.families : empty,
    message: pending ? 'Searching models…'
      : result?.key === key && result.failed ? 'Model search unavailable. Try the brand or asset type.' : '',
  };
}
