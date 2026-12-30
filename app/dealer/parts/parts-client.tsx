"use client";
import PartsStep from "../../../components/PartsStep";
import { StepFeedback, FlowFeedback } from '../../../components/asset-register/useAssetFlowTransition';
import pulse from '../../../components/asset-register/RegisterFieldPulse.module.css';
import AtAssetSelect from '../../../components/AdminSelect';
import ExportFormatCards from '../../../components/ExportFormatCards';
import WholeRowGrid from '../../../components/WholeRowGrid';
import PricingVatToggle from '../../../components/PricingVatToggle';
import { PageHelpHeading } from '../../../components/PageHelp';

import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "../../../components/WebsitePortal";
import ShareModalCloseButton from "../../../components/asset-register/ShareModalCloseButton";
import { useLeadDialog } from "../../../components/leads/useLeadDialog";
import {
  WorkspaceTitlePanel,
  workspaceStyles,
} from "../../../components/WorkspacePrimitives";

import type { PartDetailField } from "../../../lib/parts-network-csv";
import { entryLabel, listError, ListTypeContext, type ListType } from '../../../components/ListTypeContext';
import PartsImportForm from "../../../components/PartsImportForm";
import ListPagination, { type ListPageSize } from "../../../components/ListPagination";
import PartsShareFlow from "../../../components/PartsShareFlow";
import PartsChoice from "../../../components/PartsChoice";
import { EmptyStockList, StockHeadings } from '../../../components/PartsStockControls';
import StocklistSearch from '../../../components/StocklistSearch';
import PartsDescription from "../../../components/PartsDescription";
import PartsTableRegion from "../../../components/PartsTableRegion";
import PartsEnquiryDialog from "../../../components/PartsEnquiryDialog";
import PartsEnquireButton from "../../../components/PartsEnquireButton";
import PartsListOwner from "../../../components/PartsListOwner";
import PartsInbox from "../../../components/PartsInbox";
import WorkspaceViewSwitch from "../../../components/WorkspaceViewSwitch";
import PartEditDialog from "../../../components/PartEditDialog";

import styles from "./parts.module.css";
import reportStyles from "../../../components/ReportDownload.module.css";
import { appRealmForPath } from "../../../lib/app-realm";
type Network = {
  list_type?: ListType;
  owner_business_name?: string;
  owner_town?: string;
  owner_vat_included?: boolean;
  owner_uploaded_at?: string;
  owned: boolean;
  list_mode: boolean;
  part_count: number;
  stock_visible: boolean;
  business_count: number | null;
  link_count: number | null;
  last_updated: string;
  id: string;
  name: string;
  status: string;
  role: string;
  revision: number;
  visible: boolean;
  business_name: string;
  town: string;
  phone: string;
  email: string;
  vat_included: boolean;
};
type Row = {
  has_photo?:boolean;
  details?: Record<string,string>;
  dealer_id: string;
  part_number: string;
  quantity: number;
  price: string | null;
  brand?: string;
  description?: string;
  business_name: string;
  town: string;
  phone: string;
  email: string;
  vat_included: boolean;
  uploaded_at: string;
};
type Member = Network & { dealer_id: string; last_viewed_at?: string };
type Invite = {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  consumed_at: string | null;
  revoked_at: string | null;
};
const date = (s: string) =>
  s
    ? new Date(s).toLocaleDateString("en-ZA", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "No entries yet";
async function api(body?: Record<string, unknown>, query = "", signal?: AbortSignal) {
  const url = new URL("/api/parts-network" + query, window.location.origin);
  const membership = new URLSearchParams(window.location.search).get("desktopMembershipId");
  if (membership) url.searchParams.set("desktopMembershipId",membership);
  const r = await fetch(url, {
    signal,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(Array.isArray(body?.photos) && body.photos.length ? {"x-parts-photos":"1"} : {}),
      "x-aim4price-client-realm": window.location.pathname.startsWith(
        "/dealer/",
      )
        ? "dealer"
        : "website",
    },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Please try again.");
  return d;
}
function Icon({
  kind,
}: {
  kind:
    | "back"
    | "message"
    | "link"
    | "building"
    | "tag"
    | "search"
    | "upload"
    | "users"
    | "mail"
    | "phone"
    | "table"
    | "list"
    | "share"
    | "manage"
    | "stock"
    | "plus"
    | "folder"
    | "open"
    | "edit"
    | "delete"
    | "download"
    | "eye";
}) {
  const paths = {
    stock: "M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
    table: "M3 4h18v16H3z M3 9h18 M3 14h18 M9 4v16",
    download: "M12 3v13 M7 11l5 5 5-5 M3 17v4h18v-4",
    back: "M19 12H5 M11 6l-6 6 6 6",
    message: "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z",
    link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
    building: "M3 21V7l9-4 9 4v14 M1 21h22 M7 21V11h10v10 M8 7h8",
    share:
      "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M9 10l6-4 M9 14l6 4",
    manage:
      "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    folder: "M3 19a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v2M3 19h16l3-9H6Z",
    open: "M8 10l4 4 4-4",
    edit: "M4 20l1-5L16 4l4 4L9 19Z M14 6l4 4",
    delete: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    plus: "M12 4v16 M4 12h16",
    tag: "M3 4v8l9 9 9-9-9-9H4a1 1 0 0 0-1 1Z M8 8h.1",
    search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
    upload: "M12 16V3 M7 8l5-5 5 5 M3 15v6h18v-6",
    users:
      "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M22 21v-2a4 4 0 0 0-3-4",
    mail: "M3 5h18v14H3Z M3 5l9 7 9-7",
    phone: "M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4c-9 3-20-8-16-16Z",
    list: "M8 6h13 M8 12h13 M8 18h13 M3 6h1 M3 12h1 M3 18h1",
  };
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
function Modal({
  title,
  onClose,
  busy,
  subtitle,
  manage = false,
  entry = false,
  edit = false,
  enquiry = false,
  destructive = false,
  download = false,
  access = false,
  sharing = false,
  progress,
  fileStep,
  children,
}: {
  title: string;
  subtitle?: string;
  manage?: boolean;
  entry?: boolean;
  edit?: boolean;
  enquiry?: boolean;
  destructive?: boolean;
  download?: boolean;
  access?: boolean;
  sharing?: boolean;
  fileStep?: number;
  progress?: { value: number; label: string };
  onClose: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const ref = useLeadDialog(onClose, busy);
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
    };
  }, []);
  return createPortal(
    <div className={styles.backdrop} data-website-overlay>
      <section
        ref={ref}
        className={`${styles.modal} ${manage ? styles.manageModal : ""} ${entry ? styles.entryModal : ""} ${edit ? styles.partEditorModal+" "+styles.sharedPartEditor : ""} ${enquiry ? styles.enquiryModal : ""} ${destructive ? styles.deleteModal : ""} ${download ? reportStyles.dialog : ""} ${access ? styles.accessModal : ""} ${sharing ? styles.partsShareModal : ""}`}
        data-download-dialog={download ? "true" : undefined}
        role="dialog"
        aria-describedby={destructive ? "delete-parts-copy" : undefined}
        aria-modal="true"
        aria-label={title}
      >
        {!download && <div className={styles.closeWrap}>
          <ShareModalCloseButton onClick={onClose} disabled={busy} />
        </div>}
        {!edit && <header className={styles.dialogHeader} data-download-header={download ? "true" : undefined}>
          {download ? <div><h2>{title}</h2></div> : <h2>{title}</h2>}
          {download && <ShareModalCloseButton onClick={onClose} disabled={busy} />}
          {fileStep ? <PartsStep step={fileStep} total={3} label={subtitle || title}/> : subtitle && <p>{subtitle}</p>}
          {progress && <div className={styles.partsProgress} role="progressbar" aria-label="List workflow" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.value} aria-valuetext={progress.label}>
            <span key={progress.label} style={{width: `${progress.value}%`}} />
          </div>}
        </header>}
        {children}
      </section>
    </div>,
    document.body,
  );
}
export default function PartsClient({
  draftScope,
  website = false,
  listId = "",
}: {
  draftScope?: string;
  website?: boolean;
  listId?: string;
}) {
  const [networks, setNetworks] = useState<Network[]>([]),
    [network, setNetwork] = useState(listId),
    [staff, setStaff] = useState(true),
    [desktop, setDesktop] = useState(false),
    [contribute, setContribute] = useState(false);
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState<ListPageSize>(6);
  const [partsPageSize, setPartsPageSize] = useState<20 | 40 | 60 | "all">(20);
  const [detailFields,setDetailFields] = useState<PartDetailField[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [view, setView] = useState("search"),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(0),
    [members, setMembers] = useState<Member[]>([]),
    [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [refresh, setRefresh] = useState(0);
  const [hasBrands, setHasBrands] = useState(false);
  const [resultsReady, setResultsReady] = useState(false);
  const [reportName, setReportName] = useState("");
  const [modal, setModal] = useState<
      | "download"
      | "access"
      | "upload"
      | "invite"
      | "choose-type"
      | "create"
      | "manage"
      | "delete"
      | "rename"
      | "share"
      | null
    >(null),
    [contact, setContact] = useState<Row | null>(null),
    [confirm, setConfirm] = useState<{
      dealerId: string;
      role: string;
      status: string;
    } | null>(null);
  const [details, setDetails] = useState({
      businessName: "",
      town: "",
      phone: "",
      email: "",
      vatIncluded: false,
    }),
    [inviteEmail, setInviteEmail] = useState(""),
    [inviteRole, setInviteRole] = useState("viewer"),
    [channel, setChannel] = useState("direct"),
    [listSearch, setListSearch] = useState(""),
    [opened, setOpened] = useState(Boolean(listId)),
    [inviteUrl, setInviteUrl] = useState(""),
    [name, setName] = useState("");
  const [recipients, setRecipients] = useState<{email:string;business_name:string;town_city:string;account_type?:string;can_contribute?:boolean}[]>([]);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  useEffect(()=>{
    if(modal!== 'invite' || channel!== 'direct' || !network) return;
    let cancelled=false; setRecipientsLoading(true); setRecipients([]);
    const timer=setTimeout(()=>{void api(undefined,`?view=recipients&network=${encodeURIComponent(network)}&search=${encodeURIComponent(recipientSearch)}`).then(d=>{if(!cancelled)setRecipients(d.recipients||[]);}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setRecipientsLoading(false);});},250);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[modal,channel,network,recipientSearch]);
  const [rowRevision, setRowRevision] = useState<number | null>(null);
  const [importStage, setImportStage] = useState("choose");
  const [editStep, setEditStep] = useState<"intent" | "add" | "edit" | "picker" | "sheet">("intent");
  const [photo,setPhoto]=useState<{number:string;src:string}|null>(null);
  const [stock, setStock] = useState<{rows: Row[]; revision: number; fields:PartDetailField[]} | null>(null);
  const [partQuery, setPartQuery] = useState("");
  const [fromPicker, setFromPicker] = useState(false);
  const [editingPart, setEditingPart] = useState<{originalPartNumber:string;partNumber:string;quantity:string;price:string;brand:string;description:string;revision:number;priceIncluded:boolean;storedVatIncluded:boolean;details:Record<string,string>;extraFields:PartDetailField[]} | null>(null);
  const [selectedParts, setSelectedParts] = useState<Row[]>([]);
  const [requestedParts, setRequestedParts] = useState<{partNumber:string;quantity:string}[]>([]);
  useEffect(() => { setSelectedParts([]); }, [network, view]);
  function startEnquiry(parts: Row[]) {
    if (desktop) return;
    if (!parts.length) return;
    setContact(parts[0]);
    setRequestedParts(parts.map(r=>({partNumber:r.part_number,quantity:'1'})));
  }
  const basePath = website ? "/parts" : "/dealer/parts";
  function openList(id: string, part?: string, vat?: boolean, own?: boolean) {
    const query = new URLSearchParams(window.location.search);
    if (part) {
      query.set("part", part);
      if (!networks.find(n=>n.id===id)?.list_mode) query.set("view",own ? "mine" : "search");
      query.set("vat", vat ? "incl" : "excl");
      if (listSearch.trim()) query.set("lookup",listSearch.trim());
    }
    window.location.assign(`${basePath}/${encodeURIComponent(id)}${query.size ? "?" + query : ""}`);
  }
  function stocklistsHref() {
    if (typeof window === "undefined") return basePath;
    const query = new URLSearchParams(window.location.search);
    for (const key of ["part","vat","view","list"]) query.delete(key);
    return basePath + (query.size ? "?" + query : "");
  }
  const current = networks.find((n) => n.id === network);
  const isStock = current?.list_type === 'stock';
  const manageEntryLabel = isStock ? "Add or manage stock" : "Add or manage parts";
  const manageEntryHint = isStock ? "Add, import, edit or remove items." : "Add, import, edit or remove parts.";
  const manageLabel = isStock ? "Manage stock" : "Manage parts";
  useEffect(() => {
    if (listId) document.title = isStock ? 'Stocklist | atASSET' : 'Parts list | atASSET';
  }, [listId, isStock]);
  const [listType, setListType] = useState<ListType>('parts');
  const singleDealer = Boolean(current?.list_mode);
  const showBrand = hasBrands || rows.some((row) => row.brand?.trim());
  const dealerName = singleDealer ? current?.owner_business_name || (current?.owned ? current.business_name : "") : "";
  const dealerTown = singleDealer ? current?.owner_town || (current?.owned ? current.town : "") : "";
  const uploadedAt = singleDealer ? current?.owner_uploaded_at || (current?.owned ? current.last_updated : "") : current?.last_updated;
  const [displayVatPreference, setDisplayVatPreference] = useState<boolean | null>(null);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setDisplayVatPreference(listId && query.has("part") ? query.get("vat") === "incl" : null);
  }, [network,listId]);
  const displayVatIncluded = displayVatPreference ?? current?.owner_vat_included ?? current?.vat_included ?? false;
  function displayedPrice(row: Row) {
    const price = Number(row.price);
    return row.vat_included === displayVatIncluded ? price : displayVatIncluded ? price * 1.15 : price / 1.15;
  }
  const active = current?.status === "active";
  const admin =
    contribute && !staff &&
    current?.role === "admin" &&
    (!current.list_mode || current.owned);
  const canUpload =
    contribute &&
    current?.role !== "viewer" &&
    active &&
    (!current?.list_mode || current.owned);
  const emptyList = resultsReady && total === 0 && !search.trim();
  const reportScope = search.trim()
    ? `${resultsReady ? total.toLocaleString() + " " + entryLabel(isStock, total) : isStock ? "Items" : "Parts"} matching “${search.trim()}”`
    : isStock ? "Complete stocklist" : "Complete parts list";
  const filteredLists = networks.filter(n => n.name.toLowerCase().includes(listSearch.trim().toLowerCase()));
  const listPageCount = listPageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredLists.length / listPageSize));
  const visibleListPage = Math.min(listPage, listPageCount);
  const visibleLists = listPageSize === "all" ? filteredLists : filteredLists.slice((visibleListPage - 1) * listPageSize, visibleListPage * listPageSize);
  useEffect(() => { setListPage(1); }, [listSearch]);
  const latest = useRef(0);
  const initialViewSet = useRef(false);
  const loadNetworks = useCallback(async () => {
    const d = await api();
    setNetworks(d.networks);
    if (listId && !initialViewSet.current) {
      initialViewSet.current = true;
      const list = d.networks.find((n: Network) => n.id === listId);
      const params = new URLSearchParams(window.location.search);
      // A legacy multi-seller network can include the owner's stock and other dealers' rows.
      const source = !list?.list_mode && params.has("part") && params.get("view");
      setView(source === "mine" || source === "search" ? source : list?.owned ? "mine" : "search");
    }
    setStaff(d.staff);
    setDesktop(Boolean(d.desktop));
    setContribute(d.canContribute);
    setNetwork((old) =>
      d.networks.some((n: Network) => n.id === old) ? old : "",
    );
    return d;
  }, [listId]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const requested = query.get("list");
    if (listId) setSearch((query.get("part") || "").slice(0,200));
    else setListSearch((query.get("lookup") || "").slice(0,200));
    if (requested && !listId) {
      window.location.replace(`${website ? "/parts" : "/dealer/parts"}/${encodeURIComponent(requested)}`);
      return;
    }
    if (new URLSearchParams(window.location.search).get("view") === "members") setModal("access");
    void loadNetworks()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [loadNetworks, listId, website]);
  useEffect(() => {
    const request = ++latest.current;
    setRows([]);
    setResultsReady(false);
    if (!network || !active || !opened) {
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({network,view,search,page:String(page),pageSize:String(partsPageSize)});
      void api(undefined, "?" + params, controller.signal)
        .then((d) => {
          if (request !== latest.current) return;
          setRows(d.rows || []);
          setHasBrands(Boolean(d.brands?.length));
          setResultsReady(true);
          setDetailFields(d.fields || []);
          setRowRevision(d.member?.revision ?? null);
          setTotal(d.total || 0);
          const lastPage = partsPageSize === "all" ? 0 : Math.max(0, Math.ceil((d.total || 0) / partsPageSize) - 1);
          if (page > lastPage) setPage(lastPage);
          setError("");
        })
        .catch((e) => {
          if (request === latest.current) setError(e.message);
        })
        .finally(() => {
          if (request === latest.current) setLoading(false);
        });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [network, active, view, search, page, partsPageSize, refresh, opened]);
  useEffect(() => {
    if (modal !== "access" || !network || !admin) return;
    let cancelled = false;
    setMembers([]); setInvites([]); setAccessLoading(true);
    void api(undefined, `?network=${encodeURIComponent(network)}&view=members`)
      .then(d => { if (!cancelled) { setMembers(d.members || []); setInvites(d.invites || []); } })
      .catch(e => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setAccessLoading(false); });
    return () => { cancelled = true; };
  }, [modal, network, admin, refresh]);
  function downloadParts(downloadFormat: 'pdf' | 'xlsx') {
    if (busy || !reportName.trim()) return;
    void run(async () => {
      const fileName = reportName.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\.+$/g, "") || (isStock ? "Items" : "Parts");
      const query = new URLSearchParams({network,view:opened ? view : "mine",search,format:downloadFormat,vat:displayVatIncluded ? "incl" : "excl",title:reportName.trim()});
      const membership = new URLSearchParams(window.location.search).get("desktopMembershipId");
      if (membership) query.set("desktopMembershipId", membership);
      const response = await fetch(`/api/parts-network?${query}`, {
        credentials:"same-origin", cache:"no-store", signal:AbortSignal.timeout(90000),
        headers:{"x-aim4price-client-realm":appRealmForPath(window.location.pathname) ?? "website"},
      });
      if (!response.ok) {
        const result = await response.json().catch(()=>null);
        throw new Error(result?.error || 'The report could not be prepared. Please try again.');
      }
      const blob = await response.blob();
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");link.href=url;link.download=fileName+"."+downloadFormat;
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      setModal(null);setNotice((isStock ? "Items download ready." : "Parts download ready."));
    });
  }

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function mutate(body: Record<string, unknown>) {
    await api({ ...body, network });
    await loadNetworks();
    setRefresh((n) => n + 1);
  }
  function startPartEdit(r: Row, revision: number, picker: boolean) {
    setNotice("");
    setError("");
    setFromPicker(picker);
    setModal(null);
    setEditingPart({details:r.details || {},extraFields:picker ? stock?.fields || detailFields : detailFields,originalPartNumber:r.part_number,partNumber:r.part_number,quantity:String(r.quantity),price:r.price === null ? "" : String(Number(r.price) / (r.vat_included ? 1.15 : 1)),priceIncluded:r.vat_included,storedVatIncluded:r.vat_included,brand:r.brand || "",description:r.description || "",revision:revision});
  }
  async function loadStock() {
      const data = await api(undefined, `?network=${encodeURIComponent(network)}&view=mine&download=true`);
      if (!Number.isInteger(data.member?.revision) || !Array.isArray(data.rows) || data.total !== data.rows.length)
        throw new Error((isStock ? "Could not load the complete stocklist. Try again." : "Could not load the complete parts list. Try again."));
      setStock({rows: data.rows, revision: data.member.revision,fields:data.fields || []});
      return data;
  }
  async function openStockEditor(step: "picker" | "sheet") {
    await run(async () => {
      const data = await loadStock();
      setDetails({businessName: data.member.business_name, town: data.member.town, phone: data.member.phone, email: data.member.email, vatIncluded: data.member.vat_included});
      setPartQuery("");
      setEditStep(step);
    });
  }
  const matchingParts = useMemo(() => {
    const query = partQuery.trim().toUpperCase();
    if (!query) return stock?.rows ?? [];
    const key = query.replace(/[.\s-]/g, "");
    const exact: Row[] = [], equivalent: Row[] = [], other: Row[] = [];
    for (const row of stock?.rows ?? []) {
      const number = row.part_number.toUpperCase();
      const compact = number.replace(/[.\s-]/g, "");
      if (number === query) exact.push(row);
      else if (key && compact === key) equivalent.push(row);
      else if ((key && compact.includes(key)) || number.includes(query)
        || row.description?.toUpperCase().includes(query) || row.brand?.toUpperCase().includes(query)) other.push(row);
    }
    return [...exact,...equivalent,...other];
  }, [stock, partQuery]);
  function openUpload(step: "intent" | "add" = "intent") {
    setImportStage("choose");
    setEditStep(step);
    setStock(null);
    setDetails({
      businessName: current?.business_name || "",
      town: current?.town || "",
      phone: current?.phone || "",
      email: current?.email || "",
      vatIncluded: current?.vat_included || false,
    });
    setModal("upload");
    setError("");
  }
  function switchView(next: string) {
    setView(next);
    setPage(0);
    setSearch("");
    setError("");
  }
  function close() {
    if (!busy) {
      if (editingPart) setRefresh(n=>n+1);
      setModal(null);
      setContact(null);
      setEditingPart(null);
      setConfirm(null);
      setError("");
    }
  }
  function openDownload() {
    setReportName(current?.name || (isStock ? "Items" : "Parts"));
    setError("");
    setModal("download");
  }
  const detailActions = (
    <div className={`${styles.actions} ${styles.detailActions} ${styles.registerActions}`} aria-label="Stocklist actions">
      {admin && (
        <button
          className={styles.shareAction}
          data-tooltip="Share this list with another dealer or supplier."
          data-tooltip-style="description"
          onClick={() => {
            setInviteEmail("");
            setInviteUrl("");
            setModal("share");
          }}
        >
          <Icon kind="share" />
          Share
        </button>
      )}
      {canUpload && (
        <button className={styles.addPartsAction} onClick={() => openUpload()} data-tooltip={manageEntryHint} data-tooltip-style="description">
          <Icon kind="upload" />
          {manageEntryLabel}
        </button>
      )}
      {admin && (
        <button
          className={styles.manageAction}
          data-tooltip="Edit the list or manage shared access."
          data-tooltip-style="description"
          onClick={() => {
            setName(current?.name || "");
            setNotice("");
            setModal("manage");
          }}
        >
          <Icon kind="manage" />
          Manage
        </button>
      )}
      <button className={styles.primary} onClick={openDownload}><Icon kind="download" />Download</button>
      {view === "members" && (
        <button
          onClick={() =>
            switchView(current?.owned ? "mine" : "search")
          }
        >
          {isStock ? "View items" : "View parts"}
        </button>
      )}
    </div>
  );
  const feedback = (
    <>
      {error && (
        <p role="alert" className={styles.error}>
          {listError(error, isStock)}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
    </>
  );
  return (
    <ListTypeContext.Provider value={listId || modal ? current?.list_type ?? 'parts' : 'mixed'}>
    <main className={`${styles.page} ${listId ? styles.detailPage : ""}`}>
      <div className={`${workspaceStyles.shell} ${styles.shell}`}>
        {!listId && <WorkspaceTitlePanel title="PARTS & STOCKLISTS" helpTopic="partsStock" className={styles.title} />}
        {!opened && <div className={styles.listToolbar}>
            <div className={styles.search}>
              <Icon kind="search" />
              <input
                aria-label="Search lists"
                aria-description="Search by list name, part number, stock code, description or brand."
                data-tooltip="Find a list or search across all your lists."
                data-tooltip-style="description"
                placeholder="Search lists, part numbers, stock codes, descriptions or brands"
                type="search" maxLength={200}
                value={listSearch}
                onChange={(e) => {
                  setListSearch(e.target.value);
                  const url = new URL(window.location.href);
                  if (url.searchParams.has('lookup')) {
                    url.searchParams.delete('lookup');
                    window.history.replaceState(window.history.state, '', url);
                  }
                }}
              />
            </div>
          {!staff && contribute && !listId && (
            <button
              className={styles.addButton}
              data-tooltip="Create a list to organise and share your parts or stock."
              data-tooltip-style="description"
              onClick={() => {
                setName("");
                setModal("choose-type");
              }}
            >
              <Icon kind="plus" />
              Add list
            </button>
          )}
        </div>}
        {!opened && (
          <>
            {!desktop && <PartsInbox
              showShared={false}
              onAccepted={() => {
                void loadNetworks();
              }}
            />}
            {!!listSearch.trim() && <StocklistSearch search={listSearch.trim()} api={api}
              openList={openList} listCount={filteredLists.length} refresh={refresh}/>}
            {!!filteredLists.length && <>
            <div className={styles.cards} id="matching-stocklists">
              {visibleLists.map((n) => (
                  <article
                    key={n.id}
                    className={styles.card}
                    data-tooltip="Open this list to browse its contents."
                    data-tooltip-style="description"
                    onClick={(e) => {
                      if (
                        (e.target as HTMLElement).closest(
                          "button,a,input,select,textarea",
                        )
                      )
                        return;
                      openList(n.id);
                    }}
                  >
                    <div className={styles.cardHeader}>
                      <div className={styles.cardContent}>
                        <h2>{n.name}</h2>
                        <div className={styles.cardDetails}>
                          <span className={styles.cardKind}>
                            <Icon kind="list" />
                            {n.list_type === "stock" ? (n.owned ? "Your stocklist" : "Shared stocklist") : (n.owned ? "Your parts list" : "Shared parts list")}
                          </span>
                          <span>{n.last_updated ? `Updated ${date(n.last_updated)}` : n.list_type === "stock" ? "No items added" : "No parts added"}</span>
                        </div>
                      </div>
                      <div className={styles.cardCount}>
                        <strong>{(n.part_count || 0).toLocaleString("en-ZA")}</strong>{" "}
                        <span>{n.list_type === "stock" ? (n.part_count === 1 ? "item" : "items") : (n.part_count === 1 ? "part" : "parts")}</span>
                      </div>
                    </div>
                    <div className={styles.cardFooter}>
                      <div className={styles.cardMeta}>
                        {n.status === "active" ? (
                          <>
                            <span data-hidden={!(n.stock_visible ?? n.visible)}>
                              {(n.stock_visible ?? n.visible) ? "Visible" : "Hidden"}
                            </span>
                            {n.business_count != null && (
                              <span><Icon kind="users" />{n.business_count} {n.business_count === 1 ? "business" : "businesses"} {n.stock_visible === false ? "paused" : "with access"}</span>
                            )}
                            {!!n.link_count && (
                              <span><Icon kind="link" />{n.link_count} {n.stock_visible === false ? "paused" : "active"} {n.link_count === 1 ? "link" : "links"}</span>
                            )}
                            {!n.owned && n.owner_business_name && <span><Icon kind="building" />{n.owner_business_name}</span>}
                          </>
                        ) : (
                          <span data-hidden="true">{n.status === "pending" ? "Awaiting approval" : "Access suspended"}</span>
                        )}
                      </div>
                      <div className={styles.cardActions}>
                        {n.owned && !staff && contribute && (
                          <button
                            className={styles.shareAction}
                            data-tooltip="Share this list with another dealer or supplier."
                            data-tooltip-style="description"
                            onClick={() => {
                              setNetwork(n.id);
                              setInviteEmail("");
                              setInviteUrl("");
                              setInviteRole("viewer");
                              setModal("share");
                            }}
                          >
                            <Icon kind="share" />
                            Share
                          </button>
                        )}
                        <button
                          className={styles.openAction}
                          data-tooltip="Browse items, quantities and prices in this list."
                          data-tooltip-style="description"
                          onClick={() => {
                            openList(n.id);
                          }}
                        >
                          <Icon kind="folder" />
                          Open
                        </button>
                        {n.owned && !staff && contribute && (
                          <button
                            className={styles.manageAction}
                            data-tooltip="Edit the list or manage shared access."
                            data-tooltip-style="description"
                            onClick={() => {
                              setNetwork(n.id);
                              setName(n.name);
                              setNotice("");
                              setModal("manage");
                            }}
                          >
                            <Icon kind="manage" />
                            Manage
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
            </div>
            <ListPagination label="Lists pagination" itemCount={filteredLists.length} itemLabel="list" page={visibleListPage} pageCount={listPageCount} pageSize={listPageSize} onPageChange={setListPage} onPageSizeChange={size => { setListPageSize(size); setListPage(1); }} />
            </>}
            {!loading && !networks.length && !listSearch.trim() && (
                <div className={styles.empty}>
                  <h2>Parts &amp; Stocklists</h2>
                  <p>
                    {contribute ? "Add a list or accept an invitation from a dealer or supplier to get started." : "Accept a list invitation to see the lists shared with you."}
                  </p>
                </div>
              )}
          </>
        )}
        {!modal && !contact && !confirm && feedback}
        {opened &&
          (!network ? (
            <div className={styles.empty}>
              {loading
                ? "Loading…"
                : staff
                  ? "This list is unavailable. Contact your account owner."
                  : "This list is unavailable. Return to Parts & Stocklists."}
            </div>
          ) : !active ? (
            <div className={styles.empty}>
              <h2>
                {current?.status === "pending"
                  ? "Awaiting approval"
                  : "Access suspended"}
              </h2>
              <p>The list owner controls access to this list.</p>
              <button
                onClick={() =>
                  void run(async () => {
                    await loadNetworks();
                  })
                }
              >
                Check status
              </button>
            </div>
          ) : (
            <>
              <div className={`${styles.toolbar} ${styles.detailHeader}`}>
                <div>
                  <section className={`${workspaceStyles.titlePanel} ${styles.title} ${styles.stocklistTitle}`}>
                    <div>
                      <PageHelpHeading topic="partsList"><h1>{current?.name || (isStock ? "Stocklist" : "Parts list")}</h1></PageHelpHeading>
                      <WorkspaceViewSwitch href={stocklistsHref()} label="Back to Parts & Stocklists" />
                    </div>
                  </section>

                </div>
              </div>
              {current?.owned && detailActions}
              {view !== "members" && (
                <>
                  <div className={styles.partsPanel}>
                  <div className={styles.listContext}>
                    {dealerName && <PartsListOwner name={dealerName} town={dealerTown} />}
                    <div className={styles.listStatus}>
                      <span aria-live="polite">{loading ? "Loading…" : `${total.toLocaleString()} ${search.trim() ? "matching " : ""}${entryLabel(isStock, total)}`}</span>
                      {uploadedAt && <span>Updated {date(uploadedAt)}</span>}
                    </div>
                    {!emptyList && <PricingVatToggle label="Display prices with or without VAT" included={displayVatIncluded} onChange={setDisplayVatPreference}/>}
                  </div>
                  {emptyList ? <EmptyStockList isStock={isStock}
                    onAdd={canUpload && view === "mine" ? () => openUpload("add") : undefined}/> : <>
                  <div className={styles.tableToolbar}>
                  <div className={styles.search}>
                    <Icon kind="search" />
                    <input
                      aria-label={isStock ? "Search stock code" : "Search part number"}
                      placeholder={isStock ? "Search stock code, description or brand" : "Search part number, description or brand"}
                      type="search" maxLength={200}
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(0);
                      }}
                    />
                  </div>
                  {!current?.owned && <button className={styles.primary} onClick={openDownload}><Icon kind="download" />Download</button>}
                  </div>
                  {!current?.owned && <div className={styles.selectionBar}>
                    <span>{selectedParts.length} {isStock ? "selected · Choose up to 50 items from one dealer or supplier" : "selected · Choose up to 50 parts from one dealer or supplier"}</span>
                    <button disabled={desktop || !selectedParts.length} onClick={()=>startEnquiry(selectedParts)}>Enquire about selected</button>
                    {!!selectedParts.length && <button onClick={()=>setSelectedParts([])}>Clear selection</button>}
                  </div>}

                  <PartsTableRegion>
                    <table className={`${styles.stockTable} ${!singleDealer ? styles.multiDealerTable : ''}`}>
                      <thead>
                        <tr>
                          {!current?.owned && <th className={styles.selectColumn}>Select</th>}
                          <StockHeadings showBrand={showBrand} multi={!singleDealer}/>
                          <th className={styles.contactColumn} aria-label={current?.owned && canUpload ? undefined : (isStock ? "Open item" : "Open part")}>{current?.owned && canUpload ? "Edit" : ""}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => (
                          <tr key={`${r.dealer_id}/${r.part_number}`}
                            onDoubleClick={current?.owned && canUpload && view === "mine" && rowRevision !== null ? event => {
                              if ((event.target as Element).closest('button,a,input,select,textarea,summary,label')) return;
                              startPartEdit(r, rowRevision, false);
                            } : undefined}>
                            {!current?.owned && <td data-label="Select"><input type="checkbox" aria-label={`Select ${r.part_number}`} checked={selectedParts.some(p=>p.dealer_id===r.dealer_id&&p.part_number===r.part_number)} disabled={selectedParts.length>0 && selectedParts[0].dealer_id!==r.dealer_id || selectedParts.length>=50 && !selectedParts.some(p=>p.dealer_id===r.dealer_id&&p.part_number===r.part_number)} onChange={e=>setSelectedParts(e.target.checked?[...selectedParts,r]:selectedParts.filter(p=>p.dealer_id!==r.dealer_id||p.part_number!==r.part_number))}/></td>}
                            <td data-label={isStock ? "Stock code" : "Part number"} className={styles.partIdentity}>
                              {r.has_photo && <button type="button" title="View product photo" aria-label={'View photo for '+r.part_number} onClick={()=>void run(async()=>{
                                const data=await api(undefined,'?'+new URLSearchParams({view:'photo',network,dealer:r.dealer_id,code:r.part_number}));
                                setPhoto({number:r.part_number,src:data.photo});
                              })}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m4 19 5-5 3 3 5-6 4 5"/></svg></button>}
                              <strong title={r.part_number}>{r.part_number}</strong>
                            </td>
                            <td data-label="Description" className={styles.partDescription}><PartsDescription description={r.description} details={detailFields.map(f=>({...f,value:r.details?.[f.id] || ''}))}/></td>
                            {showBrand && <td data-label="Brand" className={styles.partBrand}>{r.brand || "—"}</td>}
                            <td data-label="Quantity" className={`${styles.numeric} ${styles.partQuantity}`}>{r.quantity}</td>
                            <td data-label={displayVatIncluded ? "Unit price incl. VAT" : "Unit price excl. VAT"} className={styles.numeric}>
                              <span className={r.price === null ? styles.priceOnRequest : styles.partPrice}>
                                {r.price === null ? "Price on request" : displayedPrice(r).toLocaleString("en-ZA", {
                                  style: "currency",
                                  currency: "ZAR",
                                })}
                              </span>
                            </td>
                            {!singleDealer && <><td data-label="Dealer or Supplier">
                              {r.business_name}
                              <small>{r.town}</small>
                            </td>
                            <td data-label="Last updated">
                              {date(r.uploaded_at)}
                              {Date.now() - new Date(r.uploaded_at).getTime() >
                                45 * 86400000 && <small>Update overdue</small>}
                            </td></>}
                            <td className={styles.partAction}>
                              {current?.owned && canUpload && view === "mine" ? <button className={`${styles.partContactButton} ${styles.editIconButton}`} disabled={rowRevision === null}
                                title={isStock ? "Edit this item" : "Edit this part"} aria-label={`Edit ${r.part_number}`}
                                onClick={() => startPartEdit(r, rowRevision!, false)}>
                                <Icon kind="edit" />
                              </button> : <PartsEnquireButton
                                title={isStock ? "Open item details and contact options" : "Open part details and contact options"}
                                aria-label={`Open ${r.part_number} from ${r.business_name}`}
                                onClick={() => {
                                  startEnquiry([r]);
                                }}
                              >
                                Open
                              </PartsEnquireButton>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!rows.length && (
                      <div className={styles.tableEmpty}>
                        <Icon kind={search.trim() ? "search" : "upload"} />
                        <strong>{loading ? (isStock ? "Loading items…" : "Loading parts…") : search.trim() ? (isStock ? "No matching items" : "No matching parts") : (isStock ? "No items available" : "No parts available")}</strong>
                        {!loading && search.trim() && <button onClick={() => { setSearch(""); setPage(0); }}>Clear search</button>}
                      </div>
                    )}
                  </PartsTableRegion></>}
                  </div>
                  {!emptyList && <><div className={styles.topline}>
                    <small>
                      Confirm availability and price with the dealer or supplier.
                    </small>
                  </div>
                  <ListPagination label={isStock ? "Items pagination" : "Parts pagination"} itemCount={total} itemLabel={isStock ? "item" : "part"} page={page + 1} pageCount={partsPageSize === "all" ? 1 : Math.max(1, Math.ceil(total / partsPageSize))} pageSize={partsPageSize} pageSizeOptions={[20, 40, 60, "all"] as const} disabled={loading} onPageChange={next => setPage(next - 1)} onPageSizeChange={size => { setPartsPageSize(size); setPage(0); }} /></>}
                </>
              )}

            </>
          ))}
              {modal === "access" && !confirm && admin && (
                <Modal access title="Manage access" subtitle={current?.name} onClose={close} busy={busy}>
                  <div className={styles.accessBody} aria-busy={accessLoading}>
                    <div className={styles.accessIntro}><Icon kind="users" /><p><small>{current?.list_mode ? "Manage shared links under Share list → Sharing history." : "Verify each business before approving access. Each dealer or supplier manages their own staff permissions."}</small></p></div>
                    {accessLoading ? <p className={styles.accessEmpty} role="status">Loading businesses and invitations…</p> : <>
                      <section aria-labelledby="parts-dealers-title" className={styles.accessSection}>
                        <div className={styles.accessHeading}><h3 id="parts-dealers-title">Businesses</h3><span>{members.length} {members.length === 1 ? "business" : "businesses"}</span></div>
                        {members.length === 0 && <p className={styles.accessEmpty}>No dealers or suppliers have access yet. Share this list to invite a dealer or supplier.</p>}
                        {members.map(m => {
                          const owner = Boolean(current?.list_mode && m.role === "admin");
                          const roleLabel = (role: string) => role === "admin" ? "Administrator" : role === "contributor" ? "Contributor" : "Viewer";
                          return <article key={m.dealer_id} className={styles.accessCard}>
                            <div className={styles.accessIdentity}><strong>{m.business_name || "Details pending"}</strong><span>{[m.town, m.email].filter(Boolean).join(" · ") || "Contact details pending"}</span></div>
                            <span className={styles.accessStatus} data-status={m.status}>{m.status === "active" ? "Active" : m.status === "pending" ? "Awaiting approval" : "Access removed"}</span>
                            <div className={styles.accessDetails}>
                              <div><span>Role</span>{current?.list_mode || m.status === "pending" ? <strong>{owner ? "List owner" : roleLabel(m.role)}</strong> : <AtAssetSelect aria-label={`Role for ${m.email}`} value={m.role} disabled={busy} onChange={e=>setConfirm({dealerId:m.dealer_id,role:e.target.value,status:m.status})}>{["admin","contributor","viewer"].map(role=><option key={role} value={role}>{roleLabel(role)}</option>)}</AtAssetSelect>}</div>
                              <div><span>Last opened</span><strong>{m.last_viewed_at ? new Intl.DateTimeFormat("en-ZA", {day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(m.last_viewed_at)) : "Not opened yet"}</strong></div>
                            </div>
                            <div className={styles.accessAction}>{owner ? <span className={styles.accessOwner}>Owner access</span> : <button type="button" className={m.status === "active" ? "appRedAction" : undefined} data-danger={m.status === "active" || undefined} disabled={busy} onClick={()=>setConfirm({dealerId:m.dealer_id,role:m.role,status:m.status === "active" ? "suspended" : "active"})}>{m.status === "pending" ? "Approve access" : m.status === "active" ? "Remove access" : "Restore access"}</button>}</div>
                          </article>;
                        })}
                      </section>
                      <section aria-labelledby="parts-invitations-title" className={styles.accessSection}>
                        <div className={styles.accessHeading}><h3 id="parts-invitations-title">Invitations</h3><span>{invites.length} {invites.length === 1 ? "invitation" : "invitations"}</span></div>
                        {invites.length === 0 ? <div className={styles.accessEmpty}><Icon kind="share" /><div><strong>No invitations yet</strong><p>Use Share list to invite a dealer or supplier by link or inside atASSET.</p></div></div> : invites.map(i=>{
                          const status = i.consumed_at ? "Accepted" : i.revoked_at ? "Revoked" : new Date(i.expires_at).getTime() < Date.now() ? "Expired" : "Pending";
                          return <article key={i.id} className={styles.accessCard}>
                            <div className={styles.accessIdentity}><strong>{i.email || "Private invitation link"}</strong><span>{i.role === "admin" ? "Administrator" : i.role === "contributor" ? "Contributor" : "Viewer"} · Expires {date(i.expires_at)}</span></div>
                            <span className={styles.accessStatus} data-status={status === "Accepted" ? "active" : status === "Pending" ? "pending" : "suspended"}>{status}</span>
                            {status === "Pending" && <div className={styles.accessAction}><button type="button" className="appRedAction" data-danger disabled={busy} onClick={()=>void run(async()=>{await mutate({action:"revoke",id:i.id});})}>Revoke invitation</button></div>}
                          </article>;
                        })}
                      </section>
                    </>}
                    {feedback}
                  </div>
                  <footer className={styles.accessFooter}><button type="button" disabled={busy} onClick={close}>Done</button><button type="button" className={styles.primary} disabled={busy} onClick={()=>setModal("share")}><Icon kind="share" />Share list</button></footer>
                </Modal>
              )}
        {modal === "manage" && (
          <Modal
            manage
            title={current?.name || (isStock ? "Stocklist" : "Parts list")}
            subtitle={`${current?.part_count || 0} ${entryLabel(isStock, current?.part_count)} · ${date(current?.last_updated || "")}`}
            onClose={close}
            busy={busy}
          >
            <WholeRowGrid className={styles.manageGrid}>
              {canUpload && (
                <button
                  data-tone="blue"
                  onClick={() => {
                    openUpload();
                  }}
                >
                  <Icon kind="upload" />
                  <span>
                    <strong>{manageEntryLabel}</strong>
                    <small>{manageEntryHint}</small>
                  </span>
                </button>
              )}
              <button onClick={() => {setName(current?.name ?? ""); setListType(current?.list_type ?? "parts"); setModal("rename");}}>
                <Icon kind="edit" />
                <span>
                  <strong>Edit list</strong>
                  <small>Change the list name or type.</small>
                </span>
              </button>
              <button data-tone="green" onClick={openDownload}>
                <Icon kind="download" /><span><strong>Download</strong><small>Download as PDF or Excel.</small></span>
              </button>
              <button
                onClick={() => {
                  setModal("access");
                }}
              >
                <Icon kind="users" />
                <span>
                  <strong>Manage access</strong>
                  <small>Manage invitations and shared links.</small>
                </span>
              </button>
              {canUpload && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await mutate({
                        action: "visibility",
                        visible: !current?.visible,
                      });
                    })
                  }
                >
                  <Icon kind="eye" />
                  <span>
                    <strong>
                      {current?.visible ? "Hide list" : "Show list"}
                    </strong>
                    <small>
                      {current?.visible
                        ? "Temporarily hide this list from others."
                        : "Restore shared access."}
                    </small>
                  </span>
                </button>
              )}
              <button
                className={styles.deleteAction}
                onClick={() => setModal("delete")}
              >
                <Icon kind="delete" />
                <span>
                  <strong>Delete list</strong>
                  <small>Delete this list and its contents.</small>
                </span>
              </button>
            </WholeRowGrid>
            {feedback}
          </Modal>
        )}
        {modal === "rename" && (
          <Modal title="Edit list" onClose={close} busy={busy}>
            <label className={styles.stocklistName}>
              List name
              <input
                value={name}
                disabled={busy}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <fieldset className={styles.editTypes} disabled={busy}>
              <legend>List type</legend>
              <div>
                {(["parts", "stock"] as const).map((type) => (
                  <label key={type}>
                    <input
                      type="radio"
                      name="listType"
                      value={type}
                      checked={listType === type}
                      onChange={() => setListType(type)}
                    />
                    <Icon kind={type === "parts" ? "manage" : "stock"} />
                    {type === "parts" ? "Parts list" : "Stocklist"}
                    {listType === type && (
                      <svg aria-hidden="true" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="11" fill="currentColor" />
                        <path d="m7 12 3 3 7-7" fill="none" stroke="white" strokeWidth="2" />
                      </svg>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className={styles.modalFooter}>
              <button disabled={busy} onClick={() => setModal("manage")}>Back</button>
              <button
                className={styles.primary}
                disabled={busy || !name.trim()}
                onClick={() =>
                  void run(async () => {
                    await mutate({ action: "rename", name, listType });
                    setModal(null);
                  })
                }
              >
                Save changes
              </button>
            </div>
            {feedback}
          </Modal>
        )}
        {modal === "delete" && (
          <Modal destructive title={isStock ? "Delete this stocklist?" : "Delete this parts list?"} onClose={close} busy={busy}>
            <p id="delete-parts-copy" className={styles.deleteCopy}>
              This removes the list from Parts &amp; Stocklists and stops shared access.
              Your master stock records and cost ledger stay unchanged.
            </p>
            <div className={styles.deleteSummary}>
              <span>{isStock ? "Selected stocklist" : "Selected parts list"}</span>
              <strong>{current?.name || (isStock ? "Stocklist" : "Parts list")}</strong>
              {current?.part_count != null && <small>{current.part_count.toLocaleString()} {entryLabel(isStock, current.part_count)}</small>}
            </div>
            {feedback}
            <div className={styles.deleteFooter}>
              <button type="button" disabled={busy} onClick={() => setModal("manage")}>Cancel</button>
              <button
                type="button"
                className={styles.deleteConfirm}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await mutate({ action: "archive" });
                    if (listId) window.location.assign(basePath);
                    else { setOpened(false); setNetwork(""); setModal(null); }
                  })
                }
              >
                {busy ? "Deleting…" : (isStock ? "Yes, delete stocklist" : "Yes, delete parts list")}
              </button>
            </div>
          </Modal>
        )}
        {modal === "choose-type" && (
          <Modal title="Add list" subtitle="What type of list would you like to create?" onClose={close} busy={busy}>
            <div className={styles.typeChoices}>
              <button type="button" onClick={()=>{setListType("parts"); setModal("create");}}>
                <span><Icon kind="manage"/></span>
                <strong>Parts list</strong>
                <small>Spare parts, components and replacements.</small>
              </button>
              <button type="button" onClick={()=>{setListType("stock"); setModal("create");}}>
                <span><Icon kind="stock" /></span>
                <strong>Stocklist</strong>
                <small>Products, equipment and general stock.</small>
              </button>
            </div>
          </Modal>
        )}
        {modal === "create" && (
          <Modal
            key="name-list"
            title={listType === "stock" ? "Name your stocklist" : "Name your parts list"}
            onClose={close}
            busy={busy}
          >
            <label className={styles.stocklistName}>
              List name
              <span className={name.trim() ? undefined : pulse.entry}>
                <input
                  autoFocus
                  required
                  placeholder="Enter list name"
                  aria-describedby="stocklist-name-hint"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                />
              </span>
            </label>
            <p id="stocklist-name-hint">
              {listType === "stock" ? "For example, Workshop Stock or Clearance Stock." : "For example, Spare Parts or Replacement Filters."}
            </p>
            {feedback}
            <div className={styles.modalFooter}>
              <button disabled={busy} onClick={()=>setModal("choose-type")}>
                Back
              </button>
              <button
                className={styles.primary}
                disabled={busy || !name.trim()}
                onClick={() =>
                  void run(async () => {
                    const d = await api({ action: "create", name, listType });
                    await loadNetworks();
                    openList(d.id);
                  })
                }
              >
                <Icon kind="plus" />
                Create list
              </button>
            </div>
          </Modal>
        )}
        {modal === "share" && current?.list_mode && <PartsShareFlow name={current.name} count={current.part_count || 0} network={network} api={api} onClose={() => {close(); void loadNetworks().catch(e=>setError(e.message));}}/> }
        {modal === "share" && !current?.list_mode && (
          <Modal
            title={current?.name || (isStock ? "Stocklist" : "Parts list")}
            subtitle={`${current?.part_count || 0} ${entryLabel(isStock, current?.part_count)} · Private dealer or supplier sharing`}
            onClose={close}
            busy={busy}
          >
            <div className={styles.shareChoices}>
              <button
                data-tone="amber"
                onClick={() => {
                  setChannel("link"); setInviteEmail(""); setInviteRole("viewer");
                  setModal("invite");
                }}
              >
                <Icon kind="link" />
                <span>
                  <strong>Send link</strong>
                  <small>Create a private invitation link</small>
                </span>
              </button>
              <button
                onClick={() => {
                  setChannel("direct"); setInviteEmail(""); setInviteRole("viewer"); setRecipientSearch("");
                  setModal("invite");
                }}
              >
                <Icon kind="building" />
                <span>
                  <strong>Inside atASSET</strong>
                  <small>Share with an atASSET dealer or supplier</small>
                </span>
              </button>
            </div>
            <div className={styles.shareHistory}>
              <button
                onClick={() => {
                  setModal("access");
                }}
              >
                <Icon kind="users" />
                <strong>Manage access</strong>
                <span>Manage businesses and invitations</span>
                <Icon kind="open" />
              </button>
            </div>
          </Modal>
        )}
        {modal === "invite" && (
          <Modal
            sharing
            title={channel === "link" ? "Send link" : "Choose a dealer, supplier or other business"}
            subtitle={current?.name}
            onClose={close}
            busy={busy}
          >
            {inviteUrl ? (
              <>
                <p>
                  Send this private link to <strong>{inviteEmail}</strong>. Only
                  that email can accept it. The link expires in seven days.
                </p>
                <label>
                  Invitation link
                  <input
                    readOnly
                    value={inviteUrl}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button
                  onClick={() =>
                    void run(async () => {
                      await navigator.clipboard.writeText(inviteUrl);
                      setNotice("Link copied.");
                    })
                  }
                >
                  Copy link
                </button>
              </>
            ) : (
              <>
                <div className={styles.shareRecipientSection}>
                  {channel === 'direct' ? <>
                    <label className={styles.shareSearch}>Find a dealer, supplier or other business<input aria-label="Find sharing recipient" value={recipientSearch} onChange={e=>{setRecipientSearch(e.target.value);setInviteEmail("");setInviteRole("viewer");}} placeholder="Search business name, email or town"/></label>
                    <div className={styles.shareRecipientResults} aria-label="Sharing recipients" aria-busy={recipientsLoading}>
                      <p role="status">{recipientsLoading ? "Searching accounts…" : `${recipients.length}${recipients.length === 50 ? "+" : ""} ${recipients.length === 1 ? "account" : "accounts"}`}</p>
                      {!recipientsLoading && recipients.map(r=><button type="button" key={r.email} className={styles.shareRecipientCard} aria-pressed={inviteEmail===r.email} onClick={()=>{setInviteEmail(r.email);setInviteRole("viewer");}}>
                        <span className={styles.shareAccountIcon} aria-hidden="true"><Icon kind="share"/></span>
                        <span><strong>{r.business_name || r.email}</strong><small>{r.email}</small></span>
                        <span><strong>{r.town_city || "Location not provided"}</strong><small>Business account</small></span>
                        <span className={styles.shareSelectBadge}>{inviteEmail===r.email ? "Selected" : "Select"}</span>
                      </button>)}
                      {!recipientsLoading && !recipients.length && <p>No matching dealers, suppliers or other businesses. Try another name or town, or use Send link.</p>}
                    </div>
                  </> : <label>Recipient email<input type="email" autoComplete="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="name@business.co.za"/></label>}
                  <PartsChoice label="Their access" value={inviteRole} onChange={setInviteRole} options={[
                    {value:"viewer",label:"View and enquire",hint:(isStock ? "View and download items, and send enquiries. Cannot edit items or manage sharing." : "View and download parts, and send enquiries. Cannot edit parts or manage sharing.")},
                    ...(!current?.list_mode ? [
                      {value:"contributor",label:"View and contribute",hint:(isStock ? "View, enquire and update their own business’s items. Cannot manage sharing." : "View, enquire and update their own business’s parts. Cannot manage sharing."),disabled:channel==='direct' && !recipients.find(r=>r.email===inviteEmail)?.can_contribute},
                      {value:"admin",label:"View, contribute and manage sharing",hint:"Also invite accounts, approve access and manage network members.",disabled:channel==='direct' && !recipients.find(r=>r.email===inviteEmail)?.can_contribute}
                    ] : [])
                  ]}/>
                  {current?.list_mode && <p className={styles.shareAccessNote}>Editing this stocklist and managing its sharing stay with the owner.</p>}
                </div>
                <p>
                  {channel === "direct"
                    ? "Only this account can accept the share inside atASSET."
                    : "Only this email can accept the link. They sign in, verify their email and wait for your approval."}
                </p>

              </>
            )}
            <div className={styles.modalFooter}>
              <button
                disabled={busy}
                onClick={() => {
                  setInviteUrl("");
                  setError("");
                  setNotice("");
                  setModal("share");
                }}
              >
                Back
              </button>
              {!inviteUrl && (<button
                  className={styles.primary}
                  disabled={busy || !inviteEmail}
                  onClick={() =>
                    void run(async () => {
                      const d = await api({
                        action: "invite",
                        network,
                        email: inviteEmail,
                        role: inviteRole,
                        channel,
                      });
                      if (channel === "link") setInviteUrl(d.url);
                      else {
                        setModal(null);
                        setNotice(
                          "Shared inside atASSET. The recipient can accept it in Parts & Stocklists or Leads.",
                        );
                      }
                      setRefresh((n) => n + 1);
                    })
                  }
                >
                  {channel === "link"
                    ? "Create sharing link"
                    : "Share inside atASSET"}
                </button>)}
            </div>
            {feedback}
          </Modal>
        )}
        {photo && <Modal title={photo.number} onClose={()=>setPhoto(null)} busy={false}>
          <img src={photo.src} alt={'Product photo for '+photo.number} style={{width:'100%',maxHeight:'65dvh',objectFit:'contain'}}/>
        </Modal>}
        {modal === "upload" && (
          <Modal edit={editStep==="add" && importStage==="manual-entry"} entry={importStage!=="manual-entry"}
            fileStep={editStep==="add" ? ({"import-file":1,"import-mapping":2,"import-entry":3} as Record<string,number>)[importStage] : undefined}
            progress={editStep === "intent" ? {value:20,label:"Choose add or manage"}
              : editStep === "edit" ? {value:40,label:"Choose how to manage"}
              : editStep === "picker" ? {value:60,label:isStock?"Choose an item":"Choose a part"}
              : editStep==="add" && importStage==="choose" ? {value:40,label:isStock?"Choose how to add items":"Choose how to add parts"}
              : undefined}
            title={editStep==="add" && importStage==="manual-entry" ? (isStock ? "Add item" : "Add part")
              : editStep==="add" && importStage.startsWith("import-") ? (isStock ? "Import stock" : "Import parts")
              : editStep==="add" && importStage==="settings" ? "Contact details"
              : editStep==="add" && importStage==="review" ? "Review before saving"
              : {intent:manageEntryLabel,add:(isStock ? "Add stock" : "Add parts"),edit:manageLabel,picker:(isStock ? "Choose an item" : "Choose a part"),sheet:(isStock ? "Edit stock" : "Edit parts")}[editStep]} subtitle={current?.name} onClose={close} busy={busy}>
            {busy && (editStep === "edit" || (editStep === "add" && importStage === "choose"))
              ? <FlowFeedback label={isStock ? "Loading items…" : "Loading parts…"} />
              : !error && <StepFeedback key={editStep === "add" ? importStage : editStep} label="Opening…" />}
            {(editStep === "intent" || editStep === "edit") && <>
              <div className={`${styles.shareChoices} ${styles.entryMethods} ${styles.partsIntent}`}>
                {editStep === "intent" ? <>
                  <button data-tone="blue" disabled={busy} onClick={() => setEditStep("add")}><Icon kind="plus"/><span><strong>{isStock ? "Add stock" : "Add parts"}</strong><small>{isStock ? "Enter or import new items." : "Enter or import new parts."}</small></span></button>
                  <button data-tone="green" disabled={busy} onClick={() => setEditStep("edit")}><Icon kind="manage"/><span><strong>{manageLabel}</strong><small>{isStock ? "Edit or remove existing items." : "Edit or remove existing parts."}</small></span></button>
                </> : <>
                  <button data-tone="blue" disabled={busy} onClick={() => void openStockEditor("picker")}><Icon kind="edit"/><span><strong>{isStock ? "Manage a specific item" : "Manage a specific part"}</strong><small>{isStock ? "Find and edit an item." : "Find and edit a part."}</small></span></button>
                  <button data-tone="green" disabled={busy} onClick={() => void openStockEditor("sheet")}><Icon kind="table"/><span><strong>{isStock ? "Manage multiple items" : "Manage multiple parts"}</strong><small>{isStock ? "Edit or remove items in a sheet." : "Edit or remove parts in a sheet."}</small></span></button>
                </>}
              </div>
              {feedback}
              {editStep === "edit" && <div className={styles.entryFooter}><button disabled={busy} onClick={() => {setError("");setEditStep("intent");}}>Back</button></div>}
            </>}
            {editStep === "picker" && stock && <>
              <div className={styles.partPickerSearch}>
                <Icon kind="search"/>
                <input type="search" aria-label={isStock ? "Search items to edit" : "Search parts to edit"}
                  placeholder={isStock ? "Search by stock code, description or brand" : "Search by part number, description or brand"}
                  value={partQuery} onChange={e => setPartQuery(e.target.value)} />
                <span className={styles.partPickerCount} role="status">
                  {matchingParts.length.toLocaleString()} {entryLabel(isStock, matchingParts.length)}
                </span>
              </div>
              <div key={partQuery} className={styles.partPickerResults} role="region"
                aria-label={isStock ? "Items to edit" : "Parts to edit"} tabIndex={0}>
                {matchingParts.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{isStock ? "Stock code" : "Part number"}</th>
                        <th scope="col">Description</th>
                        <th scope="col">Brand</th>
                        <th scope="col">Quantity</th>
                        <th scope="col" aria-label="Edit" />
                      </tr>
                    </thead>
                    <tbody>
                      {matchingParts.map(r => (
                        <tr key={r.part_number} onClick={() => startPartEdit(r, stock.revision, true)}>
                          <td><strong>{r.part_number}</strong></td>
                          <td>{r.description || "—"}</td>
                          <td>{r.brand || "—"}</td>
                          <td>{r.quantity}</td>
                          <td>
                            <button type="button" className={styles.partPickerEdit}
                              aria-label={`Edit ${isStock ? "item" : "part"} ${r.part_number}`}>
                              <Icon kind="edit"/>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>{partQuery.trim() ? (isStock ? "No matching items." : "No matching parts.") : (isStock ? "There are no items to edit yet." : "There are no parts to edit yet.")}</p>
                )}
              </div>
              <div className={styles.entryFooter}><button onClick={() => setEditStep("edit")}>Back</button></div>
            </>}
            {(editStep === "add" || (editStep === "sheet" && stock)) && <PartsImportForm draftScope={draftScope}
              listId={network}
              listName={current?.name}
              onStageChange={setImportStage}
              initialDetails={details}
              stock={stock ?? undefined}
              loadStock={loadStock}
              initialFields={stock?.fields || detailFields}
              editSnapshot={editStep === "sheet" && stock ? {revision: stock.revision, rows: stock.rows.map(r => [r.part_number, r.description ?? "", String(r.quantity), r.price ?? "", r.brand ?? "", ...stock.fields.map(f=>r.details?.[f.id] || "")])} : undefined}
              onBack={() => setEditStep(editStep === "sheet" ? "edit" : "intent")}
              request={body => api({ ...body, network })}
              onBusyChange={setBusy}
              onComplete={async (addAnother) => {
                await loadNetworks();
                setRefresh(n => n + 1);
                if (!addAnother) setModal(null);
                switchView("mine");
                setNotice((isStock ? "Stocklist updated successfully." : "Parts list updated successfully."));
              }}
            />}
          </Modal>
        )}
        {modal === "download" && <Modal title={isStock ? "Download stock" : "Download parts"} onClose={close} busy={busy} download>
          <div data-download-body="true">
            <label className={styles.downloadName}>Report name
              <input maxLength={150} value={reportName} disabled={busy} onChange={e=>setReportName(e.target.value)} />
            </label>
            <div className={styles.downloadScope}>
              <span><Icon kind={search.trim() ? "search" : "list"}/>
                <span>{reportScope}</span>
              </span>
              <span><Icon kind="tag"/>Prices {displayVatIncluded ? "include" : "exclude"} VAT</span>
            </div>
            <ExportFormatCards label={isStock ? "Items download format" : "Parts download format"} disabled={busy || !reportName.trim()} onChoose={downloadParts} />
          </div>
          {feedback}
          <footer data-download-footer="true">
            <button type="button" disabled={busy} onClick={close}>Cancel</button>
            {busy && <span role="status">Preparing…</span>}
          </footer>
        </Modal>}
        {editingPart && <PartEditDialog value={editingPart} onChange={setEditingPart} subtitle={current?.name} busy={busy} feedback={feedback} onClose={close}
          backLabel={fromPicker ? "Back" : "Cancel"} onBack={fromPicker ? () => {setEditingPart(null);setError("");setModal("upload");} : close}
          onSave={()=>void run(async()=>{
            await api({action:"edit-part",network,...editingPart,price:editingPart.price.trim() ? (Number(editingPart.price) * (editingPart.storedVatIncluded ? 1.15 : 1)).toFixed(2) : ""});
            setEditingPart(null);setRefresh(n=>n+1);await loadNetworks();setNotice((isStock ? "Item updated successfully." : "Part updated successfully."));
          })}/>}
        {contact && <PartsEnquiryDialog dealer={contact} listName={current?.name} parts={requestedParts}
          owned={Boolean(current?.owned)} desktop={desktop} ledgerHref={contribute && website ? "/dealer-costs" : undefined}
          busy={busy} error={error} onClose={close} onSend={({items,message})=>void run(async()=>{
            await api({action:"enquire",network,dealerId:contact.dealer_id,items,message});
            setContact(null);setSelectedParts([]);setNotice("Enquiry sent. The dealer or supplier can find it in Leads.");
          })}/>}
        {confirm && (
          <Modal title="Update member access" onClose={() => { if (!busy) { setConfirm(null); setError(""); } }} busy={busy}>
            <p>
              {confirm.status === "active"
                ? "Confirm that you have verified this business and approve its access."
                : (isStock ? "This stops the business and its staff accessing this stocklist and hides its contributions." : "This stops the business and its staff accessing this parts list and hides its contributions.")}
            </p>
            <p>Role: {confirm.role}</p>
            {feedback}
            <button
              className={confirm.status === "suspended" ? styles.deleteConfirm : styles.primary}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await mutate({ action: "member", ...confirm });
                  setConfirm(null);
                })
              }
            >
              Confirm
            </button>
          </Modal>
        )}
      </div>
    </main>
    </ListTypeContext.Provider>
  );
}
