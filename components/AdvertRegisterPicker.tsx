'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdvertSourceAsset } from '../lib/advert-source';
import { ManageRegisterDialog, type RegisterKind } from './asset-register/BusinessRegisterDialog';
import { useLeadDialog } from './leads/useLeadDialog';
import SingleAssetPicker from './SingleAssetPicker';
import AssetChooseIcon from './AssetChooseIcon';
import owner from '../app/maintenance/page.module.css';
import picker from './AssetPicker.module.css';

type Register = { id: string; kind: RegisterKind; name: string; count: number };
type Choice = { id: string; registerId: string; title: string; client: string; detail: string; serialNumber: string; registrationNumber: string };

async function read<T>(endpoint: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const response = await fetch(endpoint + '?' + new URLSearchParams(params), { cache: 'no-store', signal });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || 'Could not load assets. Please try again.');
  return data;
}

export default function AdvertRegisterPicker({ endpoint, onClose, onSelect }: {
  endpoint: string; onClose: () => void; onSelect: (asset: AdvertSourceAsset) => void;
}) {
  const [registers, setRegisters] = useState<Register[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<RegisterKind>();
  const [client, setClient] = useState<Register>();
  const [search, setSearch] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    read<{ registers: Register[] }>(endpoint, {scope:'registers'}, controller.signal)
      .then(data => { if (!controller.signal.aborted) setRegisters(data.registers); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [endpoint, attempt]);

  const clients = registers?.filter(r => r.kind === 'client') ?? [];
  if (!scope) return <ManageRegisterDialog forAdvert onClose={onClose}
    counts={registers && {business: registers.length - clients.length, client: clients.length}}
    onChoose={setScope} onRetry={failed ? () => { setFailed(false); setAttempt(n => n+1); } : undefined} />;
  if (scope === 'client' && !client) return <ClientPicker clients={clients} search={search} setSearch={setSearch}
    onChoose={setClient} onBack={() => { setSearch(''); setScope(undefined); }} onClose={onClose} />;
  return <AssetStep endpoint={endpoint} scope={scope} client={client} onClose={onClose} onSelect={onSelect}
    onBack={() => client ? setClient(undefined) : setScope(undefined)} />;
}

function AssetStep({ endpoint, scope, client, onClose, onBack, onSelect }: {
  endpoint: string; scope: RegisterKind; client?: Register; onClose: () => void; onBack: () => void;
  onSelect: (asset: AdvertSourceAsset) => void;
}) {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selection = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const params: Record<string, string> = client ? {scope, registerId: client.id} : {scope};
    read<{choices: Choice[]}>(endpoint, params, controller.signal)
      .then(data => { if (!controller.signal.aborted) setChoices(data.choices); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load assets. Go back and try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); selection.current?.abort(); };
  }, [endpoint, scope, client]);

  async function select(choice: Choice) {
    if (selection.current) return;
    const controller = new AbortController();
    selection.current = controller;
    setBusy(true);
    setError('');
    try {
      const data = await read<{asset: AdvertSourceAsset}>(endpoint, {
        scope, registerId: choice.registerId, assetId: choice.id,
      }, controller.signal);
      if (!controller.signal.aborted) onSelect(data.asset);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Could not open this asset.');
        setBusy(false);
        selection.current = null;
      }
    }
  }

  return <SingleAssetPicker assets={choices} subtitle={client?.name || 'Business assets'}
    loading={loading} busy={busy} error={error} onNext={select} onClose={onClose} onBack={onBack} />;
}

function ClientPicker({ clients, search, setSearch, onChoose, onBack, onClose }: {
  clients: Register[]; search: string; setSearch: (value: string) => void;
  onChoose: (client: Register) => void; onBack: () => void; onClose: () => void;
}) {
  const dialog = useLeadDialog(onClose);
  const visible = clients.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className={`${owner.page} ${owner.modalBackdrop} ${picker.overlay}`} data-website-overlay>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="advert-client-picker"
      className={`${owner.assetModal} ${picker.modal}`} data-asset-choice-surface="true" data-asset-choice-modal="true">
      <header className={owner.modalHeader} data-asset-choice-header="true">
        <div><h2 id="advert-client-picker">Choose client</h2><p>Client registers</p></div>
        <button type="button" className={owner.closeButton} aria-label="Close client picker" data-modal-close="true" onClick={onClose}>×</button>
      </header>
      <div className={owner.modalDivider}/>
      <div className={owner.pickerToolbar} data-asset-choice-toolbar="true">
        <input autoFocus value={search} placeholder="Search clients or businesses" aria-label="Search clients or businesses" onChange={e=>setSearch(e.target.value)}/>
        <button type="button" className={owner.secondaryButton} onClick={()=>setSearch('')}>Clear</button>
      </div>
      <div className={owner.assetList} data-asset-choice-list="true">
        {visible.map(item => <button type="button" key={item.id} className={owner.assetRow} data-asset-choice-row="true" onClick={() => onChoose(item)}>
          <span className={owner.assetInfo} data-asset-choice-copy="true">
            <strong>{item.name}</strong>
            <small data-asset-choice-meta="true">{item.count} {item.count === 1 ? 'asset' : 'assets'}</small>
          </span>
          <span className={owner.assetValue} data-asset-choice-value="true"><AssetChooseIcon/></span>
        </button>)}
        {!visible.length && <p className={owner.emptyState}>{search ? 'No matching clients.' : 'No client registers available.'}</p>}
      </div>
      <footer className={owner.modalFooter} data-asset-choice-footer="true">
        <button type="button" className={owner.secondaryButton} onClick={onBack}>Back</button>
      </footer>
    </section>
  </div>;
}
