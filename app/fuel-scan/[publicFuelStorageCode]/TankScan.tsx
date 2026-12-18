'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import FuelLocationModal, { type FuelLocationCoordinates } from '../../../components/FuelLocationModal';
import { DesktopWorkspaceProvider } from '../../../components/DesktopWorkspace';
import { scanLocation } from '../../../lib/tank-scan-location';
import FuelClient from '../../fuel/fuel-client';
import TankScanPanel from '../../../components/TankScanPanel';
import panel from '../../../components/TankScanPanel.module.css';

type Props = {
  code: string; tankId: string; name: string; account: string;
  pinEnabled: boolean; startPin: boolean; resume: boolean; assetId: string;
};

export default function TankScan({ code, tankId, name, account, pinEnabled, startPin, resume, assetId }: Props) {
  const [location, setLocation] = useState<FuelLocationCoordinates | null>(null);
  const [ready, setReady] = useState(false);
  const [asset, setAsset] = useState(assetId);
  const [mode, setMode] = useState<'account' | 'choice' | 'pin' | 'operator'>(
    startPin && pinEnabled ? 'pin' : account ? 'account' : 'choice');
  const [pin, setPin] = useState('');
  const [visible, setVisible] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = 'tank-login:' + code;
  const endpoint = '/api/fuel-scan/storage/' + encodeURIComponent(code) + '/desktop';
  const capture = useCallback((point: FuelLocationCoordinates) => setLocation(point), []);

  useEffect(() => {
    // One short-lived handoff across the full-page website login. Never put GPS in a URL.
    if (resume) {
      try {
        const raw = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (raw) {
          const saved = JSON.parse(raw);
          setLocation(scanLocation(saved.location, 5 * 60_000));
          if (typeof saved.asset === 'string') setAsset(saved.asset);
        }
      } catch { /* Capture again if the handoff is missing or expired. */ }
      window.history.replaceState(null, '', window.location.pathname);
    }
    setReady(true);
  }, [key, resume]);

  function login() {
    try { sessionStorage.setItem(key, JSON.stringify({ location, asset })); } catch { /* Recapture after login. */ }
    window.location.assign('/auth?returnTo=' + encodeURIComponent('/fuel-scan/' + code) + '#login');
  }

  async function authenticate(event: FormEvent) {
    event.preventDefault();
    if (mode !== 'pin' || busy || !location) return;
    if (!/^\d{4,8}$/.test(pin)) {
      setInvalid(true);
      setError('Enter the 4 to 8 digit PIN for this tank.');
      return;
    }
    setInvalid(false);
    setError('');
    setVisible(false);
    try {
      scanLocation(location);
    } catch {
      setLocation(null);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(endpoint + '?action=unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tank-location': JSON.stringify(location) },
        body: JSON.stringify({ pin }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        if (response.status === 401) setInvalid(true);
        if (response.status === 429) {
          setError('Too many attempts. Wait a few minutes before trying again.');
        } else {
          setError(result?.error || 'Unable to verify the fuel PIN. Please try again.');
        }
        return;
      }
      setPin('');
      setMode('operator');
    } catch {
      setError('Unable to connect. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  function changeAccess() {
    setError('');
    setInvalid(false);
    setPin('');
    setVisible(false);
    setMode('choice');
    if (location) {
      try { scanLocation(location); } catch { setLocation(null); }
    }
  }

  if (!ready) return null;
  if (!location) return <FuelLocationModal tankScan subject={name} onReady={capture} onCancel={() => window.location.assign('/')} />;

  if (mode === 'account' || mode === 'operator') {
    const fuel = <FuelClient key={mode} addedByLabel={mode === 'account' ? account : 'Tank PIN'}
      scan={{ tankId, tankName: name, location, assetId: asset, pinEndpoint: mode === 'operator' ? endpoint : undefined,
        onAccessChange: changeAccess }} />;
    return mode === 'operator' ? <DesktopWorkspaceProvider workspace={null}>{fuel}</DesktopWorkspaceProvider> : fuel;
  }

  return (
    <TankScanPanel tank={name} title={mode === 'pin' ? 'Enter fuel PIN' : 'Tank access'}
      onClose={() => window.location.assign('/')}>
      {mode === 'pin' ? (
        <form className={panel.form} onSubmit={authenticate} noValidate>
          <div className={panel.pin}>
            <label htmlFor="tank-pin">Fuel PIN</label>
            <div className={panel.input}>
              <input id="tank-pin" type={visible ? 'text' : 'password'} inputMode="numeric" autoComplete="off"
                required pattern="[0-9]{4,8}" placeholder="4 to 8 digits" value={pin} disabled={busy}
                aria-invalid={invalid} aria-describedby={error ? 'tank-access-error' : undefined}
                onChange={event => {
                  const next = event.target.value.replace(/\s/g, '');
                  if (/^\d{0,8}$/.test(next)) setPin(next);
                  setInvalid(false);
                  setError('');
                }} />
              <button className={panel.reveal} type="button" disabled={busy} aria-controls="tank-pin"
                onClick={() => setVisible(current => !current)}>{visible ? 'Hide' : 'Show'}</button>
            </div>
          </div>
          {error && <p id="tank-access-error" role="alert" className={panel.error}>{error}</p>}
          <div className={panel.actions}>
            <button type="button" disabled={busy} onClick={changeAccess}>Back</button>
            <button type="submit" disabled={busy} className={panel.primary}>{busy ? 'Checking…' : 'Continue'}</button>
          </div>
        </form>
      ) : (
        <div className={panel.options}>
          {pinEnabled && <button type="button" className={panel.option} onClick={() => setMode('pin')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <rect x="4" y="10" width="16" height="12" rx="3" /><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v3" />
            </svg>
            <strong>Use fuel PIN</strong>
            <small>Enter the PIN for this tank.</small>
          </button>}
          <button type="button" className={panel.option} onClick={account ? () => setMode('account') : login}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            <strong>{account ? 'Use account' : 'Log in'}</strong>
            <small>{account || 'Use your atASSET account.'}</small>
          </button>
        </div>
      )}
    </TankScanPanel>
  );
}
