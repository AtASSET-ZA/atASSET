import styles from '../app/auth/page.module.css';

const inboxes = new Map([
  ['gmail.com', 'https://mail.google.com/'],
  ['googlemail.com', 'https://mail.google.com/'],
  ['outlook.com', 'https://outlook.live.com/mail/'],
  ['hotmail.com', 'https://outlook.live.com/mail/'],
  ['live.com', 'https://outlook.live.com/mail/'],
  ['icloud.com', 'https://www.icloud.com/mail/'],
  ['yahoo.com', 'https://mail.yahoo.com/'],
  ['yahoo.co.za', 'https://mail.yahoo.com/'],
]);

export default function SignupVerification({email, sent, busy, destination, message, resend}: {
  email: string; sent: boolean; busy: boolean; destination: string; message?: string; resend: () => void;
}) {
  const inbox = inboxes.get(email.split('@').pop()?.toLowerCase() ?? '');
  return (
    <section className={styles.verification} aria-live="polite">
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="2" y="4.5" width="20" height="15" rx="3" />
        <path d="m3 6 8 6a1.7 1.7 0 0 0 2 0l8-6" />
      </svg>
      <p>{sent ? 'We sent a verification link to' : 'Your account is registered with'} <strong>{email}</strong>.</p>
      {message ? <p role={sent ? 'status' : 'alert'}>{message}</p> : <p>{busy ? 'Sending your verification link…' : 'Verify your email to access your workspace.'}</p>}
      <div className={styles.signupFooter}>
        {sent && inbox && <a className={styles.primaryButton} href={inbox} target="_blank" rel="noopener noreferrer">Open email app</a>}
        <button type="button" className={sent ? styles.secondaryButton : styles.primaryButton} disabled={busy} onClick={resend}>
          {busy ? 'Sending…' : 'Resend verification email'}
        </button>
        <a href={destination} className={styles.inlineTextButton}>Continue after verification</a>
      </div>
    </section>
  );
}
