'use client';

import { useEffect, useRef, useState } from 'react';
import { canInviteInstall, recordInstallInvite } from '../lib/phone-prompts';
import { phoneDialogOpen } from '../lib/website-phone';
import { canOfferInstall, installInstructions, requestAppInstall } from '../lib/web-app-install';
import styles from './SiteWorkspaceZoom.module.css';

export default function PhoneInstallInvite() {
  const [stage, setStage] = useState<'waiting' | 'invite' | 'prompt' | 'instructions' | 'closed'>('waiting');
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    if (stage !== 'waiting' || !canInviteInstall()) return;
    // Wait for time in a workspace AND a pause in the user's interaction.
    let earliest = Date.now() + 30_000;
    let timer = 0;
    function offer() {
      if (document.hidden || !canInviteInstall() || !canOfferInstall() ||
        (window.visualViewport?.scale ?? 1) > 1.01 || (window.visualViewport?.height ?? innerHeight) < 280 ||
        phoneDialogOpen() || document.documentElement.hasAttribute('data-phone-editing') ||
        document.querySelector('input:focus, textarea:focus, select:focus, [contenteditable]:focus, [aria-expanded="true"][aria-haspopup]')) return;
      if (recordInstallInvite()) setStage('invite');
    }
    function schedule() {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(offer, Math.max(3000, earliest - Date.now()));
    }
    function visibility() {
      earliest = Date.now() + 30_000;
      schedule();
    }
    const events = ['pointerdown', 'scroll', 'keydown', 'beforeinstallprompt'] as const;
    for (const name of events) window.addEventListener(name, schedule, true);
    document.addEventListener('visibilitychange', visibility);
    schedule();
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, schedule, true);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [stage]);

  useEffect(() => {
    if (stage !== 'invite' && stage !== 'instructions') return;
    function hide() { setStage('closed'); }
    function outside(event: Event) {
      if (!card.current?.contains(event.target as Node)) hide();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') hide();
    }
    const timer = stage === 'invite' ? window.setTimeout(() => {
      if (!card.current?.contains(document.activeElement)) hide();
    }, 15_000) : undefined;
    window.addEventListener('appinstalled', hide);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', outside, true);
    window.addEventListener('keydown', escape);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('appinstalled', hide);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside, true);
      window.removeEventListener('keydown', escape);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [stage]);

  function dismiss() {
    recordInstallInvite(true);
    setStage('closed');
  }

  async function install() {
    setStage('prompt');
    const outcome = await requestAppInstall();
    if (outcome !== 'accepted') recordInstallInvite(true);
    setStage(outcome === 'instructions' ? 'instructions' : 'closed');
  }

  if (stage !== 'invite' && stage !== 'instructions') return null;
  return <aside ref={card} className={styles.installInvite} data-phone-install aria-label="Install atASSET">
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
