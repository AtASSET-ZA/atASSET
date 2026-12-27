'use client';
import { transferInstructions } from '../../lib/transfer-instructions';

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
};

export function transferLabel(item: Pick<Choice,'reason'|'transferStatus'|'transferExpiry'>) {
  if (item.transferStatus === 'claimed') return 'Transferred';
  if (item.transferStatus !== 'pending') return '';
  if (item.transferExpiry && Date.parse(item.transferExpiry) <= Date.now()) return 'Code expired';
  return item.reason === 'traded_in' ? 'Waiting for dealer or supplier' : 'Waiting for buyer';
}

export default function SendDisposedAsset({eventId, onClose, onChanged}: {
  eventId?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [choices, setChoices] = useState<Choice[]>();
  const [selected, select] = useState<Choice>();
  const [query, setQuery] = useState('');
  const [receipt, setReceipt] = useState<AssetTransferReceipt>();
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const params = new URLSearchParams({send:'1'});
      if (eventId) params.set('eventId',eventId);
      const response = await fetch('/api/asset-transfers?' + params, {cache:'no-store',signal:controller.signal});
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Unable to load disposals.');
      if (controller.signal.aborted) return;
      setChoices(result.choices);
      if (eventId) select(result.choices.find((item:Choice) => item.eventId === eventId));
    }
    load().catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [eventId]);

  async function submit() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = selected.offerId
        ? {action:cancelling ? 'cancel' : 'regenerate', transferId:selected.offerId}
        : {action:'send', eventId:selected.eventId, version:selected.version};
      const response = await fetch('/api/asset-transfers', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Unable to update this transfer.');
      if (cancelling) onClose();
      else setReceipt(result.transfer);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this transfer.');
    } finally {
      setBusy(false);
    }
  }

  const dealer = selected?.reason === 'traded_in';
  const instructions = transferInstructions(dealer ? 'traded_in' : 'sold');
  async function copy() {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText([
        'atASSET asset transfer: ' + receipt.assetTitle,
        receipt.assetIdentifierLabel + ': ' + receipt.assetIdentifier,
        'Transfer code: ' + receipt.transferCode, instructions,
      ].join('\n'));
      setError('');
      setCopied(true);
    } catch {
      setError('Select and copy the identifier and code manually.');
    }
  }

  const matches = choices?.filter(item => [item.title,item.serial,item.registerName].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const title = receipt ? 'Asset ready to send' : cancelling ? 'Cancel transfer?' : selected?.offerId ? 'Manage transfer' : 'Send asset';
  return <LeadActionDialog title={title} busy={busy} onClose={onClose}
    assetTitle={selected?.title || (eventId ? 'Disposed asset' : 'Choose a sale or trade-in.')}>
    <div className={styles.form}>
      {error && <p role="alert">{error}</p>}
      {receipt ? <>
        <p>Send both details only to the intended {dealer ? 'dealer or supplier' : 'buyer'}. The code works once and expires on {disposalDayLabel(receipt.expiresAtIso.slice(0,10))}.</p>
        <strong>{receipt.assetIdentifierLabel} · {receipt.assetIdentifier}</strong>
        <strong>Transfer code · {receipt.transferCode}</strong>
        <p>{instructions}</p>
        <button type="button" className={styles.primary} onClick={copy}>{copied ? 'Details copied' : 'Copy details'}</button>
      </> : selected ? <>
        <strong>{[selected.registerName,selected.serial,disposalDayLabel(selected.day)].filter(Boolean).join(' · ')}</strong>
        {cancelling ? <>
          <p>The code will stop working. The asset will stay in your disposed register.</p>
          <button type="button" disabled={busy} onClick={()=>setCancelling(false)}>Keep transfer</button>
          <button type="button" disabled={busy} className={styles.danger} onClick={submit}>Confirm cancellation</button>
        </> : <>
          {selected.offerId && <strong>{transferLabel(selected)} · Expiry date · {selected.transferExpiry && disposalDayLabel(selected.transferExpiry.slice(0,10))}</strong>}
          <p>When the {dealer ? 'dealer or supplier' : 'buyer'} claims the asset, it moves to their register with its photos, maintenance history and eligible documents. You keep the disposal receipt. Private invoices, insurance and finance details stay with you.</p>
          {selected.offerId && <p>Replacing the code invalidates the previous one.</p>}
          <button type="button" disabled={busy} className={styles.primary} onClick={submit}>
            {busy ? 'Creating code…' : selected.offerId ? 'Replace code' : 'Create transfer code'}
          </button>
          {selected.offerId && <button type="button" disabled={busy} onClick={()=>setCancelling(true)}>Cancel transfer</button>}
          {!eventId && <button type="button" disabled={busy} onClick={()=>{select(undefined);setError('');}}>Choose another asset</button>}
        </>}
      </> : !choices ? !error && <p role="status">Loading assets…</p> : eventId ? <p>This disposal is no longer available for transfer.</p>
        : !choices.length ? <p>No sales or trade-ins are ready to send. Check Outgoing assets for pending transfers.</p> : <>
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
