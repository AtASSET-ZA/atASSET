'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';
import { clearCachedHeaderSession } from '../../lib/header-session-cache';
import { isEmailLogin } from '../../lib/team-access-policy';
import auth from './page.module.css';
import panel from './owner-signup.module.css';
import styles from './business-verification.module.css';

type Props = { email: string; userId: string; sent: boolean; destination: string | null; paid?: boolean };
type SessionState = 'checking' | 'unverified' | 'signed-out' | 'changed';

export default function BusinessVerification({ email, userId, sent, destination, paid }: Props) {
  // Only the server can decide if a verified Paid account is ready for its workspace.
  const invitation = sharedEnquiryReturnTo(destination);
  const target = paid ? '/pending-payment' + (invitation ? '?returnTo=' + encodeURIComponent(invitation) : '')
    : invitation || '/business';
  const original = email.trim().toLowerCase();
  const [pending, setPending] = useState<{ address: string; confirmation?: string }>({ address: original });
  const { address } = pending;
  const [session, setSession] = useState<SessionState>('checking');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delivered, setDelivered] = useState(sent);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(sent ? '' : 'Your account was created, but the verification email could not be sent. Please resend the verification email.');
  const title = useRef<HTMLHeadingElement>(null);
  const correction = address !== original;
  const login = '/auth?switchAccount=1' + (target === '/business' ? '' : '&returnTo=' + encodeURIComponent(target)) + '#login';

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    const abort = new AbortController();
    let inFlight = false;
    let timer: number;
    let attempts = 0;

    // Verification often happens in a second tab or on a different device.
    // Only the original signup's authenticated session can complete this handoff.
    async function check() {
      if (inFlight || document.hidden || abort.signal.aborted) return;
      window.clearTimeout(timer);
      inFlight = true;
      try {
        const response = await fetch('/api/auth/get-session', { cache: 'no-store', signal: abort.signal });
        if (!response.ok) return;
        const user = (await response.json())?.user;
        if (abort.signal.aborted) return;
        if (!user) setSession('signed-out');
        else if (!userId || user.id !== userId || user.email?.toLowerCase() !== (user.emailVerified ? address : original)) {
          setSession('changed');
        } else if (user.emailVerified === true) {
          abort.abort();
          clearCachedHeaderSession();
          window.location.replace(target);
        } else setSession(user.emailVerified === false ? 'unverified' : 'changed');
      } catch {
        // Do not discard a correction in progress on a transient network failure.
      } finally {
        inFlight = false;
        if (!abort.signal.aborted && !document.hidden) {
          timer = window.setTimeout(check, ++attempts < 12 ? 5000 : 30000);
        }
      }
    }
    void check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      abort.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [userId, target, address, original]);

  async function send(next: string, confirmation?: string) {
    if (busy) return;
    setMessage('');
    setError('');
    if (!isEmailLogin(next)) return setError('Enter a valid email address.');
    const change = next !== original;
    if (change && session !== 'unverified') return setError('Sign in again to change your email.');
    setBusy(true);
    try {
      // Better Auth 1.6 inserts change-email callbacks into the verification
      // query literally. Preserve the full invitation, including &asset=…
      const body = change
        ? { newEmail: next, confirmation, signupUserId: userId, callbackURL: target.replace(/[%&+]/g, encodeURIComponent) }
        : { email: original, callbackURL: target };
      const response = await fetch(change ? '/api/auth/change-email' : '/api/auth/send-verification-email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(response.status === 429 ? 'Please wait a moment before requesting another link.'
          : 'We couldn’t send the link. Check your email address and try again.');
        return;
      }
      setPending({ address: next, confirmation });
      setDelivered(true);
      setEditing(false);
      setMessage(change ? 'Open the link to confirm your new address.'
        : 'A new verification link has been sent.');
    } catch {
      setError('We couldn’t send the link. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next = String(fields.get('newEmail')).trim().toLowerCase();
    if (next === address) return setError('Enter a different email address.');
    void send(next, String(fields.get('confirmation')));
  }

  return <section className={styles.verification} aria-labelledby="business-heading">
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="2" y="4.5" width="20" height="15" rx="3" />
      <path d="m3 6 8 6a1.7 1.7 0 0 0 2 0l8-6" />
    </svg>
    <h1 className={panel.title} id="business-heading" tabIndex={-1} ref={title}>Check your email</h1>
    {editing && session === 'unverified' ? <form className={panel.form} onSubmit={submit}>
      <label className={auth.field}><span>Correct email address</span>
        <input name="newEmail" type="email" className={auth.input} required defaultValue={address} autoComplete="email" maxLength={254} autoFocus/>
      </label>
      <label className={auth.field}><span>Type CHANGE EMAIL to confirm</span>
        <input name="confirmation" className={auth.input} required autoComplete="off" pattern="CHANGE EMAIL" />
      </label>
      <div className={styles.actions}>
        <button type="button" disabled={busy} className={panel.billingToggle} onClick={() => {setEditing(false); setError('');}}>Cancel</button>
        <button className={auth.primaryButton} type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send verification link'}</button>
      </div>
    </form> : <>
      <div>{correction ? 'Check the inbox for' : delivered ? 'We sent a verification link to' : 'Your account is registered with'}
        <div className={styles.address}>
          <strong>{address}</strong>
          {session === 'unverified' && <button type="button" className={panel.billingToggle} disabled={busy}
            onClick={() => {setMessage(''); setError(''); setEditing(true);}}>Change email</button>}
        </div>
      </div>
      {session === 'changed' ? <p>This sign-in has changed. <a href={login}>Sign in to your account</a>.</p> : <>
        {delivered && !message && <p>Open the link to verify your email. This page will update automatically.</p>}
        {session !== 'unverified' && correction ? <p><a href={login}>Sign in</a> to request another change.</p>
          : <div className={styles.actions}>Didn’t get the email?
            <button type="button" className={panel.billingToggle} disabled={busy} aria-label="Resend verification email"
              onClick={() => void send(address, pending.confirmation)}>{busy ? 'Sending…' : 'Resend link'}</button>
          </div>}
      </>}
    </>}
    {message && session !== 'changed' && <p role="status">{message}
      {correction && <> Already registered? <a href={login}>Sign in</a>.</>}
    </p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
