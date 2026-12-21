'use client';

import { useState } from 'react';
import { splitSharedFiles, canView, defaultSelection, type PermissionSelection } from '../../lib/asset-permissions';
import type { Audience } from '../../lib/register-paperwork';
import AssetPermissionDialog from './AssetPermissionDialog';
import {ShareDocumentStep} from './LicenceDocumentSelection';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import type { ExternalSharePermissions } from '../../lib/external-share-permissions';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import ShareLinkPasswordStep, { type LinkPasswordChoice } from './ShareLinkPasswordStep';
import styles from '../../app/asset-register/page.module.css';

function sameChoices(a:string[],b:string[]) {
  return a.length===b.length && a.every(key=>b.includes(key));
}

export default function ShareLinkSettings({
  licensing,token,subject,initialProtected=false,audience,initialSelection,legacyAccess,assetIds,initialDocuments,initialClaimFiles,onClose,onSaved,
}: {
  audience?:Audience; initialSelection?:PermissionSelection; legacyAccess?:AssetLinkAccess; assetIds?:string[]; initialDocuments?:string[]; initialClaimFiles?:string[];
  licensing?:boolean; token:string; subject:string; initialProtected?:boolean; onClose:()=>void;
  onSaved:(permissions:ExternalSharePermissions, protectedLink:boolean)=>void;
}) {
  const [access,setAccess] = useState<AssetLinkAccess | null>(null);
  const [permissionSelection,setPermissionSelection] = useState(() => initialSelection ?? defaultSelection(audience));
  const [documentIds,setDocumentIds] = useState(()=>[...(initialDocuments ?? []),...(initialClaimFiles ?? []).map(id=>'claim:'+id)]);
  const [legacyClaims,setLegacyClaims]=useState(audience==='Insurer' && !initialClaimFiles && !!initialSelection?.view.includes('claims'));
  const includeClaims=audience==='Insurer' && canView(permissionSelection,'claims');
  const files=splitSharedFiles(documentIds);
  const [filesEdited,setFilesEdited] = useState(false);
  const [step,setStep] = useState<'permissions'|'documents'|'password'>('permissions');
  const editableDocuments = assetIds && assetIds.length > 0 && (audience==='Dealer' || audience==='Insurer' || audience==='Accountant' || audience==='Financier' || audience==='Licence renewal partner');
  const [choice,setChoice] = useState<LinkPasswordChoice | null>(null);
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const preserveAccess = legacyAccess===access && initialSelection &&
    sameChoices(initialSelection.view,permissionSelection.view) && sameChoices(initialSelection.update,permissionSelection.update) &&
    (!filesEdited || (sameChoices(initialDocuments ?? [],files.documentIds) &&
      sameChoices(initialClaimFiles ?? [],files.claimFileIds) &&
      (legacyClaims || !includeClaims || initialClaimFiles !== undefined)));
  const canSave = access && choice && (choice !== 'set' || (password.length >= 8 && password.length <= 128)) && !busy;

  function choose(next: AssetLinkAccess) {
    setAccess(next);
    if (next === 'view-only') setPermissionSelection({...permissionSelection,update:[]});
  }

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError('');
    const passwordChange = choice === 'set' ? { password } : choice === 'remove' ? { password:'' } : {};
    const accessChange = preserveAccess ? {preserveAccess:true} : {
      permissionSelection,
      ...(editableDocuments ? {linkedDocuments:filesEdited,documentIds:canView(permissionSelection,'documents') ? files.documentIds : [],
        ...(includeClaims && !legacyClaims ? {claimFileIds:files.claimFileIds} : {})} : {}),
    };
    try {
      const response = await fetch('/api/asset-share-links/history', {
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,assetLinkAccess:access,...accessChange,...passwordChange}),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to update link settings.');
      onSaved(data.permissions,data.protected === true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update link settings.');
    } finally { setBusy(false); }
  }

  if (!access) return <AssetAccessSettingsDialog key="access" title="What access should they have?" assetTitle={subject}
    licensing={licensing}
    linkSettings onViewOnly={()=>choose('view-only')} onAllowUpdating={()=>choose('allow-updating')} onClose={onClose}>
    {null}
  </AssetAccessSettingsDialog>;

  const showDocuments=editableDocuments && canView(permissionSelection,'documents');
  if (step==='documents' && showDocuments) return <ShareDocumentStep
    subject={subject} audience={audience} assetIds={assetIds} selected={documentIds} onChange={setDocumentIds}
    includeClaims={includeClaims && !legacyClaims}
    legacyClaims={includeClaims && legacyClaims ? ()=>{setLegacyClaims(false);setFilesEdited(true);} : undefined}
    onFileEdit={()=>setFilesEdited(true)} onBack={()=>setStep('permissions')} onContinue={()=>setStep('password')} onClose={onClose}/>;

  if (step==='permissions') return <AssetPermissionDialog
    subject={subject} audience={audience} access={access} selection={permissionSelection}
    hint={legacyClaims && includeClaims ? 'This link includes all recorded claim attachments.' : legacyAccess ? preserveAccess ? 'Your current permissions will stay in place.' : 'Saving replaces the previous permissions.' : undefined}
    onChange={next=>{
      setPermissionSelection(next);
      if (canView(permissionSelection,'documents') && !canView(next,'documents')) {
        setFilesEdited(true);
        setDocumentIds([]);
        setLegacyClaims(false);
      } else if(!canView(next,'claims')) {
        setLegacyClaims(false);
        setDocumentIds(files.documentIds);
      }
    }}
    onBack={()=>setAccess(null)} onClose={onClose} onContinue={()=>setStep(showDocuments ? 'documents' : 'password')}/>;

  return <AssetAccessSettingsDialog key="password" title="Protect your asset link" assetTitle={subject} guideLayout
    focusSelector="[data-link-password-choices] button" onClose={()=>{if(!busy) onClose();}}
    footer={<div data-access-actions className={`${styles.formActions} ${styles.exportActions} ${styles.quoteTrackingSettingsActions}`}>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>{setStep(showDocuments ? 'documents' : 'permissions');setError('');}}>Back</button>
      <button type="button" className={styles.primaryButton} disabled={!canSave} onClick={()=>void save()}>{busy ? 'Saving…' : 'Save changes'}</button>
    </div>}>
    <ShareLinkPasswordStep choice={choice} password={password} protectedLink={initialProtected} disabled={busy}
      onChoiceChange={option=>{setChoice(option);if(option!=='set')setPassword('');setError('');}} onPasswordChange={setPassword}/>
    {error && <p role="alert">{error}</p>}
  </AssetAccessSettingsDialog>;
}
