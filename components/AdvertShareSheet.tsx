'use client';
import {type ReactNode,useEffect,useRef,useState} from 'react';
import {MarketplaceShareDialog} from './FacebookAdvertActions';
import { advertPrice } from '../lib/ad-price';
import {downloadMarketplaceAd} from '../lib/marketplace-ad-renderer';
import type {MarketplaceListing} from '../lib/marketplace';
import StudioIcon from './StudioIcon';
import dialogStyles from './AccountDialog.module.css';
import styles from './AdvertShareSheet.module.css';

export default function AdvertShareSheet({listing,showPrice,shareUrl,caption,prepareAdvert,onAdvertUsed,onClose}:{
  listing:MarketplaceListing;showPrice?:boolean;shareUrl:string;caption:string;prepareAdvert:()=>Promise<File>;onAdvertUsed?:()=>void;onClose:()=>void;
}) {
  const [channel,setChannel]=useState<'whatsapp'|'facebook'|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function download() {
    setBusy(true);setMessage('');
    try {
      const file = await prepareAdvert();
      downloadMarketplaceAd(file, file.name);
      onAdvertUsed?.();
    } catch {setMessage('Could not prepare the advert. Please try again.');}
    finally {setBusy(false);}
  }
  return <>
    <AdvertShareDialog
      listing={listing}
      showPrice={showPrice}
      caption={caption}
      shareUrl={shareUrl}
      onClose={onClose}
      onAdvertUsed={onAdvertUsed}
      message={message}
      setMessage={setMessage}
      channels={<>
        <button type="button" onClick={()=>setChannel('whatsapp')}><img src="/brand/whatsapp.png" alt="" />WhatsApp</button>
        <button type="button" onClick={()=>setChannel('facebook')}><img src="/brand/facebook.png" alt="" />Facebook</button>
      </>}
      exportAction={<button type="button" disabled={busy} onClick={()=>void download()}><StudioIcon name="download" />{busy?'Preparing…':'Download PNG'}</button>}
    />
    {channel ? <MarketplaceShareDialog listing={listing} initialCaption={caption} prepareAdvert={prepareAdvert} onAdvertUsed={onAdvertUsed} whatsappUrl={channel==='whatsapp'?shareUrl:undefined} onClose={()=>setChannel(null)} />:null}
  </>;
}

export function AdvertShareDialog({
  listing, shareUrl, caption, showPrice, onClose, onAdvertUsed, channels, exportAction,
  message, setMessage, onShare, image, writeText, closeOnBackdrop = false,
}: {
  listing: MarketplaceListing;
  shareUrl: string;
  caption: string;
  showPrice?: boolean;
  onClose: () => void;
  onAdvertUsed?: () => void;
  channels: ReactNode;
  exportAction: ReactNode;
  message: string;
  setMessage: (message: string) => void;
  onShare?: () => void;
  image?: ReactNode;
  writeText?: (value: string) => Promise<void>;
  closeOnBackdrop?: boolean;
}) {
  const price = showPrice ? advertPrice(listing.askingPriceExVat, listing.adBrand) : null;
  const ref=useRef<HTMLDialogElement>(null);
  const [showLink,setShowLink]=useState(false);
  const linkRef=useRef<HTMLInputElement>(null);
  const title=listing.title.replace(/^year unknown\s+/i, '') || listing.title;
  useEffect(()=>{
    const trigger=document.activeElement as HTMLElement|null;
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>{dialog?.close();trigger?.focus();};
  },[]);
  async function copy(value: string, onCopied?: () => void) {
    try {
      if (writeText) await writeText(value);
      else await navigator.clipboard.writeText(value);
      onCopied?.();
      onShare?.();
      setMessage('Copied.');
    } catch {
      if (value === shareUrl && shareUrl) {
        setShowLink(true);
        requestAnimationFrame(() => linkRef.current?.select());
        setMessage('Select and copy the link manually.');
      } else setMessage('Copy is unavailable in this browser.');
    }
  }
  return (
    <dialog role="dialog" ref={ref} className={`${styles.dialog} ${dialogStyles.surface}`} onCancel={onClose}
      onClick={event => {
        if (!closeOnBackdrop || event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
      }} aria-labelledby="advert-share-title">
      <header className={dialogStyles.header}>
        <div><h2 id="advert-share-title">Share advert</h2><p>How would you like to share this advert?</p></div>
        <button type="button" className={dialogStyles.close} data-modal-close="true" aria-label="Close sharing" onClick={onClose}>×</button>
      </header>
      <div className={styles.summary}>
        {image ?? <img src={listing.imageSrc || '/brand/Tractor.png'} alt="" />}
        <div>
          <strong>{title}</strong>
          {listing.location ? <span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            {listing.location}
          </span> : null}
        </div>
        {price ? <div className={styles.price}><strong>{price.amount}</strong>{price.vat}</div> : null}
      </div>
      <div className={styles.actions}>
        {channels}
        <button type="button" disabled={!shareUrl} onClick={()=>void copy(shareUrl)}><StudioIcon name="copy" />Copy link</button>
        {exportAction}
      </div>
      <footer className={styles.footer}>
        {shareUrl ? <button type="button" aria-expanded={showLink} aria-controls="advert-direct-link" onClick={()=>setShowLink(open=>!open)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 15 6-6M11 6l2-2a5 5 0 0 1 7 7l-3 3a5 5 0 0 1-6 1M13 18l-2 2a5 5 0 0 1-7-7l3-3a5 5 0 0 1 6-1"/></svg>
          {showLink ? 'Hide link' : 'Show link'}
        </button> : <p>Publish to Marketplace &amp; showroom to get a listing link. You can share the advert and photos now.</p>}
        <button type="button" className={styles.caption} onClick={()=>void copy(caption, onAdvertUsed)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h6"/></svg>
          Copy advert text
        </button>
        {shareUrl ? <input id="advert-direct-link" aria-label="Direct link" ref={linkRef} hidden={!showLink} readOnly value={shareUrl} onFocus={event=>event.target.select()} /> : null}
        {message ? <p role="status">{message}</p>:null}
      </footer>
    </dialog>
  );
}
