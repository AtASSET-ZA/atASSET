'use client';

import {useEffect,useRef} from 'react';
import styles from './DesktopServiceModal.module.css';

export type Finding = { result: 'good' | 'problem'; problem: string; photos?: string[] };

export default function CheckResult({ label, value, disabled, change, upload }: {
  label: string; value?: Finding; disabled: boolean; change: (value: Finding) => void;
  upload?: (files: File[]) => void;
}) {
  const row=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const element=row.current;
    if (!element) return;
    const frame=requestAnimationFrame(()=>{
      if (element.parentElement?.contains(document.activeElement)) element.scrollIntoView({block:'nearest'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[value?.result]);
  return <div ref={row} style={{scrollMarginBlock:'1rem'}} className={styles.checkResult} data-problem={value?.result === 'problem' || undefined} data-maintenance-box={!value || undefined} data-unanswered={!value || undefined} role="group" aria-label={'Result for ' + label}>
    <button type="button" disabled={disabled} aria-pressed={value?.result === 'good'}
      onClick={() => change({ result: 'good', problem: '' })}>All good</button>
    <button type="button" disabled={disabled} aria-pressed={value?.result === 'problem'}
      onClick={() => change({ result: 'problem', problem: value?.problem || '', photos: value?.photos })}>Problem found</button>
    {value?.result === 'problem' && <div className={styles.findingFields}>
      <label>What’s wrong?
        <textarea data-finding="" disabled={disabled} maxLength={320} rows={3}
          value={value.problem} onChange={e => change({...value, problem:e.target.value})}
          placeholder="Describe the problem for the owner" />
      </label>
      {upload && <label className={styles.photos}
        onDragOver={e=>e.preventDefault()}
        onDrop={e=>{
          e.preventDefault();
          if (!disabled && e.dataTransfer.files.length) upload(Array.from(e.dataTransfer.files));
        }}>
        <span>Photos (optional)<span>{value.photos?.length || 0} of 3</span></span>
        <span>
          <input disabled={disabled || value.photos?.length === 3} type="file" multiple accept="image/jpeg,image/png,image/webp"
            aria-label="Add photos" onChange={e => { const files=Array.from(e.target.files || []); e.target.value=''; if (files.length) upload(files); }}/>
          <strong><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 6h5l2-3h6l2 3h5v14H2z"/><circle cx="12" cy="13" r="4"/></svg>
            {value.photos?.length === 3 ? 'Photo limit reached' : 'Add photos'}</strong>
          {value.photos?.length !== 3 && <small>or drag and drop here</small>}
        </span>
      </label>}
      <div className={styles.thumbnails}>
      {value.photos?.map((url,index) => <button key={url} type="button" disabled={disabled}
        onClick={() => change({...value,photos:value.photos?.filter(photo=>photo!==url)})}><img src={url} alt=""/>Remove photo {index+1}</button>)}
      </div>
    </div>}
  </div>;
}
