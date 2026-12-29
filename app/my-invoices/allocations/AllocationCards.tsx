'use client';

import AtAssetSelect from '../../../components/AdminSelect';
import WholeRowGrid from '../../../components/WholeRowGrid';
import DateInput from '../../../components/DateInput';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Allocation } from '../../../lib/accounting-allocations';
import { categorySummary, costCategories } from '../../../lib/cost-categories';
import LedgerDetailsCard from '../../../components/LedgerDetailsCard';
import CostDetailIcon from '../../../components/CostDetailIcon';
import detail from '../../../components/CostDetailIcon.module.css';
import { IconBase } from '../LedgerIcons';
import local from './allocation.module.css';
import { useLedgerCardFocus } from '../../../lib/use-ledger-card-focus';
import focus from '../../../components/LedgerCardFocus.module.css';
import options from '../../asset-register/page.module.css';
import account from '../../account/page.module.css';
import manage from '../../../components/asset-register/AssetGroupManagerModal.module.css';
import type { AssetOption } from '../my-invoices-client';
import styles from '../page.module.css';
import { ChevronDownIcon, LinkedAssetIcon, ReportFileIcon } from '../LedgerIcons';
import { allocateCost, saveCostDetails, deleteCostAllocation } from './actions';

type Step = 'manage' | 'allocate' | 'edit' | 'delete';
const titles = {manage:'Manage cost', allocate:'Review and approve', edit:'Edit cost', delete:'Delete cost'};
const choices = [
  {step:'allocate', label:'Review and approve', sub:'Choose the asset for this cost.', icon:'asset'},
  {step:'edit', label:'Edit', sub:'Update the cost details.', icon:'document'},
  {step:'delete', label:'Delete', sub:'Remove this imported cost.', icon:'other'},
] as const;

export default function AllocationCards({files=[], rows, assets, status, money, dateLabel, onBack, retry, onChanged}: {
  files?: import('../../../lib/shared-invoice-review').SharedInvoice[];
  rows: Allocation[]; assets: AssetOption[]; status: string; money: (n:number)=>string; dateLabel:(date:string)=>string;
  onBack:()=>void; retry?:()=>void;
  onChanged:(message:string)=>Promise<void>;
}) {
  const [expanded,setExpanded] = useLedgerCardFocus('accounting-allocation');
  const [item,setItem] = useState<Allocation|null>(null);
  const [step,setStep] = useState<Step>('manage');
  const [search,setSearch] = useState('');
  const [asset,setAsset] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [reviewed,setReviewed] = useState(false);
  const matches = item?.matches?.filter(match => match.assetId === asset) ?? [];
  const assetById = new Map(assets.map(a => [a.id,a]));
  function begin(row: Allocation, next: Step) {
    setItem(row);
    setStep(next);
    setSearch('');
    setReviewed(false);
    setAsset(assetById.get(row.suggestedAsset ?? '')?.id ?? '');
    setError('');
  }
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (item && !dialog.current?.open) dialog.current?.showModal();
  },[item]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!item || busy) return;
    setBusy(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      if (step === 'allocate') {
        if (!asset || (matches.length && !reviewed)) return;
        await allocateCost(item.id,item.version,asset,String(form.get('category') ?? ''),matches.map(m => m.id));
      }
      if (step === 'delete') await deleteCostAllocation(item.id,item.version);
      if (step === 'edit') await saveCostDetails(item.id,item.version,{
        supplier:String(form.get('supplier')), invoice:String(form.get('invoice')), date:String(form.get('date')),
        description:String(form.get('description')), category:String(form.get('category')), total:Number(form.get('total')),vat:form.get('vat') ? Number(form.get('vat')) : null,
      });
      setItem(null);
      await onChanged(step === 'allocate' ? 'Cost approved and added to the ledger.' : step === 'delete' ? 'Imported cost deleted.' : 'Cost details saved.');
    } catch {
      setError('Could not save this change. Refresh the list and try again.');
    } finally {
      setBusy(false);
    }
  }
  const matchingAssets = assets.filter(a => [a.title,a.serialNumber,a.meta].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <section className={styles.invoicePanel} aria-label="Needs approval">
    <header className={local.heading}>
      <div aria-live="polite">
        <h2>{status || files.length ? 'Needs approval' : rows.length === 0 ? 'No costs need approval' :
          rows.length === 1 ? '1 cost needs approval' : rows.length + ' costs need approval'}</h2>
        <p>{status || (files.length ? 'Uploaded invoices stay in Documents. Reviewing a file does not create a cost.' : rows.length ? 'These costs will only appear in your ledger once approved.' : 'You’re up to date.')}</p>
      </div>
      {status && retry && !status.startsWith('Loading') &&
        <button className={styles.secondaryButtonSmall} onClick={retry}>Try again</button>}
      <button className={styles.secondaryButtonSmall} onClick={onBack}>← Back to ledger</button>
    </header>
    <div className={styles.invoiceList}>
      {files.map(file=><article key={file.id} className={styles.invoiceRow}>
        <div className={styles.invoiceHeader}>
          <div className={styles.invoiceTitleBlock}>
            <h2 className={styles.invoiceTitle}>{file.title}</h2>
            <p className={styles.invoiceReference}>{file.asset} · {file.sender} · {dateLabel(file.date)}</p>
            <strong>{file.possibleMatch?'Check the matching invoice number in Cost Ledger':'Invoice only · No matching reference yet'}</strong>
          </div>
          <a className={styles.secondaryButtonSmall} href={'/api/documents/'+file.documentId+'/download'}>View invoice</a>
          <button type="button" disabled={busy} className={styles.secondaryButtonSmall} onClick={async()=>{
            setBusy(true); setError('');
            try {
              const res=await fetch('/api/my-invoices/approvals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewInvoice:file.id})});
              if(!res.ok) throw Error();
              await onChanged('Invoice reviewed. The file is saved in Documents.');
            } catch {setError('Could not review this file. Refresh and try again.');}
            finally {setBusy(false);}
          }}>Mark reviewed</button>
        </div>
      </article>)}
      {!item && error && <p role="alert">{error}</p>}
      {rows.map(row => {
        const suggested = assetById.get(row.suggestedAsset ?? '');
        const duplicate = suggested && row.matches?.some(m => m.assetId === suggested.id);
        const action = !suggested ? 'Select asset' : duplicate ? 'Compare costs' : row.needsCategory ? 'Select category' : 'Approve';
        const open=expanded === row.id;
        const toggle=()=>setExpanded(open ? null : row.id);
        return <LedgerDetailsCard key={row.id} data-ledger-card={`accounting-allocation:${row.id}`} expanded={open} onToggle={toggle}
          className={`${styles.invoiceRow} ${focus.card} ${expanded && !open ? focus.muted : ''}`}>
          <div className={styles.invoiceHeader}>
            <div className={styles.invoiceTitleBlock}>
              <h2 className={styles.invoiceTitle}>{row.supplier}</h2>
              <p className={styles.invoiceReference}><span>{row.needsCategory ? 'Choose category' : categorySummary([row.category])}</span><span>Invoice {row.invoice}</span><span>{dateLabel(row.date)}</span></p>
              <div className={styles.invoiceBadges}>
                <span className={suggested ? styles.invoiceAssetPill : local.warning}><LinkedAssetIcon/>{suggested?.title || 'Select an asset'}</span>
                {duplicate && <span className={local.warning}>Possible duplicate</span>}
                <span className={local.source}><ReportFileIcon/>{row.provider}</span>
              </div>
            </div>
            <div className={styles.invoiceHeaderAside}>
              <div className={styles.invoiceValueBlock}><strong className={styles.invoicePrice}>{money(row.total)}</strong><span className={styles.invoiceVatLabel}>{row.total<0?'Credit note · ':''}Incl. VAT</span></div>
              <div className={styles.rowActions}>
                <button className={`${styles.secondaryButtonSmall} ${styles.invoiceEditButton}`} aria-controls={`allocation-${row.id}`} aria-expanded={open} onClick={toggle}><ChevronDownIcon className={styles.invoiceDetailsChevron}/>{open?'Close':'Review'}</button>
                <button className={`${styles.secondaryButtonSmall} ${action === 'Approve' ? local.approve : styles.invoiceEditButton}`} aria-haspopup="dialog" onClick={()=>begin(row,'allocate')}>{action}</button>
              </div>
            </div>
          </div>
          <div className={styles.invoiceDetails} hidden={!open} id={`allocation-${row.id}`}><h3>Cost details</h3>
            <div className={`${styles.invoiceDetailsGrid} ${detail.detailsGrid}`}>
              <dl className={detail.detailGroup}><div><dt><CostDetailIcon kind="asset"/>Asset</dt><dd>{suggested?.title || 'Unallocated'}</dd></div><div><dt><CostDetailIcon kind="document"/>Source</dt><dd>{row.provider}</dd></div></dl>
              <dl className={detail.detailGroup}><div><dt><CostDetailIcon kind="calendar"/>Invoice date</dt><dd>{dateLabel(row.date)}</dd></div></dl>
              <dl className={detail.detailGroup}><div><dt><CostDetailIcon kind="money"/>Excl. VAT</dt><dd>{row.vat == null ? 'Not recorded' : money(row.total-row.vat)}</dd></div><div><dt><CostDetailIcon kind="percent"/>VAT</dt><dd>{row.vat == null ? 'Not recorded' : money(row.vat)}</dd></div></dl>
            </div>
            {row.description && <p className={`${styles.invoiceNotes} ${detail.descriptionNote}`}><strong className={detail.sectionHeading}><CostDetailIcon kind="document"/>Description</strong>{row.description}</p>}
            <button className={styles.secondaryButtonSmall} onClick={()=>begin(row,'manage')}>Manage</button>
          </div>
        </LedgerDetailsCard>;
      })}
    </div>
    {item && <dialog ref={dialog} data-website-overlay className={`${local.dialog} ${manage.accountModal} ${account.modalTheme} ${options.umbrellaAccountModal} ${options.optionsModal} ${manage.manageModal}`}
      aria-labelledby="allocation-title" onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>setItem(null)}
      onClick={e=>{if(!busy && e.target===dialog.current){const rect=dialog.current.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)setItem(null);}}}>
      <header className={`${options.modalHeader} ${options.optionsModalHeader} ${manage.manageHeader}`}>
        <div className={options.modalHeaderText}><h2 id="allocation-title">{step==='allocate' && matches.length ? 'Compare costs' : titles[step]}</h2><p>{item.supplier} · {money(item.total)}</p></div>
        <button className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`} data-modal-close="true" disabled={busy} onClick={()=>setItem(null)} aria-label="Close">×</button>
      </header>
      <div className={`${options.modalScrollBody} ${options.optionsScrollBody} ${manage.manageMenuBody}`}>
        {step==='manage' ? <div className={`${options.optionsContent} ${manage.manageMenuContent}`}><WholeRowGrid className={`${options.optionsGrid} ${options.assetOptionsGrid} ${manage.manageMenuGrid}`}>
          {choices.map(c=><button key={c.step} className={`${options.optionActionButton} ${c.step==='delete'?options.optionDangerButton:options.optionFeaturedButton} ${manage.manageMenuAction}`} onClick={()=>setStep(c.step)}>
            <i className={`${manage.manageMenuIconTile} ${c.step==='delete'?manage.manageMenuRemoveIcon:manage.manageMenuEditIcon}`}><IconBase className={manage.manageMenuIconGlyph}>{c.step==='allocate' ? <path d="M3 7h6l2 2h10v12H3z M13 4h8m-3-3 3 3-3 3"/> : c.step==='edit' ? <path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/> : <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>}</IconBase></i><span><strong>{c.label}</strong><small className={manage.menuOptionSubtitle}>{c.sub}</small></span>
          </button>)}
        </WholeRowGrid></div> : <form onSubmit={submit} className={styles.invoiceFormCard}>
          {step==='allocate' && <>
            <p>Invoice {item.invoice} · {dateLabel(item.date)} · {item.needsCategory ? 'Choose category' : categorySummary([item.category])}</p>
            {asset && !search && <p><strong>{assetById.get(asset)?.title}</strong> <button type="button" className={styles.secondaryButtonSmall} onClick={()=>{setAsset('');setReviewed(false);}}>Change asset</button></p>}
            {!asset && <><label className={styles.pickerToolbar}>Search assets<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Asset name or serial number"/></label>
            <div className={styles.assetList}>{matchingAssets.map(a=><button type="button" className={styles.assetRow} aria-pressed={asset===a.id} key={a.id} onClick={()=>{setAsset(a.id);setSearch('');setReviewed(false);}}><span className={styles.assetInfo}><strong>{a.title}</strong><small>{[a.serialNumber,a.meta].filter(Boolean).join(' · ')}</small></span>{asset===a.id?'✓':''}</button>)}
              {!matchingAssets.length && <p>No matching assets.</p>}</div></>}
            {matches.length > 0 && <section className={local.comparison}>
              <strong>Possible duplicate</strong>
              <p>Compare the supplier, reference, date and amount before approving.</p>
              <article><strong>Incoming · {item.provider}</strong><p>{item.supplier} · {item.invoice} · {dateLabel(item.date)} · {money(item.total)}</p><p>{item.description}</p></article>
              {matches.map(m => <article key={m.id}><strong>In ledger · {m.source}</strong><p>{m.supplier} · {m.invoice} · {dateLabel(m.date)} · {money(m.total)}</p><p>{m.description}</p></article>)}
              <button type="button" className={styles.secondaryButtonSmall} onClick={()=>setStep('delete')}>Discard incoming cost</button>
              <label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> This is a separate cost. Keep both.</label>
            </section>}
            {item.needsCategory && <div className={styles.formGrid}><label>Cost category<AtAssetSelect name="category" defaultValue="" required><option value="" disabled>Choose category</option>{costCategories.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</AtAssetSelect></label></div>}</>}
          {step==='edit' && <div className={styles.formGrid}>
            <label className={styles.field}>Supplier<input name="supplier" defaultValue={item.supplier} required maxLength={180}/></label>
            <label className={styles.field}>Invoice number<input name="invoice" defaultValue={item.invoice} required maxLength={120}/></label>
            <label className={styles.field}>Invoice date<DateInput name="date" required defaultValue={item.date} /></label>
            <label className={styles.field}>Total incl. VAT (R)<input type="number" step="0.01" name="total" required defaultValue={item.total}/></label>
            <label className={styles.field}>VAT included (R)<input type="number" step="0.01" name="vat" defaultValue={item.vat ?? ''}/></label>
            <label className={styles.field}>Category<AtAssetSelect name="category" required defaultValue={item.needsCategory ? '' : item.category}>{item.needsCategory && <option disabled value="">Choose category</option>}{costCategories.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</AtAssetSelect></label>
            <label className={styles.field}>Description<textarea name="description" maxLength={5000} defaultValue={item.description}/></label>
          </div>}
          {step==='delete' && <p>Remove invoice {item.invoice} from Needs approval? Importing the same line again will keep it removed.</p>}
          {error && <p role="alert">{error} <button type="button" onClick={()=>{setItem(null);retry?.();}}>Refresh list</button></p>}
          <footer className={styles.modalFooter}><button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{setStep('manage');setError('');}}>Back</button>
            <button className={step==='delete'?styles.dangerButtonSmall:styles.primaryButton} disabled={busy||(step==='allocate'&&(!asset || (matches.length>0 && !reviewed)))}>{busy?'Saving…':step==='delete'?'Delete':step==='edit'?'Save changes':'Approve cost'}</button></footer>
        </form>}
      </div>
    </dialog>}
  </section>;
}
