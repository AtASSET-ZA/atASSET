"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from 'next/dynamic';
const LocationHistory = dynamic(() => import('./AssetLocationHistoryDialog'));
import QrCodePreview from "../QrCodePreview";
import AssetAccessSettingsDialog from "./AssetAccessSettingsDialog";
import { TRACKER_INSTALL_URL, trackerPairingUrl } from "../../lib/asset-tracking-links";
import TrackerInstallShareDialog from "./TrackerInstallShareDialog";
import styles from "./AssetTrackingPanel.module.css";
import AssetTrackingUsage from "./AssetTrackingUsage";
import AssetTrackingOptions, { PhoneTrackingRequirements } from "./AssetTrackingOptions";
const controlPaths = {
  history: 'M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7M12 7v5l3 2',
  settings: 'M3 7h4m6 0h8M3 17h10m6 0h2M7 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M13 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  replace: 'M4 8h15l-4-4m5 12H5l4 4',
  disconnect: 'm9 5 2-2a4 4 0 0 1 6 6l-2 2M9 13l-2 2a4 4 0 1 0 6 6l2-2M3 4l18 16',
} as const;

function ControlIcon({name}: {name: keyof typeof controlPaths}) {
  return <svg className={styles.controlIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={controlPaths[name]}/></svg>;
}

export default function AssetTrackingPanel({ assetId, assetTitle, onBack }: { assetId: string; assetTitle?: string; onBack?: () => void }) {
  const [view, setView] = useState<'auto' | 'options' | 'phone'>('auto');
  const [phoneStep, setPhoneStep] = useState(0);
  const [paired, setPaired] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const phoneHeading = useRef<HTMLHeadingElement>(null);
  const [showMovement,setShowMovement]=useState(false),[replace,setReplace]=useState(false),[title,setTitle]=useState(assetTitle || 'Tracked asset');
  const [expiresAt,setExpiresAt]=useState(0),[now,setNow]=useState(Date.now()),[copied,setCopied]=useState(false),[loading,setLoading]=useState(true);
  const pairingCardRef=useRef<HTMLDivElement>(null);
  const pairingDevice=useRef<string|null|undefined>(undefined);
  const remaining=Math.max(0,Math.ceil((expiresAt-now)/1000));
  const [showInstallShare,setShowInstallShare]=useState(false);
  const [showManage,setShowManage]=useState(false);
  const [confirmDisconnect,setConfirmDisconnect]=useState(false);
  const manageHeadingRef=useRef<HTMLHeadingElement>(null);
  const manageButtonRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(showManage)manageHeadingRef.current?.focus();},[showManage]);
  const [device, setDevice] = useState<any>(null),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!code) return;
    const frame = requestAnimationFrame(() => {
      const card = pairingCardRef.current;
      if (!card) return;
      card.focus({ preventScroll: true });
      // Keep the step heading visible when the pairing card receives focus.
    });
    return () => cancelAnimationFrame(frame);
  }, [code]);
  const endpoint = `/api/asset-register/${encodeURIComponent(assetId)}/tracking`;
  const awaitingPhone = Boolean(code && remaining > 0);
  useEffect(()=>{if(!code)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[code]);
  useEffect(() => {
    if (busy) return;
    let gone = false;
    const refresh = () =>
      fetch(endpoint, { cache: "no-store" })
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw Error(d.error);
          if (!gone) { setDevice(d.device);setTitle(d.assetTitle||assetTitle||'Tracked asset');setRefreshError('');
            if(d.device && pairingDevice.current!==undefined && d.device.id!==pairingDevice.current){
              setCode('');
              setReplace(false);
              setPaired(true);
              pairingDevice.current=undefined;
            }
          }
        })
        .catch((e) => {
          if (!gone) setRefreshError(e.message);
        }).finally(()=>{if(!gone)setLoading(false);});
    refresh();
    const timer = setInterval(refresh, awaitingPhone ? 4000 : 15000);
  return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [endpoint, assetTitle, busy, awaitingPhone]);
  const screen = view === 'auto' ? (device ? 'phone' : 'options') : view;
  useEffect(() => { if (!loading && screen === 'phone') phoneHeading.current?.focus({ preventScroll: true }); }, [screen, loading, phoneStep, replace]);
  async function action(method: "POST" | "DELETE") {
    if(busy)return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(endpoint, { method });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setCode(d.code || "");setCopied(false);setNow(Date.now());setExpiresAt(method === "POST" ? Date.now()+(d.expiresInMinutes||15)*60000 : 0);
      if(method==='POST')pairingDevice.current=device?.id||null;
      if (method === "DELETE") {setDevice(null);setView('options');setPhoneStep(0);setReplace(false);setShowManage(false);setConfirmDisconnect(false);pairingDevice.current=undefined;}
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
    async function copyCode(){try{await navigator.clipboard.writeText(code);setCopied(true);}catch{setError('Select the pairing code and copy it manually.');}}
  if(loading)return <p role="status">Loading tracking device…</p>;
  if (paired && device) return <section className={styles.setupPanel} data-tracker-success>
    <h4 role="status">Phone connected successfully</h4>
    <p>On the phone, allow precise location and unrestricted battery use, then tap <strong>Activate tracking</strong>.</p>
    <div className={styles.wizardFooter}>
      <button type="button" autoFocus className={styles.primaryAction} onClick={() => {
        setPaired(false);
        setPhoneStep(0);
        setView('auto');
      }}>Done</button>
    </div>
  </section>;
  if (screen === 'options') return <>
    <AssetTrackingOptions assetTitle={title} connected={Boolean(device)} onBack={onBack} onPhone={() => setView('phone')}/>
    {(error || refreshError) && <p role="alert" className={styles.error}>{error || refreshError}</p>}
  </>;
  return (
    <section className={`${styles.panel} ${styles.setupPanel}`} aria-label="Tracking device" data-tracker-setup data-tracker-connected={device && !replace ? true : undefined}>
      {showMovement&&<LocationHistory assetId={assetId} title={title} initialTab="movement" onClose={()=>setShowMovement(false)}/>}
      {showInstallShare&&<TrackerInstallShareDialog onClose={()=>setShowInstallShare(false)}/>}
      {confirmDisconnect && <AssetAccessSettingsDialog locationLayout title="Disconnect phone?" assetTitle={title} onClose={()=>{if(!busy)setConfirmDisconnect(false);}}>
        <div className={styles.disconnectConfirm}>
          <div className={styles.disconnectWarning}>
            <span className={styles.disconnectIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="m9 9 6 6m0-6-6 6"/></svg></span>
            <div className={styles.disconnectCopy}>
              <strong>Tracking will stop</strong>
              <p>Reconnect with a new pairing code.</p>
            </div>
          </div>
          <p className={styles.savedRoutesNote}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>Your map pin and history stay saved.</p>
          {(error || refreshError) && <p role="alert" className={styles.error}>{error || refreshError}</p>}
          <div className={styles.confirmActions}>
            <button type="button" className={styles.secondaryAction} disabled={busy} onClick={()=>setConfirmDisconnect(false)}>Cancel</button>
            <button type="button" className={styles.confirmDisconnectButton} disabled={busy} onClick={()=>void action("DELETE")}>{busy?'Disconnecting…':'Disconnect phone'}</button>
          </div>
        </div>
      </AssetAccessSettingsDialog>}

      {device && !replace && <div className={styles.setupHeading}>
        <span className={styles.phoneIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 5h4M10 18.5h4"/></svg></span>
        <div><h3 ref={phoneHeading} tabIndex={-1}>{device ? "Equipment phone" : "Connect your phone"}</h3>
          <p>{device ? device.name : "Use the Android phone kept on this asset."}</p>
        </div>
        <span className={styles.connectionStatus} data-offline={device.status==='Offline'}>{device.status}</span>
        <button type="button" className={styles.manageBack} disabled={busy} onClick={() => {setView('options');setShowManage(false);setReplace(false);}}><ControlIcon name="settings"/>Tracking options</button>
      </div>}
      {device && !replace && !showManage && <div className={styles.dashboard}>
        <div className={styles.connectedSummary}>
        <h4 className={styles.cardTitle}>Phone activity</h4>
        {!device.lastCapturedAt && <p>Allow precise location on the phone, then tap Activate outdoors.</p>}
        <dl className={styles.connectionFacts}>
          <div><dt>Last contact</dt><dd>{device.lastSeenAt?new Date(device.lastSeenAt).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'}):'Awaiting upload'}</dd></div>
          <div><dt>Latest GPS reading</dt><dd>{device.lastCapturedAt?new Date(device.lastCapturedAt).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'}):'Waiting for first location'}</dd></div>
        </dl>
        <details className={styles.trackingDiagnostics}><summary>Recording health</summary>
          <p>Latest saved accuracy: {typeof device.accuracy==='number'?'±'+Math.round(device.accuracy)+' m':'Not available'}</p>
          {device.diagnostics?<><p>Tracker {device.diagnostics.version||'Unknown version'} · {device.diagnostics.provider||'Unknown location source'}</p><p>Awaiting upload at last contact: {device.diagnostics.pending??'Unknown'} readings</p>{device.diagnostics.retained>0&&<p>{device.diagnostics.retained} readings retained on the phone for recovery or review.</p>}{typeof device.diagnostics.batteryPercent==='number'&&<p>Phone battery at last contact: {device.diagnostics.batteryPercent}%</p>}{device.diagnostics.backgroundLocation===0&&<p>Restart recovery needs location set to ‘Allow all the time’ on the phone.</p>}<p>Rejected GPS fixes since installation: {device.diagnostics.rejectedFixes??'Unknown'}</p></>:<p>This phone does not send recording diagnostics yet. Its tracker version cannot be verified remotely.</p>}
          <p>Last contact confirms an upload connection; latest GPS confirms a recorded location.</p>
        </details>
        <div className={styles.connectedActions}><button type="button" className={styles.primaryAction} onClick={()=>setShowMovement(true)}><ControlIcon name="history"/>History</button>
        <button ref={manageButtonRef} type="button" className={styles.secondaryAction} onClick={()=>setShowManage(true)}><ControlIcon name="settings"/>Manage device</button></div>
        </div>
        <AssetTrackingUsage assetId={assetId}/>
      </div>}
      {(!device||replace)&&<>
      <ol className={styles.progress} aria-label="Phone setup">
        {['Prepare phone', 'Install app', 'Connect phone'].map((label, index) => (
          <li key={label} aria-current={phoneStep === index ? 'step' : undefined} data-reached={index <= phoneStep}>
            <span aria-hidden="true">{index < phoneStep ? '✓' : index + 1}</span>{label}
          </li>
        ))}
      </ol>
      <div className={styles.wizardHeading} data-tracker-step={phoneStep + 1}>
        <h4 ref={phoneHeading} tabIndex={-1}>{['Prepare your phone', 'Install atASSET Tracker', 'Connect the tracking phone'][phoneStep]}</h4>
        {phoneStep === 0 && <p>You can use a spare Android phone. It stays with the asset.</p>}
        {phoneStep === 1 && <p>Use the tracking phone’s camera to scan this code.</p>}
        {phoneStep === 2 && code && remaining > 0 && <p>Scan this code with the phone’s camera, then select Open Tracker.</p>}
      </div>
      {phoneStep === 0 && <PhoneTrackingRequirements/>}
      {phoneStep === 1 && <div className={styles.pairingCard}>
        <div className={styles.pairingLayout}>
          <div className={styles.pairingQr}><QrCodePreview value={TRACKER_INSTALL_URL} label="Scan to download atASSET Tracker"/></div>
          <div className={styles.pairingInstructions}>
            <h4 className={styles.scanTitle}>Scan to download</h4>
            <p>Open the link, install the app, then select Next here.</p>
            <div className={styles.codeActions}>
              <button type="button" className={styles.secondaryAction} aria-haspopup="dialog" onClick={() => setShowInstallShare(true)}>Share app link</button>
            </div>
          </div>
        </div>
      </div>}
      {phoneStep === 2 && code && remaining > 0 && <>
        <div ref={pairingCardRef} data-tracker-pairing className={styles.pairingCard} tabIndex={-1} role="region" aria-label="Your pairing code">
          <div className={styles.pairingLayout}>
            <div className={styles.pairingQr}><QrCodePreview value={trackerPairingUrl(code)} label="Scan to connect the equipment phone"/></div>
            <div className={styles.pairingInstructions}>
              <div className={styles.codeHeading}>
                <strong>Or enter this code in the app</strong>
                <span className={styles.expiry}>Expires in {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</span>
              </div>
              <output className={styles.pairingCode}>{code}</output>
              <div className={styles.codeActions}>
                <button type="button" className={styles.secondaryAction} onClick={() => void copyCode()}>{copied ? 'Code copied' : 'Copy code'}</button>
              </div>
            </div>
          </div>
        </div>
        <p className={styles.activationNote}>Tap <strong>Connect phone</strong>, allow precise location and unrestricted battery use, then tap <strong>Activate tracking</strong>.</p>
      </>}
      {phoneStep === 2 && !busy && code && !remaining && <p role="status">Code expired. Create a new code to connect the phone.</p>}
      {replace && <p>Connecting a new phone replaces the current phone.</p>}
      <div className={styles.wizardFooter}>
        <button type="button" className={styles.secondaryAction} disabled={busy} onClick={() => {
          setError('');
          if (phoneStep > 0) setPhoneStep(phoneStep - 1);
          else if (replace) setReplace(false);
          else setView('options');
        }}>Back</button>
        {phoneStep < 2 ? <button type="button" className={styles.primaryAction} onClick={() => {
          if (phoneStep === 1 && (!code || Date.now() >= expiresAt)) void action('POST');
          setPhoneStep(phoneStep + 1);
        }}>Next</button> : busy ? <span role="status">Creating code…</span>
          : code && remaining > 0 ? <span className={styles.waitingStatus} role="status">Waiting for connection…</span>
          : <button type="button" className={styles.primaryAction} onClick={() => void action('POST')}>{code ? 'Create new code' : 'Retry pairing'}</button>}
      </div>
      </>}
      {(error || refreshError) && !confirmDisconnect && <p role="alert" className={styles.error}>{error || refreshError}</p>}
      {device && showManage && <div className={styles.deviceManagement}>
        <div className={styles.manageHeader}>
          <h4 ref={manageHeadingRef} tabIndex={-1}>Manage device</h4>
          <button type="button" className={styles.manageBack} onClick={()=>{setShowManage(false);requestAnimationFrame(()=>manageButtonRef.current?.focus());}}>Back</button>
        </div>
        <div className={styles.manageOptions}>
          <button type="button" className={styles.secondaryAction} disabled={busy} onClick={()=>{setShowManage(false);setReplace(true);setPhoneStep(0);}}><ControlIcon name="replace"/>Replace phone</button>
          <button type="button" className={styles.disconnectAction} disabled={busy} onClick={()=>{setError("");setConfirmDisconnect(true);}}><ControlIcon name="disconnect"/>{busy?'Please wait…':'Disconnect phone'}</button>
        </div>
        <p>Saved routes will remain.</p>
      </div>}
    </section>
  );
}
