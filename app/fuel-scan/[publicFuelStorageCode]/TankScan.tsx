'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import FuelLocationModal, { type FuelLocationCoordinates } from '../../../components/FuelLocationModal';
import { DesktopWorkspaceProvider } from '../../../components/DesktopWorkspace';
import { scanLocation } from '../../../lib/tank-scan-location';
import FuelClient from '../../fuel/fuel-client';
import styles from '../../fuel/page.module.css';
import accountStyles from '../../account/page.module.css';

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
    setError('');
    setBusy(true);
    try {
      const response = await fetch(endpoint + '?action=unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tank-location': JSON.stringify(location) },
        body: JSON.stringify({ pin }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Check the fuel PIN.');
      setPin('');
      setMode('operator');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify the PIN.');
    } finally { setBusy(false); }
  }

  if (!ready) return null;
  if (!location) return <FuelLocationModal subject={name} onReady={capture} onCancel={() => window.location.assign('/')} />;

  if (mode === 'account' || mode === 'operator') {
    const fuel = <FuelClient key={mode} addedByLabel={mode === 'account' ? account : 'Tank PIN'}
      scan={{ tankId, location, assetId: asset, pinEndpoint: mode === 'operator' ? endpoint : undefined,
        onAccessChange: () => { setError(''); setMode('choice'); } }} />;
    return mode === 'operator' ? <DesktopWorkspaceProvider workspace={null}>{fuel}</DesktopWorkspaceProvider> : fuel;
  }

  return <div className={styles.modalOverlay + ' ' + styles.accountFuelBackdrop} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="tank-scan-title">
    <form className={styles.modalCard + ' ' + styles.accountFuelModal + ' ' + accountStyles.modalTheme} onSubmit={authenticate}>
      <div className={styles.modalHeader}>
        <h2 id="tank-scan-title">{name}</h2>
        <button type="button" data-modal-close="true" aria-label="Close dialog" className={accountStyles.modalCloseButton}
          onClick={() => window.location.assign('/')}>×</button>
      </div>
      {mode === 'pin' && <label className={styles.storageNameField}>Fuel PIN
        <span className={styles.storageInput}><input type="password" inputMode="numeric" autoComplete="off" required
          pattern="[0-9]{4,8}" maxLength={8} placeholder="4 to 8 digits" value={pin}
          onChange={event => setPin(event.target.value.replace(/\D/g, ''))} /></span>
      </label>}
      {error && <p role="alert" className={styles.noticeError}>{error}</p>}
      <div className={styles.fuelModalFooter}>
        {mode === 'pin' ? <>
          <button type="button" disabled={busy} className={styles.fuelModalCancelButton} onClick={() => { setMode('choice'); setError(''); setPin(''); }}>Back</button>
          <button type="submit" disabled={busy || pin.length < 4} className={styles.fuelModalPrimaryButton}>{busy ? 'Checking…' : 'Continue'}</button>
        </> : <>
          {pinEnabled && <button type="button" className={styles.fuelModalCancelButton} onClick={() => setMode('pin')}>Use fuel PIN</button>}
          <button type="button" className={styles.fuelModalPrimaryButton} onClick={account ? () => setMode('account') : login}>{account ? 'Use account' : 'Log in'}</button>
        </>}
      </div>
    </form>
  </div>;
}
