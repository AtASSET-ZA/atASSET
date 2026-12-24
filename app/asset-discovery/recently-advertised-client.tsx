"use client";
import { DiscoveryPin, useDiscoveryPins } from "./discovery-pin";
import DiscoveryFilters, { defaults, addParams, Matches, activeCount } from "./discovery-filters";
import { useDiscoveryReturn } from "./use-discovery-return";
import DiscoveryAppDetails, { DiscoveryFacts, DiscoveryLocation, PhotoNotice } from '../../components/DiscoveryAppDetails';
import SettingsDetailIcon from "../../components/SettingsDetailIcon";
import type { readSharedArchive } from "../../lib/recent-marketplace-adverts";
import AssetDetailIcon from "../../components/asset-register/AssetDetailIcon";
import detailStyles from "../../components/DiscoveryDetails.module.css";
import { advertReviewNote, advertTitle, knownDetail } from "../../lib/discovery-display";
import FriendlySelect from "../account/friendly-select";
import manage from "./manage.module.css";
import ListPagination from '../../components/ListPagination';
import RecentAdvertGallery from "../../components/RecentAdvertGallery";
import { useWebsiteStyles } from '../../components/useWebsiteStyles';
import website_mobileStyles from '../../components/website-styles/FieldManagerControls.module.css';

import {
  useEffect,
  useRef,
  useState,
} from "react";
import { workspaceStyles } from "../../components/WorkspacePrimitives";
import documentStyles from "../documents/page.module.css";
import assetStyles from "../asset-register/page.module.css";
import leadStyles from "../leads/page.module.css";
import native_mobileStyles from "../../components/manager/mobile.module.css";
import styles from "./page.module.css";

type RecentAdvertStatus = "available" | "sold" | "ended";

type RecentAdvert = {
  pinned?: boolean;
  id: string;
  sourceAssetId: string | null;
  title: string;
  brand: string;
  model: string;
  year: string;
  usage: string;
  condition: string;
  type: string;
  province: string;
  area: string;
  description: string;
  advertiserName: string;
  advertiserType: "business" | "private";
  status: RecentAdvertStatus;
  statusLabel: "Available" | "Sold" | "Advert ended";
  publishedAtIso: string;
  priceExVat: number | null;
  imageUrl: string;
  imageUrls?: string[];
  marketplaceHref: string | null;
  contactEligible: boolean;
};

type ContactAccess = "allowed" | "sign_in_required" | "not_eligible";

type RecentAdvertViewerAccess = {
  authenticated: boolean;
  canContact: boolean;
  identityVisible: boolean;
  reason:
    | "allowed"
    | "sign_in_required"
    | "account_not_eligible"
    | "discovery_permission_required";
};

type FilterOption = {
  value: string;
  label: string;
  count: number;
};


type RecentAdvertSummary = {
  totalAdverts: number;
  years: number[];
  allCount: number;
  activeCount: number;
  historicalCount: number;
};

type RecentAdvertPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

type RecentAdvertResponse = {
  ok: boolean;
  adverts?: RecentAdvert[];
  typeOptions?: FilterOption[];
  provinceOptions?: FilterOption[];
  summary?: RecentAdvertSummary;
  pagination?: RecentAdvertPagination;
  canContactAdvertisers?: boolean;
  access?: RecentAdvertViewerAccess;
  error?: string;
};

type SourcingRequest = {
  id: string;
  marketplaceListingId: string;
  title: string;
  advertiserName: string;
  status: "pending" | "viewed";
  alreadyRequested: boolean;
  createdAtIso: string;
};

type SourcingRequestResponse = {
  ok: boolean;
  request?: SourcingRequest;
  error?: string;
};

type IconProps = { className?: string };

const EMPTY_SUMMARY: RecentAdvertSummary = {
  totalAdverts: 0,
  years: [], allCount: 0, activeCount: 0, historicalCount: 0,
};

const EMPTY_PAGINATION: RecentAdvertPagination = {
  page: 1,
  pageSize: 10,
  totalItems: 0,
  totalPages: 1,
  rangeStart: 0,
  rangeEnd: 0,
  hasPreviousPage: false,
  hasNextPage: false,
};

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All advert statuses" },
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold" },
  { value: "ended", label: "Advert ended" },
];

function SearchIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function CloseIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6.5 6.5 11 11m0-11-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function dateLabel(value: string): string {
  const date = advertDate(value);
  return date ? `Advertised ${date}` : "Date not available";
}

function advertDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(date);
}

function fullDateLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not available";
  return new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(date);
}

function formatPrice(value: number | null): string {
  if (!value || !Number.isFinite(value)) return "";
  return `R ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;
}

function conditionLabel(value: string): string {
  const label = clean(value);
  return label ? label[0].toUpperCase() + label.slice(1) : "";
}

function advertMeta(advert: RecentAdvert): string {
  return [knownDetail(advert.year), knownDetail(advert.usage), conditionLabel(knownDetail(advert.condition))]
    .filter(Boolean)
    .join(" · ");
}

export default function RecentlyAdvertisedClient({
  compactAppMode = false,
}: {
  compactAppMode?: boolean;
}) {
  const mobileStyles = useWebsiteStyles(native_mobileStyles, website_mobileStyles);

  const [adverts, setAdverts] = useState<RecentAdvert[]>([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const pins = useDiscoveryPins("adverts", pinned => {
    if (pinned) setCurrentPage(1);
    setRetry(n => n + 1);
  });
  const pinRefresh = pins.refreshing;
  const [criteria,setCriteria]=useState(defaults);
  const [types,setTypes]=useState<FilterOption[]>([]);
  const [provinces,setProvinces]=useState<FilterOption[]>([]);
  const [status, setStatus] = useState("all");
  const [period, setPeriod] = useState("all");
  function filterStatus(value: string) {
    setStatus(value);
    setCurrentPage(1);
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contactAccess, setContactAccess] = useState<ContactAccess>("sign_in_required");
  const [advertiserIdentityVisible, setAdvertiserIdentityVisible] = useState(false);
  const [archive, setArchive] = useState<Awaited<ReturnType<typeof readSharedArchive>>>(null);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [archiveAttempt, retryArchive] = useState(0);
  const [archiveFailed, setArchiveFailed] = useState(false);
  const [expandedAdvertId, setExpandedAdvertId] = useState<string | null>(null);
  const [sourcingLoadingId, setSourcingLoadingId] = useState<string | null>(null);
  const [sentRequests, setSentRequests] = useState<Record<string, SourcingRequest>>({});
  const [sourcingError, setSourcingError] = useState<{ advertId: string; message: string } | null>(null);
  const sourcingRequestRef = useRef(0);
  const [retry, setRetry] = useState(0);
  const ready = useDiscoveryReturn("adverts", { ...criteria, search, currentPage, status, period }, saved => {
    setSearchInput(saved.search);
    setSearch(saved.search);
    const { type,province,condition,minYear,maxYear,minPrice,maxPrice,pinned } = saved;
    setCriteria({...defaults,type,province,condition,minYear,maxYear,minPrice,maxPrice,pinned});
    setStatus(saved.status);
    setPeriod(saved.period);
    setCurrentPage(saved.currentPage);
  }, loading);
  function clearFilters() {
    setCriteria(defaults);
    setSearchInput("");
    setSearch("");
    setPeriod("all");
    filterStatus("all");
  }
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setArchive(null);
        setExpandedAdvertId(null);
        setRetry(value => value + 1);
      }
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  useEffect(() => {
    if (searchInput.trim() === search) return;
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setCurrentPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, search]);

  useEffect(() => {
    if (!ready) return;
    let mounted = true;
    const params = new URLSearchParams({
      page: String(currentPage),
      pageSize: "10",
    });
    addParams(params,criteria);
    if (status !== "all") params.set("status", status);
    if (period !== "all") params.set("period", period);
    if (search) params.set("search", search);

    async function loadAdverts() {
      try {
        if (!pinRefresh.current) setLoading(true);
        pinRefresh.current = false;
        setError(null);
        const response = await fetch(
          `/api/asset-discovery/recently-advertised?${params.toString()}`,
          { credentials: "include", cache: "no-store" },
        );
        const payload = (await response.json()) as RecentAdvertResponse;
        if (!response.ok || !payload.ok) {
          throw new Error(payload.error || "Failed to load advertised assets.");
        }
        if (!mounted) return;
        const nextAdverts = Array.isArray(payload.adverts) ? payload.adverts : [];
        // A user can open a matching card during the search debounce.
        setExpandedAdvertId(id => nextAdverts.some(advert => advert.id === id) ? id : null);
        // Refresh consent with the results before showing archived details again.
        setArchive(null);
        setArchiveLoaded(false);
        setArchiveFailed(false);
        setAdverts(nextAdverts);
        setTypes(payload.typeOptions ?? []);
        setProvinces(payload.provinceOptions ?? []);
        setSummary(payload.summary ?? EMPTY_SUMMARY);
        setPagination(payload.pagination ?? EMPTY_PAGINATION);
        setContactAccess(
          payload.access
            ? payload.access.reason === "allowed" && payload.access.canContact
              ? "allowed"
              : payload.access.reason === "sign_in_required"
                ? "sign_in_required"
                : "not_eligible"
            : payload.canContactAdvertisers
              ? "allowed"
              : "sign_in_required",
        );
        setAdvertiserIdentityVisible(
          payload.access?.identityVisible ?? Boolean(payload.canContactAdvertisers),
        );
        if (payload.pagination && payload.pagination.page !== currentPage) {
          setCurrentPage(payload.pagination.page);
        }
      } catch (cause) {
        if (!mounted) return;
        setExpandedAdvertId(null);
        setAdverts([]);
        setSummary(EMPTY_SUMMARY);
        setPagination(EMPTY_PAGINATION);
        setContactAccess("sign_in_required");
        setAdvertiserIdentityVisible(false);
        setError(cause instanceof Error ? cause.message : "Failed to load advertised assets.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadAdverts();
    return () => {
      mounted = false;
    };
  }, [currentPage, criteria, status, period, search, ready, retry]);

  async function sendSourcingRequest(advert: RecentAdvert) {
    if (!advert.contactEligible || contactAccess !== "allowed") return;

    const requestId = sourcingRequestRef.current + 1;
    sourcingRequestRef.current = requestId;
    try {
      setSourcingLoadingId(advert.id);
      setSourcingError(null);
      const response = await fetch("/api/asset-discovery/recently-advertised", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId: advert.id }),
      });
      const payload = (await response.json()) as SourcingRequestResponse;
      if (!response.ok || !payload.ok || !payload.request) {
        throw new Error(payload.error || "Failed to send the contact request.");
      }
      if (sourcingRequestRef.current !== requestId) return;
      const sent = payload.request;
      setSentRequests(current => ({ ...current, [advert.id]: sent }));
    } catch (cause) {
      if (sourcingRequestRef.current !== requestId) return;
      setSourcingError({ advertId: advert.id, message: cause instanceof Error ? cause.message : "Failed to send the contact request." });
    } finally {
      if (sourcingRequestRef.current === requestId) setSourcingLoadingId(null);
    }
  }

  function renderStatus(advert: RecentAdvert, inList = false) {
    const active = advert.status === "available";
    if (!inList) return <span className={detailStyles.badge}>{active ? "Available when advertised" : advert.statusLabel}</span>;
    return (
      <span className={styles.advertState} data-active={active} data-state={advert.status}>
        {active ? <i aria-hidden="true" /> : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 9h18v11H3zM2 9l3-6h14l3 6M9 13h6" />
          </svg>
        )}
        {active ? "Active" : advert.status === "sold" ? "Sold" : "Ended"}
      </span>
    );
  }

  function advertiserLabel(advert: RecentAdvert): string {
    return advertiserIdentityVisible
      ? clean(advert.advertiserName) || "Marketplace advertiser"
      : "Marketplace advertiser";
  }

  function renderAdvertContactAction(advert: RecentAdvert, contactNoteId?: string) {
    if (!advert.contactEligible) return null;

    const requestSent = Boolean(sentRequests[advert.id]);
    const isLiveAdvert = advert.status === "available" && Boolean(advert.marketplaceHref);
    const primaryClassName = detailStyles.primary;

    if (contactAccess === "sign_in_required") {
      return <a href="/auth" className={detailStyles.secondary}>Sign in to contact</a>;
    }
    if (contactAccess !== "allowed") return null;

    if (isLiveAdvert && advert.marketplaceHref) {
      return (
        <a
          href={advert.marketplaceHref}
          className={primaryClassName}
          aria-describedby={contactNoteId}
        >
          Contact advertiser
        </a>
      );
    }

    return (
      <button
        type="button"
        className={requestSent ? detailStyles.secondary : primaryClassName}
        onClick={() => void sendSourcingRequest(advert)}
        disabled={sourcingLoadingId !== null || requestSent}
        aria-describedby={contactNoteId}
      >
        {requestSent
          ? "Request sent"
          : sourcingLoadingId === advert.id
            ? "Sending…"
            : "Contact advertiser"}
      </button>
    );
  }

  const selectedAdvert = adverts.find(advert => advert.id === expandedAdvertId);
  useEffect(() => {
    if (!selectedAdvert || selectedAdvert.status === "available" || !advertiserIdentityVisible || contactAccess !== "allowed") return;
    const controller = new AbortController();
    setArchiveFailed(false);
    const params = new URLSearchParams({ archiveId: selectedAdvert.id });
    fetch(`/api/asset-discovery/recently-advertised?${params}`, {
      cache: "no-store", credentials: "include", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) {
        setArchive(data.archive ?? null);
        setArchiveLoaded(true);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setArchiveFailed(true);
    });
    return () => controller.abort();
  }, [selectedAdvert, advertiserIdentityVisible, contactAccess, archiveAttempt]);

  function renderExpanded(advert: RecentAdvert) {
    const archived = advert.status !== "available";
    const isLiveAdvert = !archived && Boolean(advert.marketplaceHref);
    const canContactAdvert = advert.contactEligible && contactAccess === "allowed";
    const contactNoteId = `recent-advert-contact-note-${advert.id}`;
    const location = advertiserIdentityVisible
      ? [clean(advert.area), clean(advert.area).toLowerCase().includes(clean(advert.province).toLowerCase()) ? "" : clean(advert.province)]
          .filter(Boolean)
          .join(", ") || "Location not saved"
      : clean(advert.province) || "Location hidden";
    const title = advertTitle(advert);
    const review = advertReviewNote(title, advert.description);
    const type = knownDetail(advert.type);
    const facts = <DiscoveryFacts facts={[["Year", knownDetail(advert.year)], ["Usage", knownDetail(advert.usage)], ["Condition", conditionLabel(knownDetail(advert.condition))]]} />;
    const hasPhotos = archived ? Boolean(archive?.imageUrls.length) : Boolean(advert.imageUrls?.length || advert.imageUrl);
    const direct = archived && (archive?.phone || archive?.email);
    const message = encodeURIComponent(`Hi, I saw your historical advert for ${title} on atASSET. Do you have similar equipment available?`);
    const price = formatPrice(advert.priceExVat);
    const sent = sentRequests[advert.id];
    const contactNote = advert.contactEligible && !canContactAdvert
      ? contactAccess === "sign_in_required" ? "Contact details remain private until you sign in." : "Contact details are private for this account."
      : advert.contactEligible && !isLiveAdvert && !sent
        ? `Your saved Marketplace phone or email is shared with ${advertiserLabel(advert)} only after you send a request.`
        : "";
    return (
      <DiscoveryAppDetails id={`recent-advert-${advert.id}`} title={title}
        status={archived ? <span className={detailStyles.archiveStatus}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 9h18v11H3zM2 9l3-6h14l3 6M9 13h6" />
          </svg>
          {advert.statusLabel}
        </span> : isLiveAdvert && <span className={detailStyles.liveStatus}>Live advert</span>}
        subtitle={<DiscoveryLocation type={type} location={location} />}
        onClose={() => { setExpandedAdvertId(null); setArchive(null); }}>
        <div className={`${detailStyles.assetBody} ${detailStyles.advertBody}`} data-has-photos={hasPhotos} data-archived={archived || undefined}>
          <section className={detailStyles.advertOffer} aria-label="Advert information">
            <div className={detailStyles.offerHeading}>
              {price && <div>
                {archived && <span className={detailStyles.archiveLabel}>Advertised price</span>}
                <strong className={detailStyles.price}>{price} <small>excl. VAT</small></strong>
              </div>}
              {archived && !price && <span className={detailStyles.archiveLabel}>Price unavailable</span>}
              {!archived && !isLiveAdvert && renderStatus(advert)}
            </div>
            {!archived && facts}
            {archived ? <dl className={detailStyles.archiveByline}>
              {advert.publishedAtIso && <div>
                <dt><AssetDetailIcon kind="year" />Advertised on</dt>
                <dd><time dateTime={advert.publishedAtIso}>{fullDateLabel(advert.publishedAtIso)}</time></dd>
              </div>}
              {advertiserIdentityVisible && <div>
                <dt><SettingsDetailIcon name="business" />Advertiser</dt>
                <dd>{advertiserLabel(advert)}</dd>
              </div>}
              {archive?.phone && <div>
                <dt><SettingsDetailIcon name="phone" />Phone</dt>
                <dd><a href={`tel:+${archive.number}`}>{archive.phone}</a></dd>
              </div>}
              {archive?.email && <div>
                <dt><SettingsDetailIcon name="email" />Email</dt>
                <dd><a href={`mailto:${archive.email}`}>{archive.email}</a></dd>
              </div>}
            </dl> : <div className={detailStyles.advertByline}>
              {advertiserIdentityVisible && <div>
                <span><AssetDetailIcon kind="sharedBy" />Seller</span>
                <strong>{advertiserLabel(advert)}</strong>
              </div>}
              <div>
                <span><AssetDetailIcon kind="year" />Advertised</span>
                <strong><time dateTime={advert.publishedAtIso} aria-label={dateLabel(advert.publishedAtIso)}>
                  {advertDate(advert.publishedAtIso) || "Date not available"}
                </time></strong>
              </div>
            </div>}
            {archived && advertiserIdentityVisible && contactAccess === "allowed" && !archiveLoaded && !archiveFailed &&
              <p role="status" className={detailStyles.contactNote}>Checking shared photos and contact details…</p>}
            {archived && archiveLoaded && !hasPhotos && !direct && (
              <p className={detailStyles.contactNote}>Original photos and contact details are unavailable for this advert.</p>
            )}
            {archived && archiveFailed && <p role="status" className={detailStyles.contactNote}>Couldn’t load shared photos and contact details. <button type="button" className={styles.resetResults} onClick={()=>retryArchive(n=>n+1)}>Retry</button></p>}
            {direct && <p className={detailStyles.contactNote}>Ask the advertiser about similar equipment.</p>}
            {!direct && contactNote && <p className={detailStyles.contactNote} id={contactNoteId}>{contactNote}</p>}
            <div className={detailStyles.actions}>
              {isLiveAdvert && !canContactAdvert && advert.marketplaceHref &&
                <a href={advert.marketplaceHref} className={detailStyles.primary}>
                  View Marketplace listing
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M14 3h7v7m0-7L10 14m0-10H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5" />
                  </svg>
                </a>}
              {direct && archive?.number && <a href={`https://wa.me/${archive.number}?text=${message}`}
                target="_blank" rel="noopener noreferrer" className={detailStyles.primary}>
                <img src="/brand/whatsapp.png" width="24" height="24" alt="" /> WhatsApp advertiser
              </a>}
              {!direct && renderAdvertContactAction(advert, contactNote ? contactNoteId : undefined)}
            </div>
            {sent && <div className={detailStyles.section} role="status">
              <strong>{sent.alreadyRequested ? "Your request is open" : "Contact request sent"}</strong>
              <p>{sent.advertiserName} can reply using your shared contact details. Their private contact details remain hidden.</p>
              {sent.alreadyRequested && <span className={detailStyles.caption}>Originally sent {fullDateLabel(sent.createdAtIso)}</span>}
              <a href="/account">Review contact details</a>
            </div>}
            {sourcingError?.advertId === advert.id && <p role="alert">{sourcingError.message}</p>}
          </section>
          {(!archived || hasPhotos) && <div className={detailStyles.advertMedia}>
            {hasPhotos ? <RecentAdvertGallery overlayControls assetDetails compact={compactAppMode} id={advert.id} title={title}
              urls={archived ? archive?.imageUrls ?? [] : advert.imageUrls?.length ? advert.imageUrls : advert.imageUrl ? [advert.imageUrl] : []} /> : <PhotoNotice />}
          </div>}
          <div className={detailStyles.advertDetails}>
            {archived && facts}
            {advert.description && <section className={detailStyles.section}>
              <h3>Advert description</h3>
              <p className={detailStyles.description}>{advert.description}</p>
              {review && <p className={detailStyles.recordNote}>{review}</p>}
            </section>}
          </div>
        </div>
      </DiscoveryAppDetails>
    );
  }

  function openAdvert(id: string) {
    setSourcingError(null);
    setArchive(null);
    setArchiveLoaded(false);
    setArchiveFailed(false);
    setExpandedAdvertId(id);
  }

  function renderAdvertCard(advert: RecentAdvert) {
    const isExpanded = expandedAdvertId === advert.id;
    const fullTitle = advertTitle(advert);
    const year = knownDetail(advert.year);
    const title = year && fullTitle.startsWith(year + " ") ? fullTitle.slice(year.length + 1) : fullTitle;
    const price = formatPrice(advert.priceExVat);

    const openControl = (
      <span className={styles.pinActions}>
        <DiscoveryPin pins={pins} item={advert} title={title} />
        <button
          type="button"
          className={documentStyles.disclosureAction}
          onClick={() => openAdvert(advert.id)}
          aria-haspopup="dialog"
          aria-expanded={isExpanded}
          aria-controls={`recent-advert-${advert.id}`}
          aria-label={`Open ${title} advert details`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          Open
        </button>
      </span>
    );

    return (
      <article
        key={advert.id}
          data-discovery-card
          data-pinned={advert.pinned}
          tabIndex={0}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [role="dialog"], [data-website-overlay], [id^="recent-advert-"]')) return;
            openAdvert(advert.id);
          }}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              openAdvert(advert.id);
            }
          }}
        className={`${styles.browseGrid} ${styles.browseRow} ${styles.resultCard} ${styles.advertGrid}`}
      >
        <div>
          {compactAppMode ? <h2>{title}</h2> : <h3>{title}</h3>}
          <p>{[advertMeta(advert), knownDetail(advert.province)].filter(Boolean).join(" · ")}</p>
        </div>
        <div className={styles.askingPrice}>
          <strong>{price || "—"}</strong>
          {price && <p>excl. VAT</p>}
        </div>
        <div>
          <strong><time dateTime={advert.publishedAtIso}>{advertDate(advert.publishedAtIso) || "—"}</time></strong>
          {advertiserIdentityVisible && <p>{advertiserLabel(advert)}</p>}
        </div>
        {renderStatus(advert, true)}
        {openControl}
      </article>
    );
  }

  const cards = [
    { value: "all", label: "All adverts", count: summary.allCount, caption: "Matching your search", tone: leadStyles.leadOwnerSummaryCardNew },
    { value: "available", label: "Active adverts", count: summary.activeCount, caption: "Currently on Marketplace", tone: leadStyles.leadOwnerSummaryCardOpen },
    { value: "historical", label: "Historical adverts", count: summary.historicalCount, caption: "No longer listed", tone: leadStyles.leadOwnerSummaryCardDone },
  ];
  const years = new Set(summary.years ?? []);
  if (/^20[0-9]{2}$/.test(period)) years.add(Number(period));
  const applied={...criteria,status,period};
  const statuses=[...cards.map(({value, label}) => ({value, label})), ...STATUS_OPTIONS.filter(option => ["sold", "ended"].includes(option.value))];
  const dates=[
              { value: "all", label: "All dates" },
              ...["7", "30", "90", "365"].map(days => ({value: days, label: `Last ${days} days`})),
              ...Array.from(years, year => ({value: String(year), label: String(year)})),
            ];
  return (
    <div className={styles.recentAdvertSurface}>
      <section aria-label="Advert status filters"
        className={compactAppMode ? `${manage.metrics} ${styles.advertMetrics}` : `${assetStyles.summaryRow} ${assetStyles.heroSummaryRow} ${leadStyles.leadSummaryRow} ${manage.cards} ${styles.recentAdvertSummary}`}>
        {cards.map(card => (
          <button type="button" key={card.value} aria-pressed={status === card.value} onClick={() => filterStatus(card.value)}
            className={compactAppMode ? undefined : `${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${card.tone}`}>
            {compactAppMode ? <>{card.label} <strong>{loading ? "—" : card.count}</strong></> : <>
              <span className={assetStyles.heroSummaryHead}>
                <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>{card.label}</span>
              </span>
              <span className={assetStyles.heroSummaryValueRow}>
                <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>{loading ? "—" : card.count}</strong>
              </span>
              <span className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
                <small className={leadStyles.leadOwnerSummaryText}>{card.caption}</small>
              </span>
            </>}
          </button>
        ))}
      </section>

      <section
        className={`${assetStyles.toolbar} ${workspaceStyles.controlsRow} ${leadStyles.leadSearchToolbar} ${styles.parityToolbar} ${styles.advertToolbar} ${manage.controlBar}`}
        aria-label="Search advertised assets"
      >
        <label className={`${assetStyles.searchWrap} ${workspaceStyles.searchField}`}>
          <SearchIcon className={assetStyles.searchIcon} />
          <input
            className={assetStyles.searchInput}
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={compactAppMode ? "Search adverts" : "Search by asset, model, advertiser or province"}
            aria-label="Search advertised assets"
          />
          {searchInput ? (
            <button type="button" className={assetStyles.clearSearchButton} onClick={() => setSearchInput("")} aria-label="Clear advert search">
              <CloseIcon className={assetStyles.buttonIcon} />
            </button>
          ) : null}
        </label>

        <div className={styles.advertChoice}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
          </svg>
          <FriendlySelect className={manage.toolbarSelect} appearance="owner" label="Advert status"
            value={status} onChange={filterStatus} options={statuses} />
        </div>
        <div className={styles.advertChoice}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 11h18"/>
          </svg>
          <FriendlySelect className={manage.toolbarSelect} appearance="owner" label="Date advertised"
            value={period} onChange={value => { setPeriod(value); setCurrentPage(1); }}
            options={dates} />
        </div>
        <DiscoveryFilters value={applied} types={types} provinces={provinces} personal={advertiserIdentityVisible}
          dates={dates} statuses={statuses} apply={next=>{
            setCriteria({...next,status:"all",period:"all"});
            setPeriod(next.period);
            filterStatus(next.status);
          }}/>
        <a href="/marketplace/browse" className={styles.viewMarketplace}>
          View Marketplace
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M14 3h7v7m0-7L10 14m0-10H4v16h16v-6"/>
          </svg>
        </a>
      </section>

      <Matches count={pagination.totalItems} filters={applied} loading={loading} search={search} clear={clearFilters}/>
      {pins.error && <div className={styles.errorPanel} role="alert">{pins.error}</div>}
      {error ? <div className={styles.errorPanel} role="alert">{error} <button type="button" className={styles.resetResults} onClick={() => setRetry(n => n + 1)}>Retry</button></div> : null}

      {!loading && !error ? (
        compactAppMode ? (
          <div
            className={`${mobileStyles.overviewSectionHeading} ${styles.discoverySectionHeading}`}
            role="status"
            aria-live="polite"
            aria-label={`Showing ${pagination.rangeStart} to ${pagination.rangeEnd} of ${pagination.totalItems} advertised assets. Page ${pagination.page} of ${pagination.totalPages}.`}
          >
            <h2>Advertised assets</h2>
            <span aria-label={`${pagination.totalItems} advertised assets`}>{pagination.totalItems}</span>
          </div>
        ) : (
          <div className={`${styles.browseGrid} ${styles.browseHead} ${styles.advertGrid}`}>
            <span>Asset</span><span>Asking price</span><span>Advertised</span><span>Status</span>
          </div>
        )
      ) : null}

      <section
        className={compactAppMode ? `${mobileStyles.overviewList} ${styles.cardStack}` : leadStyles.leadStack}
        aria-label="Advertised assets"
        aria-busy={loading}
      >
        {loading ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`} role="status" aria-live="polite">Loading advertised assets...</div>
        ) : !error && adverts.length ? (
          adverts.map(renderAdvertCard)
        ) : !error ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`} role="status">
            {search || activeCount(applied) ? <>
              {search
                ? "No adverts match your search. Try fewer words or clear the filters."
                : period !== "all"
                  ? "No matching adverts in this period. Try a wider date range."
                  : "No adverts with this status. Choose All adverts to see other listings."}
              <button type="button" className={styles.resetResults} onClick={clearFilters}>Clear filters</button>
            </> : "No adverts are available yet."}
          </div>
        ) : null}
      </section>

      {!loading && !error && pagination.totalItems > 0 ? (
        <ListPagination label="Advertised assets pagination" page={pagination.page} pageCount={pagination.totalPages}
          onPageChange={setCurrentPage} disabled={loading}
          summary={<>Showing {pagination.rangeStart}–{pagination.rangeEnd} of {pagination.totalItems}</>} />
      ) : null}

      {selectedAdvert && renderExpanded(selectedAdvert)}
    </div>
  );
}

