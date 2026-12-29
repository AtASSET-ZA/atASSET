'use client';
import { useEffect, useRef, useState } from 'react';
import { buildEmailShareUrl, buildWhatsAppShareUrl } from '../../lib/asset-external-share';
import styles from '../business-network/BusinessListingInvite.module.css';

export function ShareChannelIcon({ channel }: { channel: 'whatsapp' | 'email' }) {
  if (channel === 'email') return <svg fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>;
  return <svg className={styles.whatsappGlyph} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.009-.371-.011-.57-.011-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.693.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.981.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.436-9.884 9.892-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.892 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.14 1.588 5.945L.057 24l6.3-1.654a11.882 11.882 0 0 0 5.69 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" /></svg>;
}

/** Shared delivery screen for account invitations, asset links, parts links and showrooms. */
type DeliveryProps = {
  link: string;
  copy: {subject: string; body: string};
  descriptionId?: string;
  linkLabel?: string;
  copiedMessage?: string;
} & (
  | {showroom: true; accountInvite?: false; assetDelivery?: false}
  | {showroom?: false; accountInvite: true; assetDelivery?: false}
  | {showroom?: false; accountInvite?: false; assetDelivery: true; protectedLink: boolean}
  | {showroom?: false; accountInvite?: false; assetDelivery?: false; description: string; hint: string; previewLabel: string}
);

export default function ShareLinkDelivery(props: DeliveryProps) {
 const {link, copy, descriptionId, linkLabel='Sharing link', copiedMessage='Link copied.'} = props;
 const showTiles = props.assetDelivery || props.accountInvite || props.showroom;
 const copyButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{copyButton.current?.focus();},[link]);
 const address = useRef<HTMLInputElement>(null);
 const [notice,setNotice]=useState('');
 const [showCopyField,setShowCopyField]=useState(false);
 async function copyLink() {
   try {
     await navigator.clipboard.writeText(link);
     setNotice(copiedMessage);
   } catch {
     if (address.current) {
       address.current.focus();
       address.current.select();
       setNotice('Copy the selected showroom link.');
     } else {
       setShowCopyField(true);
       setNotice('Select and copy the link below.');
     }
   }
 }
 const copyAction = (
   <button ref={copyButton} type="button" className={showTiles ? styles.copyTile : styles.copy} onClick={() => void copyLink()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/></svg>
            {showTiles ? <strong>Copy link</strong> : "Copy link"}
          </button>
 );
 return <>
        {!showTiles && <p id={descriptionId} className={styles.description}>{props.description}</p>}
        <div className={showTiles ? styles.deliveryActions : styles.actions}>
          <a className={styles.whatsapp} href={buildWhatsAppShareUrl(copy)} target="_blank" rel="noopener noreferrer">
            <span className={styles.actionIcon}><ShareChannelIcon channel="whatsapp" /></span>
            <strong>WhatsApp</strong>
          </a>
          <a className={styles.email} href={buildEmailShareUrl(copy)}>
            <span className={styles.actionIcon}><ShareChannelIcon channel="email" /></span>
            <strong>Email</strong>
          </a>
          {showTiles && copyAction}
        </div>
        {props.showroom ? <>
          <p className={styles.deliveryHint} id={descriptionId}>Anyone with this link can view all live adverts in this showroom.</p>
          <footer className={styles.deliveryPermissions}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
            </svg>
            <input ref={address} className={styles.showroomAddress} aria-label={linkLabel} readOnly value={link} onFocus={event => event.currentTarget.select()} />
          </footer>
        </> : showTiles ? <>
          <p className={styles.deliveryHint}>
            Choose the recipient in WhatsApp or your email app.
            {props.assetDelivery && props.protectedLink && ' Send the link password separately.'}
          </p>
          <footer className={styles.deliveryPermissions}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
              <path d="M12 2 3 6v6c0 5 5 9 9 10 4-1 9-5 9-10V6Z" />
              <path d="m8 12 3 3 5-6" />
            </svg>
            {props.accountInvite ? (
              <p id={descriptionId}>People who use your link will see your name when they sign up.</p>
            ) : (
              <p id={descriptionId}>Recipients sign in with a business account and get only the permissions you selected.<br />
                You can revoke the link in <strong>History</strong>.
              </p>
            )}
          </footer>
        </> : <>
          <p className={styles.hint}>{props.hint}</p>
          <footer className={styles.footer}>
            <a className={styles.copy} href={link} target="_blank" rel="noreferrer">{props.previewLabel}</a>
            {copyAction}
          </footer>
        </>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {showCopyField && <input className={styles.copyField} aria-label={linkLabel} readOnly value={link} onFocus={event => event.currentTarget.select()}/>}
 </>;
}
