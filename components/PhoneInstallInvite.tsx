'use client';

import { useEffect, useState } from 'react';
import { hasShown, installDelay, markShown } from '../lib/phone-prompts';
import { phoneDialogOpen } from '../lib/website-phone';
import { canOfferInstall, isAppInstalled, installInstructions, requestAppInstall } from '../lib/web-app-install';
import styles from './SiteWorkspaceZoom.module.css';

export default function PhoneInstallInvite() {
  const [stage, setStage] = useState<'waiting' | 'invite' | 'prompt' | 'instructions' | 'closed'>('waiting');

  useEffect(() => {
    if (stage !== 'waiting' || hasShown('install') || !hasShown('guide')) return;
    let timer = 0;
    function check() {
      clearTimeout(timer);
      if (document.hidden || hasShown('install') || !canOfferInstall()) return;
      const delay = installDelay();
      if (delay > 0) {
        timer = window.setTimeout(check, delay);
        return;
      }
      // Defer while a field or menu needs the space. Keep the original deadline.
      if ((window.visualViewport?.height ?? innerHeight) < 280 || phoneDialogOpen() ||
        document.documentElement.hasAttribute('data-phone-editing') ||
        document.querySelector('input:focus, textarea:focus, select:focus, [contenteditable]:focus, [aria-expanded="true"][aria-haspopup]')) {
        timer = window.setTimeout(check, 500);
        return;
      }
      setStage('invite');
    }
    // The early capture listener stores the native prompt before this check.
    window.addEventListener('beforeinstallprompt', check);
    document.addEventListener('visibilitychange', check);
    check();
    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [stage]);

  useEffect(() => {
    function installed() {
      if (isAppInstalled()) setStage('closed');
    }
    window.addEventListener('appinstalled', installed);
    window.addEventListener('storage', installed);
    return () => {
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('storage', installed);
    };
  }, []);

  function dismiss() {
    markShown('install');
    setStage('closed');
  }

  async function install() {
    markShown('install');
    setStage('prompt');
    const outcome = await requestAppInstall();
    setStage(outcome === 'instructions' ? 'instructions' : 'closed');
  }

  if (stage !== 'invite' && stage !== 'instructions') return null;
  return <aside className={styles.installInvite} data-phone-install aria-label="Install atASSET">
    <div className={styles.installHeading}>
      <img src="/icon-192.png" width="40" height="40" alt="" />
      <div><strong>Keep atASSET handy</strong>
        {stage === 'invite' && <p>Open your workspace from your home screen.</p>}
      </div>
    </div>
    {stage === 'instructions' ? <>
      <p role="status">{installInstructions()}</p>
      <button type="button" onClick={dismiss}>Done</button>
    </> : <div className={styles.installButtons}>
      <button type="button" onClick={dismiss}>Not now</button>
      <button type="button" onClick={install}>Download app</button>
    </div>}
  </aside>;
}
