'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {pulseRegisterField} from '../asset-register/RegisterFieldPulse';
import LeadActionDialog from './LeadActionDialog';
import AssetDetailsFields from '../AssetDetailsFields';
import AssetFlowProgress from '../asset-register/AssetFlowProgress';
import {identityLabels,type IdentityField} from '../../lib/shared-fact-editor';
import layout from '../../app/asset-register/asset-update-refinements.module.css';
import styles from '../../app/asset-register/page.module.css';
import css from './SharedIdentityDialog.module.css';

type Fields = Partial<Record<IdentityField,string>>;
type Identity = {fields:Fields; version:string; kind:string; family:string};
const kindLabels:Record<string,string> = {equipment:'Equipment',tractor:'Equipment',vehicle:'Vehicle',property:'Land & Property',tools:'Tools',
  boat:'Boat',stock:'Stock',manual:'Contents & electronics',other:'Other'};

const steps = [{id:'identity',label:'Asset identity'},{id:'year',label:'Asset details'}] as const;

export default function SharedIdentityDialog({title,endpoint,initialField,fromRegisterCard,licenceLayout=false,compactActions=false,onDialogChange,onClose,onSaved}:{
  title:string; endpoint:string; initialField?:IdentityField; fromRegisterCard?:boolean; licenceLayout?:boolean; compactActions?:boolean; onDialogChange?:(open:boolean)=>void; onClose:()=>void; onSaved:()=>void;
}) {
  const [identity,setIdentity] = useState<Identity|null>(null);
  const [fields,setFields] = useState<Fields>({});
  const [yearSlide,setYearSlide] = useState(initialField==='yearModel');
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  useEffect(()=>{
    onDialogChange?.(true);
    return ()=>onDialogChange?.(false);
  },[onDialogChange]);
  useEffect(()=>{
    const controller = new AbortController();
    async function read() {
      const res = await fetch(endpoint,{cache:'no-store',signal:controller.signal});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load asset identity.');
      if (!controller.signal.aborted) {setIdentity(data);setFields(data.fields);}
    }
    read().catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[endpoint]);
  useEffect(()=>{
    if (!identity) return;
    const year = '[data-asset-detail-edit-target="year"] input';
    const selector = yearSlide
      ? initialField==='yearModel' ? year : 'input[name="registeredOwner"], '+year
      : `input[name="${initialField ?? 'title'}"]`;
    const target = form.current?.querySelector<HTMLInputElement>(selector);
    if (!target || target.disabled || target.readOnly) return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
    if (fromRegisterCard && initialField) pulseRegisterField(target);
  },[identity,initialField,yearSlide,fromRegisterCard]);
  const ownership=initialField==='registeredOwner' || initialField==='engineNumber';
  const hasYear = Object.hasOwn(fields,'yearModel');
  const guided = !initialField && (hasYear || Object.hasOwn(fields,'registeredOwner'));
  const hasNext = guided && !yearSlide;
  const patch = Object.fromEntries(Object.entries(fields).filter(([key,value])=>value.trim()!==identity?.fields[key as IdentityField]));
  async function save() {
    if (!identity || saving || !Object.keys(patch).length) return;
    setError('');setSaving(true);
    try {
      const res = await fetch(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:identity.version,patch})});
      if (!res.ok) throw new Error((await res.json()).error || 'Could not save asset identity.');
      onSaved();
    } catch(e) {setError(e instanceof Error ? e.message : 'Could not save asset identity.');setSaving(false);}
  }
  const licensing = !initialField && Object.hasOwn(fields,'title') && licenceLayout;
  const engine = Object.hasOwn(fields,'engineNumber');
  function identityInput(key:IdentityField) {
    if (!identity || !Object.hasOwn(fields,key)) return null;
    return <label key={key} className={styles.field}><span>{identityLabels[key]}</span>
            <input name={key} value={fields[key]} required={!ownership && key!=='engineNumber' && (key==='title' || Boolean(identity.fields[key]))} maxLength={ownership || key==='engineNumber' ? 250 : key==='serialNumber'?200:240}
              disabled={saving} onChange={e=>setFields({...fields,[key]:e.target.value})}/>
          </label>;
  }
  const ownershipFields = yearSlide && <>
    {Object.hasOwn(fields,'registeredOwner') && <label className={styles.field}><span>Owner</span>
      <input name="registeredOwner" value={fields.registeredOwner} maxLength={250} placeholder="Optional" disabled={saving}
        onChange={event=>setFields({...fields,registeredOwner:event.target.value})}/>
    </label>}
    {hasYear && <AssetDetailsFields year={fields.yearModel ?? ''} onYear={yearModel=>setFields({...fields,yearModel})}
      className={licensing ? css.yearContents : css.yearField} canUsage={false} canCondition={false} disabled={saving}/>}
  </>;
  const heading = [identity?.fields.yearModel && 'Year model: '+identity.fields.yearModel,
    identity?.fields.serialNumber && 'Serial: '+identity.fields.serialNumber].filter(Boolean).join(' · ');
  return <LeadActionDialog title={licensing ? title : ownership ? 'Update '+identityLabels[initialField].toLowerCase() : initialField==='yearModel' ? 'Update year model' : 'Update asset'} assetTitle={licensing ? heading || 'Update asset' : title} onClose={onClose} busy={saving} className={licensing ? [layout.pagedDialog,css.ownerDialog,css.compactActions].join(" ") : compactActions ? css.dialog+' '+css.compactActions : css.dialog}
    progress={guided && <AssetFlowProgress label="Update asset" steps={steps} current={yearSlide ? 1 : 0} reviewed={yearSlide ? ['identity'] : []}/>}
    footer={<>{(!licensing || yearSlide || !guided) && <button className={styles.secondaryButton} type="button" disabled={saving}
        onClick={guided && yearSlide ? ()=>setYearSlide(false) : onClose}>{guided && yearSlide ? 'Back' : 'Cancel'}</button>}
      <button className={styles.primaryButton} type="submit" form={formId} disabled={saving || !identity || (!hasNext && !Object.keys(patch).length)}>
        {hasNext ? 'Next' : saving ? 'Saving…' : 'Save changes'}
      </button></>}>
    {error && <p role="alert">{error}</p>}
    {!identity && !error && <p role="status">Loading asset identity…</p>}
    {identity && <form id={formId} ref={form} className={licensing ? [css.ownerForm,layout.detailsStack].join(' ') : css.form} onSubmit={e=>{
      e.preventDefault();
      if (hasNext) setYearSlide(true);
      else void save();
    }}>
      {yearSlide ? (licensing ? <div className={styles.assetTripleGrid+' '+layout.compactGrid+' '+layout.engineNumbers}>{ownershipFields}</div> : ownershipFields) : <>
        <div className={layout.classificationBar}><dl className={layout.classificationSummary}>
          <div><dt>Asset type</dt><dd>{kindLabels[identity.kind] || identity.kind}</dd></div>
          {identity.family && <div><dt>Family</dt><dd>{identity.family}</dd></div>}
        </dl></div>
        {licensing ? <>
          <div className={styles.assetTripleGrid+' '+layout.compactGrid+' '+layout.engineIdentity}>
            {identityInput('title')}{identityInput('brand')}{identityInput('model')}
          </div>
          {(engine || Object.hasOwn(fields,'serialNumber')) && <div className={styles.assetTripleGrid+' '+layout.compactGrid+' '+layout.engineNumbers}>
            {identityInput('serialNumber')}{identityInput('engineNumber')}
          </div>}
        </> : (Object.keys(identityLabels) as IdentityField[]).filter(key=>key!=='yearModel' && (key!=='registeredOwner' || ownership)).map(identityInput)}
      </>}
    </form>}
  </LeadActionDialog>;
}
