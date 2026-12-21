'use client';

import { useSyncExternalStore } from 'react';
import type { WorkspaceCard, WorkspaceRole } from './workspace-navigation';

const changed = 'aim4price:workspace-visibility';
const sessionValues = new Map<string, string>();

function subscribe(callback: () => void) {
  window.addEventListener(changed, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener('storage', callback);
  };
}

export function useWorkspaceVisibility(userId: string | undefined, role: WorkspaceRole | null, cards: readonly WorkspaceCard[], subtype?: string | null) {
  const key = userId && role ? 'aim4price.workspace.hidden.' + userId + '.' + role : null;
  function read() {
    if (!key) return '';
    if (sessionValues.has(key)) return sessionValues.get(key)!;
    try { return window.localStorage.getItem(key) || ''; } catch { return ''; }
  }
  const raw = useSyncExternalStore(subscribe, read, () => '');
  let hidden: string[] = cards.filter(card => card.hiddenByDefault).map(card => card.key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const legacy = Array.isArray(parsed);
      const keys: unknown = legacy ? parsed : parsed?.hidden;
      if (Array.isArray(keys) && keys.every(key => typeof key === 'string')) {
        hidden = keys;
        // A saved licensing selection originally covered just four available cards.
        if (legacy && role === 'business' && subtype === 'licensing-services') {
          const original = ['shared','value','registers','marketplace'];
          hidden = cards.filter(card => !original.includes(card.key) || keys.includes(card.key === 'registers' ? 'register' : card.key)).map(card => card.key);
        } else if (role === 'business' && parsed?.version !== 2) {
          // Keep access visible when either of the old register cards was visible.
          hidden = keys.filter(key => key !== 'register' && (key !== 'registers' || keys.includes('register')));
        }
      }
    } catch { /* Fall back to industry defaults for invalid saved settings. */ }
  }
  function save(keys: string[] | null) {
    if (!key) return;
    const value = keys === null ? '' : JSON.stringify({version:2,hidden:keys});
    try {
      if (keys === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
      sessionValues.delete(key);
    } catch { sessionValues.set(key, value); }
    window.dispatchEvent(new Event(changed));
  }
  return { hidden, save, restore: () => save(null) };
}
