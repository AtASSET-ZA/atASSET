'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import buttons from '../../app/asset-register/page.module.css';
import ShareHistoryPeople from './ShareHistoryPeople';
import ShareLinkSettings from './ShareLinkSettings';
import type { ExternalSharePermissions } from '../../lib/external-share-permissions';
import styles from './ShareHistory.module.css';
type Entry = {
    position: number;
    access_mode: string | null;
    token: string;
    asset_ids:string[];
    document_ids:string[]|null;
    permissions: ExternalSharePermissions;
    audience: string | null;
    include_photos: boolean;
    include_finance_figures?:boolean; include_group_figures?:boolean;
    role_actions: string[] | null;
    download_reports: boolean | null;
    created_at: string;
    revoked_at: string | null;
    recipient_name: string | null;
    recipient_email: string | null;
    umbrella_name: string | null;
    protected: boolean;
};
const actions = {
    revoke: {
        title: 'Revoke access?', label: 'Revoke access', success: 'Access revoked.',
        message: 'Everyone using this link will immediately lose access to the shared assets.',
        detail: 'Your assets and other shared links remain unaffected.',
        hint: 'You can restore access from Sharing history.',
    },
    restore: {
        title: 'Restore access?', label: 'Restore access', success: 'Access restored.',
        message: 'Everyone allowed by the previous settings will regain access through this link.',
        detail: 'The original link and its access settings will stay the same.',
        hint: 'You can revoke access again from Sharing history.',
    },
    remove: {
        title: 'Delete from sharing history?', label: 'Delete', success: 'Link deleted from sharing history.',
        message: 'This permanently removes the revoked link from your sharing history.',
        detail: 'Access stays revoked. Your assets and other shared links remain unaffected.',
        hint: 'This can’t be undone.',
    },
};
type Action = keyof typeof actions;
const categories: Record<string,string> = { Insurer:'Insurance', Financier:'Finance', Accountant:'Accounting', 'Licence renewal partner':'Licensing', Dealer:'Dealer', Owner:'Owner' };
const category = (row:Entry) => categories[row.audience || ''];
const linkName = (row: Entry) => [category(row),row.recipient_name || row.recipient_email || row.umbrella_name].filter(Boolean).join(' · ') || 'Shared link';
const glyphs: Record<string,string> = {
    Insurance:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z',
    Finance:'M2 9 12 3l10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
    Accounting:'M5 2h14v20H5ZM8 6h8M9 11h.5m5 0h.5M9 15h.5m5 0h.5M9 18h.5m5 0h.5',
    Licensing:'M2 5h20v14H2ZM6 10h3m-3 4h3m4-4h5m-5 4h5',
    Dealer:'M3 9h18l-3-6H6L3 9Zm2 0v12h14V9m-9 12v-7h4v7',
    Owner:'M4 21a8 8 0 0 1 16 0M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
};
function accessLabel(row:Entry) {
    if (row.access_mode==='allow-updating') return 'View & edit';
    if (row.access_mode==='view-only') return 'View only';
    return row.role_actions?.length || Object.values(row.permissions || {}).some(Boolean) ? 'Custom access' : 'View only';
}
const filters = {all:'All links',active:'Active',revoked:'Revoked'};
type Filter = keyof typeof filters;
const linkDate = (row: Entry) => new Date(row.created_at).toLocaleString('en-ZA', {dateStyle: 'medium', timeStyle: 'short'});

export default function ShareHistory({ assetIds, umbrellaId, subject, onBack }: {
    assetIds: string[];
    subject: string;
    umbrellaId?: string;
    onBack: () => void;
}) {
    const [rows, setRows] = useState<Entry[]>([]), [starts, setStarts] = useState(['']), [busy, setBusy] = useState(true), [error, setError] = useState('');
    const after = starts[starts.length - 1];
    const [filter,setFilter] = useState<Filter>('all');
    const [counts,setCounts] = useState<Record<Filter,number>>();
    const [count, setCount] = useState(1);
    const first = rows[0]?.position ?? 0;
    const last = first ? first + Math.min(count,rows.length) - 1 : 0;
    const total = counts?.[filter] ?? 0;
    const list = useRef<HTMLDivElement>(null);
    const [revision, setRevision] = useState(0);
    const [audience, setAudience] = useState<Entry | null>(null);
    const [editing,setEditing]=useState<Entry|null>(null);
    const [notice,setNotice]=useState('');
    const [pending, setPending] = useState<{action: Action; row: Entry} | null>(null);
    const key = assetIds.join(',');
    // Keep the API batch in layout for measurement, including wrapped recipient names.
    useLayoutEffect(() => {
        const element = list.current;
        if (!element) return;
        const cards = Array.from(element.children);
        function measure() {
            if (!element) return;
            const bottom = element.getBoundingClientRect().bottom;
            const firstOverflow = cards.findIndex(card => card.getBoundingClientRect().bottom > bottom);
            setCount(firstOverflow < 0 ? cards.length : Math.max(1, firstOverflow));
        }
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        cards.forEach(card => observer.observe(card));
        return () => observer.disconnect();
    }, [rows]);

    function navigate(next: string[]) {
        setNotice('');
        setBusy(true);
        setStarts(next);
    }
    useEffect(() => {
        const controller = new AbortController();
        setBusy(true);
        setError('');
        const query = new URLSearchParams({ filter });
        if (after) query.set('after',after);
        key.split(',').forEach(id => query.append('assetId', id));
        if (umbrellaId)
            query.set('umbrellaId', umbrellaId);
        fetch(`/api/asset-share-links/history?${query}`, { cache: 'no-store', signal: controller.signal })
            .then(async response => {
                const data = await response.json();
                if (!response.ok) throw Error(data.error);
                if (controller.signal.aborted) return;
                if (!data.shares.length && after) {
                    setStarts(current => current.slice(0, -1));
                    return;
                }
                setRows(data.shares);
                setCounts(data.counts);
            })
            .catch(e => {
                if (controller.signal.aborted) return;
                setRows([]);
                setCounts(undefined);
                setError(e.message);
            })
            .finally(() => { if (!controller.signal.aborted) setBusy(false); });
        return () => controller.abort();
    }, [key, umbrellaId, after, filter, revision]);
    function ask(action: Action, row: Entry) {
        setError('');
        setNotice('');
        setPending({action, row});
    }
    function cancelAction() {
        if (busy) return;
        setPending(null);
        setError('');
    }
    async function confirmAction() {
        if (!pending || busy) return;
        const {action, row} = pending;
        setBusy(true);
        setError('');
        try {
            const response = await fetch(action === 'revoke' ? '/api/asset-share-links' : '/api/asset-share-links/history', {
                method: action === 'restore' ? 'POST' : 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: row.token, revokedAt: row.revoked_at }),
            });
            const data = await response.json();
            if (!response.ok) throw Error(data.error || 'Could not update this link.');
            setRevision(current => current + 1);
            setAudience(null);
            setNotice(actions[action].success);
            setPending(null);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }
    return <div className={styles.panel} data-share-history data-paged-links>
  <div className={styles.filters} role="group" aria-label="Link status">
    {(Object.keys(filters) as Filter[]).map(value=><button key={value} type="button" disabled={busy}
      aria-pressed={value===filter} onClick={()=>{if(value!==filter){setFilter(value);navigate(['']);}}}>
      {filters[value]}{counts && ' ('+counts[value]+')'}
    </button>)}
  </div>
  {notice && <p className={styles.notice} role="status">{notice}</p>}
  {error && !pending && <p role="alert" className={styles.error}>{error} <button type="button" onClick={()=>setRevision(r=>r+1)}>Retry</button></p>}
  {error && !pending ? null : !rows.length ? <p className={styles.empty} role="status">{busy ? 'Loading shared links…' : filter==='all' ? 'No shared links yet.' : 'No '+filter+' links.'}</p> : <div ref={list} className={styles.list} role="region" aria-label="Shared links" aria-busy={busy}>{rows.map((row, index) => <article aria-hidden={index >= count} className={styles.row} key={row.token}>
   <svg className={styles.linkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphs[category(row)] || "M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2"} /></svg><div className={styles.details}><strong title={linkName(row)}>{linkName(row)}</strong><small>{linkDate(row)}{row.protected?' · Password protected':''}</small><button className={styles.viewersButton} type="button" aria-haspopup="dialog" onClick={()=>setAudience(row)}>Who opened it</button></div><span className={styles.permission}>
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
       {row.access_mode==='allow-updating' ? <path d="m3 21 5-1L21 7l-4-4L4 16Zm11-15 4 4"/> : <><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></>}
     </svg>{accessLabel(row)}</span><span className={styles.status} data-revoked={Boolean(row.revoked_at)}>{row.revoked_at ? 'Access revoked' : 'Active'}</span>
   <div className={styles.actions}>
    {row.revoked_at ? <>
      <button type="button" disabled={busy} onClick={() => ask('restore', row)}>Undo revoke</button>
      <button className={styles.revoke} type="button" disabled={busy} onClick={() => ask('remove', row)}>Delete</button>
    </> : <>
      <a href={`/asset-share/${row.token}`} target="_blank" rel="noreferrer">Open<span className={styles.srOnly}> shared link in a new tab</span></a>
      <button type="button" disabled={busy} onClick={()=>{setNotice('');setEditing(row);}}>Settings</button>
      <button className={styles.revoke + ' appRedActionStrong'} type="button" disabled={busy} onClick={() => ask('revoke', row)}>Revoke access</button>
    </>}
   </div>
  </article>)}</div>}
  <footer>
    <button type="button" className={styles.backButton} onClick={onBack}>Share options</button>
    <span className={styles.page} aria-live="polite" data-page={starts.length}>{first ? `${first}–${last} of ${total}` : ''}</span>
    {(after || last<total) && <button type="button" disabled={busy || !after} onClick={() => navigate(starts.slice(0, -1))}>Previous</button>}
    {last>0 && last<total && <button type="button" disabled={busy} onClick={() => navigate([...starts, rows[Math.min(count,rows.length)-1].token])}>Next</button>}
  </footer>
  {audience && <AssetAccessSettingsDialog compactLayout title="Who opened it"
    assetTitle={[subject,category(audience)].filter(Boolean).join(' · ')} onClose={() => setAudience(null)}>
    <div className={styles.panel} data-share-viewers>
      <ShareHistoryPeople token={audience.token} revoked={!!audience.revoked_at} onClose={()=>setAudience(null)}/>
    </div>
  </AssetAccessSettingsDialog>}
  {pending && <AssetAccessSettingsDialog compactLayout title={actions[pending.action].title}
    assetTitle={`${linkName(pending.row)} · ${linkDate(pending.row)}`}
    focusSelector="[data-cancel]" onClose={cancelAction}
    footer={<div data-access-actions className={buttons.formActions}>
      <button type="button" data-cancel className={buttons.secondaryButton} disabled={busy} onClick={cancelAction}>Cancel</button>
      <button type="button" data-confirm-share className={pending.action === 'restore' ? buttons.primaryButton : buttons.primaryButton + ' appRedActionStrong'}
        disabled={busy} onClick={confirmAction}>{busy ? 'Please wait…' : actions[pending.action].label}</button>
    </div>}>
    <div className={styles.explanation} data-share-confirmation={pending.action}>
      <p>{actions[pending.action].message}</p>
      <p>{actions[pending.action].detail}</p>
      <strong className={styles.hint}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {pending.action === 'remove'
            ? <><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v.1"/></>
            : <path d="M8 4 3 9l5 5M3 9h12a5.5 5.5 0 0 1 0 11H9"/>}
        </svg>
        {actions[pending.action].hint}
      </strong>
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </AssetAccessSettingsDialog>}
  {editing && <ShareLinkSettings licensing={editing.audience==='Licence renewal partner'} token={editing.token} subject={subject} initialProtected={editing.protected} onClose={()=>setEditing(null)} onSaved={(permissions,protectedLink)=>{setRows(current=>current.map(row=>row.token===editing.token?{...row,permissions,protected:protectedLink}:row));setRevision(current=>current+1);setEditing(null);setNotice('Link settings updated.');}}/>}
 </div>;
}
