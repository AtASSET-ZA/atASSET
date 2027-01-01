'use client';

import {useRef, useState} from 'react';
import {RoleArtwork} from '../home-artwork';
import styles from './client-share-request.module.css';

export type ShareRecipient = {email: string; businessName: string};

export default function ClientShareRequest({email, businessName}: ShareRecipient) {
  const message = useRef<HTMLParagraphElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const recipient = businessName.trim().replace(/\s+/g, ' ') || 'our business';

  async function copyMessage() {
    const text = message.current?.textContent;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('manual');
      if (message.current) window.getSelection()?.selectAllChildren(message.current);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="share-request-title">
      <div>
        <RoleArtwork image="asset-owners"/>
        <h2 id="share-request-title">Ask a client to share an asset</h2>
        <p>Assets your clients share will appear here.</p>
      </div>
      <div className={styles.draft}>
        <h3>Message for your client</h3>
        <p ref={message}>
          Hi, could you please share the asset with {recipient} on atASSET? Use <strong>{email}</strong> and choose what we can view or update. Thanks!
        </p>
        <button type="button" onClick={copyMessage}>
          <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {status === 'copied' ? <path d="m5 12 4 4L19 6"/> : <>
              <rect x="8" y="8" width="13" height="13" rx="2"/>
              <path d="M4 15q-1 0-1-2V5q0-2 2-2h8q2 0 2 2"/>
            </>}
          </svg>
          {status === 'copied' ? 'Message copied' : 'Copy message'}
        </button>
        <div className={styles.feedback} role="status">
          {status === 'copied' && 'Paste it into WhatsApp or an email.'}
          {status === 'manual' && 'Copy the message above manually, then paste it into WhatsApp or an email.'}
        </div>
      </div>
    </section>
  );
}
