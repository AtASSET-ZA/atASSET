'use client';

import {useEffect, useRef, useState} from 'react';
import styles from './SheetSession.module.css';

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve,reject)=>{
    const open = indexedDB.open('atasset-sheet-drafts',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('drafts');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>resolve(open.result);
  });
  return connection;
}

type Saved<T> = {value:T; time:number};
async function access<T>(key:string, operation:'read'|'write'|'delete', value?:T) {
  const db=await database();
  return new Promise<Saved<T>|undefined>((resolve,reject)=>{
    const tx=db.transaction('drafts',operation==='read'?'readonly':'readwrite');
    const store=tx.objectStore('drafts');
    const request=operation==='read'?store.get(key):operation==='delete'?store.delete(key):
      store.put({time:Date.now(),value},key);
    tx.oncomplete=()=>resolve(operation==='read'?request.result:undefined);
    tx.onabort=()=>reject(tx.error);
  });
}

// IndexedDB preserves File objects, photos and Maps without base64 conversion.
export function useSheetDraft<T>(key:string|undefined, value:T, active:boolean, dirty:boolean, restore:(value:T)=>void, stale?:(value:T)=>boolean) {
  const [pending,setPending]=useState<Saved<T>>();
  const [ready,setReady]=useState(!key);
  const [failure,setFailure]=useState(false);
  const [saved,setSaved]=useState(false);
  const flush=useRef<()=>void>();
  const stopped=useRef(false);
  useEffect(()=>{
    if(!key)return;
    let live=true;
    setReady(false);
    setPending(undefined);
    setSaved(false);
    access<T>(key,'read').then(record=>{
      if(live)setPending(record);
    }).catch(()=>{if(live)setFailure(true);}).finally(()=>{if(live)setReady(true);});
    return ()=>{live=false;};
  },[key]);
  useEffect(()=>{
    const save=()=>flush.current?.();
    const hidden=()=>{if(document.hidden)save();};
    window.addEventListener('pagehide',save);
    document.addEventListener('visibilitychange',hidden);
    return ()=>{save();window.removeEventListener('pagehide',save);document.removeEventListener('visibilitychange',hidden);};
  },[]);
  useEffect(()=>{
    if(!key || !ready || pending || !active)return;
    stopped.current=false;
    const write=()=>{
      flush.current=undefined;
      if(stopped.current)return;
      access(key,dirty?'write':'delete',value).then(()=>{
        if(!stopped.current){setSaved(dirty);setFailure(false);}
      }).catch(()=>setFailure(true));
    };
    flush.current=write;
    const timer=setTimeout(write,350);
    return ()=>clearTimeout(timer);
  },[key,value,ready,pending,active,dirty]);
  function clear(){
    stopped.current=true;
    flush.current=undefined;
    setPending(undefined);
    setSaved(false);
    if(key)void access(key,'delete').catch(()=>setFailure(true));
  }
  const conflict=pending && stale?.(pending.value);
  function resume(){
    if(!pending || conflict)return;
    restore(pending.value);
    setPending(undefined);
  }
  const prompt=!ready?<p role="status">Checking for a saved draft…</p>:pending?
    <section className={styles.recovery}>
      <strong>Resume your unfinished sheet?</strong>
      <span>Saved on this device · {new Date(pending.time).toLocaleString('en-ZA')}</span>
      {conflict && <span role="alert">The saved list has changed since this draft. This draft cannot replace newer stock.</span>}
      <div>
        <button type="button" className={styles.discard} onClick={clear}>Discard draft</button>
        <button type="button" disabled={!!conflict} onClick={resume}>Resume draft</button>
      </div>
    </section>:null;
  const status=failure?<small role="alert">Draft unavailable. Keep this tab open.</small>:
    saved && dirty?<small>Draft saved on this device</small>:null;
  return {prompt,status,clear,failure,recovery:ready && pending ? {time:pending.time,conflict,resume} : null};
}

export function useSheetHistory<T>(current:T, restore:(state:T)=>void, enabled:boolean) {
  const past=useRef<T[]>([]), future=useRef<T[]>([]);
  const [,render]=useState(0);
  const last=useRef<{node:Element|null;time:number}>();
  function remember(snapshot:T|null|undefined) {
    const node=document.activeElement;
    const typing=node instanceof HTMLInputElement && ['text','number','tel'].includes(node.type) || node instanceof HTMLTextAreaElement;
    if(snapshot==null)past.current=[];
    else if(!typing || last.current?.node!==node || Date.now()-last.current.time>750) {
      past.current.push(snapshot);
      if(past.current.length>30)past.current.shift();
    }
    last.current=typing && snapshot!=null?{node,time:Date.now()}:undefined;
    future.current=[];
    render(n=>n+1);
  }
  function move(back:boolean) {
    if(!enabled)return;
    const state=(back?past:future).current.pop();
    if(!state)return;
    (back?future:past).current.push(current);
    last.current=undefined;
    restore(state);
    render(n=>n+1);
  }
  useEffect(()=>{
    if(!enabled)return;
    function key(e:KeyboardEvent) {
      if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.defaultPrevented)return;
      const k=e.key.toLowerCase();
      if(k!=='z' && k!=='y')return;
      e.preventDefault();
      move(k==='z'&&!e.shiftKey);
    }
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  });
  const controls=<>
    <button type="button" disabled={!enabled||!past.current.length} title="Undo (Ctrl+Z)" onClick={()=>move(true)}>Undo</button>
    <button type="button" disabled={!enabled||!future.current.length} title="Redo (Ctrl+Y)" onClick={()=>move(false)}>Redo</button>
  </>;
  return {remember,controls};
}
