'use client';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import { splitSharedFiles, canView, defaultSelection, type PermissionSelection } from '../../lib/asset-permissions';
import {ShareDocumentStep} from '../asset-register/LicenceDocumentSelection';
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

  const [assetLinkAccess,setAssetLinkAccess] = useState<AssetLinkAccess>('view-only');
  const [permissionSelection,setPermissionSelection] = useState(() => defaultSelection(audience ?? undefined));
  const [step, setStep] = useState<'access'|'permissions'|'documents'|'editDocuments'|'password'|'message'|'recipient'>('access');
  const shareDocuments = canView(permissionSelection,'documents') &&
    (audience==='Dealer' || audience==='Insurer' || audience==='Accountant' || audience==='Financier' || audience==='Licence renewal partner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opening = useRef(false);
  const [selection, setSelection] = useState<{assetIds: string[]; includePhotos: boolean; umbrellaId?: string} | null>(sendLink ? {assetIds: [...assetIds], includePhotos:true, umbrellaId} : null);
  const [documentIds,setDocumentIds]=useState<string[]>([]);
  const files=splitSharedFiles(documentIds);
  const includeClaims=audience==='Insurer' && canView(permissionSelection,'claims');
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
    setStep('access'); setAssetLinkAccess('view-only'); setMessage('');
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

  const beforePassword = shareDocuments ? 'documents' : 'permissions';
  const afterDocuments = internalRecipient ? 'message' : 'password';
  function backFromReview() {
    setAccepted(false);
    setStep(step === 'recipient' && sendLink ? 'message' : internalRecipient ? beforePassword : 'password');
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
          ...(shareDocuments ? {documentIds:files.documentIds,linkedDocuments:true,...(includeClaims ? {claimFileIds:files.claimFileIds} : {})} : {}),
          ...(shareDocuments && audience==='Accountant' ? {accountingFileAccess:documentIds.length>0} : {}),
          ...(shareDocuments && audience==='Insurer' ? {insuranceFileAccess:files.documentIds.length>0} : {}),
          ...(audience==='Insurer' && canView(permissionSelection,'valuation') ? {includeInsuranceAssetValue:true} : {}),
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
    else if (!canView(next,'claims')) setDocumentIds(files.documentIds);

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
      <span>{busy ? 'Preparing enquiry…' : 'Invite a business'}</span><span aria-hidden="true">+</span>
    </button>}
    {error && !selection && <p role="alert">{error}</p>}
    {selection && step === 'permissions' && <AssetPermissionDialog
      audience={audience ?? undefined} subject={assetTitle} access={assetLinkAccess} selection={permissionSelection}
      onChange={changePermissions} onClose={close} onBack={()=>setStep('access')}
      onContinue={()=>setStep(shareDocuments ? 'documents' : afterDocuments)}/>}
    {selection && shareDocuments && (step==='documents' || step==='editDocuments') &&
      <ShareDocumentStep subject={assetTitle} audience={audience} assetIds={selection.assetIds}
        selected={documentIds} includeClaims={includeClaims} onChange={setDocumentIds} onFileEdit={()=>setAccepted(false)}
        onClose={step==='editDocuments' ? ()=>setStep('recipient') : close}
        onBack={()=>setStep(step==='editDocuments' ? 'recipient' : 'permissions')}
        onContinue={()=>setStep(step==='editDocuments' ? 'recipient' : afterDocuments)}/>}
    {selection && step !== 'permissions' && step !== 'documents' && step !== 'editDocuments' && <Dialog licensing={audience==='Licence renewal partner'}
      key={link ? 'delivery' : step} shareLayout linkSettings={step==='access'}
      onViewOnly={()=>chooseAccess('view-only')} onAllowUpdating={step==='access' ? ()=>chooseAccess('allow-updating') : undefined}
      assetTitle={!sendLink && step === 'access' ? `${assetTitle} · Choose access, then review the invitation before sharing.` : sendLink && internalRecipient && step === 'access' ? `${internalRecipient.name} · ${assetTitle}` : assetTitle}
      guideLayout={!link && step === 'password'} className={link && sendLink ? styles.deliveryDialog : styles.inviteDialog}
      subheader={!link && (step === 'recipient' || step === 'message') ? <p className={assetStyles.assetLinkSubject}>{assetTitle}</p> : undefined}
      title={link ? (sendLink ? "How would you like to share?" : "Invite a business") : step === 'access' ? "What access should they have?" : step === 'password' ? "Protect your asset link" : step === 'message' ? "Add a message" : "Before you share"}
      titleId={titleId} descriptionId={step === 'access' || link ? descriptionId : undefined}
      closeLabel={sendLink ? "Back to share options" : "Close business invitation"} onClose={close}
      footer={!link && step === 'password' ? (<div data-access-actions className={`${assetStyles.formActions} ${assetStyles.exportActions} ${assetStyles.quoteTrackingSettingsActions}`}>
            <button type="button" className={assetStyles.secondaryButton} onClick={()=>{setStep(beforePassword);setAccepted(false);}}>Back</button>
            {protectLink && <button type="button" className={assetStyles.primaryButton} disabled={password.length < 8} onClick={()=>setStep(sendLink ? 'message' : 'recipient')}>Continue</button>}
          </div>) : undefined}>
        {!link && step === 'password' && <ShareLinkPasswordStep
          choice={protectLink ? 'set' : null}
          password={password}
          onChoiceChange={choice => {
            setProtectLink(choice === 'set');
            if (choice === 'none') {
              setPassword('');
              setStep(sendLink ? 'message' : 'recipient');
            }
            setAccepted(false);
          }}
          onPasswordChange={value => { setPassword(value); setAccepted(false); }}
        />}
        {!link && step === 'message' && <div className={styles.reviewForm}>
          <div className={styles.reviewScroll}><label className={styles.messageField}>Message (optional)
            <textarea autoFocus rows={4} maxLength={3000} value={message} onChange={e=>{setMessage(e.target.value);setAccepted(false);}}
              placeholder="Please quote on the assets I’ve shared."/>
          </label>
          <p>{internalRecipient ? `Shown to ${internalRecipient.name} in Messages & Notes.` : 'Anyone who can open this link can read this message.'}</p></div>
          <div className={styles.confirmActions}>
            <button type="button" className={assetStyles.secondaryButton} disabled={busy} onClick={backFromReview}>Back</button>
            <button type="button" className={assetStyles.primaryButton} onClick={()=>setStep('recipient')}>Continue</button>
          </div>
        </div>}
        {!link && step === 'recipient' && <form className={styles.reviewForm} onSubmit={e=>{e.preventDefault();void prepare();}}>
          <div className={styles.reviewScroll}><fieldset disabled={busy}>
            {includeClaims && <p>Recorded claims include notes. Drafts stay private. <strong>{files.claimFileIds.length} claim {files.claimFileIds.length===1 ? 'attachment' : 'attachments'} selected.</strong></p>}
            {shareDocuments && <div className={styles.documentReview} data-document-review>
              <strong>{documentIds.length} {documentIds.length===1 ? 'document' : 'documents'} selected</strong>
              <button type="button" className={assetStyles.secondaryButton} onClick={()=>setStep('editDocuments')}>Edit</button>
            </div>}
            <ShareDisclaimer standalone accepted={accepted} onChange={setAccepted} disabled={busy} assetAccess={permissionSelection.update.length ? assetLinkAccess : 'view-only'} disclosure={internalRecipient
              ? `${internalRecipient.name} can open the selected assets in their atASSET account.`
              : `Anyone with this link can open the selected assets after signing in with an eligible business account${protectLink ? ' and entering the link password' : ''}.`} />
            {message.trim() && <p className={styles.messagePreview}><strong>Your message</strong>{message.trim()}</p>}
            </fieldset></div>
            <footer className={styles.confirmActions}>
              <button type="button" className={assetStyles.secondaryButton} disabled={busy} onClick={backFromReview}>Back</button>
              <button type="submit" data-step-action="primary" className={assetStyles.primaryButton} disabled={!accepted || busy}>
                {busy ? (internalRecipient ? 'Sharing assets…' : 'Creating link…') : internalRecipient ? 'Share assets' : sendLink ? 'Create asset link' : 'Create invitation link'}
              </button>
            </footer>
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
