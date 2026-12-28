'use client';
import ListPagination, { type ListPageSize } from '../../components/ListPagination';
import WholeRowGrid from '../../components/WholeRowGrid';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import { createPortal } from '../../components/WebsitePortal';
import categoryStyles from '../my-invoices/cost-categories.module.css';
import downloadStyles from '../../components/ReportDownload.module.css';
import CategoryIcon from '../my-invoices/RecurringFieldIcon';
import SingleAssetPicker from '../../components/SingleAssetPicker';
import AssetPickerDetail from '../../components/AssetPickerDetail';

import PendingDocumentPreviewButton from '../../components/documents/PendingDocumentPreviewButton';
import RegisterShareButton from '../../components/asset-register/RegisterShareButton';
import ShareDocumentDialog from '../../components/documents/ShareDocumentDialog';
import SavedDocumentPreviewButton from '../../components/documents/SavedDocumentPreviewButton';
import {stagedDocumentFormData, type StagedAssetDocument} from '../../lib/staged-asset-document';
export type {StagedAssetDocument} from '../../lib/staged-asset-document';
import {disposalDocumentLabels} from '../../lib/disposal-document-options';
import DocumentFilePicker from '../../components/documents/DocumentFilePicker';
import DateInput from '../../components/DateInput';


import DocumentFileLink from '../../components/DocumentFileLink';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type SVGProps,
} from 'react';
import DocumentUploadButton from '../../components/documents/DocumentUploadButton';
import AppHeader from '../../components/AppHeader';
import { isAssetInvoiceType,
  ACCOUNT_DOCUMENT_CATEGORY_LABELS,
  ACCOUNT_DOCUMENT_TYPES,
  getAccountDocumentType,
  getAccountDocumentTypeLabel,
  type AccountDocumentCategory,
  type AccountDocumentType,
} from '../../lib/account-document-taxonomy';
import styles from './page.module.css';
import { FilterProgress } from '../../components/FilterFlow';
import ScopeChoice from '../../components/ScopeChoice';
import wizardStyles from '../../components/AimWizardModal.module.css';
import accountStyles from '../account/page.module.css';
import pickerStyles from '../../components/AssetPicker.module.css';
import { OTHER_NOTES_REQUIRED } from '../../components/documents/documentValidation';
import AssetSerialNumber from '../../components/AssetSerialNumber';

type DocumentCategory = AccountDocumentCategory;
type DocumentType = AccountDocumentType;

const shortTypeLabels: Partial<Record<DocumentType, string>> = {
  'registration-certificate': 'NaTIS registration',
  'roadworthy-certificate': 'Roadworthy / CoF',
  'insurance-schedule': 'Policy schedule',
  'insurance-claim': 'Insurance claim',
  'invoice-proof-of-purchase': 'Proof of purchase',
  'ownership-certificate': 'Ownership proof',
  'service-record': 'Service record',
  'contract-agreement': 'Contract',
  'company-registration': 'Company registration',
  'accounting-record': 'Accounting record',
  'other': 'Other',
};

const assetTypeGroups: Partial<Record<DocumentCategory, string>> = {
  licence: 'Licensing', insurance: 'Insurance', finance: 'Finance', ownership: 'Ownership',
};
const groupDescriptions: Partial<Record<DocumentCategory, string>> = {
  licence: 'Permits and renewals', insurance: 'Policies and claims',
  finance: 'Loans and balances', ownership: 'Purchase and title',
};
const groupedTypeLabels: Partial<Record<DocumentType, string>> = {
  'insurance-policy': 'Policy', 'insurance-schedule': 'Schedule', 'insurance-claim': 'Claim',
  'finance-agreement': 'Agreement', 'finance-statement': 'Statement',
};

const documentIcons: Record<DocumentCategory, string> = {
  business: 'storage', insurance: 'insurance', finance: 'finance', licence: 'licence',
  'tax-accounting': 'amount', ownership: 'rental', contract: 'lease', warranty: 'extended_warranty', other: 'other',
};

type AssetLink = {
  id: string;
  title: string;
  meta: string;
  detail?: string;
  categoryLabel?: string;
  methodLabel?: string;
  currentValue?: number;
  serialNumber?: string | null;
};

export type VaultDocument = {
  disposalEventId?: string | null;
  sharedOutsideRegister?: boolean;
  disposalReason?: string | null;
  id: string;
  title: string;
  category: DocumentCategory;
  documentType: DocumentType | null;
  notes: string;
  expiryDate: string | null;
  fileName: string;
  contentType: string;
  byteSize: number;
  assetLinks: AssetLink[];
  createdAtIso: string;
  updatedAtIso: string;
  deletedAtIso: string | null;
};

type VaultSummary = {
  totalDocuments: number;
  expiringSoon: number;
  linkedDocuments: number;
  storageBytes: number;
};

type VaultResponse = {
  ok: boolean;
  documents?: VaultDocument[];
  summary?: VaultSummary;
  assets?: AssetLink[];
  selectedAsset?: AssetLink | null;
  document?: VaultDocument;
  error?: string;
};

type VaultView = 'documents' | 'recycle-bin';
type ModalMode = 'upload' | 'edit' | 'filter';
type VaultFilter = { assetIds: string[]; documentType: DocumentType | null };
type DocumentSlide = 'assets' | 'files' | 'details' | 'scope' | 'destination' | 'client-source' | 'clients';
type Notice = { tone: 'success' | 'error'; message: string };
type SummaryNavigation = { hasOverflow: boolean; atStart: boolean; atEnd: boolean };
type IconName =
  | 'archive'
  | 'calendar'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'close'
  | 'document'
  | 'file-outline'
  | 'receipt'
  | 'checklist'
  | 'download'
  | 'edit'
  | 'eye'
  | 'filter'
  | 'folder'
  | 'info'
  | 'link'
  | 'refresh'
  | 'restore'
  | 'search'
  | 'trash'
  | 'upload';

type DocumentDraft = {
  title: string;
  category: DocumentCategory | '';
  documentType: DocumentType | '';
  notes: string;
  expiryDate: string;
  assetIds: string[];
};

type UploadProgress = {
  current: number;
  total: number;
};

const CATEGORY_OPTIONS: Array<{ value: DocumentCategory; label: string }> = [
  'finance',
  'tax-accounting',
  'insurance',
  'licence',
  'business',
  'contract',
  'ownership',
  'warranty',
  'other',
].map((value) => ({
  value: value as DocumentCategory,
  label: ACCOUNT_DOCUMENT_CATEGORY_LABELS[value as DocumentCategory],
}));

const CATEGORY_DESCRIPTIONS: Record<DocumentCategory, string> = {
  finance: 'Statements, funding and banking records',
  'tax-accounting': 'Invoices, tax records and reports',
  insurance: 'Policies, schedules and claims',
  licence: 'Certificates, permits and renewals',
  business: 'Registrations, resolutions and legal records',
  contract: 'Agreements and signed documents',
  ownership: 'Proof of ownership and transfer records',
  warranty: 'Warranty certificates and support records',
  other: 'Other important account documents',
};

const MAX_DOCUMENT_FILES_PER_BATCH = 20;
const MAX_DOCUMENT_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_BATCH_BYTES = 250 * 1024 * 1024;
const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.jpg', '.jpeg', '.png', '.webp',
]);

const EMPTY_SUMMARY: VaultSummary = {
  totalDocuments: 0,
  expiringSoon: 0,
  linkedDocuments: 0,
  storageBytes: 0,
};

function createEmptyDraft(): DocumentDraft {
  return {
    title: '',
    category: '',
    documentType: '',
    notes: '',
    expiryDate: '',
    assetIds: [],
  };
}

function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  let paths;

  switch (name) {
    case 'archive':
      paths = <><path d="M4.5 7.3h15v12.2h-15z" /><path d="M3.5 4.5h17v3h-17zM9.2 11.4h5.6" /></>;
      break;
    case 'calendar':
      paths = <><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.5v4M16 3.5v4M4 10h16M8 14h2M13.5 14h2" /></>;
      break;
    case 'chevron-down':
      paths = <path d="m6 9 6 6 6-6" />;
      break;
    case 'chevron-left':
      paths = <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />;
      break;
    case 'chevron-right':
      paths = <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />;
      break;
    case 'close':
      paths = <path d="m6 6 12 12M18 6 6 18" />;
      break;
    case 'document':
      paths = <><path d="M6.3 3.5h7.9l3.5 3.6v13.4H6.3z" /><path d="M14.2 3.5v3.8h3.5M9 11h6M9 14.5h6M9 18h4" /></>;
      break;
    case 'file-outline':
      paths = <path d="M5 3h9l5 5v13H5zM14 3v5h5" />;
      break;
    case 'receipt':
      paths = <><path d="M5 3h14v18l-3.5-2.5L12 21l-3.5-2.5L5 21z" /><path d="M8.5 7h7M8.5 11h7M8.5 15h4" /></>;
      break;
    case 'checklist':
      paths = <><path d="M9 5H6a2 2 0 0 0-2 2v13a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V7a2 2 0 0 0-2-2h-3" /><rect x="9" y="2.5" width="6" height="5" rx="1.5" /><path d="m7 11 1.2 1.2 2-2.2m2.8 1.5h4M7 16l1.2 1.2 2-2.2m2.8 1.5h4" /></>;
      break;
    case 'download':
      paths = <><path d="M12 3.7v11.4M7.8 11.2 12 15.4l4.2-4.2M5 20h14" /></>;
      break;
    case 'edit':
      paths = <><path d="m14.7 5.2 4.1 4.1L9 19.1l-4.8.8.8-4.8z" /><path d="m12.7 7.2 4.1 4.1" /></>;
      break;
    case 'eye':
      paths = <><path d="M2.8 12s3.3-5.5 9.2-5.5 9.2 5.5 9.2 5.5-3.3 5.5-9.2 5.5S2.8 12 2.8 12Z" /><circle cx="12" cy="12" r="2.7" /></>;
      break;
    case 'filter':
      paths = <><path d="M4 5h16M7 12h10M10 19h4" /><circle cx="15" cy="5" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="19" r="1.5" /></>;
      break;
    case 'folder':
      paths = <path d="M3.5 6.2h6.3l1.8 2.1h8.9v10.5h-17z" />;
      break;
    case 'info':
      paths = <><circle cx="12" cy="12" r="9" /><path d="M12 10.5v6M12 7.4h.01" /></>;
      break;
    case 'link':
      paths = <><path d="m9.4 14.6 5.2-5.2" /><path d="m7.5 16.5-1.2 1.2a3.1 3.1 0 0 1-4.4-4.4l3.3-3.3a3.1 3.1 0 0 1 4.4 0" /><path d="m16.5 7.5 1.2-1.2a3.1 3.1 0 0 1 4.4 4.4L18.8 14a3.1 3.1 0 0 1-4.4 0" /></>;
      break;
    case 'refresh':
      paths = <><path d="M19.5 7.5V3.8l-2.1 2.1A8 8 0 1 0 20 12" /><path d="M14.7 7.5h4.8" /></>;
      break;
    case 'restore':
      paths = <><path d="M5.2 8.2H2.7V5.7" /><path d="M3.2 8.1A9 9 0 1 1 4.6 17M12 7v5l3.2 2" /></>;
      break;
    case 'search':
      paths = <><circle cx="10.7" cy="10.7" r="6.6" /><path d="m15.7 15.7 4.3 4.3" /></>;
      break;
    case 'trash':
      paths = <><path d="M5.5 7h13l-.8 13H6.3zM4 7h16M9 7V4h6v3M9.5 10.5v6M14.5 10.5v6" /></>;
      break;
    case 'upload':
      paths = <><path d="M12 20.3V8.9M7.8 13.1 12 8.9l4.2 4.2" /><path d="M5 4h14" /></>;
      break;
    default:
      paths = null;
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {paths}
    </svg>
  );
}

function VaultFileIcon({ document }: { document: VaultDocument }) {
  const type = getAccountDocumentType(document.documentType);
  if (isAssetInvoiceType(type?.value)) return <Icon name="receipt" />;
  const category = type?.category ?? document.category;
  if (category !== 'other') return <CategoryIcon kind={documentIcons[category]} />;
  const checklist = type?.value === 'inspection-report' || type?.value === 'service-record'
    || /\bcheck[ -]?lists?\b/i.test(`${document.title} ${document.fileName}`.replaceAll('_', ' '));
  return <Icon name={checklist ? 'checklist' : 'file-outline'} />;
}

function categoryLabel(category: DocumentCategory): string {
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? 'Other';
}

function categoryDescription(category: DocumentCategory): string {
  return CATEGORY_DESCRIPTIONS[category] ?? CATEGORY_DESCRIPTIONS.other;
}

function formatBytes(value: number): string {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function formatDate(value: string | null, includeYear = true): string {
  if (!value) return 'No date';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(date.getTime())) return 'No date';
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  }).format(date);
}

function documentExpiryState(expiryDate: string | null): { label: string; tone: 'safe' | 'warning' | 'danger' | 'neutral' } {
  if (!expiryDate) return { label: 'No expiry date', tone: 'neutral' };

  const today = new Date().toISOString().slice(0, 10);
  const days = (Date.parse(expiryDate) - Date.parse(today)) / 86_400_000;

  if (days < 0) return { label: `Expired ${formatDate(expiryDate)}`, tone: 'danger' };
  if (days === 0) return { label: `${formatDate(expiryDate)} · Expires today`, tone: 'danger' };
  if (days <= 60) return { label: `${formatDate(expiryDate)} · Expires in ${days} day${days === 1 ? '' : 's'}`, tone: 'warning' };
  return { label: `Expires ${formatDate(expiryDate)}`, tone: 'safe' };
}

function recycleDaysLeft(deletedAtIso: string | null): number {
  const deleted = new Date(deletedAtIso ?? '');
  if (!Number.isFinite(deleted.getTime())) return 90;
  const elapsed = Math.floor((Date.now() - deleted.getTime()) / 86_400_000);
  return Math.max(0, 90 - elapsed);
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function fileExtension(fileName: string): string {
  const normalized = fileName.trim().toLowerCase();
  const dotIndex = normalized.lastIndexOf('.');
  return dotIndex >= 0 ? normalized.slice(dotIndex) : '';
}

function LinkedAssetIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 2 22 7.5v10L12 23 2 17.5v-10L12 2ZM2 7.5l10 5.4 10-5.4M12 13v10" />
  </svg>;
}

function LinkedAssetReview({ links, identifiers, onEdit, disabled, showTotal = false }: {
  showTotal?: boolean;
  identifiers: ReadonlyMap<string, string>;
  links: AssetLink[];
  onEdit?: () => void;
  disabled?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const box = panel.current;
    const button = trigger.current;
    if (!open || !box || !button) return;
    // Use the browser's top layer so scrollable cards and modal headers cannot clip the list.
    if (typeof box.showPopover === 'function') {
      box.setAttribute('popover', 'manual');
      box.showPopover();
    }
    function position() {
      if (!box || !button) return;
      const anchor = button.getBoundingClientRect();
      const gap = 10;
      const scale = box.getBoundingClientRect().width / box.offsetWidth || 1;
      const below = innerHeight - anchor.bottom - gap * 2;
      const above = anchor.top - gap * 2;
      const flip = below < Math.min(box.scrollHeight, 390) * scale && above > below;
      box.style.maxHeight = Math.max(110, (flip ? above : below) / scale) + 'px';
      const {width, height} = box.getBoundingClientRect();
      const left = Math.min(innerWidth - width - gap, anchor.left + (anchor.width - width) / 2);
      box.style.left = Math.max(gap, left) / scale + 'px';
      box.style.top = Math.max(gap, flip ? anchor.top - height - gap : anchor.bottom + gap) / scale + 'px';
      box.style.visibility = 'visible';
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !box?.contains(event.target) && !button?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button?.focus();
    }
    position();
    box.querySelector('button')?.focus({preventScroll:true});
    window.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [open]);

  return <>
    <button type="button" className={styles.moreAssets} ref={trigger} disabled={disabled}
      data-linked-assets-trigger aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)}>
      {showTotal ? <><LinkedAssetIcon />{links.length} linked assets</> : <>+{links.length - 1} more</>}
      <Icon name="chevron-down" />
    </button>
    {open && <span id={id} ref={panel} className={styles.assetReview} data-asset-review data-tooltip="" role="group" aria-label="Linked assets">
      <span className={styles.reviewHeading}>{links.length} linked assets
        <button type="button" aria-label="Close linked assets" onClick={() => { setOpen(false); trigger.current?.focus(); }}><Icon name="close" /></button>
      </span>
      <span className={styles.reviewList} data-native-scrollbar role="list" tabIndex={0}>
        {links.map(asset => (
          <span role="listitem" key={asset.id}>
            <i aria-hidden="true">✓</i>
            <span>{asset.title}{identifiers.has(asset.id) && <small>{identifiers.get(asset.id)}</small>}</span>
          </span>
        ))}
      </span>
      {onEdit && <button type="button" className={styles.reviewEdit} onClick={() => {
        setOpen(false);
        trigger.current?.focus();
        onEdit();
      }}><Icon name="edit" /> Edit selection</button>}
    </span>}
  </>;
}


function fileIdentity(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

async function readVaultResponse(response: Response, fallback: string): Promise<VaultResponse> {
  try {
    return await response.json() as VaultResponse;
  } catch {
    return {
      ok: false,
      error: response.status === 413
        ? 'That file is too large for the upload service. Remove it or choose a smaller file.'
        : fallback,
    };
  }
}

type ClientAsset = { id: string; title: string; client: string; detail?: string; serialNumber?: string; registrationNumber?: string; endpoint?: string };

type AssetUploadContext = {
  disposalReason?: string;
  disposalLabels?: Partial<Record<DocumentType, string>>;
  defaultType?: DocumentType;
  initialFiles?: File[];
  allowedTypes?: readonly string[];
  endpoint?: string;
  asset: AssetLink;
  onClose: () => void;
  onStage?: (documents: StagedAssetDocument[]) => void | Promise<void>;
  onUploaded?: (documents: VaultDocument[], outcome: { complete: boolean; totalUploaded: number }) => void | Promise<void>;
};

/** The vault wizard, opened in place from an asset card with its link fixed. */
export function AssetDocumentUploadFlow({ assetId, assetTitle, showNavigationArrows, endpoint, allowedTypes, disposalReason, defaultType, initialFiles, onClose, onUploaded, onStage }: {
  assetId: string;
  assetTitle: string;
  endpoint?: string;
  showNavigationArrows?: boolean;
  allowedTypes?: AssetUploadContext['allowedTypes'];
  disposalReason?: string;
  defaultType?: DocumentType;
  initialFiles?: File[];
  onClose: AssetUploadContext['onClose'];
  onUploaded?: AssetUploadContext['onUploaded'];
  onStage?: AssetUploadContext['onStage'];
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMounted(true);
    return () => trigger?.focus({ preventScroll: true });
  }, []);
  if (!mounted) return null;
  const disposalLabels = disposalReason ? disposalDocumentLabels(disposalReason) : undefined;
  return <DocumentsClient initialAssetId={assetId} showNavigationArrows={showNavigationArrows} uploadContext={{ asset: { id: assetId, title: assetTitle, meta: '' }, endpoint, allowedTypes, disposalReason, disposalLabels, defaultType, initialFiles, onClose, onUploaded, onStage }} />;
}

type DocumentsClientProps = {
  disposedRegisterId?: string;
  businessVault?: boolean;
  initialAssetId?: string;
  initialReturnTo?: string;
  initialDocumentId?: string;
  initialView?: VaultView;
  uploadContext?: AssetUploadContext;
  showNavigationArrows?: boolean;
};

export default function DocumentsClient({ disposedRegisterId, businessVault = false, initialDocumentId = '', initialView = 'documents', initialAssetId = '', initialReturnTo = '', uploadContext, showNavigationArrows = false }: DocumentsClientProps) {
  const disposed = disposedRegisterId !== undefined;
  const vaultUrl = useCallback((path: string) => {
    if (disposedRegisterId === undefined) return path;
    const scope = new URLSearchParams({scope:'disposed', registerId:disposedRegisterId});
    return path + (path.includes('?') ? '&' : '?') + scope.toString();
  }, [disposedRegisterId]);
  const desktop = useDesktopControls();
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [summary, setSummary] = useState<VaultSummary>(EMPTY_SUMMARY);
  const [assets, setAssets] = useState<AssetLink[]>([]);
  const [clientAsset, setClientAsset] = useState<ClientAsset | null>(null);
  const [clientSource, setClientSource] = useState<'shared' | 'registers'>('shared');
  const [clientOptions, setClientOptions] = useState<ClientAsset[]>([]);
  const [clientLoading, setClientLoading] = useState(false);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetLink | null>(uploadContext?.asset ?? null);
  const [view, setView] = useState<VaultView>(initialView);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VaultFilter | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [modalNotice, setModalNotice] = useState<Notice | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode | null>(uploadContext ? 'upload' : null);
  const [uploadStep, setUploadStep] = useState<DocumentSlide>('assets');
  const [selectionReturn, setSelectionReturn] = useState<{
    step: DocumentSlide; types: boolean; assetIds: string[];
  } | null>(null);
  const [editingDocument, setEditingDocument] = useState<VaultDocument | null>(null);
  const [sharingDocument, setSharingDocument] = useState<VaultDocument | null>(null);
  const [documentPendingDelete, setDocumentPendingDelete] = useState<VaultDocument | null>(null);
  const [draft, setDraft] = useState<DocumentDraft>(() => ({ ...createEmptyDraft(), documentType: uploadContext?.defaultType ?? '',
    category: getAccountDocumentType(uploadContext?.defaultType)?.category ?? '', title: uploadContext?.initialFiles?.length === 1 ? titleFromFileName(uploadContext.initialFiles[0].name) : '', assetIds: uploadContext?.asset.id ? [uploadContext.asset.id] : [] }));
  const [documentExpires, setDocumentExpires] = useState(false);
  const [filePage, setFilePage] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>(uploadContext?.initialFiles ?? []);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [assetSearch, setAssetSearch] = useState('');
  const [documentTypeSearch, setDocumentTypeSearch] = useState('');
  const [showDocumentTypeOptions, setShowDocumentTypeOptions] = useState(Boolean(uploadContext?.initialFiles?.length || uploadContext?.disposalLabels));
  const choosingClient = modalMode === 'upload' && uploadStep === 'clients';
  const showAssetPicker = choosingClient && !showDocumentTypeOptions || Boolean(modalMode && !showDocumentTypeOptions && uploadStep === 'assets' && !(modalMode === 'upload' && (initialAssetId || uploadContext)));
  useEffect(() => {
    if (!choosingClient) return;
    const controller = new AbortController();
    setClientLoading(true);
    setClientOptions([]);
    fetch(`/api/documents/client-assets?source=${clientSource}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load client assets.');
        const data = await response.json();
        if (!controller.signal.aborted) setClientOptions(data.assets);
      })
      .catch(() => { if (!controller.signal.aborted) setModalNotice({ tone: 'error', message: 'Could not load client assets. Go back and try again.' }); })
      .finally(() => { if (!controller.signal.aborted) setClientLoading(false); });
    return () => controller.abort();
  }, [choosingClient, clientSource]);

  function chooseClientSource(source: 'shared' | 'registers') {
    setClientSource(source);
    setClientOptions([]);
    setClientLoading(true);
    setModalNotice(null);
    setUploadStep('clients');
  }

  const clientEndpoint = modalMode === 'upload' ? uploadContext?.endpoint ?? clientAsset?.endpoint : undefined;
  const [summaryNavigation, setSummaryNavigation] = useState<SummaryNavigation>({
    hasOverflow: false,
    atStart: true,
    atEnd: true,
  });
  const requestSequence = useRef(0);
  const uploadKeys = useRef(new Map<File, string>());
  const totalUploadedRef = useRef(0);
  const summaryViewportRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLElement | null>(null);
  const uploadWizardBodyRef = useRef<HTMLDivElement | null>(null);
  const assetPickerModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLElement | null>(null);
  const documentTypeModalRef = useRef<HTMLElement | null>(null);
  const pageContentRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const busyRef = useRef(false);
  const showDocumentTypeOptionsRef = useRef(false);

  const loadDocuments = useCallback(async (targetView: VaultView, options: { quiet?: boolean } = {}) => {
    const sequence = ++requestSequence.current;
    if (!options.quiet) setLoading(true);

    try {
      const searchParams = new URLSearchParams();
      if (targetView === 'recycle-bin') searchParams.set('view', 'recycle-bin');
      if (initialAssetId) searchParams.set('assetId', initialAssetId);
      const query = searchParams.size ? `?${searchParams.toString()}` : '';
      const response = await desktop.request(vaultUrl(`/api/documents${query}`), { cache: 'no-store' });
      const data = await readVaultResponse(response, 'The Document Vault could not be loaded.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The Document Vault could not be loaded.');
      if (sequence !== requestSequence.current) return false;

      setLoadFailed(false);
      setDocuments(data.documents ?? []);
      setSummary(data.summary ?? EMPTY_SUMMARY);
      setAssets(data.assets ?? []);
      setSelectedAsset(data.selectedAsset ?? null);
      return true;
    } catch (error) {
      if (sequence !== requestSequence.current) return false;
      setLoadFailed(true);
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The Document Vault could not be loaded.',
      });
      return false;
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [initialAssetId, vaultUrl]);

  useEffect(() => {
    if (!uploadContext) void loadDocuments(view);
  }, [loadDocuments, view, uploadContext]);

  useEffect(() => {
    if (view !== 'documents' || loading || loadFailed || !summary.totalDocuments) return;
    const viewport = summaryViewportRef.current;
    if (!viewport) return;

    const updateNavigation = () => {
      const maxScrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      setSummaryNavigation({
        hasOverflow: maxScrollLeft > 2,
        atStart: viewport.scrollLeft <= 2,
        atEnd: viewport.scrollLeft >= maxScrollLeft - 2,
      });
    };

    const frame = window.requestAnimationFrame(updateNavigation);
    viewport.addEventListener('scroll', updateNavigation, { passive: true });
    window.addEventListener('resize', updateNavigation);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener('scroll', updateNavigation);
      window.removeEventListener('resize', updateNavigation);
    };
  }, [view, loading, loadFailed, summary.totalDocuments]);

  useEffect(() => {
    showDocumentTypeOptionsRef.current = showDocumentTypeOptions;
  }, [showDocumentTypeOptions]);

  useEffect(() => {
    if (!modalMode && !documentPendingDelete) return;

    const dialog = showDocumentTypeOptions
      ? documentTypeModalRef.current
      : showAssetPicker
      ? assetPickerModalRef.current
      : modalMode
        ? modalRef.current
        : deleteModalRef.current;
    const pageContent = pageContentRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog?.querySelector<HTMLElement>('[data-modal-initial-focus]')?.focus();
    pageContent?.setAttribute('inert', '');
    pageContent?.setAttribute('aria-hidden', 'true');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        if (modalMode && showDocumentTypeOptionsRef.current) {
          event.preventDefault();
          closeDocumentTypePicker();
          return;
        }
        setModalNotice(null);
        if (modalMode) closeModal();
        else setDocumentPendingDelete(null);
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      pageContent?.removeAttribute('inert');
      pageContent?.removeAttribute('aria-hidden');
      returnFocusRef.current?.focus();
    };
  }, [documentPendingDelete, modalMode, selectionReturn, showAssetPicker, showDocumentTypeOptions]);

  useEffect(() => {
    if (!modalMode || showAssetPicker) return undefined;
    const scrollFrame = window.requestAnimationFrame(() => {
      uploadWizardBodyRef.current?.scrollTo({ top: 0, left: 0 });
    });
    return () => window.cancelAnimationFrame(scrollFrame);
  }, [modalMode, showAssetPicker, uploadStep]);

  const assetIdentifiers = useMemo(() => {
    const byId = new Map(documents.flatMap(doc => doc.assetLinks).map(asset => [asset.id, asset]));
    for (const asset of assets) byId.set(asset.id, asset);
    const counts = new Map<string, number>();
    const key = (asset: AssetLink) => asset.title.trim().toLowerCase().replace(/\s+/g, ' ');
    for (const asset of byId.values()) counts.set(key(asset), (counts.get(key(asset)) ?? 0) + 1);
    const identifiers = new Map<string, string>();
    for (const asset of byId.values()) {
      if (counts.get(key(asset)) === 1) continue;
      const serial = asset.serialNumber?.trim();
      identifiers.set(asset.id, serial ? `Serial / VIN: ${serial}` : asset.detail?.trim() || 'No serial / VIN');
    }
    return identifiers;
  }, [assets, documents]);

  function assetLabel(asset: Pick<AssetLink, 'id' | 'title'>) {
    const identifier = assetIdentifiers.get(asset.id);
    return identifier ? `${asset.title} (${identifier})` : asset.title;
  }

  const serialByAssetId = useMemo(
    () => new Map(assets.map(asset => [asset.id, asset.serialNumber] as const)),
    [assets],
  );

  const filteredDocuments = useMemo(() => {
    const needle = search.trim().toLowerCase();

    return documents.filter((document) => {
      if (filter) {
        const matchesScope = filter.assetIds.length
          ? document.assetLinks.some(asset => filter.assetIds.includes(asset.id))
          : document.assetLinks.length === 0;
        if (!matchesScope || (filter.documentType && document.documentType !== filter.documentType)) return false;
      }
      if (!needle) return true;

      return [
        document.title,
        document.fileName,
        document.notes,
        getAccountDocumentTypeLabel(document.documentType) ?? '',
        categoryLabel(document.category),
        ...document.assetLinks.flatMap((asset) => [
          asset.title,
          asset.meta,
          serialByAssetId.get(asset.id) ?? asset.serialNumber ?? '',
        ]),
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [filter, documents, search, serialByAssetId]);

  let resultsLabel = view === 'recycle-bin' ? 'Recycle Bin' : initialAssetId ? 'Documents linked to this asset' : 'All documents';
  if (filter) {
    const firstAsset = assets.find(asset => asset.id === filter.assetIds[0]);
    const scopeLabel = filter.assetIds.length > 1 ? `${filter.assetIds.length} assets` : firstAsset ? assetLabel(firstAsset) : (filter.assetIds.length ? 'Asset documents' : 'General documents');
    resultsLabel = [scopeLabel, getAccountDocumentTypeLabel(filter.documentType)].filter(Boolean).join(' · ');
  }

  const [documentPage, setDocumentPage] = useState(1);
  const [documentPageSize, setDocumentPageSize] = useState<ListPageSize>(6);
  const resultsHeading = useRef<HTMLDivElement>(null);
  const pageCount = documentPageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredDocuments.length / documentPageSize));
  const currentPage = Math.min(documentPage, pageCount);

  useEffect(() => { setDocumentPage(1); }, [search, filter, view, initialAssetId, disposedRegisterId]);
  useEffect(() => {
    if (documentPage > pageCount) setDocumentPage(pageCount);
  }, [documentPage, pageCount]);

  function changeDocumentPage(page: number) {
    setOpenDocumentId(null);
    setDocumentPage(page);
    requestAnimationFrame(() => resultsHeading.current?.scrollIntoView({ block: 'start' }));
  }

  // Count individual files in category order, even when a folder spans two pages.
  const groupedDocuments = useMemo(() => {
    const start = documentPageSize === 'all' ? 0 : (currentPage - 1) * documentPageSize;
    const end = documentPageSize === 'all' ? filteredDocuments.length : start + documentPageSize;
    let offset = 0;
    return CATEGORY_OPTIONS.flatMap(option => {
      const files = filteredDocuments.filter(document => document.category === option.value);
      const documents = files.slice(Math.max(0, start - offset), Math.max(0, end - offset));
      offset += files.length;
      return documents.length ? [{ ...option, documents }] : [];
    });
  }, [filteredDocuments, currentPage, documentPageSize]);

  // Resolve once against the authorised list in the same order used by pagination.
  const pendingDocument = useRef(initialDocumentId);
  useEffect(() => {
    const id = pendingDocument.current;
    if (!id || loading || loadFailed) return;
    pendingDocument.current = '';
    const index = CATEGORY_OPTIONS.flatMap(option =>
      filteredDocuments.filter(file => file.category === option.value)
    ).findIndex(file => file.id === id);
    if (index < 0) {
      setNotice({ tone: 'error', message: 'This document is no longer available in this view.' });
      return;
    }
    setDocumentPage(documentPageSize === 'all' ? 1 : Math.floor(index / documentPageSize) + 1);
    setOpenDocumentId(id);
  }, [loading, loadFailed, filteredDocuments, documentPageSize]);

  const openCard = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!openDocumentId || openDocumentId !== initialDocumentId) return;
    const folder = openCard.current?.closest('details');
    if (folder) folder.open = true;
    openCard.current?.querySelector<HTMLButtonElement>('button[aria-controls^="document-details-"]')?.focus({ preventScroll: true });
  }, [openDocumentId, initialDocumentId]);

  useEffect(() => {
    if (!openDocumentId) return;
    const card = openCard.current;
    // Filtering, deleting or moving a document can remove the active card.
    if (!card || card.closest('details:not([open])')) {
      setOpenDocumentId(null);
      return;
    }
    if (modalMode || documentPendingDelete || sharingDocument) return;
    function dismiss(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
      card?.querySelector<HTMLButtonElement>('button[aria-controls^="document-details-"]')?.focus({ preventScroll: true });
      setOpenDocumentId(null);
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [openDocumentId, groupedDocuments, loading, modalMode, documentPendingDelete, sharingDocument]);

  useEffect(() => {
    if (openDocumentId) openCard.current?.scrollIntoView({ block: 'nearest' });
  }, [openDocumentId]);

  const filteredAssets = useMemo(() => {
    const needle = assetSearch.trim().toLowerCase();
    const matching = !needle ? assets : assets.filter((asset) => [
      asset.title,
      asset.meta,
      asset.detail,
      asset.categoryLabel,
      asset.methodLabel,
      asset.currentValue,
      asset.serialNumber,
    ].join(' ').toLowerCase().includes(needle));
    if (modalMode === 'filter' || !draft.assetIds.length) return matching;
    const selected = new Set(draft.assetIds);
    return [...matching.filter(asset => selected.has(asset.id)), ...matching.filter(asset => !selected.has(asset.id))];
  }, [assetSearch, assets, draft.assetIds, modalMode]);

  const allFilteredAssetsSelected = filteredAssets.length > 0
    && filteredAssets.every((asset) => draft.assetIds.includes(asset.id));

  const [typeGroup, setTypeGroup] = useState<DocumentCategory | null>(null);
  const typeScope = uploadContext || draft.assetIds.length ? 'asset' : 'general';
  const firstAssetId = draft.assetIds[0];
  const contextAsset = uploadContext?.asset ?? clientAsset ?? (selectedAsset?.id === firstAssetId ? selectedAsset
    : assets.find(asset => asset.id === firstAssetId) ?? editingDocument?.assetLinks.find(asset => asset.id === firstAssetId));
  const draftLinks = useMemo(() => {
    const byId = new Map([...(editingDocument?.assetLinks ?? []), ...assets].map(asset => [asset.id, asset] as const));
    return draft.assetIds.map(id => byId.get(id) ?? { id, title: 'Unavailable asset', meta: '' });
  }, [assets, editingDocument, draft.assetIds]);
  const assetSubheader = contextAsset && (
    <p className={styles.assetSubheader}>
      <strong>{clientAsset && `${clientAsset.client} · `}{clientAsset ? clientAsset.title : assetLabel(contextAsset)}</strong>
      {draftLinks.length > 1 && <LinkedAssetReview identifiers={assetIdentifiers} links={draftLinks} disabled={busy}
        onEdit={modalMode === 'edit' || (modalMode === 'upload' && !initialAssetId && !uploadContext && !clientAsset)
          ? reviewSelection : undefined} />}
    </p>
  );
  const editTypeLabel = draft.documentType
    ? uploadContext?.disposalLabels?.[draft.documentType] ?? shortTypeLabels[draft.documentType] ?? getAccountDocumentTypeLabel(draft.documentType)
    : 'Unclassified';
  const editTypeIcon = draft.documentType === 'service-record' ? 'service_plan' : documentIcons[draft.category || 'other'];
  const typeQuery = documentTypeSearch.trim().toLowerCase();
  const retainedEditType = modalMode === 'edit' && Boolean(editingDocument?.assetLinks.length) === Boolean(draft.assetIds.length)
    ? editingDocument?.documentType : null;
  const filteredDocumentTypes = ACCOUNT_DOCUMENT_TYPES.filter(option => {
    if (option.value === 'sales-invoice' && !uploadContext?.disposalLabels) return false;
    if (uploadContext?.disposalLabels && !uploadContext.disposalLabels[option.value]) return false;
    if (uploadContext?.allowedTypes && !uploadContext.allowedTypes.includes(option.value)) return false;
    if (!uploadContext?.allowedTypes && !uploadContext?.disposalLabels && clientEndpoint && isAssetInvoiceType(option.value)) return false;
    const currentEditType = option.value === retainedEditType;
    if (!currentEditType && option.scope !== 'both' && option.scope !== typeScope) return false;
    if (typeGroup && option.category !== typeGroup) return false;
    return !typeQuery || [uploadContext?.disposalLabels?.[option.value], shortTypeLabels[option.value], option.label, option.value, option.description,
      assetTypeGroups[option.category], ACCOUNT_DOCUMENT_CATEGORY_LABELS[option.category], ...option.keywords]
      .some(label => label?.toLowerCase().includes(typeQuery));
  });
  const showTypeGroups = !uploadContext?.disposalLabels && typeScope === 'asset' && !typeGroup && (!typeQuery || filteredDocumentTypes.length > 12);
  const visibleGroups = showTypeGroups
    ? (Object.keys(assetTypeGroups) as DocumentCategory[]).filter(group => filteredDocumentTypes.some(option => option.category === group))
    : [];
  const visibleTypes = showTypeGroups
    ? filteredDocumentTypes.filter(option => !assetTypeGroups[option.category])
    : filteredDocumentTypes;

  const selectedFilesBytes = useMemo(
    () => selectedFiles.reduce((total, file) => total + file.size, 0),
    [selectedFiles],
  );
  const activeCategoryCount = useMemo(
    () => new Set(documents.map((document) => document.category)).size,
    [documents],
  );
  const accountLevelDocuments = Math.max(0, summary.totalDocuments - summary.linkedDocuments);
  const hasDocumentsInView = documents.length > 0;
  const finalSlide = uploadStep === 'details';
  const advanceIcon = finalSlide ? (modalMode === 'upload' ? 'upload' : 'edit') : (showNavigationArrows ? 'chevron-right' : null);
  const currentFilePage = Math.min(filePage, Math.max(0, selectedFiles.length - 1));

  const fileNavigation = (label: string) => selectedFiles.length > 1 && (
    <nav className={styles.filePages} aria-label={label}>
      <button type="button" aria-label="Previous file" disabled={!currentFilePage} onClick={() => setFilePage(currentFilePage - 1)}>
        {uploadContext?.disposalLabels ? 'Previous' : 'Previous file'}
      </button>
      <div className={styles.filePosition} aria-live="polite" aria-atomic="true">
        File {currentFilePage + 1} of {selectedFiles.length}
        <div aria-hidden="true">{selectedFiles.map((file, index) => (
          <span key={fileIdentity(file)} data-current={index === currentFilePage || undefined} />
        ))}</div>
      </div>
      <button type="button" aria-label="Next file" disabled={currentFilePage + 1 >= selectedFiles.length} onClick={() => setFilePage(currentFilePage + 1)}>
        {uploadContext?.disposalLabels ? 'Next' : 'Next file'}
      </button>
    </nav>
  );
  const reviewFile = modalMode === 'upload' && selectedFiles[currentFilePage] && <div className={styles.reviewFile}>
    <div className={styles.fileQueueIcon}><Icon name="document" /></div>
    <span><strong title={selectedFiles[currentFilePage].name}>{selectedFiles[currentFilePage].name}</strong><small>
      {formatBytes(selectedFiles[currentFilePage].size)}{draft.documentType && ` · ${getAccountDocumentTypeLabel(draft.documentType)}`}
    </small></span>
    <PendingDocumentPreviewButton file={selectedFiles[currentFilePage]} icon={<Icon name="eye" />} />
    {fileNavigation('Review files')}
  </div>;

  function documentActionLabel() {
    if (uploadProgress) return `Uploading ${uploadProgress.current} of ${uploadProgress.total}…`;
    if (busy) return 'Saving…';
    if (selectionReturn) return 'Apply selection';
    if (modalMode === 'edit' && uploadStep === 'scope') return 'Skip';
    if (!finalSlide) return 'Next';
    if (uploadContext?.onStage) return selectedFiles.length > 1 ? 'Add documents' : 'Add document';
    if (modalMode === 'edit') return 'Save changes';
    return selectedFiles.length > 1 ? `Upload ${selectedFiles.length} documents` : 'Upload document';
  }

  function switchView(nextView: VaultView) {
    if (busyRef.current || loading) return;
    // Clear the old rows and count in the same render as the new heading.
    setLoading(true);
    setOpenDocumentId(null);
    setDocuments([]);
    setSummary(EMPTY_SUMMARY);
    setView(nextView);
    setFilter(null);
    setSearch('');
    setNotice(null);
  }

  function openUploadModal() {
    if (!desktop.allow('uploadDocuments')) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingDocument(null);
    setClientAsset(null);
    uploadKeys.current.clear();
    totalUploadedRef.current = 0;
    setDocumentExpires(false);
    setDraft({
      ...createEmptyDraft(),
      assetIds: initialAssetId ? [initialAssetId] : [],
    });
    setSelectedFiles([]);
    setFilePage(0);
    setUploadProgress(null);
    setAssetSearch('');
    setDocumentTypeSearch('');
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep(disposed || initialAssetId || desktop.workspace ? 'assets' : businessVault ? 'destination' : 'scope');
    setTypeGroup(null);
    setModalMode('upload');
    setNotice(null);
  }

  function openEditModal(document: VaultDocument, chooseAssets = false) {
    if (desktop.workspace) { desktop.unavailable(); return; }
    returnFocusRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    setClientAsset(null);
    setEditingDocument(document);
    setDocumentExpires(Boolean(document.expiryDate));
    setDraft({
      title: document.title,
      category: document.category,
      documentType: document.documentType ?? '',
      notes: document.notes,
      expiryDate: document.expiryDate ?? '',
      assetIds: document.assetLinks.map((asset) => asset.id),
    });
    setSelectedFiles([]);
    setFilePage(0);
    setUploadProgress(null);
    setAssetSearch('');
    setDocumentTypeSearch('');
    setTypeGroup(null);
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep(chooseAssets ? 'assets' : 'scope');
    setModalMode('edit');
    setNotice(null);
  }

  function openFilterModal() {
    if (busyRef.current || loading || loadFailed || !hasDocumentsInView) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingDocument(null);
    setClientAsset(null);
    setDraft({ ...createEmptyDraft(), assetIds: filter?.assetIds ?? [], documentType: filter?.documentType ?? '' });
    setAssetSearch('');
    setDocumentTypeSearch('');
    setTypeGroup(null);
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep(disposed ? 'assets' : 'scope');
    setModalMode('filter');
  }

  function clearDocumentFilters() {
    setFilter(null);
    closeModal();
  }

  function applyFilter(documentType: DocumentType | null) {
    setFilter({ assetIds: draft.assetIds, documentType });
    closeModal();
  }

  function requestDocumentDelete(document: VaultDocument) {
    if (busyRef.current) return;
    returnFocusRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    setModalNotice(null);
    setDocumentPendingDelete(document);
  }

  function updateDraft<K extends keyof DocumentDraft>(key: K, value: DocumentDraft[K]) {
    if (key === 'notes' && typeof value === 'string' && value.trim() && modalNotice?.message === OTHER_NOTES_REQUIRED) {
      setModalNotice(null);
    }
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function selectDocumentType(documentType: DocumentType) {
    if (modalMode === 'filter') return updateDraft('documentType', documentType);
    const option = getAccountDocumentType(documentType);
    if (!option) return;
    if (option.value !== 'other' && modalNotice?.message === OTHER_NOTES_REQUIRED) setModalNotice(null);
    setDraft((current) => ({
      ...current,
      ...(uploadContext?.disposalLabels && (!current.title.trim() || (current.documentType && current.title === uploadContext.disposalLabels[current.documentType])) ? { title: documentType === 'other' ? '' : uploadContext.disposalLabels[documentType] || '' } : {}),
      documentType: option.value,
      category: option.category,
    }));
    setShowDocumentTypeOptions(false);
    setUploadStep(modalMode === 'edit' || (uploadContext?.initialFiles?.length && selectedFiles.length) ? 'details' : 'files');
  }

  function closeDocumentTypePicker() {
    if ((uploadContext?.initialFiles?.length || uploadContext?.disposalLabels) && uploadStep === 'assets') { closeModal(); return; }
    showDocumentTypeOptionsRef.current = false;
    setShowDocumentTypeOptions(false);
  }

  function setOperationBusy(nextBusy: boolean) {
    busyRef.current = nextBusy;
    setBusy(nextBusy);
  }

  function addSelectedFiles(files: File[]) {
    if (busy || !files.length) return;

    const unsupported: File[] = [];
    const empty: File[] = [];
    const oversized: File[] = [];
    const validFiles: File[] = [];

    for (const file of files) {
      if (!file.size) empty.push(file);
      else if (!ALLOWED_DOCUMENT_EXTENSIONS.has(fileExtension(file.name))) unsupported.push(file);
      else if (file.size > MAX_DOCUMENT_FILE_BYTES) oversized.push(file);
      else validFiles.push(file);
    }

    const existingIds = new Set(selectedFiles.map(fileIdentity));
    const deduplicated = validFiles.filter((file) => {
      const identity = fileIdentity(file);
      if (existingIds.has(identity)) return false;
      existingIds.add(identity);
      return true;
    });
    const duplicateCount = validFiles.length - deduplicated.length;
    const availableSlots = Math.max(0, MAX_DOCUMENT_FILES_PER_BATCH - selectedFiles.length);
    const withinCount = deduplicated.slice(0, availableSlots);
    const countOverflow = deduplicated.length - withinCount.length;
    let runningBytes = selectedFilesBytes;
    const accepted: File[] = [];
    let batchOverflow = 0;

    for (const file of withinCount) {
      if (runningBytes + file.size > MAX_DOCUMENT_BATCH_BYTES) {
        batchOverflow += 1;
        continue;
      }
      accepted.push(file);
      runningBytes += file.size;
    }

    const nextFiles = [...selectedFiles, ...accepted];
    setSelectedFiles(nextFiles);
    if (nextFiles.length === 1 && !draft.title.trim()) {
      updateDraft('title', titleFromFileName(nextFiles[0].name));
    }

    const issues: string[] = [];
    if (unsupported.length) issues.push(`${unsupported.length} unsupported ${unsupported.length === 1 ? 'file was' : 'files were'} skipped`);
    if (empty.length) issues.push(`${empty.length} empty ${empty.length === 1 ? 'file was' : 'files were'} skipped`);
    if (oversized.length) issues.push(`${oversized.length} ${oversized.length === 1 ? 'file exceeds' : 'files exceed'} 25 MB`);
    if (duplicateCount) issues.push(`${duplicateCount} duplicate ${duplicateCount === 1 ? 'was' : 'files were'} skipped`);
    if (countOverflow) issues.push(`only ${MAX_DOCUMENT_FILES_PER_BATCH} files can be added per batch`);
    if (batchOverflow) issues.push(`the batch may not exceed ${formatBytes(MAX_DOCUMENT_BATCH_BYTES)}`);
    setModalNotice(issues.length ? { tone: 'error', message: `${issues.join('. ')}.` } : null);
  }

  function removeSelectedFile(file: File) {
    const identity = fileIdentity(file);
    const nextFiles = selectedFiles.filter((candidate) => fileIdentity(candidate) !== identity);
    setSelectedFiles(nextFiles);
    setModalNotice(null);
    if (nextFiles.length === 1) updateDraft('title', titleFromFileName(nextFiles[0].name));
    if (!nextFiles.length) updateDraft('title', '');
  }

  function clearSelectedFiles() {
    setSelectedFiles([]);
    setFilePage(0);
    setModalNotice(null);
    updateDraft('title', '');
  }

  function reviewSelection() {
    setSelectionReturn({ step: uploadStep, types: showDocumentTypeOptions, assetIds: draft.assetIds });
    setAssetSearch('');
    setShowDocumentTypeOptions(false);
    setUploadStep('assets');
  }

  function finishSelection(cancel: boolean) {
    if (!selectionReturn) return;
    if (cancel) updateDraft('assetIds', selectionReturn.assetIds);
    setUploadStep(selectionReturn.step);
    setShowDocumentTypeOptions(selectionReturn.types);
    setSelectionReturn(null);
  }

  function toggleAsset(assetId: string) {
    if (busy) return;
    setDraft((current) => ({
      ...current,
      assetIds: current.assetIds.includes(assetId)
        ? current.assetIds.filter((id) => id !== assetId)
        : [...current.assetIds, assetId],
    }));
  }

  function toggleAllFilteredAssets() {
    if (busyRef.current || !filteredAssets.length) return;
    const matchingAssetIds = filteredAssets.map((asset) => asset.id);
    setDraft((current) => ({
      ...current,
      assetIds: matchingAssetIds.every(id => current.assetIds.includes(id))
        ? current.assetIds.filter(id => !matchingAssetIds.includes(id))
        : Array.from(new Set([...current.assetIds, ...matchingAssetIds])),
    }));
  }

  function scrollSummary(direction: -1 | 1) {
    const viewport = summaryViewportRef.current;
    if (!viewport) return;
    viewport.scrollBy({ left: direction * Math.max(320, viewport.clientWidth * 0.88), behavior: 'smooth' });
  }

  function validateDocumentDetails(): boolean {
    if (modalMode === 'upload' && !draft.documentType) {
      setModalNotice({ tone: 'error', message: 'Choose the document type before continuing.' });
      setShowDocumentTypeOptions(true);
      return false;
    }
    if (!draft.category) {
      setModalNotice({ tone: 'error', message: 'Choose the document type that best fits these documents.' });
      return false;
    }
    if (draft.documentType === 'other' && !draft.notes.trim()) {
      setModalNotice({ tone: 'error', message: OTHER_NOTES_REQUIRED });
      return false;
    }
    if (modalMode === 'edit' && !draft.title.trim()) {
      setModalNotice({ tone: 'error', message: 'Add a clear document title.' });
      return false;
    }
    return true;
  }

  function continueDocumentFlow() {
    setModalNotice(null);
    if (modalMode === 'edit' && uploadStep === 'scope') {
      const type = getAccountDocumentType(draft.documentType);
      if (type && type.scope !== 'both' && type.scope !== typeScope
          && type.value !== retainedEditType) {
        setDocumentTypeSearch('');
        setTypeGroup(null);
        setShowDocumentTypeOptions(true);
      } else setUploadStep('details');
    } else if (uploadStep === 'assets') {
      if (!uploadContext && !draft.assetIds.length) {
        setModalNotice({ tone: 'error', message: 'Choose at least one asset.' });
        return;
      }
      if (selectionReturn) return finishSelection(false);
      setDocumentTypeSearch('');
      setTypeGroup(null);
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'files') {
      if (modalMode === 'upload' && !selectedFiles.length) {
        setModalNotice({ tone: 'error', message: 'Select at least one document before continuing.' });
        return;
      }
      setUploadStep('details');
    }
  }

  function returnToPreviousUploadStep() {
    setModalNotice(null);
    if (selectionReturn) return finishSelection(true);
    if (uploadStep === 'details' && uploadContext?.initialFiles?.length) {
      setDocumentTypeSearch('');
      setTypeGroup(null);
      setUploadStep('assets');
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'details') setUploadStep(modalMode === 'edit' ? 'scope' : 'files');
    else if (uploadStep === 'files') {
      setUploadStep(clientAsset ? 'clients' : draft.assetIds.length ? 'assets' : 'scope');
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'client-source' || uploadStep === 'clients' || (businessVault && uploadStep === 'scope')) {
      setClientAsset(null);
      updateDraft('assetIds', []);
      setAssetSearch('');
      setUploadStep(uploadStep === 'clients' ? 'client-source' : 'destination');
    } else if (disposed && uploadStep === 'assets' && modalMode !== 'edit') closeModal();
    else if (modalMode !== 'upload' || (!initialAssetId && !desktop.workspace)) setUploadStep('scope');
    else closeModal();
  }

  async function submitDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalMode || busyRef.current) return;

    if (!finalSlide) {
      continueDocumentFlow();
      return;
    }

    if (modalMode === 'filter') return;
    if (!validateDocumentDetails()) {
      setUploadStep('details');
      return;
    }
    if (modalMode === 'upload' && !selectedFiles.length) {
      setModalNotice({ tone: 'error', message: 'Select at least one document to upload.' });
      return;
    }

    setOperationBusy(true);
    setModalNotice(null);
    setNotice(null);

    try {
      if (modalMode === 'upload') {
        const filesToUpload = [...selectedFiles];
        const typeOption = getAccountDocumentType(draft.documentType);
        if (!typeOption) throw Error('Choose a document type.');
        const {category, value:documentType} = typeOption;
        if (filesToUpload.length > MAX_DOCUMENT_FILES_PER_BATCH || selectedFilesBytes > MAX_DOCUMENT_BATCH_BYTES
          || filesToUpload.some(file => !file.size || file.size > MAX_DOCUMENT_FILE_BYTES || !ALLOWED_DOCUMENT_EXTENSIONS.has(fileExtension(file.name)))) {
          throw Error('Choose a supported file within the upload limits.');
        }
        function describeFile(file: File): StagedAssetDocument {
          if (!uploadKeys.current.has(file)) uploadKeys.current.set(file, crypto.randomUUID());
          return {
            file, requestId:uploadKeys.current.get(file)!, category, documentType,
            title:(filesToUpload.length === 1 && draft.title.trim()) || titleFromFileName(file.name) || file.name,
            notes:draft.notes.trim(), expiryDate:draft.expiryDate,
          };
        }
        if (uploadContext?.onStage) {
          await uploadContext.onStage(filesToUpload.map(describeFile));
          setOperationBusy(false);
          setModalMode(null);
          return;
        }
        if (uploadContext?.disposalReason) throw Error('Reopen the disposal to attach these documents.');
        if (uploadContext && !uploadContext.asset.id) throw Error('Save the asset before uploading documents.');
        const failures: Array<{ file: File; message: string }> = [];
        let uploadedCount = 0;
        const uploadedDocuments: VaultDocument[] = [];

        for (let index = 0; index < filesToUpload.length; index += 1) {
          const file = filesToUpload[index];
          setUploadProgress({ current: index + 1, total: filesToUpload.length });

          try {
            const formData = stagedDocumentFormData(describeFile(file),uploadContext?.asset.id ?? draft.assetIds);
            const request: RequestInit = {method:'POST',body:formData};
            const response = clientEndpoint
              ? await fetch(clientEndpoint, request)
              : await desktop.request(vaultUrl('/api/documents'), request);
            const data = await readVaultResponse(response, `${file.name} could not be saved.`);
            if (!response.ok || !data.ok) throw new Error(data.error || `${file.name} could not be saved.`);
            uploadedCount += 1;
            if (data.document && !clientEndpoint) uploadedDocuments.push(data.document);
          } catch (error) {
            failures.push({
              file,
              message: error instanceof Error ? error.message : `${file.name} could not be saved.`,
            });
          }
        }

        totalUploadedRef.current += uploadedCount;
        // Remove successful files before refreshing, so a refresh failure cannot upload them again.
        if (uploadContext) setSelectedFiles(failures.map((failure) => failure.file));
        const refreshSucceeded = uploadedCount && !uploadContext
          ? await loadDocuments('documents', { quiet: true })
          : true;
        if (uploadContext && uploadedCount) {
          try {
            await uploadContext.onUploaded?.(uploadedDocuments, {
              complete: failures.length === 0,
              totalUploaded: totalUploadedRef.current,
            });
          } catch {
            setModalNotice({ tone: 'error', message: 'Documents were saved, but the asset could not refresh. Close and reopen its documents to see them.' });
            return;
          }
        }

        if (failures.length) {
          const failedFiles = failures.map((failure) => failure.file);
          setSelectedFiles(failedFiles);
          if (filesToUpload.length > 1 && failedFiles.length === 1) {
            updateDraft('title', titleFromFileName(failedFiles[0].name));
          }
          setModalNotice({
            tone: 'error',
            message: `${uploadedCount} of ${filesToUpload.length} uploaded. ${failures.length} ${failures.length === 1 ? 'file remains' : 'files remain'} ready to retry. ${failures[0].message}`,
          });
          return;
        }

        setOperationBusy(false);
        setModalMode(null);
        setEditingDocument(null);
        setSelectedFiles([]);
        setFilePage(0);
        if (refreshSucceeded) {
          setNotice({
            tone: 'success',
            message: clientAsset ? `Saved to ${clientAsset.client} · ${clientAsset.title}.` : `${uploadedCount} ${uploadedCount === 1 ? 'document' : 'documents'} added to your vault.`,
          });
        }
      } else {
        const response = await desktop.request(vaultUrl(`/api/documents/${encodeURIComponent(editingDocument?.id ?? '')}`), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
        const data = await readVaultResponse(response, 'The document could not be saved.');
        if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be saved.');

        setOperationBusy(false);
        setModalMode(null);
        setEditingDocument(null);
        setNotice({ tone: 'success', message: 'Document details updated.' });
        await loadDocuments('documents', { quiet: true });
      }
    } catch (error) {
      setModalNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The document could not be saved.',
      });
    } finally {
      setUploadProgress(null);
      setOperationBusy(false);
    }
  }

  function closeModal() {
    if (busyRef.current) return;
    setModalNotice(null);
    if (selectionReturn) return finishSelection(true);
    setShowDocumentTypeOptions(false);
    setModalMode(null);
    uploadContext?.onClose();
  }

  async function moveToRecycleBin() {
    const document = documentPendingDelete;
    if (!document || busyRef.current) return;

    setOperationBusy(true);
    setNotice(null);
    setModalNotice(null);
    try {
      const response = await desktop.request(vaultUrl(`/api/documents/${encodeURIComponent(document.id)}`), { method: 'DELETE' });
      const data = await readVaultResponse(response, 'The document could not be moved.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be moved.');

      setDocumentPendingDelete(null);
      setNotice({ tone: 'success', message: 'Document moved to the Recycle Bin.' });
      await loadDocuments('documents', { quiet: true });
    } catch (error) {
      setModalNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The document could not be moved.' });
    } finally {
      setOperationBusy(false);
    }
  }

  async function permanentlyDeleteDocument() {
    const document = documentPendingDelete;
    if (!document || view !== 'recycle-bin' || busyRef.current) return;

    setOperationBusy(true);
    setNotice(null);
    setModalNotice(null);
    try {
      const response = await desktop.request(vaultUrl(`/api/documents/${encodeURIComponent(document.id)}?permanent=1`), { method: 'DELETE' });
      const data = await readVaultResponse(response, 'The document could not be permanently deleted.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be permanently deleted.');

      setDocumentPendingDelete(null);
      setNotice({ tone: 'success', message: 'Document permanently deleted.' });
      await loadDocuments('recycle-bin', { quiet: true });
    } catch (error) {
      setModalNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The document could not be permanently deleted.',
      });
    } finally {
      setOperationBusy(false);
    }
  }

  async function restoreDocument(document: VaultDocument) {
    setOperationBusy(true);
    setNotice(null);
    try {
      const response = await desktop.request(vaultUrl(`/api/documents/${encodeURIComponent(document.id)}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      });
      const data = await readVaultResponse(response, 'The document could not be restored.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be restored.');

      setNotice({ tone: 'success', message: 'Document restored to your vault.' });
      await loadDocuments('recycle-bin', { quiet: true });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The document could not be restored.' });
    } finally {
      setOperationBusy(false);
    }
  }

  function renderDocumentCard(document: VaultDocument) {
    const isOpen = openDocumentId === document.id;
    const asset = document.assetLinks.length === 1 ? document.assetLinks[0] : undefined;
    const serial = asset && (asset.serialNumber?.trim() || serialByAssetId.get(asset.id)?.trim());
    const identifier = asset && (serial ? `Serial / VIN: ${serial}` : assetIdentifiers.get(asset.id));
    const expiry = documentExpiryState(document.expiryDate);
    const downloadUrl = desktop.url(vaultUrl(`/api/documents/${encodeURIComponent(document.id)}/download`));
    const isDeleted = view === 'recycle-bin';
    const toggleCard = () => setOpenDocumentId(current => current === document.id ? null : document.id);
    return (
      <article key={document.id} ref={isOpen ? openCard : undefined} data-document-open={isOpen || undefined} className={styles.documentCard} data-expiry-attention={!isDeleted && (expiry.tone === 'warning' || expiry.tone === 'danger') || undefined}
        onClick={event => {
          const target = event.target;
          if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
          if (target.closest('button, a, input, select, textarea, label, summary, [role="button"], [contenteditable], [popover], [data-asset-review]')) return;
          if (!window.getSelection()?.toString()) toggleCard();
        }}>
        <span hidden aria-hidden="true" data-tooltip={isOpen ? 'Close card' : 'Open card'} />
        <div className={styles.documentBody}>
          <div className={styles.documentTitleRow}>
            <div className={styles.fileMark} aria-hidden="true">
              <VaultFileIcon document={document} />
              <span>{document.fileName.split('.').pop()?.slice(0, 4).toUpperCase() || 'FILE'}</span>
            </div>
            <div className={styles.documentHeadingCopy}>
              <h3>{document.title}</h3>
              <p>{getAccountDocumentTypeLabel(document.documentType) ?? categoryLabel(document.category)}</p>
            </div>
            {!isDeleted && (
              <div className={styles.cardDetail}>
                {document.assetLinks.length > 1 ? (
                  <LinkedAssetReview showTotal identifiers={assetIdentifiers} links={document.assetLinks} disabled={busy}
                    onEdit={desktop.workspace || document.sharedOutsideRegister ? undefined : () => openEditModal(document, true)} />
                ) : asset ? (
                  <>
                    <span>Linked asset</span>
                    <strong>
                      <LinkedAssetIcon />
                      <span>{asset.title}{identifier && <small>{identifier}</small>}</span>
                    </strong>
                  </>
                ) : <strong>General document</strong>}
              </div>
            )}
            <button type="button" className={styles.disclosureAction} aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Close' : 'View details for'} ${document.title}`}
              aria-controls={`document-details-${document.id}`}
              onClick={toggleCard}>
              <Icon name="chevron-down" /> {isOpen ? 'Close' : 'View details'}
            </button>
          </div>

        </div>
        <div id={`document-details-${document.id}`} hidden={!isOpen} className={styles.documentDetails}>
          <div className={styles.documentFacts}>
            <div>
              <span>File name</span>
              <strong className={styles.fileName} title={document.fileName}>{document.fileName}</strong>
            </div>
            <div>
              <span>File size</span>
              <strong>{formatBytes(document.byteSize)}</strong>
            </div>
            <div>
              <span>Date added</span>
              <strong>{formatDate(document.createdAtIso)}</strong>
            </div>
            <div>
              <span>Expiry date</span>
              <strong data-tone={expiry.tone}>{expiry.label}</strong>
            </div>
            {isDeleted && <div><span>Recycle Bin</span><strong>{recycleDaysLeft(document.deletedAtIso)} days left</strong></div>}
          </div>

          {document.notes ? <div className={styles.documentNoteSection}>
            <span className={styles.assetLinkLabel}><Icon name="document" /> Notes</span>
            <p className={styles.documentNotes}>{document.notes}</p>
          </div> : null}

          {isDeleted && <div className={styles.assetLinkRow}>
            <span className={styles.assetLinkLabel}><Icon name="link" /> Linked assets</span>
            <span className={styles.linkedAssetNames}>
              {document.assetLinks.length
                ? document.assetLinks.map(assetLabel).join(' · ')
                : 'Account-level document'}
            </span>
          </div>}

          <div className={styles.documentActions} data-recycle-actions={isDeleted ? 'true' : undefined}>
            <SavedDocumentPreviewButton href={downloadUrl} name={document.fileName} className={`${styles.actionButton} ${styles.previewButton}`}><Icon name="eye" /> Preview</SavedDocumentPreviewButton>
            <DocumentFileLink href={`${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}download=1`} className={`${styles.actionButton} ${styles.downloadButton}`} download>
              <Icon name="download" /> Download
            </DocumentFileLink>
            {!isDeleted && !desktop.workspace && !document.sharedOutsideRegister && (
              <RegisterShareButton className={`${styles.actionButton} ${styles.shareButton}`} aria-haspopup="dialog"
                aria-label={`Share ${document.title}`} onClick={() => setSharingDocument(document)} />
            )}
            {document.sharedOutsideRegister ? (
              <a className={`${styles.actionButton} ${styles.editButton} ${styles.manageVaultButton}`}
                href={`/documents?documentId=${encodeURIComponent(document.id)}${isDeleted ? '&view=recycle-bin' : ''}`}>
                <Icon name="folder" /> Manage in Document Vault
              </a>
            ) : isDeleted ? (
              <>
                <button type="button" className={styles.restoreButton} disabled={busy} onClick={() => void restoreDocument(document)}>
                  <Icon name="restore" /> Restore
                </button>
                <button type="button" className={styles.trashButton} disabled={busy} onClick={() => requestDocumentDelete(document)} aria-label={`Permanently delete ${document.title}`}>
                  <Icon name="trash" /> Delete
                </button>
              </>
            ) : (
              <>
                <button type="button" className={`${styles.actionButton} ${styles.editButton}`} disabled={busy} onClick={() => openEditModal(document)}>
                  <Icon name="edit" /> Edit
                </button>
                <button type="button" className={styles.trashButton} disabled={busy} onClick={() => requestDocumentDelete(document)} aria-label={`Delete ${document.title}`}>
                  <Icon name="trash" /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }

  const filtering = modalMode === 'filter';
  const filterProgress = filtering && <FilterProgress step={showDocumentTypeOptions ? 2 : 1} total={2} />;
  const filingDocument = modalMode === 'upload' && uploadStep === 'scope';
  const chooseGeneralDocument = () => {
    if (filtering && draft.assetIds.length) updateDraft('documentType', '');
    updateDraft('assetIds', []);
    setDocumentTypeSearch('');
    setTypeGroup(null);
    setShowDocumentTypeOptions(true);
  };

  const content = (
    <>
      {sharingDocument && <ShareDocumentDialog key={sharingDocument.id} title={sharingDocument.title}
        endpoint={vaultUrl(`/api/documents/${encodeURIComponent(sharingDocument.id)}/share`)}
        onClose={() => setSharingDocument(null)} />}
      {!uploadContext && <div ref={pageContentRef} className={styles.pageContent}>
        <>{desktop.dialog}{!desktop.workspace?.native && <AppHeader active={disposed ? 'disposed-documents' : 'documents'} brandAlignment={disposed ? 'working-column' : undefined} />}</>

        {openDocumentId && <div aria-hidden="true" className={styles.cardBackdrop} data-document-backdrop
          onClick={() => setOpenDocumentId(null)} />}
        <main className={styles.shell}>
          <div className={styles.vaultCanvas}>
        {notice ? (
          <div className={`${styles.notice} ${notice.tone === 'success' ? styles.noticeSuccess : styles.noticeError}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={notice.tone === 'success' ? 'info' : 'info'} />
            <span>{notice.message}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><Icon name="close" /></button>
          </div>
        ) : null}

        <section className={styles.hero} aria-labelledby="document-vault-title">
          <PageHelpHeading topic="documents"><h1 id="document-vault-title">{disposed ? 'Disposed asset documents' : 'Document Vault'}</h1></PageHelpHeading>
        </section>

        {initialAssetId ? (
          <section className={styles.assetFilterBanner} aria-label="Asset document filter">
            <span className={styles.assetFilterIcon}><Icon name="link" /></span>
            <div>
              <span>Asset-linked documents</span>
              <strong>{selectedAsset?.title ?? (loading ? 'Loading selected asset…' : 'Selected asset')}</strong>
              {selectedAsset?.meta ? <small>{selectedAsset.meta}</small> : null}
            </div>
            <a href={initialReturnTo || '/documents'}>
              {initialReturnTo ? '← Back to asset' : 'View all documents'}
            </a>
          </section>
        ) : null}

        <section className={styles.topActions} aria-label="Document Vault actions">
          <button
            type="button"
            className={`${styles.headerButton} ${styles.recycleButton}`}
            onClick={() => switchView(view === 'recycle-bin' ? 'documents' : 'recycle-bin')}
            aria-pressed={view === 'recycle-bin'}
            disabled={busy || loading}
           data-tooltip={view === 'recycle-bin' ? 'Return to your saved documents.' : 'View deleted documents recoverable for 90 days.'} data-tooltip-style="description">
            <Icon name={view === 'recycle-bin' ? 'folder' : 'trash'} />
            {view === 'recycle-bin' ? 'Back to documents' : 'Recycle Bin'}
          </button>
          <button
            type="button"
            className={`${styles.headerButton} ${styles.filtersButton}`}
            onClick={openFilterModal}
            aria-expanded={modalMode === 'filter'}
            aria-haspopup="dialog"
            disabled={loading || loadFailed || !hasDocumentsInView}
           data-tooltip={disposed ? 'Filter by disposed asset and document type.' : 'Filter by asset or general document, then by type.'} data-tooltip-style="description">
            <Icon name="filter" /> Filters
            {filter ? <span className={styles.activeFilterText}>1 active</span> : null}
          </button>
          <DocumentUploadButton
            onClick={openUploadModal} disabled={loading || loadFailed || view === 'recycle-bin' || busy} />
        </section>

        {view === 'documents' && !loading && !loadFailed && summary.totalDocuments > 0 ? (
          <div id="document-vault-summary" className={styles.summaryCarousel} aria-label="Document Vault summary">
            <button
              type="button"
              className={`${styles.summaryNav} ${styles.summaryNavPrevious}`}
              onClick={() => scrollSummary(-1)}
              aria-label="Previous summary cards"
              data-tooltip="Previous"
              disabled={!summaryNavigation.hasOverflow || summaryNavigation.atStart}
              hidden={!summaryNavigation.hasOverflow}
            >
              <Icon name="chevron-left" />
            </button>
            <div ref={summaryViewportRef} className={styles.summaryViewport}>
              <section className={styles.summaryGrid}>
                <article className={styles.summaryCard}>
                  <div className={styles.summaryHeading}><span>Total documents</span><Icon name="document" /></div>
                  <strong>{summary.totalDocuments}</strong>
                  <p>{activeCategoryCount} {activeCategoryCount === 1 ? 'category' : 'categories'} in use</p>
                </article>
                <article className={styles.summaryCard} data-expiry-attention={summary.expiringSoon > 0 || undefined}>
                  <div className={styles.summaryHeading}><span>Expiry attention</span><Icon name="calendar" /></div>
                  <strong>{summary.expiringSoon}</strong>
                  <p>{summary.expiringSoon ? 'Expired or due within 60 days' : 'No upcoming expiry actions'}</p>
                </article>
                <article className={styles.summaryCard}>
                  <div className={styles.summaryHeading}><span>Storage used</span><Icon name="archive" /></div>
                  <strong>{formatBytes(summary.storageBytes)}</strong>
                  <p>{summary.linkedDocuments} linked · {accountLevelDocuments} account-level</p>
                </article>
              </section>
            </div>
            <button
              type="button"
              className={`${styles.summaryNav} ${styles.summaryNavNext}`}
              onClick={() => scrollSummary(1)}
              aria-label="Next summary cards"
              data-tooltip="Next"
              disabled={!summaryNavigation.hasOverflow || summaryNavigation.atEnd}
              hidden={!summaryNavigation.hasOverflow}
            >
              <Icon name="chevron-right" />
            </button>
          </div>
        ) : null}

        {hasDocumentsInView ? <section className={styles.toolbar} aria-label="Search and refresh documents">
          <label className={styles.searchBox}>
            <Icon name="search" />
            <span className={styles.srOnly}>Search documents</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search documents, assets or serial / VIN"
            />
            {search ? <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><Icon name="close" /></button> : null}
          </label>

          <div className={styles.toolbarActions}>
            <button type="button" className={styles.refreshButton} onClick={() => void loadDocuments(view)} disabled={loading || busy} data-tooltip={view === 'recycle-bin' ? 'Refresh the latest deleted documents.' : 'Refresh the latest documents.'} data-tooltip-style="description">
              <Icon name="refresh" className={loading ? styles.refreshIconActive : undefined} /> Refresh
            </button>
          </div>
        </section> : null}

        {view === 'recycle-bin' ? (
          <div className={styles.recycleNotice}>
            <Icon name="info" />
            <div>
              <strong>90-day Recycle Bin</strong>
              <span>Deleted documents remain recoverable for 90 days and are permanently removed when vault cleanup next runs.</span>
            </div>
          </div>
        ) : null}

        {!loadFailed && hasDocumentsInView ? (
          <div ref={resultsHeading} className={styles.resultsHeading}>
            <div>
              <span>{resultsLabel}</span>
              <strong>{filteredDocuments.length} {filteredDocuments.length === 1 ? 'document' : 'documents'}</strong>
            </div>
            {(search || filter) ? (
              <button type="button" onClick={() => { setSearch(''); setFilter(null); }}>{search && filter ? 'Clear search and filter' : filter ? 'Clear filter' : 'Clear search'}</button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <section className={styles.loadingCard} aria-live="polite">
            <span className={styles.loadingSpinner} />
            <strong>Loading your documents…</strong>
          </section>
        ) : loadFailed ? (
          <section className={styles.emptyCard} role="alert">
            <div className={styles.emptyIcon}><Icon name="document" /></div>
            <h2>Documents could not be loaded</h2>
            <p>Please try again. Your stored documents have not been changed.</p>
            <button type="button" className={styles.uploadButton} onClick={() => void loadDocuments(view)}><Icon name="refresh" /> Try again</button>
          </section>
        ) : groupedDocuments.length ? (
          <>
            <div className={styles.categoryGroups}>
              {groupedDocuments.map((group) => group.documents.length === 1 ? renderDocumentCard(group.documents[0]) : (
                <details key={group.value} onToggle={event => {
                        if (!event.currentTarget.open && event.currentTarget.contains(openCard.current)) setOpenDocumentId(null);
                      }} className={styles.categoryGroup} aria-labelledby={`category-${group.value}`}>
                  <summary className={styles.categoryHeader}>
                    <div className={styles.categoryHeadingGroup}>
                      <div className={styles.categoryIcon}><Icon name="folder" /></div>
                      <div>
                        <h2 id={`category-${group.value}`}>{group.label}</h2>
                        <p className={styles.whenClosed}>{group.documents[0].title} + {group.documents.length - 1} more</p>
                        <p className={styles.whenOpen}>{categoryDescription(group.value)}</p>
                      </div>
                    </div>
                    <strong className={styles.categoryCount}>{group.documents.length} documents</strong>
                    <span className={styles.disclosureAction}><Icon name="chevron-down" />
                      <span className={styles.whenClosed}>Open</span><span className={styles.whenOpen}>Close</span>
                    </span>
                  </summary>
                  <div className={styles.documentList}>{group.documents.map(renderDocumentCard)}</div>
                </details>
              ))}
            </div>
            <ListPagination label="Documents pagination" itemLabel="document" itemCount={filteredDocuments.length}
              page={currentPage} pageCount={pageCount} pageSize={documentPageSize}
              onPageChange={changeDocumentPage}
              onPageSizeChange={size => { setDocumentPageSize(size); changeDocumentPage(1); }} />
          </>
        ) : (
          <section className={styles.emptyCard}>
            <div className={styles.emptyIcon}><Icon name={view === 'recycle-bin' ? 'trash' : 'archive'} /></div>
            <h2>{view === 'recycle-bin' ? 'Your Recycle Bin is empty' : documents.length ? 'No documents match' : initialAssetId ? 'No documents linked yet' : 'Keep every important document in one place'}</h2>
            <p>
              {view === 'recycle-bin'
                ? (disposed ? 'Recover files within 90 days.' : 'Documents moved here will remain recoverable for 90 days.')
                : documents.length
                  ? 'Clear the filter or try another search.'
                  : initialAssetId
                    ? 'Upload a document here and it will be saved in the Document Vault already linked to this asset.'
                  : disposed ? 'Link files to disposed assets.'
                  : 'Upload finance, accounting, insurance and licensing records in bulk. Files stay at account level unless you choose to link them to assets.'}
            </p>
            {view === 'documents' && !documents.length ? (
              <>
                <div className={styles.emptyCategories} aria-label="Popular document categories">
                  <span>Finance</span>
                  <span>Accounting &amp; tax</span>
                  <span>Insurance</span>
                  <span>Licences &amp; permits</span>
                </div>
                <DocumentUploadButton className={styles.uploadButton} onClick={openUploadModal} />
              </>
            ) : null}
          </section>
        )}
          </div>
        </main>
      </div>}

      {modalMode && !showAssetPicker && !showDocumentTypeOptions ? (
        <div className={`${styles.modalBackdrop} ${styles.accountDocumentBackdrop} ${wizardStyles.overlay}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section ref={modalRef} className={`${styles.modal} ${styles.accountDocumentModal} ${accountStyles.modalTheme} ${wizardStyles.dialog}`} role="dialog" aria-modal="true" aria-labelledby="document-modal-title">
            <header className={`${styles.modalHeader} ${wizardStyles.header}`}>
              <div className={wizardStyles.headerText}>
                <h2 id="document-modal-title">{uploadStep === 'destination' || uploadStep === 'client-source' ? 'Upload document' : uploadStep === 'scope' ? (modalMode === 'filter' ? 'Filter documents' : modalMode === 'edit' ? 'Edit document' : 'Upload document') : uploadStep === 'assets' ? 'Linked asset' : uploadStep === 'files' ? 'Choose files' : 'Extra details'}</h2>
                {uploadStep === 'client-source' && <p className={styles.filingQuestion}>Where would you like to choose an asset from?</p>}
                {uploadStep === 'destination' && <p className={styles.filingQuestion}>Choose where to save this document.</p>}
                {filterProgress}
                {filingDocument && <p className={styles.filingQuestion}>How would you like to file this document?</p>}
                {uploadStep === 'scope' && modalMode === 'edit' && <p className={styles.filingQuestion}>How would you like to update this document?</p>}
                {(uploadStep === 'files' || uploadStep === 'details' || (uploadStep === 'scope' && modalMode === 'edit')) && assetSubheader}
                {modalMode === 'upload' && (uploadStep === 'files' || uploadStep === 'details') && typeScope === 'general' && <p>General document</p>}
                {modalMode === 'edit' && uploadStep === 'scope' && !draft.assetIds.length && <p>General document</p>}
              </div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={closeModal} disabled={busy} aria-label="Close dialog" data-modal-initial-focus="true" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <form onSubmit={submitDocument} className={styles.modalForm} data-upload-slide={uploadStep}>
              <div ref={uploadWizardBodyRef} className={`${styles.modalScroll} ${wizardStyles.body}`}>
                {modalNotice ? (
                  <div className={styles.modalNotice} role="alert">
                    <Icon name="info" />
                    <span>{modalNotice.message}</span>
                    <button type="button" onClick={() => setModalNotice(null)} aria-label="Dismiss error" data-modal-close="true"><Icon name="close" /></button>
                  </div>
                ) : null}

                <div className={`${styles.uploadWizardPanel} ${wizardStyles.panel}`}>
                <fieldset className={`${styles.modalFields} ${styles.uploadWizardFields}`} disabled={busy}>
                {uploadStep === 'destination' && <div className={styles.filingChoices}>
                  <ScopeChoice colour="blue" icon={<Icon name="folder" />}
                    label="My business" description="Save in your business Document Vault."
                    onClick={() => setUploadStep('scope')} />
                  <ScopeChoice colour="green" icon={<Icon name="link" />}
                    label="Client asset" description="Link this document to a client’s asset."
                    onClick={() => setUploadStep('client-source')} />
                </div>}
                {uploadStep === 'client-source' && <div className={styles.filingChoices}>
                  <ScopeChoice colour="blue" label="Shared assets" description="Assets shared individually."
                    icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="m8 11 8-5M8 13l8 5"/></svg>}
                    onClick={() => chooseClientSource('shared')} />
                  <ScopeChoice colour="amber" icon={<Icon name="folder" />} label="Client registers"
                    description="Registers managed or shared." onClick={() => chooseClientSource('registers')} />
                </div>}
                {uploadStep === 'scope' && <div className={styles.filingChoices}>
                  <ScopeChoice colour="green" icon={<Icon name="link" />}
                    label={modalMode === 'edit' ? draft.assetIds.length ? 'Change assets' : 'Link to assets' : 'Related to an asset'}
                    description={filtering ? 'Choose one or more assets.' : modalMode === 'edit' && draft.assetIds.length
                      ? 'Add or remove linked assets.' : 'Link this document to a specific asset.'}
                    onClick={() => {
                      if (filtering && !draft.assetIds.length) updateDraft('documentType', '');
                      setAssetSearch('');
                      setUploadStep('assets');
                    }} />
                  {!disposed && (modalMode !== 'edit' || draft.assetIds.length > 0) &&
                    <ScopeChoice colour="blue" icon={<Icon name="document" />}
                      label={modalMode === 'edit' ? 'Change to general document' : 'General document'}
                      description={filtering ? 'Show documents without an asset.' : modalMode === 'edit'
                        ? 'Remove all asset links.' : 'Save without linking to an asset.'}
                      onClick={chooseGeneralDocument} />}
                </div>}
                {modalMode === 'upload' && uploadStep === 'files' ? (
                  <>
                  <DocumentFilePicker count={selectedFiles.length} disabled={busy} onFiles={addSelectedFiles} />

                  {selectedFiles.length ? (
                    <section className={styles.fileQueue} aria-label="Documents ready to upload">
                      <header>
                        <div>
                          <strong>Ready to upload</strong>
                          <span>{selectedFiles.length} of {MAX_DOCUMENT_FILES_PER_BATCH} files · {formatBytes(selectedFilesBytes)}</span>
                        </div>
                        <button type="button" onClick={clearSelectedFiles} disabled={busy}>Clear all</button>
                      </header>
                      <div className={styles.fileQueueList}>
                        {selectedFiles.slice(currentFilePage, currentFilePage + 1).map((file) => (
                          <article key={fileIdentity(file)}>
                            <span className={styles.fileQueueIcon}><Icon name="document" /></span>
                            <span><strong title={file.name}>{file.name}</strong><small>{formatBytes(file.size)}</small></span>
                            <PendingDocumentPreviewButton file={file} icon={<Icon name="eye" />} />
                            <button type="button" className={styles.removeQueuedFile} onClick={() => removeSelectedFile(file)} disabled={busy} aria-label={`Remove ${file.name}`}><Icon name="close" /></button>
                          </article>
                        ))}
                      </div>
                    {fileNavigation('Selected files')}
                    </section>
                  ) : null}

                  </>
                ) : null}

                {modalMode === 'edit' && uploadStep === 'details' && (
                  <button
                    type="button"
                    className={`${categoryStyles.card} ${styles.editTypeAction}`}
                    data-category={editTypeIcon}
                    aria-haspopup="dialog"
                    aria-label={`Change document type, currently ${editTypeLabel}`}
                    onClick={() => {
                      setDocumentTypeSearch('');
                      setTypeGroup(null);
                      setShowDocumentTypeOptions(true);
                    }}
                  >
                    <span className={categoryStyles.icon} aria-hidden="true"><CategoryIcon kind={editTypeIcon} /></span>
                    <span className={categoryStyles.copy}><small>Document type</small><strong>{editTypeLabel}</strong></span>
                    <span className={styles.changeTypeLabel}><Icon name="edit" /> Change</span>
                  </button>
                )}
                {uploadStep === 'details' && reviewFile}
                {uploadStep === 'details' && selectedFiles.length > 1 && <h3 className={styles.batchHeading}>Applies to all {selectedFiles.length} files</h3>}
                {uploadStep === 'details' ? <div className={styles.formGrid} data-batch={selectedFiles.length > 1 || undefined}>
                  {modalMode === 'edit' || selectedFiles.length <= 1 ? <label className={styles.field}>
                    <span>
                      Document title
                      {modalMode === 'edit' && <b>*</b>}
                    </span>
                    <div className={styles.titleInput}>
                      <input value={draft.title} onChange={(event) => updateDraft('title', event.target.value)} maxLength={180} placeholder={draft.documentType === 'sales-invoice' ? 'e.g. Sales invoice INV-1042' : uploadContext?.disposalLabels ? 'Document name' : 'e.g. Company registration certificate'} required={modalMode === 'edit'} />
                      <Icon name="edit" />
                    </div>
                  </label> : null}
                  <div className={styles.expiryFields}>
                    <div className={styles.expiryControl}>
                      {selectedFiles.length <= 1 && <span className={styles.expiryCaption}>Expiry date</span>}
                      <label className={styles.expiryToggle}>
                        <input
                          type="checkbox"
                          checked={documentExpires}
                          aria-controls="document-expiry-date"
                          onChange={(event) => {
                            setDocumentExpires(event.target.checked);
                            if (!event.target.checked) updateDraft('expiryDate', '');
                          }}
                        />
                        <span><Icon name="calendar" /> Set expiry date</span>
                      </label>
                    </div>
                    {documentExpires ? (
                      <label id="document-expiry-date" className={styles.field}>
                        <span className={selectedFiles.length > 1 ? styles.srOnly : undefined}>Expiry or renewal date <em>(optional)</em></span>
                        <DateInput value={draft.expiryDate} onValueChange={(value) => updateDraft('expiryDate', value)} />
                      </label>
                    ) : null}
                  </div>
                  <label className={`${styles.field} ${styles.notesField}`}>
                    <span>
                      {selectedFiles.length > 1 ? 'Note' : 'Notes'}{' '}
                      {draft.documentType === 'other' ? <b>*</b> : <em>(optional)</em>}
                    </span>
                    <textarea
                      value={draft.notes}
                      onChange={(event) => updateDraft('notes', event.target.value)}
                      maxLength={5000}
                      rows={2}
                      placeholder={draft.documentType === 'other'
                        ? 'Describe what this document is'
                        : selectedFiles.length > 1
                          ? `Add a note for all ${selectedFiles.length} files`
                          : 'Add a note'}
                    />
                  </label>
                </div> : null}

                {modalMode === 'upload' && uploadStep === 'assets' && (initialAssetId || uploadContext) ? (
                  <section className={styles.lockedAssetLink} aria-labelledby="linked-asset-heading">
                    <span className={styles.lockedAssetIcon}><Icon name="link" /></span>
                    <div>
                      <span>Document will be linked to</span>
                      <h3 id="linked-asset-heading">{selectedAsset?.title ?? 'Selected asset'}</h3>
                      <p>{selectedAsset?.meta || 'This link is fixed for the asset-card upload.'}</p>
                    </div>
                    <strong>Linked</strong>
                  </section>
                ) : null}
                </fieldset>
                </div>
              </div>

              {filtering && uploadStep === 'scope' && (
                <footer className={`${styles.modalFooter} ${wizardStyles.footer}`}>
                  <button type="button" className={`${styles.cancelButton} ${wizardStyles.secondaryAction}`} onClick={clearDocumentFilters}>Clear filters</button>
                </footer>
              )}
              {(filingDocument || uploadStep === 'destination' || uploadStep === 'client-source') && <footer className={`${styles.modalFooter} ${wizardStyles.footer}`}>
                {businessVault && (filingDocument || uploadStep === 'client-source') && <button type="button" data-document-back className={styles.cancelButton} onClick={returnToPreviousUploadStep}>Back</button>}
                <button type="button" className={`${styles.cancelButton} ${wizardStyles.secondaryAction}`} disabled={busy} onClick={closeModal}>Cancel</button>
              </footer>}
              {uploadStep !== 'destination' && uploadStep !== 'client-source' && (uploadStep !== 'scope' || modalMode === 'edit') && <footer className={`${styles.modalFooter} ${wizardStyles.footer}`}>
                <span className={styles.srOnly} role="status" aria-live="polite">
                  {uploadProgress ? `Uploading document ${uploadProgress.current} of ${uploadProgress.total}.` : ''}
                </span>
                <button
                  type="button"
                  data-document-back
                  className={`${styles.cancelButton} ${wizardStyles.secondaryAction}`}
                  disabled={busy}
                  onClick={uploadStep !== 'assets' && uploadStep !== 'scope' ? returnToPreviousUploadStep : closeModal}
                >
                  {uploadStep !== 'assets' && uploadStep !== 'scope' ? <>{showNavigationArrows && <Icon name="chevron-left" />}Back</> : 'Cancel'}
                </button>
                {(uploadStep !== 'files' || selectedFiles.length > 0) && (
                  <button type="submit" data-document-next={!finalSlide || undefined} className={`${styles.uploadButton} ${wizardStyles.primaryAction}`} disabled={busy}>
                    {busy
                      ? <span className={styles.buttonSpinner} />
                      : advanceIcon && <Icon name={advanceIcon} />}
                    {documentActionLabel()}
                  </button>
                )}
              </footer>}
            </form>
          </section>
        </div>
      ) : null}

      {modalMode && showDocumentTypeOptions ? (
        <div className={`${styles.modalBackdrop} ${downloadStyles.backdrop}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget) closeDocumentTypePicker(); }}>
          <section ref={documentTypeModalRef} className={`${downloadStyles.dialog} ${categoryStyles.dialog}`} data-download-dialog="true" role="dialog" aria-modal="true" aria-labelledby="document-type-title">
            <header data-download-header="true">
              <div>
                <h2 id="document-type-title">{typeGroup ? assetTypeGroups[typeGroup] : 'Choose a document type'}</h2>
                {filterProgress}
                {assetSubheader}
              </div>
              <button type="button" onClick={closeModal} aria-label="Close document type chooser" data-modal-close="true">×</button>
            </header>
            {uploadContext?.initialFiles?.length ? reviewFile : null}
            <input className={styles.documentTypeSearch} type="search" value={documentTypeSearch} onChange={(event) => setDocumentTypeSearch(event.target.value)} placeholder="Search types" aria-label="Search document types" data-modal-initial-focus="true" />
            <WholeRowGrid className={categoryStyles.cards} data-document-types data-disposal-types={uploadContext?.disposalLabels ? true : undefined}>
              {visibleGroups.map(group => (
                <button key={group} type="button" className={categoryStyles.card} data-category={documentIcons[group]} onClick={() => {
                  setTypeGroup(group);
                  documentTypeModalRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
                }}>
                  <span className={categoryStyles.icon}><CategoryIcon kind={documentIcons[group]} /></span>
                  <span className={categoryStyles.copy}><strong>{assetTypeGroups[group]}</strong><small>{groupDescriptions[group]}</small></span>
                </button>
              ))}
              {visibleTypes.map((option) => {
                const icon = option.value === 'service-record' ? 'service_plan' : documentIcons[option.category];
                const label = uploadContext?.disposalLabels?.[option.value] || (typeGroup && groupedTypeLabels[option.value]) || shortTypeLabels[option.value] || option.label;
                return <button key={option.value} type="button" className={`${categoryStyles.card} ${styles.documentTile}`} data-category={icon} title={option.label} aria-pressed={draft.documentType === option.value} onClick={() => selectDocumentType(option.value)}>
                  <span className={categoryStyles.icon}><CategoryIcon kind={icon} /></span>
                  <span className={categoryStyles.copy}><strong>{label}</strong>{!uploadContext?.disposalLabels && <small>{option.description}</small>}</span>
                </button>;
              })}
            </WholeRowGrid>
            {!filteredDocumentTypes.length && <p role="status">No matches.</p>}
            <footer data-download-footer="true">
              {filtering && <button type="button" className={styles.clearFilters} onClick={clearDocumentFilters}>Clear filters</button>}
              <button data-document-back className={filtering ? undefined : styles.typeBack} type="button" onClick={() => {
                if (!typeGroup) return closeDocumentTypePicker();
                setTypeGroup(null);
                setDocumentTypeSearch('');
                documentTypeModalRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
              }}>Back</button>
              {filtering && <>
                <button type="button" aria-pressed={!draft.documentType} onClick={() => updateDraft('documentType', '')}>All types</button>
                <button type="button" data-download-primary="true" onClick={() => applyFilter(draft.documentType || null)}>Apply filters</button>
              </>}
              {modalMode === 'edit' && !draft.documentType && !typeGroup && (
                <button type="button" onClick={() => { setShowDocumentTypeOptions(false); setUploadStep('details'); }}>Keep unclassified</button>
              )}
            </footer>
          </section>
        </div>
      ) : null}

      {showAssetPicker ? choosingClient ? (
        <SingleAssetPicker assets={clientOptions} initialId={clientAsset?.id}
          subtitle={clientSource === 'shared' ? 'Shared assets' : 'Client registers'}
          loading={clientLoading} error={modalNotice?.message}
          onBack={returnToPreviousUploadStep} onClose={closeModal}
          onNext={option => {
            setClientAsset(option);
            updateDraft('assetIds', [option.id]);
            setTypeGroup(null);
            setDocumentTypeSearch('');
            setShowDocumentTypeOptions(true);
          }} />
      ) : (
        <div
          className={`${styles.modalBackdrop} ${styles.assetPickerBackdrop}`} data-website-overlay
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}
        >
          <form
            onSubmit={submitDocument}
            ref={assetPickerModalRef}
            className={`${styles.assetSelectionModal} ${pickerStyles.modal}`}
            data-asset-choice-modal="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="asset-picker-title"
            aria-describedby="asset-picker-description"
          >
            <header className={styles.assetSelectionHeader} data-asset-choice-header="true">
              <div>
                <h2 id="asset-picker-title">Choose assets</h2>
                {filterProgress}
                <p id="asset-picker-description">{filtering ? 'Choose one or more assets to filter documents.' : 'Select the saved assets these documents belong to.'}</p>
              </div>
              <button type="button" onClick={closeModal} disabled={busy} aria-label="Close asset chooser" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <div className={styles.assetSelectionBody} data-asset-choice-surface="true">
              {modalNotice ? <div className={styles.modalNotice} role="alert">{modalNotice.message}</div> : null}
              <div className={styles.assetSelectionToolbar} data-asset-choice-toolbar="true">
                <input
                  className={styles.assetSelectionSearch}
                  type="search"
                  value={assetSearch}
                  disabled={busy}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                  onChange={(event) => setAssetSearch(event.target.value)}
                  placeholder="Search assets..."
                  aria-label="Search assets"
                  data-modal-initial-focus="true"
                />
                <div className={styles.assetSelectionToolbarActions}>
                  <button type="button" className={styles.cancelButton} onClick={toggleAllFilteredAssets} disabled={busy || !filteredAssets.length} aria-pressed={allFilteredAssetsSelected}>
                    {allFilteredAssetsSelected ? `Unselect shown (${filteredAssets.length})` : `Select all shown (${filteredAssets.length})`}
                  </button>
                  <button type="button" className={styles.cancelButton} onClick={() => setAssetSearch('')} disabled={busy}>
                    Clear
                  </button>
                </div>
              </div>

              {showAssetPicker && assets.length ? (
                <div className={styles.assetSelectionList} data-asset-choice-list="true">
                  {filteredAssets.length ? filteredAssets.map((asset) => {
                    const checked = draft.assetIds.includes(asset.id);
                    return (
                      <label
                        key={asset.id}
                        className={`${styles.assetSelectionRow} ${checked ? styles.assetSelectionRowSelected : ''}`}
                        data-asset-choice-row="true"
                        data-asset-choice-selected={checked ? 'true' : undefined}
                      >
                        <input type="checkbox" checked={checked} disabled={busy} onChange={() => toggleAsset(asset.id)} />
                        <span className={styles.assetSelectionCopy} data-asset-choice-copy="true">
                          <strong>{asset.title}</strong>
                          {(asset.detail ?? asset.meta) && <small data-asset-choice-meta="true">{asset.detail ?? asset.meta}</small>}
                          <AssetPickerDetail>{[asset.categoryLabel, asset.methodLabel].filter(Boolean).join(' · ') || 'Asset Register item'}</AssetPickerDetail>
                          <AssetSerialNumber value={asset.serialNumber} />
                        </span>
                        <span className={styles.assetSelectionValue} data-asset-choice-value="true">
                          <span className={`${pickerStyles.select} ${pickerStyles.multi}`}>
                            <i aria-hidden="true">{checked ? '✓' : ''}</i>
                            <strong>{checked ? 'Selected' : 'Select'}</strong>
                          </span>
                        </span>
                      </label>
                    );
                  }) : <div className={styles.assetSelectionEmpty}>No assets match your search.</div>}
                </div>
              ) : (
                <div className={styles.assetSelectionEmpty}>{disposed ? 'No disposed assets in this register.' : 'No assets are available yet. You can still save these documents and link assets later.'}</div>
              )}

            </div>

            <footer className={styles.assetSelectionFooter} data-asset-choice-footer="true">
              {filtering && <button type="button" onClick={clearDocumentFilters}>Clear filters</button>}
              <span role="status" aria-live="polite">
                {draft.assetIds.length
                  ? `${draft.assetIds.length} ${draft.assetIds.length === 1 ? 'asset selected' : 'assets selected'}`
                  : 'Select one or more assets'}
              </span>
              <button type="button" data-document-back className={styles.cancelButton} disabled={busy} onClick={returnToPreviousUploadStep}>
                {modalMode === 'upload' && desktop.workspace ? 'Cancel' : <>{showNavigationArrows && <Icon name="chevron-left" />}Back</>}
              </button>
              <button type="submit" data-document-next className={styles.uploadButton} data-asset-choice-action="primary" disabled={busy || !draft.assetIds.length}>
                {documentActionLabel()}
              </button>
            </footer>
          </form>
        </div>
      ) : null}

      {documentPendingDelete ? (
        <div className={`${styles.modalBackdrop} ${styles.accountDocumentBackdrop}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget && !busyRef.current) setDocumentPendingDelete(null); }}>
          <section ref={deleteModalRef} data-move-to-bin={view === 'documents' || undefined} aria-describedby={view === 'documents' ? 'document-restore-window' : undefined} className={`${styles.confirmationModal} ${styles.accountDocumentModal} ${accountStyles.modalTheme}`} role="dialog" aria-modal="true" aria-labelledby="document-delete-title">
            <header className={`${styles.modalHeader} ${styles.compactModalHeader}`}>
              <div>
                <h2 id="document-delete-title">
                  {view === 'recycle-bin'
                    ? 'Are you sure you want to permanently delete this document?'
                    : 'Move to Recycle Bin?'}
                </h2>
                {view === 'documents' && <p id="document-restore-window">You can restore this document for <strong>90 days</strong>.</p>}
              </div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={() => setDocumentPendingDelete(null)} disabled={busy} aria-label="Close delete confirmation" data-modal-initial-focus="true" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <div className={styles.confirmationBody}>
              {modalNotice ? (
                <div className={styles.modalNotice} role="alert">
                  <Icon name="info" />
                  <span>{modalNotice.message}</span>
                  <button type="button" onClick={() => setModalNotice(null)} aria-label="Dismiss error" data-modal-close="true"><Icon name="close" /></button>
                </div>
              ) : null}
              {view === 'recycle-bin' ? <>
                <p>This cannot be undone. The document file, details and asset links will be permanently removed.</p>
                <div className={styles.selectedDocumentCard}>
                  <span>Selected document</span>
                  <strong>{documentPendingDelete.title}</strong>
                  <p>
                    {documentPendingDelete.fileName} · {getAccountDocumentTypeLabel(documentPendingDelete.documentType) ?? categoryLabel(documentPendingDelete.category)} · {formatBytes(documentPendingDelete.byteSize)}
                  </p>
                  <small>
                    {documentPendingDelete.assetLinks.length
                      ? `Linked to ${documentPendingDelete.assetLinks.map(assetLabel).join(', ')}`
                      : 'Account-level document'}
                  </small>
                </div>
              </> : (
                <div className={styles.recycleDocumentRow}>
                  <div className={styles.recycleDocumentIdentity}>
                    <span className={styles.recycleFileIcon}><Icon name="file-outline" aria-hidden="true" /></span>
                    <div>
                      <strong>{documentPendingDelete.title}</strong>
                      <small>{documentPendingDelete.fileName} · {formatBytes(documentPendingDelete.byteSize)}</small>
                    </div>
                  </div>
                  {documentPendingDelete.assetLinks.length ? (
                    <ul className={styles.recycleAssetLinks} aria-label="Linked assets">
                      {documentPendingDelete.assetLinks.map(asset => <li key={asset.id}><Icon name="link" aria-hidden="true" />{assetLabel(asset)}</li>)}
                    </ul>
                  ) : <span className={styles.recycleAccountLabel}>Account-level document</span>}
                </div>
              )}
            </div>

            <footer className={styles.modalFooter}>
              <button type="button" className={styles.cancelButton} disabled={busy} onClick={() => setDocumentPendingDelete(null)}>{view === 'recycle-bin' ? 'Cancel' : 'Keep document'}</button>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={busy}
                onClick={() => void (view === 'recycle-bin' ? permanentlyDeleteDocument() : moveToRecycleBin())}
              >
                {busy ? <span className={styles.buttonSpinner} /> : <Icon name="trash" />}
                {busy
                  ? view === 'recycle-bin' ? 'Permanently deleting…' : 'Moving…'
                  : view === 'recycle-bin' ? 'Yes, permanently delete' : 'Move to Recycle Bin'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
  const documentFlow = !uploadContext?.disposalLabels && modalMode;
  const vault = (
    <div className={uploadContext ? styles.uploadHost : styles.page} data-document-flow={documentFlow || undefined}>
      {content}
    </div>
  );
  return uploadContext ? createPortal(vault, document.body) : vault;
}

