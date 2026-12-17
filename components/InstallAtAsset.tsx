'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { runningAsApp, installInstructions, requestAppInstall } from '../lib/web-app-install';
import styles from './team/team.module.css';

export default function InstallAtAsset({ label = 'Install atASSET', primary = false, icon }: { label?: string; primary?: boolean; icon?: ReactNode }) {
  const [installed, setInstalled] = useState(true);
  const [guidance, setGuidance] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
    const update = () => setInstalled(runningAsApp());
    update();
    standalone.addEventListener('change', update);
    window.addEventListener('appinstalled', update);
    window.addEventListener('pageshow', update);
    return () => {
      standalone.removeEventListener('change', update);
      window.removeEventListener('appinstalled', update);
      window.removeEventListener('pageshow', update);
    };
  }, []);

  async function install() {
    setPromptOpen(true);
    setGuidance('');
    const outcome = await requestAppInstall();
    if (outcome === 'instructions') setGuidance(installInstructions());
    setPromptOpen(false);
  }

  if (installed) return null;
  return <div>
    <button type="button" className={primary ? styles.primary : styles.button} disabled={promptOpen} onClick={install}>{icon}{label}</button>
    {guidance && <p role="status">{guidance}</p>}
  </div>;
}
