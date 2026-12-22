'use client';

import { useId, useRef, useState } from 'react';
import { buildEmailShareUrl, buildWhatsAppShareUrl } from '../lib/asset-external-share';
import creditStyles from './BusinessCreditControls.module.css';

export default function ShareLinkActions({ kind, url, copy, showLabels = true }: {
  kind: 'invite' | 'document';
  url: string;
  copy: { subject: string; body: string };
  showLabels?: boolean;
}) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copied = copyStatus === 'copied';
  const fieldId = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const linkName = kind === 'invite' ? 'invite link' : 'document link';

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('copied');
    } catch {
      if (fieldRef.current) {
        setCopyStatus('manual');
        fieldRef.current.focus();
        fieldRef.current.select();
      } else {
        window.prompt(`Copy your ${linkName}`, url);
      }
    }
  }

  const copyButton = (
    <button type="button" onClick={copyLink} aria-label={`Copy ${linkName}`} title={copied ? `Copied ${linkName}` : `Copy ${linkName}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24">{copied ? <path d="m4 12 5 5L20 6"/> : <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>}</svg>
      {showLabels && <span>{copied ? 'Link copied' : 'Copy link'}</span>}
    </button>
  );

  return (
    <div className={showLabels ? creditStyles.shareChoices : creditStyles.inviteActions} role="group" aria-label={kind === 'invite' ? 'Share atASSET' : 'Share document'}>
      {showLabels && kind === 'invite' ? (
        <div className={creditStyles.shareLinkSection}>
          <label htmlFor={fieldId}>Your invite link</label>
          <div className={creditStyles.shareLinkRow}>
            <div className={creditStyles.shareLinkField}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m10 13 4-4m-6 2-2 2a3.5 3.5 0 0 0 5 5l3-3m-4-6 3-3a3.5 3.5 0 0 1 5 5l-2 2"/></svg>
              <input ref={fieldRef} id={fieldId} type="text" readOnly value={url} onFocus={event => event.currentTarget.select()} />
            </div>
            {copyButton}
          </div>
        </div>
      ) : copyButton}
      <a className={creditStyles.whatsAppAction} href={buildWhatsAppShareUrl(copy)} target="_blank" rel="noopener noreferrer" aria-label={`Share ${kind} on WhatsApp`} title="Share on WhatsApp">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.8 11.8a8.8 8.8 0 0 1-13 7.7L3 21l1.4-4.7a8.8 8.8 0 1 1 16.4-4.5Z"/><path d="M8 7.7c-.8 1.1.3 3.4 2.2 5.4 2 2 4.2 3.1 5.5 2.2l.8-1.5-2.5-1.2-.9 1c-1.6-.8-2.5-1.8-3.2-3.2l.9-.9-1.1-2.4Z" fill="currentColor" stroke="none"/></svg>
        {showLabels && <span>WhatsApp</span>}
      </a>
      <a className={creditStyles.emailAction} href={buildEmailShareUrl(copy)} aria-label={`Share ${kind} by email`} title="Share by email">
        <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>
        {showLabels && <span>Email</span>}
      </a>
      <span className={copyStatus === 'manual' ? creditStyles.manualCopy : creditStyles.inviteStatus} role="status">
        {copyStatus === 'manual' ? 'Copy the selected link to share it.' : copied ? `Copied ${linkName}` : ''}
      </span>
    </div>
  );
}
