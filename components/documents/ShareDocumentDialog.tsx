'use client';

import { useEffect, useId, useState } from 'react';
import { publicSiteUrl } from '../../lib/public-site-url';
import ShareDisclosureDialog from '../asset-register/ShareDisclosureDialog';
import styles from '../BusinessCreditControls.module.css';
import ShareLinkActions from '../ShareLinkActions';

export default function ShareDocumentDialog({ title, endpoint, onClose }: {
  title: string;
  endpoint: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const messageId = useId();
  const [saved, setSaved] = useState({ message: '', includeStandard: true });
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function prepare() {
      try {
        const response = await fetch(endpoint, { method: 'POST', cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.path) throw Error(result.error || 'Could not create the document link.');
        if (!controller.signal.aborted) setUrl(publicSiteUrl(result.path));
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not create the document link.');
      }
    }
    void prepare();
    return () => controller.abort();
  }, [endpoint, attempt]);

  const standardMessage = `I’ve shared “${title}” with you on atASSET. You can preview or download it using the link below.`;
  const summary = saved.message.trim()
    ? saved.includeStandard ? 'Personal and standard messages included' : 'Personal message included'
    : saved.includeStandard ? 'Standard message included' : 'Document title and link only';
  const body = [saved.message.trim(), saved.includeStandard ? standardMessage : title, url].filter(Boolean).join('\n\n');

  return <ShareDisclosureDialog key={draft ? 'edit' : 'share'} title={draft ? 'Edit message' : 'Share document'} titleId={titleId} descriptionId={descriptionId}
    className={`${styles.shareDialog} ${styles.documentDialog}`} closeLabel="Close" onClose={draft ? () => setDraft(null) : onClose}
    subheader={<p className={styles.documentTitle} id={descriptionId}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M14 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8z"/><path d="M14 2v6h6"/>
      </svg>
      <span>{title}</span>
    </p>}>
    {draft ? <>
      <div className={styles.documentMessage}>
        <label htmlFor={messageId}>Personal message <span>(optional)</span></label>
        <textarea id={messageId} rows={2} placeholder="Add a note for the recipient…" value={draft.message} onChange={event => setDraft({ ...draft, message: event.target.value })} />
      </div>
      <div className={styles.standardMessage}>
        <label className={styles.standardMessageChoice}>
          Include standard message
          <input type="checkbox" role="switch" checked={draft.includeStandard} aria-describedby={draft.includeStandard ? messageId + '-preview' : undefined}
            onChange={event => setDraft({ ...draft, includeStandard: event.target.checked })} />
        </label>
        {draft.includeStandard && <p id={messageId + '-preview'}>{standardMessage}</p>}
      </div>
      <div className={styles.messageFooter}>
        <button type="button" onClick={() => setDraft(null)}>Back</button>
        <button type="button" onClick={() => { setSaved(draft); setDraft(null); }}>Save message</button>
      </div>
    </> : <>
      <div className={styles.messageSummary}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 19H4l1-4a9 9 0 1 1 5 4l-5 3z" /></svg>
        <div><strong>Message for WhatsApp and email</strong><span>{summary}</span></div>
        <button type="button" onClick={() => setDraft(saved)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5 4 4M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z" /></svg>
          Edit message
        </button>
      </div>
      {url ? <ShareLinkActions kind="document" url={url} copy={{ subject: title, body }} />
        : error ? <p role="alert">{error} <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button></p>
        : <p role="status">Preparing document link…</p>}
    </>}
  </ShareDisclosureDialog>;
}
