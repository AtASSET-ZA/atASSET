'use client';
import LocationSymbol from '../LocationSymbol';
import location from '../AssetLocationEditor.module.css';
import choices from './AssetChoiceCards.module.css';
import AssetChooseIcon from '../AssetChooseIcon';
import AssetPickerDetail from '../AssetPickerDetail';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from '../WebsitePortal';
import { useLeadDialog } from '../leads/useLeadDialog';
import ShareModalCloseButton from './ShareModalCloseButton';
import AssetSerialNumber from '../AssetSerialNumber';
import picker from '../AssetPicker.module.css';
import frame from './AssetMapRegisterDialog.module.css';
import styles from './AssetMapAssetDialog.module.css';

export type MapAssetOption = {
  id: string; title: string; subtitle: string; register: string;
  serial: string; registration: string; mapped: boolean;
};

const groups = [
  {mapped:false, title:'Map unmapped assets', description:'No current or usual pin yet.', icon:'pin'},
  {mapped:true, title:'Manage mapped assets', description:'Update current or usual locations.', icon:'map'},
] as const;

type Props = { nearby?: boolean; registerLabel: string; assets: MapAssetOption[]; onSelect: (id: string) => void; onClose: () => void };

export default function AssetMapAssetDialog({ nearby = false, assets, registerLabel, onSelect, onClose }: Props) {
  const [selectedGroup, setGroup] = useState<typeof groups[number] | null>(null);
  const group = nearby ? { title: 'Choose an asset', mapped: true } : selectedGroup;
  const [search, setSearch] = useState('');
  const titleId = useId();
  const ref = useLeadDialog(onClose);
  const searchRef = useRef<HTMLInputElement>(null);
  const query = search.trim().toLocaleLowerCase();
  const mappedCount = assets.filter(asset => asset.mapped).length;
  const count = (mapped: boolean) => mapped ? mappedCount : assets.length - mappedCount;
  const visible = group ? assets.filter(asset => asset.mapped === group.mapped && [asset.title, asset.subtitle, asset.register, asset.serial, asset.registration]
    .join(' ').toLocaleLowerCase().includes(query))
    .sort((a, b) => a.title.localeCompare(b.title)) : [];

  useEffect(() => {
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [selectedGroup]);

  return createPortal(<div className={frame.overlay} data-website-overlay data-page-scroll-lock>
    <div className={frame.backdrop} onClick={onClose} />
    <section ref={ref} tabIndex={-1} className={`${styles.dialog} ${group ? picker.modal : styles.menu}`} data-asset-choice-modal={group ? true : undefined} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className={styles.header} data-asset-choice-header={group ? true : undefined}>
        <div><h2 id={titleId}>{group?.title ?? 'Manage map assets'}</h2><p>{registerLabel}</p></div>
        <ShareModalCloseButton onClick={onClose} aria-label="Close asset picker" />
      </header>
      {!group ? <>
        <div className={location.mapCards} role="group" aria-label="Map asset options">
          {groups.map(option => {
            const total = count(option.mapped);
            return <button type="button" key={option.title} data-map-group={option.mapped ? 'mapped' : 'unmapped'}
              onClick={() => setGroup(option)}>
              <LocationSymbol type={option.icon}/>
              <span><strong>{option.title}</strong><small>{option.description}</small>
                <small>{total} {total === 1 ? 'asset' : 'assets'}</small>
              </span>
            </button>;
          })}
        </div>
        <footer className={location.footer}><button type="button" className={choices.back} onClick={onClose}>Cancel</button></footer>
      </> : <>
      <div data-asset-choice-toolbar="true">
        <input ref={searchRef} type="search" aria-label={nearby ? 'Search nearby assets' : 'Search assets'} placeholder="Search name, register, serial or registration" value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <div className={styles.list} data-asset-choice-list="true" aria-label="Saved assets">
        {visible.map(asset => <button key={asset.id} type="button" className={styles.asset} data-asset-choice-row="true" onClick={() => onSelect(asset.id)}>
          <span className={styles.copy} data-asset-choice-copy="true"><strong>{asset.title}</strong>{asset.subtitle && <small data-asset-choice-meta="true">{asset.subtitle}</small>}<AssetPickerDetail>{asset.register}</AssetPickerDetail><AssetSerialNumber value={asset.serial} /></span>
          <AssetChooseIcon />
        </button>)}
        {!visible.length && <div className={styles.empty}>
          {count(group.mapped) ? <>
            <strong>No matching assets</strong>
            <p>Try another name, register, serial or registration.</p>
            <button type="button" className={frame.clear} onClick={() => setSearch('')}>Clear search</button>
          </> : <strong>{!assets.length ? 'No saved assets in this selection.' : group.mapped ? 'No assets mapped yet.' : 'All assets in this selection are mapped.'}</strong>}
        </div>}
      </div>
      <footer data-asset-choice-footer="true"><button type="button" className={choices.back} onClick={nearby ? onClose : () => {setSearch(''); setGroup(null);}}>Back</button></footer>
      </>}
    </section>
  </div>, document.body);
}
