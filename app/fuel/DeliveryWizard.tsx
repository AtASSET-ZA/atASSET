'use client';

import {useState} from 'react';
import CaptureUploadDropzone from '../../components/CaptureUploadDropzone';
import DateInput from '../../components/DateInput';
import {useFuelGuidance} from '../../components/FuelGuidance';
import {formatFuelSlipDate} from '../../lib/fuel-recording';
import {calculatePurchaseValue} from '../../lib/fuel-slip-number';
import {RecordingWizard} from './recording-wizard';
import {RecordingProgress} from './recording-fields';
import {FuelSlipDetailIcon, StorageFieldIcon} from './recording-icons';
import wizard from '../../components/AimWizardModal.module.css';
import attachment from '../my-invoices/manual-cost-attachment.module.css';
import styles from './page.module.css';

export type Delivery = {date:string; litres:string; supplier:string; total:string; note:string};
type Props = {
  tank: {name:string; fuelType:string; currentLitres:number; capacityLitres:number|null};
  today:string;
  busy:boolean;
  message:string;
  close:()=>void;
  back:()=>void;
  save:(delivery:Delivery, proof?:File)=>void;
};
type Step = 'details' | 'attachment' | 'confirm';
type Cost = 'pricePerLitre' | 'totalAmount';
const litres = (n:number) => n.toLocaleString('en-US',{maximumFractionDigits:3}).replace(/,/g,'\u00a0').replace('.',',')+' L';
const rand = (n:string, precision=2) => 'R'+Number(n).toLocaleString('en-US',{
  minimumFractionDigits:2, maximumFractionDigits:precision,
}).replace(/,/g,'\u00a0').replace('.',',');

function decimal(raw:string, precision:number) {
  const text = raw.trim();
  if (!/^\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?$/.test(text) || (text.split(/[.,]/)[1]?.length ?? 0)>precision) return '';
  const value = text.replace(/\s/g,'').replace(',','.');
  return Number(value)>0 && Number.isFinite(Number(value)) ? value : '';
}

// The last cost entered drives recalculation. Editing price must never change stock volume.
export function deliveryAmounts(volume:string, source:Cost, raw:string, current:number, capacity:number|null) {
  const quantity = decimal(volume,3);
  const price = source==='pricePerLitre';
  const amount = decimal(raw,price?4:2);
  const inputs = {litres:quantity,pricePerLitre:price?amount:'',totalAmount:price?'':amount};
  const calculated = calculatePurchaseValue(inputs,price?'totalAmount':'pricePerLitre');
  const after = Math.round((current+Number(quantity))*1000)/1000;
  return {
    quantity, after, price:price?amount:calculated, total:price?calculated:amount,
    volumeError: !quantity ? 'Enter positive litres with up to 3 decimal places.'
      : capacity!=null && after>capacity ? 'This delivery exceeds tank capacity by '+litres(after-capacity)+'.' : undefined,
    costError: raw.trim() && (!amount || (quantity && !calculated))
      ? 'Check the '+(price?'price per litre':'total amount')+' or leave it blank.' : undefined,
  };
}

export default function DeliveryWizard({tank,today,busy,message,close,back,save}:Props) {
  const [step, setStep] = useState<Step>('details');
  const [draft,setDraft] = useState({date:today, supplier:'', volume:'', note:'', source:'pricePerLitre' as Cost,
    amount:'', proof:undefined as File|undefined});
  const [snapshot,setSnapshot] = useState<typeof draft>();
  const {date,supplier,volume,note,source,amount,proof} = draft;
  const values = deliveryAmounts(volume,source,amount,tank.currentLitres,tank.capacityLitres);
  const fuel = tank.fuelType.toLowerCase()==='adblue' ? 'AdBlue' : tank.fuelType.charAt(0).toUpperCase()+tank.fuelType.slice(1);
  const details = step==='details';
  const review = step==='confirm';
  const guide = useFuelGuidance(details ? {
    date:!date || date>today ? 'Choose today or an earlier date.' : undefined,
    litres:values.volumeError, [source]:values.costError,
  } : {});
  function move(to:Step) {
    guide.reset();
    setStep(to);
  }
  function edit(to:Step, label:string) {
    return <button type="button" disabled={busy} className={styles.slipEditSection} aria-label={'Edit '+label}
      onClick={()=>{setSnapshot(draft); move(to);}}>Edit</button>;
  }
  function previous() {
    if (snapshot) {setDraft(snapshot); setSnapshot(undefined); move('confirm');}
    else if (details) back();
    else move(review?'attachment':'details');
  }
  function next() {
    if (busy || !guide.validate()) return;
    if (review) {
      if (values.volumeError || values.costError) {move('details'); return;}
      save({date,supplier,litres:values.quantity,total:values.total,note},proof);
      return;
    }
    move(details && !snapshot?'attachment':'confirm');
    setSnapshot(undefined);
  }
  function cost(field:Cost,label:string,computed:string) {
    const {className,...control} = guide.field(field,styles.invoiceCurrencyInput);
    return <label className={styles.invoiceCurrencyField}>
      <span className={styles.fuelEntryLabel}>{label} (optional)</span>
      <div className={className}><span aria-hidden="true">R</span>
        <input {...control} type="text" inputMode="decimal" placeholder="0.00" value={source===field ? amount : computed ? rand(computed,field==='pricePerLitre'?4:2).slice(1) : ''}
          onChange={e=>setDraft({...draft,source:field,amount:e.target.value})}/>
      </div>{guide.hint(field)}
    </label>;
  }
  return <RecordingWizard id="storage-delivery" title={review?'Review delivery':'Record delivery'} step={step}
    subtitle={tank.name+' · '+(details?'Fuel delivery':review?fuel:'Supporting document · Optional')}
    question={details?'What are the delivery details?':review?undefined:'Would you like to attach an invoice or delivery note?'}
    progress={<RecordingProgress index={details?0:review?2:1} count={3}/>} busy={busy} onClose={close}
    actions={<>
      <button type="button" disabled={busy} className={styles.secondaryButton+' '+wizard.secondaryAction} onClick={previous}>
        {snapshot?'Cancel edit':'Back'}</button>
      <button type="button" disabled={busy} className={[styles.primaryButton,wizard.primaryAction,guide.action].join(' ')} onClick={next}>
        {busy?'Saving…':review?'Save delivery':snapshot?'Return to review':details?'Next':proof||note.trim()?'Review':'Skip'}</button>
    </>}>
    {details ? <section className={styles.invoiceFormCard+' '+styles.purchaseCard}>
      <div className={styles.formGrid}>
        <label><span className={styles.fuelEntryLabel}>Supplier (optional)</span>
          <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="supplier"/>
            <input maxLength={160} placeholder="Supplier name" value={supplier} onChange={e=>setDraft({...draft,supplier:e.target.value})}/>
          </span></label>
        <label><span className={styles.fuelEntryLabel}>Delivery date</span>
          <DateInput autoSlashes max={today} value={date} onValueChange={value=>setDraft({...draft,date:value})} {...guide.field('date')}/>
          {guide.hint('date')}</label>
        <label><span className={styles.fuelEntryLabel}>Fuel type</span>
          <span className={styles.fuelEntryInput}><StorageFieldIcon kind="fuel"/><input readOnly value={fuel}/></span></label>
      </div>
      <div className={styles.formGrid}>
        <label><span className={styles.fuelEntryLabel}>Litres delivered</span>
          <span className={styles.fuelEntryInput}><StorageFieldIcon kind="capacity"/>
            <input {...guide.field('litres')} type="text" inputMode="decimal" placeholder="0.00" value={volume}
              onChange={e=>setDraft({...draft,volume:e.target.value})}/></span>
          {guide.hint('litres',!!values.quantity)}</label>
        {cost('pricePerLitre','Price per litre',values.price)}
        {cost('totalAmount','Total amount',values.total)}
      </div>
    </section> : !review ? <>
      <section className={styles.invoiceFormCard+' '+styles.fuelEvidenceCard}>
        <CaptureUploadDropzone clickableZone title="Drop a document here or browse"
          description="PDF, JPG, PNG or WebP · Up to 12 MB" inputLabel="Choose invoice or delivery note"
          selectedCount={proof?1:0} selectedLabel="Replace file" maxFileSizeMb={12}
          onFiles={files=>setDraft({...draft,proof:files[0]})}/>
        {proof && <div className={attachment.fileRow+' '+styles.fuelEvidenceRow}>
          <span className={attachment.fileName}>{proof.name}</span>
          <button type="button" onClick={()=>setDraft({...draft,proof:undefined})}>Remove</button>
        </div>}
      </section>
      <label className={styles.deliveryNotes}>
        <span className={styles.fuelEntryLabel}>Notes (optional)</span>
        <input value={note} placeholder="Add a note..." maxLength={2000} onChange={e=>setDraft({...draft,note:e.target.value})}/>
      </label>
    </> : <>
      <div className={styles.slipPurchase}>
        <div><strong>{supplier.trim() || 'Supplier not provided'}</strong><span>{formatFuelSlipDate(date)}</span></div>
        <div><strong>{litres(Number(values.quantity))} {fuel}</strong>{values.price && <span>{rand(values.price,4)}/L</span>}</div>
        <strong>{values.total?rand(values.total):'—'}</strong>{edit('details','delivery details')}
      </div>
      <dl className={styles.slipReviewGrid}>
        <div><dt>Tank balance {edit('details','litres delivered')}</dt><dd>{litres(tank.currentLitres)} → {litres(values.after)}</dd></div>
        <div><dt>Notes {edit('attachment','notes')}</dt><dd>{note.trim() || 'Not recorded'}</dd></div>
        <div><dt>Tank capacity</dt><dd>{tank.capacityLitres==null?'Not recorded':litres(tank.capacityLitres)}</dd></div>
        <div><dt>Attachment {edit('attachment','attachment')}</dt><dd>{proof?.name || 'None'}</dd></div>
      </dl>
      {message && <p role="alert" className={styles.fuelSlipValidationNotice}>{message}</p>}
    </>}
  </RecordingWizard>;
}
