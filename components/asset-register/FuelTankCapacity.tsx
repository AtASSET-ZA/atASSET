'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import styles from '../../app/asset-register/page.module.css';

export type CapacityField = {
  saveBeforeLeaving: (proceed: () => void) => boolean;
};

// Capacity lives in the fuel ledger. Only write a value the owner actually changed.
const FuelTankCapacity = forwardRef<CapacityField, { assetId: string }>(function FuelTankCapacity({ assetId }, ref) {
  const saved = useRef<string | undefined>(undefined);
  const saving = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch('/api/fuel?capacityAsset=' + encodeURIComponent(assetId),
        { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (controller.signal.aborted) return;
      saved.current = String(data.litres ?? '');
      setDraft(saved.current);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError('Could not load capacity. Reopen to try again.');
    });
    return () => controller.abort();
  }, [assetId]);

  useImperativeHandle(ref, () => ({
    saveBeforeLeaving(proceed) {
      if (saving.current) return true;
      if (draft === undefined || draft === saved.current) return false;
      const value = draft.trim();
      const litres = value ? Number(value.replace(',', '.')) : null;
      if (litres !== null && (!/^\d+([.,]\d{1,3})?$/.test(value) || litres <= 0 || litres >= 1e9)) {
        setError('Enter positive litres with up to three decimal places.');
        input.current?.focus();
        return true;
      }
      saving.current = true;
      setBusy(true);
      setError('');
      async function save() {
        try {
          const response = await fetch('/api/fuel', {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assetId, litres }),
          });
          if (!response.ok) throw Error();
          saved.current = draft;
        } catch {
          setError('Could not save capacity. Try again or restore the previous value.');
          return;
        } finally {
          saving.current = false;
          setBusy(false);
        }
        if (input.current) proceed();
      }
      void save();
      return true;
    },
  }), [assetId, draft]);

  return <label className={styles.field}>
    <span>Fuel tank capacity (L)</span>
    <input ref={input} inputMode="decimal" placeholder={draft === undefined ? (error ? 'Unavailable' : 'Loading…') : 'Optional'}
      disabled={busy || draft === undefined} value={draft ?? ''} aria-invalid={Boolean(error)}
      onChange={event => { setDraft(event.target.value); setError(''); }} />
    {error && <small role="alert">{error}</small>}
  </label>;
});

export default FuelTankCapacity;
