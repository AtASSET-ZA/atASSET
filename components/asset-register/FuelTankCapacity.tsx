'use client';

import { useEffect, useState } from 'react';
import styles from '../../app/asset-register/page.module.css';

export default function FuelTankCapacity({assetId}:{assetId:string}) {
  const [open,setOpen] = useState(false);
  const [saved,setSaved] = useState<string>();
  const [draft,setDraft] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(()=>{
    if (!open) return;
    const controller = new AbortController();
    setSaved(undefined);
    setMessage('');
    async function load() {
      const response = await fetch('/api/fuel?capacityAsset='+encodeURIComponent(assetId),
        {cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (controller.signal.aborted) return;
      const value = String(data.litres ?? '');
      setSaved(value);
      setDraft(value);
    }
    void load().catch(()=>{if (!controller.signal.aborted) setMessage('Could not load capacity. Reopen to try again.');});
    return ()=>controller.abort();
  },[assetId,open]);

  async function save() {
    if (busy || saved === undefined) return;
    setBusy(true);
    setMessage('');
    try {
      const litres = draft.trim() === '' ? null : Number(draft.replace(',','.'));
      if (litres !== null && (!/^\d+([.,]\d{1,3})?$/.test(draft) || litres <= 0 || litres >= 1e9)) {
        setMessage('Enter positive litres with up to three decimal places.');
        return;
      }
      const response = await fetch('/api/fuel',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({assetId,litres})});
      if (!response.ok) throw Error();
      setSaved(draft);
      setMessage(litres === null ? 'Capacity removed.' : 'Capacity saved.');
    } catch { setMessage('Could not save capacity. Try again.'); }
    finally { setBusy(false); }
  }

  return <details style={{marginTop:'1rem'}} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary style={{cursor:'pointer',fontWeight:650}}>Fuel tank capacity (optional)</summary>
    {open && saved !== undefined && <>
      <p>Enter the total capacity of all fuel tanks on this asset. Leave blank if unknown.</p>
      <div style={{display:'flex',alignItems:'center',gap:'1rem',flexWrap:'wrap'}}>
        <label>Capacity (L) <input inputMode="decimal" style={{width:'9rem',font:'inherit',padding:'.6rem'}}
          disabled={busy} value={draft} onChange={event=>{setDraft(event.target.value);setMessage('');}} /></label>
        <button type="button" className={styles.primaryButton} disabled={busy || draft===saved} onClick={()=>void save()}>
          {busy ? 'Saving…' : !draft && saved ? 'Remove capacity' : 'Save capacity'}
        </button>
      </div>
    </>}
    <span role="status">{message || (open && saved===undefined ? 'Loading capacity…' : '')}</span>
  </details>;
}
