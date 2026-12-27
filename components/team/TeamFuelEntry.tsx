'use client';
import AtAssetSelect from '../AdminSelect';
import {useState} from 'react';
import {useDesktopControls} from '../DesktopWorkspace';
import { useFuelGuidance, type FuelErrors } from '../FuelGuidance';
import { refillCapacityError } from '../../lib/fuel-recording';
import type { FuelLedgerStorage } from '../../lib/fuel-ledger';
import TeamModal from './TeamModal';
import styles from './team.module.css';

type TeamTank = Pick<FuelLedgerStorage, 'id' | 'name' | 'capacityLitres' | 'currentLitres'> & { balanceNeedsChecking?: boolean };

export default function TeamFuelEntry({tanks,assets,onSaved}:{tanks:TeamTank[];assets:{id:string;title:string}[];onSaved:()=>Promise<void>}) {
  const desktop=useDesktopControls();
  const [mode,setMode]=useState<'issue'|'stock_in'|'dip'|null>(null),[tank,setTank]=useState(''),[asset,setAsset]=useState(''),[litres,setLitres]=useState(''),[percent,setPercent]=useState(''),[activity,setActivity]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[eventId,setEventId]=useState('');
  const errors: FuelErrors = {};
  const selected = tank ? tanks.find(entry => entry.id === tank) : undefined;
  if (!tank) errors.tank = 'Choose a fuel tank.';
  if (mode === 'issue' && !asset) errors.asset = 'Choose the asset that received the fuel.';
  if (!/^\d+(\.\d{1,3})?$/.test(litres) || !Number.isFinite(Number(litres)) || (mode !== 'dip' && Number(litres) <= 0)) {
    errors.litres = mode === 'dip' ? 'Enter the measured litres, including zero if empty.' : 'Enter more than 0 litres with up to three decimal places.';
  } else if (selected && navigator.onLine) {
    const { capacityLitres, currentLitres } = selected;
    const amount = Number(litres);
    const knownBalance = !selected.balanceNeedsChecking && Number.isFinite(currentLitres);
    if (mode === 'stock_in' && knownBalance) {
      errors.litres = refillCapacityError(selected, amount);
    } else if (mode === 'issue' && knownBalance && amount > currentLitres) {
      errors.litres = `Only ${currentLitres.toLocaleString('en-ZA')} L available. Check the amount or update the tank balance.`;
    } else if (mode !== 'issue' && capacityLitres != null && amount > capacityLitres) {
      errors.litres = `The tank holds ${capacityLitres.toLocaleString('en-ZA')} L. Enter that amount or less.`;
    }
  }
  if (mode === 'issue') {
    if (!percent || !Number.isInteger(Number(percent)) || Number(percent) < 0 || Number(percent) > 100) {
      errors.percent = 'Enter a whole percentage from 0 to 100.';
    }
    if (activity.trim().length < 2) errors.activity = 'Describe the activity using at least two characters.';
  }
  const guide = useFuelGuidance(errors);
  if (!desktop.workspace || !desktop.can('recordFuelIssues') && !desktop.can('refillFuel')) return null;
  function open(next:'issue'|'stock_in'|'dip') {guide.reset();setMode(next);setTank('');setAsset('');setLitres('');setPercent('');setActivity('');setError('');setEventId(crypto.randomUUID());}
  async function save(e:React.FormEvent) {
    e.preventDefault();if(busy || !mode || !guide.validate())return;setBusy(true);setError('');
    try {
      let location: {latitude?:number;longitude?:number}={};
      if(mode==='issue') {
        const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:15000}));
        location={latitude:position.coords.latitude,longitude:position.coords.longitude};
      }
      const response=await desktop.request(`/api/fuel/storage/${encodeURIComponent(tank)}/${mode==='issue'?'issue':'stock'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,assetId:asset,litres:Number(litres),currentLitres:Number(litres),assetFuelPercentAfter:Number(percent),activityText:activity,clientEventId:eventId,...location})});
      const data=await response.json();if(!response.ok)throw Error(data.error || 'Could not save fuel entry.');
      setMode(null);await onSaved();
    } catch(e) {setError(e instanceof Error?e.message:'Allow location access and try again.');} finally {setBusy(false);}
  }
  return <section className={styles.card}><div className={styles.actions}>
    {desktop.can('recordFuelIssues') && <button className={styles.button} onClick={()=>open('issue')}>Record fuel issued</button>}
    {desktop.can('refillFuel') && <><button className={styles.button} onClick={()=>open('stock_in')}>Record tank refill</button><button className={styles.button} onClick={()=>open('dip')}>Record dip reading</button></>}
    </div>{mode && <TeamModal ownerStyle title={mode==='issue'?'Record fuel issued':mode==='dip'?'Record dip reading':'Record tank refill'} onClose={()=>{if(!busy)setMode(null);}} busy={busy}>
      <form noValidate onSubmit={save} className={styles.body}>
        <div className={styles.grid}>
          <label className={styles.field}>Fuel tank
            <AtAssetSelect {...guide.field('tank', styles.input)} required value={tank} onChange={e=>setTank(e.target.value)}>
              <option value="">Choose a tank</option>
              {tanks.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
            </AtAssetSelect>
            {guide.hint('tank')}
          </label>
          {mode==='issue' && <label className={styles.field}>Asset
            <AtAssetSelect {...guide.field('asset', styles.input)} required value={asset} onChange={e=>setAsset(e.target.value)}>
              <option value="">Choose an asset</option>
              {assets.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
            </AtAssetSelect>
            {guide.hint('asset')}
          </label>}
          <label className={styles.field}>{mode==='dip'?'Measured tank level (litres)':'Litres'}
            <input {...guide.field('litres', styles.input)} type="number" min={mode==='dip'?0:0.001} step="0.001" required value={litres} onChange={e=>setLitres(e.target.value)}/>
            {guide.hint('litres')}
          </label>
          {mode==='issue' && <>
            <label className={styles.field}>Asset fuel level after filling (%)
              <input {...guide.field('percent', styles.input)} type="number" min="0" max="100" required value={percent} onChange={e=>setPercent(e.target.value)}/>
              {guide.hint('percent')}
            </label>
            <label className={styles.field}>Activity
              <input {...guide.field('activity', styles.input)} required minLength={2} maxLength={120} value={activity} onChange={e=>setActivity(e.target.value)}/>
              {guide.hint('activity')}
            </label>
          </>}
        </div>
        {mode==='issue' && <p>Your location is recorded with this fuel issue.</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={busy} onClick={()=>setMode(null)}>Cancel</button>
          <button className={`${styles.primary} ${busy || error ? '' : guide.action}`} disabled={busy}>{busy?'Saving…':'Save entry'}</button>
        </div>
      </form>
    </TeamModal>}</section>;
}
