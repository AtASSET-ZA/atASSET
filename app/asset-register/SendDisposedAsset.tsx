'use client';
import { checkTransferSession, confirmSupportTransfer, supportTransferHeaders, type SupportTarget } from '../../lib/support-transfer';
import ManageTransfer, {TransferExplanation} from '../../components/ManageTransfer';
import TransferReady from '../../components/TransferReady';
import {useDisposedNavigation} from '../../components/AccountLink';

import { useEffect, useState } from 'react';
import LeadActionDialog from '../../components/leads/LeadActionDialog';
import { disposalDayLabel } from '../../lib/disposal-rules';
import type { AssetTransferReceipt } from '../../lib/asset-transfers';
import type { DisposalSummary } from '../../lib/disposal-summary';
import styles from './disposed.module.css';

type Choice = Pick<DisposalSummary,'eventId'|'version'|'day'|'reason'|'transferExpiry'|'transferStatus'> & {
  title: string;
  serial: string | null;
  registerName: string | null;
  offerId: string | null;
  transferCreated: string | null;
  codeHint: string | null;
};

export function transferLabel(item: Pick<Choice,'reason'|'transferStatus'|'transferExpiry'>) {
  if (item.transferStatus === 'claimed') return 'Transferred';
  if (item.transferStatus !== 'pending') return '';
  if (item.transferExpiry && Date.parse(item.transferExpiry) <= Date.now()) return 'Code expired';
  return item.reason === 'traded_in' ? 'Waiting for dealer or supplier' : 'Waiting for buyer';
}

export default function SendDisposedAsset({supportTarget, eventId, onClose, onChanged, onManage}: {
  supportTarget?: SupportTarget;
  eventId?: string;
  onManage?: (id:string)=>void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [choices, setChoices] = useState<Choice[]>();
  const [selected, select] = useState<Choice>();
  const [query, setQuery] = useState('');
  const [receipt, setReceipt] = useState<AssetTransferReceipt>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const workspace = useDisposedNavigation();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const params = new URLSearchParams({send:'1'});
      if (eventId) params.set('eventId',eventId);
      const response = await fetch('/api/asset-transfers?' + params, {cache:'no-store',signal:controller.signal});
      checkTransferSession(response.status, supportTarget);
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Unable to load disposals.');
      if (controller.signal.aborted) return;
      setChoices(result.choices);
      if (eventId) select(result.choices.find((item:Choice) => item.eventId === eventId));
    }
    load().catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [eventId]);

  async function submit(action: 'cancel' | 'regenerate' | 'send') {
    if (!selected || busy) return;
    if (!confirmSupportTransfer(supportTarget, action, [selected.title, selected.registerName].filter(Boolean).join(' · '))) return;
    setBusy(true);
    setError('');
    try {
      const body = selected.offerId
        ? {action, transferId:selected.offerId}
        : {action:'send', eventId:selected.eventId, version:selected.version};
      const response = await fetch('/api/asset-transfers', {
        method:'POST', headers:{'Content-Type':'application/json', ...supportTransferHeaders(supportTarget,action)}, body:JSON.stringify(body),
      });
      checkTransferSession(response.status, supportTarget);
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Unable to update this transfer.');
      if (action === 'cancel') onClose();
      else setReceipt(result.transfer);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this transfer.');
    } finally {
      setBusy(false);
    }
  }

  const dealer = selected?.reason === 'traded_in';
  if (receipt) return <TransferReady receipt={receipt} onClose={onClose}
    {...(onManage ? {onManage:()=>onManage(receipt.id)} : {manageHref:'/account/asset-transfers'+(workspace?.accountQuery ?? '')})}/>;

  const matches = choices?.filter(item => [item.title,item.serial,item.registerName].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if (selected?.offerId) return <ManageTransfer key={selected.offerId} title={selected.title}
    identifier={selected.registerName || selected.serial} status={transferLabel(selected)}
    created={selected.transferCreated ?? ''} expires={selected.transferExpiry ?? ''}
    codeHint={selected.codeHint ?? ''} dealer={dealer} busy={busy} error={error}
    onClose={eventId ? onClose : () => { select(undefined); setError(''); }}
    onCancel={() => void submit('cancel')} onReplace={() => void submit('regenerate')} />;

  return <LeadActionDialog title="Send asset" busy={busy} onClose={onClose}
    assetTitle={selected?.title || (eventId ? 'Disposed asset' : 'Choose a sale or trade-in.')}>
    <div className={styles.form}>
      {error && <p role="alert">{error}</p>}
      {selected ? <>
        <strong>{[selected.registerName,selected.serial,disposalDayLabel(selected.day)].filter(Boolean).join(' · ')}</strong>
        <TransferExplanation dealer={dealer} />
        <button type="button" disabled={busy} className={styles.primary} onClick={() => void submit('send')}>
          {busy ? 'Creating code…' : 'Create transfer code'}
        </button>
        {!eventId && <button type="button" disabled={busy} onClick={()=>{select(undefined);setError('');}}>Choose another asset</button>}
      </> : !choices ? !error && <p role="status">Loading assets…</p> : eventId ? <p>This disposal is no longer available for transfer.</p>
        : !choices.length ? <p>No sales or trade-ins are ready to send. Check Manage transfers for pending transfers.</p> : <>
          <label>Search by asset, serial number or register<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
          {!matches?.length && <p>No matching assets.</p>}
          {matches?.map(item=><button type="button" key={item.eventId} className={styles.sendChoice} onClick={()=>select(item)}>
            <strong>{item.title}</strong>
            <span>{[item.registerName,item.serial,item.reason==='sold'?'Sold':'Traded in',disposalDayLabel(item.day),transferLabel(item)].filter(Boolean).join(' · ')}</span>
          </button>)}
        </>}
    </div>
  </LeadActionDialog>;
}
