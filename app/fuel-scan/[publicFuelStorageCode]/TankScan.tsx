'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState, type FormEvent } from 'react';
import { DesktopWorkspaceProvider } from '../../../components/DesktopWorkspace';
import FuelClient from '../../fuel/fuel-client';
import QrAccessChoices from '../../../components/QrAccessChoices';
import TankScanPanel from '../../../components/TankScanPanel';
import panel from '../../../components/TankScanPanel.module.css';

type Props = {
  code: string; tankId: string; name: string; account: string;
  pinEnabled: boolean; startPin: boolean; resume: boolean; assetId: string;
};

export default function TankScan({ code, tankId, name, account, pinEnabled, startPin, resume, assetId }: Props) {
  const [finishedTank, setFinishedTank] = useState(name);
  const [ready, setReady] = useState(false);
  const [asset, setAsset] = useState(assetId);
  const [mode, setMode] = useState<'account' | 'choice' | 'pin' | 'operator' | 'finished'>(
    startPin && pinEnabled ? 'pin' : account ? 'account' : 'choice');
  const [pin, setPin] = useState('');
  const [visible, setVisible] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = 'tank-login:' + code;
  const endpoint = '/api/fuel-scan/storage/' + encodeURIComponent(code) + '/desktop';

  useEffect(() => {
    // One short-lived handoff across the full-page website login. Keep only the selected asset.
    if (resume) {
      try {
        const raw = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (raw) {
          const saved = JSON.parse(raw);
          const age = Date.now() - saved.createdAt;
          if (age >= 0 && age < 5 * 60_000 && typeof saved.asset === 'string') setAsset(saved.asset);
        }
      } catch { /* Continue without preselecting an asset. */ }
      window.history.replaceState(null, '', window.location.pathname);
    }
    setReady(true);
  }, [key, resume]);

  function login() {
    try { sessionStorage.setItem(key, JSON.stringify({ createdAt: Date.now(), asset })); } catch { /* Asset selection is optional. */ }
    window.location.assign('/auth?returnTo=' + encodeURIComponent('/fuel-scan/' + code) + '#login');
  }

  async function authenticate(event: FormEvent) {
    event.preventDefault();
    if (mode !== 'pin' || busy) return;
    if (!/^\d{4,8}$/.test(pin)) {
      setInvalid(true);
      setError('Enter the 4 to 8 digit PIN for this tank.');
      return;
    }
    setInvalid(false);
    setError('');
    setVisible(false);
    setBusy(true);
    try {
      const response = await fetch(endpoint + '?action=unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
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
  }

  async function finish(tank: string) {
    if (mode === 'operator') {
      const response = await fetch(endpoint + '?action=finish', { method: 'POST' });
      if (!response.ok || !(await response.json()).ok) throw new Error('Unable to end tank access.');
    }
    setFinishedTank(tank);
    setMode('finished');
  }

  if (!ready) return null;
  if (mode === 'finished') return <TankScanPanel title="Thank you!" tank={finishedTank} />;

  if (mode === 'account' || mode === 'operator') {
    const fuel = <FuelClient key={mode} addedByLabel={mode === 'account' ? account : 'Tank PIN'}
      scan={{ tankId, tankName: name, onFinish: finish, assetId: asset, pinEndpoint: mode === 'operator' ? endpoint : undefined,
        onAccessChange: changeAccess }} />;
    return mode === 'operator' ? <DesktopWorkspaceProvider workspace={null}>{fuel}</DesktopWorkspaceProvider> : fuel;
  }

  // The QR entry screens are viewport controls. Mount after ready, outside
  // the zoomable workspace, just like the phone rotation prompt.
  return createPortal(
    <TankScanPanel tankAccess tank={name} title={mode === 'pin' ? 'Enter fuel PIN' : 'Tank access'}
      onClose={busy ? undefined : mode === 'pin' ? changeAccess : () => window.location.assign('/')}>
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
            <button data-local-step-style="" type="button" disabled={busy} onClick={changeAccess}>Back</button>
            <button data-local-step-style="" type="submit" disabled={busy} className={panel.primary}>{busy ? 'Checking…' : 'Continue'}</button>
          </div>
        </form>
      ) : (
        <QrAccessChoices kind="tank" account={account}
          onPin={pinEnabled ? () => setMode('pin') : undefined}
          onLogin={account ? () => setMode('account') : login} />
      )}
    </TankScanPanel>,
    document.body,
  );
}
