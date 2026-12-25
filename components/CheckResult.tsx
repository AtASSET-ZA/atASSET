'use client';

import styles from './DesktopServiceModal.module.css';

export type Finding = { result: 'good' | 'problem'; problem: string; photos?: string[] };

export default function CheckResult({ label, value, disabled, change, upload }: {
  label: string; value?: Finding; disabled: boolean; change: (value: Finding) => void;
  upload?: (files: File[]) => void;
}) {
  return <div className={styles.checkResult} data-unanswered={!value || undefined} role="group" aria-label={'Result for ' + label}>
    <button type="button" disabled={disabled} aria-pressed={value?.result === 'good'}
      onClick={() => change({ result: 'good', problem: '' })}>All good</button>
    <button type="button" disabled={disabled} aria-pressed={value?.result === 'problem'}
      onClick={() => change({ result: 'problem', problem: value?.problem || '', photos: value?.photos })}>Problem found</button>
    {value?.result === 'problem' && <>
      <label>What’s wrong?
        <textarea data-finding="" disabled={disabled} maxLength={320} rows={2}
          value={value.problem} onChange={e => change({...value, problem:e.target.value})}
          placeholder="Describe the problem for the owner" />
      </label>
      {upload && <label>Attach photos (up to 3)
        <input disabled={disabled || value.photos?.length === 3} type="file" multiple accept="image/jpeg,image/png,image/webp"
          onChange={e => { const files=Array.from(e.target.files || []); e.target.value=''; if (files.length) upload(files); }}/>
      </label>}
      {value.photos?.map((url,index) => <button key={url} type="button" disabled={disabled}
        onClick={() => change({...value,photos:value.photos?.filter(photo=>photo!==url)})}>Remove photo {index+1}</button>)}
    </>}
  </div>;
}
