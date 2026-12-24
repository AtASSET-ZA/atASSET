'use client';

import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import { TrackingTitleContext } from "./AssetAccessSettingsDialog";
import { useContext, useLayoutEffect, useEffect, useRef, useState } from 'react';
import locationStyles from '../AssetLocationEditor.module.css';
import styles from './AssetTrackingOptions.module.css';

type IconKind = 'tracker' | 'phone' | 'sim' | 'power' | 'whatsapp' | 'email' | 'call';
function TrackingIcon({ kind }: { kind: IconKind }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'tracker' ? <><path d="M19 9c0 5-7 11-7 11S5 14 5 9a7 7 0 1 1 14 0Z"/><circle cx="12" cy="9" r="2.5"/><path d="M5 17c-2 1-2.5 2.2-1.1 3.2 2.9 2.1 13.3 2.1 16.2 0 1.4-1 .9-2.2-1.1-3.2"/></>
      : kind === 'phone' ? <><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4M11 19h2"/></>
      : kind === 'sim' ? <><path d="M9 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7Z"/><rect x="8" y="10" width="8" height="7" rx="1"/><path d="M12 10v7M8 13.5h8"/></>
      : kind === 'power' ? <><rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 10v4M11 8l-3 4h5l-3 4"/></>
      : kind === 'email' ? <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>
      : kind === 'call' ? <path d="m7 3-3 2c-1 1 1 7 5 11s10 6 11 5l2-3-5-3-2 2c-3-1-7-5-8-8l2-2-2-4Z"/>
      : <><path d="M20.5 11.5a9 9 0 0 1-13.2 8L3 21l1.5-4.3a9 9 0 1 1 16-5.2Z"/><path d="m8 7-1 1c-.5 2 4 7 7 7l1-1-2-2-1 1c-1.5-.5-3-2-3.5-3.5l1-1Z"/></>}
  </svg>;
}

export default function AssetTrackingOptions({ assetTitle, connected, onPhone, onBack }: {
  assetTitle: string; connected: boolean; onPhone: () => void; onBack?: () => void;
}) {
  const [existing, setExisting] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [existing]);
  const setTitle = useContext(TrackingTitleContext);
  useLayoutEffect(() => {
    if (!existing || !setTitle) return;
    setTitle(true);
    return () => setTitle(false);
  }, [existing, setTitle]);
  const [draft, setDraft] = useState<string | null>(null);
  const message = draft ?? `Hi atASSET, I’d like to connect the tracker on my ${assetTitle}. Please check compatibility.`;
  const emailHref = `mailto:${ATASSET_CONTACT_EMAIL}?subject=${encodeURIComponent(`Tracker connection enquiry — ${assetTitle}`)}&body=${encodeURIComponent(message)}`;

  return <section className={styles.flow} data-tracking-options={existing ? 'existing' : 'choice'} aria-label="Asset tracking options">
    {existing ? <>
      <div className={styles.intro}>
        {!setTitle && <h4>Connect an existing tracker</h4>}
        <p ref={heading} tabIndex={-1}>Let’s check whether your existing tracker can connect to atASSET.</p>
      </div>
      <label className={styles.message}>
        <strong>Your message</strong>
        <textarea rows={2} value={message} onChange={event => setDraft(event.target.value)} />
      </label>
      <div className={styles.contacts}>
        <a className={`${styles.contact} ${styles.green}`} href={`https://wa.me/27625721650?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          <span className={styles.icon}><TrackingIcon kind="whatsapp"/></span><span><strong>WhatsApp</strong><small>062 572 1650</small></span>
        </a>
        <a className={`${styles.contact} ${styles.blue}`} href={emailHref}>
          <span className={styles.icon}><TrackingIcon kind="email"/></span><span><strong>Email</strong><small>{ATASSET_CONTACT_EMAIL}</small></span>
        </a>
        <a className={`${styles.contact} ${styles.amber}`} href="tel:+27625721650">
          <span className={styles.icon}><TrackingIcon kind="call"/></span><span><strong>Call</strong><small>062 572 1650</small></span>
        </a>
      </div>
    </> : <>
      <div className={styles.intro}>
        <h4 ref={heading} tabIndex={-1}>Choose a tracking method</h4>
      </div>
      <div className={locationStyles.mapCards}>
        <button type="button" data-tracking-method="existing" onClick={() => setExisting(true)}>
          <TrackingIcon kind="tracker"/><span><strong>Connect an existing tracker</strong><small>Check compatibility.</small></span>
        </button>
        <button type="button" data-tracking-method="phone" onClick={onPhone}>
          <TrackingIcon kind="phone"/><span><strong>{connected ? 'View connected phone' : 'Use a tracking phone'}</strong><small>{connected ? 'View status and controls.' : 'Use a dedicated Android phone.'}</small></span>
        </button>
      </div>
    </>}
    {(existing || onBack) && <div className={styles.footer}><button type="button" className={styles.back} onClick={existing ? () => setExisting(false) : onBack}>Back</button></div>}
  </section>;
}

export function PhoneTrackingRequirements() {
  return <section className={styles.requirements} aria-label="Tracking phone requirements">
    <ul>
      <li className={styles.green}><span className={styles.icon}><TrackingIcon kind="phone"/></span><span><strong>Android phone</strong><span>Switch on GPS.</span></span></li>
      <li className={styles.blue}><span className={styles.icon}><TrackingIcon kind="sim"/></span><span><strong>SIM with data</strong><span>Keep mobile data on.</span></span></li>
      <li className={styles.amber}><span className={styles.icon}><TrackingIcon kind="power"/></span><span><strong>Reliable power</strong><span>Keep the phone charged.</span></span></li>
    </ul>
  </section>;
}
