'use client';
import dynamic from 'next/dynamic';
import trackingStyles from './asset-register/AssetTrackingPanel.module.css';
import {useEffect, useRef, useState} from 'react';
import {pulseRegisterField} from './asset-register/RegisterFieldPulse';
import {createPortal} from './WebsitePortal';
import type {AssetMovementSetting} from '../lib/asset-tracking';
import {formatSitePin, splitSite} from '../lib/asset-site';
import LocationSymbol from './LocationSymbol';
import AssetUsualSiteControl from './AssetUsualSiteControl';
import AssetLocationPickerMap from './AssetLocationPickerMap';
import editorStyles from './AssetLocationEditor.module.css';
import choiceStyles from './asset-register/AssetChoiceCards.module.css';
import mapStyles from './AssetLocationPickerMap.module.css';
import AssetActionIcon from './asset-register/AssetActionIcon';
import advancedStyles from './asset-register/AdvancedSettings.module.css';
import styles from '../app/asset-register/page.module.css';
// Shared location dialogs do not need the owner-only tracking and QR-code bundle.
const AssetTrackingPanel = dynamic(() => import('./asset-register/AssetTrackingPanel'), {
 loading: () => <p role="status">Loading tracking device…</p>,
});
const movementOptions = [
  { fixed: false, label: 'Yes, it can move', description: 'Track its route.' },
  { fixed: true, label: 'No, it stays put', description: 'Fixed pin, tracking off.' },
];

export type AssetLocationValue={latitude:number|null;longitude:number|null;locationText:string|null};
export type AssetLocationUpdate={mapSetup?:import('../lib/asset-map-setup').MapSetup;latitude:number;longitude:number;locationText:string;gpsAccuracyMeters:number|null;source:'device'|'manual'};
export type FixedLocationUpdate = {fixedLocation:boolean;lastKnownLat:number|null;lastKnownLng:number|null;lastKnownLocationText:string};
type LocationView = 'address' | 'choice' | 'methods' | 'manual' | 'map' | 'tracking' | 'movement';
type SetupStage = 'current' | 'confirm' | 'usual' | 'manage';
type LocationEditorProps = {
  assetTitle?:string;
  initialSite?: string;
  defaultFixed?: boolean;
  property?: boolean;
  onSiteSaved?: (site:string) => void;
  location: AssetLocationValue;
  onSave: (value: AssetLocationUpdate) => Promise<void>;
  siteEndpoint?: string;
  showLocationSummary?: boolean;
  viewMapHref?: string;
  onTracking?: () => void;
  trackingAssetId?: string;
  modeAssetId?: string;
  fixedLocation?: boolean;
  onModeChange?: (item: FixedLocationUpdate) => void;
  statusHost?: HTMLSpanElement | null;
  onMapCancel?: () => void;
  fromRegisterCard?: boolean;
};
export default function AssetLocationEditor({assetTitle,location, onSave, siteEndpoint, showLocationSummary = true, viewMapHref,
  onTracking, trackingAssetId, modeAssetId, fixedLocation = false, onModeChange, statusHost, onMapCancel, initialSite, defaultFixed, property, onSiteSaved, fromRegisterCard}: LocationEditorProps) {
 const [view, setView] = useState<LocationView>('choice');
 const staged = Boolean(onMapCancel && siteEndpoint && onSiteSaved);
 const hasCurrent = location.latitude != null && location.longitude != null && !!(location.latitude || location.longitude);
 const [address,setAddress] = useState('');
 const [stage,setStage] = useState<SetupStage>(staged && !hasCurrent && !initialSite ? 'current' : 'manage');
 const [draftFixed,setDraftFixed] = useState<boolean>();
 const [current,setCurrent] = useState<AssetLocationUpdate>();
 const [currentView,setCurrentView] = useState<'manual'|'map'>('map');
 const [samePlace,setSamePlace] = useState<boolean>();
 const [devicePin,setDevicePin] = useState<AssetLocationUpdate>();
 const setup = stage !== 'manage';
 const [usual,setUsual] = useState(initialSite || '');
 const stored = splitSite(usual);
 const [lat, setLat] = useState(String(location.latitude ?? ''));
 const [lng, setLng] = useState(String(location.longitude ?? ''));
 const [note, setNote] = useState(/^GPS\s+-?\d/i.test(location.locationText || '') ? '' : location.locationText || '');
 const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
 const [setting, setSetting] = useState<AssetMovementSetting | null>(null);
 const [loadError, setLoadError] = useState(false), [retry, setRetry] = useState(0);
 const [confirmDevice, setConfirmDevice] = useState<string | null>(null);
 const firstAction = useRef<HTMLButtonElement>(null), movementButton = useRef<HTMLButtonElement>(null);
 const heading = useRef<HTMLHeadingElement>(null);
 const movementChoices = useRef<HTMLDivElement>(null);
 const highlighted = useRef(false);
 const endpoint = modeAssetId ? `/api/asset-register/${encodeURIComponent(modeAssetId)}/tracking` : '';
 const suggested = setup && setting && !setting.confirmed ? defaultFixed : undefined;
 const movement = draftFixed ?? suggested;
 const fixed = movement ?? setting?.fixedLocation ?? fixedLocation;
 const needsMovement = !setting?.confirmed && movement === undefined && (!staged || setup);
 const independentStorage = !!usual;
 const fixedMap = staged && fixed;
 const enteringUsual = staged && !fixed && stage === 'usual';
 const hasMenu = Boolean(siteEndpoint || modeAssetId || onTracking || trackingAssetId);
 let screen: LocationView | 'loading' = view;
 if (endpoint && !setting) screen = 'loading';
 else if (view === 'choice' && endpoint && needsMovement) screen = 'movement';
 else if (view === 'choice' && (!hasMenu || (fixedMap && property && !usual) || stage === 'current' || enteringUsual)) screen = 'methods';

 useEffect(() => {
   if (!endpoint) return;
   const controller = new AbortController();
   setSetting(null);
   setLoadError(false);
   async function loadMovement() {
     try {
       const response = await fetch(`${endpoint}?view=movement`, {signal: controller.signal, cache:'no-store'});
       if (!response.ok) throw Error();
       const result: AssetMovementSetting = await response.json();
       if (typeof result.confirmed !== 'boolean' || typeof result.fixedLocation !== 'boolean' || typeof result.hasTracker !== 'boolean') throw Error();
       if (!controller.signal.aborted) setSetting(result);
     } catch {
       if (!controller.signal.aborted) setLoadError(true);
     }
   }
   void loadMovement();
   return () => controller.abort();
 }, [endpoint, retry]);

 useEffect(() => {
   if (screen === 'movement' || screen === 'methods' || stage === 'confirm') heading.current?.focus({preventScroll:true});
 }, [screen, confirmDevice, stage]);
 useEffect(() => {
   if (!fromRegisterCard || highlighted.current || screen === 'loading') return;
   const target = screen === 'movement' || (!hasMenu && screen === 'methods') ? movementChoices.current : firstAction.current;
   if (!target) return;
   highlighted.current = true;
   if (screen === 'methods') {
     target.focus({preventScroll:true});
     target.scrollIntoView({block:'nearest'});
   }
   pulseRegisterField(target);
 }, [fromRegisterCard, screen, hasMenu]);

 function navigate(next: LocationView) {
   setError('');
   setSaved(false);
   setView(next);
 }
 function returnToChoices(focusChange = false) {
   setConfirmDevice(null);
   navigate('choice');
   requestAnimationFrame(() => (focusChange ? movementButton.current : firstAction.current)?.focus({preventScroll:true}));
 }

 async function changeMode(nextFixed: boolean, confirmedDeviceId?: string) {
   if (!endpoint || !setting || busy) return;
   if (setup && !setting.confirmed) {
     setDraftFixed(nextFixed);
     navigate('methods');
     return;
   }
   if (setting.confirmed && fixed === nextFixed) {
     returnToChoices(true);
     return;
   }
   setBusy(true);
   setError('');
   try {
     const response = await fetch(endpoint, {
       method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({fixedLocation:nextFixed, confirmedDeviceId})
     });
     const data = await response.json();
     if (response.status === 409 && data.confirmDeviceId) { setConfirmDevice(data.confirmDeviceId); return; }
     if (!response.ok) throw Error(data.error || 'Could not update the movement setting.');
     const item: FixedLocationUpdate = data.item;
     setSetting({fixedLocation:item.fixedLocation, confirmed:true, hasTracker:false});
     setLat(String(item.lastKnownLat ?? '')); setLng(String(item.lastKnownLng ?? '')); setNote(item.lastKnownLocationText || '');
     onModeChange?.(item);
     returnToChoices();
     window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated'));
   } catch (cause) {
     setError(cause instanceof Error ? cause.message : 'Could not update the movement setting.');
   } finally { setBusy(false); }
 }
 function updateUsual(site:string) {
   setUsual(site);
   onSiteSaved?.(site);
 }
 function backFromMethods() {
   if (enteringUsual) {
     setStage('confirm');
     navigate('choice');
   } else if (setup) {
     if (draftFixed !== undefined) navigate('movement');
     else onMapCancel?.();
   } else if (fixedMap && property && !usual) {
     onMapCancel?.();
   } else returnToChoices();
 }
 function fillFields(pin?:AssetLocationUpdate) {
   setLat(String(pin?.latitude ?? '')); setLng(String(pin?.longitude ?? ''));
   setNote(pin?.locationText ?? '');
   setDevicePin(pin?.source==='device' ? pin : undefined);
 }
 async function save(value:AssetLocationUpdate, base?:AssetLocationUpdate, storageAddress?:string) {
   if (busy) return;
   if (staged && !value.latitude && !value.longitude) {
     setBusy(false); setError('Choose a valid position on the map.'); return;
   }
   setBusy(true); setError(''); setSaved(false);
   try {
     const usualSite = storageAddress || base && formatSitePin(base.locationText.replace(/\s+/g,' '), String(base.latitude), String(base.longitude));
     if (base && !usualSite) throw Error('Choose a valid storage location.');
     await onSave(setup ? {...value,mapSetup:{fixed:movement,usualSite}} : value);
     setLat(String(value.latitude)); setLng(String(value.longitude));
     setSaved(true); setView('choice');
   } catch(cause) {
     setError(cause instanceof Error ? cause.message : 'Could not save location.');
   } finally { setBusy(false); }
 }
 const latitude=Number(lat), longitude=Number(lng);
 const invalidPosition = !lat.trim() || !lng.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
       Math.abs(latitude)>90 || Math.abs(longitude)>180 || (staged && !latitude && !longitude);
 function manualSave() {
   if (invalidPosition) {
     setError('Enter valid latitude and longitude.');return;
   }
   const device = devicePin?.latitude===latitude && devicePin.longitude===longitude;
   const pin:AssetLocationUpdate = {latitude,longitude,locationText:note,
     gpsAccuracyMeters:device ? devicePin.gpsAccuracyMeters : null,source:device?'device':'manual'};
   if (stage==='current' && !fixed) {
     setCurrent(pin); fillFields(); setCurrentView(view==='map'?'map':'manual');
     setSamePlace(undefined); setStage('confirm'); navigate('choice');
   } else if (enteringUsual && current) void save(current,pin);
   else void save(pin);
 }
 function device() {
   if (!navigator.geolocation) {setError('Location is unavailable on this device. Enter coordinates or choose on the map.');return;}
   setBusy(true); setError('');
   navigator.geolocation.getCurrentPosition(p=>{
     const pin:AssetLocationUpdate={latitude:p.coords.latitude,longitude:p.coords.longitude,gpsAccuracyMeters:p.coords.accuracy,source:'device',locationText:note};
     if (setup) {fillFields(pin);setBusy(false);navigate('map');}
     else void save(pin);
   },()=>{setBusy(false);setError('Could not access device location. Allow location access, or enter coordinates manually.')},
   {enableHighAccuracy:true,timeout:15000,maximumAge:0});
 }
 if(screen==='tracking'&&trackingAssetId)return <section className={trackingStyles.trackingView}><div className={`${mapStyles.toolbar} ${trackingStyles.backRow}`}><button type="button" onClick={()=>setView('choice')}>Back</button></div><AssetTrackingPanel assetId={trackingAssetId}/></section>;
 if (screen === 'loading') return <section className={editorStyles.movementPanel}>
   {loadError ? <><p role="alert">Could not load the movement setting.</p><div className={editorStyles.movementActions}>
     <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button>
   </div></> : <p role="status">Loading location settings…</p>}
 </section>;
 const mapFooter = onMapCancel && <footer className={editorStyles.footer}>
   {screen==='movement' && !needsMovement && <button type="button" data-location-back disabled={busy}
     onClick={() => returnToChoices(true)}>Back</button>}
   <button type="button" disabled={busy} onClick={onMapCancel}>Cancel</button>
 </footer>;
 if (screen === 'movement') {
   return <section className={editorStyles.movementPanel} data-map-options={onMapCancel ? true : undefined} data-location-view="movement">
     <h4 ref={heading} tabIndex={-1}>
       {confirmDevice ? 'Stop tracking this asset?' : 'Can this asset move?'}
     </h4>
     {confirmDevice ? <div className={editorStyles.confirm} role="group" aria-label="Confirm stopping tracking">
       <p>The paired phone will be disconnected. The current map pin and recorded routes will be kept.</p>
       <div className={editorStyles.movementActions}>
         <button type="button" disabled={busy} onClick={() => {setConfirmDevice(null);setError('');}}>Cancel</button>
         <button type="button" disabled={busy} onClick={() => void changeMode(true, confirmDevice)}>Stop tracking and use fixed location</button>
       </div>
     </div> : <>
       <div ref={movementChoices} className={onMapCancel ? editorStyles.mapCards : editorStyles.movementOptions} role="group" aria-label="Asset movement">
         {movementOptions.map(option => <button key={option.label} type="button" data-fixed={option.fixed} aria-pressed={setting?.confirmed || movement !== undefined ? fixed === option.fixed : undefined}
           disabled={busy} onClick={() => void changeMode(option.fixed)}>
           {onMapCancel ? <LocationSymbol type={option.fixed ? 'pin' : 'route'} /> :
           <svg viewBox="0 0 24 24" aria-hidden="true" className={editorStyles.radioIcon}>
             <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7"/>
             {setting?.confirmed && fixed === option.fixed && <circle cx="12" cy="12" r="4.5" fill="currentColor"/>}
           </svg>}
           <span><strong>{option.label}</strong><small>{onMapCancel ? (option.fixed ? 'Keep a fixed pin with tracking off.' : 'It can be used or stored in different places.') : option.description}</small></span>
         </button>)}
       </div>
       {mapFooter ?? (setting?.confirmed && <div className={editorStyles.footer}>
         <button type="button" data-location-back className={choiceStyles.back} disabled={busy} onClick={() => returnToChoices(true)}>Back</button>
       </div>)}
     </>}
     {busy && <p role="status">Saving movement setting…</p>}
     {error && <p role="alert" className={styles.assetSettingsError}>{error}</p>}
   </section>;
 }
 if (stage === 'confirm' && current && screen === 'choice') {
   return <section className={`${styles.assetSettingsSection} ${styles.assetSettingsLocationSection} ${editorStyles.editor}`} data-map-options data-setup data-location-view="choice">
     <h4 ref={heading} tabIndex={-1}>Is this where you normally keep the asset overnight?</h4>
     <p>Your usual location can be used for insurance paperwork. It won’t change an existing policy.</p>
     <p>Current location · {current.locationText && current.locationText + ' · '}{current.latitude.toFixed(6)}, {current.longitude.toFixed(6)}</p>
     <div data-movement-menu className={editorStyles.mapCards}>
       <button type="button" disabled={busy} aria-pressed={samePlace===true} onClick={()=>setSamePlace(true)}>
         <LocationSymbol type="site"/><span><strong>Yes</strong><small>Save this as its usual location.</small></span>
       </button>
       <button type="button" disabled={busy} aria-pressed={samePlace===false} data-location-action="map" onClick={()=>setSamePlace(false)}>
         <LocationSymbol type="pin"/><span><strong>No</strong><small>Set a different storage location or skip it.</small></span>
       </button>
     </div>
     {error && <p role="alert" className={styles.assetSettingsError}>{error}</p>}
     <footer className={editorStyles.footer}>
       <button type="button" disabled={busy} onClick={()=>{
         fillFields(current); setStage('current'); navigate(currentView);
       }}>Back</button>
       <button type="button" className={styles.primaryButton} data-primary disabled={busy || samePlace===undefined}
         onClick={()=>{
           if (samePlace) void save(current,current);
           else {setStage('usual');navigate('methods');}
         }}>{busy ? 'Saving…' : samePlace ? 'Save location' : 'Next'}</button>
     </footer>
   </section>;
 }
 const pinLabel = staged && !setup && !property ? 'Current location' : fixed ? (lat && lng ? 'Edit fixed location' : 'Set fixed location') : 'Current location';
 const movementStatus = endpoint && !needsMovement && (screen === 'choice' || (screen === 'methods' && stage==='current')) && (staged ? (
   <span className={editorStyles.mapMovement}>
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
       <circle cx="5" cy="18" r="3"/><circle cx="19" cy="6" r="3"/>
       <path d="M8 18h10a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h10"/>
     </svg>
     <span><small>Asset movement</small><strong>{fixed ? 'Fixed location' : 'Can move'}</strong></span>
     <button ref={movementButton} type="button" aria-label="Change asset movement" disabled={busy} onClick={() => navigate('movement')}>
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
         <path d="m4 16 12-12a3 3 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>
       </svg>
       Change
     </button>
   </span>
 ) : <span className={editorStyles.movementStatus}>
   <span>{fixed ? 'Fixed location' : 'Can move'}{staged && fixed && defaultFixed===false ? ' · Change this if the asset moves between sites.' : ''}</span><span aria-hidden="true"> · </span>
   <button ref={movementButton} type="button" aria-label="Change asset movement" disabled={busy} onClick={() => navigate('movement')}>Change</button>
 </span>);
 const prompt = fixedMap ? 'Where is this asset located?' : enteringUsual ? 'Where is the asset usually kept overnight?' :
   stage === 'current' ? 'Where is the asset now?' : 'How would you like to set the location?';
 const coordinateFields = <>
 <div className={view==='map' ? mapStyles.coordinates : styles.assetSettingsStaticGrid}><label className={styles.assetSettingsField}><span>Latitude</span><input value={lat} inputMode="decimal" onChange={e=>{setLat(e.target.value);setSaved(false)}} onPaste={e=>{const pair=e.clipboardData.getData('text').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(pair){e.preventDefault();setLat(pair[1]);setLng(pair[2])}}} placeholder={view==='map' ? 'Select a point on the map' : 'e.g. -33.924869'}/></label><label className={styles.assetSettingsField}><span>Longitude</span><input value={lng} inputMode="decimal" onChange={e=>{setLng(e.target.value);setSaved(false)}} placeholder={view==='map' ? 'Select a point on the map' : 'e.g. 18.424055'}/></label></div>
 <label className={styles.assetSettingsField}><span>{enteringUsual ? 'Site name (optional)' : view==='map' ? 'Location note (optional)' : 'Optional location note'}</span><textarea rows={2} maxLength={180} value={note} onChange={e=>{setNote(e.target.value);setSaved(false)}} placeholder={view==='map' ? 'e.g. Main shed' : 'Example: Main shed, north camp, client yard'}/></label>
 </>;
 const mapChoices = Boolean(onMapCancel && screen === 'choice');
 const mapMethods = Boolean(onMapCancel && screen === 'methods');
 const gridClass = `${styles.assetSettingsLocationChoiceGrid} ${advancedStyles.locationChoices} ${editorStyles.choiceGrid}`;
 return <section data-setup={setup || undefined} data-map-editor={onMapCancel && view==='map' ? true : undefined} data-map-options={mapChoices || mapMethods || undefined} data-location-view={!hasMenu && screen === 'methods' ? 'choice' : screen} className={`${styles.assetSettingsSection} ${styles.assetSettingsLocationSection} ${editorStyles.editor}`}>
 {movementStatus && (statusHost ? createPortal(movementStatus, statusHost) : movementStatus)}
 {screen==='choice' || screen==='methods' ? <>
 {showLocationSummary && (screen === 'choice' || !hasMenu) && <div className={styles.assetSettingsLocationCurrent}><div className={styles.assetSettingsLocationCurrentMain}><AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/><div><strong>{note||'Asset location'}</strong><p>{lat&&lng?`${lat}, ${lng}`:'No location saved yet.'}</p></div>{lat&&lng&&<a className={styles.assetSettingsMapLink} href={viewMapHref||`https://www.google.com/maps?q=${encodeURIComponent(lat+','+lng)}`} target={viewMapHref?undefined:"_blank"} rel="noreferrer">{viewMapHref?'View on asset map':'View map'}</a>}</div></div>}
 {mapChoices && <h4>What would you like to update?</h4>}
 {screen === 'choice' ? <><div data-movement-menu className={mapChoices ? editorStyles.mapCards : gridClass}>
   <button ref={firstAction} type="button" className={mapChoices ? undefined : styles.assetSettingsOptionButton} data-location-action="position" onClick={() => navigate('methods')}>
     {mapChoices ? <LocationSymbol type="pin"/> : <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>}
     <span><strong>{pinLabel}</strong><small>{mapChoices ? (fixed ? 'Update the fixed pin.' : 'Where the asset was last seen.') : fixed ? 'Set its map pin.' : 'Update its map pin.'}</small></span>
   </button>
   {siteEndpoint && <AssetUsualSiteControl assetTitle={assetTitle}
     currentPin={mapChoices && hasCurrent ? formatSitePin(location.locationText || '', String(location.latitude), String(location.longitude)) : undefined}
     onSaved={updateUsual} cardIcon={mapChoices ? <LocationSymbol type="site"/> : undefined} endpoint={siteEndpoint} fixedLocation={fixed} pin={[location.latitude,location.longitude,location.locationText].join(',')}/>}
   {!fixed && (onTracking || trackingAssetId) && <button type="button" className={mapChoices ? undefined : styles.assetSettingsOptionButton} data-location-action="tracking"
     onClick={() => onTracking ? onTracking() : navigate('tracking')}>
     <svg className={mapChoices ? undefined : styles.assetSettingsOptionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
       <rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 5h4M11 18h2"/><circle cx="12" cy="11" r="2.5"/>
     </svg>
     <span><strong>{mapChoices ? 'Live tracking' : setting?.hasTracker ? 'Manage tracking' : 'Set up tracking'}</strong>
       <small>{mapChoices ? (setting?.hasTracker ? 'Manage the paired tracker.' : 'Track movement automatically.') : setting?.hasTracker ? 'View paired tracker.' : 'Connect a tracker.'}</small></span>
   </button>}
 </div>
 {mapChoices && <>
   <p className={editorStyles.storageHint}>{fixed && !independentStorage
     ? (defaultFixed === false ? 'The fixed pin appears in both views. Confirm overnight storage separately for insurance.' : 'This asset is marked fixed. Its pin appears in both map views.')
     : 'The usual location is where the asset is kept overnight. You can use it for insurance paperwork.'}</p>
   {mapFooter}
 </>}</> : <>
   {hasMenu && <h4 ref={heading} tabIndex={-1}>{mapMethods ? prompt : pinLabel}</h4>}
   {mapMethods && fixedMap && <p>{independentStorage ? 'Updating this pin won’t change the saved storage location.' : 'This asset is marked fixed. Its pin appears in both map views.'}</p>}
   {mapMethods && enteringUsual && <p>Choose a storage pin or enter an address for insurance paperwork.</p>}
   <div ref={movementChoices} tabIndex={fromRegisterCard && !hasMenu ? -1 : undefined} role="group" aria-label="Choose a location method" data-movement-menu={hasMenu || undefined} className={mapMethods ? editorStyles.mapCards : gridClass}>
     {([['device','Use device location','Use this device’s GPS.'],['map','Choose on map','Drop a pin.'],['manual','Enter coordinates','Latitude & longitude.']] as const).map(([method,label,description]) =>
       <button type="button" className={mapMethods ? undefined : styles.assetSettingsOptionButton} disabled={busy} data-location-action={method} key={method}
         onClick={() => { if (method === 'device') {setError('');setSaved(false);device();} else navigate(method); }}>
         {mapMethods ? <LocationSymbol type={method}/> : <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>}
         <span><strong>{busy && method === 'device' ? 'Getting location…' : label}</strong><small>{description}</small></span>
       </button>)}
   </div>
   {mapMethods && stage==='current' && fixed && defaultFixed===false && <p className={editorStyles.storageHint}>Change the movement setting if the asset moves between sites.</p>}
   {mapMethods && stage === 'manage' && stored.latitude && (!fixed || !hasCurrent) &&
     <button type="button" className={choiceStyles.back} disabled={busy}
       onClick={()=>void save({latitude:Number(stored.latitude),longitude:Number(stored.longitude),locationText:stored.label,gpsAccuracyMeters:null,source:'manual'})}>
       Use usual location
     </button>}
 </>}
 </> : view==='address' ? (
   <label className={styles.assetSettingsField}><span>Overnight storage address</span>
     <input autoFocus maxLength={180} placeholder="e.g. Main shed, Riverside Farm" value={address} onChange={e=>setAddress(e.target.value)}/>
     <small>Saved for insurance suggestions. An address alone won’t add a pin.</small>
   </label>
 ) : view==='map' ? (
   <AssetLocationPickerMap storage={enteringUsual} initialCenter={enteringUsual ? current : undefined} latitude={lat} longitude={lng} onChange={(a,b)=>{setLat(a);setLng(b);setSaved(false);}}>
     {coordinateFields}
   </AssetLocationPickerMap>
 ) : <>
   <div className={mapStyles.toolbar}><span>{enteringUsual ? 'Enter storage coordinates' : setup ? 'Enter current coordinates' : 'Enter the asset’s coordinates'}</span></div>
   {coordinateFields}
 </>}
 {error&&<p role="alert" className={styles.assetSettingsError}>{error}</p>}{saved&&<p role="status" className={styles.assetSettingsLocationSuccess}>Location saved to the asset.</p>}
 {((screen === 'methods' && hasMenu) || screen === 'manual' || screen === 'address' || screen === 'map') && <footer className={editorStyles.footer}>
   <button type="button" data-location-back className={choiceStyles.back} disabled={busy}
     onClick={() => screen === 'methods' ? backFromMethods() : navigate('methods')}>Back</button>
   {screen === 'methods' && enteringUsual && <button type="button" disabled={busy} onClick={()=>navigate('address')}>Enter a site or address</button>}
   {screen === 'methods' && enteringUsual && <button type="button" className={choiceStyles.back} disabled={busy}
     onClick={()=>current && void save(current)}>{busy ? 'Saving…' : 'Save current location only'}</button>}
   {screen === 'address' && current && <button className={styles.primaryButton} type="button" disabled={busy || !address.trim()} onClick={()=>void save(current,undefined,address.trim())}>{busy ? 'Saving…' : 'Save location'}</button>}
   {screen !== 'methods' && screen !== 'address' && <button className={styles.primaryButton} type="button" disabled={busy || (screen==='map' && invalidPosition)} data-keyboard-action onClick={manualSave}>
     {busy ? 'Saving…' : stage==='current' && !fixed ? 'Next' : 'Save location'}
   </button>}
 </footer>}
 </section>;
}
