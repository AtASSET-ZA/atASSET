'use client';

import { useEffect, useRef, useState } from 'react';
import QrCodePreview from '../../../components/QrCodePreview';
import { ShareChannelIcon } from '../../../components/asset-register/ShareLinkDelivery';
import TeamModal from '../../../components/team/TeamModal';
import team from '../../../components/team/team.module.css';
import { buildEmailShareUrl, buildWhatsAppShareUrl } from '../../../lib/asset-external-share';
import { publicSiteUrl } from '../../../lib/public-site-url';
import AccountActionIcon from '../AccountActionIcon';
import dialogs from './desktop-access.module.css';
import styles from './ShareAppLink.module.css';

function InstallLinkField({ link }: { link: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');

  useEffect(() => {
    if (focused) field.current?.select();
  }, [focused]);

  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus('idle'), 2500);
    return () => clearTimeout(timer);
  }, [status]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('copied');
    } catch {
      setStatus('manual');
      field.current?.focus();
      field.current?.select();
    }
  }

  return <div>
    <div className={styles.linkBar}>
      <input ref={field} aria-label="App installation link" readOnly spellCheck={false}
        value={focused ? link : link.replace(/^https?:\/\//, '')}
        onFocus={() => setFocused(true)} onBlur={() => {
          setFocused(false);
          if (status === 'manual') setStatus('idle');
        }} />
      <button type="button" className={styles.copy} onClick={copyLink} aria-live="polite">
        <AccountActionIcon name="copy" />{status === 'copied' ? 'Copied' : 'Copy link'}
      </button>
    </div>
    {status === 'manual' && <p className={styles.hint} role="status">Copy the selected link manually.</p>}
  </div>;
}

export default function ShareAppLink() {
  const [link, setLink] = useState('');
  const message = {
    subject: 'Install atASSET',
    body: `Open this link on your phone to install atASSET and sign in with your own details.\n\n${link}`,
  };

  return <>
    <button type="button" className={team.button} onClick={() => setLink(publicSiteUrl('/install'))}>
      <AccountActionIcon name="share" />Share app link
    </button>
    {link && <TeamModal ownerStyle className={`${dialogs.accessDialog} ${styles.dialog}`} title="Share app link" onClose={() => setLink('')}>
      <div className={styles.content}>
        <div className={styles.columns}>
          <section className={styles.send}>
            <h3>Send via</h3>
            <div className={styles.channels}>
              <a className={styles.whatsapp} href={buildWhatsAppShareUrl(message)} target="_blank" rel="noopener noreferrer">
                <ShareChannelIcon channel="whatsapp" />WhatsApp
              </a>
              <a className={styles.email} href={buildEmailShareUrl(message)}>
                <ShareChannelIcon channel="email" />Email
              </a>
            </div>
            <InstallLinkField link={link} />
          </section>
          <section className={styles.scan}>
            <h3>Scan with your phone</h3>
            <div className={styles.qr}><QrCodePreview value={link} label="QR code to install atASSET" /></div>
          </section>
        </div>
        <footer className={styles.footer}>
          <p>Each person signs in with their own username or email.</p>
          <a href={link} target="_blank" rel="noopener noreferrer">
            Open install page
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M14 3h7v7m0-7L10 14"/>
            </svg>
          </a>
        </footer>
      </div>
    </TeamModal>}
  </>;
}
