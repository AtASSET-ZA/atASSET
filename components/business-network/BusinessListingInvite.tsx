'use client';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import { canView, defaultSelection, type PermissionSelection } from '../../lib/asset-permissions';
import AssetPermissionDialog from '../asset-register/AssetPermissionDialog';
import { publicSiteUrl } from '../../lib/public-site-url';
import { audienceDisplayLabel } from '../../lib/asset-partner-labels';
import { type ExternalShareFileSource } from '../../lib/external-file-share';
import AssetAccessSettingsDialog from '../asset-register/AssetAccessSettingsDialog';
import assetStyles from '../../app/asset-register/page.module.css';
import ShareDisclaimer from '../asset-register/ShareDisclaimer';
import ShareDisclosureDialog from '../asset-register/ShareDisclosureDialog';

import { useEffect, useId, useRef, useState } from 'react';
import ShareLinkPasswordStep from '../asset-register/ShareLinkPasswordStep';
import ShareLinkDelivery from '../asset-register/ShareLinkDelivery';
import styles from './BusinessListingInvite.module.css';
import ShareRecipientDialog from '../asset-register/ShareRecipientDialog';
import {type Audience} from '../../lib/register-paperwork';

export type BusinessListingInviteProps = { internalRecipient?: {id:string;name:string;audience:Audience}; onShared?: () => void; sendLink?: boolean; onDismiss?: () => void; senderName?: string; umbrellaId?: string; assetIds: string[]; includePhotos?: boolean; reportAssets?: {id:string;title:string}[]; reportUmbrellaName?: string; registerName?: string; onChooseReport?: (assetId:string|null, onComplete:(source:ExternalShareFileSource|null)=>void)=>void };
export default function BusinessListingInvite(props: BusinessListingInviteProps) {
  if (props.sendLink && !props.internalRecipient) return <AssetLinkInvite {...props} />;
  return <BusinessListingInviteForm {...props} audience={props.internalRecipient?.audience ?? null} />;
}

function AssetLinkInvite(props: BusinessListingInviteProps) {
  const titleId = useId();
  const [selection] = useState(() => ({ assetIds: [...props.assetIds], umbrellaId: props.umbrellaId }));
  const [recipient, setRecipient] = useState<Exclude<Audience, 'Owner'> | null>(null);
  const [financeStep, setFinanceStep] = useState(false);

  if (!recipient) {
    return <ShareRecipientDialog titleId={titleId} title="Who will receive this link?"
      financeStep={financeStep} onFinance={() => setFinanceStep(true)} onSelect={setRecipient}
      onClose={() => financeStep ? setFinanceStep(false) : props.onDismiss?.()} />;
  }

  return <BusinessListingInviteForm {...props} {...selection} audience={recipient} onBackToRecipients={() => setRecipient(null)} />;
}

function BusinessListingInviteForm({ audience, onBackToRecipients, internalRecipient, onShared, sendLink = false, onDismiss, assetIds, umbrellaId, reportAssets = [], reportUmbrellaName, registerName, onChooseReport }: BusinessListingInviteProps & { audience: Audience | null; onBackToRecipients?: () => void }) {
  const titleId = useId();
  const descriptionId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [includeInsuranceAssetValue,setIncludeInsuranceAssetValue]=useState(false);
  const [assetLinkAccess,setAssetLinkAccess] = useState<AssetLinkAccess>('view-only');
  const [permissionSelection,setPermissionSelection] = useState(() => defaultSelection(audience ?? undefined));
  const [step, setStep] = useState<'access'|'permissions'|'password'|'message'|'recipient'>('access');
  const shareDocuments = canView(permissionSelection,'documents') &&
    (audience==='Insurer' || audience==='Accountant' || audience==='Financier' || audience==='Licence renewal partner');
  const documentLabel = audience==='Insurer' ? 'Insurance' : audience==='Accountant' ? 'Accounting' : audience==='Financier' ? 'Finance' : 'Licence';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opening = useRef(false);
  const [selection, setSelection] = useState<{assetIds: string[]; includePhotos: boolean; umbrellaId?: string} | null>(sendLink ? {assetIds: [...assetIds], includePhotos:true, umbrellaId} : null);
  const [documentIds,setDocumentIds]=useState<string[]>([]);
  const [files,setFiles]=useState<{id:string;assetId:string;title:string;assetTitle:string}[]>();
  const [fileError,setFileError]=useState(false);
  const [retryFiles,setRetryFiles]=useState(0);
  useEffect(()=>{
    if(!shareDocuments || !selection) return;
    const controller=new AbortController();
    setFiles(undefined);setFileError(false);setDocumentIds([]);setAccepted(false);
    fetch('/api/asset-share-links/licence-documents',{method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({audience,assetIds:selection.assetIds})})
      .then(async result=>{
        if(!result.ok) throw Error();
        const data=await result.json();
        if(!controller.signal.aborted) setFiles(data.documents);
      }).catch(()=>{if(!controller.signal.aborted)setFileError(true);});
    return ()=>controller.abort();
  },[audience,selection,retryFiles,shareDocuments]);
  const [message,setMessage] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [protectLink, setProtectLink] = useState(false);
  const [password, setPassword] = useState('');
  const requestVersion = useRef(0);
  useEffect(() => () => { requestVersion.current++; }, []);
  const [senderName, setSenderName] = useState('');
  const [link, setLink] = useState('');
  const copy = {
    subject: sendLink ? 'Shared assets on atASSET' : 'An invitation to the atASSET business directory',
    body: `${senderName || 'We'} would like to share asset details and requests with you through atASSET. Open the enquiry to view the selected assets.\n\nView the enquiry here:\n${link}`,
  };

  function open() {
    if (!assetIds.length) { setError('Select the assets you want to include in this enquiry.'); return; }
    setSelection({assetIds: [...assetIds], includePhotos:true, ...(umbrellaId ? { umbrellaId } : {})});
    setStep('access'); setAssetLinkAccess('view-only'); setIncludeInsuranceAssetValue(false); setMessage('');
    setPermissionSelection(defaultSelection(audience ?? undefined)); setDocumentIds([]);
    setAccepted(false); setLink(''); setProtectLink(false); setPassword(''); setError('');
  }

  function close() {
    if (busy) return;
    if (onBackToRecipients && !link && step === 'access') { onBackToRecipients(); return; }
    if (!link && (step === 'recipient' || step === 'message')) { backFromReview(); return; }
    requestVersion.current++;
    setSelection(null); setLink(''); setAccepted(false);
    opening.current = false; setBusy(false);
    trigger.current?.focus();
    if (internalRecipient && link) onShared?.();
    else onDismiss?.();
  }

  function backFromReview() {
    setAccepted(false);
    setStep(step === 'recipient' && sendLink ? 'message' : internalRecipient ? 'permissions' : 'password');
  }

  async function prepare() {
    if (!accepted || !selection) return;
    if (opening.current) return;
    const version = ++requestVersion.current;
    opening.current = true;
    setBusy(true); setError('');
    try {
      if (!selection.assetIds.length) throw new Error('Select the assets you want to include in this enquiry.');
      const url = new URL(publicSiteUrl('/business-network/accept'));
      let response: Response;
      {
        const form = new FormData();
        form.set('assetIds', JSON.stringify(selection.assetIds));
        form.set('includePhotos', String(selection.includePhotos && canView(permissionSelection,'photos')));
        if (selection.umbrellaId) form.set('umbrellaId', selection.umbrellaId);
        if (internalRecipient) form.set('internalRecipientId',internalRecipient.id);
        form.set('details', JSON.stringify({
          accessMode: 'signed-in', recipientName: '', recipientEmail: '', hasOpeningMessage: Boolean(message.trim()),
          request: message.trim() || 'Please open the shared assets.', replyPhone: '', allowReply: Boolean(audience),
          ...(audience ? {audience,registerName} : {}), assetLinkAccess, permissionSelection,
          ...(shareDocuments ? {documentIds} : {}),
          ...(shareDocuments && audience==='Accountant' ? {accountingFileAccess:documentIds.length>0} : {}),
          ...(shareDocuments && audience==='Insurer' ? {insuranceFileAccess:documentIds.length>0} : {}),
          ...(audience==='Insurer' && canView(permissionSelection,'insured') && includeInsuranceAssetValue ? {includeInsuranceAssetValue:true} : {}),
        }));
        form.set('password', protectLink ? password : '');
        response = await fetch('/api/asset-share-links/leads', { method: 'POST', body: form });
      }
      const data = await response.json();
      if (!response.ok || !data.share?.token) throw new Error(data.error || 'Unable to prepare the enquiry. Please try again.');
      url.searchParams.set('share', data.share.token);
      if (version === requestVersion.current) setSenderName(typeof data.share.sender_name === 'string' ? data.share.sender_name.trim().slice(0, 120) : '');
      if (version === requestVersion.current) setLink(sendLink ? publicSiteUrl(`/asset-share/${data.share.token}`) : url.href);
    } catch (cause) {
      if (version === requestVersion.current) setError(cause instanceof Error ? cause.message : 'Unable to prepare the enquiry. Please try again.');
    } finally { if (version === requestVersion.current) { opening.current = false; setBusy(false); } }
  }

  function chooseAccess(access: AssetLinkAccess) {
    setAssetLinkAccess(access);
    if (access === 'view-only') setPermissionSelection({...permissionSelection,update:[]});
    setAccepted(false);
    setStep('permissions');
  }

  function changePermissions(next: PermissionSelection) {
    setPermissionSelection(next);
    setAccepted(false);
    if (!canView(next,'documents')) setDocumentIds([]);
    if (!canView(next,'insured')) setIncludeInsuranceAssetValue(false);
  }
  if (internalRecipient && link && selection) {
    const count = new Set(selection.assetIds.map(id => id.toLowerCase())).size;
    return (
      <ShareDisclosureDialog className={styles.shareReceipt}
        title={count === 1 ? 'Asset shared' : `${count} assets shared`}
        titleId={titleId} descriptionId={descriptionId} closeLabel="Close share confirmation" onClose={close}>
        <p id={descriptionId} className={styles.receiptMessage}>Ready to open in the recipient’s <strong>Shared Assets</strong>.</p>
        <dl className={styles.receiptDetails}>
          <div><dt>Shared with</dt><dd>{internalRecipient.name}</dd></div>
          <div><dt>Shared view</dt><dd>{audienceDisplayLabel(internalRecipient.audience)}</dd></div>
        </dl>
        <footer className={styles.receiptFooter}>
          <button type="button" className={assetStyles.primaryButton} autoFocus onClick={close}>Done</button>
        </footer>
      </ShareDisclosureDialog>
    );
  }
  const assetTitle = reportUmbrellaName || (selection?.assetIds.length === 1
    ? reportAssets.find(asset => asset.id === selection.assetIds[0])?.title || 'Selected asset'
    : `${selection?.assetIds.length ?? 0} selected assets`);
  const Dialog = !link && (step === 'access' || step === 'password') ? AssetAccessSettingsDialog : ShareDisclosureDialog;
  return <>
    {!sendLink && <button ref={trigger} type="button" className={styles.trigger} aria-haspopup="dialog" disabled={busy} onClick={() => void open()}>
      <span>{busy ? 'Preparing enquiry…' : 'Business not listed?'}</span><span aria-hidden="true">+</span>
    </button>}
    {error && !selection && <p role="alert">{error}</p>}
    {selection && step === 'permissions' && <AssetPermissionDialog
      audience={audience ?? undefined} subject={assetTitle} access={assetLinkAccess} selection={permissionSelection}
      onChange={changePermissions} onClose={close} onBack={()=>setStep('access')}
      onContinue={()=>setStep(internalRecipient ? 'message' : 'password')}/>}
    {selection && step !== 'permissions' && <Dialog licensing={audience==='Licence renewal partner'}
      key={link ? 'delivery' : step} shareLayout linkSettings={step==='access'}
      onViewOnly={()=>chooseAccess('view-only')} onAllowUpdating={step==='access' ? ()=>chooseAccess('allow-updating') : undefined}
      assetTitle={sendLink && internalRecipient && step === 'access' ? `${internalRecipient.name} · ${assetTitle}` : assetTitle}
      guideLayout={!link && step === 'password'} className={link && sendLink ? styles.deliveryDialog : styles.inviteDialog}
      subheader={!link && (step === 'recipient' || step === 'message') ? <p className={assetStyles.assetLinkSubject}>{assetTitle}</p> : undefined}
      title={link ? (sendLink ? "How would you like to share?" : "Invite a business") : step === 'access' ? "Asset link settings" : step === 'password' ? "Protect your asset link" : step === 'message' ? "Add a message" : "Before you share"}
      titleId={titleId} descriptionId={step === 'access' || link ? descriptionId : undefined}
      closeLabel={sendLink ? "Back to share options" : "Close business invitation"} onClose={close}
      footer={!link && step === 'password' ? (<div data-access-actions className={`${assetStyles.formActions} ${assetStyles.exportActions} ${assetStyles.quoteTrackingSettingsActions}`}>
            <button type="button" className={assetStyles.secondaryButton} onClick={()=>{setStep('permissions');setAccepted(false);}}>Back</button>
            <button type="button" className={assetStyles.primaryButton} disabled={protectLink && password.length < 8} onClick={()=>setStep(sendLink ? 'message' : 'recipient')}>Continue</button>
          </div>) : undefined}>
        {!link && step === 'password' && <ShareLinkPasswordStep
          choice={protectLink ? 'set' : 'none'}
          password={password}
          onChoiceChange={choice => {
            setProtectLink(choice === 'set');
            if (choice === 'none') setPassword('');
            setAccepted(false);
          }}
          onPasswordChange={value => { setPassword(value); setAccepted(false); }}
        />}
        {!link && step === 'message' && <div className={styles.reviewForm}>
          <label className={styles.messageField}>Message (optional)
            <textarea autoFocus rows={4} maxLength={3000} value={message} onChange={e=>{setMessage(e.target.value);setAccepted(false);}}
              placeholder="Please quote on the assets I’ve shared."/>
          </label>
          <p>{internalRecipient ? `Shown to ${internalRecipient.name} in Messages & Notes.` : 'Anyone who can open this link can read this message.'}</p>
          <div className={styles.confirmActions}>
            <button type="button" className={assetStyles.secondaryButton} onClick={backFromReview}>Back</button>
            <button type="button" className={assetStyles.primaryButton} onClick={()=>setStep('recipient')}>Continue</button>
          </div>
        </div>}
        {!link && step === 'recipient' && <form className={styles.reviewForm} onSubmit={e=>{e.preventDefault();void prepare();}}>
          <fieldset disabled={busy}>
            {audience==='Insurer' && canView(permissionSelection,'insured') && <label className={styles.insuranceValue}>
              <input type="checkbox" checked={includeInsuranceAssetValue} onChange={e=>{
                setIncludeInsuranceAssetValue(e.target.checked);
                setAccepted(false);
              }}/>
              Show asset value for comparison with the sum insured
            </label>}
            {audience==='Insurer' && canView(permissionSelection,'claims') && <p>Recorded claims include their notes and attachments. Draft claims stay private.</p>}
            {shareDocuments && <>
              {fileError ? <p role="alert">Couldn’t load {documentLabel.toLowerCase()} documents. <button type="button" onClick={()=>setRetryFiles(n=>n+1)}>Retry</button></p>
                : !files ? <p role="status">Checking {documentLabel.toLowerCase()} documents…</p> : files.length>0 &&
                <details className={styles.insuranceFiles}>
                  <summary>{documentLabel} documents · {documentIds.length} selected</summary>
                  {(audience==='Insurer' || audience==='Accountant') && <p>Recipients can save a copy of each selected file, including with view-only access.</p>}
                  {files.map(file=><label key={file.assetId+file.id} className={styles.insuranceValue}>
                    <input type="checkbox" checked={documentIds.includes(file.id)} onChange={e=>{
                      setDocumentIds(e.target.checked ? [...documentIds,file.id] : documentIds.filter(id=>id!==file.id));
                      setAccepted(false);
                    }}/>
                    {file.title} · {file.assetTitle}
                  </label>)}
                </details>}
            </>}
            <ShareDisclaimer standalone accepted={accepted} onChange={setAccepted} disabled={busy} assetAccess={permissionSelection.update.length ? assetLinkAccess : 'view-only'} disclosure={internalRecipient
              ? `${internalRecipient.name} can open the selected assets in their atASSET account.`
              : `Anyone with this link can open the selected assets after signing in with an eligible business account${protectLink ? ' and entering the link password' : ''}.`} />
            {message.trim() && <p className={styles.messagePreview}><strong>Your message</strong>{message.trim()}</p>}
            <footer className={styles.confirmActions}>
              <button type="button" className={assetStyles.secondaryButton} onClick={backFromReview}>Back</button>
              <button type="submit" data-step-action="primary" className={assetStyles.primaryButton} disabled={!accepted || busy}>
                {busy ? (internalRecipient ? 'Sharing assets…' : 'Creating link…') : internalRecipient ? 'Share assets' : sendLink ? 'Create asset link' : 'Create invitation link'}
              </button>
            </footer>
          </fieldset>
        </form>}


        {error && <p role="alert">{error}</p>}
        {link && (sendLink ? (
          <ShareLinkDelivery assetDelivery protectedLink={protectLink} descriptionId={descriptionId}
            link={link} copy={copy} linkLabel="Asset link" copiedMessage="Asset link copied." />
        ) : (
          <ShareLinkDelivery linkLabel="Business invitation link" copiedMessage="Invitation link copied."
            descriptionId={descriptionId} link={link} copy={copy}
            description={`${selection.assetIds.length === 1 ? 'The selected asset' : `All ${selection.assetIds.length} selected assets`} will be shared with the same permissions.`}
            hint={`Choose the recipient in WhatsApp or your email app. ${protectLink?'Send the link password separately. ':''}Recipients sign in with a business account to view the assets and use the permissions you selected. New free accounts verify their email once. You can revoke the link in History.`}
            previewLabel="Preview enquiry" />
        ))}
      </Dialog>}
  </>;
}
