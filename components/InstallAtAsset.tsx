'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { isAppInstalled, installInstructions, requestAppInstall } from '../lib/web-app-install';
import styles from './team/team.module.css';

export default function InstallAtAsset({ label = 'Install atASSET', primary = false, icon, buttonClassName }: {
  label?: string;
  primary?: boolean;
  icon?: ReactNode;
  buttonClassName?: string;
}) {
  const [installed, setInstalled] = useState(true);
  const [guidance, setGuidance] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
    const update = () => setInstalled(isAppInstalled());
    update();
    standalone.addEventListener('change', update);
    window.addEventListener('appinstalled', update);
    window.addEventListener('pageshow', update);
    window.addEventListener('storage', update);
    return () => {
      standalone.removeEventListener('change', update);
      window.removeEventListener('appinstalled', update);
      window.removeEventListener('pageshow', update);
      window.removeEventListener('storage', update);
    };
  }, []);

  async function install() {
    setPromptOpen(true);
    setGuidance('');
    const outcome = await requestAppInstall();
    if (outcome === 'accepted') setInstalled(true);
    if (outcome === 'instructions') setGuidance(installInstructions());
    setPromptOpen(false);
  }

  if (installed) return null;
  return <div>
    <button type="button" className={buttonClassName ?? (primary ? styles.primary : styles.button)} disabled={promptOpen} onClick={install}>{icon}{label}</button>
    {guidance && <p role="status">{guidance}</p>}
  </div>;
}
