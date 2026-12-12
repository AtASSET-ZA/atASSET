'use client';
import {useState} from 'react';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {createPortal} from '../WebsitePortal';
import ReceivedShareMenu from '../leads/ReceivedShareMenu';
import LeadActionDialog from '../leads/LeadActionDialog';
import RegisterUpdateCard from './RegisterUpdateCard';
import owner from '../../app/asset-register/page.module.css';
import overview from '../../app/asset-register/asset-register-overview.module.css';
import reader from './AssetMessageReader.module.css';
import styles from './SharedRegisterWorkspace.module.css';

const dateFormat = new Intl.DateTimeFormat('en-ZA',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});

export default function SharedRegisterMessages({messages,sender,removal,unreadIds,onRead,onGoToAssets}:{messages:SharedRegisterMessage[];sender:string;
  onGoToAssets:(id?:string)=>void;
  unreadIds:ReadonlySet<string>; onRead:(id:string)=>Promise<void>;
  removal?:{owner:string;presented?:string;onRemoved:(id:string)=>void};
}) {
  const [openId,setOpenId] = useState<string|null>(null);
  const [failedId,setFailedId] = useState<string|null>(null);
  const [wasNew,setWasNew] = useState(false);
  const [saving,setSaving] = useState(false);
  const [saveError,setSaveError] = useState(false);
  async function noteMessage(id:string) {
    if (saving || !removal) return;
    setSaving(true);
    setSaveError(false);
    try {
      const response = await fetch('/api/received-register/messages', {
        method:'DELETE', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({owner:removal.owner,presented:removal.presented,id}),
      });
      if (!response.ok) throw new Error();
      setOpenId(null);
      removal.onRemoved(id);
      window.dispatchEvent(new Event('aim4price-notifications-updated'));
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }
  function openMessage(id:string) {
    setWasNew(unreadIds.has(id));
    setSaveError(false);
    setOpenId(id);
    setFailedId(null);
    if (unreadIds.has(id)) void onRead(id).catch(() => setFailedId(id));
  }
  const opened = messages.find(message=>message.id===openId);
  const author = opened?.author || sender;
  const names = opened?.sharedAssets;
  const sharing = opened?.kind === 'share';
  const count = names?.length ?? 0;
  return <section className={overview.overview} aria-label="Shared messages and notes">
    <div className={owner.assetList}>
      {messages.map(message=>{
        const kind = message.kind ?? 'note';
        const author = message.author || sender;
        const names = message.sharedAssets;
        const headline = kind==='share' && names?.length
          ? (names.length===1 ? '1 asset shared' : `${names.length} assets shared`)
          : kind==='note' ? `Message from ${author}` : message.assetTitle || message.title;
        const preview = names?.length ? names.slice(0,2).join(' · ')+(names.length>2 ? ` · +${names.length-2} more` : '')
          : [kind==='note' ? message.assetTitle : message.assetTitle ? message.title : '',message.text].filter(Boolean).join(' · ');
        return <RegisterUpdateCard key={message.id} category={kind} count={names?.length} title={headline} preview={preview} unread={unreadIds.has(message.id)}
          removal={removal && <ReceivedShareMenu kind="message" title={headline} id={message.id} owner={removal.owner}
            presented={removal.presented} onRemoved={()=>removal.onRemoved(message.id)}/>}
          openLabel={`Open message: ${message.title}`} onOpen={()=>openMessage(message.id)}/>;
      })}
      {!messages.length && <p className={owner.emptyState}>No messages or notes have been shared yet.</p>}
    </div>
    {opened && createPortal(<LeadActionDialog
      title={opened.assetTitle || opened.title}
      assetTitle={sharing && count ? `Assets shared · ${count} ${count === 1 ? 'asset' : 'assets'}` : opened.assetTitle ? opened.title : 'Shared Assets'}
      assetSubtitle={sharing ? `Shared by ${author}` : `From ${author}`}
      closeLabel="Close message" busy={saving}
      className={`${reader.dialog} ${overview.overviewDialog}`} onClose={()=>setOpenId(null)}
      footer={<div className={overview.messageActions}>
        <button type="button" className={overview.messageAssetLink} disabled={saving}
          onClick={()=>onGoToAssets(opened.assetId)}>{opened.assetId ? 'Go to asset' : 'Go to assets'}</button>
        {removal && <button type="button" className={overview.messageNotedButton} disabled={saving}
          onClick={()=>void noteMessage(opened.id)}>{saving ? 'Saving…' : 'Noted'}</button>}
      </div>}>
      <div className={overview.messagePanel}>
        <div className={overview.messageContext}>
          <span className={overview.messageCategory}>{sharing ? 'Shared Assets' : opened.title}</span>
          {wasNew && <span className={overview.messageStatus}>New</span>}
        </div>
        {names && count > 1
          ? <ul className={styles.assetNames}>{names.map((name,i)=><li key={i}>{name}</li>)}</ul>
          : <p>{sharing && names?.length ? `${author} shared the ${names[0]} with you.` : opened.text}</p>}
        {failedId === opened.id && unreadIds.has(opened.id) && <p role="alert">Couldn’t mark this update as read. <button type="button" className={owner.secondaryButton} onClick={()=>openMessage(opened.id)}>Try again</button></p>}
        {opened.date && <small><time dateTime={opened.date}>{dateFormat.format(new Date(opened.date))}</time></small>}
      </div>
      {removal && <p className={overview.messageHint}>Noted removes this message from Overview. {count > 1 || !opened.assetId ? 'Assets stay' : 'The asset stays'} in Shared Assets.</p>}
      {saveError && <p className={overview.actionError} role="alert">Couldn’t save this update. Please try again.</p>}
    </LeadActionDialog>,document.body)}
  </section>;
}
