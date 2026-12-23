'use client';

import {useState} from 'react';
import {createPortal} from './WebsitePortal';
import {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import LeadActionDialog from './leads/LeadActionDialog';
import LocationSymbol from './LocationSymbol';
import locationStyles from './AssetLocationEditor.module.css';
import choiceStyles from './asset-register/AssetChoiceCards.module.css';
import AssetLocationPickerMap from './AssetLocationPickerMap';
import {formatSitePin, isNoBase, noUsualBase, questionForSite, splitSite} from '../lib/asset-site';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import form from './AssetDetailChoiceField.module.css';
import site from './AssetSitePicker.module.css';

export type SiteChoices = {
  assetSite?: string; savedSite?: string; siteFixed?: string; siteProfile?: string; siteAllowsNoBase?: string;
};
type Props = {
  assetTitle?:string;
  context:SiteChoices; value:string; target:'asset'|'insurance'; allowAssetUpdate?:boolean;
  onClose:()=>void; onSave:(site:string,alsoSave:boolean)=>void | Promise<void>;
};
type Step = 'choices'|'base'|'pin'|'manual'|'map'|'none'|'clear';

export default function AssetSitePicker({assetTitle,context,value,target,allowAssetUpdate,onClose,onSave}:Props) {
  const {assetSite='',savedSite='',siteProfile='',siteFixed,siteAllowsNoBase} = context;
  const fixed = siteFixed === 'yes';
  const title = questionForSite(siteProfile);
  const [step,setStep] = useState<Step>('choices');
  const [draft,setDraft] = useState(()=>splitSite(value));
  const [alsoSave,setAlsoSave] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const usualLocationHint = 'Used to suggest a location for insurance. Your current pin stays unchanged.';
  const addressOption = {value:'manual' as const,label:'Enter a site or address'};
  const mapOption = {value:'map' as const,label:'Choose on map'};
  const options = [
    ...(target === 'insurance' && assetSite && (!isNoBase(assetSite) || siteAllowsNoBase !== 'no') ? [{value:'base' as const,label:'Use usual location'}] : []),
    ...(savedSite && (target === 'asset' || savedSite !== assetSite) ? [{value:'pin' as const,label:fixed?'Use fixed location':'Use saved map position'}] : []),
    ...(target==='asset' ? [mapOption,addressOption] : [addressOption,mapOption]),
    ...(siteAllowsNoBase !== 'no' ? [{value:'none' as const,label:noUsualBase}] : []),
    ...((target==='asset' ? assetSite : value) ? [{value:'clear' as const,label:target==='asset'?'Clear usual location':'Clear policy location'}] : []),
  ];
  const captions: Record<Exclude<Step,'choices'>,string> = {
    base: 'Copy the usual location from the asset register.',
    pin: fixed ? 'Use its fixed pin.' : 'Reuse the saved pin.',
    manual: target==='asset' ? 'Address only, no pin.' : 'Farm, shed or street.',
    map: target === 'asset' ? 'Drop a pin.' : 'Pin the insured site.',
    none: 'Moves between sites.',
    clear: target === 'asset' ? 'Remove the saved site.' : 'Remove the site from this insurance record.',
  };
  function choose(next:Step) {
    setStep(next); setError('');
    setAlsoSave(false);
    const current = splitSite(value);
    if (next === 'map' && !current.latitude) {
      const base = splitSite(assetSite);
      const initial = base.latitude ? base : splitSite(savedSite);
      setDraft({...initial,label:current.label || initial.label});
    } else setDraft(current);
  }

  const selected = step==='pin' ? savedSite : step==='base' ? assetSite : step==='none' ? noUsualBase :
    step==='map' ? formatSitePin(draft.label,draft.latitude,draft.longitude) : step==='manual' ? draft.label.trim() : '';
  const useExistingFixed = fixed && step==='pin';
  async function save() {
    if (busy || (!selected && step!=='clear')) return;
    setError('');setBusy(true);
    try {
      await onSave(target==='asset' && useExistingFixed ? '' : selected, alsoSave);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this location.');
    } finally {setBusy(false);}
  }

  if (step==='choices' && target==='asset') {
    const primary = options.filter(option=>option.value!=='none' && option.value!=='clear');
    const secondary = options.filter(option=>option.value==='none' || option.value==='clear');
    const symbols = {manual:'site', map:'map', pin:'pin', none:'route', clear:'clear', base:'site'} as const;
    const renderOption = ({value,label}: (typeof options)[number]) => (
      <button key={value} type="button" data-site-option={value} onClick={() => choose(value)}>
        <LocationSymbol type={symbols[value]}/>
        <span><strong>{label}</strong><small>{captions[value]}</small></span>
      </button>
    );
    return createPortal(<LeadActionDialog title={title} assetTitle={usualLocationHint} closeLabel={`Close ${title} choices`} onClose={onClose}
      className={`${choiceStyles.dialog} ${locationStyles.siteDialog}`}
      footer={<button type="button" className={choiceStyles.back} onClick={onClose}>Back</button>}>
      <div role="group" aria-label={title}>
        <div className={locationStyles.mapCards}>{primary.map(renderOption)}</div>
        {secondary.length > 0 && <div className={locationStyles.siteActions}>{secondary.map(renderOption)}</div>}
      </div>
    </LeadActionDialog>, document.body);
  }
  if (step==='choices') return <AssetChoiceDialog singleLine wrapDescriptions={target === 'insurance'} title={title}
    subtitle={target==='insurance' ? 'Choose the usual location to record for insurance.' : usualLocationHint} value=""
    options={options.map(option=>({...option,description:captions[option.value]}))}
    onClose={onClose} onBack={onClose} onSelect={choose}/>;
  const confirmNoBase = target==='asset' && step==='none';
  const policyLocation = target==='insurance' && step!=='map';
  const displayedSite = step==='clear' ? value : selected;
  const noBase = isNoBase(displayedSite);
  const pin = policyLocation && step==='pin' ? splitSite(selected) : undefined;
  let panelLabel = 'Storage location';
  let detail = noBase ? noUsualBase : displayedSite;
  let subtitle = target==='insurance' ? captions[step] : step==='manual' ? 'This address is saved for insurance suggestions. It won’t add a map pin.' : '';
  let saveLabel = step==='clear' ? 'Clear location' : target==='asset' ? 'Save location' : 'Use location';
  if (confirmNoBase) {
    subtitle = assetTitle || '';
    saveLabel = 'Confirm no usual base';
  } else if (policyLocation) {
    if (step==='manual') {
      subtitle = 'Enter the location for this insurance record.';
      saveLabel = 'Save location';
    } else if (pin) {
      if (pin.latitude && pin.longitude) {
        panelLabel = 'Saved map pin';
        detail = pin.latitude+', '+pin.longitude;
        subtitle = 'Use the saved pin for this insurance record.';
        saveLabel = 'Confirm saved pin';
      } else {
        panelLabel = 'Saved location';
        subtitle = 'Use the saved location for this insurance record.';
        saveLabel = 'Confirm location';
      }
    } else if (step==='clear') {
      panelLabel = 'Current policy location';
      subtitle = 'Clear the location from this insurance record?';
    } else {
      if (step==='base') panelLabel = 'From asset register';
      subtitle = 'Confirm the location for this insurance record.';
      saveLabel = noBase ? 'Confirm no usual base' : 'Confirm location';
    }
  }
  const dialogClass = confirmNoBase ? form.dialog+' '+site.confirmation : policyLocation ? site.dialog : step==='map' ? form.dialog+' '+form.mapDialog : step==='manual' ? form.dialog+' '+site.compact : form.dialog;
  return createPortal(<LeadActionDialog title={confirmNoBase ? 'Confirm usual location' : title} assetTitle={subtitle} className={dialogClass} busy={busy}
    onClose={onClose} closeLabel="Close location choice" footer={<>
      <button type="button" className={confirmNoBase || step==='map' || (step==='manual' && !policyLocation) ? choiceStyles.back : styles.secondaryButton} disabled={busy} onClick={()=>setStep('choices')}>
        {policyLocation ? 'Choose another location' : 'Back'}
      </button>
      <button type="button" className={policyLocation && step==='clear' ? styles.secondaryButton+' appRedAction' : styles.primaryButton} disabled={busy || (!selected && step!=='clear')} onClick={()=>void save()}>
        {busy ? 'Saving…' : saveLabel}
      </button>
    </>}>
    <div className={ui.siteEntry}>
      {confirmNoBase ? <>
        <div className={site.noBase}>
          <LocationSymbol type="route"/>
          <div><strong>{noUsualBase}</strong><p>This asset is kept at different sites overnight.</p></div>
        </div>
        <p className={site.pinNote}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="10"/><path d="M12 11v5m0-9v.2"/>
          </svg>
          Your current map pin won’t change.
        </p>
      </> : step==='map' ? (
        <AssetLocationPickerMap latitude={draft.latitude} longitude={draft.longitude}
          onChange={(latitude,longitude)=>setDraft(current=>({...current,latitude,longitude}))}>
          <label className={styles.field}>
            <span>Site name (optional)</span>
            <input placeholder="e.g. Main shed" value={draft.label} maxLength={1900}
              onChange={event=>setDraft({...draft,label:event.target.value})}/>
          </label>
          <dl className={site.coordinates} aria-live="polite">
            <div><dt>Latitude</dt><dd>{draft.latitude || '—'}</dd></div>
            <div><dt>Longitude</dt><dd>{draft.longitude || '—'}</dd></div>
          </dl>
        </AssetLocationPickerMap>
      ) : step==='manual' ? <label className={policyLocation ? site.panel : site.address}>
        <span>{policyLocation ? 'Site or address' : 'Site name or address'}</span>
        {!policyLocation && <LocationSymbol type="pin"/>}
        <input autoFocus placeholder={policyLocation ? 'e.g. Oakridge Farm, Shed 2' : 'e.g. Main shed, Riverside Farm'} value={draft.label} maxLength={2000}
          onChange={event=>setDraft({...draft,label:event.target.value})}/>
      </label> : policyLocation ? <div className={site.panel}>
        <span>{panelLabel}</span>
        <strong>{detail}</strong>
        {pin?.latitude && pin.label && <p>{pin.label}</p>}
        {noBase && step!=='clear' && <p>This asset moves between sites.</p>}
      </div> : <p>{step==='clear' ? (target==='asset'?'Clear the saved usual location?':'Clear the confirmed policy location?') : selected}</p>}
      {target==='insurance' && allowAssetUpdate && selected && selected!==assetSite && !useExistingFixed &&
        <label className={`${ui.financeOption} ${ui.paperworkCard}`} data-state={alsoSave ? 'complete' : 'ready'}><input type="checkbox" checked={alsoSave} onChange={e=>setAlsoSave(e.target.checked)}/>
          <span><strong>Also save to asset</strong><small>Use as its usual location.</small></span></label>}
      {error && <p role="alert">{error}</p>}
    </div>
  </LeadActionDialog>,document.body);
}
