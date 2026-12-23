'use client';

import type { FormEvent } from 'react';
import TankScanPanel from './TankScanPanel';
import panel from './TankScanPanel.module.css';

export function normalizeOperatorName(value: string): string {
  return value.replace(/\s+/g, " ").slice(0, 80);
}

type Props = {
  name: string;
  busy: boolean;
  error?: string | null;
  pin: string;
  pinVisible: boolean;
  namePlaceholder?: string;
  operatorName: string;
  setPin: (value: string) => void;
  setPinVisible: (visible: boolean) => void;
  setOperatorName: (value: string) => void;
  clearError: () => void;
  back: () => void;
  handlePinSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export default function AssetPinDialog({
  name, namePlaceholder = "Scanner’s name", busy, error, pin, pinVisible, operatorName, setPin, setPinVisible,
  setOperatorName, clearError, back, handlePinSubmit,
}: Props) {
  return (
    <TankScanPanel tankAccess title="Enter PIN" tank={name} onClose={busy ? undefined : back}>
      <form className={`${panel.form} ${panel.assetPinForm}`} onSubmit={handlePinSubmit}>
        <div className={panel.pin}>
          <label htmlFor="asset-pin">PIN</label>
          <div className={panel.input}>
            <input id="asset-pin" type={pinVisible ? 'text' : 'password'} inputMode="numeric" autoComplete="off"
              placeholder="4 to 8 digits" value={pin} disabled={busy}
              onChange={event => { const value = event.target.value.replace(/\s/g, ''); if (/^\d{0,8}$/.test(value)) setPin(value); clearError(); }} />
            <button type="button" className={panel.reveal} onClick={() => setPinVisible(!pinVisible)}>{pinVisible ? 'Hide' : 'Show'}</button>
          </div>
        </div>
        <label className={panel.pin}>Your name
          <span className={panel.input}><input autoComplete="name" placeholder={namePlaceholder} disabled={busy} value={operatorName}
            onChange={event => setOperatorName(normalizeOperatorName(event.target.value))} /></span>
        </label>
        {error && <p className={panel.error} role="alert">{error}</p>}
        <div className={panel.actions}>
          <button type="button" data-local-step-style="" disabled={busy} onClick={back}>Back</button>
          <button type="submit" data-local-step-style="" disabled={busy} className={panel.primary}>{busy ? 'Checking…' : 'Continue'}</button>
        </div>
      </form>
    </TankScanPanel>
  );
}
