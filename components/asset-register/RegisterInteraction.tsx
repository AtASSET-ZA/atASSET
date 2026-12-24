'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import styles from '../../app/asset-register/page.module.css';

type Exit = { subject: string; leave: () => void };

export function useRegisterExit(unsaved: boolean) {
  const [exit, setExit] = useState<Exit | null>(null);
  useEffect(() => {
    if (!unsaved) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const stay = () => setExit(null);
  return {
    confirm(subject: string, leave: () => void) { setExit({subject, leave}); },
    dialog: exit && createPortal(
      <LeadActionDialog title="Discard changes?" assetTitle={exit.subject} onClose={stay}
        footer={<>
          <button type="button" autoFocus className={styles.secondaryButton} onClick={stay}>Keep editing</button>
          <button type="button" className={styles.discardButton} onClick={() => { stay(); exit.leave(); }}>Discard changes</button>
        </>}>
        <p className={styles.discardMessage}>If you leave now, you’ll lose your unsaved changes.</p>
      </LeadActionDialog>, document.body),
  };
}

// Capture the opener before a dialog moves focus. Nested steps keep the same
// origin. Leave dedicated return handlers and intentional navigation in charge.
export function useRegisterReturn(open: boolean, scope: string) {
  const source = useRef<{button: HTMLElement; y: number; scope: string} | null>(null);
  const previous = useRef(false);
  useEffect(() => {
    if (open) { previous.current = true; return; }
    if (!previous.current) return;
    previous.current = false;
    const origin = source.current;
    source.current = null;
    if (!origin || origin.scope !== scope) return;
    const frame = requestAnimationFrame(() => {
      if (!origin.button.isConnected || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return;
      if (document.activeElement !== document.body && document.activeElement !== origin.button) return;
      window.scrollTo({top: origin.y, behavior: 'instant'});
      origin.button.focus({preventScroll:true});
    });
    return () => cancelAnimationFrame(frame);
  }, [open, scope]);

  return (event: React.MouseEvent<HTMLElement>) => {
    if (open || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('button, a, [role="button"]');
    source.current = button ? {button, y:window.scrollY, scope} : null;
  };
}
