'use client';

import { useState } from 'react';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import type { ExternalSharePermissions } from '../../lib/external-share-permissions';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import ShareLinkPasswordStep, { type LinkPasswordChoice } from './ShareLinkPasswordStep';
import styles from '../../app/asset-register/page.module.css';

export default function ShareLinkSettings({licensing,token,subject,initialProtected=false,onClose,onSaved}: {
  licensing?:boolean; token:string; subject:string; initialProtected?:boolean; onClose:()=>void;
  onSaved:(permissions:ExternalSharePermissions, protectedLink:boolean)=>void;
}) {
  const [access,setAccess] = useState<AssetLinkAccess | null>(null);
  const [choice,setChoice] = useState<LinkPasswordChoice | null>(null);
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const canSave = access && choice && (choice !== 'set' || (password.length >= 8 && password.length <= 128)) && !busy;

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError('');
    const passwordChange = choice === 'set' ? { password } : choice === 'remove' ? { password:'' } : {};
    try {
      const response = await fetch('/api/asset-share-links/history', {
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,assetLinkAccess:access,...passwordChange}),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to update link settings.');
      onSaved(data.permissions,data.protected === true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update link settings.');
    } finally { setBusy(false); }
  }

  if (!access) return <AssetAccessSettingsDialog key="access" title="Asset link settings" assetTitle={subject}
    licensing={licensing}
    linkSettings onViewOnly={()=>setAccess('view-only')} onAllowUpdating={()=>setAccess('allow-updating')} onClose={onClose}>
    {null}
  </AssetAccessSettingsDialog>;

  return <AssetAccessSettingsDialog key="password" title="Protect your asset link" assetTitle={subject} guideLayout
    focusSelector="[data-link-password-choices] button" onClose={()=>{if(!busy) onClose();}}
    footer={<div data-access-actions className={`${styles.formActions} ${styles.exportActions} ${styles.quoteTrackingSettingsActions}`}>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{setAccess(null);setError('');}}>Back</button>
      <button type="button" className={styles.primaryButton} disabled={!canSave} onClick={()=>void save()}>{busy ? 'Saving…' : 'Save changes'}</button>
    </div>}>
    <ShareLinkPasswordStep choice={choice} password={password} protectedLink={initialProtected} disabled={busy}
      onChoiceChange={option=>{setChoice(option);if(option!=='set')setPassword('');setError('');}} onPasswordChange={setPassword}/>
    {error && <p role="alert">{error}</p>}
  </AssetAccessSettingsDialog>;
}
