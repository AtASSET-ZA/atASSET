'use client';
import ShareDisclosureDialog from './asset-register/ShareDisclosureDialog';
import ShareLinkDelivery from './asset-register/ShareLinkDelivery';
import deliveryStyles from './business-network/BusinessListingInvite.module.css';
import { emptyReport, periods, type AdvertReport } from '../lib/advert-analytics';
import PricingVatToggle from './PricingVatToggle';
import { publicSiteUrl } from '../lib/public-site-url';
import { marketplaceDealComparison } from '../lib/selling-price';

import { advertPrice } from '../lib/ad-price';
import AdvertShareSheet from './AdvertShareSheet';
import AssetModalSelect from './AssetModalSelect';
import { showroomListingTitle, showroomListingDetails } from '../lib/showroom-presentation';
import { useDealerAppRoot } from '../lib/use-dealer-app-root';

import Link from 'next/link';
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import MarketplaceClient, { getDealRatingToneClass, CreateAdvertChoices } from '../app/marketplace/marketplace-client';
import marketplaceStyles from '../app/marketplace/page.module.css';
import accountStyles from '../app/account/page.module.css';
import MarketplaceOutcomeModal from './MarketplaceOutcomeModal';
import type { MarketplaceListing } from '../lib/marketplace';
import {
  marketplaceListingToAdContent,
  renderMarketplaceAdCanvas,
  downloadMarketplaceAd,
  marketplaceAdFilename,
  type MarketplaceAdDesign,
} from '../lib/marketplace-ad-renderer';
import type { MiddlemanShowroom, PublicMiddlemanShowroomData } from '../lib/middleman-showroom-db';
import styles from './MiddlemanShowroomClient.module.css';
import dialogStyles from './AccountDialog.module.css';
import managementStyles from '../app/account/owner-login-sections.module.css';
import PageHelp from './PageHelp';
import workspaceStyles from './WorkspacePrimitives.module.css';

type ManagerProps = {
  initialShowroom: MiddlemanShowroom;
  initialListings: MarketplaceListing[];
  dealerAppMode?: boolean;
  ownerAccount?: boolean;
  middlemanMode?: boolean;
  advertDesign?: MarketplaceAdDesign;
  advertDesignHref?: string | null;
};

const SHOWROOM_LOGO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SHOWROOM_LOGO_BYTES = 2_000_000;
const MAX_SHOWROOM_LOGO_DIMENSION = 4_096;

function money(value: number): string {
  return `R ${Math.round(Number.isFinite(value) ? value : 0).toLocaleString('en-US').replace(/,/g, ' ')}`;
}

function listingRating(listing: MarketplaceListing) {
  if (listing.showDealRating === false) return null;
  return marketplaceDealComparison(listing);
}

function ShowroomDialog({ title, subtitle, children, onClose, wide = false, overview = false }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; wide?: boolean; overview?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [title]);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      document.body.style.overflow = previousOverflow;
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className={`${styles.nativeDialog} ${overview ? styles.managementDialog : wide ? styles.wideDialog : ''} ${dialogStyles.surface}`} aria-label={title} onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header className={dialogStyles.header}><div><h2 ref={headingRef} tabIndex={-1}>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div><button type="button" className={dialogStyles.close} data-modal-close="true" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}>×</button></header>
    {children}
  </dialog>;
}

type LinkCheck = { input: string; blocked: boolean; hint: string };

function useLinkCheck(input: string | null) {
  const [check, setCheck] = useState<LinkCheck | null>(null);
  useEffect(() => {
    if (input === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/middleman-showroom?checkSlug=' + encodeURIComponent(input), {
          signal: controller.signal, cache: 'no-store',
        });
        if (!response.ok) throw new Error();
        const result = await response.json() as { status: string; slug?: string };
        if (controller.signal.aborted) return;
        if (result.status === 'available' && result.slug) {
          setCheck({ input, blocked: false, hint: result.slug === input
            ? 'Link available. Save changes before copying.'
            : `Available. Your link will end in /${result.slug}.` });
        } else if (result.status === 'taken' || result.status === 'invalid') {
          setCheck({ input, blocked: true, hint: result.status === 'taken'
            ? 'This link is already in use. Choose another.'
            : 'Choose another address with at least 3 letters or numbers.' });
        } else throw new Error();
      } catch {
        if (!controller.signal.aborted) setCheck({ input, blocked: false, hint: 'We’ll check availability when you save.' });
      }
    }, 400);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [input]);
  return input !== null && check?.input === input ? check : null;
}

function publicHref(slug: string): string {
  return `/showroom/${encodeURIComponent(slug)}`;
}

function whatsappHref(phone: string, listing?: MarketplaceListing): string {
  const digits = phone.replace(/\D/g, '').replace(/^0/, '27');
  const message = listing
    ? `Hi, I am interested in the ${listing.title} advertised on your atASSET showroom.`
    : 'Hi, I found your machinery showroom on atASSET.';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function sellerWebsite(value: string): string | undefined {
  if (!value.trim()) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function displayPhone(value: string): string {
  return value.replace(/^(0\d{2})(\d{3})(\d{4})$/, '$1 $2 $3');
}

type ShowroomDetailIconName = 'location' | 'phone' | 'email' | 'whatsapp';
type ShowroomManageActionIconName = 'edit' | 'download' | 'marketplace' | 'remove' | 'calculator' | 'link' | 'controls' | 'assets' | 'template' | 'eye' | 'share' | 'lock';

function ShowroomDetailIcon({ name }: { name: ShowroomDetailIconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === 'whatsapp' ? <><path d="M12 3.25a8.55 8.55 0 0 0-7.26 13.05l-1.06 3.9 4.04-1.02A8.55 8.55 0 1 0 12 3.25Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.55 7.65c.22-.48.45-.5.68-.5h.6c.2 0 .43.05.57.38l.78 1.82c.1.27.08.5-.08.72l-.42.53c-.1.12-.13.28-.05.43.48.9 1.35 1.78 2.34 2.34.15.08.3.05.43-.05l.53-.42c.22-.17.45-.2.72-.08l1.82.78c.33.13.38.37.38.57v.6c0 .23-.02.47-.5.68-.5.22-1.14.34-1.9.24-2.28-.32-5.83-3.86-6.15-6.15-.1-.76.02-1.4.25-1.9Z" fill="currentColor" stroke="none" /></> : null}
      {name === 'location' ? (
        <>
          <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.6" />
        </>
      ) : null}
      {name === 'phone' ? (
        <path d="M8.4 3.7 6.1 4.8c-.8.4-1.2 1.3-.9 2.2 1.8 5.5 6.3 10 11.8 11.8.9.3 1.8-.1 2.2-.9l1.1-2.3-4.1-2.1-1.1 1.8a14.7 14.7 0 0 1-6.4-6.4l1.8-1.1-2.1-4.1Z" />
      ) : null}
      {name === 'email' ? (
        <>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </>
      ) : null}
    </svg>
  );
}

function ShowroomManageActionIcon({ name }: { name: ShowroomManageActionIconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === 'template' ? <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M11 10v10" /></> : null}
      {name === 'eye' ? <><path d="M2 12Q12 -3 22 12Q12 27 2 12Z" /><circle cx="12" cy="12" r="3" /></> : null}
      {name === 'share' ? <><circle cx="6" cy="12" r="3" /><circle cx="18" cy="5" r="3" /><circle cx="18" cy="19" r="3" /><path d="m9 10 6-4M9 14l6 4" /></> : null}
      {name === 'lock' ? <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></> : null}
      {name === 'assets' ? <path d="M12 2 3 7v10l9 5 9-5V7Z M3 7l9 5 9-5 M12 12v10" /> : null}
      {name === 'calculator' ? <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M8 6h8v4H8zM8 14h1M12 14h1M16 14h.01M8 18h1M12 18h1M16 18h.01" /></> : null}
      {name === 'link' ? <><path d="m10 13 4-4M8 15l-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0M13 17a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1" /></> : null}
      {name === 'controls' ? <><path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10" /><circle cx="9" cy="6" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="9" cy="18" r="2" /></> : null}
      {name === 'edit' ? (
        <>
          <path d="m4 16.5-.5 4 4-.5L19 8.5 15.5 5 4 16.5Z" />
          <path d="m13.8 6.7 3.5 3.5" />
        </>
      ) : null}
      {name === 'download' ? (
        <>
          <path d="M12 3v11" />
          <path d="m8 10 4 4 4-4" />
          <path d="M5 18v2h14v-2" />
        </>
      ) : null}
      {name === 'marketplace' ? (
        <>
          <path d="M4 9.5V20h16V9.5" />
          <path d="M3 9.5 5.2 4h13.6L21 9.5" />
          <path d="M8 20v-6h8v6" />
          <path d="M3 9.5c0 1.4 1 2.5 2.3 2.5S8 10.9 8 9.5c0 1.4.9 2.5 2.2 2.5s2.3-1.1 2.3-2.5c0 1.4.9 2.5 2.2 2.5s2.3-1.1 2.3-2.5c0 1.4.9 2.5 2.2 2.5S21 10.9 21 9.5" />
        </>
      ) : null}
      {name === 'remove' ? (
        <>
          <path d="M4 7h16" />
          <path d="m9 7 .6-2h4.8l.6 2" />
          <path d="m6.5 7 .8 13h9.4l.8-13" />
          <path d="M10 11v5M14 11v5" />
        </>
      ) : null}
    </svg>
  );
}

function useAdvertReport(period: string, enabled: boolean) {
  const [report, setReport] = useState<AdvertReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setReport(null);
    setFailed(false);
    void fetch('/api/marketplace/advert-analytics?period=' + period, { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<AdvertReport>;
      }).then(data => { if (!controller.signal.aborted) setReport(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [period, enabled, retry]);
  return { report, failed, refresh: () => setRetry(count => count + 1) };
}

function AdvertActivity({ data, period, title }: { data: AdvertReport[string]; period: string; title: string }) {
  const [open, setOpen] = useState(false);
  const { views, shares, whatsapp } = data.total;
  const label = periods.find(option => option.value === period)?.label;
  return <>
    <button type="button" className={styles.activityRow} aria-haspopup="dialog"
      title="View advert analytics" onClick={() => setOpen(true)}>
      <span className={styles.visuallyHidden}>Advert analytics for {title}, {label}</span>
      <span><ShowroomManageActionIcon name="eye" /><b>{views}</b> {views === 1 ? 'view' : 'views'}</span>
      <span><ShowroomManageActionIcon name="share" /><b>{shares}</b> {shares === 1 ? 'share' : 'shares'}</span>
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.4-5A9.4 9.4 0 1 1 8 19.6Z" /><path d="M8 7c-2 2 3 10 8 9l1-2-3-1.5-1 1C12 13 11 12 10 10.5l1-1L9.5 7Z" /></svg>
        <b>{whatsapp}</b> WhatsApp {whatsapp === 1 ? 'click' : 'clicks'}</span>
    </button>
    {open && <ShowroomDialog title="Advert analytics" subtitle={title} onClose={() => setOpen(false)}>
      <div className={styles.activityDetails}>
        <table>
          <caption>{label}</caption>
          <thead><tr><th scope="col">Source</th><th scope="col">Views</th><th scope="col">Shares</th><th scope="col">WhatsApp clicks</th></tr></thead>
          <tbody>
            {(['marketplace', 'showroom', 'total', 'previous'] as const).map(key =>
              key === 'previous' && period === 'all' ? null :
              <tr key={key}><th scope="row">{{ marketplace: 'Marketplace', showroom: 'Showroom', total: 'Total', previous: 'Previous ' + period + ' days' }[key]}</th>
                <td>{data[key].views}</td><td>{data[key].shares}</td><td>{data[key].whatsapp}</td></tr>)}
          </tbody>
        </table>
        <p>Views count advert opens. Shares count copied links or advert text and sharing actions. WhatsApp clicks count taps to contact the seller.</p>
        <p>Tracking starts when analytics go live. Clicks don’t confirm that a message was sent.</p>
      </div>
    </ShowroomDialog>}
  </>;
}

function AdvertSummary({ listing, included, showRating = false, activity }: {
  activity?: ReactNode;
  listing: MarketplaceListing;
  included: boolean;
  showRating?: boolean;
}) {
  const rating = showRating ? listingRating(listing) : null;
  const title = showroomListingTitle(listing);
  const unknownYear = /^year unknown\s+/i;
  const details = showroomListingDetails(listing);
  const showUnknown = unknownYear.test(title) && !listing.yearModel && !listing.detailFacts?.some(fact => fact.key === 'year');
  return <>
    <img src={listing.imageSrc || '/brand/Tractor.png'} alt="" />
    <div className={styles.advertCopy}>
      <strong>{title.replace(unknownYear, '') || title}</strong>
      <span>{[showUnknown && 'Year unknown', details.replace(/\b(Excellent|Good|Fair|Poor)$/i, '$1 condition')].filter(Boolean).join(' · ')}</span>
      {rating ? <div className={styles.listingRatingPanel}>
        <span className={getDealRatingToneClass(rating.rating)} title={rating.difference}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21h20M4 21v-7h5v7M9 14V9h5v12M14 9V3h5v18" /></svg>
          {rating.label}<span className={styles.visuallyHidden}> {rating.difference}</span>
        </span>
      </div> : null}
      {activity}
    </div>
    <div className={styles.advertPrice}>
      <b>{money(listing.askingPriceExVat * (included ? 1.15 : 1))}</b>
      <span>{included ? 'Incl. VAT' : 'Excl. VAT'}</span>
    </div>
  </>;
}

export function MiddlemanShowroomManager({
  initialShowroom,
  initialListings,
  dealerAppMode = false,
  ownerAccount = false,
  middlemanMode = false,
  advertDesign = 'aim4price-marketplace',
  advertDesignHref = null,
}: ManagerProps) {
  const dealerAppRoot = useDealerAppRoot();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'overview' | 'details' | 'link' | 'visibility'>('overview');
  const [savedSection, setSavedSection] = useState<typeof settingsSection | null>(null);
  useEffect(() => {
    if (!savedSection) return;
    const timeout = window.setTimeout(() => setSavedSection(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [savedSection]);

  const [shareShowroomOpen, setShareShowroomOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<MarketplaceListing | null>(null);
  const [previewTarget, setPreviewTarget] = useState<MarketplaceListing | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [showroomVatIncluded,setShowroomVatIncluded] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [showroom, setShowroom] = useState(initialShowroom);
  const [listings, setListings] = useState(initialListings);
  const [period, setPeriod] = useState('30');
  const { report, failed, refresh } = useAdvertReport(period, listings.length > 0);
  const [slug, setSlug] = useState(initialShowroom.slug);
  const [bio, setBio] = useState(initialShowroom.bio);
  const [isPublic, setIsPublic] = useState(initialShowroom.isPublic);
  const [showroomLogoUrl, setShowroomLogoUrl] = useState(initialShowroom.showroomLogoUrl);
  const [logoDragActive, setLogoDragActive] = useState(false);
  const [readingLogo, setReadingLogo] = useState(false);
  const [logoFeedback, setLogoFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [showroomIntroOpen, setShowroomIntroOpen] = useState(false);
  const [showroomIntroSeen, setShowroomIntroSeen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletingShowroom, setDeletingShowroom] = useState(false);
  const [busyListingId, setBusyListingId] = useState('');
  const [manageListingTarget, setManageListingTarget] = useState<MarketplaceListing | null>(null);
  const [outcomeListingTarget, setOutcomeListingTarget] = useState<MarketplaceListing | null>(null);
  const [message, setMessage] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const manageDialogRef = useRef<HTMLElement | null>(null);
  const manageTriggerRef = useRef<HTMLButtonElement | null>(null);
  const valuationHref = dealerAppMode ? `${dealerAppRoot}/valuation` : '/valuation';
  const manualHref = dealerAppMode ? `${dealerAppRoot}/marketplace/create` : '/marketplace/create';
  const registerHref = dealerAppMode ? `${dealerAppRoot}/inventory` : '/asset-register';
  const visibleListings = listings.filter(listing => `${listing.title} ${showroomListingDetails(listing)}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => sort === 'price-low' ? a.askingPriceExVat - b.askingPriceExVat : sort === 'price-high' ? b.askingPriceExVat - a.askingPriceExVat : (Date.parse(b.publishedAtIso) || 0) - (Date.parse(a.publishedAtIso) || 0));
  const usesSavedBrandDesign = advertDesign === 'saved-brand';
  const logoPreviewUrl = showroomLogoUrl || showroom.inheritedLogoUrl;
  const hasUnsavedShowroomChanges = slug !== showroom.slug
    || bio !== showroom.bio
    || isPublic !== showroom.isPublic
    || showroomLogoUrl !== showroom.showroomLogoUrl;

  const detailsChanged = bio !== showroom.bio || showroomLogoUrl !== showroom.showroomLogoUrl;
  const linkChanged = slug !== showroom.slug;
  const editingLink = settingsSection === 'link';
  const editingVisibility = settingsSection === 'visibility';
  const showroomLogo = showroom.showroomLogoUrl || showroom.inheritedLogoUrl;
  const identityLogo = showroomLogo
    ? <img src={showroomLogo} alt="" />
    : <ShowroomManageActionIcon name="marketplace" />;
  const linkCheck = useLinkCheck(settingsOpen && editingLink && linkChanged ? slug : null);
  const linkHint = linkChanged
    ? linkCheck?.hint ?? 'Checking availability…'
    : showroom.isPublic ? '' : 'Make your showroom public to copy the link.';
  const visibilityChanged = isPublic !== showroom.isPublic;
  const sectionChanged = settingsSection === 'details' ? detailsChanged : settingsSection === 'link' ? linkChanged : settingsSection === 'visibility' && visibilityChanged;


  useEffect(() => {
    if ((!manageListingTarget && !createDialogOpen && !showroomIntroOpen) || typeof window === 'undefined') return undefined;

    const dialog = manageDialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => {
      dialog?.querySelector<HTMLElement>('button:not([disabled]), a[href]')?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (!dialog?.getClientRects().length || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setManageListingTarget(null);
        setCreateDialogOpen(false);
        setShowroomIntroOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
      );
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      manageTriggerRef.current?.focus();
    };
  }, [manageListingTarget, createDialogOpen, showroomIntroOpen]);

  function applyShowroomLogoFile(file?: File) {
    if (!file || saving || readingLogo) return;
    setLogoFeedback(null);
    if (!SHOWROOM_LOGO_TYPES.has(file.type)) {
      setLogoFeedback({ text: 'Choose a PNG, JPEG or WebP logo.', error: true });
      return;
    }
    if (file.size > MAX_SHOWROOM_LOGO_BYTES) {
      setLogoFeedback({ text: 'Keep the showroom logo below 2 MB.', error: true });
      return;
    }

    setReadingLogo(true);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setLogoFeedback({ text: 'The showroom logo could not be read.', error: true });
        setReadingLogo(false);
        return;
      }
      const logoDataUrl = reader.result;
      const image = new Image();
      image.onload = () => {
        if (
          image.naturalWidth > MAX_SHOWROOM_LOGO_DIMENSION
          || image.naturalHeight > MAX_SHOWROOM_LOGO_DIMENSION
        ) {
          setLogoFeedback({ text: 'Keep the showroom logo dimensions below 4096 × 4096 pixels.', error: true });
        } else {
          setShowroomLogoUrl(logoDataUrl);
          setLogoFeedback({ text: 'Logo ready. Save your changes to update the public showroom.', error: false });
        }
        setReadingLogo(false);
      };
      image.onerror = () => {
        setLogoFeedback({ text: 'Choose a valid PNG, JPEG or WebP logo.', error: true });
        setReadingLogo(false);
      };
      image.src = logoDataUrl;
    };
    reader.onerror = () => {
      setLogoFeedback({ text: 'The showroom logo could not be read.', error: true });
      setReadingLogo(false);
    };
    reader.readAsDataURL(file);
  }

  function handleShowroomLogoDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setLogoDragActive(false);
    applyShowroomLogoFile(event.dataTransfer.files?.[0]);
  }

  async function saveShowroom() {
    if (readingLogo) return;
    setSaving(true);
    setMessage('');
    setLogoFeedback(null);
    try {
      const response = await fetch('/api/middleman-showroom', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: settingsSection === 'link' ? slug : showroom.slug,
          bio: settingsSection === 'details' ? bio : showroom.bio,
          isPublic: settingsSection === 'visibility' ? isPublic : showroom.isPublic,
          logoUrl: settingsSection === 'details' ? showroomLogoUrl : showroom.showroomLogoUrl,
        }),
      });
      const data = await response.json() as { ok?: boolean; showroom?: MiddlemanShowroom; error?: string };
      if (!response.ok || !data.ok || !data.showroom) throw new Error(data.error || 'Failed to save your showroom.');
      setShowroom(data.showroom);
      if (settingsSection === 'link') setSlug(data.showroom.slug);
      if (settingsSection === 'visibility') setIsPublic(data.showroom.isPublic);
      if (settingsSection === 'details') {
        setBio(data.showroom.bio);
        setShowroomLogoUrl(data.showroom.showroomLogoUrl);
      }
      setSavedSection(settingsSection);
      setSettingsSection('overview');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Failed to save your showroom.');
    } finally {
      setSaving(false);
    }
  }

  async function copyPublicLink() {
    setMessage(await copyShowroomAddress(publicSiteUrl(publicHref(showroom.slug))));
  }

  async function prepareAdvert(listing: MarketplaceListing) {
    const canvas = document.createElement('canvas');
    const content = marketplaceListingToAdContent({ ...listing, title: showroomListingTitle(listing) }, {
      design: usesSavedBrandDesign && listing.adBrand ? 'saved-brand' : 'aim4price-marketplace',
    });
    await renderMarketplaceAdCanvas(canvas, content, { requireImages: true });
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not prepare advert.')), 'image/png'));
    return new File([blob], marketplaceAdFilename(listing.title).replace(/\.jpe?g$/i, '.png'), { type: 'image/png' });
  }
  useEffect(() => {
    if (!previewTarget) return;
    let active = true;
    let url = '';
    setPreviewUrl(''); setPreviewError('');
    void prepareAdvert(previewTarget).then(file => {
      if (!active) return;
      url = URL.createObjectURL(file); setPreviewUrl(url);
    }).catch(() => { if (active) setPreviewError('Could not prepare the preview. Please close it and try again.'); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [previewTarget, usesSavedBrandDesign]);
  async function downloadAdvert(listing: MarketplaceListing) {
    setBusyListingId(listing.id); setMessage('');
    try {
      const file = await prepareAdvert(listing);
      downloadMarketplaceAd(file, file.name);
      setMessage('PNG advert downloaded.');
    } catch { setMessage('The PNG could not be created. Please try again.'); }
    finally { setBusyListingId(''); }
  }

  function handleListingOutcomeRemoved(listing: MarketplaceListing) {
    setListings((current) => current.filter((item) => item.id !== listing.id));
    setOutcomeListingTarget(null);
    setManageListingTarget(null);
    setMessage('Outcome saved. The advert was removed from Marketplace and your showroom.');
  }

  async function deleteShowroom() {
    if (listings.length) {
      setMessage('Remove each live advert and record its outcome first.');
      setDeleteDialogOpen(false);
      return;
    }
    if (deleteConfirmation !== 'DELETE') return;
    setDeletingShowroom(true);
    setMessage('');
    try {
      const response = await fetch('/api/middleman-showroom', {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await response.json() as { ok?: boolean; deletedAdvertCount?: number; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || 'Failed to delete your showroom.');
      window.location.assign(dealerAppMode ? dealerAppRoot : '/account');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Failed to delete your showroom.');
      setDeletingShowroom(false);
      setDeleteDialogOpen(false);
    }
  }

  return (
    <div className={`${styles.managerPage} ${dealerAppMode ? styles.managerPageMobile : ''}`}>
      <div className={styles.managerTitle}>
        <section className={workspaceStyles.titlePanel}>
          <div>
            <h1>My showroom</h1>
            <div className={styles.titleControls}>
              {listings.length > 0 && (
                <PricingVatToggle label="Showroom prices include VAT" included={showroomVatIncluded} onChange={setShowroomVatIncluded} />
              )}
              <PageHelp topic="showroom" />
            </div>
          </div>
        </section>
      </div>
      <section className={styles.managerToolbar} aria-label="Showroom actions">
        <div className={styles.heroActions}>
          <button type="button" className={`${styles.primaryButton} ${styles.createShowroomAction}`} onClick={(event) => { manageTriggerRef.current = event.currentTarget; setCreateDialogOpen(true); }}><span aria-hidden="true">+</span> Create advert</button>
          <button type="button" className={`${styles.secondaryButton} ${styles.manageShowroomAction}`} aria-haspopup="dialog"
            onClick={() => { setMessage(''); setSettingsSection('overview'); setSettingsOpen(true); }}>
            <ShowroomManageActionIcon name="controls" />Manage showroom{hasUnsavedShowroomChanges ? ' · Unsaved' : ''}
          </button>
          {showroom.isPublic ? (
            <button type="button" className={`${styles.secondaryButton} ${styles.openShowroomButton} ${showroomIntroSeen ? '' : styles.showroomPulse}`} aria-haspopup="dialog" onClick={(event) => {
              manageTriggerRef.current = event.currentTarget;
              setShowroomIntroSeen(true);
              setMessage('');
              setShowroomIntroOpen(true);
            }} data-tooltip={ownerAccount ? 'View your showroom as customers see it.' : undefined} data-tooltip-style="description">
              <ShowroomManageActionIcon name="marketplace" /> Open showroom
            </button>
          ) : null}
        </div>
      </section>

      <div className={styles.managerGrid}>
        {message && !settingsOpen && !showroomIntroOpen && !previewTarget ? <p className={styles.feedback} role="status">{message}</p> : null}

        <section className={styles.inventorySection} aria-label="Your live adverts">
          {listings.length ? <div className={styles.inventoryTools}>
            <label className={styles.inventorySearch}><span className={styles.visuallyHidden}>Search adverts</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search adverts by asset or details" /></label>
            <AssetModalSelect className={styles.inventorySort} label="Sort adverts" value={sort} onChange={setSort} usePortal={false} options={[{ value: 'newest', label: 'Newest first' }, { value: 'price-low', label: 'Price: low to high' }, { value: 'price-high', label: 'Price: high to low' }]} />
            <div className={styles.periodField}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18" /></svg>
              <AssetModalSelect className={styles.inventorySort} label="Analytics period" buttonLabel={'Analytics period, ' + periods.find(item => item.value === period)?.label}
                value={period} options={periods} onChange={setPeriod} usePortal={false} />
            </div>
          </div> : null}
          {failed && <p role="status">Advert analytics unavailable. <button type="button" className={styles.secondaryButton} onClick={refresh}>Retry</button></p>}
          {listings.length > 0 && !visibleListings.length ? <div className={styles.emptyStock}><h3>No matching adverts</h3><button type="button" className={styles.secondaryButton} onClick={() => setQuery('')}>Clear search</button></div> : null}
          {listings.length ? (
            <div className={styles.managerListings}>
              {visibleListings.map(listing => (
                <article className={styles.managerListing} key={listing.id}>
                  <AdvertSummary listing={listing} included={showroomVatIncluded} showRating
                    activity={report && <AdvertActivity data={report[listing.id] ?? emptyReport()} period={period} title={showroomListingTitle(listing)} />} />
                  <div className={styles.listingActions}>
                    <button
                      type="button"
                      onClick={(event) => {
                        manageTriggerRef.current = event.currentTarget;
                        setManageListingTarget(listing);
                      }}
                      disabled={busyListingId === listing.id}
                      data-tooltip={ownerAccount ? 'Edit, preview, share or remove this advert.' : undefined} data-tooltip-style="description">
                      <ShowroomManageActionIcon name="controls" /> Manage advert
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className={styles.emptyStock}>
              <h3>No adverts yet</h3>
              <p>Create your first advert and it will appear here automatically.</p>
              <button type="button" className={styles.primaryButton} onClick={(event) => { manageTriggerRef.current = event.currentTarget; setCreateDialogOpen(true); }}><span aria-hidden="true">+</span> Create advert</button>
            </div>
          )}
        </section>
      </div>

      {settingsOpen ? <ShowroomDialog title={({ overview: 'Manage showroom', details: 'Showroom details', link: 'Public showroom link', visibility: 'Showroom visibility' })[settingsSection]} subtitle={({
        overview: 'What would you like to manage?',
        details: 'Choose the logo and introduction buyers see in your showroom.',
        link: 'Copy your showroom link or edit the last part of the address.',
        visibility: 'Who can view your showroom?',
      })[settingsSection]} overview={settingsSection === 'overview'} onClose={() => { setSavedSection(null); setMessage(''); setSettingsOpen(false); }}>
        <section data-editor={settingsSection} className={`${styles.settingsCard} ${styles.settingsManager} ${managementStyles.manager} ${managementStyles.ownerManager}`}>
          {settingsSection === 'overview' ? <>
            <div className={styles.showroomIdentity}>
              {identityLogo}
              <div>
                <strong>{showroom.name}</strong>
                <small>{listings.length} live {listings.length === 1 ? 'advert' : 'adverts'}</small>
              </div>
              <span data-active={showroom.isPublic}>{showroom.isPublic ? 'Public' : 'Private'}</span>
            </div>
            <div data-management-tiles className={`${styles.listingManagerActions} ${styles.managementTiles}`}>
              {([
                { key: 'details', icon: 'marketplace', title: 'Showroom details', text: 'Edit logo and intro', changed: detailsChanged },
                { key: 'link', icon: 'link', title: 'Public link', text: 'Edit or copy your link', changed: linkChanged },
                { key: 'visibility', icon: 'eye', title: 'Visibility', text: 'Choose who can view', changed: visibilityChanged },
              ] as const).map(item => <button type="button" key={item.key} onClick={() => { setSavedSection(null); setMessage(''); setSettingsSection(item.key); }}>
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name={item.icon} /></span>
                <span className={styles.listingManagerActionCopy}>
                  <strong>{item.title}</strong>
                  <small role="status" data-saved={savedSection === item.key}>
                    {item.changed ? 'Unsaved changes' : savedSection === item.key ? '✓ Saved' : item.text}
                  </small>
                </span>
              </button>)}
              <button type="button" aria-haspopup="dialog" disabled={!showroom.isPublic} onClick={() => setShareShowroomOpen(true)}>
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="share" /></span>
                <span className={styles.listingManagerActionCopy}>
                  <strong>Share showroom</strong>
                  <small>{showroom.isPublic ? 'Share all live adverts' : 'Make public to share'}</small>
                </span>
              </button>
              {!ownerAccount && advertDesignHref ? (
                <Link href={advertDesignHref} target={hasUnsavedShowroomChanges ? '_blank' : undefined} rel="noopener">
                  <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="template" /></span>
                  <span className={styles.listingManagerActionCopy}>
                    <strong>Advert template</strong>
                    <small>{hasUnsavedShowroomChanges ? 'Opens in a new tab' : 'Edit your design'}</small>
                  </span>
                </Link>
              ) : null}
            </div>
            <div className={`${styles.listingManagerActions} ${styles.removeActions}`}>
              <button type="button" className={`${styles.listingManagerRemove} ${listings.length ? '' : 'appRedAction'}`}
                onClick={() => { setSettingsOpen(false); setDeleteConfirmation(''); setDeleteDialogOpen(true); }}
                disabled={listings.length > 0}
              >
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="remove" /></span>
                <span className={styles.listingManagerActionCopy}>
                  <strong>Delete showroom</strong>
                  <small>{listings.length === 0 ? 'Advert history, valuations and assets stay saved.'
                    : listings.length === 1 ? 'Remove the live advert and record its outcome first.'
                    : listings.length === 2 ? 'Remove both live adverts and record their outcomes first.'
                    : `Remove all ${listings.length} live adverts and record their outcomes first.`}</small>
                </span>
                {listings.length > 0 ? <ShowroomManageActionIcon name="lock" /> : null}
              </button>
            </div>
          </> : <>
            {editingLink ? (
              <div className={styles.linkIdentity}>
                {identityLogo}
                <strong>{showroom.name}</strong>
                <span data-active={showroom.isPublic}>{showroom.isPublic ? 'Public' : 'Private'}</span>
              </div>
            ) : null}
            <div className={`${styles.settingsEditor} ${settingsSection === 'details' ? styles.detailsEditor : ''}`}>
              {settingsSection === 'details' ? <>
          <div
            className={`${styles.showroomLogoField} ${logoDragActive ? styles.showroomLogoDragging : ''}`}
            onDragEnter={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              if (!saving && !readingLogo) setLogoDragActive(true);
            }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLogoDragActive(false);
            }}
            onDrop={handleShowroomLogoDrop}
          >
            <div className={styles.showroomLogoPreview}>
              {logoPreviewUrl ? (
                <img src={logoPreviewUrl} alt="Showroom logo preview" />
              ) : (
                <span>Logo</span>
              )}
              {logoDragActive ? <small>Drop logo</small> : null}
            </div>
            <div className={styles.showroomLogoCopy}>
              <strong>{showroom.name}</strong>
              <span>
                {showroomLogoUrl
                  ? 'Custom showroom logo.'
                  : showroom.inheritedLogoUrl
                    ? 'Using your saved brand logo.'
                    : 'Add your showroom logo.'}
              </span>
              {showroomLogoUrl ? (
                <button
                  className={styles.showroomLogoReset}
                  type="button"
                  onClick={() => {
                    setShowroomLogoUrl('');
                    setLogoFeedback({
                      text: showroom.inheritedLogoUrl
                        ? 'Your saved brand logo will be used after you save your changes.'
                        : 'The showroom logo will be removed after you save your changes.',
                      error: false,
                    });
                  }}
                  disabled={saving || readingLogo}
                >
                  {showroom.inheritedLogoUrl ? 'Use saved brand logo' : 'Remove logo'}
                </button>
              ) : null}
              {logoFeedback ? (
                <small
                  id="showroom-logo-feedback"
                  className={`${styles.showroomLogoFeedback} ${logoFeedback.error ? styles.showroomLogoFeedbackError : ''}`}
                  role="status"
                >
                  {logoFeedback.text}
                </small>
              ) : null}
            </div>
            <div className={styles.showroomLogoActions}>
              <button
                className={styles.showroomLogoButton}
                type="button"
                onClick={() => logoInputRef.current?.click()}
                disabled={saving || readingLogo}
                aria-describedby={logoFeedback ? 'showroom-logo-help showroom-logo-feedback' : 'showroom-logo-help'}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></svg>
                {readingLogo ? 'Reading logo...' : logoPreviewUrl ? 'Replace logo' : 'Upload logo'}
              </button>
              <small id="showroom-logo-help">PNG, JPEG or WebP · Maximum 2 MB</small>
              <input
                ref={logoInputRef}
                className={styles.showroomLogoInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  applyShowroomLogoFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
                tabIndex={-1}
              />
            </div>
          </div>
          <label className={styles.introductionField}>
            <span><strong>Short introduction</strong><small aria-hidden="true">{bio.length} / 500</small></span>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={500}
              rows={3}
              aria-describedby="showroom-intro-count"
              placeholder={ownerAccount ? 'Tell buyers what you’re selling and where you’re based.' : 'Tell customers which machinery, regions or services you specialise in.'}
            />
            <span id="showroom-intro-count" className={styles.visuallyHidden}>{bio.length} of 500 characters</span>
          </label>
              </> : null}
              {editingLink ? (
                <div className={styles.publicLinkField}>
                  <label htmlFor="showroom-public-link">Showroom address</label>
                  <div className={styles.linkRow}>
                    <div className={styles.slugField}>
                      <span className={styles.slugPrefix}><ShowroomManageActionIcon name="lock" />www.atasset.co.za/showroom/</span>
                      <input
                        id="showroom-public-link"
                        value={slug}
                        onChange={event => { setSlug(event.target.value); setMessage(''); }}
                        disabled={saving}
                        maxLength={60}
                        spellCheck={false}
                        autoCapitalize="none"
                        autoComplete="off"
                        aria-describedby="showroom-link-hint"
                        aria-invalid={linkCheck?.blocked}
                      />
                      <label className={styles.linkPencil} htmlFor="showroom-public-link" aria-hidden="true">
                        <ShowroomManageActionIcon name="edit" />
                      </label>
                    </div>
                    <button
                      className={styles.copyLinkButton}
                      type="button"
                      onClick={copyPublicLink}
                      disabled={!showroom.isPublic || linkChanged || saving}
                      title={linkChanged ? 'Save your changes before copying the public link.' : undefined}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="8" y="8" width="11" height="11" rx="2" />
                        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                      </svg>
                      Copy link
                    </button>
                  </div>
                  <p id="showroom-link-hint" role="status" data-error={linkCheck?.blocked || Boolean(message && linkChanged)}>
                    {message || linkHint}
                  </p>
                </div>
              ) : null}
              {editingVisibility ? (
                <div className={styles.visibilityPanel} role="radiogroup" aria-label="Showroom visibility">
                  {([true, false] as const).map(visible => (
                    <label key={String(visible)} className={styles.visibilityChoice}>
                      <input type="radio" name="showroom-visibility" value={visible ? 'public' : 'private'}
                        checked={isPublic === visible} disabled={saving}
                        onChange={() => { setMessage(''); setIsPublic(visible); }} />
                      <span className={styles.choiceMark} aria-hidden="true">{visible === isPublic ? '✓' : ''}</span>
                      <span className={styles.choiceIcon}><ShowroomManageActionIcon name={visible ? 'eye' : 'lock'} /></span>
                      <strong>{visible ? 'Public' : 'Private'}</strong>
                      <span>{visible ? 'Anyone with the link can see your live adverts and contact details.'
                        : 'Your showroom is hidden, even from people with the link.'}</span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
            <footer className={`${styles.settingsActions} ${styles.editorActions}`}>
              <button type="button" disabled={saving || readingLogo} onClick={() => { setMessage(''); setSettingsSection('overview'); }}>Back</button>
              <button className={`${styles.primaryButton} ${managementStyles.primary}`} type="button" data-keyboard-action onClick={saveShowroom} disabled={saving || readingLogo || !sectionChanged || (editingLink && (!linkCheck || linkCheck.blocked))}>{saving ? 'Saving...' : readingLogo ? 'Reading logo...' : 'Save changes'}</button>
            </footer>
          </>}
          {message && !editingLink ? <p className={styles.feedback} role="status">{message}</p> : null}
        </section>
      </ShowroomDialog> : null}
      {shareShowroomOpen ? <ShowroomShareDialog showroom={showroom} onClose={() => setShareShowroomOpen(false)} /> : null}
      {previewTarget ? <ShowroomDialog title="Advert preview" subtitle="Preview your advert before downloading." wide onClose={() => setPreviewTarget(null)}>
        <div className={styles.dialogContent}>
          {previewError ? <p role="alert">{previewError}</p> : previewUrl ? <img className={styles.advertPreviewImage} src={previewUrl} alt={showroomListingTitle(previewTarget)} /> : <p role="status">Preparing preview…</p>}
          <footer className={styles.previewFooter}>
            <button type="button" className={styles.secondaryButton} onClick={() => setPreviewTarget(null)}>Back</button>
            <button type="button" className={styles.primaryButton} disabled={!previewUrl || busyListingId === previewTarget.id} onClick={() => void downloadAdvert(previewTarget)}>
              <ShowroomManageActionIcon name="download" />Download PNG
            </button>
          </footer>
          {message ? <p role="status">{message}</p> : null}
        </div>
      </ShowroomDialog> : null}
      {shareTarget ? <AdvertShareSheet listing={shareTarget} showPrice shareUrl={publicSiteUrl(`/marketplace/browse?listing=${encodeURIComponent(shareTarget.id)}&preview=photo`)} caption={[showroomListingTitle(shareTarget), showroomListingDetails(shareTarget), advertPrice(shareTarget.askingPriceExVat, shareTarget.adBrand).text, shareTarget.description, shareTarget.sellerName, shareTarget.sellerPhone].filter(Boolean).join('\n')} prepareAdvert={() => prepareAdvert(shareTarget)} onClose={() => setShareTarget(null)} /> : null}

      {showroomIntroOpen ? (
        <div className={styles.listingManagerBackdrop} data-website-overlay onClick={(event) => { if (event.target === event.currentTarget) setShowroomIntroOpen(false); }}>
          <section ref={manageDialogRef} className={`${styles.listingManagerDialog} ${styles.showroomIntroDialog} ${dialogStyles.surface}`} role="dialog" aria-modal="true" aria-labelledby="showroom-intro-title" aria-describedby="showroom-intro-description" tabIndex={-1}>
            <header className={`${styles.listingManagerHeader} ${dialogStyles.header}`}>
              <div>
                <h2 id="showroom-intro-title">Your showroom</h2>
                <p id="showroom-intro-description">Share one link so buyers can see all your live adverts.</p>
              </div>
              <button type="button" className={dialogStyles.close} aria-label="Close showroom introduction" onClick={() => setShowroomIntroOpen(false)} data-modal-close="true">×</button>
            </header>
            <div className={styles.showroomIntroBody}>
              <h3 className={styles.introLinkTitle}>Your showroom link</h3>
              <div className={styles.showroomAddress}>
                <ShowroomManageActionIcon name="link" />
                <strong>www.atasset.co.za/showroom/{showroom.slug}</strong>
                <button type="button" className={styles.copyLinkButton} onClick={copyPublicLink} disabled={!showroom.isPublic}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="8" y="8" width="11" height="11" rx="2" />
                    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                  </svg>
                  Copy link
                </button>
              </div>
              {message ? <p className={styles.showroomIntroNote} role="status">{message}</p> : null}
              {hasUnsavedShowroomChanges ? <p className={styles.showroomIntroNote}>This opens your saved showroom. Save your changes here to update the public page.</p> : null}
              <div className={styles.showroomIntroActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setShowroomIntroOpen(false)}>Keep managing</button>
                <Link className={styles.primaryButton} href={publicHref(showroom.slug)} target="_blank" rel="noreferrer" onClick={() => setShowroomIntroOpen(false)} aria-label="Open showroom (opens in a new tab)">Open showroom
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5" /></svg>
                </Link>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {createDialogOpen ? (
        <div className={marketplaceStyles.createListingOverlay} data-website-overlay onClick={(event) => { if (event.target === event.currentTarget) setCreateDialogOpen(false); }}>
          <section ref={manageDialogRef} className={`${marketplaceStyles.createListingDialog} ${marketplaceStyles.accountCreateListingDialog} ${accountStyles.modalTheme}`} role="dialog" aria-modal="true" aria-labelledby="create-advert-title" tabIndex={-1}>
            <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${marketplaceStyles.accountCreateListingClose}`} aria-label="Close create advert" onClick={() => setCreateDialogOpen(false)} data-modal-close="true"><span aria-hidden="true">×</span></button>
            <CreateAdvertChoices titleId="create-advert-title" middlemanMode={middlemanMode} manualHref={manualHref} registerHref={registerHref} onValueAsset={() => { window.location.href = `${valuationHref}?marketplace=1`; }} onBack={() => setCreateDialogOpen(false)} />
          </section>
        </div>
      ) : null}

      {manageListingTarget ? (
        <div
          className={styles.listingManagerBackdrop} style={outcomeListingTarget ? { display: 'none' } : undefined} data-website-overlay
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setManageListingTarget(null);
          }}
        >
          <section
            ref={manageDialogRef}
            className={`${styles.listingManagerDialog} ${styles.managementDialog} ${dialogStyles.surface}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="showroom-listing-manager-title"
            aria-describedby="showroom-listing-manager-description"
            tabIndex={-1}
          >
            <header className={`${styles.listingManagerHeader} ${dialogStyles.header}`}>
              <div>
                <h2 id="showroom-listing-manager-title">Manage advert</h2>
                <p>What would you like to do with this advert?</p>
              </div>
              <button
                className={`${styles.listingManagerClose} ${dialogStyles.close}`}
                type="button"
                onClick={() => setManageListingTarget(null)}
                aria-label="Close advert manager"
                data-modal-close="true"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </header>

            <div id="showroom-listing-manager-description" className={styles.listingManagerSummary}>
              <AdvertSummary listing={manageListingTarget} included={showroomVatIncluded} />
            </div>

            <div data-management-tiles className={`${styles.listingManagerActions} ${styles.managementTiles}`}>
              {manageListingTarget.sourceAssetId ? (
                <Link
                  href={dealerAppMode
                    ? `${dealerAppRoot}/marketplace?listing=${encodeURIComponent(manageListingTarget.id)}&manage=1`
                    : `/asset-register?assetId=${encodeURIComponent(manageListingTarget.sourceAssetId)}&action=marketplace-edit`}
                >
                  <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="edit" /></span>
                  <span className={styles.listingManagerActionCopy}><strong>Edit advert</strong><small>Update your advert</small></span>
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  title="Editing requires a saved asset."
                >
                  <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="edit" /></span>
                  <span className={styles.listingManagerActionCopy}><strong>Edit advert</strong><small>Editing requires a saved asset.</small></span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setMessage(''); setPreviewTarget(manageListingTarget); }}
                disabled={busyListingId === manageListingTarget.id}
              >
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="download" /></span>
                <span className={styles.listingManagerActionCopy}>
                  <strong>Preview &amp; download</strong>
                  <small>View or save a PNG</small>
                </span>
              </button>
              <Link
                href={`${dealerAppMode ? `${dealerAppRoot}/marketplace` : '/marketplace'}?listing=${encodeURIComponent(manageListingTarget.id)}&manage=1`}
              >
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="marketplace" /></span>
                <span className={styles.listingManagerActionCopy}><strong>Open Marketplace</strong><small>See what buyers see</small></span>
              </Link>
              <button type="button" onClick={() => setShareTarget(manageListingTarget)}><span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="share" /></span><span className={styles.listingManagerActionCopy}><strong>Share advert</strong><small>Share with buyers</small></span></button>
            </div>
            <div className={`${styles.listingManagerActions} ${styles.removeActions}`}>
              <button
                type="button"
                className={`${styles.listingManagerRemove} appRedAction`}
                onClick={() => {
                  setOutcomeListingTarget(manageListingTarget);
                }}
              >
                <span className={styles.listingManagerActionIcon}><ShowroomManageActionIcon name="remove" /></span>
                <span className={styles.listingManagerActionCopy}><strong>Remove advert</strong><small>Record the outcome and take the advert down.</small></span>
              </button>
            </div>

          </section>
        </div>
      ) : null}

      <MarketplaceOutcomeModal
        listing={outcomeListingTarget}
        source="showroom"
        onClose={() => setOutcomeListingTarget(null)}
        onRemoved={handleListingOutcomeRemoved}
      />

      {deleteDialogOpen ? (
        <div className={styles.deleteBackdrop} data-website-overlay onClick={() => !deletingShowroom && setDeleteDialogOpen(false)}>
          <section className={`${styles.deleteDialog} ${dialogStyles.surface}`} role="dialog" aria-modal="true" aria-labelledby="delete-showroom-title" onClick={(event) => event.stopPropagation()}>
            <span className={styles.deleteIcon}>!</span>
            <div data-modal-close-row>
              <h2 id="delete-showroom-title">Delete showroom?</h2>
              <button type="button" data-modal-close="true" aria-label="Close dialog" onClick={() => setDeleteDialogOpen(false)} disabled={deletingShowroom} />
            </div>
            <p>This removes the public showroom. Advert history, valuations and assets stay saved.</p>
            <label>
              <span>Type DELETE to confirm</span>
              <input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value.toUpperCase())} placeholder="DELETE" autoComplete="off" />
            </label>
            <div>
              <button type="button" className={styles.secondaryButton} onClick={() => setDeleteDialogOpen(false)} disabled={deletingShowroom}>Cancel</button>
              <button type="button" className={styles.deleteConfirmButton} onClick={deleteShowroom} disabled={deleteConfirmation !== 'DELETE' || deletingShowroom}>{deletingShowroom ? 'Deleting...' : 'Delete showroom'}</button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

async function copyShowroomAddress(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    return 'Showroom link copied.';
  } catch {
    return 'Could not copy the link. Select and copy the address instead.';
  }
}

function ShowroomShareDialog({ showroom, onClose }: {
  showroom: Pick<MiddlemanShowroom, 'slug' | 'name'>;
  onClose: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const url = publicSiteUrl(publicHref(showroom.slug));
  return (
    <ShareDisclosureDialog
      title="Share showroom"
      titleId={titleId}
      descriptionId={descriptionId}
      shareLayout
      className={deliveryStyles.deliveryDialog}
      closeLabel="Close share showroom"
      onClose={onClose}
    >
      <ShareLinkDelivery
        showroom
        link={url}
        linkLabel="Showroom link"
        descriptionId={descriptionId}
        copy={{ subject: showroom.name, body: `${showroom.name}\n${url}` }}
        copiedMessage="Showroom link copied."
      />
    </ShareDisclosureDialog>
  );
}

function SellerIntroduction({ bio }: { bio: string }) {
  const text = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const node = text.current;
    if (!node) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      setOverflows(node.scrollHeight > lineHeight * 2 + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [bio]);

  return (
    <div className={styles.introduction}>
      <p id="showroom-introduction" ref={text} className={styles.publicBio} data-expanded={expanded}>{bio}</p>
      {overflows ? (
        <button type="button" aria-controls="showroom-introduction" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Show less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
}

export function PublicMiddlemanShowroom({ showroom, listings }: {
  showroom: PublicMiddlemanShowroomData;
  listings: MarketplaceListing[];
}) {
  const [sharing, setSharing] = useState(false);
  const [zoomReady, setZoomReady] = useState(false);
  useEffect(() => setZoomReady(true), []);
  const website = sellerWebsite(showroom.websiteUrl);
  const bio = showroom.bio.trim();
  const location = showroom.location?.trim().replace(/([^,\s])\s+ZA$/i, '$1, ZA');

  return (
    <div className={styles.publicPage}>
      <section className={styles.publicHero}>
        <div className={styles.publicHeroInner}>
          <div className={styles.publicHeroMain}>
            <div className={styles.profileIdentity}>
              {showroom.logoUrl ? <img src={showroom.logoUrl} alt={`${showroom.name} logo`} /> : <span aria-hidden="true">{showroom.name.slice(0, 2).toUpperCase()}</span>}
              <div>
                <h1>{website ? <a href={website} target="_blank" rel="noreferrer">{showroom.name}</a> : showroom.name}</h1>
                {bio ? <SellerIntroduction key={bio} bio={bio} /> : null}
              </div>
            </div>
            <div className={styles.publicContactActions}>
              <div className={styles.showroomZoom} data-website-zoom-host={zoomReady ? 'showroom' : undefined} />
              <button type="button" className={styles.publicShare} onClick={() => setSharing(true)} aria-label="Share showroom" aria-haspopup="dialog">
                <ShowroomManageActionIcon name="share" />Share
              </button>
              {showroom.phone ? (
                <a className={styles.publicWhatsappContact} href={whatsappHref(showroom.phone)} target="_blank" rel="noreferrer" aria-label={`Chat with ${showroom.name} on WhatsApp`}>
                  <ShowroomDetailIcon name="whatsapp" />Chat on WhatsApp
                </a>
              ) : null}
            </div>
          </div>
          {location || showroom.phone || showroom.email ? (
            <div className={styles.publicBusinessDetails} role="group" aria-label="Seller contact details">
              {location ? (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noopener noreferrer">
                  <ShowroomDetailIcon name="location" />
                  <span><small>Location</small><strong>{location}</strong></span>
                </a>
              ) : null}
              {showroom.phone ? (
                <a href={`tel:${showroom.phone}`}>
                  <ShowroomDetailIcon name="phone" />
                  <span><small>Phone</small><strong>{displayPhone(showroom.phone)}</strong></span>
                </a>
              ) : null}
              {showroom.email ? (
                <a href={`mailto:${showroom.email}`}>
                  <ShowroomDetailIcon name="email" />
                  <span><small>Email</small><strong>{showroom.email}</strong></span>
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      {sharing ? <ShowroomShareDialog showroom={showroom} onClose={() => setSharing(false)} /> : null}

      <section className={styles.marketplaceInventory} aria-label="Showroom listings">
        <MarketplaceClient
          initialFilters={{ brand: '', model: '', drive: '', type: '' }}
          initialListings={listings}
          isSignedIn={false}
          accountType="public"
          embeddedMode
          showroomMode
          exposeSellerContact
        />
      </section>

      <footer className={styles.publicFooter}>
        <div className={styles.publicFooterInner}>
          <div className={styles.footerBrand}>Hosted by <img src="/brand/atasset-wordmark.png" alt="atASSET" /></div>
          <div className={styles.valuationPrompt}>
            <div>
              <strong>What’s your machinery worth?</strong>
              <p>Get an estimated market value for your equipment.</p>
            </div>
            <Link href="/valuation">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 14 6-6 4 4 8-9m-5 0h5v5M5 21v-4m6 4v-6m6 6V11" /></svg>
              Value your machinery
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
