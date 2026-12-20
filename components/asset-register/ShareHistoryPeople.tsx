'use client';
import {shareVisitId} from '../../lib/share-visit-id';
import {useEffect,useId,useRef,useState} from 'react';
import {WEBSITE_DESIGN_HEIGHT, websiteVisibleViewport} from '../../lib/website-canvas';
import styles from './ShareHistory.module.css';

type Person = {
  viewer_key:string; account_id:string|null; person:string; business:string;
  last_opened_at:string|null; can_message:boolean; removed:boolean;
};
type Visit = {opened_at:string;total:number;first:string;latest:string};
type Action = 'message' | 'history' | 'revoke';
const time = (date:string) => new Date(date).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short'});

export default function ShareHistoryPeople({token,revoked,onClose}:{token:string;revoked:boolean;onClose:()=>void}) {
  const [people,setPeople]=useState<Person[]>();
  const [target,setTarget]=useState<Person|null>(null);
  const [action,setAction]=useState<Action>();
  const [menu,setMenu]=useState<Person|null>(null);
  const [events,setEvents]=useState<Visit[]>();
  const [historyPage,setHistoryPage]=useState(0);
  const [start,setStart]=useState(0);
  const [limit,setLimit]=useState(3);
  const [draft,setDraft]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const sending=useRef(false);
  const messageId=useRef('');
  const field=useId();
  const url='/api/asset-share-links/'+encodeURIComponent(token)+'/messages';
  useEffect(()=>{
    const resize=()=>{
      const height = document.body.hasAttribute('data-website-phone') ? WEBSITE_DESIGN_HEIGHT : websiteVisibleViewport().height;
      setLimit(height<480 ? 1 : height<660 ? 2 : 3);
    };
    resize();
    window.addEventListener('resize',resize);
    window.addEventListener('aim4price:canvas-geometry',resize);
    return ()=>{window.removeEventListener('resize',resize);window.removeEventListener('aim4price:canvas-geometry',resize);};
  },[]);
  useEffect(()=>{
    if (action && action!=='history') return;
    const controller=new AbortController();
    const history=action==='history' && target;
    if (history) setEvents(undefined);
    else setPeople(undefined);
    setError('');
    (async()=>{
      const path=history ? url+'?'+new URLSearchParams({viewer:history.viewer_key,page:String(historyPage)}) : url;
      const response=await fetch(path,{cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error('Unable to load opening records.');
      const data=await response.json();
      if (controller.signal.aborted) return;
      if (history) setEvents(data.events);
      else {
        setPeople(data.people);
        setStart(n=>n<data.people.length?n:0);
      }
    })().catch(()=>{if(!controller.signal.aborted)setError('Unable to load opening records.');});
    return ()=>controller.abort();
  },[url,revision,action,target,historyPage]);

  function choose(p:Person,next:Action) {
    setMenu(null);setNotice('');setError('');setHistoryPage(0);setEvents(undefined);
    setTarget(p);setAction(next);setDraft('');
    if (next==='message') messageId.current=shareVisitId();
  }
  function back() {
    setTarget(null);setAction(undefined);setError('');
  }
  async function submit() {
    if (!target?.account_id || revoked || sending.current || (action==='message' && !draft.trim())) return;
    sending.current=true;setBusy(true);setError('');
    try {
      const response=await fetch(url,{method:action==='revoke'?'DELETE':'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:messageId.current,recipient:target.account_id,message:draft.trim()})});
      const data=await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to complete this action.');
      setNotice(action==='revoke'?'Account access revoked for this link.':'Message sent to '+(target.business || target.person)+'.');
      back();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally {sending.current=false;setBusy(false);}
  }
  const viewers=people?.filter(p=>p.last_opened_at).length ?? 0;
  const summary=events?.[0];
  return <div className={styles.people}>
    {error && <p role="alert" className={styles.error}>{error} {(!people || action==='history') && <button type="button" onClick={()=>setRevision(n=>n+1)}>Retry</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {!action && <>
      {!people && !error && <p role="status">Loading viewers…</p>}
      {people?.length===0 && <p className={styles.empty}>No recorded openings yet.</p>}
      {people && <ul>{people.slice(start,start+limit).map(p=><li key={p.viewer_key}>
        <div className={styles.person}><strong>{p.account_id ? p.person : 'Guest opening'}</strong>
          {p.account_id && p.business && p.business!==p.person && <span>{p.business}</span>}
          {p.removed && <small>Access removed</small>}
        </div>
        <small>{p.last_opened_at ? <time dateTime={p.last_opened_at} title="Last opened">{time(p.last_opened_at)}</time> : 'Shared directly · Not opened yet'}</small>
        {(p.last_opened_at || (p.can_message && !revoked)) &&
          <div className={styles.more} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(null);}}
            onKeyDown={e=>{if(e.key==='Escape' && menu){e.stopPropagation();setMenu(null);e.currentTarget.querySelector('button')?.focus();}}}>
            <button type="button" aria-label={'Actions for '+p.person} aria-expanded={menu===p}
              onClick={()=>setMenu(menu===p?null:p)}>⋮</button>
            {menu===p && <div className={styles.menu}>
              {p.can_message && !revoked && <button type="button" onClick={()=>choose(p,'message')}>Send message</button>}
              {p.last_opened_at && <button type="button" onClick={()=>choose(p,'history')}>View opening history</button>}
              {p.last_opened_at && p.can_message && !revoked && <button type="button" className={styles.revoke} onClick={()=>choose(p,'revoke')}>Revoke access</button>}
            </div>}
          </div>}
      </li>)}</ul>}
      <footer>
        {people && <span aria-live="polite">{viewers} {viewers===1?'viewer':'viewers'}</span>}
        {start>0 && <button type="button" onClick={()=>setStart(Math.max(0,start-limit))}>Previous</button>}
        {people && start+limit<people.length && <button type="button" onClick={()=>setStart(start+limit)}>Next</button>}
        <button type="button" className={styles.done} onClick={onClose}>Done</button>
      </footer>
    </>}
    {target && action==='history' && <>
      <strong>{target.person} · Opening history</strong>
      {!events && !error && <p role="status">Loading history…</p>}
      {summary && <>
        <p>{summary.total} recorded {summary.total===1?'opening':'openings'} · First recorded {time(summary.first)} · Latest {time(summary.latest)}</p>
        <ul>{events.map((event,i)=><li key={i}>{time(event.opened_at)}</li>)}</ul>
      </>}
      {events && !summary && target.last_opened_at && <p>Last recorded {time(target.last_opened_at)}. Detailed history is unavailable.</p>}
      <footer>
        {historyPage>0 && <button type="button" onClick={()=>setHistoryPage(n=>n-1)}>Previous</button>}
        {summary && summary.total>(historyPage+1)*4 && <button type="button" onClick={()=>setHistoryPage(n=>n+1)}>Next</button>}
        <button type="button" onClick={back}>Back</button>
      </footer>
    </>}
    {target && action==='message' && <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <label htmlFor={field}>Private message to {target.business || target.person}</label>
      <textarea id={field} autoFocus rows={3} maxLength={3000} value={draft} disabled={busy} onChange={e=>{
        setDraft(e.target.value);messageId.current=shareVisitId();setError('');
      }}/>
      <footer><button type="button" disabled={busy} onClick={back}>Cancel</button>
        <button type="submit" disabled={busy || !draft.trim()}>{busy?'Sending…':'Send message'}</button></footer>
    </form>}
    {target && action==='revoke' && <>
      <strong>Revoke access for {target.business || target.person}?</strong>
      <p>This removes access through this link for the entire account, including its staff. Linked maintenance tracking and reminders will stop for this account. Other accounts keep their access.</p>
      <footer><button type="button" disabled={busy} onClick={back}>Cancel</button>
        <button type="button" disabled={busy} className={styles.revoke} onClick={submit}>Revoke access</button></footer>
    </>}
  </div>;
}
