'use client';
import { useEffect, useId, useState, type ReactNode } from 'react';
import LeadActionDialog from '../../components/leads/LeadActionDialog';
import { useLeadDialog } from '../../components/leads/useLeadDialog';
import frame from '../../components/DealerAssetCorrectionEditor.module.css';
import dialog from '../../components/AccountDialog.module.css';
import AssetActionIcon from '../../components/asset-register/AssetActionIcon';
import RegisterActionButton from '../../components/asset-register/RegisterActionButton';
import type { DisposalSummary } from '../../lib/disposal-summary';
import {disposalDate,disposalShowsAmount,disposalValue,outcomeLabel} from '../../lib/disposal-summary';
import {transferLabel} from './SendDisposedAsset';
import styles from './disposed.module.css';
import register from './page.module.css';

export type DisposalAction = 'edit'|'restore'|'delete'|'share';
export function DisposalTiles({onSelect,onSend,disposal,blocked}:{blocked:boolean;disposal?:DisposalSummary|null;onSend:()=>void;onSelect:(action:'edit'|'restore'|'delete')=>void}) {
  const status = disposal && transferLabel(disposal);
  const claimed = disposal?.transferStatus==='claimed';
  const eligible = disposal && ['sold','traded_in'].includes(disposal.reason) && disposal.transferStatus!=='claimed';
  const actionClass = register.optionActionButton+' '+register.ownerCommandAction;
  return <>
    <RegisterActionButton type="button" data-manage-action="edit" className={actionClass+' '+styles.highlight} onClick={()=>onSelect('edit')}>
      <AssetActionIcon action="reports" className={register.buttonIcon}/><span><strong>Disposal details</strong><small>Review the outcome.</small></span>
    </RegisterActionButton>
    <RegisterActionButton type="button" data-manage-action="send" className={actionClass+' '+styles.sendTile}
      disabled={blocked || !eligible} onClick={onSend}>
      <svg className={register.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>
      </svg>
      <span><strong>{status==='Code expired' ? 'Send again' : disposal?.pendingTransfer ? 'Manage transfer' : 'Send asset'}</strong>
      <small>{claimed ? 'Transfer completed.' : blocked ? 'Sign in directly to send.' : !eligible ? 'Sales and trade-ins only.' : status || (disposal?.reason==='traded_in' ? 'Send to a dealer or supplier.' : 'Send to the buyer.')}</small></span>
    </RegisterActionButton>
    <RegisterActionButton type="button" data-manage-action="restore" disabled={claimed} className={actionClass} onClick={()=>onSelect('restore')}>
      <AssetActionIcon action="history" className={register.buttonIcon}/><span><strong>Restore asset</strong><small>{claimed?'Already transferred.':'Restore to register.'}</small></span>
    </RegisterActionButton>
    <RegisterActionButton type="button" data-manage-action="delete" className={[register.optionActionButton,register.ownerCommandAction,register.ownerCommandDangerAction,register.optionDangerButton].join(' ')} onClick={()=>onSelect('delete')}>
      <svg className={register.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
      <span><strong>Permanently delete asset</strong><small>{claimed?'Delete your copy only.':'Delete this asset permanently.'}</small></span>
    </RegisterActionButton></>;
}

type DisposalAssetProps = {title: string; disposal: DisposalSummary};

function DisposalAssetSummary({title, disposal, details}: DisposalAssetProps & {details?: boolean}) {
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(disposal.day + 'T00:00:00Z'));

  return <div className={styles.restoreSummary}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/>
    </svg>
    <div><strong>{title}</strong><span>{details ? 'Disposed on ' + day : 'Disposed ' + day + ' · ' + outcomeLabel(disposal.reason)}</span></div>
  </div>;
}

export function DisposalDetailsDialog({title, disposal, onClose, onEdit}: DisposalAssetProps & {
  onClose: () => void;
  onEdit: () => void;
}) {
  const ref = useLeadDialog(onClose, false);
  const heading = useId();
  return <div className={frame.overlay} data-website-overlay onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={heading}
      aria-describedby={heading + '-asset'} className={dialog.surface + ' ' + styles.restoreDialog}>
      <header>
        <div>
          <h2 id={heading}>Asset disposal details</h2>
          <p>Review how this asset was disposed of.</p>
        </div>
        <button type="button" data-modal-close="true" aria-label="Close" className={dialog.close} onClick={onClose}>×</button>
      </header>
      <div id={heading + '-asset'}>
        <DisposalAssetSummary title={title} disposal={disposal} details />
      </div>
      <dl className={styles.detailsList}>
        <div>
          <dt>Disposal method</dt>
          <dd className={styles.success}>{outcomeLabel(disposal.reason)}</dd>
        </div>
        {transferLabel(disposal) && <div><dt>Transfer status</dt><dd>{transferLabel(disposal)}</dd></div>}
        {disposalShowsAmount(disposal) && <div>
          <dt>Amount</dt>
          <dd>{disposalValue(disposal)} excl. VAT</dd>
        </div>}
        <div>
          <dt>Disposal notes</dt>
          <dd>{disposal.note?.trim() || 'No further details recorded.'}</dd>
        </div>
      </dl>
      <footer className={styles.restoreActions}>
        <button type="button" className={register.secondaryButton} onClick={onClose}>Close</button>
        <button type="button" className={register.primaryButton} onClick={onEdit}>Edit disposal details</button>
      </footer>
    </section>
  </div>;
}

function DisposalConfirmation({title, disposal, word, busy, ready = true, onClose, onConfirm, children}: {
  title: string;
  disposal: DisposalSummary;
  word: 'RESTORE' | 'DELETE';
  busy: boolean;
  ready?: boolean;
  onClose: () => void;
  onConfirm: (typed: string) => void;
  children: ReactNode;
}) {
  const [typed, setTyped] = useState('');
  const ref = useLeadDialog(onClose, busy);
  const heading = useId();
  const description = useId();
  const deleting = word === 'DELETE';
  const enabled = ready && !busy && typed === word;
  return <div className={frame.overlay} data-website-overlay onMouseDown={event => {
    if (!deleting && event.target === event.currentTarget && !busy) onClose();
  }}>
    <section ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={heading}
      aria-describedby={heading + "-note " + description} aria-busy={busy} className={dialog.surface + ' ' + styles.restoreDialog}>
      <header>
        <div>
          <h2 id={heading}>{deleting ? 'Permanently delete asset?' : 'Restore asset?'}</h2>
          <p id={heading + "-note"} className={deleting ? styles.danger : undefined}>
            {deleting ? 'This action cannot be undone.' : 'This asset will return to its original register.'}
          </p>
        </div>
        <button type="button" data-modal-close="true" aria-label="Close" className={dialog.close} disabled={busy} onClick={onClose}>×</button>
      </header>
      <div id={description}>
        <DisposalAssetSummary title={title} disposal={disposal} />
        {children}
      </div>
      {ready && <label className={styles.consent}>
        <span>Type <strong className={deleting ? styles.danger : styles.success}>{word}</strong> to confirm</span>
        <input type="text" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          value={typed} disabled={busy} onChange={event => setTyped(event.target.value)} />
      </label>}
      <footer className={styles.restoreActions}>
        <button type="button" aria-label="Cancel" className={register.secondaryButton} disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className={deleting ? register.primaryButton+' '+register.deleteConfirmButton : register.primaryButton}
          disabled={!enabled} onClick={() => { if (enabled) onConfirm(typed); }}>
          {deleting ? (busy ? 'Deleting…' : 'Permanently delete') : (busy ? 'Restoring…' : 'Restore asset')}
        </button>
      </footer>
    </section>
  </div>;
}

type DeletePreview = {confirmation:string; expenses:number; maintenance:number; vault:number; files:string[]};

function PermanentDeleteDialog({title,disposal,onClose,onSaved}:{
  title:string; disposal:DisposalSummary; onClose:()=>void; onSaved:()=>void;
}) {
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const url = '/api/disposed-assets/' + disposal.eventId;
  const confirmation = !deleting ? preview?.confirmation : undefined;

  useEffect(() => {
    const controller = new AbortController();
    setPreview(null);
    setMessage('');
    async function loadPreview() {
      const fallback = 'Couldn’t check which records and files will be deleted.';
      try {
        const response = await fetch(url, {
          method: 'POST', signal: controller.signal, headers: {'Content-Type':'application/json'},
          body: JSON.stringify({action:'delete-preview', version:disposal.version}),
        });
        const result = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (response.ok && result?.ok && result.preview?.confirmation && Array.isArray(result.preview.files)) {
          setPreview(result.preview);
        } else {
          setMessage(result?.error || fallback);
        }
      } catch {
        if (!controller.signal.aborted) setMessage(fallback);
      }
    }
    void loadPreview();
    return () => controller.abort();
  }, [url, disposal.version, attempt]);

  async function remove(typedConfirmation: string) {
    if (!confirmation || typedConfirmation !== 'DELETE') return;
    setDeleting(true);
    const fallback = 'Couldn’t confirm deletion. Check the asset again.';
    try {
      const response = await fetch(url, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'delete', version:disposal.version, confirmation, typedConfirmation}),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok === true) {
        onSaved();
        return;
      }
      setMessage(result?.error || fallback);
    } catch {
      setMessage(fallback);
    }
    setPreview(null);
    setDeleting(false);
  }

  return <DisposalConfirmation key={attempt} title={title} disposal={disposal} word="DELETE"
    busy={deleting} ready={!!preview} onClose={onClose} onConfirm={remove}>
    {preview ? <p className={styles.notice}>
      <strong>Fuel records, costs and budgets will be kept.</strong>
      {disposal.transferStatus==='claimed' && <>Only your historical copy will be deleted. The buyer’s asset is unaffected. </>}
      Other asset records and files will be permanently deleted. Files saved separately in Documents will be kept.
    </p> : message ? <div className={styles.previewStatus}>
      <span role="alert">{message}</span>
      <button type="button" className={styles.retryPreview} onClick={() => setAttempt(current => current + 1)}>Try again</button>
    </div> : <p role="status" className={styles.previewStatus}>Checking records and files…</p>}
  </DisposalConfirmation>;
}

export function DisposalDialog({action,asset,onClose,onSaved}:{
  action:Exclude<DisposalAction,'edit'>; asset:{id:string;title:string;disposal:DisposalSummary};
  onClose:()=>void;onSaved:()=>void;
}) {
  const disposal=asset.disposal;
  const [email,setEmail]=useState('');
  const [invoice,setInvoice]=useState(false);
  const [link,setLink]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(operation:string, typedConfirmation?:string) {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/disposed-assets/'+disposal.eventId,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:operation,typedConfirmation,email,includeInvoice:invoice})});
      const result=await response.json();
      if (!response.ok) throw Error(result.error||'Could not save this change.');
      if (operation==='share') setLink(location.origin+'/shared-disposal/'+result.token);
      else if (operation==='revoke') {setLink('');setMessage('Access removed.');}
      else onSaved();
    } catch(error) {setMessage(error instanceof Error?error.message:'Please try again.');}
    finally {setBusy(false);}
  }
  if (action === 'delete') return <PermanentDeleteDialog key={disposal.eventId + ':' + disposal.version} title={asset.title} disposal={disposal} onClose={onClose} onSaved={onSaved} />;
  if (action === 'restore') return <DisposalConfirmation key={disposal.eventId} title={asset.title} disposal={disposal}
    word="RESTORE" busy={busy} onClose={onClose} onConfirm={typed => void submit('restore',typed)}>
    <p className={styles.notice}>Any shared disposal links will stop working.{disposal.pendingTransfer && ' The pending transfer code will also be cancelled.'}</p>
    {message && <p role="alert">{message}</p>}
  </DisposalConfirmation>;
  return <LeadActionDialog title="Share disposal record" assetTitle={asset.title}
    assetSubtitle={disposalDate(disposal)} busy={busy} onClose={onClose}>
    <div className={styles.form}>
    <form onSubmit={e=>{e.preventDefault();void submit('share');}}>
      <strong>{disposalValue(disposal)}</strong>
      <p>Share the asset name, disposal date and proceeds. The recipient opens the link using their atASSET account.</p>
      <label>Recipient’s account email<input required type="email" value={email} onChange={e=>{setEmail(e.target.value);setLink('');}}/></label>
      {disposal.documentId && <label><span><input type="checkbox" checked={invoice} onChange={e=>{setInvoice(e.target.checked);setLink('');}}/> Include supporting invoice</span></label>}
      <button disabled={busy} className={styles.primary}>Create share link</button>
      <button type="button" disabled={busy||!email} onClick={()=>void submit('revoke')}>Revoke access for this email</button>
      {link && <label>Share link<input readOnly value={link} onFocus={e=>e.target.select()}/><button type="button" onClick={()=>navigator.clipboard.writeText(link).then(()=>setMessage('Link copied.'),()=>setMessage('Select and copy the link above.'))}>Copy link</button></label>}
    </form>
    {message && <p role="status">{message}</p>}</div></LeadActionDialog>;
}
