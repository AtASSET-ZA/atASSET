'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LEGAL_VERSION } from '../lib/legal-version';
import s from './legal-page.module.css';

const links = [
  ['information', 'Your information', 'What we collect and why', 'M15 21H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l5 5v3M13 2v5h5M7 9h5M7 13h3M20 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 19l4 4'],
  ['collaboration', 'Your control', 'Who can access your records', 'M2 5h4m6 0h10M2 12h12m6 0h2M2 19h6m6 0h8M12 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0M20 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0M14 19a3 3 0 1 0-6 0 3 3 0 1 0 6 0'],
  ['rights', 'Your rights', 'How to access or correct your data', 'M12 2l9 3v6q0 7-9 11-9-4-9-11V5zM8 11l3 3 5-5'],
  ['accounts', 'Using atASSET', 'Accounts, access and sharing', 'M4 3h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M12 17v4M7 21h10M8 10l3 3 5-6'],
  ['fees', 'Subscriptions & fees', 'Billing, renewals and cancellation', 'M10 21H3V2h10l5 5v2M13 2v5h5M6 9h5M6 13h3M22 17a5 5 0 1 1-10 0 5 5 0 1 1 10 0M16 19v-4h1.5a1 1 0 0 1 0 2H16l2.5 2'],
  ['liability', 'Rights & responsibilities', 'What each party agrees to', 'M12 2v19M7 21h10M3 5h18M5 5l-4 10h8L5 5M19 5l-4 10h8L19 5M1 15q4 5 8 0M15 15q4 5 8 0'],
];

function Icon({path}: {path:string}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

export default function LegalDocument({privacy = false, children}: {privacy?: boolean; children: ReactNode}) {
  const title = privacy ? 'Privacy Policy' : 'Terms of Service';
  const article = useRef<HTMLElement>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const root = article.current!;
    const rows = Array.from(root.querySelectorAll('details'));
    const update = () => setAll(rows.every(row => row.open));
    const jump = () => {
      const row = rows.find(item => item.id === location.hash.slice(1));
      if (row) {
        row.open = true;
        row.scrollIntoView();
        row.querySelector('summary')?.focus({preventScroll:true});
      }
    };
    let closed: HTMLDetailsElement[] | undefined;
    function prepare() {
      closed ??= rows.filter(row => !row.open);
      rows.forEach(row => row.open = true);
    }
    function restore() {
      closed?.forEach(row => row.open = false);
      closed = undefined;
    }
    jump();
    // The shared canvas and web font can move a deep link during initial layout.
    const initial = location.hash;
    if (initial) {
      void document.fonts.ready.then(() => {
        if (!root.isConnected || location.hash !== initial) return;
        const row = rows.find(item => item.id === initial.slice(1));
        if (row?.open && document.activeElement === row.querySelector('summary')) {
          row.scrollIntoView();
        }
      });
    }
    update();
    root.addEventListener('toggle', update, true);
    window.addEventListener('hashchange', jump);
    window.addEventListener('beforeprint', prepare);
    window.addEventListener('afterprint', restore);
    return () => {
      root.removeEventListener('toggle', update, true);
      window.removeEventListener('hashchange', jump);
      window.removeEventListener('beforeprint', prepare);
      window.removeEventListener('afterprint', restore);
    };
  }, []);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const { saveLegalPdf } = await import('./legal-pdf');
      if (article.current) await saveLegalPdf(article.current, title, LEGAL_VERSION);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className={s.shell}>
    <div className={s.intro}>
      <div className={s.heading}>
        <h1>{title}</h1>
        <nav aria-label="Legal documents">
          <a href="/privacy-policy" aria-current={privacy ? 'page' : undefined}>Privacy Policy</a>
          <a href="/terms-of-service" aria-current={!privacy ? 'page' : undefined}>Terms of Service</a>
        </nav>
      </div>
      <p>{privacy ? 'How we collect, use and protect your information.' : 'Your rights and responsibilities when using atASSET.'}</p>
      <div className={s.shortcuts}>
        {links.slice(privacy ? 0 : 3, privacy ? 3 : 6).map(([id,label,caption,path]) =>
          <a key={id} href={'#'+id} onClick={()=>{
            const target = document.getElementById(id);
            if (target instanceof HTMLDetailsElement) target.open = true;
          }}><Icon path={path}/><strong>{label}</strong><span>{caption}</span></a>)}
      </div>
    </div>
    <article className={s.article} ref={article}>
      <div className={s.bar}>
        <time dateTime={LEGAL_VERSION}>Last updated {new Date(LEGAL_VERSION).toLocaleDateString('en-GB', {dateStyle:'long',timeZone:'UTC'})}</time>
        <button type="button" onClick={()=>article.current?.querySelectorAll('details').forEach(row=>row.open=!all)}>{all?'Collapse all':'Expand all'}</button>
        <button type="button" onClick={()=>window.print()}><Icon path="M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zM18 11h1"/>Print</button>
        <button type="button" disabled={busy} onClick={download}><Icon path="M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6"/>{busy?'Preparing…':'Download PDF'}</button>
      </div>
      {failed && <div role="alert">Download failed. Please try again or use Print to save a PDF.</div>}
      {children}
    </article>
  </div>;
}
