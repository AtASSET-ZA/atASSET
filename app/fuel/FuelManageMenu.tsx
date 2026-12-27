'use client';

import { useId, useState, useEffect, type Ref } from 'react';
import WholeRowGrid from '../../components/WholeRowGrid';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import styles from './page.module.css';
import accountStyles from '../account/page.module.css';

export default function FuelManageMenu({ asset, dialogRef, subtitle, movement, review, dismiss, close, edit, remove }: {
  asset?: {id:string; title:string; refresh:()=>void};
  dialogRef: Ref<HTMLElement>;
  subtitle: string;
  movement?: boolean;
  review?: boolean;
  dismiss: () => void;
  close: () => void;
  edit: () => void;
  remove: () => void;
}) {
  const titleId = useId();
  const noun = movement ? 'fuel movement' : 'fuel slip';
  return (
    <div className={`${styles.fuelSlipSubModalBackdrop} ${styles.accountFuelBackdrop} ${styles.slipManageBackdrop}`} data-website-overlay onClick={dismiss}>
      <section className={`${umbrellaStyles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${umbrellaStyles.manageModal} ${umbrellaStyles.manageTypography}`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <header className={`${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}`}>
          <div className={registerStyles.modalHeaderText}><h2 id={titleId}>Manage {noun}</h2><p>{subtitle}</p></div>
          <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={close} aria-label={'Close manage '+noun} data-modal-close="true">×</button>
        </header>
        <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody}`}>
          <div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>
            <WholeRowGrid className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid} ${umbrellaStyles.softActions}`}>
          <button type="button" data-action-tone="edit" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} onClick={edit}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg></i>
            <span><strong>{review ? 'Review / complete' : 'Edit'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>Check and update {movement ? 'movement' : 'slip'} details.</small></span>
          </button>
          <button type="button" data-action-tone="danger" className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} onClick={remove}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg></i>
            <span><strong>{movement ? 'Delete' : 'Void'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>{movement ? 'Delete this fuel movement.' : 'Void this fuel slip.'}</small></span>
          </button>
            </WholeRowGrid>
            {asset && <AssetSettings key={asset.id} asset={asset} />}
          </div>
        </div>
      </section>
    </div>
  );
}

function AssetSettings({asset}:{asset:{id:string; title:string; refresh:()=>void}}) {
  const [open,setOpen] = useState(false);
  const [value,setValue] = useState<number|null>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    if (!open) return;
    const controller = new AbortController();
    setFailed(false);
    setValue(undefined);
    async function load() {
      const response = await fetch('/api/fuel?insightsAsset='+encodeURIComponent(asset.id),{cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) setValue(data.capacity ?? null);
    }
    void load().catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[asset.id,open]);
  return <details className={styles.assetCapacity} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Asset settings</summary>
    <strong>{asset.title}</strong>
    {failed ? <p role="alert">Could not load tank capacity. Reopen asset settings to retry.</p>
      : value === undefined ? <p>Loading capacity…</p>
      : <AssetCapacity key={String(value)} assetId={asset.id} value={value} refresh={next=>{setValue(next);asset.refresh();}} />}
  </details>;
}

function AssetCapacity({assetId,value,refresh}:{assetId:string;value:number|null;refresh:(value:number|null)=>void}) {
  const [litres,setLitres] = useState(String(value ?? ''));
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/fuel',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({assetId,litres:litres === '' ? null : Number(litres)})});
      if (!response.ok) throw Error();
      refresh(litres === '' ? null : Number(litres));
    } catch { setMessage('Could not save capacity. Check the litres and try again.'); }
    finally { setBusy(false); }
  }
  return <div>

    <p>Enter the combined capacity of the asset’s fuel tanks. Leave blank if unknown. This checks past and future fills.</p>
    <label>Asset tank capacity (L) <input type="number" inputMode="decimal" min="0.001" step="0.001" value={litres}
      onChange={e=>{setMessage('');setLitres(e.target.value);}} /></label>
    <button type="button" className={styles.slipEditSection} disabled={busy || litres===String(value??'') ||
      (litres!=='' && !(Number(litres)>=0.001 && Number(litres)<1e9))} onClick={()=>void save()}>
      {busy ? 'Saving…' : litres ? 'Save capacity' : 'Remove capacity'}</button>
    {message && <p role="alert">{message}</p>}
  </div>;
}
