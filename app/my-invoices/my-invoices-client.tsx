'use client';
import { completeAmounts, paymentShares, type SplitMode } from '../../lib/cost-ledger-math';
import LeadActionDialog from '../../components/leads/LeadActionDialog';
import { duplicateCost, formatCostDate, ledgerTotal, meterNeighbours, readingConflict } from './ledger-checks';
import WholeRowGrid from '../../components/WholeRowGrid';
import { TermsSwitch } from '../../components/asset-register/AssetVatPicker';
import { BudgetChoiceIcon, IconBase, ChevronDownIcon, ManageCostIcon, LinkedAssetIcon, ReportFileIcon } from './LedgerIcons';
import costCardStyles from './cost-card.module.css';
import { allCostCategoriesSelected, costCategories, costCategory, categorySummary, appendReportCategories } from '../../lib/cost-categories';
import categoryStyles from './cost-categories.module.css';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import dynamic from 'next/dynamic';
import AssetChooseIcon from '../../components/AssetChooseIcon';
import captureAttachmentStyles from '../../components/CaptureAttachment.module.css';
import attachmentStyles from '../my-invoices/manual-cost-attachment.module.css';
import CaptureUploadDropzone from '../../components/CaptureUploadDropzone';
import AssetPickerDetail from '../../components/AssetPickerDetail';
import SavedAssetPicker from '../../components/SavedAssetPicker';
import costPickerStyles from './cost-asset-picker.module.css';

import recurringStyles from './recurring-wizard.module.css';
import RecurringFieldIcon from './RecurringFieldIcon';
import reviewStyles from '../../components/BudgetReview.module.css';
import { Calculation, FillBlanks } from '../budgets/BudgetLimitControls';
import { limitValue, sameSelection, summariseLimits } from '../../lib/budget-limits';
import { useBudgetSuggestions, suggestionBasis } from '../budgets/useBudgetSuggestions';
import WorkspaceViewSwitch from '../../components/WorkspaceViewSwitch';
import AllocationCards from './allocations/AllocationCards';
import type { Allocation } from '../../lib/accounting-allocations';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import CaptureAllowanceModal from '../../components/CaptureAllowanceModal';
import { useCaptureAllowance } from '../../lib/use-capture-allowance';
import DateInput from '../../components/DateInput';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import { useLedgerCardFocus } from '../../lib/use-ledger-card-focus';
import focusStyles from '../../components/LedgerCardFocus.module.css';
import { downloadCanonicalReportFile } from '../../lib/report-open';
import SuggestionInput from '../../components/SuggestionInput';
import OwnershipReportCategories from '../../components/OwnershipReportCategories';
import ReportDownloadFlow from '../../components/ReportDownloadFlow';
import budgetModalStyles from '../../components/BudgetModal.module.css';
import downloadStyles from "../../components/ReportDownload.module.css";
import ListPagination, { type ListPageSize } from '../../components/ListPagination';

import pickerStyles from '../../components/AssetPicker.module.css';
import { normalizeInternalReturnPath } from '../../lib/internal-return-path';
import BudgetTracking from '../budgets/BudgetTracking';
import { adjustGroupAmount, budgetAmountLabel, budgetAssetReference, budgetAssetUnavailable, budgetUsageLabel, type TrackedBudget } from '../../lib/budget-tracking';
import { useRouter } from 'next/navigation';
import filterStyles from '../../components/FilterFlow.module.css';
import FilterFlow, { FilterQuestion } from '../../components/FilterFlow';

import costReviewStyles from './cost-review.module.css';
import ManualCostAssetDetails from './manual-cost-asset-details';
import AssetSerialNumber from '../../components/AssetSerialNumber';

import ManualCostAttachment from './ManualCostAttachment';
import DocumentFileLink from '../../components/DocumentFileLink';

import { prepareInvoiceUpload, validateInvoicePages } from '../../lib/invoice-upload';
import DropdownOverlay from '../../components/DropdownOverlay';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type SVGProps } from 'react';
import { useSearchParams } from 'next/navigation';
import AppHeader from '../../components/AppHeader';
import { openCanonicalReportUrl } from '../../lib/report-open';
import CaptureRequestDecisionModal from '../../components/CaptureRequestDecisionModal';
import CaptureRequestStatusList, { type CaptureRequestStatusItem } from '../../components/CaptureRequestStatusList';
import { WorkspaceTitlePanel } from '../../components/WorkspacePrimitives';
import styles from './page.module.css';
import tone from '../../components/AssetChoiceTone.module.css';
import CostDetailIcon from '../../components/CostDetailIcon';
import costDetailStyles from '../../components/CostDetailIcon.module.css';
import CaptureChoiceModal from '../../components/CaptureChoiceModal';
import accountStyles from '../account/page.module.css';
import wizardStyles from '../../components/AimWizardModal.module.css';
import guidanceStyles from '../../components/FuelGuidance.module.css';
import { fuelNext, useFuelGuidance } from '../../components/FuelGuidance';
import { RecordingWizard } from '../fuel/recording-wizard';
import { RecordingProgress } from '../fuel/recording-fields';
import fuelStyles from '../fuel/page.module.css';

const BulkCosts = dynamic(() => import('./BulkCosts'), { ssr: false });
type FlowMode = 'bulk' | 'category' | 'form-category' | 'review-asset' | 'asset-first' | 'source-choice' | 'asset-manual' | 'asset-automatic' | 'manual-form' | 'upload' | 'review' | 'recurring' | null;
const CostLedgerFuelEditor = dynamic(() => import('../fuel/fuel-client'), { ssr: false });

type InvoiceSource = 'manual' | 'automatic' | 'fuel_slip';
type FilterSource = 'all' | InvoiceSource;
type UsageMetric = 'none' | 'hours' | 'km' | 'percentage';
type NoticeTone = 'success' | 'error';
type OwnerStorageStatus = 'owner' | 'pending' | 'approved' | 'declined';

export type AssetOption = {
  identifiers?: string[];
  id: string;
  registerId?: string | null;
  ownerUserId?: string;
  canAddCosts?: boolean;
  title: string;
  kind: string;
  categoryLabel: string;
  yearModel: number | null;
  usageReading: number | null;
  usageMetric: 'hours' | 'km' | 'percentage';
  condition: string;
  value: number;
  selectedMethod: string;
  serialNumber?: string;
  meta: string;
  ownerName?: string;
};

type InvoiceDocument = {
  id: string;
  uploadUrl: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  source: InvoiceSource;
  rawExtractedText: string;
  extractionStatus: string;
  extractionWarnings: string[];
  createdAtIso: string;
};

type InvoiceBlock = {
  id: string;
  blockType: 'maintenance' | 'parts' | 'repair' | 'other';
  description: string;
  totalIncVat: number | null;
};

type InvoiceRecord = {
  accountingUsage?: import('../../lib/my-invoices').AccountingUsage | null;
  registerId?: string;
  costCategory?: string;
  id: string;
  assetId: string;
  assetTitle: string;
  assetCategoryLabel: string;
  assetYearModel: number | null;
  assetUsageReading: number | null;
  assetUsageMetric: 'hours' | 'km' | 'percentage';
  assetCondition: string;
  ownerName: string;
  createdByDealerUserId: string;
  createdByDealerStaffId: string;
  createdByDisplayName: string;
  ownerStorageStatus: OwnerStorageStatus;
  ownerStorageDecidedAtIso: string | null;
  invoiceDocumentId: string | null;
  document: InvoiceDocument | null;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string | null;
  subtotalExVat: number | null;
  vatAmount: number | null;
  totalIncVat: number;
  usageReading: number | null;
  usageMetric: UsageMetric;
  source: InvoiceSource;
  notes: string;
  maintenanceWorkDone: string;
  partsSupplied: string;
  repairWorkDone: string;
  blocks: InvoiceBlock[];
  createdAtIso: string;
  updatedAtIso: string;
};

type InvoiceSummary = {
  totalSpent: number;
  maintenanceSpend: number;
  partsSpend: number;
  repairSpend: number;
  otherSpend: number;
  vatTotal: number;
  invoiceCount: number;
};

type BudgetPeriod = 'monthly' | 'annual';
// Asset selection (0) is outside the numbered setup steps.
type BudgetWizardStep = 0 | 1 | 2 | 3 | 4 | 5;
type CostBudgetStatusName = 'on_track' | 'over_budget';

type CostBudgetProgress = {
  groupAssetIds?: string[];
  members?: {id: string; title: string; spent: number}[];
  registerId?: string | null;
  id: string;
  assetId: string | null;
  assetTitle: string;
  period: BudgetPeriod;
  amount: number;
  categories: string[];
  includeVat: boolean;
  includeFuelSlipCosts: boolean;
  revision: number;
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  spent: number;
  remaining: number;
  overBy: number;
  percentUsed: number;
  status: CostBudgetStatusName;
  createdAtIso: string;
  updatedAtIso: string;
};

type CostBudgetDraft = {
  registerId: string;
  assetId: string;
  period: BudgetPeriod;
  amount: string;
  manualAmount?: boolean;
  individualAmounts?: Record<string, string>;
  reviewed?: { amount: string; byAsset?: Record<string, string> };
  categories: string[];
  includeVat: boolean;
  includeFuelSlipCosts: boolean;
};

type CostBudgetsResponse = {
  registers?: Array<{value:string;label:string}>;
  ok: boolean;
  budgets?: CostBudgetProgress[];
  assets?: AssetOption[];
  budget?: CostBudgetProgress;
  error?: string;
};

type InvoicesResponse = {
  canAttachCosts?: boolean;
  ok: boolean;
  assets?: AssetOption[];
  invoices?: InvoiceRecord[];
  summary?: InvoiceSummary;
  invoice?: InvoiceRecord | null;
  duplicateWarnings?: string[];
  dealerDefaults?: DealerDefaults;
  message?: string;
  error?: string;
};

type DealerDefaults = {
  supplierName: string;
  vatNumber: string;
  address: string;
};

export type SharedCostFlow = {
  canUploadDocuments?: boolean;
  asset: AssetOption;
  allowanceEndpoint: string;
  save: (draft: Record<string, unknown>, file: File | null) => Promise<void>;
  capture: (file: File, note: string, category: string) => Promise<{referenceCode:string}>;
  onClose: () => void;
  onSaved: (message: string) => void;
};
type MyInvoicesClientProps = {
  draftScope?: string;
  sharedFlow?: SharedCostFlow;
  budgetsPage?: boolean;

  dealerMode?: boolean;
  showAppHeader?: boolean;
  initialAssetId?: string;
  initialOpenAdd?: boolean;
  initialReturnTo?: string;
  initialDealerDefaults?: DealerDefaults;
};

type UploadResponse = {
  ok: boolean;
  document?: InvoiceDocument;
  error?: string;
};

type CaptureRequestResponse = {
  ok: boolean;
  request?: CaptureRequestStatusItem;
  requests?: CaptureRequestStatusItem[];
  message?: string;
  error?: string;
};

type ExtractionDraft = {
  supplierName?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  subtotalExVat?: number | null;
  vatAmount?: number | null;
  totalIncVat?: number | null;
  usageReading?: number | null;
  usageMetric?: UsageMetric;
  maintenanceWorkDone?: string;
  partsSupplied?: string;
  repairWorkDone?: string;
  notes?: string;
};

type ExtractionResponse = {
  ok: boolean;
  document?: InvoiceDocument;
  extraction?: {
    draft: ExtractionDraft;
    rawText: string;
    warnings: string[];
    quality: 'none' | 'weak' | 'good';
  };
  error?: string;
};

type InvoiceDraft = {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  subtotalExVat: string;
  vatAmount: string;
  totalIncVat: string;
  usageReading: string;
  usageMetric: UsageMetric;
  maintenanceWorkDone: string;
  partsSupplied: string;
  repairWorkDone: string;
  notes: string;
  source: InvoiceSource;
  invoiceDocumentId: string | null;
};

type InvoiceFilterState = {
  category: string;
  supplier: string;
  range: boolean;
  from: string;
  to: string;
  ownerId: string;
  assetId: string;
  source: FilterSource;
  year: string;
  month: string;
};

type FilterDropdownKey = 'owner' | 'asset' | 'source' | 'year' | 'month' | 'download-year' | 'download-month';

type FilterSelectOption = {
  value: string;
  label: string;
};

type Notice = {
  tone: NoticeTone;
  message: string;
};

type CommitmentFrequency = 'monthly' | 'quarterly' | 'six_monthly' | 'annual';
type ManualCostWizardStep = 'details' | 'usage' | 'work' | 'attachment' | 'confirm';

function manualCostSteps(includeUsage: boolean, manualOnly: boolean) {
  const steps: ManualCostWizardStep[] = ['details'];
  if (includeUsage) steps.push('usage');
  steps.push('work');
  if (!manualOnly) steps.push('attachment');
  steps.push('confirm');
  return steps;
}

function usageAtCost(category: string) {
  switch (category) {
    case 'service': return 'Usage at service';
    case 'repair': return 'Usage at repair';
    case 'tyres': return 'Usage at tyre or track change';
    case 'fuel': return 'Usage at refuelling or charging';
    case 'licence': return 'Usage at licensing';
    case 'rental': return 'Usage at rental';
    case 'transport': return 'Usage at transport or recovery';
    default: return 'Usage at invoice date';
  }
}
type RecurringWizardStep = 1 | 3 | 4 | 5 | 6;

type RecurringCommitmentDraft = {
  description: string;
  category: string;
  amount: string;
  frequency: CommitmentFrequency;
  startDate: string;
  endDate: string;
  renewalDate: string;
  sourceReference: string;
  note: string;
};

type RecurringCommitmentResponse = {
  ok: boolean;
  error?: string;
};

const RECURRING_CATEGORY_OPTIONS = costCategories;

const RECURRING_FREQUENCY_OPTIONS: Array<{ value: CommitmentFrequency; label: string }> = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'six_monthly', label: 'Every six months' },
  { value: 'annual', label: 'Annual' },
];

type ReportFormat = 'pdf' | 'xlsx';
type ReportRouteFormat = ReportFormat | 'html';

const DEFAULT_FILTERS: InvoiceFilterState = {
  category: 'all', supplier: '', range: false, from: '', to: '',
  ownerId: 'all',
  assetId: 'all',
  source: 'all',
  year: 'all',
  month: 'all',
};

function buildEmptyCostBudgetDraft(assetId = ''): CostBudgetDraft {
  return {
    assetId,
    period: 'monthly',
    amount: '',
    registerId: '', categories: ['all'],
    includeVat: true,
    includeFuelSlipCosts: true,
  };
}

const MONTH_OPTIONS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SOURCE_FILTER_OPTIONS: FilterSelectOption[] = [
  { value: 'all', label: 'All cost sources' },
  { value: 'manual', label: 'Manual cost records' },
  { value: 'automatic', label: 'Uploaded invoice/photo records' },
  { value: 'fuel_slip', label: 'Fuel Slip costs' },
];

const DEALER_SOURCE_FILTER_OPTIONS: FilterSelectOption[] = [
  { value: 'all', label: 'All dealer or supplier cost sources' },
  { value: 'manual', label: 'Manual cost records' },
  { value: 'automatic', label: 'Uploaded invoice/photo records' },
];

const usageLabels: Record<UsageMetric, string> = {
  none: '', hours: 'Machine hours', km: 'Odometer (km)', percentage: 'Usage (%)',
};

const categoryKeywords: Partial<Record<typeof costCategories[number]['value'], string>> = {
  service: 'maintenance oil filter servicing', repair: 'fix breakdown workshop spare parts',
  tyres: 'tire tires puncture', fuel: 'petrol gasoline electricity ev', licence: 'license registration disc',
  insurance: 'cover insurer', finance: 'bank loan financing', rental: 'rent hire',
  transport: 'delivery freight tow', storage: 'warehouse garage', tracking: 'telematics tracker',
  subscription: 'membership',
};

function matchesCostCategory(category: typeof costCategories[number], search: string) {
  const terms = search.toLowerCase().trim().split(/[\s_-]+/);
  const text = [category.value, category.label, category.subtitle, categoryKeywords[category.value]]
    .join(' ').toLowerCase().replace(/[_-]/g, ' ');
  return terms.every(term => text.includes(term));
}

function CostCategoryGrid({ visibleCategories, selectedCategory, chooseCostCategory, filtering = false }: {
  filtering?: boolean;
  visibleCategories: readonly (typeof costCategories)[number][];
  selectedCategory?: string | null;
  chooseCostCategory: (category: (typeof costCategories)[number]['value']) => void;
}) {
  return visibleCategories.length ? <WholeRowGrid className={categoryStyles.cards}>
    {visibleCategories.map(category => (
      <button key={category.value} type="button" className={categoryStyles.card} data-category={category.value} aria-pressed={selectedCategory !== undefined ? category.value === selectedCategory : undefined} onClick={() => chooseCostCategory(category.value)}>
        <span className={!filtering && category.value === selectedCategory ? categoryStyles.selectionCheck : categoryStyles.icon} aria-hidden="true">
          {!filtering && category.value === selectedCategory ? '✓' : <RecurringFieldIcon kind={category.icon} />}
        </span>
        <span className={categoryStyles.copy}>
          <strong>{'shortLabel' in category ? category.shortLabel : category.label}</strong>
          <small>{category.subtitle}</small>
        </span>
        {filtering && category.value === selectedCategory && <span className={styles.filterTick} aria-hidden="true">✓</span>}
      </button>
    ))}
  </WholeRowGrid> : <p className={categoryStyles.empty} role="status">No matching categories. Try another search.</p>;
}

function LedgerFilterOverview({ kind, all, choose, openDetails }: {
  kind: 'category' | 'supplier';
  all: boolean;
  choose: (value: string) => void;
  openDetails: () => void;
}) {
  const costs = kind === 'category';
  const question = costs ? 'Which costs?' : 'Which suppliers?';
  return <div role="group" aria-label={question}>
    <div className={filterStyles.prompt}><h3>{question}</h3></div>
    <div className={filterStyles.grid} data-count="2">
      <button type="button" aria-pressed={all} onClick={() => choose(costs ? 'all' : '')}>
        <span aria-hidden="true"><IconBase>
          {costs ? <path d="M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h6" />
            : <path d="M2 22h20M4 22V2h16v20M10 22v-6h4v6M8 6h1m5 0h1M8 11h1m5 0h1" />}
        </IconBase></span>
        {costs ? 'All costs' : 'All suppliers'}
        <small className={styles.scopeCaption}>{costs ? 'Include all cost categories' : 'Include all suppliers'}</small>
        {all && <i aria-hidden="true">✓</i>}
      </button>
      <button type="button" aria-pressed={!all} onClick={openDetails}>
        <span aria-hidden="true">{costs
          ? <IconBase><path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z" /></IconBase>
          : <SearchIcon />}</span>
        {costs ? 'Specific category' : 'Specific supplier'}
        <small className={styles.scopeCaption}>{costs ? 'Choose a cost category' : 'Choose a supplier'}</small>
        {!all && <i aria-hidden="true">✓</i>}
      </button>
    </div>
  </div>;
}

function CostCategoryFilter({ value, choose }: { value: string; choose: (value: string) => void }) {
  const [search, setSearch] = useState('');
  return <div className={`${categoryStyles.reportCategories} ${styles.categoryFilter}`}>
    <div className={categoryStyles.reportToolbar}>
      <h3>Which cost category?</h3>
      <div className={categoryStyles.search}>
        <SearchIcon aria-hidden="true" />
        <input type="search" aria-label="Search cost categories" placeholder="Search cost categories..."
          value={search} onChange={event => setSearch(event.target.value)} />
        {search && <button type="button" onClick={() => setSearch('')}>Clear</button>}
      </div>
    </div>
    <CostCategoryGrid filtering visibleCategories={costCategories.filter(category => matchesCostCategory(category, search))}
      selectedCategory={value} chooseCostCategory={choose} />
  </div>;
}

function SupplierFilter({ options, value, choose }: {
  options: readonly { value: string; label: string }[];
  value: string;
  choose: (supplier: string) => void;
}) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const visible = options.filter(option => option.value && option.label.toLowerCase().includes(query));

  return <div className={styles.supplierFilter}>
    <div className={categoryStyles.reportToolbar}>
      <h3>Which supplier?</h3>
      <div className={categoryStyles.search}>
        <SearchIcon aria-hidden="true" />
        <input type="search" aria-label="Search suppliers" placeholder="Search suppliers"
          value={search} onChange={event => setSearch(event.target.value)} />
        {search && <button type="button" onClick={() => setSearch('')}>Clear</button>}
      </div>
    </div>
    <WholeRowGrid className={styles.supplierGrid} data-fit-grid="true">
      {visible.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value}
          onClick={() => choose(option.value)}>
          {option.label}
          {value === option.value && <span className={styles.filterTick} aria-hidden="true">✓</span>}
        </button>
      ))}
    </WholeRowGrid>
    {!visible.length && <p role="status">No matching suppliers</p>}
  </div>;
}

function CostEntryIcon({ kind }: { kind: 'supplier' | 'invoice' | 'maintenance' | 'parts' | 'repairs' | 'notes' }) {
  const paths = {
    supplier: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2Z" /></>,
    invoice: <><path d="M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6M9 16h6" /></>,
    maintenance: <><path d="m14.7 6.3 3 3a1 1 0 0 0 1.4 0l2.8-2.8a6 6 0 0 1-7.9 7.9l-7.7 7.7a2.1 2.1 0 0 1-3-3l7.7-7.7a6 6 0 0 1 7.9-7.9l-2.8 2.8a1 1 0 0 0 0 1.4Z" /><path d="m4.5 19.5.01-.01" /></>,
    parts: <><path d="m12 3 9 5v9l-9 5-9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v9M7.5 5.5l9 5v4" /></>,
    repairs: <><path d="m14 4 6 6 2-2-6-6-2 2-3-1-4 4 4 4 3-3" /><path d="m10 10-7 7a2.1 2.1 0 0 0 3 3l7-7" /></>,
    notes: <><rect x="5" y="4" width="15" height="17" rx="2" /><path d="M9 2v4M16 2v4M3 10h4M3 15h4M10 11h6M10 15h6M10 18h4" /></>,
  };
  return <IconBase strokeWidth="1.7">{paths[kind]}</IconBase>;
}



function SearchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </IconBase>
  );
}

function FilterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M4 5h16M7 12h10M10 19h4" />
      <circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="19" r="1.5" />
    </IconBase>
  );
}

function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </IconBase>
  );
}

function ContributionIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="18" cy="5" r="2.25" />
      <circle cx="6" cy="12" r="2.25" />
      <circle cx="18" cy="19" r="2.25" />
      <path d="m8 11 7.8-4.6" />
      <path d="m8 13 7.8 4.6" />
    </IconBase>
  );
}

function AssetFolderIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2" />
      <path d="M3 7h6l2 3h10l-3 10H3z" />
    </IconBase>
  );
}

function ShieldCheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3 5 6v5c0 4.6 2.8 8.2 7 10 4.2-1.8 7-5.4 7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </IconBase>
  );
}


function CostExportGraphic({ src }: { src: string }) {
  const [hasError, setHasError] = useState(false);
  return hasError
    ? <ReportFileIcon className={styles.costExportImage} />
    : <img src={src} alt="" className={styles.costExportImage} onError={() => setHasError(true)} />;
}

function LedgerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 3v18" />
      <path d="M11.5 8h5" />
      <path d="M11.5 12h5" />
      <path d="M11.5 16h3.5" />
    </IconBase>
  );
}

function OpenFileIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 15h6" />
    </IconBase>
  );
}

function EditIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </IconBase>
  );
}

function TrashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </IconBase>
  );
}

function UploadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" />
    </IconBase>
  );
}

function ManualInvoiceIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M7 3h7l3 3v15H7z" />
      <path d="M14 3v4h4" />
      <path d="M9 11h6" />
      <path d="M9 15h6" />
      <path d="M9 19h4" />
    </IconBase>
  );
}

function AutomaticInvoiceIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3v10" />
      <path d="m8 9 4 4 4-4" />
      <path d="M5 18h14" />
      <path d="M4 5l1-2 1 2 2 1-2 1-1 2-1-2-2-1z" />
      <path d="M18 4l.7-1.4L19.4 4l1.4.7-1.4.7-.7 1.4-.7-1.4-1.4-.7z" />
    </IconBase>
  );
}


function ChevronRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m9 18 6-6-6-6" />
    </IconBase>
  );
}

function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </IconBase>
  );
}

type FilterDropdownProps = {
  label: string;
  dropdownKey: FilterDropdownKey;
  value: string;
  options: FilterSelectOption[];
  openDropdown: FilterDropdownKey | null;
  disabled?: boolean;
  searchable?: boolean;
  searchValue?: string;
  searchPlaceholder?: string;
  noMatchesLabel?: string;
  onOpenChange: (key: FilterDropdownKey | null) => void;
  onChange: (value: string) => void;
  onSearchChange?: (value: string) => void;
};

function FilterDropdown({
  label,
  dropdownKey,
  value,
  options,
  openDropdown,
  disabled = false,
  searchable = false,
  searchValue = '',
  searchPlaceholder = 'Search options',
  noMatchesLabel = 'No options found',
  onOpenChange,
  onChange,
  onSearchChange,
}: FilterDropdownProps) {
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const isOpen = openDropdown === dropdownKey && !disabled;
  const searchQuery = searchValue.trim().toLowerCase();
  const fixedOption = searchable ? options[0] : null;
  const searchableOptions = searchable ? options.slice(1) : options;
  const visibleOptions = searchable && searchQuery
    ? searchableOptions.filter((option) => option.label.toLowerCase().includes(searchQuery))
    : searchableOptions;
  const menuOptions = searchable && fixedOption ? [fixedOption, ...visibleOptions] : visibleOptions;
  const noSearchMatches = searchable && Boolean(searchQuery) && visibleOptions.length === 0;

  return (
    <div className={styles.filterField}>
      <span>{label}</span>
      <div
        className={`${styles.customFilterSelect} ${isOpen ? styles.customFilterSelectOpen : ''} ${disabled ? styles.customFilterSelectDisabled : ''}`}
        data-filter-dropdown="true"
      >
        <button
          type="button"
          className={`${styles.customFilterSelectButton} ${isOpen ? styles.customFilterSelectButtonOpen : ''}`}
          onClick={() => onOpenChange(isOpen ? null : dropdownKey)}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label={label}
        >
          <span className={styles.customFilterSelectButtonText}>{selectedOption?.label ?? 'Choose option'}</span>
          <ChevronDownIcon className={styles.customFilterSelectChevron} />
        </button>

        {isOpen ? (
          <DropdownOverlay className={styles.customFilterSelectMenu} role="listbox" aria-label={label}>
            {searchable ? (
              <div className={styles.customFilterSearchRow}>
                <input
                  type="search"
                  className={styles.customFilterSearchInput}
                  value={searchValue}
                  onChange={(event) => onSearchChange?.(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  autoComplete="off"
                />
              </div>
            ) : null}

            {menuOptions.map((option) => {
              const isSelected = option.value === value;

              return (
                <button
                  type="button"
                  key={`${dropdownKey}-${option.value}`}
                  className={`${styles.customFilterSelectOption} ${isSelected ? styles.customFilterSelectOptionActive : ''}`}
                  onClick={() => {
                    onChange(option.value);
                    onOpenChange(null);
                  }}
                  role="option"
                  aria-selected={isSelected}
                >
                  <span className={styles.customFilterSelectOptionLabel}>{option.label}</span>
                </button>
              );
            })}

            {noSearchMatches ? (
              <div className={`${styles.customFilterSelectOption} ${styles.customFilterSelectEmptyOption}`} role="option" aria-disabled="true">
                <span className={styles.customFilterSelectOptionLabel}>{noMatchesLabel}</span>
              </div>
            ) : null}
          </DropdownOverlay>
        ) : null}
      </div>
    </div>
  );
}

function formatMoney(value: number | null | undefined): string {
  return formatReviewMoney(value);
}

function formatMoneyWithCents(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  return value.toFixed(2);
}

// Keep South African separators even in embedded browsers that lack en-ZA locale data.
function ledgerNumber(value: number, cents = false) {
  const options = cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined;
  return value.toLocaleString('en-US', options).replace(/,/g, ' ').replace('.', ',');
}

function formatReviewMoney(value: number | null | undefined): string {
  return 'R ' + ledgerNumber(typeof value === 'number' && Number.isFinite(value) ? value : 0, true);
}

// Compare the three entered amounts in cents. Missing figures may be derived on save.
function reviewDiscrepancy(draft: InvoiceDraft): number | null {
  const cents = [draft.subtotalExVat, draft.vatAmount, draft.totalIncVat].map(value =>
    value.trim() ? Math.round(Number(value.replace(/\s/g, '').replace(',', '.')) * 100) : NaN,
  );
  if (!cents.every(Number.isSafeInteger)) return null;
  const [subtotal, vat, total] = cents;
  const sum = subtotal + vat;
  return Number.isSafeInteger(sum) && sum !== total ? sum / 100 : null;
}

function formatGroupedInteger(value: unknown): string {
  const digits = String(value ?? '').replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';

  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatBudgetInput(value: string) {
  return formatInvoiceMoneyInput(value).replace('.', ',');
}

function formatInvoiceMoneyInput(value: unknown): string {
  const raw = String(value ?? '')
    .replace(/zar/gi, '')
    .replace(/rand/gi, '')
    .replace(/r/gi, '')
    .replace(/\u00a0/g, ' ')
    .trim();

  if (!raw) return '';

  const normalized = raw.replace(/,/g, '.');
  const decimalIndex = normalized.indexOf('.');
  const hasDecimal = decimalIndex >= 0;
  const integerPart = hasDecimal ? normalized.slice(0, decimalIndex) : normalized;
  const decimalPart = hasDecimal ? normalized.slice(decimalIndex + 1).replace(/[^0-9]/g, '').slice(0, 2) : '';
  const groupedInteger = formatGroupedInteger(integerPart);

  if (!groupedInteger && !hasDecimal) return '';

  return hasDecimal ? `${groupedInteger || '0'}.${decimalPart}` : groupedInteger;
}

function formatInvoiceUsageInput(value: unknown): string {
  return formatGroupedInteger(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'No date';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;

  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function conditionLabel(value: string | null | undefined): string {
  const normalized = String(value ?? '').trim().toLowerCase();

  if (!normalized) return '';

  return (
    {
      excellent: 'Excellent',
      good: 'Good',
      fair: 'Fair',
      used: 'Used',
      serious: 'Requires attention',
    }[normalized] ??
    normalized
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .split(' ')
      .map((part) => part ? `${part[0].toUpperCase()}${part.slice(1)}` : '')
      .join(' ')
  );
}

function formatAssetUsageReading(value: number | null | undefined, metric: Exclude<UsageMetric, 'none'>): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';

  if (metric === 'percentage') {
    return `${value.toLocaleString('en-ZA', { maximumFractionDigits: 1 })}%`;
  }

  if (value <= 0) return '';

  const rounded = Math.round(value);
  const unit = metric === 'km' ? 'km' : 'hours';

  return `${rounded.toLocaleString('en-ZA')} ${unit}`;
}

function invoiceAssetYearLabel(invoice: InvoiceRecord): string {
  const category = String(invoice.assetCategoryLabel ?? '').toLowerCase();
  return category.includes('property') || category.includes('building') ? 'Year Built' : 'Year Model';
}

function buildInvoiceAssetMeta(invoice: InvoiceRecord): string[] {
  const assetTitle = String(invoice.assetTitle || 'Saved asset').trim();
  const assetYear = typeof invoice.assetYearModel === 'number' && Number.isFinite(invoice.assetYearModel) && invoice.assetYearModel > 0
    ? `${invoiceAssetYearLabel(invoice)}: ${invoice.assetYearModel}`
    : '';
  const assetUsage = formatAssetUsageReading(invoice.assetUsageReading, invoice.assetUsageMetric);
  const assetCondition = conditionLabel(invoice.assetCondition);
  const details = [
    assetYear,
    assetUsage ? `Usage: ${assetUsage}` : '',
    assetCondition ? `Condition: ${assetCondition}` : '',
  ].filter(Boolean);

  return [assetTitle, ...details];
}

function sourceLabel(source: InvoiceSource): string {
  if (source === 'fuel_slip') return 'Fuel Slip';
  return source === 'automatic' ? 'Automatically captured' : 'Manual entry';
}

function ownerStorageLabel(status: OwnerStorageStatus): string {
  if (status === 'approved') return 'Owner and their dealer or supplier';
  if (status === 'declined') return 'Dealer or Supplier only';
  if (status === 'pending') return 'Owner decision pending';
  return 'Owner Cost Ledger';
}

function captureMethodLabel(source: InvoiceSource): string {
  if (source === 'fuel_slip') return 'Fuel Slip';
  return source === 'automatic' ? 'atASSET verified capture' : 'Manual entry';
}

function buildEmptyDraft(source: InvoiceSource, defaultSupplierName = ''): InvoiceDraft {
  return {
    supplierName: defaultSupplierName,
    invoiceNumber: '',
    invoiceDate: '',
    subtotalExVat: '',
    vatAmount: '',
    totalIncVat: '',
    usageReading: '',
    usageMetric: 'none',
    maintenanceWorkDone: '',
    partsSupplied: '',
    repairWorkDone: '',
    notes: '',
    source,
    invoiceDocumentId: null,
  };
}

function buildRecurringCommitmentDraft(): RecurringCommitmentDraft {
  return {
    description: '',
    category: 'insurance',
    amount: '',
    frequency: 'monthly',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    renewalDate: '',
    sourceReference: '',
    note: '',
  };
}

function draftFromExtraction(
  extractionDraft: ExtractionDraft,
  source: InvoiceSource,
  documentId: string,
  defaultUsageMetric: UsageMetric = 'none',
  defaultSupplierName = '',
): InvoiceDraft {
  return {
    supplierName: extractionDraft.supplierName || defaultSupplierName,
    invoiceNumber: extractionDraft.invoiceNumber ?? '',
    invoiceDate: extractionDraft.invoiceDate ?? '',
    subtotalExVat: formatInvoiceMoneyInput(formatMoneyWithCents(extractionDraft.subtotalExVat ?? null)),
    vatAmount: formatInvoiceMoneyInput(formatMoneyWithCents(extractionDraft.vatAmount ?? null)),
    totalIncVat: formatInvoiceMoneyInput(formatMoneyWithCents(extractionDraft.totalIncVat ?? null)),
    usageReading: extractionDraft.usageReading === null || typeof extractionDraft.usageReading === 'undefined' ? '' : formatInvoiceUsageInput(extractionDraft.usageReading),
    usageMetric: extractionDraft.usageMetric && extractionDraft.usageMetric !== 'none' ? extractionDraft.usageMetric : defaultUsageMetric,
    maintenanceWorkDone: extractionDraft.maintenanceWorkDone ?? '',
    partsSupplied: extractionDraft.partsSupplied ?? '',
    repairWorkDone: extractionDraft.repairWorkDone ?? '',
    notes: extractionDraft.notes ?? '',
    source,
    invoiceDocumentId: documentId,
  };
}

function draftFromInvoice(invoice: InvoiceRecord, asset: AssetOption): InvoiceDraft {
  const metric = asset.usageMetric ?? 'none';
  // A historical reading belongs to the unit in which it was recorded.
  const savedMetric = invoice.usageMetric ?? 'none';
  const keepReading = invoice.usageReading != null && savedMetric !== 'none'
    && (asset.id === invoice.assetId || savedMetric === metric);
  return {
    supplierName: invoice.supplierName ?? '',
    invoiceNumber: invoice.invoiceNumber ?? '',
    invoiceDate: invoice.invoiceDate ?? '',
    subtotalExVat: formatInvoiceMoneyInput(formatMoneyWithCents(invoice.subtotalExVat)),
    vatAmount: formatInvoiceMoneyInput(formatMoneyWithCents(invoice.vatAmount)),
    totalIncVat: formatInvoiceMoneyInput(formatMoneyWithCents(invoice.totalIncVat)),
    usageReading: keepReading ? formatInvoiceUsageInput(invoice.usageReading) : '',
    usageMetric: keepReading ? savedMetric : metric,
    maintenanceWorkDone: invoice.maintenanceWorkDone ?? '',
    partsSupplied: invoice.partsSupplied ?? '',
    repairWorkDone: invoice.repairWorkDone ?? '',
    notes: invoice.notes ?? '',
    source: invoice.source,
    invoiceDocumentId: invoice.invoiceDocumentId,
  };
}

function assetSearchText(asset: AssetOption): string {
  return `${asset.ownerName ?? ''} ${asset.title} ${asset.serialNumber ?? ''} ${asset.categoryLabel} ${asset.meta} ${asset.value}`.toLowerCase();
}

function costAssetChoices(eligible: AssetOption[], search: string, selectedId: string, dealerMode: boolean, ownerId: string) {
  const query = search.trim().toLowerCase();
  const visible = dealerMode ? eligible.filter(asset => ownerId && asset.ownerUserId === ownerId) : eligible;
  // Keep the edit selection visible even when the search only matches another asset.
  const selected = selectedId ? visible.find(asset => asset.id === selectedId) : undefined;
  const matches = query ? visible.filter(asset => assetSearchText(asset).includes(query)) : visible;
  return {
    rows: selected ? [selected, ...matches.filter(asset => asset.id !== selected.id)] : matches,
    selected,
    noMatches: matches.length === 0,
  };
}

function supplierKey(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function ledgerCategory(invoice: InvoiceRecord) {
  return invoice.source === 'fuel_slip' ? 'fuel' : invoice.costCategory || 'other';
}

function matchesLedgerFilters(invoice: InvoiceRecord, filters: InvoiceFilterState) {
  if (filters.source !== 'all' && invoice.source !== filters.source) return false;
  if (filters.category !== 'all' && ledgerCategory(invoice) !== filters.category) return false;
  if (filters.supplier && supplierKey(invoice.supplierName || '') !== filters.supplier) return false;
  const day = invoice.invoiceDate?.slice(0,10);
  return !filters.range || Boolean(day && day >= filters.from && day <= filters.to);
}

function invoiceSearchText(invoice: InvoiceRecord): string {
  return [
    invoice.supplierName,
    costCategory(ledgerCategory(invoice))?.label,
    costCategory(ledgerCategory(invoice))?.code,
    invoice.invoiceNumber,
    invoice.assetTitle,
    invoice.ownerName,
    invoice.createdByDisplayName,
    ownerStorageLabel(invoice.ownerStorageStatus),
    invoice.source,
    sourceLabel(invoice.source),
    invoice.invoiceDate,
    invoice.totalIncVat,
    invoice.vatAmount,
    invoice.notes,
    invoice.maintenanceWorkDone,
    invoice.partsSupplied,
    invoice.repairWorkDone,
  ]
    .join(' ')
    .toLowerCase();
}

function invoiceYear(invoice: InvoiceRecord): number | null {
  if (!invoice.invoiceDate) return null;
  const year = Number(invoice.invoiceDate.slice(0, 4));
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

function buildInvoiceListUrl(filters: InvoiceFilterState, apiRoot: string, disposedAssetId = ''): string {
  const params = new URLSearchParams();

  if (filters.ownerId !== 'all') params.set('ownerId', filters.ownerId);
  if (filters.assetId !== 'all') params.set('assetId', filters.assetId);
  if (filters.year !== 'all') params.set('year', filters.year);
  if (filters.month !== 'all') params.set('month', filters.month);
  if (disposedAssetId && filters.assetId === disposedAssetId) params.set('disposedAssetId', disposedAssetId);

  const query = params.toString();
  return query ? `${apiRoot}?${query}` : apiRoot;
}

function buildReportUrl(
  filters: InvoiceFilterState,
  format: ReportRouteFormat,
  includeFuelSlipCosts: boolean,
  categories: readonly string[],
): string {
  const params = new URLSearchParams({ format, ledger: '1', includeFuelSlipCosts: includeFuelSlipCosts ? 'true' : 'false' });

  if (filters.assetId !== 'all') params.set('assetId', filters.assetId);
  if (filters.year !== 'all') params.set('year', filters.year);
  if (filters.month !== 'all') params.set('month', filters.month);

  appendReportCategories(params, categories);
  if (includeFuelSlipCosts && !categories.includes('all')) params.append('category', 'fuel_slip');

  return `/api/my-invoices/report?${params.toString()}`;
}

export default function MyInvoicesClient({
  draftScope,
  sharedFlow,
  budgetsPage = false,
  dealerMode = false,
  showAppHeader,
  initialAssetId = '',
  initialOpenAdd = false,
  initialReturnTo = '',
  initialDealerDefaults = { supplierName: '', vatNumber: '', address: '' },
}: MyInvoicesClientProps = {}) {
  const router = useRouter();
  const routeSearchParams = useSearchParams();
  const apiRoot = dealerMode
      ? '/api/dealer/cost'
      : '/api/my-invoices';
  const captureApiRoot = dealerMode ? '/api/dealer/capture-requests' : '/api/capture-requests';
  const desktop = useDesktopControls();
  const accountScopedUrl = desktop.url;
  const shouldShowAppHeader = !sharedFlow && (showAppHeader ?? !dealerMode);
  const canReviewCaptureRequests = !desktop.workspace && !dealerMode && !sharedFlow;
  const canRetractCaptureRequests = !desktop.workspace && !dealerMode && !sharedFlow;
  const canManageBudgets = !dealerMode && !sharedFlow && desktop.can('viewBudgets');
  const pastAssetId = !dealerMode && initialReturnTo.startsWith('/disposed-assets') ? initialAssetId : '';
  const [assets, setAssets] = useState<AssetOption[]>(sharedFlow ? [sharedFlow.asset] : []);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(!sharedFlow);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [captureRequests, setCaptureRequests] = useState<CaptureRequestStatusItem[]>([]);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [approvalCount, setApprovalCount] = useState(0);
  const [approvalRevision, setApprovalRevision] = useState(0);
  const [approvalRestricted, setApprovalRestricted] = useState(false);
  const [invoiceFiles,setInvoiceFiles]=useState<import('../../lib/shared-invoice-review').SharedInvoice[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<Allocation[]>([]);
  const [allocationStatus, setAllocationStatus] = useState('Loading costs…');
  const [captureReviewRequestId, setCaptureReviewRequestId] = useState<string | null>(null);
  const [expandedInvoiceId, setExpandedInvoiceId] = useLedgerCardFocus('cost');
  const [fuelCostInvoiceId, setFuelCostInvoiceId] = useState<string | null>(null);
  const [managedInvoice, setManagedInvoice] = useState<InvoiceRecord | null>(null);
  const [confirmingCostAsset, setConfirmingCostAsset] = useState(false);
  const manageCostRef = useRef<HTMLDivElement>(null);
  const manageCostTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [captureMethod, setCaptureMethod] = useState<'manual' | 'recurring' | 'automatic'>('manual');
  const [selectedCategory, setSelectedCategory] = useState('other');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [originalInvoice, setOriginalInvoice] = useState<InvoiceRecord | null>(null);
  const [initialRecurring, setInitialRecurring] = useState<RecurringCommitmentDraft | null>(null);
  const [flow, setFlow] = useState<FlowMode>(null);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerOwnerId, setPickerOwnerId] = useState('');
  const costPickerRef = useRef<HTMLDivElement>(null);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<InvoiceFilterState>(initialReturnTo?.startsWith('/disposed-assets') && initialAssetId ? {...DEFAULT_FILTERS,assetId:initialAssetId} : DEFAULT_FILTERS);
  const [draftFilters, setDraftFilters] = useState<InvoiceFilterState>(DEFAULT_FILTERS);

  const [ledgerFilterOpen, setLedgerFilterOpen] = useState(false);
  const [invoicePageSize, setInvoicePageSize] = useState<ListPageSize>(6);
  const [currentInvoicePage, setCurrentInvoicePage] = useState(1);
  const [openFilterDropdown, setOpenFilterDropdown] = useState<FilterDropdownKey | null>(null);
  const [categorySearch, setCategorySearch] = useState('');
  const [filterAssetSearch, setFilterAssetSearch] = useState('');
  const [filterOwnerSearch, setFilterOwnerSearch] = useState('');
  const [downloadStage, setDownloadStage] = useState<'filters' | 'format' | 'return' | null>(null);
  const [downloadRows, setDownloadRows] = useState<InvoiceRecord[] | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [includeLedgerContext, setIncludeLedgerContext] = useState(true);
  const [downloadEntry, setDownloadEntry] = useState<InvoiceRecord | null>(null);
  const downloadOpen = downloadStage !== null;
  const filterOpen = ledgerFilterOpen || (downloadOpen && downloadStage !== 'format');

  const [dealerDefaults, setDealerDefaults] = useState<DealerDefaults>(initialDealerDefaults);
  const [draft, setDraft] = useState<InvoiceDraft>(buildEmptyDraft('manual', initialDealerDefaults.supplierName));
  const [manualCostWizardStep, setManualCostWizardStep] = useState<ManualCostWizardStep>('details');

  const [reviewAssetId, setReviewAssetId] = useState('');
  const [manualCostWizardError, setManualCostWizardError] = useState('');
  const [recurringBudget, setRecurringBudget] = useState<TrackedBudget | null>(null);
  const recurringSaved = useRef<(() => void) | null>(null);
  const recurringBudgetTrigger = useRef<HTMLElement | null>(null);
  const [recurringDraft, setRecurringDraft] = useState<RecurringCommitmentDraft>(buildRecurringCommitmentDraft);
  const [splitMode, setSplitMode] = useState<SplitMode>('unallocated');
  const [shareAmounts, setShareAmounts] = useState<Record<string, string>>({});
  const [recurringAssetIds, setRecurringAssetIds] = useState<string[]>([]);
  const [recurringPickerAssetIds, setRecurringPickerAssetIds] = useState<string[]>([]);
  const [recurringAssetPickerOpen, setRecurringAssetPickerOpen] = useState(false);
  const [recurringAssetSearch, setRecurringAssetSearch] = useState('');
  const [recurringWizardStep, setRecurringWizardStep] = useState<RecurringWizardStep>(1);
  const [recurringError, setRecurringError] = useState('');
  const [assetLockedForFlow, setAssetLockedForFlow] = useState(false);
  const [initialLaunchHandled, setInitialLaunchHandled] = useState(!initialOpenAdd);
  const [quickLaunchActive, setQuickLaunchActive] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [automaticUploadFile, setAutomaticUploadFile] = useState<File | null>(null);
  const [automaticUploadPages, setAutomaticUploadPages] = useState<File[]>([]);
  const [captureNote, setCaptureNote] = useState('');
  const [captureUploadPage, setCaptureUploadPage] = useState<'files' | 'notes'>('files');
  const [captureUploadError, setCaptureUploadError] = useState('');
  const [manualAttachment, setManualAttachment] = useState<File | null>(null);
  const [uploadedDocument, setUploadedDocument] = useState<InvoiceDocument | null>(null);
  const [rawTextPreview, setRawTextPreview] = useState('');
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<string | null>(null);
  const [deleteCandidateInvoice, setDeleteCandidateInvoice] = useState<InvoiceRecord | null>(null);
  const [costBudgets, setCostBudgets] = useState<CostBudgetProgress[]>([]);
  const [budgetRegisters, setBudgetRegisters] = useState<Array<{value:string;label:string}>>([]);
  const [budgetAssets, setBudgetAssets] = useState<AssetOption[]>([]);
  const [budgetsLoading, setBudgetsLoading] = useState(canManageBudgets);
  const [budgetLoadError, setBudgetLoadError] = useState('');
  const [budgetManagerNotice, setBudgetManagerNotice] = useState<Notice | null>(null);
  const [budgetManagerSearch, setBudgetManagerSearch] = useState('');
  const [budgetManagerOpen, setBudgetManagerOpen] = useState(false);
  const handledAssetBudgetLaunch = useRef('');
  const assetBudgetLaunchActive = useRef(false);
  const budgetLaunchAssetId = budgetsPage ? routeSearchParams.get('assetId')?.trim() || '' : '';
  const budgetLaunchReturnTo = budgetsPage ? normalizeInternalReturnPath(routeSearchParams.get('returnTo') ?? undefined) : '';
  const [budgetManagerView, setBudgetManagerView] = useState<'choice' | 'list'>('choice');
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [groupBudget, setGroupBudget] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [showMoreBudgetAssets, setShowMoreBudgetAssets] = useState(false);
  const [originalBudgetAssets, setOriginalBudgetAssets] = useState<string[]>([]);
  const [budgetAssetSearch, setBudgetAssetSearch] = useState('');
  const [budgetSelectedAssetIds, setBudgetSelectedAssetIds] = useState<string[]>([]);
  const [budgetPickerAssetIds, setBudgetPickerAssetIds] = useState<string[]>([]);
  const [budgetWizardStep, setBudgetWizardStep] = useState<BudgetWizardStep>(0);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState<CostBudgetDraft>(() => buildEmptyCostBudgetDraft());
  const [budgetSpecific, setBudgetSpecific] = useState(false);
  const [budgetReviewEdit, setBudgetReviewEdit] = useState<{
    draft: CostBudgetDraft; name: string; picker: string[];
  } | null>(null);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetFormError, setBudgetFormError] = useState('');
  const [budgetDeleteCandidate, setBudgetDeleteCandidate] = useState<CostBudgetProgress | null>(null);
  const [budgetDeletingId, setBudgetDeletingId] = useState<string | null>(null);
  const [budgetDeleteError, setBudgetDeleteError] = useState('');
  const [focusedBudgetId, setFocusedBudgetId] = useState<string | null>(null);
  const [handledBudgetDeepLinkId, setHandledBudgetDeepLinkId] = useState('');
  const pageShellRef = useRef<HTMLElement>(null);
  const budgetManagerTriggerRef = useRef<HTMLButtonElement>(null);
  const budgetManagerDialogRef = useRef<HTMLDivElement>(null);
  const budgetManagerReturnFocusRef = useRef('');
  const budgetDiscardRef = useRef<HTMLDialogElement>(null);
  const budgetDialogRef = useRef<HTMLDivElement>(null);
  const recurringScopeTriggerRef = useRef<HTMLButtonElement>(null);
  const recurringWizardStepHeadingRef = useRef<HTMLHeadingElement>(null);
  const recurringWizardBodyRef = useRef<HTMLDivElement>(null);
  const costFormRef = useRef<HTMLFormElement>(null);
  const [invoiceDateTyped, setInvoiceDateTyped] = useState(false);
  const budgetDeleteButtonRef = useRef<HTMLButtonElement>(null);
  const budgetDeleteCancelRef = useRef<HTMLButtonElement>(null);
  const budgetDeleteReturnFocusRef = useRef(false);
  const budgetDeleteOriginRef = useRef<'manager' | 'form'>('form');
  const budgetWizardStepHeadingRef = useRef<HTMLHeadingElement>(null);
  const budgetWizardBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadInvoices() {
      if (sharedFlow || budgetsPage) { setIsLoading(false); return; }
      setIsLoading(true);

      try {
        const data = await fetchInvoiceData(activeFilters);

        if (!cancelled) {
          applyInvoiceData(data);
        }
      } catch (error) {
        if (!cancelled) {
          setInvoices([]);
          setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'My Cost Ledger could not be loaded.' });
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void loadInvoices();

    return () => {
      cancelled = true;
    };
  }, [budgetsPage, activeFilters.ownerId, activeFilters.assetId, activeFilters.year, activeFilters.month]);

  useEffect(() => {
    if (!canManageBudgets) {
      setCostBudgets([]);
      setBudgetAssets([]);
      setBudgetsLoading(false);
      return;
    }

    let cancelled = false;
    setBudgetsLoading(true);
    setBudgetLoadError('');

    void fetchCostBudgetData()
      .then((data) => {
        if (!cancelled) {
          setCostBudgets(data.budgets);
          setBudgetAssets(data.assets); setBudgetRegisters(data.registers);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setBudgetLoadError(error instanceof Error ? error.message : 'Spending budgets could not be loaded.');
        }
      })
      .finally(() => {
        if (!cancelled) setBudgetsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canManageBudgets, budgetLaunchAssetId, budgetLaunchReturnTo]);

  useEffect(() => {
    if (!budgetsPage || !canManageBudgets || budgetsLoading || budgetLoadError
      || !budgetLaunchAssetId || routeSearchParams.get('budgetAction') !== 'open'
      || handledAssetBudgetLaunch.current === budgetLaunchAssetId) return;
    handledAssetBudgetLaunch.current = budgetLaunchAssetId;
    const asset = budgetAssets.find((item) => item.id === budgetLaunchAssetId);
    if (!asset) {
      setNotice({ tone: 'error', message: 'This asset is no longer available for budgeting.' });
      return;
    }
    const existing = costBudgets.filter((budget) => budget.assetId === asset.id);
    if (existing.length <= 1) {
      assetBudgetLaunchActive.current = Boolean(budgetLaunchReturnTo);
      if (existing.length === 1) openEditBudget(existing[0]);
      else openCreateBudget(asset.id);
    }
  }, [budgetsPage, canManageBudgets, budgetsLoading, budgetLoadError, budgetLaunchAssetId, budgetLaunchReturnTo, routeSearchParams, budgetAssets, costBudgets]);

  useEffect(() => {
    if (!canManageBudgets || budgetsLoading || budgetLoadError) return;
    const budgetId = routeSearchParams.get('budgetId')?.trim() || '';
    if (!budgetId) {
      if (handledBudgetDeepLinkId) setHandledBudgetDeepLinkId('');
      return;
    }
    if (handledBudgetDeepLinkId === budgetId) return;
    setHandledBudgetDeepLinkId(budgetId);

    const budget = costBudgets.find((item) => item.id === budgetId);
    if (!budget) {
      setNotice({ tone: 'error', message: 'That spending budget is no longer available.' });
      return;
    }

    const filters: InvoiceFilterState = {
      ...DEFAULT_FILTERS,
      assetId: budget.assetId || 'all',
      source: 'all',
      year: budget.periodKey.slice(0, 4),
      month: budget.period === 'monthly' ? String(Number(budget.periodKey.slice(5, 7))) : 'all',
    };
    budgetManagerReturnFocusRef.current = budget.id;
    setBudgetManagerNotice(null);
    setBudgetManagerSearch('');
    if (!budgetsPage && routeSearchParams.get('view') !== 'costs') {
      router.replace(`/budgets?budgetId=${encodeURIComponent(budget.id)}`);
      return;
    }
    setBudgetManagerOpen(false);
    setBudgetManagerView('list');
    setFocusedBudgetId(budget.id);
    setActiveFilters(filters);
    setDraftFilters(filters);
    window.setTimeout(() => {
      document.getElementById(`cost-budget-${budget.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  }, [
    budgetLoadError,
    budgetsLoading,
    canManageBudgets,
    costBudgets,
    handledBudgetDeepLinkId,
    routeSearchParams,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadCaptureRequests() {
      if (sharedFlow || budgetsPage) return;
      const requests = await fetchCaptureRequests();
      if (cancelled) return;
      if (requests) setCaptureRequests(requests);
    }

    void loadCaptureRequests();
    return () => { cancelled = true; };
  }, [budgetsPage, captureApiRoot]);

  useEffect(() => {
    if (budgetsPage || !canReviewCaptureRequests) return;
    const controller = new AbortController();
    const { signal } = controller;
    setAllocationStatus('Loading imported costs…');
    setPendingApprovals([]);
    setInvoiceFiles([]);
    setApprovalRestricted(false);
    async function loadQueue() {
      const response = await fetch('/api/my-invoices/approvals' + (approvalsOpen ? '' : '?count=1'), {
        cache: 'no-store', signal,
      });
      if (signal.aborted) return;
      if (response.status === 403) {
        setApprovalRestricted(true);
        setApprovalCount(0);
        setAllocationStatus('Only the account owner can review imported costs. Sign in directly as the owner.');
        return;
      }
      if (!response.ok) throw new Error('Approval request failed');
      const data = await response.json();
      if (signal.aborted) return;
      if (approvalsOpen) {
        if (!Array.isArray(data.rows)) throw new Error('Missing allocation list');
        setPendingApprovals(data.rows);
        setInvoiceFiles(data.files ?? []);
        setApprovalCount(data.rows.length+(data.files?.length ?? 0));
        setAllocationStatus('');
      } else {
        setApprovalCount(data.count);
      }
    }
    void loadQueue().catch(() => {
      if (signal.aborted) return;
      setApprovalCount(0);
      setAllocationStatus('Could not load imported costs.');
    });
    return () => controller.abort();
  }, [budgetsPage, canReviewCaptureRequests, approvalsOpen, approvalRevision]);

  useEffect(() => {
    if (!canReviewCaptureRequests) return;
    const requestId = new URLSearchParams(window.location.search).get('captureRequestId')?.trim();
    if (requestId) setCaptureReviewRequestId(requestId);
  }, [canReviewCaptureRequests]);

  useEffect(() => {
    if (initialLaunchHandled || isLoading) return;
    setInitialLaunchHandled(true);

    const requestedAssetId = initialAssetId.trim();
    if (requestedAssetId && assets.some((asset) => asset.id === requestedAssetId && (!dealerMode || asset.canAddCosts))) {
      setQuickLaunchActive(true);
      openAddInvoiceModal(requestedAssetId);
      return;
    }

    if (requestedAssetId) {
      setNotice({
        tone: 'error',
        message: dealerMode
          ? 'The owner needs to share this asset with permission to add costs.'
          : 'This asset is not available in your Cost Ledger.',
      });
    }
  }, [assets, dealerMode, initialAssetId, initialLaunchHandled, isLoading]);

  const selectedAsset = useMemo(
    () => assets.find((asset) => asset.id === selectedAssetId) ?? null,
    [assets, selectedAssetId],
  );

  const costEntryAssets = useMemo(() => assets.filter((asset) => asset.id !== pastAssetId && (!dealerMode || asset.canAddCosts === true)), [assets, dealerMode, pastAssetId]);

  const pickerBusinesses = useMemo(() => {
    const businesses = new Map<string, { id: string; name: string; assetCount: number }>();
    for (const asset of costEntryAssets) {
      const ownerId = asset.ownerUserId;
      if (!ownerId) continue;
      const business = businesses.get(ownerId);
      if (business) business.assetCount += 1;
      else businesses.set(ownerId, {
        id: ownerId,
        name: asset.ownerName?.trim() || 'Asset owner',
        assetCount: 1,
      });
    }
    return Array.from(businesses.values()).sort((left, right) => left.name.localeCompare(right.name));
  }, [costEntryAssets]);
  const pickerBusiness = pickerBusinesses.find((business) => business.id === pickerOwnerId);
  const changingReviewAsset = flow === 'review-asset';
  const editingAssetChoice = changingReviewAsset || Boolean(managedInvoice && confirmingCostAsset);
  const pickerSelectionId = changingReviewAsset ? reviewAssetId : selectedAssetId;
  const businessPickerOpen = dealerMode && !pickerBusiness && !editingAssetChoice;
  const filteredPickerBusinesses = useMemo(() => {
    const query = pickerSearch.trim().toLowerCase();
    return pickerBusinesses.filter((business) => business.name.toLowerCase().includes(query));
  }, [pickerBusinesses, pickerSearch]);

  const pickerChoices = useMemo(
    () => costAssetChoices(costEntryAssets, pickerSearch, editingAssetChoice ? pickerSelectionId : '', dealerMode, pickerOwnerId),
    [costEntryAssets, pickerSearch, editingAssetChoice, pickerSelectionId, dealerMode, pickerOwnerId],
  );
  useEffect(() => {
    const list = costPickerRef.current?.querySelector<HTMLElement>('[data-asset-choice-list]');
    if (list) list.scrollTop = 0;
  }, [pickerSearch, pickerSelectionId, pickerOwnerId, editingAssetChoice]);

  const recurringAssets = useMemo(() => {
    if (!recurringBudget) return costEntryAssets;
    if (recurringBudget.groupAssetIds?.length) return budgetAssets.filter(asset => recurringBudget.groupAssetIds?.includes(asset.id));
    if (!recurringBudget.registerId) return budgetAssets;
    return budgetAssets.filter(asset => asset.registerId === recurringBudget.registerId);
  }, [recurringBudget, costEntryAssets, budgetAssets]);
  const currentCategory = costCategory(selectedCategory);
  const changingCategory = flow === 'form-category';
  const categoryPickerOpen = flow === 'category' || changingCategory;
  const budgetCategories = recurringBudget?.categories;
  const categoryOptions = budgetCategories?.length && !budgetCategories.includes('all')
    ? costCategories.filter(category => budgetCategories.includes(category.value))
    : costCategories;
  const visibleCategories = (changingCategory ? costCategories : categoryOptions)
    .filter(category => matchesCostCategory(category, categorySearch));
  useEffect(() => { if (!categoryPickerOpen) setCategorySearch(''); }, [categoryPickerOpen]);
  const recurringSelectedAssets = useMemo(
    () => recurringAssets.filter(asset => recurringAssetIds.includes(asset.id)),
    [recurringAssets, recurringAssetIds],
  );

  const filteredRecurringAssets = useMemo(() => {
    const query = recurringAssetSearch.trim().toLowerCase();
    if (!query) return recurringAssets;
    return recurringAssets.filter(asset => assetSearchText(asset).includes(query));
  }, [recurringAssets, recurringAssetSearch]);
  const allFilteredRecurringAssetsSelected = filteredRecurringAssets.length > 0
    && filteredRecurringAssets.every((asset) => recurringPickerAssetIds.includes(asset.id));
  const recurringAmountValue = Number(recurringDraft.amount.replace(/\s/g, '').replace(',', '.'));
  let shares: number[] | null = null;
  let shareError = '';
  try {
    shares = paymentShares(recurringAssetIds, recurringAmountValue, splitMode, shareAmounts);
  } catch (error) {
    shareError = error instanceof Error ? error.message : 'Check the asset shares.';
  }
  const shareById = new Map(recurringAssetIds.map((id, i) => [id, (shares?.[i] ?? 0) / 100]));
  const recurringCategoryLabel = RECURRING_CATEGORY_OPTIONS.find(
    (option) => option.value === recurringDraft.category,
  )?.label ?? 'Other';
  const recurringFrequencyLabel = RECURRING_FREQUENCY_OPTIONS.find(
    (option) => option.value === recurringDraft.frequency,
  )?.label ?? 'Monthly';
  const manualCostSubtotalValue = Number(draft.subtotalExVat.replace(/\s/g, '').replace(',', '.'));
  const manualCostVatValue = Number(draft.vatAmount.replace(/\s/g, '').replace(',', '.'));
  const manualCostTotalValue = Number(draft.totalIncVat.replace(/\s/g, '').replace(',', '.'));

  const selectedBudgetAsset = useMemo(
    () => budgetAssets.find((asset) => asset.id === budgetSelectedAssetIds[0]) ?? null,
    [budgetAssets, budgetSelectedAssetIds],
  );
  const selectedBudgetAssets = useMemo(
    () => {
      const selected = new Set(budgetSelectedAssetIds);
      return budgetAssets.filter(asset => selected.has(asset.id));
    },
    [budgetAssets, budgetSelectedAssetIds],
  );
  const budgetAssetTitles = useMemo(() => new Map(selectedBudgetAssets.map(asset => [asset.id, asset.title])), [selectedBudgetAssets]);
  const budgetRegisterName = budgetRegisters.find(register => register.value === budgetDraft.registerId)?.label;
  // Budgets store all costs as an empty array. In the picker, an empty array means nothing is selected.
  const budgetCategoryFilter = budgetDraft.categories.includes('all') ? [] : budgetDraft.categories;
  const budgetCountsFuel = budgetDraft.categories.includes('all') || budgetDraft.categories.includes('fuel');
  const sharedBudget = groupBudget || budgetDraft.assetId === 'all';
  // Only a new budget covering multiple assets has a choice of limit type.
  const firstBudgetStep = editingBudgetId || budgetSelectedAssetIds.length < 2 ? 2 : 1;
  const separateLimits = !sharedBudget && budgetSelectedAssetIds.length > 1;
  const editingBudget = costBudgets.find(budget => budget.id === editingBudgetId);
  const adjustment = editingBudget && (editingBudget.assetId || editingBudget.groupAssetIds?.length)
    ? adjustGroupAmount(editingBudget.amount, originalBudgetAssets, budgetSelectedAssetIds) : null;
  const suggestionKey = budgetModalOpen && budgetWizardStep >= 4 && budgetSelectedAssetIds.length &&
    !adjustment && !budgetLaunchReturnTo.startsWith('/disposed-assets') &&
    desktop.can('viewCosts') && desktop.can('viewFuelCosts')
    ? JSON.stringify({
        ids: budgetSelectedAssetIds, shared: sharedBudget, categories: budgetCategoryFilter,
        period: budgetDraft.period, includeVat: budgetDraft.includeVat,
        includeFuelSlipCosts: budgetCountsFuel && budgetDraft.includeFuelSlipCosts,
      }) : '';
  const suggested = useBudgetSuggestions(desktop.request, suggestionKey);
  const perAsset = useMemo(() => new Map(suggested?.rows.map(row => [row.assetId, row])), [suggested]);
  const suggestion = !separateLimits ? perAsset.get(sharedBudget ? null : budgetSelectedAssetIds[0]) : undefined;
  const automatic = !editingBudgetId && !budgetDraft.manualAmount;
  const reviewed = budgetWizardStep === 5 && !editingBudgetId ? budgetDraft.reviewed : undefined;
  const individual = separateLimits && (reviewed ? !!reviewed.byAsset : automatic);
  const formatLimit = (amount?: number) => amount ? formatBudgetInput(formatMoneyWithCents(amount)) : '';
  const limitText = reviewed ? reviewed.byAsset?.[budgetSelectedAssetIds[0]] ?? reviewed.amount : automatic
    ? (sharedBudget ? undefined : budgetDraft.individualAmounts?.[budgetSelectedAssetIds[0]]) ?? formatLimit(suggestion?.amount)
    : budgetDraft.amount;
  const individualText = (id: string) => reviewed?.byAsset?.[id] ??
    budgetDraft.individualAmounts?.[id] ?? formatLimit(perAsset.get(id)?.amount);
  const budgetAmountValue = limitValue(limitText);
  // Validate in display order so the first blank field receives focus.
  const limitSummary = summariseLimits(separateLimits ? selectedBudgetAssets.map(asset => asset.id) : [],
    individual ? individualText : () => limitText);
  const invalidAsset = individual ? limitSummary.firstInvalid : undefined;
  const budgetLimitError = individual ? (invalidAsset ? 'Enter a valid limit of at least R 1 for each asset.' : '')
    : !Number.isFinite(budgetAmountValue) || budgetAmountValue < 1 ? 'Enter a budget of at least R 1.'
    : budgetAmountValue > 999_999_999_999.99 ? 'Enter a budget below R 1 000 000 000 000.' : '';
  const invalidBudgetField = budgetWizardStep !== 4 || !budgetFormError ? null
    : groupBudget && !groupName.trim() ? 'name' : budgetLimitError ? 'amount' : null;
  const budgetPulse = `${guidanceStyles.invalid} ${guidanceStyles.attention}`;
  const budgetErrorId = 'budget-form-error';
  const budgetLimitIsValid = !budgetLimitError;
  const budgetTotal = separateLimits ? limitSummary.total : budgetAmountValue;
  const periodName = budgetDraft.period === 'annual' ? 'Annual' : 'Monthly';
  const budgetContext = groupBudget ? 'Shared limit · ' + selectedBudgetAssets.length + ' assets'
    : separateLimits ? 'Separate limits · ' + selectedBudgetAssets.length + ' assets'
    : budgetRegisterName || (budgetDraft.assetId === 'all' ? 'All saved assets' : selectedBudgetAsset?.title);
  // Browsing a suggested amount doesn't create a draft that needs confirmation.
  const budgetDirty = budgetModalOpen && (editingBudget
    ? !sameSelection(budgetPickerAssetIds, originalBudgetAssets)
      || (groupBudget && groupName.trim() !== (editingBudget.groupAssetIds?.length ? editingBudget.assetTitle : ''))
      || limitValue(budgetDraft.amount) !== editingBudget.amount
      || budgetDraft.period !== editingBudget.period || budgetDraft.includeVat !== (editingBudget.includeVat !== false)
      || budgetDraft.includeFuelSlipCosts !== editingBudget.includeFuelSlipCosts
      || !sameSelection(budgetDraft.categories, editingBudget.categories?.length ? editingBudget.categories : ['all'])
    : !!groupName.trim() || !!budgetDraft.amount || Object.values(budgetDraft.individualAmounts ?? {}).some(Boolean)
      || budgetPickerAssetIds.length > 1 || budgetCategoryFilter.length > 0
      || !budgetDraft.includeVat || !budgetDraft.includeFuelSlipCosts);
  const budgetScopeTitle = groupBudget ? groupName.trim()
    : budgetDraft.registerId ? budgetRegisterName || 'Selected register'
    : budgetDraft.assetId === 'all' ? 'All saved assets'
    : selectedBudgetAssets.length > 1 ? `${selectedBudgetAssets.length} individual budgets`
    : selectedBudgetAsset?.title || 'No assets selected';

  const budgetFuelOption = {
    included: budgetCountsFuel && budgetDraft.includeFuelSlipCosts,
    onChange: (included: boolean) => setBudgetDraft(current => ({ ...current, includeFuelSlipCosts: included })),
  };
  const fuelSlipsSwitch = budgetCountsFuel && (
    <TermsSwitch label="Include fuel slips" caption="Include fuel slips" large
      checked={budgetFuelOption.included} onChange={budgetFuelOption.onChange} disabled={budgetSaving} />
  );
  const filteredBudgetAssets = useMemo(() => {
    const query = budgetAssetSearch.trim().toLowerCase();
    const matches = query ? budgetAssets.filter(asset =>
      assetSearchText(asset).includes(query) || asset.identifiers?.some(value => value.toLowerCase().includes(query))) : budgetAssets;
    if (!editingBudgetId) return matches;
    const original = new Set(originalBudgetAssets);
    const selected = matches.filter(asset => original.has(asset.id));
    return showMoreBudgetAssets ? [...selected, ...matches.filter(asset => !original.has(asset.id))] : selected;
  }, [budgetAssetSearch, budgetAssets, editingBudgetId, originalBudgetAssets, showMoreBudgetAssets]);

  const selectedBudgetCategories = budgetCategoryFilter.join(',');
  const budgetUnavailableAssetIdsByPeriod = useMemo<Record<BudgetPeriod, Set<string>>>(() => {
    const unavailable: Record<BudgetPeriod, Set<string>> = {
      monthly: new Set<string>(),
      annual: new Set<string>(),
    };
    costBudgets.forEach((budget) => {
      if ((budget.categories ?? []).join(',') === selectedBudgetCategories && budget.id !== editingBudgetId && budget.assetId) {
        unavailable[budget.period].add(budget.assetId);
      }
    });
    return unavailable;
  }, [costBudgets, editingBudgetId, selectedBudgetCategories]);

  const budgetUnavailableAllPeriods = useMemo(() => new Set(
    costBudgets
      .filter((budget) => (budget.categories ?? []).join(',') === selectedBudgetCategories && budget.id !== editingBudgetId && !budget.assetId && !budget.groupAssetIds?.length && (budget.registerId || '') === budgetDraft.registerId)
      .map((budget) => budget.period),
  ), [costBudgets, editingBudgetId, selectedBudgetCategories, budgetDraft.registerId]);

  const budgetPeriodUnavailableAssetIds = budgetUnavailableAssetIdsByPeriod[budgetDraft.period];
  const allFilteredBudgetAssetsSelected = filteredBudgetAssets.length > 0
    && filteredBudgetAssets.every((asset) => budgetPickerAssetIds.includes(asset.id));

  const filteredCostBudgets = useMemo(() => {
    const query = budgetManagerSearch.trim().toLowerCase();
    if (!query) return costBudgets;
    return costBudgets.filter((budget) => {
      const status = budget.status === 'over_budget'
        ? 'over budget'
          : 'on track';
      return [
        budget.assetTitle,
        budget.period,
        budget.period === 'monthly' ? 'monthly' : 'annual',
        budget.periodLabel,
        status,
      ].join(' ').toLowerCase().includes(query);
    });
  }, [budgetManagerSearch, costBudgets]);

  const focusedBudget = useMemo(
    () => costBudgets.find((budget) => budget.id === focusedBudgetId) ?? null,
    [costBudgets, focusedBudgetId],
  );

  const selectLedgerRows = useMemo(() => {
    const query = invoiceSearch.trim().toLowerCase();

    return (rows: InvoiceRecord[], filters: InvoiceFilterState, includeContext = true) => rows.filter((invoice) => {
      if (!matchesLedgerFilters(invoice, filters)) return false;
      if (!includeContext) return true;
      if (focusedBudget?.registerId && focusedBudget.registerId !== invoice.registerId) return false;
      if (focusedBudget?.categories?.length && !focusedBudget.categories.includes(invoice.source === 'fuel_slip' ? 'fuel' : invoice.costCategory ?? 'other')) return false;
      if (focusedBudget && !focusedBudget.includeFuelSlipCosts && invoice.source === 'fuel_slip') return false;
      if (query && !invoiceSearchText(invoice).includes(query)) return false;
      return true;
    });
  }, [focusedBudget, invoiceSearch]);
  const visibleInvoices = useMemo(() => selectLedgerRows(invoices, activeFilters), [selectLedgerRows, invoices, activeFilters]);

  // Resolve the draft across all pages before the format click so PDF can open synchronously.
  useEffect(() => {
    if (downloadStage !== 'format') return;
    let cancelled = false;
    setDownloadRows(null);
    setDownloadError('');
    fetchInvoiceData(draftFilters).then(data => {
      if (!cancelled) setDownloadRows(selectLedgerRows(data.invoices ?? [], draftFilters, includeLedgerContext));
    }).catch(() => {
      if (!cancelled) setDownloadError('Could not load costs. Go back and try again.');
    });
    return () => { cancelled = true; };
  }, [downloadStage, draftFilters, selectLedgerRows, includeLedgerContext]);

  const matchingTotal = useMemo(() => ledgerTotal(visibleInvoices), [visibleInvoices]);
  const invoiceLimit = invoicePageSize === 'all' ? Math.max(1, visibleInvoices.length) : invoicePageSize;
  const totalInvoicePages = useMemo(() => Math.max(1, Math.ceil(visibleInvoices.length / invoiceLimit)), [visibleInvoices.length, invoiceLimit]);
  const safeInvoicePage = Math.min(currentInvoicePage, totalInvoicePages);
  const paginatedInvoices = useMemo(() => {
    const startIndex = (safeInvoicePage - 1) * invoiceLimit;
    return visibleInvoices.slice(startIndex, startIndex + invoiceLimit);
  }, [safeInvoicePage, visibleInvoices, invoiceLimit]);
  const shouldShowPagination = visibleInvoices.length > 0;

  const yearOptions = useMemo(() => {
    const years = new Set(availableYears);
    years.add(new Date().getFullYear());
    for (const value of [activeFilters.year, draftFilters.year]) {
      const year = Number(value);
      if (Number.isInteger(year) && year >= 2000 && year <= 2100) years.add(year);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [activeFilters.year, availableYears, draftFilters.year]);

  const ownerFilterOptions = useMemo<FilterSelectOption[]>(() => {
    const owners = new Map<string, string>();
    for (const asset of assets) {
      const ownerId = String(asset.ownerUserId ?? '').trim();
      const ownerName = String(asset.ownerName ?? '').trim();
      if (ownerId && !owners.has(ownerId)) owners.set(ownerId, ownerName || 'Asset owner');
    }

    return [
      { value: 'all', label: 'All companies and owners' },
      ...Array.from(owners.entries())
        .sort((left, right) => left[1].localeCompare(right[1]))
        .map(([value, label]) => ({ value, label })),
    ];
  }, [assets]);

  const assetFilterOptions = useMemo<FilterSelectOption[]>(() => {
    const visibleAssets = dealerMode && draftFilters.ownerId !== 'all'
      ? assets.filter((asset) => asset.ownerUserId === draftFilters.ownerId)
      : dealerMode
        ? []
        : assets;

    return [
      {
        value: 'all',
        label: dealerMode && draftFilters.ownerId === 'all'
          ? 'Choose a company or owner first'
          : dealerMode
            ? 'All assets for this owner'
            : 'All saved assets',
      },
      ...visibleAssets.map((asset) => ({ value: asset.id, label: asset.title })),
    ];
  }, [assets, dealerMode, draftFilters.ownerId]);

  const yearFilterOptions = useMemo<FilterSelectOption[]>(() => [
    { value: 'all', label: 'All years' },
    ...yearOptions.map((year) => ({ value: String(year), label: String(year) })),
  ], [yearOptions]);

  const monthFilterOptions = useMemo<FilterSelectOption[]>(() => [
    { value: 'all', label: 'All months' },
    ...MONTH_OPTIONS.map((month, index) => ({ value: String(index + 1), label: month })),
  ], []);

  const activeFilterCount = useMemo(() => {
    return [
      dealerMode && activeFilters.ownerId !== 'all',
      activeFilters.assetId !== 'all',
      activeFilters.source !== 'all',
      activeFilters.category !== 'all',
      Boolean(activeFilters.supplier),
      activeFilters.range,
      activeFilters.year !== 'all',
      activeFilters.month !== 'all',
    ].filter(Boolean).length;
  }, [activeFilters, dealerMode]);
  const quickLaunchReturnTo = initialOpenAdd && initialAssetId ? initialReturnTo : '';

  const allowanceEndpoint = sharedFlow?.allowanceEndpoint || accountScopedUrl(`/api/capture-allowance?type=invoice${dealerMode ? `&dealer=1&assetId=${encodeURIComponent(selectedAssetId)}` : ''}`);
  const captureAllowance = useCaptureAllowance(flow === 'upload' && Boolean(selectedAsset) && (!dealerMode || selectedAsset?.canAddCosts === true), allowanceEndpoint);
  const manualOnly = sharedFlow?.canUploadDocuments === false;
  const sourceChoiceOpen = flow === 'source-choice';
  const assetPickerOpen = flow === 'asset-first' || flow === 'asset-manual' || flow === 'asset-automatic';
  const formOpen = flow === 'manual-form' || flow === 'review';
  const manualCostWizardOpen = flow === 'manual-form';
  const assetMetric = selectedAsset?.usageMetric ?? 'none';
  const historicalReading = draft.usageReading && draft.usageMetric !== assetMetric;
  const usageStep = manualCostWizardOpen && manualCostWizardStep === 'usage';
  const hasUsage = assetMetric !== 'none' || Boolean(historicalReading);
  const usageTitle = usageAtCost(selectedCategory);
  const manualSteps = manualCostSteps(hasUsage || usageStep, manualOnly);
  const manualIndex = manualSteps.indexOf(manualCostWizardStep);
  const recurringOpen = flow === 'recurring';
  const recurringSteps = assetLockedForFlow && recurringWizardStep !== 1 ? [3, 4, 5, 6] : [1, 3, 4, 5, 6];
  const recurringErrors: Record<string, string> = {};
  if (recurringOpen && !recurringAssetPickerOpen) {
    if (recurringWizardStep === 1 && !recurringAssetIds.length) {
      recurringErrors.assets = recurringAssets.length ? 'Choose at least one saved asset.' : 'Add an asset before creating a recurring cost.';
    } else if (recurringWizardStep === 3) {
      recurringErrors[recurringDraft.description.trim() ? 'amount' : 'description'] = recurringDetailsError();
    } else if (recurringWizardStep === 5) {
      recurringErrors[recurringDraft.startDate ? 'endDate' : 'startDate'] = recurringScheduleError();
    }
  }
  const recurringGuide = useFuelGuidance(recurringErrors);
  const { className: recurringAmountClass, ...recurringAmountProps } = recurringGuide.field('amount', fuelStyles.invoiceCurrencyInput);
  const flowTitle = editingAssetChoice ? 'Choose asset' : businessPickerOpen
    ? 'Choose client business'
    : flow === 'asset-first' ? 'Choose client asset' : flow === 'asset-automatic' ? 'Choose asset for uploaded cost' : 'Choose asset for manual cost';
  const manualCostReviewOpen = manualCostWizardOpen && manualCostWizardStep === 'confirm';
  // A filtered view can omit both duplicate invoices and neighbouring readings.
  // Keep this lookup separate from the visible ledger and its totals.
  const [history, setHistory] = useState<InvoicesResponse | null>(null);
  const needsHistory = (formOpen || filterOpen) && !sharedFlow && (activeFilters.year !== 'all' || activeFilters.month !== 'all'
    || activeFilters.assetId !== 'all' || activeFilters.ownerId !== 'all');
  const historyOwner = dealerMode && !filterOpen ? selectedAsset?.ownerUserId : undefined;
  useEffect(() => {
    if (!needsHistory) { setHistory(null); return; }
    let cancelled = false;
    fetchInvoiceData({ ...DEFAULT_FILTERS, ownerId: historyOwner || 'all' })
      .then(data => { if (!cancelled) setHistory(data); })
      .catch(() => { if (!cancelled) setHistory(null); });
    return () => { cancelled = true; };
  }, [needsHistory, historyOwner]);
  const supplierOptions = useMemo(() => {
    const suppliers = new Map<string,string>();
    if (draftFilters.supplier) suppliers.set(draftFilters.supplier, draftFilters.supplier);
    for (const invoice of history?.invoices ?? invoices) {
      const label = invoice.supplierName?.trim();
      if (label) suppliers.set(supplierKey(label), label);
    }
    return Array.from(suppliers, ([value,label]) => ({value,label}))
      .sort((a,b) => a.label.localeCompare(b.label));
  }, [draftFilters.supplier, history, invoices]);
  const supplierSuggestions = useMemo(() => {
    if (sharedFlow || !draft.supplierName.trim()) return [];
    const names = new Map<string, string>();
    for (const row of history?.invoices ?? invoices) {
      const name = row.supplierName?.trim();
      if (name && !names.has(supplierKey(name))) names.set(supplierKey(name), name);
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
  }, [history, invoices, sharedFlow, draft.supplierName]);
  const [rangeError, setRangeError] = useState('');
  const otherCosts = useMemo(() => {
    if (!formOpen || !selectedAsset || sharedFlow) return [];
    const ownerAssets = dealerMode && historyOwner
      ? new Set((history?.assets ?? assets).filter(asset => asset.ownerUserId === historyOwner).map(asset => asset.id))
      : null;
    return (history?.invoices ?? invoices).filter(row => row.id !== editingInvoiceId &&
      (!dealerMode || row.assetId === selectedAsset.id || ownerAssets?.has(row.assetId)));
  }, [history, assets, invoices, selectedAsset, editingInvoiceId, formOpen, sharedFlow, dealerMode, historyOwner]);
  const duplicate = useMemo(() => draft.totalIncVat.trim()
    ? duplicateCost(otherCosts, draft, manualCostTotalValue) : undefined,
    [otherCosts, draft.supplierName, draft.invoiceNumber, draft.totalIncVat, manualCostTotalValue]);
  const previousMeter = useMemo(() => usageStep && selectedAsset && !historicalReading && (!needsHistory || history)
    ? meterNeighbours(otherCosts, selectedAsset.id, draft.invoiceDate, assetMetric).before : undefined,
    [usageStep, selectedAsset, historicalReading, needsHistory, history, otherCosts, draft.invoiceDate, assetMetric]);
  const previousInvoice = previousMeter && otherCosts.find(row => row.assetId === selectedAsset?.id &&
    row.invoiceDate === previousMeter.date && row.usageMetric === assetMetric && row.usageReading === previousMeter.value);
  const usageWarning = useMemo(() => selectedAsset && draft.usageReading.trim()
    ? readingConflict(otherCosts, selectedAsset, draft.invoiceDate, draft.usageMetric,
      Number(draft.usageReading.replace(/\s/g, '')), new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' }))
    : undefined, [otherCosts, selectedAsset, draft.usageReading, draft.usageMetric, draft.invoiceDate]);
  const discrepancy = formOpen ? reviewDiscrepancy(draft) : null;
  const costWarnings = <>
    {duplicate && <div className={costReviewStyles.warning} role="status">
      Possible duplicate. The same supplier, invoice number and total already appear on {duplicate.assetTitle}
      {duplicate.invoiceDate ? ' (' + formatCostDate(duplicate.invoiceDate) + ')' : ''}.
    </div>}
    {(!manualCostWizardOpen || manualCostReviewOpen) && usageWarning && <div className={costReviewStyles.warning} role="status">{usageWarning}</div>}
  </>;
  // A newly uploaded file after a failed save is still scoped to the original asset.
  const hasPendingUpload = Boolean(manualCostReviewOpen && draft.invoiceDocumentId && !manualAttachment &&
    !invoices.some(invoice => invoice.id === editingInvoiceId && invoice.invoiceDocumentId === draft.invoiceDocumentId));
  const canChangeReviewAsset = !sharedFlow && !quickLaunchActive && !hasPendingUpload
    && (!assetLockedForFlow || dealerMode) && (!dealerMode || Boolean(pickerBusiness));
  const pastExpense = quickLaunchActive && quickLaunchReturnTo.startsWith('/disposed-assets') && selectedAssetId === initialAssetId;
  const formTitle = manualCostReviewOpen ? 'Review cost' : flow === 'review' ? 'Review cost details'
    : pastExpense ? 'Add past expense' : 'Enter cost manually';
  const invoiceFieldsVisible = flow === 'review' || (manualCostWizardOpen && manualCostWizardStep === 'details');
  const identityVisible = invoiceFieldsVisible;
  const amountsVisible = invoiceFieldsVisible;
  const categoryVisible = flow === 'review' || (manualCostWizardOpen && manualCostWizardStep === 'work');
  const invoiceDateError = identityVisible && !draft.invoiceDate
    ? invoiceDateTyped ? 'Enter a valid invoice date as DD/MM/YYYY.' : 'Enter the invoice date.' : '';
  const costGuide = useFuelGuidance({
    supplierName: identityVisible && !draft.supplierName.trim() ? 'Enter the supplier name.' : '',
    invoiceDate: invoiceDateError,
    totalIncVat: amountsVisible ? invoiceTotalError() : '',
    category: categoryVisible && !currentCategory ? 'Choose a cost category.' : '',
    file: flow === 'upload' && captureUploadPage === 'files' && !automaticUploadFile
      ? captureUploadError || 'Choose an invoice PDF or photos before continuing.' : '',
  });
  const { className: categoryCue, ...categoryControl } = costGuide.field('category', categoryStyles.card);
  // Keep validation active while the owner types, but show a single correction once they pause or leave the field.
  type InvoiceAmount = 'subtotalExVat' | 'vatAmount' | 'totalIncVat';
  const derivedAmount = useRef<InvoiceAmount | null>(null);
  const [reviewReturn, setReviewReturn] = useState(false);
  function updateAmount(key: InvoiceAmount, raw: string) {
    const value = formatInvoiceMoneyInput(raw);
    const {target, value: calculated} = completeAmounts({...draft, [key]: value}, key, derivedAmount.current);
    derivedAmount.current = target;
    setManualCostWizardError('');
    setDraft(current => ({...current, [key]: value, ...(target ? {[target]: calculated} : {})}));
  }
  const [editingAmount, setEditingAmount] = useState<InvoiceAmount | null>(null);
  function amountDisplay(key: InvoiceAmount) {
    const raw = draft[key];
    const value = Number(raw.replace(/\s/g, '').replace(',', '.'));
    return {
      value: editingAmount === key || !raw || !Number.isFinite(value) ? raw :
        ledgerNumber(value, true),
      onFocus: () => setEditingAmount(key),
      onBlur: () => setEditingAmount(null),
    };
  }
  const showCorrection = amountsVisible && discrepancy !== null && !(editingAmount && costGuide.typing);
  const { className: guidedTotal, ...totalControl } = costGuide.field('totalIncVat', fuelStyles.invoiceCurrencyInput);
  const totalCue = discrepancy === null ? guidedTotal : fuelStyles.invoiceCurrencyInput +
    (showCorrection ? ' ' + costReviewStyles.mismatch : '');
  const correctionId = totalControl['data-fuel-control'] + '-correction';
  const costStep = flow === 'upload' ? captureUploadPage
    : flow === 'review' ? 'edit' : manualCostWizardStep;
  const costUploadOpen = flow === 'upload' && !captureAllowance.blocked;
  const costAction = (isSaving || isExtracting || manualCostWizardError) ? '' : costGuide.action;
  const hasInvoiceSearch = invoiceSearch.trim().length > 0;
  const filteredLedger = Boolean(hasInvoiceSearch || activeFilterCount > 0 || focusedBudget);
  const deleteConfirmOpen = Boolean(deleteCandidateInvoice);

  const sourceDraftsRef = useRef<Partial<Record<InvoiceSource, { assetId: string; draft: InvoiceDraft }>>>({});
  const originalDraft = useMemo(() => originalInvoice && selectedAsset
    ? draftFromInvoice(originalInvoice, selectedAsset) : null, [originalInvoice, selectedAsset]);
  const dirty = Boolean(flow && (
    manualAttachment || automaticUploadPages.length || captureNote.trim() || (invoiceDateTyped && !draft.invoiceDate)
    || (originalInvoice && (originalInvoice.assetId !== selectedAssetId || (originalInvoice.costCategory ?? '') !== selectedCategory))
    || draftChanged(draft, originalDraft)
    || Object.values(sourceDraftsRef.current).some(saved =>
      saved && saved.draft.source !== draft.source && draftChanged(saved.draft, null))
    || (initialRecurring && (JSON.stringify(initialRecurring) !== JSON.stringify(recurringDraft)
      || (!assetLockedForFlow && recurringAssetIds.length)))
  ));
  // Escape handlers and pickers may retain the callback from the start of this step.
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const modalOpen = flow === 'bulk' || Boolean(fuelCostInvoiceId) || categoryPickerOpen || sourceChoiceOpen
    || assetPickerOpen || changingReviewAsset
    || flow === 'upload'
    || formOpen
    || recurringOpen
    || filterOpen
    || downloadOpen || Boolean(downloadEntry)
    || deleteConfirmOpen
    || Boolean(managedInvoice)
    || budgetManagerOpen
    || budgetModalOpen
    || Boolean(budgetDeleteCandidate);
  const missingChoice = editingAssetChoice && !isLoading && !pickerChoices.selected;
  const assetGuide = useFuelGuidance({ asset: missingChoice && pickerChoices.rows.length ? 'Select an asset to continue.' : '' });
  useEffect(() => { assetGuide.reset(); }, [editingAssetChoice, pickerSelectionId]);
  const previousReading = changingReviewAsset ? draft : managedInvoice;
  const changingUnit = previousReading && previousReading.usageReading != null && previousReading.usageReading !== ''
    && pickerChoices.selected && pickerSelectionId !== (changingReviewAsset ? selectedAssetId : managedInvoice?.assetId)
    && (pickerChoices.selected.usageMetric ?? 'none') !== previousReading.usageMetric;

  function closeManageCost() {
    setConfirmingCostAsset(false);
    setManagedInvoice(null);
    window.requestAnimationFrame(() => manageCostTriggerRef.current?.focus());
  }

  useEffect(() => {
    if (!managedInvoice || confirmingCostAsset) return;
    const frame = window.requestAnimationFrame(() => manageCostRef.current?.querySelector<HTMLElement>('button')?.focus());
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); closeManageCost(); }
      if (event.key !== 'Tab') return;
      const buttons = manageCostRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', handleKey);
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener('keydown', handleKey); };
  }, [managedInvoice, confirmingCostAsset]);

  useEffect(() => {
    setCurrentInvoicePage(1);
  }, [activeFilters.ownerId, activeFilters.assetId, activeFilters.source, activeFilters.category, activeFilters.supplier, activeFilters.range, activeFilters.from, activeFilters.to, activeFilters.year, activeFilters.month, invoiceSearch]);

  useEffect(() => {
    setCurrentInvoicePage((page) => Math.min(page, totalInvoicePages));
  }, [totalInvoicePages]);

  useEffect(() => {
    if (!modalOpen) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const pageShell = pageShellRef.current;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    pageShell?.setAttribute('inert', '');

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      pageShell?.removeAttribute('inert');
    };
  }, [modalOpen]);

  const budgetPageHadDialog = useRef(false);
  useEffect(() => {
    if (!budgetsPage) return;
    if (budgetModalOpen || budgetDeleteCandidate) { budgetPageHadDialog.current = true; return; }
    if (!budgetPageHadDialog.current) return;
    budgetPageHadDialog.current = false;
    const frame = window.requestAnimationFrame(() => {
      const key = budgetManagerReturnFocusRef.current.replace(/^delete:/, '') || 'add';
      const controls = Array.from(pageShellRef.current?.querySelectorAll<HTMLElement>('[data-budget-trigger]') ?? []);
      (controls.find(node => node.dataset.budgetTrigger === key) ?? controls[0])?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [budgetsPage, budgetModalOpen, budgetDeleteCandidate]);

  useEffect(() => {
    if (!budgetManagerOpen || budgetModalOpen || budgetDeleteCandidate) return undefined;
    const dialog = budgetManagerDialogRef.current;
    if (!dialog) return undefined;
    const dialogElement: HTMLDivElement = dialog;

    const focusFrame = window.requestAnimationFrame(() => {
      const returnTarget = budgetManagerReturnFocusRef.current;
      const returnButton = returnTarget
        ? Array.from(dialogElement.querySelectorAll<HTMLButtonElement>('[data-budget-trigger]'))
          .find((button) => button.dataset.budgetTrigger === returnTarget)
        : null;
      const fallbackButton = dialogElement.querySelector<HTMLButtonElement>('[data-budget-manager-close]')
        ?? dialogElement.querySelector<HTMLButtonElement>('[data-budget-trigger="add"]');
      (returnButton ?? fallbackButton ?? dialogElement).focus();
      budgetManagerReturnFocusRef.current = '';
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setBudgetManagerOpen(false);
        setBudgetManagerNotice(null);
        budgetManagerReturnFocusRef.current = '';
        window.requestAnimationFrame(() => budgetManagerTriggerRef.current?.focus());
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(dialogElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) {
        event.preventDefault();
        dialogElement.focus();
        return;
      }
      const activeIndex = focusable.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1]?.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [budgetDeleteCandidate, budgetManagerOpen, budgetManagerView, budgetModalOpen]);

  useEffect(() => {
    if (!budgetModalOpen || budgetWizardStep === 0) return undefined;
    const focusFrame = window.requestAnimationFrame(() => {
      // A fast click into the amount field can precede this frame. Keep typing there.
      if (document.activeElement instanceof HTMLInputElement && budgetWizardBodyRef.current?.contains(document.activeElement)) return;
      budgetWizardBodyRef.current?.scrollTo({ top: 0, left: 0 });
      const target = budgetDeleteReturnFocusRef.current ? budgetDeleteButtonRef.current : budgetWizardStepHeadingRef.current;
      (target ?? budgetWizardStepHeadingRef.current)?.focus({ preventScroll: true });
      budgetDeleteReturnFocusRef.current = false;
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [budgetModalOpen, budgetWizardStep, budgetSpecific]);

  useEffect(() => {
    if (!budgetModalOpen) return undefined;

    function handleKeyDown(event: KeyboardEvent) {
      // Native confirmation dialogs handle their own focus and Escape.
      if (budgetDialogRef.current?.querySelector('dialog[open]')) return;
      if (event.key === 'Escape' && !budgetSaving) {
        event.preventDefault();
        closeBudgetModal();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = budgetDialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )).filter(control => control.getClientRects().length);
      if (!focusable.length) return;
      const activeIndex = focusable.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1]?.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [budgetModalOpen, budgetSaving, budgetLaunchReturnTo, budgetManagerOpen, budgetDirty]);

  useEffect(() => {
    if (!budgetDeleteCandidate) return undefined;
    const focusFrame = window.requestAnimationFrame(() => budgetDeleteCancelRef.current?.focus());

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !budgetDeletingId) {
        event.preventDefault();
        const returnToForm = budgetDeleteOriginRef.current === 'form';
        budgetDeleteReturnFocusRef.current = returnToForm;
        setBudgetDeleteCandidate(null);
        setBudgetDeleteError('');
        setBudgetModalOpen(returnToForm);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = budgetDeleteCancelRef.current?.closest('[role="alertdialog"]');
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      if (!focusable.length) return;
      const activeIndex = focusable.indexOf(document.activeElement as HTMLButtonElement);
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1]?.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [budgetDeleteCandidate, budgetDeletingId]);

  useEffect(() => {
    if ((!recurringOpen && !categoryPickerOpen) || recurringAssetPickerOpen) return undefined;
    const focusFrame = window.requestAnimationFrame(() => {
      recurringWizardBodyRef.current?.scrollTo({ top: 0, left: 0 });
      const scopeTarget = recurringScopeTriggerRef.current;
      const target = recurringOpen && recurringWizardStep === 1
        ? scopeTarget && !scopeTarget.disabled ? scopeTarget : recurringWizardStepHeadingRef.current
        : recurringWizardStepHeadingRef.current;
      target?.focus({ preventScroll: true });
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.target instanceof Element && event.target.closest('dialog[open]'))) return;
      if (event.key === 'Escape' && !isSaving) {
        event.preventDefault();
        if (changingCategory) returnToCostForm();
        else finishModal();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = recurringWizardStepHeadingRef.current?.closest('[role="dialog"]');
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const activeIndex = focusable.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1]?.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [flow, isSaving, recurringAssetPickerOpen, recurringOpen, recurringWizardStep]);

  useEffect(() => {
    // RecordingWizard remounts its scrolling body for each new step.
    costGuide.reset();
    setEditingAmount(null);
    setInvoiceDateTyped(false);
    if (!formOpen && !costUploadOpen) return;
    const frame = requestAnimationFrame(() => {
      costFormRef.current?.querySelector('h2')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [costStep, formOpen, costUploadOpen]);

  useEffect(() => {
    if (!formOpen && !costUploadOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.target instanceof Element && event.target.closest('dialog[open]'))) return;
      if (event.key === 'Escape' && !isSaving && !isExtracting) {
        event.preventDefault();
        finishModal();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = costFormRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled):not([type="hidden"]):not([tabindex="-1"]), textarea:not(:disabled), [tabindex="0"], summary',
      ));
      if (!focusable.length) return;
      const activeIndex = focusable.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1]?.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSaving, isExtracting, formOpen, costUploadOpen, quickLaunchActive]);

  useEffect(() => {
    if (!recurringOpen || !recurringAssetPickerOpen) return undefined;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeRecurringAssetPicker();
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [recurringAssetPickerOpen, recurringOpen]);

  useEffect(() => {
    if ((!filterOpen && !downloadOpen) || !openFilterDropdown) return undefined;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('[data-filter-dropdown="true"]')) {
        setOpenFilterDropdown(null);
        setFilterAssetSearch('');
        setFilterOwnerSearch('');
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenFilterDropdown(null);
        setFilterAssetSearch('');
        setFilterOwnerSearch('');
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [downloadOpen, filterOpen, openFilterDropdown]);

  async function fetchInvoiceData(filters: InvoiceFilterState): Promise<InvoicesResponse> {
    const response = await desktop.request(accountScopedUrl(buildInvoiceListUrl(filters, apiRoot, pastAssetId)), { cache: 'no-store' });
    const payload = (await response.json()) as InvoicesResponse;
    const data = payload;

    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || 'My Cost Ledger could not be loaded.');
    }

    return data;
  }

  function applyInvoiceData(data: InvoicesResponse) {
    const nextInvoices = data.invoices ?? [];

    setAssets(data.assets ?? []);
    setInvoices(nextInvoices);
    if (data.dealerDefaults) setDealerDefaults(data.dealerDefaults);
    setAvailableYears((current) => {
      const years = new Set(current);
      for (const invoice of nextInvoices) {
        const year = invoiceYear(invoice);
        if (year) years.add(year);
      }
      return Array.from(years).sort((a, b) => b - a);
    });
  }

  async function reloadData(filters: InvoiceFilterState = activeFilters) {
    const data = await fetchInvoiceData(filters);
    applyInvoiceData(data);
  }

  async function fetchCostBudgetData(): Promise<{ budgets: CostBudgetProgress[]; assets: AssetOption[]; registers: Array<{value:string;label:string}> }> {
    const url = budgetLaunchAssetId && budgetLaunchReturnTo.startsWith('/disposed-assets')
      ? '/api/my-invoices/budgets?disposedAssetId=' + encodeURIComponent(budgetLaunchAssetId)
      : '/api/my-invoices/budgets';
    const response = await desktop.request(url, {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = (await response.json().catch(() => null)) as CostBudgetsResponse | null;
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || 'Spending budgets could not be loaded.');
    }
    return {
      budgets: data.budgets ?? [],
      assets: data.assets ?? [], registers: data.registers ?? [],
    };
  }

  async function reloadBudgets(): Promise<void> {
    if (!canManageBudgets) return;
    const data = await fetchCostBudgetData();
    setCostBudgets(data.budgets);
    setBudgetAssets(data.assets); setBudgetRegisters(data.registers);
    setBudgetLoadError('');
  }

  function dispatchCostLedgerUpdated() {
    window.dispatchEvent(new Event('aim4price:cost-ledger-updated'));
  }

  function openBudgetManager() {
    if (!dealerMode) { router.push('/budgets'); return; }
    setBudgetManagerView('choice');
    budgetManagerReturnFocusRef.current = '';
    setBudgetManagerNotice(null);
    setBudgetManagerSearch('');
    setBudgetManagerOpen(true);
  }

  function closeBudgetManager() {
    setBudgetManagerOpen(false);
    setBudgetManagerNotice(null);
    setBudgetManagerSearch('');
    budgetManagerReturnFocusRef.current = '';
    window.requestAnimationFrame(() => budgetManagerTriggerRef.current?.focus());
  }

  function openCreateBudget(requestedAssetId?: unknown) {
    if (!desktop.allow('manageBudgets')) return;
    setGroupBudget(false);
    setGroupName('');
    budgetManagerReturnFocusRef.current = 'add';
    setBudgetManagerNotice(null);
    const candidateAssetId = typeof requestedAssetId === 'string' ? requestedAssetId : budgetLaunchAssetId || activeFilters.assetId;
    const defaultAssetId = candidateAssetId !== 'all' && budgetAssets.some((asset) => asset.id === candidateAssetId) ? candidateAssetId : '';
    setEditingBudgetId(null);
    setBudgetWizardStep(typeof requestedAssetId === 'string' && defaultAssetId ? 2 : 0);
    setBudgetDraft(buildEmptyCostBudgetDraft(defaultAssetId));
    setBudgetSelectedAssetIds(defaultAssetId ? [defaultAssetId] : []);
    setBudgetPickerAssetIds(defaultAssetId ? [defaultAssetId] : []);
    setBudgetAssetSearch('');
    setBudgetFormError('');
    setBudgetModalOpen(true);
  }

  function openEditBudget(budget: CostBudgetProgress) {
    if (!desktop.allow('manageBudgets')) return;
    if (budgetAssetUnavailable(budget, budgetAssets)) {
      const notice: Notice = { tone: 'error', message: 'This asset is unavailable for editing here. You can still view and download the budget.' };
      if (budgetManagerOpen) setBudgetManagerNotice(notice);
      else setNotice(notice);
      return;
    }
    budgetManagerReturnFocusRef.current = budget.id;
    setBudgetManagerNotice(null);
    setGroupBudget(Boolean(budget.groupAssetIds?.length));
    setGroupName(budget.groupAssetIds?.length ? budget.assetTitle : '');
    setEditingBudgetId(budget.id);
    const currentIds = budget.groupAssetIds?.length ? budget.groupAssetIds : budget.assetId ? [budget.assetId]
      : budgetAssets.filter(asset => !budget.registerId || asset.registerId === budget.registerId).map(asset => asset.id);
    setShowMoreBudgetAssets(false);
    setOriginalBudgetAssets(currentIds);
    setBudgetWizardStep(0);
    setBudgetDraft({
      assetId: budget.assetId || (budget.groupAssetIds?.length ? 'group' : 'all'),
      period: budget.period,
      amount: formatBudgetInput(formatMoneyWithCents(budget.amount)),
      registerId: budget.registerId || '', categories: budget.categories?.length ? budget.categories : ['all'],
      includeVat: budget.includeVat !== false,
      includeFuelSlipCosts: budget.includeFuelSlipCosts,
    });
    setBudgetSelectedAssetIds(budget.groupAssetIds?.length ? budget.groupAssetIds : budget.assetId ? [budget.assetId] : []);
    setBudgetPickerAssetIds(currentIds);
    setBudgetAssetSearch('');
    setBudgetFormError('');
    setBudgetModalOpen(true);
  }

  const keepExistingScope = editingBudget && !editingBudget.assetId && !editingBudget.groupAssetIds?.length
    && budgetPickerAssetIds.length === originalBudgetAssets.length
    && originalBudgetAssets.every(id => budgetPickerAssetIds.includes(id));
  // A two-member group may become a single-asset budget when a member leaves.
  const requiresGroup = Boolean(editingBudget?.groupAssetIds?.length &&
    !(budgetPickerAssetIds.length===1 && originalBudgetAssets.includes(budgetPickerAssetIds[0])));
  const previewKey = adjustment && editingBudget && budgetWizardStep===4 && budgetModalOpen
    && editingBudget.period===budgetDraft.period && editingBudget.includeVat===budgetDraft.includeVat
    && editingBudget.includeFuelSlipCosts===budgetDraft.includeFuelSlipCosts
    && (editingBudget.categories||[]).join(',')===selectedBudgetCategories
    ? JSON.stringify({ids:budgetSelectedAssetIds,revision:editingBudget.revision}) : '';
  const [estimate,setEstimate]=useState<{key:string;amount:number}|null>(null);
  const estimateKey = editingBudgetId + ':' + previewKey;
  const historical = estimate?.key===estimateKey ? estimate.amount : null;
  useEffect(()=>{
    setEstimate(null);
    if(!previewKey || !editingBudgetId) return;
    const controller=new AbortController();
    void desktop.request('/api/my-invoices/budgets/'+encodeURIComponent(editingBudgetId)+'/estimate',{
      method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:previewKey,signal:controller.signal,
    }).then(async result=>{
      if(!result.ok) return;
      const data=await result.json();
      if(!controller.signal.aborted && Number.isFinite(data.amount)) setEstimate({key:estimateKey,amount:data.amount});
    }).catch(()=>{ /* A missing estimate never prevents a manual adjustment. */ });
    return ()=>controller.abort();
  },[editingBudgetId,previewKey,estimateKey]);
  function chooseLimit(amount:number|null) {
    setBudgetFormError('');
    setBudgetDraft(current => ({...current, manualAmount: true, individualAmounts: undefined, amount: formatLimit(amount ?? undefined)}));
    if(amount===null) document.getElementById('budget-limit-amount')?.focus();
  }
  const availableBudgetIds = useMemo(() => new Set(budgetAssets.map(asset => asset.id)), [budgetAssets]);
  const hasMoreBudgetAssets = editingBudgetId && (
    originalBudgetAssets.length < availableBudgetIds.size ||
    originalBudgetAssets.filter(id => availableBudgetIds.has(id)).length < availableBudgetIds.size
  );
  const missingBudgetIds = budgetPickerAssetIds.filter(id => !availableBudgetIds.has(id));
  const validAssetSelection = !missingBudgetIds.length && (keepExistingScope || budgetPickerAssetIds.length >= (requiresGroup ? 2 : 1));

  function confirmBudgetAssetPicker() {
    if (!validAssetSelection) return;
    const selectedIds = keepExistingScope ? [] : budgetPickerAssetIds;
    const changed = editingBudget && adjustGroupAmount(editingBudget.amount,budgetSelectedAssetIds,selectedIds);
    const nextStep = editingBudgetId || selectedIds.length < 2 ? 2 : 1;
    const dropSharedLimit = !editingBudget && groupBudget && selectedIds.length < 2;
    const previousAsset = budgetSelectedAssetIds[0];
    const moveSingleLimit = !editingBudget && budgetSelectedAssetIds.length === 1
      && (selectedIds.length > 1 || previousAsset !== selectedIds[0]);
    if (editingBudget) setGroupBudget(selectedIds.length > 1);
    else if (dropSharedLimit) setGroupBudget(false);
    setBudgetSelectedAssetIds(selectedIds);
    setBudgetDraft(current => ({
      ...current,
      // A manual limit belongs to the original asset, even after adding more assets.
      ...(moveSingleLimit && current.manualAmount ? {
        individualAmounts: { ...current.individualAmounts, [previousAsset]: current.amount },
        amount: '', manualAmount: false, reviewed: undefined,
      } : {}),
      ...(dropSharedLimit ? { amount: '', manualAmount: false, reviewed: undefined } : {}),
      ...(changed && editingBudget ? {amount:formatBudgetInput(formatMoneyWithCents(editingBudget.amount))} : {}),
      assetId: selectedIds[0] || 'all',
      registerId: keepExistingScope ? editingBudget.registerId || '' : '',
    }));
    setBudgetFormError('');
    setBudgetAssetSearch('');
    setBudgetSpecific(false);
    if (budgetReviewEdit) {
      setBudgetReviewEdit(null);
      if (!editingBudget && !sameSelection(selectedIds, budgetSelectedAssetIds)) {
        setBudgetWizardStep(nextStep);
        return;
      }
      const shared = editingBudget ? selectedIds.length > 1 : groupBudget;
      const conflict = keepExistingScope
        ? budgetUnavailableAllPeriods.has(budgetDraft.period)
        : !shared && selectedIds.some(id => budgetPeriodUnavailableAssetIds.has(id));
      if (conflict) {
        setBudgetFormError('A selected asset already has this budget. Change the period or categories.');
        setBudgetWizardStep(3);
      } else {
        setBudgetWizardStep(!editingBudgetId || changed || (shared && !groupName.trim()) ? 4 : 5);
      }
      return;
    }
    setBudgetWizardStep(nextStep);
  }

  function toggleBudgetPickerAsset(assetId: string) {
    setBudgetPickerAssetIds((current) => {
      return current.includes(assetId)
        ? current.filter((id) => id !== assetId)
        : [...current, assetId];
    });
  }

  function toggleAllFilteredBudgetAssets() {
    if (!filteredBudgetAssets.length) return;
    const visibleIds = new Set(filteredBudgetAssets.map((asset) => asset.id));
    setBudgetPickerAssetIds((current) => allFilteredBudgetAssetsSelected
      ? current.filter((id) => !visibleIds.has(id))
      : Array.from(new Set([...current, ...visibleIds])));
  }

  function resetBudgetWizard() {
    assetBudgetLaunchActive.current = false;
    budgetDeleteReturnFocusRef.current = false;
    setBudgetModalOpen(false);
    setBudgetReviewEdit(null);
    setBudgetSpecific(false);
    setGroupBudget(false);
    setGroupName('');
    setShowMoreBudgetAssets(false);
    setOriginalBudgetAssets([]);
    setBudgetAssetSearch('');
    setBudgetSelectedAssetIds([]);
    setBudgetPickerAssetIds([]);
    setBudgetWizardStep(0);
    setEditingBudgetId(null);
    setBudgetDraft(buildEmptyCostBudgetDraft());
    setBudgetFormError('');
  }

  function closeBudgetModal() {
    if (budgetSaving) return;
    if (budgetDirty) {
      budgetDiscardRef.current?.showModal();
      return;
    }
    finishBudgetExit();
  }

  function finishBudgetExit() {
    if (budgetSaving) return;
    budgetDiscardRef.current?.close();
    const returnToAsset = assetBudgetLaunchActive.current && budgetLaunchReturnTo;
    resetBudgetWizard();
    if (returnToAsset) window.location.assign(returnToAsset);
    else if (budgetManagerOpen) closeBudgetManager();
  }

  function showBudgetFieldError(message: string) {
    setBudgetFormError(message);
    requestAnimationFrame(() => {
      const target = budgetWizardBodyRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]');
      target?.focus({preventScroll: true});
      target?.scrollIntoView({block: 'center', inline: 'nearest'});
    });
  }

  function editBudgetSection(step: 0 | 2 | 3 | 4) {
    setBudgetFormError('');
    setBudgetReviewEdit({ draft: budgetDraft, name: groupName, picker: budgetPickerAssetIds });
    setBudgetSpecific(step === 2 && !allCostCategoriesSelected(budgetDraft.categories));
    setBudgetWizardStep(step);
  }

  function continueBudgetWizard() {
    setBudgetFormError('');
    if (budgetWizardStep === 1) {
      setBudgetWizardStep(2);
      return;
    }
    if (budgetWizardStep === 2) {
      if (!budgetDraft.categories.length) return;
      if (!budgetReviewEdit) {
        setBudgetWizardStep(3);
        return;
      }
      setBudgetReviewEdit(null);
    }
    // A shortcut from review must still check the newly selected costs for duplicates.
    if (budgetWizardStep === 3 || (budgetWizardStep === 2 && budgetReviewEdit)) {
      const unavailableCount = groupBudget ? 0 : budgetSelectedAssetIds.filter((id) => budgetPeriodUnavailableAssetIds.has(id)).length;
      const allAssetsUnavailable = budgetDraft.assetId === 'all'
        && budgetUnavailableAllPeriods.has(budgetDraft.period);
      if (unavailableCount || allAssetsUnavailable) {
        setBudgetWizardStep(3);
        setBudgetFormError(allAssetsUnavailable
          ? `A ${budgetDraft.period} budget already covers these costs for this scope. Change the period or categories.`
          : `${unavailableCount} selected ${unavailableCount === 1 ? 'asset already has' : 'assets already have'} a ${budgetDraft.period} budget. Change the period, categories or assets.`);
        return;
      }
      setBudgetWizardStep(budgetReviewEdit && editingBudgetId ? 5 : 4);
      return;
    }
    if (budgetWizardStep === 4) {
      if (groupBudget && !groupName.trim()) {
        showBudgetFieldError('Enter a group name.');
        return;
      }
      if (!budgetLimitIsValid) {
        showBudgetFieldError(budgetLimitError);
        return;
      }
      // Freeze the amounts the owner saw, including when retrying a partial save.
      if (!editingBudgetId) {
        const byAsset = individual ? Object.fromEntries(budgetSelectedAssetIds.map(id => [id, individualText(id)])) : undefined;
        setBudgetDraft(current => ({ ...current, reviewed: { amount: limitText, byAsset } }));
      }
      setBudgetReviewEdit(null);
      setBudgetWizardStep(5);
    }
  }

  function goBackBudgetWizard() {
    setBudgetFormError('');
    if (budgetWizardStep === 2 && budgetSpecific) {
      setBudgetSpecific(false);
      return;
    }
    if (budgetReviewEdit) {
      setBudgetDraft(budgetReviewEdit.draft);
      setGroupName(budgetReviewEdit.name);
      setBudgetPickerAssetIds(budgetReviewEdit.picker);
      setBudgetAssetSearch('');
      setBudgetReviewEdit(null);
      setBudgetWizardStep(5);
      return;
    }
    if (budgetWizardStep === firstBudgetStep) {
      setBudgetWizardStep(0);
      return;
    }
    setBudgetWizardStep((current) => Math.max(0, current - 1) as BudgetWizardStep);
  }

  async function saveCostBudget() {
    if (budgetWizardStep !== 5 || budgetSaving) return;
    if (budgetSelectedAssetIds.some(id => !availableBudgetIds.has(id))) {
      setBudgetPickerAssetIds(budgetSelectedAssetIds);
      setBudgetAssetSearch('');
      setBudgetWizardStep(0);
      return;
    }
    if (!budgetLimitIsValid) {
      setBudgetWizardStep(4);
      setBudgetFormError(budgetLimitError);
      return;
    }
    const wasEditing = Boolean(editingBudgetId);
    const assetIdsToSave: Array<string | null> = groupBudget ? [null] : editingBudgetId
      ? [budgetSelectedAssetIds[0] ?? (budgetDraft.assetId === 'all' ? null : budgetDraft.assetId || null)]
      : budgetSelectedAssetIds;
    if (!assetIdsToSave.length) {
      setBudgetWizardStep(0);
      setBudgetFormError('Choose at least one asset.');
      return;
    }
    setBudgetSaving(true);
    setBudgetFormError('');

    try {
      const saveResults = await Promise.all(assetIdsToSave.map(async (assetId) => {
        const endpoint = editingBudgetId
          ? `/api/my-invoices/budgets/${encodeURIComponent(editingBudgetId)}`
          : '/api/my-invoices/budgets';
        try {
          const response = await desktop.request(endpoint, {
            method: editingBudgetId ? 'PATCH' : 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              assetId,
              ...(groupBudget ? {groupName: groupName.trim(), groupAssetIds: budgetSelectedAssetIds} : {}),
              period: budgetDraft.period,
              amount: individual && assetId ? individualText(assetId) : limitText,
              registerId: budgetDraft.registerId || null, categories: budgetCategoryFilter,
              includeVat: budgetDraft.includeVat,
              includeFuelSlipCosts: budgetDraft.includeFuelSlipCosts,
            }),
          });
          const data = (await response.json().catch(() => null)) as CostBudgetsResponse | null;
          if (!response.ok || !data?.ok) {
            throw new Error(data?.error || 'The spending budget could not be saved.');
          }
          return { assetId, ok: true as const };
        } catch (error) {
          return {
            assetId,
            ok: false as const,
            error: error instanceof Error ? error.message : 'The spending budget could not be saved.',
          };
        }
      }));
      const failedSaves = saveResults.filter((result) => !result.ok);
      if (failedSaves.length) {
        const completedCount = saveResults.length - failedSaves.length;
        if (completedCount) await reloadBudgets();
        if (!wasEditing && !groupBudget) {
          const remainingAssetIds = failedSaves.flatMap((result) => result.assetId ? [result.assetId] : []);
          setBudgetSelectedAssetIds(remainingAssetIds);
          setBudgetPickerAssetIds(remainingAssetIds);
          setBudgetDraft((current) => ({ ...current, assetId: remainingAssetIds[0] ?? '' }));
        }
        const firstError = failedSaves[0]?.error || 'The spending budget could not be saved.';
        throw new Error(completedCount
          ? `${completedCount} ${completedCount === 1 ? 'budget was' : 'budgets were'} created. ${failedSaves.length} could not be saved: ${firstError}`
          : firstError);
      }

      await reloadBudgets();
      resetBudgetWizard();
      const successNotice: Notice = {
        tone: 'success',
        message: wasEditing
          ? 'Spending budget updated.'
          : assetIdsToSave.length === 1
            ? 'Spending budget created.'
            : `${assetIdsToSave.length} spending budgets created.`,
      };
      setBudgetManagerView('list');
      setBudgetManagerNotice(successNotice);
      setNotice(successNotice);
      dispatchCostLedgerUpdated();
    } catch (error) {
      setBudgetFormError(error instanceof Error ? error.message : 'The spending budget could not be saved.');
    } finally {
      setBudgetSaving(false);
    }
  }

  function askToDeleteBudget(candidate?: CostBudgetProgress) {
    const budget = candidate ?? (editingBudgetId
      ? costBudgets.find((item) => item.id === editingBudgetId) ?? null
      : null);
    if (!budget) return;
    budgetDeleteOriginRef.current = candidate ? 'manager' : 'form';
    if (candidate) budgetManagerReturnFocusRef.current = `delete:${budget.id}`;
    setBudgetModalOpen(false);
    setBudgetAssetSearch('');
    setBudgetDeleteError('');
    budgetDeleteReturnFocusRef.current = false;
    setBudgetDeleteCandidate(budget);
  }

  function closeDeleteBudgetDialog() {
    if (budgetDeletingId) return;
    const returnToForm = budgetDeleteOriginRef.current === 'form';
    budgetDeleteReturnFocusRef.current = returnToForm;
    setBudgetDeleteCandidate(null);
    setBudgetDeleteError('');
    setBudgetAssetSearch('');
    setBudgetModalOpen(returnToForm);
  }

  async function confirmDeleteBudget() {
    if (!budgetDeleteCandidate) return;
    const budgetId = budgetDeleteCandidate.id;
    setBudgetDeletingId(budgetId);
    setBudgetDeleteError('');

    try {
      const response = await desktop.request(`/api/my-invoices/budgets/${encodeURIComponent(budgetId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = (await response.json().catch(() => null)) as CostBudgetsResponse | null;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || 'The spending budget could not be deleted.');
      }

      await reloadBudgets();
      if (focusedBudgetId === budgetId) clearFocusedBudgetView();
      setBudgetDeleteCandidate(null);
      resetBudgetWizard();
      budgetManagerReturnFocusRef.current = 'add';
      const successNotice: Notice = { tone: 'success', message: 'Spending budget deleted.' };
      setBudgetManagerView('list');
      setBudgetManagerNotice(successNotice);
      setNotice(successNotice);
      dispatchCostLedgerUpdated();
    } catch (error) {
      setBudgetDeleteError(error instanceof Error ? error.message : 'The spending budget could not be deleted.');
    } finally {
      setBudgetDeletingId(null);
    }
  }

  function removeBudgetQueryParameter() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('budgetId')) return;
    for (const key of ['budgetId', 'assetId', 'year', 'month']) {
      url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function clearFocusedBudgetView() {
    setFocusedBudgetId(null);
    setActiveFilters(DEFAULT_FILTERS);
    setDraftFilters(DEFAULT_FILTERS);
    removeBudgetQueryParameter();
  }

  function defaultUsageMetricForAsset(assetId: string): UsageMetric {
    const asset = assets.find((candidate) => candidate.id === assetId);
    return asset?.usageMetric ?? 'none';
  }

  function buildDraftForAsset(source: InvoiceSource, assetId: string): InvoiceDraft {
    return {
      ...buildEmptyDraft(source, dealerMode ? dealerDefaults.supplierName : ''),
      usageMetric: defaultUsageMetricForAsset(assetId),
    };
  }

  function closeModal() {
    if (isSaving || isExtracting) return;
    if (flow === 'category') {
      if (manualOnly || (recurringBudget && assetLockedForFlow)) finishModal();
      else if (assetLockedForFlow) setFlow('source-choice');
      else if (captureMethod === 'recurring') {
        setRecurringWizardStep(1);
        setFlow('recurring');
      } else setFlow(captureMethod === 'automatic' ? 'asset-automatic' : 'asset-manual');
      return;
    }
    if (flow === 'upload') { setFlow('category'); return; }
    if (flow === 'asset-first') { finishModal(); return; }
    if (flow === 'asset-manual' || flow === 'asset-automatic') { setFlow('source-choice'); return; }
    finishModal();
  }

  function draftChanged(value: InvoiceDraft, original: InvoiceDraft | null) {
    const baseline = original ?? buildEmptyDraft(value.source, dealerMode ? dealerDefaults.supplierName : '');
    return (Object.keys(baseline) as (keyof InvoiceDraft)[]).some(key =>
      (original || key !== 'usageMetric') && value[key] !== baseline[key]);
  }

  function finishModal() {
    if (dirtyRef.current) { setConfirmDiscard(true); return; }
    resetCostFlow();
  }

  function resetCostFlow() { finishCostFlow(); }

  function finishCostFlow(savedCost?:string) {
    derivedAmount.current = null;
    setReviewReturn(false);
    dirtyRef.current = false;
    setConfirmDiscard(false);
    setOriginalInvoice(null);
    setInitialRecurring(null);
    setReviewAssetId('');
    sourceDraftsRef.current = {};
    recurringDraftStartedRef.current = false;
    setRecurringBudget(null);
    const budgetTrigger = recurringBudgetTrigger.current;
    recurringBudgetTrigger.current = null;
    recurringSaved.current = null;
    if (budgetTrigger) window.requestAnimationFrame(() => budgetTrigger.focus({ preventScroll: true }));
    if (sharedFlow) { sharedFlow.onClose(); return; }
    const shouldReturn = quickLaunchActive && quickLaunchReturnTo;
    setFlow(null);
    setPickerOwnerId('');
    setSelectedAssetId('');
    setPickerSearch('');
    setEditingInvoiceId(null);
    setManualAttachment(null);
    setAutomaticUploadFile(null);
    setAutomaticUploadPages([]);
    setCaptureNote('');
    setCaptureUploadPage('files');
    setCaptureUploadError('');
    setUploadedDocument(null);
    setRawTextPreview('');
    setExtractionWarnings([]);
    setManualCostWizardStep('details');
    setManualCostWizardError('');
    setAssetLockedForFlow(false);
    setDraft(buildEmptyDraft('manual', dealerMode ? dealerDefaults.supplierName : ''));
    setRecurringDraft(buildRecurringCommitmentDraft());
    setRecurringAssetIds([]);
    setRecurringPickerAssetIds([]);
    setRecurringAssetPickerOpen(false);
    setRecurringAssetSearch('');
    setRecurringWizardStep(1);
    setRecurringError('');
    setQuickLaunchActive(false);

    if (shouldReturn) {
      const destination = new URL(shouldReturn, window.location.origin);
      if (savedCost && destination.pathname === '/maintenance' && destination.searchParams.has('maintenanceId')) {
        destination.searchParams.set('savedCost', savedCost);
      }
      window.location.assign(destination.href);
    }
  }

  const recurringDraftStartedRef = useRef(false);
  function openAddInvoiceModal(assetId = '') {
    if (!desktop.allow('addCosts')) return;
    sourceDraftsRef.current = {};
    recurringDraftStartedRef.current = false;
    const normalizedAssetId = (pastAssetId && assetId === pastAssetId) || costEntryAssets.some((asset) => asset.id === assetId.trim()) ? assetId.trim() : '';
    setNotice(null);
    setSelectedAssetId(normalizedAssetId);
    setPickerOwnerId(assets.find((asset) => asset.id === normalizedAssetId)?.ownerUserId ?? '');
    setPickerSearch('');
    setEditingInvoiceId(null);
    setManualAttachment(null);
    setAutomaticUploadFile(null);
    setAutomaticUploadPages([]);
    setCaptureNote('');
    setCaptureUploadPage('files');
    setCaptureUploadError('');
    setUploadedDocument(null);
    setRawTextPreview('');
    setExtractionWarnings([]);
    setManualCostWizardStep('details');
    setManualCostWizardError('');
    setAssetLockedForFlow(Boolean(normalizedAssetId));
    setDraft(buildEmptyDraft('manual', dealerMode ? dealerDefaults.supplierName : ''));
    setCaptureMethod('manual');
    setFlow(manualOnly ? 'category' : dealerMode && !normalizedAssetId ? 'asset-first' : 'source-choice');
  }

  function chooseCaptureMethod(method: typeof captureMethod) {
    if (desktop.workspace && method !== 'manual') { desktop.unavailable(); return; }
    setCaptureMethod(method);
    if (assetLockedForFlow) { setFlow('category'); return; }
    if (method === 'recurring') {
      startRecurringCommitment('');
      return;
    }
    setFlow(method === 'automatic' ? 'asset-automatic' : 'asset-manual');
  }

  function returnToCostForm() {
    setFlow(draft.source === 'automatic' ? 'review' : 'manual-form');
  }

  function chooseCostCategory(category: string) {
    setSelectedCategory(category);
    if (changingCategory) { returnToCostForm(); return; }
    if (captureMethod === 'recurring') startRecurringCommitment(category);
    else startFlow(captureMethod);
  }

  function startFlow(source: InvoiceSource) {
    if (desktop.workspace && source === 'automatic') { desktop.unavailable(); return; }
    if (sourceDraftsRef.current[draft.source]) {
      sourceDraftsRef.current[draft.source] = { assetId: selectedAssetId, draft };
    }
    const presetAssetId = selectedAssetId && (pastExpense || costEntryAssets.some((asset) => asset.id === selectedAssetId))
      ? selectedAssetId
      : '';
    if (dealerMode && !presetAssetId) { setFlow('asset-first'); return; }
    setNotice(null);
    setSelectedAssetId(presetAssetId);
    setPickerOwnerId(assets.find((asset) => asset.id === presetAssetId)?.ownerUserId ?? '');
    setPickerSearch('');
    setEditingInvoiceId(null);
    setCaptureUploadError('');
    setExtractionWarnings([]);
    setManualCostWizardStep('details');
    setManualCostWizardError('');
    const saved = sourceDraftsRef.current[source];
    const nextDraft = saved && saved.assetId === presetAssetId
      ? saved.draft
      : presetAssetId ? buildDraftForAsset(source, presetAssetId) : buildEmptyDraft(source, dealerMode ? dealerDefaults.supplierName : '');
    sourceDraftsRef.current[source] = { assetId: presetAssetId, draft: nextDraft };
    derivedAmount.current = null;
    setReviewReturn(false);
    setDraft(nextDraft);
    setFlow(presetAssetId
      ? source === 'manual' ? 'manual-form' : 'upload'
      : source === 'manual' ? 'asset-manual' : 'asset-automatic');
  }

  function openBudgetRecurringCost(budget: TrackedBudget, onSaved: () => void) {
    if (!desktop.allow('addCosts')) return;
    if (budget.assetId && !budgetAssets.some(asset => asset.id === budget.assetId && (!budget.registerId || asset.registerId === budget.registerId))) {
      setNotice({ tone: 'error', message: 'This budget’s asset is no longer available. Refresh your budgets to try again.' });
      return;
    }
    recurringSaved.current = onSaved;
    recurringBudgetTrigger.current = document.getElementById(`cost-budget-${budget.id}`)?.querySelector<HTMLElement>('[data-budget-trigger]') ?? null;
    recurringDraftStartedRef.current = false;
    setNotice(null);
    setRecurringBudget(budget);
    setSelectedAssetId(budget.assetId || '');
    setAssetLockedForFlow(Boolean(budget.assetId));
    setCaptureMethod('recurring');
    if (budget.assetId) setFlow('category');
    else startRecurringCommitment('');
  }

  function startRecurringCommitment(category: string) {
    if (desktop.workspace) { desktop.unavailable(); return; }
    recurringGuide.reset();
    if (recurringDraftStartedRef.current) {
      if (category) setRecurringDraft(current => ({ ...current, category }));
      setRecurringWizardStep(category ? 3 : 1);
      setFlow('recurring');
      return;
    }
    recurringDraftStartedRef.current = true;
    const presetAssetIds = category && selectedAssetId && recurringAssets.some((asset) => asset.id === selectedAssetId)
      ? [selectedAssetId]
      : [];
    setNotice(null);
    const initial = { ...buildRecurringCommitmentDraft(), category };
    setInitialRecurring(initial);
    setSplitMode('unallocated');
    setShareAmounts({});
    setRecurringDraft(initial);
    setRecurringAssetIds(presetAssetIds);
    setRecurringPickerAssetIds(presetAssetIds);
    setRecurringAssetPickerOpen(false);
    setRecurringAssetSearch('');
    setRecurringWizardStep(presetAssetIds.length ? 3 : 1);
    setRecurringError('');
    setFlow('recurring');
  }

  function openRecurringAssetPicker() {
    if (assetLockedForFlow) return;
    recurringGuide.reset();
    setRecurringPickerAssetIds(recurringAssetIds);
    setRecurringAssetSearch('');
    setRecurringAssetPickerOpen(true);
  }

  function closeRecurringAssetPicker() {
    setRecurringAssetPickerOpen(false);
    setRecurringAssetSearch('');
    window.requestAnimationFrame(() => recurringScopeTriggerRef.current?.focus());
  }

  function confirmRecurringAssetPicker() {
    if (!recurringPickerAssetIds.length) return;
    setRecurringAssetIds(recurringPickerAssetIds);
    setRecurringError('');
    setRecurringAssetPickerOpen(false);
    setRecurringAssetSearch('');
    setFlow('category');
  }

  function toggleRecurringAsset(assetId: string) {
    setRecurringPickerAssetIds((current) => current.includes(assetId)
      ? current.filter((id) => id !== assetId)
      : [...current, assetId]);
  }

  function toggleAllFilteredRecurringAssets() {
    if (!filteredRecurringAssets.length) return;
    const visibleIds = new Set(filteredRecurringAssets.map((asset) => asset.id));
    setRecurringPickerAssetIds((current) => allFilteredRecurringAssetsSelected
      ? current.filter((id) => !visibleIds.has(id))
      : Array.from(new Set([...current, ...visibleIds])));
  }

  function setRecurringField<K extends keyof RecurringCommitmentDraft>(key: K, value: RecurringCommitmentDraft[K]) {
    setRecurringError('');
    setRecurringDraft((current) => ({ ...current, [key]: value }));
  }

  function recurringDetailsError(): string {
    if (!recurringDraft.description.trim()) return 'Add a short description for this recurring cost.';
    if (!Number.isFinite(recurringAmountValue) || recurringAmountValue <= 0) return 'Enter an amount greater than R 0.';
    return '';
  }

  function recurringScheduleError(): string {
    if (!recurringDraft.startDate) return 'Choose a start date.';
    if (recurringDraft.endDate && recurringDraft.endDate < recurringDraft.startDate) {
      return 'The end date cannot be before the start date.';
    }
    return '';
  }

  function continueRecurringWizard() {
    setRecurringError('');
    if (!recurringGuide.validate()) return;
    if (recurringWizardStep === 3 && shareError) {
      setRecurringError(shareError);
      return;
    }
    if (recurringWizardStep === 1) {
      setFlow('category');
      return;
    }
    setRecurringWizardStep((current) => Math.min(6, current + 1) as RecurringWizardStep);
  }

  function goBackRecurringWizard() {
    setRecurringError('');
    recurringGuide.reset();
    if (recurringWizardStep === 1) {
      if (recurringBudget) finishModal();
      else setFlow('source-choice');
      return;
    }
    if (recurringWizardStep === 3) {
      setFlow('category');
      return;
    }
    setRecurringWizardStep(current => (current - 1) as RecurringWizardStep);
  }

  async function submitRecurringCommitment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRecurringError('');
    if (recurringWizardStep !== 6) {
      continueRecurringWizard();
      return;
    }
    if (!recurringAssetIds.length) {
      setRecurringWizardStep(1);
      setRecurringError('Choose at least one saved asset.');
      return;
    }
    const validationError = recurringDetailsError() || shareError;
    if (validationError) {
      setRecurringWizardStep(3);
      setRecurringError(validationError);
      return;
    }
    const scheduleError = recurringScheduleError();
    if (scheduleError) {
      setRecurringWizardStep(5);
      setRecurringError(scheduleError);
      return;
    }
    setIsSaving(true);
    try {
      const response = await desktop.request(accountScopedUrl('/api/recurring-commitments'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...recurringDraft,
          amount: recurringDraft.amount.replace(/\s/g, '').replace(',', '.'),
          assetIds: recurringAssetIds,
          splitMode,
          shareAmounts: splitMode === 'individual' ? Object.fromEntries(recurringAssetIds.map(id => [id, shareAmounts[id]])) : undefined,
          status: 'active',
        }),
      });
      const payload = await response.json() as RecurringCommitmentResponse;
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'The recurring cost could not be saved.');
      const returnToPayments = recurringSaved.current;
      if (returnToPayments) recurringBudgetTrigger.current = null;
      resetCostFlow();
      returnToPayments?.();
      setNotice({ tone: 'success', message: 'Recurring cost saved.' });
      if (budgetsPage) void reloadBudgets().catch(() => setBudgetLoadError('Refresh budgets to see the saved recurring cost.'));
    } catch (error) {
      setRecurringError(error instanceof Error ? error.message : 'The recurring cost could not be saved.');
    } finally {
      setIsSaving(false);
    }
  }

  function chooseReviewAsset() {
    if (isSaving || !manualCostReviewOpen || !canChangeReviewAsset) return;
    setPickerSearch('');
    setReviewAssetId(selectedAssetId);
    setFlow('review-asset');
  }

  function confirmReviewAsset() {
    const next = pickerChoices.selected;
    if (!changingReviewAsset || !canChangeReviewAsset || !next) return;
    if (next.id !== selectedAssetId) {
      setSelectedAssetId(next.id);
      // Never transfer a reading into a different unit.
      if ((next.usageMetric ?? 'none') !== draft.usageMetric) {
        setDraft(current => ({ ...current, usageMetric: next.usageMetric ?? 'none', usageReading: '' }));
      }
      setManualCostWizardError('');
    }
    returnToCostForm();
  }

  function invoiceTotalError(): string {
    if (!draft.totalIncVat.trim() || !Number.isFinite(manualCostTotalValue) || (manualCostWizardOpen && manualCostTotalValue <= 0)) {
      return 'Enter the total amount including VAT before continuing.';
    }
    if (discrepancy !== null) return 'Subtotal plus VAT must equal the total.';
    if (manualCostSubtotalValue > manualCostTotalValue) return 'Subtotal exceeds the total.';
    if (manualCostVatValue > manualCostTotalValue) return 'VAT exceeds the total.';
    return '';
  }

  function reviewEdit(step: ManualCostWizardStep, label: string) {
    if (!manualSteps.includes(step)) return null;
    return <button type="button" className={costReviewStyles.edit} disabled={isSaving}
      aria-label={'Edit ' + label} onClick={() => {
        setManualCostWizardError('');
        setReviewReturn(true);
        setManualCostWizardStep(step);
      }}>Edit</button>;
  }

  function continueManualCostWizard() {
    setManualCostWizardError('');
    if (!costGuide.validate()) return;
    const next = reviewReturn ? 'confirm' : manualSteps[manualIndex + 1];
    setReviewReturn(false);
    if (next) setManualCostWizardStep(next);
  }

  function goBackManualCostWizard() {
    setManualCostWizardError('');
    setReviewReturn(false);
    const previous = manualSteps[manualIndex - 1];
    if (previous) setManualCostWizardStep(previous);
  }

  function leaveManualCostWizard() {
    setManualCostWizardError('');
    if (editingInvoiceId) {
      finishModal();
      return;
    }
    setFlow('category');
  }

  function selectAssetAndContinue(assetId: string) {
    if (!costEntryAssets.some((asset) => asset.id === assetId)) return;
    setSelectedAssetId(assetId);
    setPickerSearch('');
    setAssetLockedForFlow(false);
    setManualCostWizardStep('details');
    setManualCostWizardError('');

    if (flow === 'asset-first') {
      setAssetLockedForFlow(true);
      if (assetId !== selectedAssetId) {
        sourceDraftsRef.current = {};
        setManualAttachment(null);
        setAutomaticUploadFile(null);
        setAutomaticUploadPages([]);
        setCaptureNote('');
        setCaptureUploadPage('files');
        setCaptureUploadError('');
        setUploadedDocument(null);
        setRawTextPreview('');
        setExtractionWarnings([]);
        setDraft(buildDraftForAsset('manual', assetId));
      }
      setFlow('source-choice');
      return;
    }

    if (assetId !== selectedAssetId) {
      // Retain invoice fields when revisiting the picker, never carry a meter reading across assets.
      const metric = defaultUsageMetricForAsset(assetId);
      sourceDraftsRef.current = {};
      const nextDraft = { ...draft, usageMetric: metric, usageReading: '' };
      sourceDraftsRef.current[draft.source] = { assetId, draft: nextDraft };
      setDraft(nextDraft);
    }
    setFlow('category');
  }

  function openFilterPanel() {
    setRangeError('');
    setDraftFilters(activeFilters);
    setOpenFilterDropdown(null);
    setFilterAssetSearch('');
    setFilterOwnerSearch('');
    setLedgerFilterOpen(true);
  }

  function closeFilterPanel() {
    setDraftFilters(activeFilters);
    setOpenFilterDropdown(null);
    setFilterAssetSearch('');
    setFilterOwnerSearch('');
    setLedgerFilterOpen(false);
  }

  function applyFilters() {
    if (draftFilters.range && (!draftFilters.from || !draftFilters.to || draftFilters.from > draftFilters.to)) {
      setRangeError(!draftFilters.from || !draftFilters.to ? 'Enter both dates.' : 'The end date must be on or after the start date.');
      return;
    }
    if (downloadOpen) {
      setDownloadStage('format');
      return;
    }
    setActiveFilters(draftFilters);
    setFocusedBudgetId(null);
    removeBudgetQueryParameter();
    setOpenFilterDropdown(null);
    setFilterAssetSearch('');
    setFilterOwnerSearch('');
    setLedgerFilterOpen(false);
  }

  function clearFilters() {
    setInvoiceSearch('');
    setDraftFilters(DEFAULT_FILTERS);
    setActiveFilters(DEFAULT_FILTERS);
    setFocusedBudgetId(null);
    removeBudgetQueryParameter();
    setOpenFilterDropdown(null);
    setFilterAssetSearch('');
    setFilterOwnerSearch('');
    setLedgerFilterOpen(false);
  }

  function handleFilterDropdownOpenChange(key: FilterDropdownKey | null) {
    setOpenFilterDropdown(key);

    if (key !== 'asset') {
      setFilterAssetSearch('');
    }
    if (key !== 'owner') {
      setFilterOwnerSearch('');
    }
  }

  function openDownloadModal() {
    if (!desktop.allow('exportCosts')) return;

    setOpenFilterDropdown(null);
    setRangeError('');
    setDraftFilters(activeFilters);
    setIncludeLedgerContext(true);
    setDownloadStage('filters');
  }

  function closeDownloadModal() {
    setOpenFilterDropdown(null);

    setDownloadRows(null);
    setDownloadError('');
    setDownloadStage(null);
  }

  async function uploadInvoiceFile(assetId: string, source: InvoiceSource, file: File): Promise<InvoiceDocument> {
    const formData = new FormData();
    formData.append('assetId', assetId);
    formData.append('source', source);
    formData.append('file', file);

    const response = await desktop.request(accountScopedUrl(`${apiRoot}/upload`), {
      method: 'POST',
      body: formData,
    });
    const data = (await response.json()) as UploadResponse;

    if (!response.ok || !data.ok || !data.document) {
      throw new Error(data.error || 'The invoice/photo file could not be uploaded.');
    }

    return data.document;
  }

  function continueCostUpload() {
    if (!captureAllowance.ready || isExtracting || !costGuide.validate()) return;
    if (captureUploadPage === 'files') setCaptureUploadPage('notes');
    else void handleAutomaticExtract();
  }

  async function handleAutomaticExtract() {
    if (isExtracting || !captureAllowance.ready || !selectedAssetId || !automaticUploadFile) return;

    setIsExtracting(true);
    setCaptureUploadError('');
    setNotice(null);

    try {
      if (sharedFlow) {
        const request = await sharedFlow.capture(await prepareInvoiceUpload(automaticUploadPages),captureNote.trim(),selectedCategory);
        sharedFlow.onSaved(`${request.referenceCode} received. atASSET will capture, verify and allocate it within 24 hours.`);
        return;
      }
      const formData = new FormData();
      formData.append('assetId', selectedAssetId);
      formData.append('file', await prepareInvoiceUpload(automaticUploadPages));
      formData.append('note', captureNote.trim());
      formData.append('costCategory', selectedCategory);

      const response = await desktop.request(accountScopedUrl(`${captureApiRoot}/invoice`), {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = (await response.json()) as CaptureRequestResponse & { code?: string };
      if (data.code === 'CAPTURE_DAILY_LIMIT') { captureAllowance.markBlocked(); return; }
      if (!response.ok || !data.ok || !data.request) {
        throw new Error(data.error || 'The invoice/photo could not be sent for atASSET capture.');
      }

      setCaptureRequests((current) => [data.request!, ...current.filter((request) => request.id !== data.request!.id)]);
      resetCostFlow();
      setNotice({
        tone: 'success',
        message: `${data.request.referenceCode} received. atASSET will capture, verify and allocate it within 24 hours.`,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'CAPTURE_DAILY_LIMIT') { captureAllowance.markBlocked(); return; }
      setCaptureUploadError(error instanceof Error ? error.message : 'The invoice could not be sent. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  }

  function handleInvoiceFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (manualCostWizardOpen) {
      if (manualCostWizardStep !== 'confirm') continueManualCostWizard();
      return;
    }

    if (costGuide.validate()) void saveInvoiceDraft();
  }

  async function saveInvoiceDraft() {
    if (flow === 'manual-form' && manualCostWizardStep !== 'confirm') {
      setManualCostWizardError('Review the cost record before saving.');
      return;
    }

    if (!selectedAsset || !currentCategory) {
      setManualCostWizardError(!selectedAsset ? 'Choose an asset before saving the cost record.' : 'Choose a cost category.');
      return;
    }

    if (flow === 'manual-form') {
      const validationError = invoiceTotalError();
      if (validationError) {
        setManualCostWizardStep('details');
        setManualCostWizardError(discrepancy === null ? validationError : '');
        return;
      }
      setManualCostWizardError('');
    }

    setIsSaving(true);
    setNotice(null);

    try {
      let invoiceDocumentId = draft.invoiceDocumentId;
      if (draft.source === 'manual' && manualAttachment && !sharedFlow) {
        const document = await uploadInvoiceFile(selectedAssetId, 'manual', manualAttachment);
        invoiceDocumentId = document.id;
        setUploadedDocument(document);
        setDraft((current) => ({ ...current, invoiceDocumentId: document.id }));
        // Reuse the uploaded document if saving the cost needs to be retried.
        setManualAttachment(null);
      }

      const payload = {
        assetId: selectedAssetId,
        invoiceDocumentId,
        supplierName: draft.supplierName,
        invoiceNumber: draft.invoiceNumber,
        invoiceDate: draft.invoiceDate,
        subtotalExVat: draft.subtotalExVat,
        vatAmount: draft.vatAmount,
        totalIncVat: draft.totalIncVat,
        usageReading: draft.usageReading,
        usageMetric: draft.usageMetric,
        source: draft.source,
        costCategory: selectedCategory,
        maintenanceWorkDone: draft.maintenanceWorkDone,
        partsSupplied: draft.partsSupplied,
        repairWorkDone: draft.repairWorkDone,
        notes: draft.notes,
      };

      if (sharedFlow) {
        await sharedFlow.save(payload, draft.source === 'manual' ? manualAttachment : null);
        sharedFlow.onSaved('Cost record saved to the asset.');
        return;
      }
      const response = await desktop.request(accountScopedUrl(editingInvoiceId ? `${apiRoot}/${editingInvoiceId}` : apiRoot), {
        method: editingInvoiceId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as InvoicesResponse;

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'The cost record could not be saved.');
      }

      await Promise.all([reloadData(), reloadBudgets()]);
      if (canManageBudgets) dispatchCostLedgerUpdated();
      const duplicateText = data.duplicateWarnings?.length ? ` ${data.duplicateWarnings.join(' ')}` : '';
      finishCostFlow(editingInvoiceId ? undefined : data.invoice?.id);
      setNotice({
        tone: 'success',
        message: dealerMode
          ? `Cost saved to the owner’s Cost Ledger.${duplicateText}`
          : `Cost record saved.${duplicateText}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The cost record could not be saved.';
      setManualCostWizardError(message);
    } finally {
      setIsSaving(false);
    }
  }

  const historyInvoiceOpened = useRef<string | null>(null);
  useEffect(() => {
    const id=routeSearchParams.get('invoiceId');
    if(!id||historyInvoiceOpened.current===id)return;
    const invoice=invoices.find(item=>item.id===id);
    if(invoice){historyInvoiceOpened.current=id;openInvoiceManager(invoice);}
  },[invoices,routeSearchParams]);

  function openInvoiceManager(invoice: InvoiceRecord) {
    setConfirmingCostAsset(false);
    setManagedInvoice(invoice);
  }

  function closeFuelCostEditor() {
    setFuelCostInvoiceId(null);
    setConfirmingCostAsset(false);
    requestAnimationFrame(() => manageCostTriggerRef.current?.focus());
  }

  function beginCostAssetChoice(invoice: InvoiceRecord) {
    if (!desktop.allow('editCosts')) return;
    setPickerSearch('');
    setPickerOwnerId(costEntryAssets.find(asset => asset.id === invoice.assetId)?.ownerUserId ?? '');
    setSelectedAssetId(invoice.assetId);
    setConfirmingCostAsset(true);
  }

  function editInvoice(invoice: InvoiceRecord, asset: AssetOption) {
    if (!desktop.allow('editCosts')) return;
    if (invoice.source === 'fuel_slip') { setFuelCostInvoiceId(invoice.id); return; }
    setNotice(null);
    setOriginalInvoice(invoice);
    setEditingInvoiceId(invoice.id);
    setManualAttachment(null);
    setAutomaticUploadFile(null);
    setAutomaticUploadPages([]);
    setCaptureNote('');
    setCaptureUploadPage('files');
    setCaptureUploadError('');
    setUploadedDocument(invoice.document);
    setRawTextPreview((invoice.document?.rawExtractedText ?? '').slice(0, 3000));
    setExtractionWarnings(invoice.document?.extractionWarnings ?? []);
    setManualCostWizardStep('details');
    setManualCostWizardError('');
    setSelectedCategory(invoice.costCategory ?? '');
    derivedAmount.current = null;
    setReviewReturn(false);
    setDraft(draftFromInvoice(invoice, asset));
    setFlow(invoice.source === 'automatic' ? 'review' : 'manual-form');
  }

  function openDeleteInvoiceDialog(invoice: InvoiceRecord) {
    if (!desktop.allow('deleteCosts')) return;
    setNotice(null);
    setDeleteCandidateInvoice(invoice);
  }

  function closeDeleteInvoiceDialog() {
    if (deletingInvoiceId && deleteCandidateInvoice?.id === deletingInvoiceId) return;
    setDeleteCandidateInvoice(null);
  }

  async function confirmDeleteInvoice() {
    if (!deleteCandidateInvoice) return;

    const invoiceId = deleteCandidateInvoice.id;
    setDeletingInvoiceId(invoiceId);
    setNotice(null);

    try {
      const response = await desktop.request(accountScopedUrl(`${apiRoot}/${invoiceId}`), { method: 'DELETE' });
      const data = (await response.json()) as InvoicesResponse;

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'The cost record could not be deleted.');
      }

      await Promise.all([reloadData(), reloadBudgets()]);
      if (canManageBudgets) dispatchCostLedgerUpdated();
      setDeleteCandidateInvoice((current) => (current?.id === invoiceId ? null : current));
      setNotice({
        tone: 'success',
        message: data.message || (dealerMode ? 'Cost removed from your dealer or supplier records.' : 'Cost record deleted.'),
      });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The cost record could not be deleted.' });
    } finally {
      setDeletingInvoiceId(null);
    }
  }

  function setDraftField<K extends keyof InvoiceDraft>(key: K, value: InvoiceDraft[K]) {
    setManualCostWizardError('');
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function handleAutomaticFiles(pages: File[]) {
    const error = validateInvoicePages(pages);
    setCaptureUploadError(error || '');
    if (error) costGuide.reject('file');
    setAutomaticUploadPages(error ? [] : pages);
    setAutomaticUploadFile(error ? null : pages[0] ?? null);

  }

  async function replyToCaptureRequest(request: CaptureRequestStatusItem, message: string) {
    const response = await desktop.request(`${captureApiRoot}/${encodeURIComponent(request.id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, version: request.version }),
    });
    const data = await response.json() as CaptureRequestResponse;
    if (!response.ok || !data.ok || !data.request) throw new Error(data.error || 'Your reply could not be sent.');
    setCaptureRequests((current) => current.map((item) => item.id === request.id ? data.request! : item));
    setNotice({ tone: 'success', message: 'Reply sent to atASSET.' });
  }

  async function fetchCaptureRequests(): Promise<CaptureRequestStatusItem[] | null> {
    try {
      const url = accountScopedUrl(`${captureApiRoot}?requestType=invoice&active=1`);
      const response = await desktop.request(url, { credentials: 'include', cache: 'no-store' });
      const data = (await response.json()) as CaptureRequestResponse;
      return response.ok && data.ok ? data.requests ?? [] : null;
    } catch {
      // Ledger records remain usable when capture status is temporarily unavailable.
      return null;
    }
  }

  async function retractCaptureRequest(requestId: string): Promise<void> {
    const response = await desktop.request(`/api/capture-requests/${encodeURIComponent(requestId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const data = (await response.json().catch(() => null)) as CaptureRequestResponse | null;
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || 'This submission could not be retracted. Please try again.');
    }

    setCaptureRequests((current) => current.filter((request) => request.id !== requestId));
    setNotice({
      tone: 'success',
      message: data.message || 'Submission retracted. It was removed from assisted capture.',
    });
  }

  function closeCaptureReview() {
    setCaptureReviewRequestId(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('captureRequestId')) {
      url.searchParams.delete('captureRequestId');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }

  async function handleCaptureReviewResolved(message: string) {
    closeCaptureReview();
    setNotice({ tone: 'success', message });
    const [requests, invoiceData] = await Promise.all([
      fetchCaptureRequests(),
      fetchInvoiceData(activeFilters).catch(() => null),
      reloadBudgets().catch(() => undefined),
    ]);
    if (requests) setCaptureRequests(requests);
    if (invoiceData) applyInvoiceData(invoiceData);
    if (canManageBudgets) dispatchCostLedgerUpdated();
  }

  const costCategoryControl = (
    <>
      <button type="button" {...categoryControl} className={categoryCue} data-category={selectedCategory}
        aria-haspopup="dialog" aria-label={currentCategory ? `Change cost category: ${currentCategory.label}` : 'Choose a cost category'}
        onClick={() => {
          if (!invoiceDateTyped || !invoiceDateError) setFlow('form-category');
          else costGuide.validate();
        }}>
        <span className={categoryStyles.icon} aria-hidden="true"><RecurringFieldIcon kind={currentCategory?.icon ?? 'other'} /></span>
        <span className={categoryStyles.copy}>
          <strong>{currentCategory?.label ?? 'Choose a cost category'}</strong>
          <small>{currentCategory ? 'Change category' : 'Required'}</small>
        </span>
      </button>
      {costGuide.hint('category')}
    </>
  );

  return (
    <main className={sharedFlow ? styles.sharedCostFlow : `${styles.page} ${dealerMode ? styles.dealerCostsPage : ''}`}
      data-cost-menu={sourceChoiceOpen || categoryPickerOpen || (managedInvoice && !confirmingCostAsset) || !!downloadEntry || deleteConfirmOpen || undefined}>
      {desktop.dialog}{shouldShowAppHeader ? <AppHeader active={dealerMode ? 'cost' : 'none'} /> : null}
      {!sharedFlow && <section ref={pageShellRef} className={styles.shell}>
        {notice ? <div className={`${styles.notice} ${styles[notice.tone === 'success' ? 'noticeSuccess' : 'noticeError']}`}>{notice.message}</div> : null}

        {budgetLaunchReturnTo ? <a className={`${styles.secondaryButton} ${styles.budgetBackToAsset}`} href={budgetLaunchReturnTo}>Back to asset</a> : null}
        {budgetsPage && canManageBudgets ? <BudgetTracking
          scopeAssetId={budgetLaunchAssetId}
          reportAssets={budgetAssets}
          budgets={budgetLaunchAssetId ? costBudgets.filter((budget) => budget.assetId === budgetLaunchAssetId || budget.groupAssetIds?.includes(budgetLaunchAssetId)) : costBudgets} loading={budgetsLoading} error={budgetLoadError}
          onRetry={() => { setBudgetsLoading(true); setBudgetLoadError(''); void reloadBudgets().catch(error => setBudgetLoadError(error instanceof Error ? error.message : 'Budgets could not be loaded.')).finally(() => setBudgetsLoading(false)); }}
          onRefresh={reloadBudgets}
          onAddRecurring={openBudgetRecurringCost}
          onAdd={openCreateBudget}
          onEdit={id => { const budget = costBudgets.find(item => item.id === id); if (budget) openEditBudget(budget); }}
          onDelete={id => { const budget = costBudgets.find(item => item.id === id); if (budget) askToDeleteBudget(budget); }}
        /> : <>
        {dealerMode ? (
          <WorkspaceTitlePanel
            title="CLIENT COST LEDGER"
            helpTopic="dealerCosts"
            className={styles.dealerCostsTitlePanel}
          />
        ) : (
          <section className={styles.pageTitleBlock}>
            <div>
              <PageHelpHeading topic="costs"><h1>COST LEDGER</h1></PageHelpHeading>
              {canManageBudgets ? <WorkspaceViewSwitch label="Switch to Budgets" onClick={openBudgetManager} buttonRef={budgetManagerTriggerRef} /> : null}
            </div>
          </section>
        )}

        {!dealerMode ? (
          <section
            className={`${styles.costActionGrid} ${canReviewCaptureRequests ? '' : styles.costActionGridCompact}`}
            aria-label="Cost Ledger actions"
          >
            <button
              type="button"
              className={`${styles.secondaryButton} ${styles.costActionButton} ${styles.costActionAdd}`}
              onClick={() => openAddInvoiceModal()}
             data-tooltip="Record a cost or upload an invoice for an asset." data-tooltip-style="description">
              <span className={styles.plusMark} aria-hidden="true">+</span>
              <span>Add Cost</span>
            </button>

            {canReviewCaptureRequests ? (
              <button
                type="button"
                className={`${styles.secondaryButton} ${styles.costActionButton} ${styles.costActionContribution}`}
                disabled={approvalRestricted}
                onClick={() => setApprovalsOpen((open) => !open)}
                aria-pressed={approvalsOpen}
                data-tooltip={approvalsOpen ? 'Show all costs' : 'Show costs awaiting your approval'}
                data-tooltip-style="description"
              >
                <ReportFileIcon />
                <span>{approvalRestricted ? 'Approvals (owner only)' : 'Needs approval'}</span>{approvalCount > 0 && <span className={styles.approvalCount}>{approvalCount}</span>}
              </button>
            ) : null}

            <button
              type="button"
              className={`${styles.primaryButton} ${styles.costActionButton} ${styles.costActionDownload}`}
              disabled={isLoading}
              onClick={openDownloadModal}
             data-tooltip="Download your cost records." data-tooltip-style="description">
              <DownloadIcon />
              <span>Download</span>
            </button>
          </section>
        ) : null}

        {approvalsOpen && canReviewCaptureRequests ? (
          <AllocationCards rows={pendingApprovals} files={invoiceFiles} assets={costEntryAssets} status={allocationStatus} money={formatReviewMoney} dateLabel={formatDate}
            onBack={() => setApprovalsOpen(false)}
            retry={approvalRestricted ? undefined : () => setApprovalRevision(value => value + 1)}
            onChanged={async message => {
              setNotice({tone:'success', message});
              setPendingApprovals([]);
              setAllocationStatus('Loading imported costs…');
              setApprovalRevision(value => value + 1);
              if (canManageBudgets) dispatchCostLedgerUpdated();
              try {
                applyInvoiceData(await fetchInvoiceData(activeFilters));
              } catch {
                setNotice({tone:'error', message: message + ' Refresh the ledger to see the latest costs.'});
              }
            }}
          />
        ) : <>
        <section className={`${styles.invoiceToolbar} ${!dealerMode ? styles.ownerInvoiceToolbar : ''}`} aria-label="Saved cost record controls">
          <label className={styles.searchWrap}>
            <SearchIcon className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              value={invoiceSearch}
              onChange={(event) => setInvoiceSearch(event.target.value)}
              placeholder={dealerMode
                ? 'Search client, asset or invoice'
                : 'Search suppliers, assets, invoice numbers or costs...'}
              aria-label="Search saved cost records"
            />
            {hasInvoiceSearch ? (
              <button type="button" className={styles.clearSearchButton} onClick={() => setInvoiceSearch('')} aria-label="Clear saved cost record search">
                ×
              </button>
            ) : null}
          </label>

          <div className={styles.filterControls}>
            {dealerMode ? (
              <div className={`${styles.toolbarButtons} ${dealerMode ? styles.dealerToolbarButtons : ''}`}>
                <button type="button" className={`${styles.secondaryButton} ${styles.toolbarButton} ${styles.toolbarAddButton}`} onClick={() => openAddInvoiceModal()}>
                  <span className={styles.plusMark} aria-hidden="true">+</span>
                  <span>Add Cost</span>
                </button>
                <button type="button" className={`${styles.secondaryButton} ${styles.toolbarButton} ${styles.toolbarFilterButton}`} onClick={openFilterPanel}>
                  <FilterIcon className={styles.buttonIcon} />
                  <span>Filter</span>
                  {activeFilterCount ? <strong>{activeFilterCount}</strong> : null}
                </button>
              </div>
            ) : (
                <button type="button" className={`${styles.secondaryButton} ${styles.toolbarButton} ${styles.toolbarFilterButton} ${styles.searchFilterButton}`} onClick={openFilterPanel} data-tooltip="Filter cost records to narrow your search." data-tooltip-style="description">
                  <FilterIcon className={styles.buttonIcon} />
                  <span>Filter</span>
                  {activeFilterCount ? <strong>{activeFilterCount}</strong> : null}
                </button>
            )}
            {activeFilterCount > 0 && <button type="button" className={styles.clearAppliedFilters} onClick={clearFilters}>Clear filters</button>}
          </div>
        </section>

        <CaptureRequestStatusList
          requests={captureRequests}
          dealerMode={dealerMode}
          onReply={replyToCaptureRequest}
          onReview={canReviewCaptureRequests ? setCaptureReviewRequestId : undefined}
          onRetract={canRetractCaptureRequests ? retractCaptureRequest : undefined}
        />

        {focusedBudget ? (
          <div className={styles.budgetFocusBar}>
            <span>
              Showing costs counted by the <strong>{focusedBudget.assetTitle}</strong> {focusedBudget.period} budget
              {!focusedBudget.includeFuelSlipCosts ? ' (Fuel Slip costs excluded)' : ''}.
            </span>
            <button type="button" onClick={clearFocusedBudgetView}>Clear budget view</button>
          </div>
        ) : null}

        {!isLoading && filteredLedger && (
          <div className={costCardStyles.resultTotal} role="status">
            <span>{visibleInvoices.length.toLocaleString('en-ZA')} matching {visibleInvoices.length === 1 ? 'cost' : 'costs'}
              {activeFilters.category !== 'all' && ` · ${costCategory(activeFilters.category)?.label}`}
              {activeFilters.supplier && ` · ${supplierOptions.find(option=>option.value===activeFilters.supplier)?.label}`}
              {activeFilters.range && ` · ${formatDate(activeFilters.from)} – ${formatDate(activeFilters.to)}`}
            </span>
            <strong>Total incl. VAT <span>{formatReviewMoney(matchingTotal)}</span></strong>
          </div>
        )}
        <section className={styles.invoicePanel} aria-label="Saved cost records">
          <div className={styles.invoiceList}>
            {isLoading ? <div className={styles.emptyState}>Loading saved cost records...</div> : null}

            {!isLoading && !visibleInvoices.length ? (
              <div className={styles.emptyState}>{filteredLedger
                ? 'No costs match your search or filters.' : 'No asset costs saved yet. Add a manual cost or upload an invoice/photo.'}</div>
            ) : null}

            {!isLoading ? paginatedInvoices.map((invoice) => {
              const expanded = expandedInvoiceId === invoice.id;
              const detailsId = `cost-details-${invoice.id}`;
              return (
                <LedgerDetailsCard expanded={expanded} onToggle={() => setExpandedInvoiceId((current) => current === invoice.id ? null : invoice.id)} data-ledger-card={`cost:${invoice.id}`} className={`${styles.invoiceRow} ${focusStyles.card} ${expandedInvoiceId && !expanded ? focusStyles.muted : ''}`} key={invoice.id}>
                  <div className={styles.invoiceHeader}>
                    <div className={styles.invoiceTitleBlock}>
                      <h2 className={styles.invoiceTitle}>{invoice.supplierName || 'Unknown supplier'}</h2>
                      {dealerMode && invoice.ownerName ? <p className={styles.invoiceOwner}>{invoice.ownerName}</p> : null}
                      <p className={styles.invoiceReference}>
                        <span>{categorySummary([invoice.source === 'fuel_slip' ? 'fuel' : invoice.costCategory || 'other'])}</span>
                        <span>{invoice.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : 'No invoice number'}</span>
                        {invoice.invoiceDate ? <span>{formatDateTime(invoice.invoiceDate)}</span> : null}
                      </p>
                      <div className={styles.invoiceBadges}>
                        <span className={styles.invoiceAssetPill}><LinkedAssetIcon /><span>{invoice.assetTitle || 'Saved asset'}</span></span>
                        <span className={styles.invoiceSourceBadge}>
                          {invoice.source === 'automatic' ? <AutomaticInvoiceIcon /> : <OpenFileIcon />}
                          <span>{sourceLabel(invoice.source)}</span>
                        </span>
                        {dealerMode ? <span className={styles.invoiceSourceBadge}>{ownerStorageLabel(invoice.ownerStorageStatus)}</span> : null}
                      </div>
                    </div>
                    <div className={styles.invoiceHeaderAside}>
                      <div className={styles.invoiceValueBlock}>
                        <strong className={`${styles.invoiceTitle} ${costCardStyles.amount}`}>{formatMoney(invoice.totalIncVat)}</strong>
                        <span className={styles.invoiceVatLabel}>Incl. VAT</span>
                      </div>
                      <div className={styles.rowActions}>
                        {invoice.document?.uploadUrl ? (
                          <DocumentFileLink className={`${styles.secondaryButtonSmall} ${styles.invoiceOpenButton}`} href={accountScopedUrl(invoice.document.uploadUrl)} target="_blank" rel="noreferrer">
                            <OpenFileIcon className={styles.buttonIcon} /><span>Open file</span>
                          </DocumentFileLink>
                        ) : null}
                        <button type="button" className={`${styles.secondaryButtonSmall} ${styles.invoiceEditButton}`} aria-expanded={expanded} aria-controls={detailsId} onClick={(event) => { if (invoice.source === 'fuel_slip') { manageCostTriggerRef.current = event.currentTarget; setConfirmingCostAsset(false); setFuelCostInvoiceId(invoice.id); } else setExpandedInvoiceId(expanded ? null : invoice.id); }}>
                          <ChevronDownIcon className={styles.invoiceDetailsChevron} /><span>{expanded ? 'Hide details' : 'View details'}</span>
                        </button>
                        <button type="button" className={`${styles.secondaryButtonSmall} ${styles.invoiceManageButton}`} onClick={(event) => { manageCostTriggerRef.current = event.currentTarget; openInvoiceManager(invoice); }} disabled={deletingInvoiceId === invoice.id} aria-haspopup="dialog">
                          <ManageCostIcon className={styles.buttonIcon} /><span>Manage</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  <div id={detailsId} hidden={!expanded} className={styles.invoiceDetails}>
                    <h3>Cost details</h3>
                    <div className={`${styles.invoiceDetailsGrid} ${costDetailStyles.detailsGrid}`}>
                      <dl className={costDetailStyles.detailGroup}>
                      <div><dt><CostDetailIcon kind="asset" />Asset</dt><dd>{buildInvoiceAssetMeta(invoice).map((line, index, lines) => index === 0 ? <span className={styles.assetDetailsLine} key={index}>{line}</span> : index === 1 ? <span className={styles.assetDetailsLine} key={index}>{lines.slice(1).join(' · ')}</span> : null)}</dd></div>
                      {invoice.accountingUsage && <div>
                        <dt><CostDetailIcon kind="usage" />Usage at import · {invoice.accountingUsage.estimated ? 'Estimated' : 'Actual'}</dt>
                        <dd>{formatAssetUsageReading(invoice.accountingUsage.value, invoice.accountingUsage.metric) || '0 ' + invoice.accountingUsage.metric} · {formatDate(invoice.accountingUsage.date)}</dd>
                      </div>}
                      {invoice.usageMetric !== 'none' && invoice.usageReading !== null ? <div><dt><CostDetailIcon kind="usage" />Usage at capture</dt><dd>{formatAssetUsageReading(invoice.usageReading, invoice.usageMetric) || '0 ' + (invoice.usageMetric === 'km' ? 'km' : 'hours')}</dd></div> : null}
                      <div><dt><CostDetailIcon kind="document" />Source</dt><dd>{sourceLabel(invoice.source)}</dd></div>
                      {invoice.createdByDisplayName ? <div><dt><CostDetailIcon kind="person" />Added by</dt><dd>{invoice.createdByDisplayName}</dd></div> : null}
                      </dl>
                      <dl className={costDetailStyles.detailGroup}>
                      <div><dt><CostDetailIcon kind="calendar" />Invoice date</dt><dd>{invoice.invoiceDate ? formatDateTime(invoice.invoiceDate) : 'Not recorded'}</dd></div>
                      {invoice.createdAtIso ? <div><dt><CostDetailIcon kind="calendar" />Added</dt><dd>{formatDateTime(invoice.createdAtIso)}</dd></div> : null}
                      {invoice.updatedAtIso ? <div><dt><CostDetailIcon kind="clock" />Updated</dt><dd>{formatDateTime(invoice.updatedAtIso)}</dd></div> : null}
                      </dl>
                      <dl className={costDetailStyles.detailGroup}>
                      <div><dt><CostDetailIcon kind="money" />Excl. VAT</dt><dd>{invoice.subtotalExVat !== null ? formatMoney(invoice.subtotalExVat) : 'Not recorded'}</dd></div>
                      <div><dt><CostDetailIcon kind="percent" />VAT</dt><dd>{invoice.vatAmount !== null ? formatMoney(invoice.vatAmount) : 'Not recorded'}</dd></div>
                      <div className={costCardStyles.detailTotal}><dt><CostDetailIcon kind="money" />Total incl. VAT</dt><dd>{formatMoney(invoice.totalIncVat)}</dd></div>
                      </dl>
                    </div>
                    {invoice.blocks.length ? <div className={`${styles.invoiceBreakdown} ${costDetailStyles.descriptions}`}>
                      {invoice.blocks.map((block) => <div key={block.id}><div><strong className={costDetailStyles.sectionHeading}><CostDetailIcon kind={block.blockType} />{({ maintenance: 'Maintenance', parts: 'Parts', repair: 'Repair', other: 'Other' })[block.blockType]}</strong><p>{block.description || 'No description'}</p></div></div>)}
                    </div> : <div className={`${styles.invoiceLegacyDetails} ${costDetailStyles.legacyDescriptions}`}>
                      {invoice.maintenanceWorkDone ? <p><strong className={costDetailStyles.sectionHeading}><CostDetailIcon kind="maintenance" />Maintenance</strong>{invoice.maintenanceWorkDone}</p> : null}
                      {invoice.partsSupplied ? <p><strong className={costDetailStyles.sectionHeading}><CostDetailIcon kind="parts" />Parts</strong>{invoice.partsSupplied}</p> : null}
                      {invoice.repairWorkDone ? <p><strong className={costDetailStyles.sectionHeading}><CostDetailIcon kind="repair" />Repair</strong>{invoice.repairWorkDone}</p> : null}
                    </div>}
                    {invoice.notes ? <p className={`${styles.invoiceNotes} ${costDetailStyles.descriptionNote}`}><strong className={costDetailStyles.sectionHeading}><CostDetailIcon kind="document" />Notes</strong>{invoice.notes}</p> : null}
                  </div>
                </LedgerDetailsCard>
              );
            }) : null}
          </div>

          {!isLoading && shouldShowPagination ? (
            <ListPagination
              label="Cost records pagination" itemCount={visibleInvoices.length} itemLabel="cost"
              page={safeInvoicePage}
              pageCount={totalInvoicePages}
              pageSize={invoicePageSize}
              onPageChange={setCurrentInvoicePage}
              onPageSizeChange={(size) => { setInvoicePageSize(size); setCurrentInvoicePage(1); }}
            />
          ) : null}
        </section>
        </>}
        </>}
      </section>}

      {canReviewCaptureRequests ? (
        <CaptureRequestDecisionModal
          requestId={captureReviewRequestId}
          onClose={closeCaptureReview}
          onResolved={(message) => void handleCaptureReviewResolved(message)}
        />
      ) : null}

      {budgetManagerOpen && !budgetModalOpen && !budgetDeleteCandidate ? (
        <div className={`${styles.modalBackdrop} ${styles.accountCostBackdrop}`} data-website-overlay>
          <div
            ref={budgetManagerDialogRef}
            className={`${styles.formModal} ${styles.budgetManagerModal} ${budgetManagerView === 'choice' ? styles.costChoiceModal : ''} ${styles.accountCostModal} ${accountStyles.modalTheme}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="budget-manager-title"
            aria-busy={budgetsLoading}
            tabIndex={-1}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="budget-manager-title">{budgetManagerView === 'choice' ? 'Spending budgets' : 'Manage budgets'}</h2>
                <p>{budgetManagerView === 'choice' ? 'Choose what you would like to do.' : 'View spending and edit limits.'}</p>
              </div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${styles.accountCostClose}`} onClick={closeBudgetManager} aria-label="Close spending budgets" data-budget-manager-close data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>
            <div className={styles.modalDivider} />

            {budgetManagerView === 'choice' ? (
            <WholeRowGrid className={styles.sourceChoiceGrid}>
                <button type="button" className={`${styles.sourceChoiceOption} ${styles.costChoiceOption}`} onClick={openCreateBudget} disabled={budgetsLoading || Boolean(budgetLoadError)} data-budget-trigger="add">
                  <span className={styles.choiceGraphic} aria-hidden="true"><span className={styles.plusMark}>+</span></span>
                  <span className={styles.choiceTitleBlock}>
                    <strong>Add budget</strong>
                    <small>Set a spending limit for your assets.</small>
                  </span>
                  <span className={styles.costChoiceArrow} aria-hidden="true"><ChevronRightIcon /></span>
                </button>
                <button type="button" className={`${styles.sourceChoiceOption} ${styles.costChoiceOption}`} onClick={() => setBudgetManagerView('list')} data-budget-trigger="manage">
                  <span className={styles.choiceGraphic} aria-hidden="true"><ManualInvoiceIcon /></span>
                  <span className={styles.choiceTitleBlock}>
                    <strong>Manage budgets</strong>
                    <small>View spending and edit or remove budgets.</small>
                  </span>
                  <span className={styles.costChoiceArrow} aria-hidden="true"><ChevronRightIcon /></span>
                </button>
                {budgetsLoading ? <p role="status">Loading budgets...</p> : null}
                {budgetLoadError ? <p role="alert">Budgets could not be loaded. Open Manage budgets to try again.</p> : null}
              </WholeRowGrid>
            ) : (
            <div className={`${styles.formModalScrollBody} ${styles.budgetManagerBody}`}>
              <section className={`${styles.budgetSection} ${styles.budgetManagerSection}`} aria-label="Spending budget overview">
                <div className={styles.budgetManagerToolbar}>
                  <div>
                    <strong>
                      {budgetsLoading
                        ? 'Loading...'
                        : costBudgets.length === 0
                          ? 'No budgets'
                          : budgetManagerSearch.trim()
                            ? `${filteredCostBudgets.length.toLocaleString('en-ZA')} of ${costBudgets.length.toLocaleString('en-ZA')} budgets`
                            : `${costBudgets.length.toLocaleString('en-ZA')} ${costBudgets.length === 1 ? 'budget' : 'budgets'}`}
                    </strong>
                  </div>
                </div>

                {budgetManagerNotice ? (
                  <div
                    className={`${styles.budgetManagerNotice} ${styles[budgetManagerNotice.tone === 'success'
                      ? 'budgetManagerNoticeSuccess'
                      : 'budgetManagerNoticeError']}`}
                    role={budgetManagerNotice.tone === 'error' ? 'alert' : 'status'}
                    aria-live={budgetManagerNotice.tone === 'error' ? 'assertive' : 'polite'}
                  >
                    {budgetManagerNotice.message}
                  </div>
                ) : null}

                {!budgetsLoading && !budgetLoadError && costBudgets.length ? (
                  <label className={styles.budgetManagerSearch}>
                    <SearchIcon aria-hidden="true" />
                    <input
                      type="search"
                      value={budgetManagerSearch}
                      onChange={(event) => setBudgetManagerSearch(event.target.value)}
                      placeholder="Search budgets..."
                      aria-label="Search spending budgets"
                      autoComplete="off"
                    />
                    {budgetManagerSearch ? (
                      <button type="button" onClick={() => setBudgetManagerSearch('')} aria-label="Clear budget search">Clear</button>
                    ) : null}
                  </label>
                ) : null}

                {budgetsLoading ? <div className={styles.budgetEmpty}>Loading spending budgets...</div> : null}
                {!budgetsLoading && budgetLoadError ? (
                  <div className={styles.budgetError} role="alert">
                    <span>{budgetLoadError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetLoadError('');
                        setBudgetsLoading(true);
                        void reloadBudgets()
                          .catch((error) => setBudgetLoadError(error instanceof Error ? error.message : 'Spending budgets could not be loaded.'))
                          .finally(() => setBudgetsLoading(false));
                      }}
                    >
                      Try again
                    </button>
                  </div>
                ) : null}
                {!budgetsLoading && !budgetLoadError && !costBudgets.length ? (
                  <div className={styles.budgetEmpty}>
                    <strong>No budgets yet.</strong>
                    <span>Choose Add budget from Spending budgets to get started.</span>
                  </div>
                ) : null}

                {!budgetsLoading && costBudgets.length && !filteredCostBudgets.length ? (
                  <div className={styles.budgetEmpty} role="status">No matching budgets.</div>
                ) : null}

                {!budgetsLoading && filteredCostBudgets.length ? (
                  <div className={styles.budgetGrid}>
                    {filteredCostBudgets.map((budget) => {
                      const progress = Math.max(0, Math.min(100, budget.percentUsed));
                      const statusLabel = budget.status === 'over_budget'
                        ? 'Over budget'
                          : 'Within budget';
                      return (
                        <article
                          id={`cost-budget-${budget.id}`}
                          key={budget.id}
                          data-budget-status={budget.status}
                          className={[
                            styles.budgetCard,
                            styles[budget.status === 'over_budget'
                              ? 'budgetCardOver'
                              : 'budgetCardOnTrack'],
                            focusedBudgetId === budget.id ? styles.budgetCardFocused : '',
                          ].join(' ')}
                        >
                          <div className={styles.budgetCardTop}>
                            <div>
                              <strong>{budget.assetTitle}</strong>
                              <div className={styles.budgetCardContext}>
                                <span>{budget.period === 'monthly' ? 'Monthly' : 'Annual'} · {budget.periodLabel}</span>
                              </div>
                            </div>
                            <div className={styles.budgetCardActions}>
                              <button
                                type="button"
                                className={styles.budgetEditButton}
                                onClick={() => openEditBudget(budget)}
                                aria-label={`Edit ${budget.assetTitle} ${budget.period} budget`}
                                data-budget-trigger={budget.id}
                              >
                                <EditIcon />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className={styles.budgetCardDeleteButton}
                                onClick={() => askToDeleteBudget(budget)}
                                aria-label={`Delete ${budget.assetTitle} ${budget.period} budget`}
                                data-budget-trigger={`delete:${budget.id}`}
                              >
                                <TrashIcon />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                          <dl className={styles.budgetMetrics}>
                            <div><dt>Spent</dt><dd>{formatMoney(budget.spent)}</dd></div>
                            <div><dt>Budget limit</dt><dd>{formatMoney(budget.amount)}</dd></div>
                            <div data-over-budget={budget.status === 'over_budget'}>
                              <dt>{budget.status === 'over_budget' ? 'Over budget' : 'Remaining'}</dt>
                              <dd>{formatMoney(budget.status === 'over_budget' ? budget.overBy : budget.remaining)}</dd>
                            </div>
                          </dl>
                          <div
                            className={styles.budgetProgressTrack}
                            role="progressbar"
                            aria-label={`${budget.assetTitle} budget used`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(progress)}
                          >
                            <span className={styles.budgetProgressFill} style={{ width: `${progress}%` }} />
                          </div>
                          <div className={styles.budgetStatusRow}>
                            <strong>{statusLabel}</strong>
                            <span>{budgetUsageLabel(budget.percentUsed)}</span>
                          </div>
                          <div className={styles.budgetMeta}>
                            <span>{categorySummary(budget.categories, 'All categories')}</span>
                            <span>{budget.includeVat === false ? 'Excl. VAT' : 'Incl. VAT'}</span>
                            <span>Fuel {budget.includeFuelSlipCosts ? 'included' : 'excluded'}</span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            </div>

            )}
            <div className={`${styles.modalFooter} ${styles.budgetManagerFooter}`}>
              {budgetManagerView === 'list' ? (
                <button type="button" className={styles.secondaryButton} onClick={() => {
                  budgetManagerReturnFocusRef.current = 'manage';
                  setBudgetManagerView('choice');
                }}>Back</button>
              ) : null}
              <button type="button" className={styles.secondaryButton} onClick={closeBudgetManager}>{budgetManagerView === 'choice' ? 'Cancel' : 'Done'}</button>
            </div>
          </div>
        </div>
      ) : null}

      {budgetModalOpen ? (
        <div
          className={`${styles.modalBackdrop} ${budgetWizardStep === 0 ? `${styles.budgetAssetPickerBackdrop} ${styles.accountCostBackdrop}` : `${wizardStyles.overlay} ${styles.accountCostBackdrop}`}`} data-website-overlay
          ref={budgetDialogRef}
          data-compact-phone-actions
          role="dialog"
          aria-modal="true"
          aria-labelledby={budgetWizardStep === 0 ? 'budget-scope-picker-title' : 'budget-modal-title'}
        >
          {budgetWizardStep === 0 ? (
            <div className={[styles.assetModal, styles.budgetAssetPickerModal, styles.accountCostModal, styles.accountAssetPickerModal, pickerStyles.modal, accountStyles.modalTheme].join(' ')} data-asset-choice-surface="true" data-asset-choice-modal="true">
              <div className={styles.modalHeader} data-asset-choice-header="true">
                <div>
                  <h2 id="budget-scope-picker-title">{editingBudgetId ? 'Edit budget assets' : 'Choose assets'}</h2>
                  <p>{requiresGroup ? 'Choose at least two assets to share one spending limit.' : editingBudgetId ? 'Choose which assets this budget covers.' : 'Select one or more assets for this budget.'}</p>
                </div>
                <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${styles.accountCostClose}`} onClick={closeBudgetModal} disabled={budgetSaving} aria-label="Close budget" data-modal-close="true"><span aria-hidden="true">×</span></button>
              </div>
              <div className={styles.modalDivider} />
              <div
                className={`${styles.pickerToolbar} ${styles.budgetAssetPickerToolbar}`}
                data-asset-choice-toolbar="true"
              >
                <input
                  type="search"
                  value={budgetAssetSearch}
                  onChange={(event) => setBudgetAssetSearch(event.target.value)}
                  placeholder="Search by asset, serial number or registration…"
                  aria-label="Search saved assets"
                  autoComplete="off"
                  autoFocus
                />
                {hasMoreBudgetAssets && !showMoreBudgetAssets ?
                  <button type="button" className={styles.secondaryButton} onClick={() => setShowMoreBudgetAssets(true)}>More assets</button> :
                <button
                  type="button"
                  className={`${styles.secondaryButton} ${styles.budgetSelectAllButton}`}
                  onClick={toggleAllFilteredBudgetAssets}
                  disabled={!filteredBudgetAssets.length}
                  aria-pressed={allFilteredBudgetAssetsSelected}
                  aria-label={allFilteredBudgetAssetsSelected ? 'Unselect all shown assets' : 'Select all shown assets'}
                >
                  {allFilteredBudgetAssetsSelected
                    ? `Unselect shown (${filteredBudgetAssets.length})`
                    : `Select all shown (${filteredBudgetAssets.length})`}
                </button>}
                <button type="button" className={styles.secondaryButton} onClick={() => setBudgetAssetSearch('')}>
                  Clear
                </button>
              </div>
              <div className={[styles.assetList, styles.budgetAssetList].join(' ')} data-asset-choice-list="true" tabIndex={0} aria-label="Budget assets" role="region">
                {missingBudgetIds.map(id => (
                  <button key={id} type="button" className={`${styles.assetRow} ${styles.budgetScopeRow}`}
                    onClick={() => toggleBudgetPickerAsset(id)}>
                    <span className={styles.assetInfo}>
                      <strong>{editingBudget?.members?.find(member => member.id === id)?.title || editingBudget?.assetTitle || 'Unavailable asset'}</strong>
                      <small>This asset is unavailable. Remove it from the selection to continue.</small>
                    </span>
                    <strong>Remove from selection</strong>
                  </button>
                ))}
                {filteredBudgetAssets.length ? filteredBudgetAssets.map((asset) => {
                  const isSelected = budgetPickerAssetIds.includes(asset.id);
                  return (
                    <button
                      type="button"
                      key={asset.id}
                      className={`${styles.assetRow} ${styles.budgetScopeRow}`}
                      data-asset-choice-row="true"
                      data-asset-choice-selected={isSelected ? 'true' : undefined}
                      onClick={() => toggleBudgetPickerAsset(asset.id)}
                      aria-pressed={isSelected}
                    >
                      <span className={styles.assetInfo} data-asset-choice-copy="true">
                        <strong>{asset.title}</strong>
                        <AssetSerialNumber value={asset.serialNumber} />
                        {!!asset.identifiers?.length && !asset.serialNumber && (
                          <AssetPickerDetail serial>{budgetAssetReference(asset)}</AssetPickerDetail>
                        )}
                        {asset.meta && <small data-asset-choice-meta="true">{asset.meta}</small>}
                        <AssetPickerDetail>{asset.categoryLabel} · {asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'}</AssetPickerDetail>
                      </span>
                      <span className={styles.assetValue} data-asset-choice-value="true">
                        <span className={`${pickerStyles.select} ${pickerStyles.multi}`}>
                          <i aria-hidden="true">{isSelected ? '✓' : ''}</i>
                          <strong>{isSelected ? 'Selected' : 'Select'}</strong>
                        </span>
                      </span>
                    </button>
                  );
                }) : missingBudgetIds.length ? null : (
                  <div className={styles.emptyState} role="status">{budgetAssets.length ? 'No matching assets.' : 'Add a saved asset to create a budget.'}</div>
                )}
              </div>
              <div className={[styles.modalFooter, styles.budgetAssetPickerFooter].join(' ')} data-asset-choice-footer="true">
                <span className={styles.budgetAssetSelectionCount} aria-live="polite">
                  {budgetPickerAssetIds.length
                    ? `${budgetPickerAssetIds.length.toLocaleString('en-ZA')} ${budgetPickerAssetIds.length === 1 ? 'asset' : 'assets'} selected`
                    : requiresGroup ? 'Select at least 2 assets' : 'Select one or more assets'}
                  {requiresGroup && budgetPickerAssetIds.length === 1 && ' · Select 1 more'}
                </span>
                {budgetPickerAssetIds.length ? (
                  <button type="button" className={styles.secondaryButton} onClick={() => setBudgetPickerAssetIds([])}>Clear selection</button>
                ) : null}
                <button type="button" className={styles.secondaryButton} onClick={budgetReviewEdit ? goBackBudgetWizard : closeBudgetModal}>{budgetReviewEdit ? 'Back' : 'Cancel'}</button>
                <button
                  type="button"
                  className={styles.primaryButton}
                  data-asset-choice-action="primary"
                  data-step-action="primary"
                  onClick={confirmBudgetAssetPicker}
                  disabled={!validAssetSelection}
                >
                  Next
                </button>
              </div>
            </div>
          ) : (
            <form
              data-budget-choice={budgetWizardStep === 1 || budgetWizardStep === 3 || (budgetWizardStep === 2 && !budgetSpecific) ? budgetWizardStep : undefined}
              className={[styles.downloadModal, styles.invoiceDropCodeModal, styles.budgetWizardModal, budgetWizardStep === 2 && budgetSpecific ? categoryStyles.categoryDialog : '', wizardStyles.dialog, styles.accountCostModal, accountStyles.modalTheme].join(' ')}
              onSubmit={(event) => event.preventDefault()}
            >
              <div data-budget-header className={[styles.modalHeader, styles.invoiceDropCodeHeader, wizardStyles.header].join(' ')}>
                <div className={wizardStyles.headerText}>
                  <h2 className={reviewStyles.title} ref={budgetWizardStep >= 4 ? budgetWizardStepHeadingRef : undefined} tabIndex={budgetWizardStep >= 4 ? -1 : undefined} id="budget-modal-title">{budgetWizardStep === 5 ? 'Review budget' : editingBudgetId ? 'Edit budget' : budgetLaunchAssetId && budgetLaunchReturnTo.startsWith('/disposed-assets') ? 'Record past budget' : 'Spending budget'}</h2>
                  {budgetWizardStep === 1 ? (
                    <h3 id="budget-type-title" className={styles.budgetChoiceQuestion} ref={budgetWizardStepHeadingRef} tabIndex={-1}>How should the spending limit apply?</h3>
                  ) : <p className={reviewStyles.asset}>
                    {budgetWizardStep === 5 ? budgetScopeTitle : budgetContext}
                    {(budgetWizardStep >= 4 || editingBudgetId || budgetReviewEdit) && ' · ' + periodName}
                    {budgetWizardStep === 4 && ' · ' + categorySummary(budgetDraft.categories, 'All categories')}
                  </p>}
                </div>
                <RecordingProgress index={budgetWizardStep - firstBudgetStep} count={6 - firstBudgetStep} />
                <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${styles.accountCostClose}`} onClick={closeBudgetModal} disabled={budgetSaving} aria-label="Close budget" data-modal-close="true"><span aria-hidden="true">×</span></button>
              </div>

              <div ref={budgetWizardBodyRef} className={[styles.invoiceDropCodeBody, styles.budgetWizardBody, wizardStyles.body, budgetWizardStep >= 4 ? reviewStyles.body : ''].join(' ')}>

                {budgetWizardStep === 1 && (
                  <div className={styles.budgetWizardPeriodChoices} role="group" aria-labelledby="budget-type-title">
                    {[false, true].map(group => (
                      <button key={String(group)} type="button" aria-pressed={groupBudget === group}
                        data-tone={group ? 'blue' : 'green'}
                        className={`${styles.budgetWizardPeriodChoice} ${tone.card} ${groupBudget === group ? styles.budgetWizardPeriodChoiceActive : ''}`}
                        onClick={() => {
                          // Never reuse a group total as an amount per asset, or vice versa.
                          if (group !== groupBudget) {
                            setGroupBudget(group);
                            setBudgetDraft(current => ({ ...current, amount: '', manualAmount: false, reviewed: undefined }));
                          }
                          continueBudgetWizard();
                        }}>
                        {groupBudget === group && <span className={styles.budgetWizardPeriodChoiceIndicator} aria-hidden="true">✓</span>}
                        <span className={`${styles.budgetChoiceIcon} ${tone.icon}`}><BudgetChoiceIcon kind={group ? 'shared' : 'separate'} /></span>
                        <span className={styles.budgetWizardPeriodChoiceCopy}>
                          <strong>{group ? 'Shared limit' : 'Separate limits'}</strong>
                          <small>{group ? 'All selected assets share one spending limit.' : 'Each asset has its own spending limit.'}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {budgetWizardStep === 2 && <>
                  {budgetSpecific ? (
                    <OwnershipReportCategories categoryColours searchable specificOnly
                      question="Which categories?"
                      headingAction={fuelSlipsSwitch}
                      headingRef={budgetWizardStepHeadingRef}
                      selected={budgetDraft.categories}
                      onChange={categories => {
                        setBudgetFormError('');
                        setBudgetDraft(current => ({ ...current, categories: [...categories].sort() }));
                      }}
                    />
                  ) : <section>
                    <div className={styles.budgetCostHeading}>
                      <h3 className={styles.budgetChoiceQuestion} ref={budgetWizardStepHeadingRef} id="budget-cost-title" tabIndex={-1}>Which costs should count?</h3>
                      {fuelSlipsSwitch}
                    </div>
                    <div className={styles.budgetWizardPeriodChoices} role="group" aria-labelledby="budget-cost-title">
                      {(['all', 'specific'] as const).map(kind => {
                        const all = kind === 'all';
                        const chosen = budgetDraft.categories.length > 0 && all === allCostCategoriesSelected(budgetDraft.categories);
                        return <button type="button" key={kind} aria-pressed={chosen} data-tone={all ? 'green' : 'blue'}
                          className={[styles.budgetWizardPeriodChoice, tone.card, chosen ? styles.budgetWizardPeriodChoiceActive : ''].join(' ')}
                          onClick={() => {
                            setBudgetFormError('');
                            if (all || allCostCategoriesSelected(budgetDraft.categories)) {
                              setBudgetDraft(current => ({ ...current, categories: all ? ['all'] : [] }));
                            }
                            setBudgetSpecific(!all);
                          }}>
                          {chosen && <span className={styles.budgetWizardPeriodChoiceIndicator} aria-hidden="true">✓</span>}
                          <span className={`${styles.budgetChoiceIcon} ${tone.icon}`}><BudgetChoiceIcon kind={kind} /></span>
                          <span className={styles.budgetWizardPeriodChoiceCopy}>
                            <strong>{all ? 'All categories' : 'Specific categories'}</strong>
                            <small>{all ? 'Track every type of cost.' : chosen ? budgetDraft.categories.length + ' selected' : 'Choose one or more categories.'}</small>
                          </span>
                        </button>;
                      })}
                    </div>
                  </section>}
                </>}

                {budgetWizardStep === 3 ? (
                  <section aria-labelledby="budget-period-title">
                    <h3 className={styles.budgetChoiceQuestion} ref={budgetWizardStepHeadingRef} id="budget-period-title" tabIndex={-1}>When should the spending limit reset?</h3>
                    <div className={styles.budgetWizardPeriodChoices} role="group" aria-label="Budget reset period">
                      {(['monthly', 'annual'] as const).map((period) => {
                        const unavailableCount = groupBudget ? 0 : budgetSelectedAssetIds.filter((id) => budgetUnavailableAssetIdsByPeriod[period].has(id)).length;
                        const allAssetsUnavailable = budgetDraft.assetId === 'all' && budgetUnavailableAllPeriods.has(period);
                        const periodUnavailable = unavailableCount > 0 || allAssetsUnavailable;
                        const periodActive = budgetDraft.period === period;
                        return (
                          <button
                            type="button"
                            key={period}
                            data-tone={periodUnavailable ? undefined : period === 'annual' ? 'blue' : 'green'}
                            className={[
                              styles.budgetWizardPeriodChoice,
                              tone.card,
                              periodActive ? styles.budgetWizardPeriodChoiceActive : '',
                              periodUnavailable ? styles.budgetWizardPeriodChoiceUnavailable : '',
                            ].join(' ')}
                            onClick={() => {
                              setBudgetFormError('');
                              setBudgetDraft((current) => ({ ...current, period }));
                              setBudgetWizardStep(budgetReviewEdit && editingBudgetId ? 5 : 4);
                              setBudgetReviewEdit(null);
                            }}
                            aria-pressed={periodActive}
                            disabled={budgetSaving || periodUnavailable}
                          >
                            {periodActive && !periodUnavailable && <span className={styles.budgetWizardPeriodChoiceIndicator} aria-hidden="true">✓</span>}
                            <span className={`${styles.budgetChoiceIcon} ${tone.icon}`}><BudgetChoiceIcon kind={period} /></span>
                            <span className={styles.budgetWizardPeriodChoiceCopy}>
                              <strong>{period === 'monthly' ? 'Monthly' : 'Annual'}</strong>
                              <small>{periodUnavailable
                                ? allAssetsUnavailable
                                  ? 'A budget already covers these costs for this scope.'
                                  : `${unavailableCount} selected ${unavailableCount === 1 ? 'asset already has' : 'assets already have'} this budget period.`
                                : period === 'monthly'
                                  ? 'Resets on the first day of each month.'
                                  : 'Resets on 1 January each year.'}</small>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {budgetWizardStep === 4 ? (
                  <section className={`${styles.invoiceDropWizardPanel} ${wizardStyles.panel} ${styles.budgetLimitPanel}`} aria-labelledby="budget-modal-title">
                    {groupBudget && <label className={styles.budgetField}>
                      <span>Group name</span>
                      <input type="text" placeholder="e.g. Delivery fleet" required maxLength={100}
                        className={invalidBudgetField === 'name' ? budgetPulse : undefined}
                        aria-invalid={invalidBudgetField === 'name' || undefined}
                        aria-describedby={invalidBudgetField === 'name' ? budgetErrorId : undefined}
                        value={groupName} onChange={event => { setBudgetFormError(''); setGroupName(event.target.value); }} />
                    </label>}
                    {adjustment && editingBudget && <div className={styles.adjustLimit}>
                      <strong>Adjust the limit? · {adjustment.before} → {adjustment.after} {adjustment.after===1?'asset':'assets'}</strong>
                      <div role="group" aria-label="Adjust spending limit">
                        <button type="button" aria-pressed={budgetAmountValue===editingBudget.amount} onClick={()=>chooseLimit(editingBudget.amount)}>
                          Keep limit<strong>{budgetAmountLabel(editingBudget.amount)}</strong>
                        </button>
                        {adjustment.proportional!==null && <button type="button" aria-pressed={budgetAmountValue===adjustment.proportional} onClick={()=>chooseLimit(adjustment.proportional)}>
                          Same per asset<strong>{budgetAmountLabel(adjustment.proportional)}</strong>
                        </button>}
                        {historical!==null && historical!==editingBudget.amount && historical!==adjustment.proportional &&
                          <button type="button" aria-pressed={budgetAmountValue===historical} onClick={()=>chooseLimit(historical)}>
                            Based on spending<strong>{budgetAmountLabel(historical)}</strong>
                          </button>}
                        <button type="button" aria-pressed={![editingBudget.amount,adjustment.proportional,historical].includes(budgetAmountValue)}
                          onClick={()=>chooseLimit(null)}>Custom amount</button>
                      </div>
                      <small>{adjustment.after===1 ? 'This becomes a single-asset budget. ' : ''}
                        Current {budgetDraft.period==='annual'?'year':'month'} costs follow the new selection, including earlier costs.
                        {historical!==null && historical!==editingBudget.amount && historical!==adjustment.proportional &&
                          ' The spending estimate uses costs to date plus the remaining share of last '+(budgetDraft.period==='annual'?'year':'month')+' for the assets that changed.'}
                      </small>
                    </div>}
                    {separateLimits ? (
                      <div className={styles.budgetSuggestion}>
                        <span role="status">
                          {suggestionKey && !suggested ? 'Checking past spending…'
                            : suggested?.failed ? 'Past spending unavailable. Enter your own limits.'
                            : perAsset.size ? <strong>{perAsset.size} of {budgetSelectedAssetIds.length} assets have suggestions</strong>
                            : 'Enter a spending limit for each asset.'}
                        </span>
                        {individual && limitSummary.empty.length > 0 && (!suggestionKey || suggested) ?
                          <FillBlanks count={limitSummary.empty.length} format={formatBudgetInput} apply={amount => {
                            const updates = Object.fromEntries(limitSummary.empty.map(id => [id, amount]));
                            setBudgetFormError('');
                            setBudgetDraft(current => ({ ...current, individualAmounts: { ...current.individualAmounts, ...updates } }));
                          }} /> :
                          <button type="button" onClick={() => {
                            setBudgetFormError('');
                            setBudgetDraft(current => ({...current, manualAmount: individual}));
                          }}>{individual ? 'Set the same amount for all' : 'Use individual limits'}</button>}
                      </div>
                    ) : null}
                    <div className={styles.limitLabels}>
                      {individual ? <strong>Limit per asset</strong> :
                        <label htmlFor="budget-limit-amount">{groupBudget ? 'Group budget amount' : sharedBudget ? 'Shared budget' : separateLimits ? 'Same limit per asset' : periodName + ' budget amount'}</label>}
                      <TermsSwitch label="Include VAT" caption="Include VAT" large checked={budgetDraft.includeVat} disabled={budgetSaving}
                        onChange={includeVat => setBudgetDraft(current => ({ ...current, includeVat }))} />
                    </div>
                    <div className={styles.budgetLimitGrid}>
                      {individual ? selectedBudgetAssets.map(asset => {
                        const proposed = perAsset.get(asset.id);
                        const invalid = invalidBudgetField === 'amount' && invalidAsset === asset.id;
                        return <div key={asset.id} className={styles.assetLimit}>
                          <div>
                            <label htmlFor={'limit-' + asset.id}>{asset.title}</label>
                            <small>{asset.serialNumber || budgetAssetReference(asset)}</small>
                            {proposed && <>
                              <small>Suggested {budgetAmountLabel(proposed.amount)} · {proposed.months} {proposed.months === 1 ? 'month' : 'months'}{proposed.projected ? ' projected to a year' : ''}</small>
                              <Calculation suggestion={proposed} annual={budgetDraft.period === 'annual'} />
                            </>}
                          </div>
                          <div className={[styles.budgetMoneyInput, invalid ? budgetPulse : ''].join(' ')}>
                            <span aria-hidden="true">R</span>
                            <input id={'limit-' + asset.id} aria-label={'Budget for ' + asset.title} type="text" inputMode="decimal"
                              aria-invalid={invalid || undefined} aria-describedby={invalid ? budgetErrorId : undefined}
                              placeholder="Enter amount" value={individualText(asset.id)} disabled={budgetSaving}
                              autoComplete="off" required onChange={event => {
                                const amount = formatBudgetInput(event.target.value);
                                setBudgetFormError('');
                                setBudgetDraft(current => ({ ...current, individualAmounts: {
                                  ...current.individualAmounts, [asset.id]: amount,
                                }}));
                              }} />
                          </div>
                        </div>;
                      }) : (
                        <div className={[styles.budgetMoneyInput, invalidBudgetField === 'amount' ? budgetPulse : ''].join(' ')}>
                          <span aria-hidden="true">R</span>
                          <input
                            id="budget-limit-amount"
                            aria-invalid={invalidBudgetField === 'amount' || undefined}
                            aria-describedby={invalidBudgetField === 'amount' ? budgetErrorId : undefined}
                            type="text"
                            inputMode="decimal"
                            value={limitText}
                            onChange={(event) => {
                              setBudgetFormError('');
                              const amount = formatBudgetInput(event.target.value);
                              setBudgetDraft(current => ({ ...current, manualAmount: true, amount }));
                            }}
                            placeholder="Enter amount"
                            autoComplete="off"
                            required
                            disabled={budgetSaving}
                          />
                        </div>
                      )}
                    </div>
                    {!separateLimits && suggestionKey && (
                      <div className={styles.budgetHistory}>
                        {suggestion ? <>
                          <div>
                            <span role="status"><strong>Suggested {budgetAmountLabel(suggestion.amount)}</strong>
                              <small>{suggestionBasis(suggestion, budgetDraft.period === 'annual', sharedBudget)}</small>
                            </span>
                            <Calculation suggestion={suggestion} annual={budgetDraft.period === 'annual'} assets={budgetAssetTitles} />
                          </div>
                          {budgetAmountValue !== suggestion.amount && <button type="button" onClick={() => {
                            setBudgetFormError('');
                            if (editingBudgetId) chooseLimit(suggestion.amount);
                            else setBudgetDraft(current => ({...current, manualAmount: false, individualAmounts: undefined}));
                          }}>Use suggestion</button>}
                        </> : <span role="status" className={styles.historyNote}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="10" /><path d="M12 11v5M12 7.5v.1" />
                          </svg>
                          {!suggested ? 'Checking past spending…'
                            : suggested.failed ? 'Past spending is unavailable. You can still enter a limit.'
                            : budgetDraft.period === 'annual' ? sharedBudget
                              ? 'We need 3 full months of spending history for each asset to suggest a budget.'
                              : 'We need 3 full months of spending history to suggest a budget.'
                            : sharedBudget ? 'A shared suggestion needs past spending for every selected asset.'
                            : 'No spending recorded in the last 12 full months for these costs.'}
                        </span>}
                      </div>
                    )}
                  </section>
                ) : null}

                {budgetWizardStep === 5 && budgetLimitIsValid ? (
                  <section className={reviewStyles.panel} aria-labelledby="budget-modal-title">
                    <dl className={reviewStyles.grid}>
                      <div>
                        <dt>{budgetDraft.period === 'monthly' ? 'Monthly' : 'Annual'} budget{separateLimits ? ' in total' : ''}</dt>
                        <dd>{budgetAmountLabel(budgetTotal)}
                          <small>{sharedBudget ? 'Shared limit' : separateLimits
                            ? individual ? 'Individual limits' : budgetAmountLabel(budgetAmountValue) + ' per asset'
                            : 'Single asset'}</small>
                        </dd>
                      </div>
                    </dl>
                    <div className={reviewStyles.costs}>
                      {selectedBudgetAssets.length ? <details className={reviewStyles.assetList} open={selectedBudgetAssets.length <= 3}>
                        <summary>{selectedBudgetAssets.length} {selectedBudgetAssets.length === 1 ? 'asset' : 'assets'}</summary>
                        <ul>{selectedBudgetAssets.map(asset => <li key={asset.id}>{asset.title}
                          {asset.serialNumber ? ' · Serial / VIN: ' + asset.serialNumber : asset.identifiers?.length ? ' · ' + budgetAssetReference(asset) : asset.meta ? ' · ' + asset.meta : ''}
                          {individual && <strong> · {budgetAmountLabel(limitValue(individualText(asset.id)))}</strong>}
                        </li>)}</ul>
                      </details> : <span>{budgetScopeTitle}</span>}
                      <button type="button" disabled={budgetSaving} onClick={() => editBudgetSection(0)}>Edit assets</button>
                    </div>
                    <div className={reviewStyles.costs}>
                      <span>{categorySummary(budgetDraft.categories, 'All categories')}{budgetCountsFuel && (budgetFuelOption.included ? ' · Fuel slips included' : ' · Fuel slips excluded')}</span>
                      <button type="button" disabled={budgetSaving} onClick={() => editBudgetSection(2)}>Edit costs</button>
                    </div>
                    <div className={reviewStyles.costs}>
                      <span>{budgetDraft.period === 'monthly' ? 'Resets on the first day of each month' : 'Resets on 1 January each year'}</span>
                      <button type="button" disabled={budgetSaving} onClick={() => editBudgetSection(3)}>Edit period</button>
                    </div>
                    <div className={reviewStyles.costs}>
                      <span>{budgetDraft.includeVat ? 'VAT included' : 'VAT excluded'}</span>
                      <button type="button" disabled={budgetSaving} onClick={() => editBudgetSection(4)}>Edit limit &amp; VAT</button>
                    </div>
                  </section>
                ) : null}

                {budgetFormError ? <div id={budgetErrorId} className={styles.budgetFormError} role="alert">{budgetFormError}</div> : null}
              </div>

              <div className={[styles.modalFooter, styles.invoiceDropWizardFooter, styles.budgetWizardFooter, wizardStyles.footer, reviewStyles.footer].join(' ')}>
                {budgetWizardStep === 4 && separateLimits && (
                  <div className={styles.liveBudgetTotal} role="status" aria-live="polite">
                    <strong>{periodName} {limitSummary.outstanding ? 'subtotal' : 'total'} · {budgetAmountLabel(budgetTotal)}</strong>
                    {limitSummary.outstanding > 0 && <small>{limitSummary.outstanding} of {budgetSelectedAssetIds.length} limits outstanding</small>}
                  </div>
                )}
                {budgetWizardStep === 5 && editingBudgetId ? (
                  <button
                    ref={budgetDeleteButtonRef}
                    type="button"
                    className={`${styles.budgetDeleteButton} ${reviewStyles.deleteAction}`}
                    onClick={() => askToDeleteBudget()}
                    disabled={budgetSaving}
                  >
                    Delete budget
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`${styles.secondaryButton} ${wizardStyles.secondaryAction}`}
                  onClick={goBackBudgetWizard}
                  disabled={budgetSaving}
                >
                  Back
                </button>
                {budgetWizardStep === 1 || budgetWizardStep === 3 ? null : budgetWizardStep < 5 ? (
                  <button key="budget-next" type="button" data-step-action="primary" data-review-budget={budgetWizardStep === 4 || undefined} className={`${styles.primaryButton} ${wizardStyles.primaryAction}`} onClick={continueBudgetWizard} disabled={budgetSaving || (budgetWizardStep === 2 && !budgetDraft.categories.length)}>
                    {budgetWizardStep === 4 ? 'Review budget' : 'Next'}
                  </button>
                ) : (
                  <button key="budget-save" type="button" className={`${styles.primaryButton} ${wizardStyles.primaryAction}`} onClick={() => void saveCostBudget()} disabled={budgetSaving}>
                    {budgetSaving ? 'Saving...' : editingBudgetId ? 'Save changes' : !sharedBudget && selectedBudgetAssets.length > 1 ? `Save ${selectedBudgetAssets.length} budgets` : 'Save budget'}
                  </button>
                )}
              </div>
            </form>
          )}
          <dialog ref={budgetDiscardRef} className={fuelStyles.slipDiscard} aria-labelledby="discard-budget-title" aria-describedby="discard-budget-message">
            <div className={fuelStyles.modalHeader}>
              <h3 id="discard-budget-title">Discard unsaved changes?</h3>
              <button type="button" data-modal-close="true" aria-label="Close discard confirmation"
                onClick={() => budgetDiscardRef.current?.close()}>×</button>
            </div>
            <p id="discard-budget-message">Your budget changes haven’t been saved.</p>
            <div className={fuelStyles.deleteConfirmActions}>
              <button type="button" className={fuelStyles.secondaryButton} onClick={() => budgetDiscardRef.current?.close()}>Keep editing</button>
              <button type="button" className={[fuelStyles.primaryButton, fuelStyles.deleteConfirmButton].join(' ')} onClick={finishBudgetExit}>Discard</button>
            </div>
          </dialog>
        </div>
      ) : null}
      {budgetDeleteCandidate ? (
        <div className={styles.modalBackdrop} data-website-overlay role="alertdialog" aria-modal="true" aria-labelledby="delete-budget-title" aria-describedby="delete-budget-description">
          <div className={`${styles.budgetDeleteDialog} ${budgetModalStyles.surface} ${budgetModalStyles.deleteSurface}`}>
            <div className={budgetModalStyles.header}>
              <div className={budgetModalStyles.headerText}>
                <h2 id="delete-budget-title">Remove this spending budget?</h2>
                <p id="delete-budget-description">This removes the spending limit. Cost records stay unchanged.</p>
              </div>
              <button type="button" className={budgetModalStyles.close} onClick={closeDeleteBudgetDialog} disabled={Boolean(budgetDeletingId)} aria-label="Close delete budget confirmation" data-modal-close="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
            </div>
            <div className={`${styles.budgetDeleteSummary} ${budgetModalStyles.context}`}>
              <strong>{budgetDeleteCandidate.assetTitle}</strong>
              <span>{budgetDeleteCandidate.period === 'monthly' ? 'Monthly' : 'Annual'} · {formatMoney(budgetDeleteCandidate.amount)}</span>
            </div>
            {budgetDeleteError ? <div className={styles.budgetFormError} role="alert">{budgetDeleteError}</div> : null}
            <div className={`${styles.budgetDeleteActions} ${budgetModalStyles.actions}`}>
              <button ref={budgetDeleteCancelRef} type="button" className={styles.secondaryButton} onClick={closeDeleteBudgetDialog} disabled={Boolean(budgetDeletingId)}>Keep budget</button>
              <button type="button" className={styles.budgetDeleteButton + ' appRedActionStrong'} onClick={() => void confirmDeleteBudget()} disabled={Boolean(budgetDeletingId)}>
                {budgetDeletingId ? 'Deleting...' : 'Delete budget'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {categoryPickerOpen ? (
        <div className={`${styles.modalBackdrop} ${downloadStyles.backdrop}`} data-website-overlay>
          <section className={`${downloadStyles.dialog} ${categoryStyles.dialog}`} data-download-dialog="true" role="dialog" aria-modal="true" aria-labelledby="cost-category-title">
            <header className={categoryStyles.categoryHeader} data-download-header="true">
              <div><h2 id="cost-category-title" ref={recurringWizardStepHeadingRef} tabIndex={-1}>Choose a cost category</h2>
                {recurringBudget && <p>{recurringBudget.assetTitle}</p>}
              </div>
              <div className={categoryStyles.search}>
                <SearchIcon aria-hidden="true" />
                <input type="search" aria-label="Search cost categories" placeholder="Search cost categories..."
                  value={categorySearch} onChange={event => setCategorySearch(event.target.value)} />
                {categorySearch && <button type="button" onClick={() => setCategorySearch('')}>Clear</button>}
              </div>
              <button type="button" onClick={finishModal} aria-label="Close cost categories" data-modal-close="true">×</button>
            </header>
            <CostCategoryGrid visibleCategories={visibleCategories} selectedCategory={changingCategory ? selectedCategory : undefined} chooseCostCategory={chooseCostCategory} />
            <footer data-download-footer="true"><button type="button" onClick={changingCategory ? returnToCostForm : closeModal}>{recurringBudget && assetLockedForFlow ? 'Cancel' : 'Back'}</button></footer>
          </section>
        </div>
      ) : null}

      {flow === 'bulk' && <BulkCosts draftScope={draftScope}
        upload={async (assetId, file) => (await uploadInvoiceFile(assetId, 'manual', file)).id}
        load={() => fetchInvoiceData(DEFAULT_FILTERS)}
        save={async payload => {
          const result = await desktop.request(accountScopedUrl(apiRoot), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          });
          const response = await result.json();
          if (!result.ok || !response?.ok) throw Error(response?.error || 'Could not import costs.');
          resetCostFlow();
          setNotice({ tone: 'success', message: response.count === 1 ? '1 cost imported.' : response.count + ' costs imported.' });
          void reloadData().catch(() => setNotice({ tone: 'error', message: 'Costs saved. Refresh to see the updated ledger.' }));
        }}
        onBack={() => setFlow('source-choice')} onClose={resetCostFlow}
      />}
      {sourceChoiceOpen ? (
        <CaptureChoiceModal
          kind="cost"
          choicesClassName={costCardStyles.methods}
          title={pastExpense ? 'Add past expense' : 'Add asset cost'}
          subtitle={dealerMode && selectedAsset ? selectedAsset.title : 'How would you like to capture this cost?'}
          onManual={() => chooseCaptureMethod('manual')}
          onBulk={!dealerMode && !sharedFlow && !quickLaunchActive && !assetLockedForFlow ? () => setFlow('bulk') : undefined}
          onRecurring={!pastExpense && !dealerMode && !sharedFlow ? () => chooseCaptureMethod('recurring') : undefined}
          onUpload={() => chooseCaptureMethod('automatic')}
          onBack={dealerMode && !quickLaunchActive ? () => setFlow('asset-first') : undefined}
          backLabel="Change asset"
          onClose={finishModal}
          onCancel={finishModal}
        />
      ) : null}

      {recurringOpen ? (
        <div
          className={`${fuelStyles.accountFuelBackdrop} ${wizardStyles.overlay} ${recurringAssetPickerOpen ? '' : fuelStyles.fuelSlipFlowBackdrop}`}
          data-website-overlay data-page-scroll-lock data-fuel-recording
          role="dialog"
          aria-modal="true"
          aria-labelledby={recurringAssetPickerOpen ? 'recurring-asset-picker-title' : 'recurring-modal-title'}
        >
          {recurringAssetPickerOpen ? (
            <div className={[styles.assetModal, styles.budgetAssetPickerModal, styles.accountCostModal, styles.accountAssetPickerModal, pickerStyles.modal, accountStyles.modalTheme, fuelStyles.accountFuelModal, costPickerStyles.picker, recurringStyles.picker].join(' ')} data-asset-choice-surface="true" data-asset-choice-modal="true">
              <div className={styles.modalHeader} data-asset-choice-header="true">
                <div>
                  <h2 id="recurring-asset-picker-title">Choose Saved Assets</h2>
                  <p>Select every asset covered by this recurring cost.</p>
                </div>
                <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${styles.accountCostClose}`} onClick={finishModal} aria-label="Close recurring cost" data-modal-close="true">
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              <div className={styles.modalDivider} />
              <div className={[styles.pickerToolbar, styles.budgetAssetPickerToolbar].join(' ')} data-asset-choice-toolbar="true">
                <input
                  type="search"
                  value={recurringAssetSearch}
                  onChange={(event) => setRecurringAssetSearch(event.target.value)}
                  placeholder="Search assets..."
                  aria-label="Search saved assets"
                  autoComplete="off"
                  autoFocus
                />
                <button
                  type="button"
                  className={`${styles.secondaryButton} ${styles.budgetSelectAllButton}`}
                  onClick={toggleAllFilteredRecurringAssets}
                  disabled={!filteredRecurringAssets.length}
                  aria-pressed={allFilteredRecurringAssetsSelected}
                >
                  {allFilteredRecurringAssetsSelected
                    ? `Unselect shown (${filteredRecurringAssets.length})`
                    : `Select all shown (${filteredRecurringAssets.length})`}
                </button>
                <button type="button" className={styles.secondaryButton} onClick={() => setRecurringAssetSearch('')}>
                  Clear
                </button>
              </div>
              <div className={[styles.assetList, styles.budgetAssetList].join(' ')} data-asset-choice-list="true">
                {filteredRecurringAssets.length ? filteredRecurringAssets.map((asset) => {
                  const isSelected = recurringPickerAssetIds.includes(asset.id);
                  return (
                    <button
                      type="button"
                      key={asset.id}
                      className={[styles.assetRow, styles.budgetScopeRow].join(' ')}
                      data-asset-choice-row="true"
                      data-asset-choice-selected={isSelected ? 'true' : undefined}
                      onClick={() => toggleRecurringAsset(asset.id)}
                      aria-pressed={isSelected}
                    >
                      <span className={styles.assetInfo} data-asset-choice-copy="true">
                        {asset.ownerName && asset.ownerName !== asset.meta ? <small data-asset-choice-meta="true">{asset.ownerName}</small> : null}
                        <strong>{asset.title}</strong>
                        {asset.meta && <small data-asset-choice-meta="true">{asset.meta}</small>}
                        <AssetPickerDetail>{asset.categoryLabel} · {asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'}</AssetPickerDetail>
                        <AssetSerialNumber value={asset.serialNumber} />
                      </span>
                      <span className={styles.assetValue} data-asset-choice-value="true">
                        <span className={`${pickerStyles.select} ${pickerStyles.multi}`}>
                          <i aria-hidden="true">{isSelected ? '✓' : ''}</i>
                          <strong>{isSelected ? 'Selected' : 'Select'}</strong>
                        </span>
                      </span>
                    </button>
                  );
                }) : <div className={styles.emptyState} role="status">No matching assets.</div>}
              </div>
              <div className={[styles.modalFooter, styles.budgetAssetPickerFooter].join(' ')} data-asset-choice-footer="true">
                <span className={styles.budgetAssetSelectionCount} aria-live="polite">
                  {recurringPickerAssetIds.length
                    ? `${recurringPickerAssetIds.length.toLocaleString('en-ZA')} ${recurringPickerAssetIds.length === 1 ? 'asset' : 'assets'} selected`
                    : 'Select one or more assets'}
                </span>
                {recurringPickerAssetIds.length ? (
                  <button type="button" className={styles.secondaryButton} onClick={() => setRecurringPickerAssetIds([])}>Clear selection</button>
                ) : null}
                <button type="button" className={styles.secondaryButton} onClick={closeRecurringAssetPicker}>Cancel</button>
                <button type="button" className={`${styles.primaryButton} ${recurringPickerAssetIds.length ? fuelNext : ''}`} data-asset-choice-action="primary" onClick={confirmRecurringAssetPicker} disabled={!recurringPickerAssetIds.length}>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form
              className={[styles.invoiceDropCodeModal, styles.budgetWizardModal, styles.recurringWizardModal,
                fuelStyles.formModal, fuelStyles.costFormModal, fuelStyles.fuelSlipCostFormModal, fuelStyles.fuelSlipWizardModal,
                fuelStyles.manualFuelSlipModal, fuelStyles.accountFuelModal, accountStyles.modalTheme, wizardStyles.dialog].join(' ')}
              noValidate
              onSubmit={submitRecurringCommitment}
            >
              <div className={`${fuelStyles.modalHeader} ${wizardStyles.header}`}>
                <div className={wizardStyles.headerText}>
                  <h2 className={recurringStyles.title} ref={recurringWizardStep > 1 ? recurringWizardStepHeadingRef : undefined} tabIndex={recurringWizardStep > 1 ? -1 : undefined} id="recurring-modal-title">{recurringWizardStep === 1 ? 'Add recurring cost' : recurringWizardStep === 3 ? 'Recurring cost details' : recurringWizardStep === 4 ? 'How often?' : recurringWizardStep === 5 ? 'Payment dates' : 'Review recurring cost'}</h2>
                  <p>{recurringBudget?.assetId ? `${recurringBudget.assetTitle} · ${recurringCategoryLabel}` : recurringWizardStep === 1 ? 'Choose which assets this cost covers.'
                    : recurringWizardStep === 3 ? recurringSelectedAssets.length > 1 ? `Enter one payment covering all ${recurringSelectedAssets.length} assets.` : 'Describe the cost and add the amount per payment.'
                    : recurringWizardStep === 4 ? 'Choose how often you pay this cost.'
                    : recurringWizardStep === 5 ? 'Set the start date and any end or renewal dates.'
                    : 'Check the details before saving.'}</p>
                </div>
                <RecordingProgress index={recurringSteps.indexOf(recurringWizardStep)} count={recurringSteps.length} />
                <button type="button" className={`${fuelStyles.closeButton} ${wizardStyles.closeButton} ${fuelStyles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={closeModal} disabled={isSaving} aria-label="Close recurring cost" data-modal-close="true">
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              <div ref={recurringWizardBodyRef} className={`${fuelStyles.formModalScrollBody} ${wizardStyles.body}`}>

                {recurringWizardStep === 1 ? (
                  <section className={`${styles.invoiceDropWizardPanel} ${fuelStyles.fuelSlipWizardPanel} ${wizardStyles.panel}`} aria-labelledby="recurring-coverage-title">
                    <h3 className={fuelStyles.activityQuestion} ref={recurringWizardStepHeadingRef} id="recurring-coverage-title" tabIndex={-1}>What should this cost cover?</h3>

                    <button
                      ref={recurringScopeTriggerRef}
                      type="button"
                      {...recurringGuide.field('assets', styles.budgetScopeTrigger)}
                      onClick={openRecurringAssetPicker}
                      disabled={isSaving || assetLockedForFlow || !recurringAssets.length}
                      aria-haspopup="dialog"
                    >
                      <span className={styles.budgetScopeCopy}>
                        <strong>Choose assets</strong>
                        <small>{assetLockedForFlow
                          ? recurringSelectedAssets[0]?.title || 'This asset is fixed for this quick add.'
                          : recurringSelectedAssets.length === 1
                            ? recurringSelectedAssets[0]?.title
                            : recurringSelectedAssets.length > 1
                              ? `${recurringSelectedAssets.length} assets selected`
                              : recurringAssets.length
                                ? 'Select every asset covered by this recurring cost.'
                                : 'Add an asset first.'}</small>
                      </span>
                      {assetLockedForFlow ? <span className={styles.budgetScopeAction}>Locked</span> : <AssetChooseIcon />}
                    </button>
                    {recurringGuide.hint('assets')}
                  </section>
                ) : null}

                {recurringWizardStep === 3 ? (
                  <section className={`${fuelStyles.fuelSlipWizardPanel} ${wizardStyles.panel}`} aria-labelledby="recurring-modal-title">
                    <div className={`${fuelStyles.formGrid} ${fuelStyles.fuelUsageGrid}`}>
                      <label>
                        <span className={fuelStyles.fuelEntryLabel}>Description</span>
                        <span className={fuelStyles.fuelEntryInput}>
                          <RecurringFieldIcon kind="description" />
                          <input
                            {...recurringGuide.field('description')}
                            type="text"
                            value={recurringDraft.description}
                            onChange={(event) => setRecurringField('description', event.target.value)}
                            placeholder="Monthly insurance premium"
                            autoComplete="off"
                            required
                            disabled={isSaving}
                          />
                        </span>
                        {recurringGuide.hint('description')}
                      </label>
                      <label className={fuelStyles.invoiceCurrencyField}>
                        <span className={fuelStyles.fuelEntryLabel}>{recurringSelectedAssets.length > 1 ? 'Total per payment' : 'Amount'}</span>
                        <div className={recurringAmountClass}>
                          <span aria-hidden="true">R</span>
                          <input
                            {...recurringAmountProps}
                            type="text"
                            inputMode="decimal"
                            value={recurringDraft.amount}
                            onChange={(event) => setRecurringField('amount', formatInvoiceMoneyInput(event.target.value))}
                            placeholder="1 500.00"
                            autoComplete="off"
                            required
                            disabled={isSaving}
                          />
                        </div>
                        {recurringGuide.hint('amount')}
                      </label>
                    </div>

                    {recurringSelectedAssets.length > 1 && (
                      <fieldset className={costReviewStyles.split} disabled={isSaving}>
                        <legend>How should this payment be shared?</legend>
                        <div>
                          {(['unallocated','equal','individual'] as const).map(mode => (
                            <button key={mode} type="button" aria-pressed={mode === splitMode}
                              onClick={() => { setSplitMode(mode); setRecurringError(''); }}>
                              {mode === 'equal' ? 'Split equally' : mode === 'individual' ? 'Enter amounts' : 'Leave unallocated'}
                            </button>
                          ))}
                        </div>
                        {splitMode === 'individual' && recurringSelectedAssets.map(asset => (
                          <label key={asset.id}>{asset.title}
                            <input inputMode="decimal" placeholder="Amount (R)" value={shareAmounts[asset.id] ?? ''}
                              onChange={event => {
                                const value = formatInvoiceMoneyInput(event.target.value);
                                setShareAmounts(prev => ({...prev, [asset.id]: value}));
                                setRecurringError('');
                              }} />
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <details className={recurringStyles.optionalFields}>
                      <summary><RecurringFieldIcon kind="note" className={recurringStyles.fieldIcon} /><span>Reference &amp; note <small>(optional)</small></span><ChevronDownIcon className={recurringStyles.optionalChevron} /></summary>
                      <div className={`${fuelStyles.formGrid} ${fuelStyles.fuelUsageGrid}`}>
                        <label>
                          <span className={fuelStyles.fuelEntryLabel}>Source / reference</span>
                          <input value={recurringDraft.sourceReference} onChange={(event) => setRecurringField('sourceReference', event.target.value)} placeholder="Policy or agreement number" autoComplete="off" disabled={isSaving} />
                        </label>
                        <label>
                          <span className={fuelStyles.fuelEntryLabel}>Note</span>
                          <textarea value={recurringDraft.note} onChange={(event) => setRecurringField('note', event.target.value)} rows={2} placeholder="Anything useful to remember" disabled={isSaving} />
                        </label>
                      </div>
                    </details>
                  </section>
                ) : null}

                {recurringWizardStep === 4 ? (
                  <section className={recurringStyles.panel} aria-labelledby="recurring-modal-title">
                    <div className={recurringStyles.frequencyGrid} role="group" aria-label="Recurring cost frequency">
                      {RECURRING_FREQUENCY_OPTIONS.map((option, index) => (
                        <button
                          type="button"
                          key={option.value}
                          className={recurringStyles.frequencyCard}
                          onClick={() => {
                            setRecurringField('frequency', option.value);
                            setRecurringWizardStep(5);
                          }}
                          aria-pressed={recurringDraft.frequency === option.value}
                          disabled={isSaving}
                        >
                          <span className={recurringStyles.iconTile}><RecurringFieldIcon kind={option.value} className={recurringStyles.frequencyIcon} /></span>
                          <span className={recurringStyles.selectionMark} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{recurringDraft.frequency === option.value ? <path d="m6 12 4 4 8-8" /> : <path d="M5 12h14m-5-5 5 5-5 5" />}</svg></span>
                          <strong>{option.label}</strong>
                          <small>{['Every month', 'Every three months', 'Twice a year', 'Once a year'][index]}</small>
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}

                {recurringWizardStep === 5 ? (
                  <section className={`${fuelStyles.fuelSlipWizardPanel} ${wizardStyles.panel}`} aria-labelledby="recurring-modal-title">
                    <div className={fuelStyles.formGrid}>
                      <label>
                        <span className={fuelStyles.fuelEntryLabel}>Start date</span>
                        <DateInput {...recurringGuide.field('startDate')} aria-label="Start date" value={recurringDraft.startDate} onValueChange={(value) => setRecurringField('startDate', value)} required disabled={isSaving} />
                        {recurringGuide.hint('startDate')}
                      </label>
                      <label>
                        <span className={fuelStyles.fuelEntryLabel}>End date <small>(optional)</small></span>
                        <DateInput {...recurringGuide.field('endDate')} aria-label="End date" value={recurringDraft.endDate} onValueChange={(value) => setRecurringField('endDate', value)} disabled={isSaving} />
                        {recurringGuide.hint('endDate')}
                      </label>
                      <label>
                        <span className={fuelStyles.fuelEntryLabel}>Renewal date <small>(optional)</small></span>
                        <DateInput aria-label="Renewal date" value={recurringDraft.renewalDate} onValueChange={(value) => setRecurringField('renewalDate', value)} disabled={isSaving} />
                      </label>
                    </div>

                    <p className={recurringStyles.dateHint}>Past dates are welcome. For an existing commitment, enter its original start date.</p>
                    <p className={recurringStyles.scheduleSummary}>
                      {formatReviewMoney(recurringAmountValue)} {recurringDraft.frequency === 'monthly' ? 'every month' : recurringDraft.frequency === 'quarterly' ? 'every three months' : recurringDraft.frequency === 'six_monthly' ? 'every six months' : 'every year'}
                      {recurringDraft.startDate ? `, starting ${new Date(`${recurringDraft.startDate}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}.` : '. Choose a start date.'}
                    </p>
                  </section>
                ) : null}

                {recurringWizardStep === 6 ? (
                  <section className={recurringStyles.panel} aria-labelledby="recurring-modal-title">
                    <dl className={recurringStyles.review}>
                      <div className={recurringStyles.wide}>
                        <dt>Assets</dt>
                        <dd title={recurringSelectedAssets.map((asset) => asset.title).join(', ')}>{recurringSelectedAssets.map((asset) => asset.title).join(', ')}</dd>
                      </div>
                      <div className={recurringStyles.wide}>
                        <dt>Description</dt>
                        <dd>{recurringDraft.description.trim()}</dd>
                      </div>
                      <div>
                        <dt>Category</dt>
                        <dd>{recurringCategoryLabel}</dd>
                      </div>
                      <div className={recurringStyles.amount}>
                        <dt>{recurringSelectedAssets.length > 1 ? 'Total per payment' : 'Amount'}</dt>
                        <dd>{formatReviewMoney(recurringAmountValue)}</dd>
                      </div>
                      <div>
                        <dt>Frequency</dt>
                        <dd>{recurringFrequencyLabel}</dd>
                      </div>
                      <div>
                        <dt>Starts</dt>
                        <dd>{formatDate(recurringDraft.startDate)}</dd>
                      </div>
                      <div>
                        <dt>Ends</dt>
                        <dd>{recurringDraft.endDate ? formatDate(recurringDraft.endDate) : 'No end date'}</dd>
                      </div>
                      <div>
                        <dt>Renewal</dt>
                        <dd>{recurringDraft.renewalDate ? formatDate(recurringDraft.renewalDate) : 'Not set'}</dd>
                      </div>
                      <div>
                        <dt>Reference</dt>
                        <dd>{recurringDraft.sourceReference.trim() || 'Not set'}</dd>
                      </div>
                      <div className={recurringStyles.wide}>
                        <dt>Note</dt>
                        <dd>{recurringDraft.note.trim() || 'None'}</dd>
                      </div>
                    </dl>
                    {shares && <div className={costReviewStyles.split}>
                      <strong>Per payment · {splitMode === 'equal' ? 'Split equally' : 'Individual amounts'}</strong>
                      {recurringSelectedAssets.map(asset => <div key={asset.id}>
                        <span>{asset.title}</span><strong>{formatReviewMoney(shareById.get(asset.id))}</strong>
                      </div>)}
                    </div>}
                    <p className={styles.recurringReviewNotice}>{recurringSelectedAssets.length > 1 && <>One payment covers all {recurringSelectedAssets.length} assets. {!shares && 'Individual shares are unallocated. '}</>}Actual paid invoices remain separate in the Cost Ledger.</p>
                  </section>
                ) : null}

                {recurringError ? <div className={styles.budgetFormError} role="alert">{recurringError}</div> : null}
              </div>

              <div className={`${fuelStyles.modalFooter} ${wizardStyles.footer}`}>
                <button
                  type="button"
                  className={`${fuelStyles.secondaryButton} ${wizardStyles.secondaryAction}`}
                  onClick={goBackRecurringWizard}
                  disabled={isSaving}
                >
                  Back
                </button>
                {recurringWizardStep === 4 ? null : recurringWizardStep < 6 ? (
                  <button key="recurring-next" type="button" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${recurringError ? '' : recurringGuide.action}`} onClick={continueRecurringWizard} disabled={isSaving}>
                    Next
                  </button>
                ) : (
                  <button key="recurring-save" type="submit" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${recurringError ? '' : recurringGuide.action}`} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save recurring cost'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      ) : null}

      {filterOpen ? (
        <FilterFlow title={downloadOpen ? 'Download Cost Ledger' : 'Filter cost records'}
          initialStep={downloadOpen && downloadStage === 'return' ? 5 : 0}
          applyLabel={downloadOpen ? 'Next' : 'Apply filters'} resetOnClear={downloadOpen}
          headerProgress={(index, count) => <RecordingProgress index={index} count={count} />}
          onClose={downloadOpen ? closeDownloadModal : closeFilterPanel}
          onClear={downloadOpen ? () => {
            setRangeError('');
            setDraftFilters(DEFAULT_FILTERS);
            setIncludeLedgerContext(false);
          } : clearFilters} onApply={applyFilters}>
          {dealerMode ? (
            <FilterQuestion
              label="Which company or owner?" presentation="list"
              value={draftFilters.ownerId}
              options={ownerFilterOptions}
              searchable
              searchPlaceholder="Search companies and owners"
              noMatchesLabel="No companies or owners found"
              onChange={(value) => setDraftFilters((current) => ({
                ...current,
                ownerId: value,
                assetId: 'all',
              }))}
            />
          ) : null}
          <FilterQuestion
            assetPicker={{title: downloadOpen ? "Choose asset for download" : "Choose asset for cost filters", assets: assets}}
            label="Which asset?"
            value={draftFilters.assetId}
            options={assetFilterOptions}
            searchable
            searchPlaceholder={dealerMode ? 'Search this owner’s assets' : 'Search saved assets'}
            noMatchesLabel={dealerMode ? 'No shared assets found for this owner' : 'No saved assets found'}
            onChange={(value) => setDraftFilters((current) => ({ ...current, assetId: value }))}
            disabled={dealerMode && draftFilters.ownerId === 'all'}
          />
          <FilterQuestion label="Which cost category?" presentation="cards" dialogClassName={categoryStyles.categoryDialog}
            overview={(choose, openDetails) => <LedgerFilterOverview kind="category" all={draftFilters.category === 'all'} choose={choose} openDetails={openDetails} />}
            renderChoices={choose => <CostCategoryFilter value={draftFilters.category} choose={choose} />}
            value={draftFilters.category} options={costCategories}
            onChange={category=>setDraftFilters(current=>({...current,category}))} />
          <FilterQuestion label="Which supplier?" presentation="cards" dialogClassName={styles.supplierDialog}
            overview={(choose, openDetails) => <LedgerFilterOverview kind="supplier" all={draftFilters.supplier === ''} choose={choose} openDetails={openDetails} />}
            renderChoices={choose => <SupplierFilter options={supplierOptions} value={draftFilters.supplier} choose={choose} />}
            value={draftFilters.supplier} options={supplierOptions}
            onChange={supplier=>setDraftFilters(current=>({...current,supplier}))} />
          <FilterQuestion
            label="Which source?"
            presentation="cards" value={draftFilters.source}
            options={(dealerMode ? DEALER_SOURCE_FILTER_OPTIONS : SOURCE_FILTER_OPTIONS).map(option => ({
              ...option, label: option.value === 'all' ? 'All sources' : option.value === 'manual' ? 'Manual' : option.value === 'automatic' ? 'Uploaded' : option.label,
            }))}
            onChange={(value) => setDraftFilters((current) => ({ ...current, source: value as FilterSource }))}
          />
          <FilterQuestion label="Which year?" presentation="year" yearRange={[2000, 2100]}
            value={draftFilters.year} options={yearFilterOptions}
            onChange={year => {
              setRangeError('');
              setDraftFilters(current => year === 'all' && current.range ? current
                : { ...current, year, range: false, from: '', to: '' });
            }} />
          <div className={styles.ledgerPeriod}>
            {draftFilters.range ? <>
              <label>From<DateInput aria-label="From" value={draftFilters.from}
                onValueChange={from=>{setRangeError('');setDraftFilters(current=>({...current,from}));}} /></label>
              <label>To<DateInput aria-label="To" value={draftFilters.to}
                onValueChange={to=>{setRangeError('');setDraftFilters(current=>({...current,to}));}} /></label>
              {rangeError && <p role="alert">{rangeError}</p>}
            </> : <FilterQuestion label="Which month?" presentation="month" year={draftFilters.year}
              value={draftFilters.month} options={monthFilterOptions}
              onChange={month => setDraftFilters(current => ({ ...current, month }))} />}
            <button type="button" className={styles.dateMode} onClick={() => {
              setRangeError('');
              setDraftFilters(current => ({ ...current, range: !current.range, year: 'all', month: 'all' }));
            }}>{draftFilters.range ? 'All months' : 'Custom dates'}</button>
          </div>
        </FilterFlow>
      ) : null}

      {downloadEntry && <ReportDownloadFlow title="Download cost" allLabel={downloadEntry.supplierName || 'Selected cost'}
        assets={[{id: downloadEntry.assetId, title: 'Download cost', meta: [downloadEntry.supplierName, downloadEntry.invoiceNumber, formatMoney(downloadEntry.totalIncVat)].filter(Boolean).join(' · ')}]}
        lockedAssetId={downloadEntry.assetId} skipTimeline instantDownload pdfOnly={Boolean(desktop.workspace)}
        onClose={() => setDownloadEntry(null)} onDownload={async ({format}) => {
          const params = new URLSearchParams({invoiceId: downloadEntry.id, assetId: downloadEntry.assetId, format: format === 'pdf' ? 'html' : 'xlsx'});
          if (dealerMode) params.set('source', 'dealer-cost');
          const url = accountScopedUrl(`/api/my-invoices/report?${params}`);
          if (format === 'xlsx') await downloadCanonicalReportFile(url);
          else if (!openCanonicalReportUrl(url)) throw new Error('Allow pop-ups to open your report.');
        }} />}
      {!dealerMode && downloadOpen && downloadStage === 'format' ? <ReportDownloadFlow
        pdfOnly={Boolean(desktop.workspace)} title="Download Cost Ledger" assets={[]}
        lockedAssetId={draftFilters.assetId} skipTimeline
        allLabel={downloadError || (downloadRows === null ? 'Loading costs…' : !downloadRows.length
          ? 'No matching costs. Go back to change your filters.'
          : `${downloadRows.length} ${downloadRows.length === 1 ? 'cost' : 'costs'} · ${formatReviewMoney(ledgerTotal(downloadRows))} incl. VAT`)}
        downloadDisabled={!downloadRows?.length}
        onFormatBack={() => { setDownloadRows(null); setDownloadError(''); setDownloadStage('return'); }}
        onClose={closeDownloadModal} onDownload={async selection => {
          if (!downloadRows?.length) throw new Error('No matching costs.');
          const includeSlips = ['all', 'fuel_slip'].includes(draftFilters.source)
            && ['all', 'fuel'].includes(draftFilters.category)
            && (!includeLedgerContext || !focusedBudget || (focusedBudget.includeFuelSlipCosts
              && (!focusedBudget.categories?.length || focusedBudget.categories.includes('fuel'))));
          const url = accountScopedUrl(buildReportUrl(draftFilters, selection.format === 'pdf' ? 'html' : 'xlsx', includeSlips, ['all']));
          // Keep the standard budget report for scopes the report endpoint supports directly.
          const needsRows = draftFilters.category !== 'all' || draftFilters.source !== 'all' ||
            draftFilters.supplier || draftFilters.range || (includeLedgerContext && (hasInvoiceSearch || focusedBudget));
          const body = needsRows ? new FormData() : undefined;
          body?.set('ledgerFilters', JSON.stringify({
            category: draftFilters.category, supplier: Boolean(draftFilters.supplier), source: draftFilters.source,
            from: draftFilters.range ? draftFilters.from : '', to: draftFilters.range ? draftFilters.to : '',
            search: includeLedgerContext ? invoiceSearch.trim() : '',
            budget: includeLedgerContext && Boolean(focusedBudget),
          }));
          body?.set('results', JSON.stringify(downloadRows.map(({id,updatedAtIso}) => [id,updatedAtIso])));
          if (selection.format === 'xlsx') await downloadCanonicalReportFile(url, document, body);
          else if (!openCanonicalReportUrl(url, undefined, body)) throw new Error('Allow pop-ups to open your report.');
        }} /> : null}

      {assetPickerOpen || editingAssetChoice ? (
        <div ref={costPickerRef} className={`${fuelStyles.fuelSlipFlowBackdrop} ${fuelStyles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay>
          <SavedAssetPicker
            key={businessPickerOpen ? 'businesses' : pickerOwnerId}
            className={`${fuelStyles.assetModal} ${fuelStyles.accountFuelModal} ${accountStyles.modalTheme} ${costPickerStyles.picker}`}
            titleId="cost-asset-picker-title"
            title={flowTitle}
            description={changingUnit
              ? 'This asset uses a different unit. The current usage reading will be cleared.'
              : businessPickerOpen ? 'Select the business this cost belongs to.' : dealerMode && pickerBusiness ? pickerBusiness.name : 'Select the saved asset this cost belongs to.'}
            searchLabel={businessPickerOpen ? 'Search businesses' : 'Search assets'}
            search={pickerSearch}
            onSearch={setPickerSearch}
            onExit={managedInvoice ? closeManageCost : finishModal}
            onCancel={changingReviewAsset ? returnToCostForm : editingAssetChoice ? closeManageCost : closeModal}
            selectionActions={dealerMode && !businessPickerOpen && !editingAssetChoice ? (
              <button type="button" onClick={() => {
                setPickerOwnerId('');
                setSelectedAssetId('');
                setPickerSearch('');
              }}>Back to businesses</button>
            ) : editingAssetChoice && !isLoading && !pickerChoices.selected ? (
              <span role="alert">The linked asset is unavailable. Select an available asset to continue.</span>
            ) : null}
            confirmAction={editingAssetChoice && (
              <button type="button" className={`${styles.primaryButton} ${pickerChoices.selected ? fuelNext : ''}`} data-asset-choice-action="primary"
                disabled={isLoading || !pickerChoices.rows.length}
                onClick={() => {
                  if (!pickerChoices.selected) {
                    assetGuide.validate();
                    costPickerRef.current?.querySelector<HTMLButtonElement>('[data-asset-choice-row]')?.focus();
                    return;
                  }
                  if (changingReviewAsset) confirmReviewAsset();
                  else if (managedInvoice) { setManagedInvoice(null); editInvoice(managedInvoice, pickerChoices.selected); }
                }}>{changingReviewAsset ? 'Done' : 'Next'}</button>
            )}
          >
            {isLoading ? (
              <div className={styles.emptyState}>{businessPickerOpen ? 'Loading businesses...' : 'Loading assets...'}</div>
            ) : businessPickerOpen ? (
              filteredPickerBusinesses.length ? filteredPickerBusinesses.map((business) => (
                <button
                  type="button"
                  key={business.id}
                  className={fuelStyles.assetRow}
                  data-asset-choice-row="true"
                  onClick={() => {
                    setPickerOwnerId(business.id);
                    setPickerSearch('');
                  }}
                >
                  <span className={fuelStyles.assetInfo} data-asset-choice-copy="true">
                    <strong>{business.name}</strong>
                    <small data-asset-choice-meta="true">{business.assetCount} shared {business.assetCount === 1 ? 'asset' : 'assets'}</small>
                  </span>
                </button>
              )) : <div className={styles.emptyState}>No matching businesses found. Ask the owner to share an asset with permission to add costs.</div>
            ) : pickerChoices.rows.map((asset, index) => (
              <button
                type="button"
                key={asset.id}
                className={fuelStyles.assetRow}
                data-asset-choice-row="true"
                aria-pressed={editingAssetChoice ? pickerSelectionId === asset.id : undefined}
                data-asset-choice-selected={editingAssetChoice && pickerSelectionId === asset.id ? 'true' : undefined}
                onClick={() => {
                  if (changingReviewAsset) setReviewAssetId(asset.id);
                  else if (editingAssetChoice) setSelectedAssetId(asset.id);
                  else selectAssetAndContinue(asset.id);
                }}
              >
                <span className={fuelStyles.assetInfo} data-asset-choice-copy="true">
                  {asset.ownerName && asset.ownerName !== asset.meta && !dealerMode ? <small data-asset-choice-meta="true">{asset.ownerName}</small> : null}
                  <strong>{asset.title}</strong>
                  {flow === 'asset-manual' ? <ManualCostAssetDetails asset={asset} /> : (
                    <>
                      {asset.meta && <small data-asset-choice-meta="true">{asset.meta}</small>}
                      <AssetPickerDetail>{asset.categoryLabel} · {asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'}</AssetPickerDetail>
                      <AssetSerialNumber value={asset.serialNumber} />
                    </>
                  )}
                </span>
                <span className={fuelStyles.assetValue} data-asset-choice-value="true">
                  {editingAssetChoice ? <span className={`${pickerStyles.select} ${pickerStyles.multi}`}><i {...(missingChoice && index === 0 ? assetGuide.field('asset') : {})} aria-hidden="true">{pickerSelectionId === asset.id ? '✓' : ''}</i><strong>{pickerSelectionId === asset.id ? 'Selected' : 'Select'}</strong></span> : <AssetChooseIcon />}
                </span>
              </button>
            ))}
            {!isLoading && !businessPickerOpen && pickerChoices.noMatches && (
              <div className={styles.emptyState} role="status">
                {dealerMode && !pickerSearch.trim() ? 'No shared assets available. Ask the owner to share an asset with permission to add costs.' : 'No matching assets found.'}
              </div>
            )}
          </SavedAssetPicker>
        </div>
      ) : null}

      {captureAllowance.blocked ? <CaptureAllowanceModal endpoint={allowanceEndpoint} ledger="Cost" onExit={finishModal} onClose={closeModal} /> : null}
      {costUploadOpen ? (
        <RecordingWizard
          id="cost-upload"
          formRef={costFormRef}
          title="Automatic upload"
          subtitle={selectedAsset?.title ?? 'Selected asset'}
          step={costStep}
          progress={<RecordingProgress index={captureUploadPage === 'files' ? 0 : 1} count={2} />}
          question={captureUploadPage === 'files' ? 'Invoice or photos' : 'Notes · Optional'}
          busy={isExtracting}
          onClose={finishModal}
          actions={<>
            <button type="button" className={`${fuelStyles.secondaryButton} ${wizardStyles.secondaryAction}`}
              disabled={isExtracting} onClick={() => captureUploadPage === 'notes' ? setCaptureUploadPage('files') : closeModal()}>Back</button>
            <button type="button" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${costAction}`}
              onClick={continueCostUpload} disabled={!captureAllowance.ready || isExtracting}>
              {isExtracting ? 'Sending invoice/photo...' : captureUploadPage === 'files' ? 'Next' : 'Upload automatically'}
            </button>
          </>}
        >
          {captureUploadPage === 'files' ? <>
              <CaptureUploadDropzone
                clickableZone
                browseProps={costGuide.field('file')}
                title="Drop invoice or photos here or browse"
                description="One PDF or up to 12 photos of the same invoice · PDF, JPG, PNG or WebP · 12 MB per file"
                inputLabel="Upload invoice/photo"
                selectedCount={automaticUploadPages.length}
                multiple
                disabled={isExtracting}
                onFiles={handleAutomaticFiles}
              />
              {costGuide.hint('file')}
              {automaticUploadPages.length ? <div className={captureAttachmentStyles.files} aria-label="Selected files">
                  {automaticUploadPages.map((file, index) => <div className={attachmentStyles.fileRow} key={`${file.name}-${index}`}>
                      <span className={attachmentStyles.fileName}>{file.name}</span>
                      <button type="button" disabled={isExtracting} aria-label={`Remove ${file.name}`} onClick={() => {
                        const remaining = automaticUploadPages.filter((_, fileIndex) => fileIndex !== index);
                        setAutomaticUploadPages(remaining);
                        setAutomaticUploadFile(remaining[0] ?? null);
                        setCaptureUploadError('');
                      }}>Remove</button>
                    </div>)}
                </div> : null}
          </> : (
            <label className={captureAttachmentStyles.notes}>
              <textarea aria-label="Notes" {...costGuide.field('captureNote')} value={captureNote} onChange={(event) => setCaptureNote(event.target.value)} maxLength={1000} rows={2} placeholder="For example, split between Tractor 1 and Tractor 2." disabled={isExtracting} />
            </label>
          )}
          <div className={captureAttachmentStyles.info}><p>atASSET will capture, verify and allocate it within 24 hours.</p>
            <p role="status">{captureAllowance.label}</p></div>
          {captureAllowance.error ? <p role="alert">{captureAllowance.error} <button type="button" className={styles.secondaryButton} onClick={captureAllowance.retry}>Try again</button></p> : null}
          {captureUploadPage === 'notes' && captureUploadError ? <p className={styles.noticeError} role="alert">{captureUploadError}</p> : null}
        </RecordingWizard>
      ) : null}

      {formOpen ? (
        <RecordingWizard
          id="cost-entry"
          formRef={costFormRef}
          title={formTitle}
          subtitle={manualCostReviewOpen ? 'Check the details before saving.' : `${selectedAsset?.title ?? 'Selected asset'} · ${categorySummary([selectedCategory])}`}
          step={costStep}
          progress={manualCostWizardOpen
            ? <RecordingProgress index={manualIndex} count={manualSteps.length} />
            : <small className={`${fuelStyles.recordingProgress} ${costReviewStyles.source}`}>{captureMethodLabel(draft.source)}</small>}
          question={!manualCostWizardOpen ? 'Invoice details' : manualCostWizardStep === 'details' ? 'Add the invoice details'
            : usageStep ? <>{usageTitle} <span className={costReviewStyles.optional}>(Optional)</span></> : manualCostWizardStep === 'work' ? 'Describe the work' : manualCostWizardStep === 'attachment' ? 'Invoice or receipt · Optional' : undefined}
          busy={isSaving}
          onClose={finishModal}
          onSubmit={handleInvoiceFormSubmit}
          actions={<>
            {!reviewReturn && <button type="button" className={`${fuelStyles.secondaryButton} ${wizardStyles.secondaryAction}`}
              onClick={() => {
                if (!manualCostWizardOpen) finishModal();
                else if (manualCostWizardStep === 'details') leaveManualCostWizard();
                else goBackManualCostWizard();
              }} disabled={isSaving}>Back</button>}
            {manualCostWizardOpen && manualCostWizardStep !== 'confirm' ? (
              <button type="button" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${costAction}`} onClick={continueManualCostWizard} disabled={isSaving}>
                {reviewReturn ? 'Return to review' : (usageStep && !draft.usageReading.trim()) ||
                  (manualCostWizardStep === 'attachment' && !manualAttachment && !draft.invoiceDocumentId) ? 'Skip for now' : 'Next'}
              </button>
            ) : manualCostWizardOpen ? (
              <button type="button" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${costAction}`} onClick={() => void saveInvoiceDraft()} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save cost'}
              </button>
            ) : (
              <button type="button" className={`${fuelStyles.primaryButton} ${wizardStyles.primaryAction} ${costAction}`}
                onClick={() => { if (costGuide.validate()) void saveInvoiceDraft(); }} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save cost record'}
              </button>
            )}
          </>}
        >
          {extractionWarnings.length ? (
            <div className={styles.warningBox}>
              {extractionWarnings.map((warning) => <p key={warning}>{warning}</p>)}
            </div>
          ) : null}

          {invoiceFieldsVisible ? (
            <section className={fuelStyles.invoiceFormCard}>
              <div className={`${fuelStyles.formGrid} ${costReviewStyles.fields}`}>
                {identityVisible && <>
                  <label>
                    <span className={fuelStyles.fuelEntryLabel}>Supplier name</span>
                    <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="supplier" /><SuggestionInput suggestions={supplierSuggestions} {...costGuide.field('supplierName')} aria-required="true" value={draft.supplierName} onChange={(event) => setDraftField('supplierName', event.target.value)} placeholder="Supplier name" /></span>
                    {costGuide.hint('supplierName')}
                  </label>
                  <label>
                    <span className={fuelStyles.fuelEntryLabel}>Invoice number</span>
                    <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="invoice" /><input {...costGuide.field('invoiceNumber')} value={draft.invoiceNumber} onChange={(event) => setDraftField('invoiceNumber', event.target.value)} placeholder="Invoice no." /></span>
                  </label>
                  <label onInput={event => {
                    if (event.target instanceof HTMLInputElement) setInvoiceDateTyped(Boolean(event.target.value));
                  }}>
                    <span className={fuelStyles.fuelEntryLabel}>Invoice date</span>
                    <DateInput {...costGuide.field('invoiceDate')} aria-required="true" aria-label="Invoice date" value={draft.invoiceDate}
                      onValueChange={value => setDraftField('invoiceDate', value)} />
                    {costGuide.hint('invoiceDate')}
                  </label>
                </>}
                {amountsVisible && <>
                  <label className={fuelStyles.invoiceCurrencyField}>
                    <span className={fuelStyles.fuelEntryLabel}>Subtotal excl. VAT</span>
                    <div className={fuelStyles.invoiceCurrencyInput}>
                      <span aria-hidden="true">R</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        {...costGuide.field('subtotalExVat')} {...amountDisplay('subtotalExVat')}
                        onChange={(event) => updateAmount('subtotalExVat', event.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                  </label>
                  <label className={fuelStyles.invoiceCurrencyField}>
                    <span className={fuelStyles.fuelEntryLabel}>VAT amount</span>
                    <div className={fuelStyles.invoiceCurrencyInput}>
                      <span aria-hidden="true">R</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        {...costGuide.field('vatAmount')} {...amountDisplay('vatAmount')}
                        onChange={(event) => updateAmount('vatAmount', event.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                  </label>
                  <label className={fuelStyles.invoiceCurrencyField}>
                    <span className={fuelStyles.fuelEntryLabel}>Total incl. VAT</span>
                    <div className={totalCue}>
                      <span aria-hidden="true">R</span>
                      <input
                        {...totalControl}
                        aria-required="true"
                        aria-invalid={discrepancy === null ? totalControl['aria-invalid'] : showCorrection}
                        aria-describedby={discrepancy === null ? totalControl['aria-describedby'] : showCorrection ? correctionId : undefined}
                        type="text"
                        inputMode="decimal"
                        {...amountDisplay('totalIncVat')}
                        onChange={(event) => updateAmount('totalIncVat', event.target.value)}
                        placeholder="Required"
                      />
                    </div>
                    {discrepancy === null && costGuide.hint('totalIncVat')}
                  </label>
                </>}
              </div>
              {costWarnings}
              {showCorrection && (
                <div className={costReviewStyles.correction}>
                  <IconBase aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 4h.01" /></IconBase>
                  <div role="status" id={correctionId}>
                    <strong>Total doesn’t match</strong>
                    <span>{formatReviewMoney(manualCostSubtotalValue)} + {formatReviewMoney(manualCostVatValue)} VAT = {formatReviewMoney(discrepancy)}</span>
                  </div>
                  {manualCostWizardOpen && discrepancy === 0 ? <span>Enter a positive total.</span> : (
                    <button type="button" disabled={isSaving} onClick={() => {
                      updateAmount('totalIncVat', discrepancy.toFixed(2));
                      costFormRef.current?.querySelector<HTMLInputElement>('[data-fuel-control="' + totalControl['data-fuel-control'] + '"]')?.focus();
                    }}>Use {formatReviewMoney(discrepancy)}</button>
                  )}
                </div>
              )}
            </section>
          ) : null}

          {usageStep || (flow === 'review' && hasUsage) ? (
            <section className={fuelStyles.invoiceFormCard}>
              <div className={`${fuelStyles.formGrid} ${costReviewStyles.usageField}`}>
                {historicalReading ? (
                  <div>
                    <strong>Recorded {usageLabels[draft.usageMetric].toLowerCase()} · {draft.usageReading}</strong>
                    <button type="button" className={costReviewStyles.edit}
                      onClick={() => setDraft(current => ({ ...current, usageMetric: assetMetric, usageReading: '' }))}>
                      {assetMetric === 'none' ? 'Remove reading' : 'Replace reading'}
                    </button>
                  </div>
                ) : assetMetric !== 'none' ? (
                  <label>
                    <span className={fuelStyles.fuelEntryLabel}>{usageLabels[assetMetric]}</span>
                    <span className={`${fuelStyles.fuelEntryInput} ${costReviewStyles.meter}`}>
                      <CostDetailIcon kind={assetMetric === 'percentage' ? 'percent' : 'usage'} />
                      <input type="text" inputMode="numeric" {...costGuide.field('usageReading')} value={draft.usageReading}
                        onChange={(event) => setDraftField('usageReading', formatInvoiceUsageInput(event.target.value))}
                        placeholder={assetMetric === 'percentage' ? 'Enter percentage' : 'Enter meter reading'} />
                      <span aria-hidden="true">{assetMetric === 'percentage' ? '%' : assetMetric}</span>
                    </span>
                  </label>
                ) : <span>Reading removed.</span>}
                {usageStep && !historicalReading && !sharedFlow && (assetMetric === 'hours' || assetMetric === 'km') && (
                  <div className={costReviewStyles.previous} aria-live="polite">
                    <span>Previous ledger reading</span>
                    {previousMeter ? <>
                      <strong>{ledgerNumber(previousMeter.value)} {assetMetric}</strong>
                      <time dateTime={previousMeter.date}>{formatCostDate(previousMeter.date)}</time>
                      {previousInvoice && <span>{[previousInvoice.supplierName, previousInvoice.invoiceNumber].filter(Boolean).join(' · ')}</span>}
                      {selectedAsset?.usageReading != null && <>
                        <span>Asset Register · {ledgerNumber(selectedAsset.usageReading)} {assetMetric}</span>
                        {previousMeter.value > selectedAsset.usageReading && <span role="status">The register reading is lower. Check the meter before continuing.</span>}
                      </>}
                    </> : <span>{needsHistory && !history ? 'Reading unavailable' : 'No earlier ledger reading'}</span>}
                  </div>
                )}
              </div>
              {usageStep && usageWarning && <div className={costReviewStyles.warning} role="status">{usageWarning}</div>}
            </section>
          ) : null}

          {!manualCostWizardOpen || manualCostWizardStep === 'work' ? (
            <>
              {costCategoryControl}
              <div className={`${fuelStyles.formGrid} ${costReviewStyles.workGrid}`}>
                {(selectedCategory === 'service' || selectedCategory === 'repair' || Boolean(draft.maintenanceWorkDone || draft.repairWorkDone || draft.partsSupplied)) && <>
                    <label>
                      <span className={fuelStyles.fuelEntryLabel}>Maintenance work done</span>
                      <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="maintenance" /><textarea {...costGuide.field('maintenanceWorkDone')} value={draft.maintenanceWorkDone} onChange={(event) => setDraftField('maintenanceWorkDone', event.target.value)} rows={3} placeholder="Describe maintenance completed" /></span>
                    </label>
                    <label>
                      <span className={fuelStyles.fuelEntryLabel}>Parts supplied</span>
                      <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="parts" /><textarea {...costGuide.field('partsSupplied')} value={draft.partsSupplied} onChange={(event) => setDraftField('partsSupplied', event.target.value)} rows={3} placeholder="List parts supplied" /></span>
                    </label>
                    <label>
                      <span className={fuelStyles.fuelEntryLabel}>Repair work done</span>
                      <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="repairs" /><textarea {...costGuide.field('repairWorkDone')} value={draft.repairWorkDone} onChange={(event) => setDraftField('repairWorkDone', event.target.value)} rows={3} placeholder="Describe repairs completed" /></span>
                    </label>
                  </>}
                <label>
                  <span className={fuelStyles.fuelEntryLabel}>Description and notes</span>
                  <span className={fuelStyles.fuelEntryInput}><CostEntryIcon kind="notes" /><textarea {...costGuide.field('notes')} value={draft.notes} onChange={(event) => setDraftField('notes', event.target.value)} rows={3} placeholder="Additional notes" /></span>
                </label>
              </div>

              {draft.source !== 'manual' && uploadedDocument?.uploadUrl ? (
                <DocumentFileLink className={styles.fileLink} href={accountScopedUrl(uploadedDocument.uploadUrl)} target="_blank" rel="noreferrer">Open attached invoice/photo: {uploadedDocument.fileName}</DocumentFileLink>
              ) : null}

              {rawTextPreview ? (
                <details className={styles.rawPreview}>
                  <summary>Raw extraction preview</summary>
                  <pre>{rawTextPreview}</pre>
                </details>
              ) : null}
            </>
          ) : null}

          {!manualOnly && draft.source === 'manual' && (!manualCostWizardOpen || manualCostWizardStep === 'attachment') ? (
            <ManualCostAttachment
              fileName={manualAttachment?.name ?? (uploadedDocument?.id === draft.invoiceDocumentId ? uploadedDocument?.fileName : null)}
              disabled={isSaving}
              onFile={(file) => { setManualAttachment(file); setManualCostWizardError(''); }}
              onRemove={() => { setManualAttachment(null); setUploadedDocument(null); setDraftField('invoiceDocumentId', null); }}
            />
          ) : null}

          {manualCostWizardOpen && manualCostWizardStep === 'confirm' ? (
            <div className={costReviewStyles.stack}>
              <div className={costReviewStyles.asset}>
                <strong><span className={costReviewStyles.visuallyHidden}>Asset</span>{selectedAsset?.title ?? 'Selected asset'}</strong>
                {canChangeReviewAsset && (
                  <button type="button" className={costReviewStyles.edit} onClick={chooseReviewAsset} disabled={isSaving}>
                    <EditIcon /> Change asset
                  </button>
                )}
              </div>
              {costWarnings}
              <div className={costReviewStyles.columns}>
                <section className={costReviewStyles.group} aria-labelledby="cost-review-invoice-title">
                  <div className={costReviewStyles.heading}>
                    <h3 id="cost-review-invoice-title">Invoice details</h3>
                    {reviewEdit('details', 'invoice details')}
                  </div>
                  <dl className={costReviewStyles.rows}>
                    {draft.supplierName.trim() && <div><dt>Supplier</dt><dd>{draft.supplierName.trim()}</dd></div>}
                    {draft.invoiceNumber.trim() && <div><dt>Invoice number</dt><dd>{draft.invoiceNumber.trim()}</dd></div>}
                    <div><dt>Invoice date</dt><dd>{formatCostDate(draft.invoiceDate)}</dd></div>
                    <div><dt>Cost category</dt><dd>{categorySummary([selectedCategory])}</dd></div>
                    {hasUsage && (
                      <div>
                        <dt>{usageTitle} {reviewEdit('usage', 'usage')}</dt>
                        <dd>{draft.usageReading.trim() ? usageLabels[draft.usageMetric] + ' · ' + draft.usageReading : 'Not entered'}</dd>
                      </div>
                    )}
                  </dl>
                </section>
                <section className={costReviewStyles.summary} aria-labelledby="cost-review-amounts-title">
                  <div className={costReviewStyles.heading}>
                    <h3 id="cost-review-amounts-title">Cost summary</h3>
                    {reviewEdit('details', 'amounts')}
                  </div>
                  <dl className={costReviewStyles.rows}>
                    <div>
                      <dt>Subtotal excl. VAT</dt>
                      <dd>{draft.subtotalExVat.trim() ? formatReviewMoney(manualCostSubtotalValue) : 'Not entered'}</dd>
                    </div>
                    <div>
                      <dt>VAT amount</dt>
                      <dd>{draft.vatAmount.trim() ? formatReviewMoney(manualCostVatValue) : 'Not entered'}</dd>
                    </div>
                    <div className={costReviewStyles.total}>
                      <dt>Total incl. VAT</dt>
                      <dd>{formatReviewMoney(manualCostTotalValue)}</dd>
                    </div>
                  </dl>
                  {discrepancy !== null && (
                    <div className={costReviewStyles.warning} role="status">
                      <IconBase aria-hidden="true">
                        <path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3z" />
                        <path d="M12 9v4m0 4h.01" />
                      </IconBase>
                      <span>Subtotal and VAT add up to {formatReviewMoney(discrepancy)}. Check the total.</span>
                    </div>
                  )}
                  {!manualOnly && <div className={costReviewStyles.heading}>
                    <span>Attachment · {manualAttachment?.name ?? uploadedDocument?.fileName ?? 'None'}</span>
                    {reviewEdit('attachment', 'attachment')}
                  </div>}
                  <div className={costReviewStyles.heading}>
                  {[draft.maintenanceWorkDone, draft.partsSupplied, draft.repairWorkDone, draft.notes].some((value) => value.trim()) ? (
                    <details className={costReviewStyles.workDetails}>
                      <summary>Work details</summary>
                      <dl className={costReviewStyles.grid}>
                        {draft.maintenanceWorkDone.trim() ? <div className={costReviewStyles.work}>
                            <dt>Maintenance work</dt>
                            <dd>{draft.maintenanceWorkDone}</dd>
                          </div> : null}
                        {draft.partsSupplied.trim() ? <div className={costReviewStyles.work}>
                            <dt>Parts supplied</dt>
                            <dd>{draft.partsSupplied}</dd>
                          </div> : null}
                        {draft.repairWorkDone.trim() ? <div className={costReviewStyles.work}>
                            <dt>Repair work</dt>
                            <dd>{draft.repairWorkDone}</dd>
                          </div> : null}
                        {draft.notes.trim() ? <div className={costReviewStyles.work}>
                            <dt>Notes</dt>
                            <dd>{draft.notes}</dd>
                          </div> : null}
                      </dl>
                    </details>
                  ) : <span>Work details · None</span>}
                  {reviewEdit('work', 'work details')}
                  </div>
                </section>
              </div>
            </div>
          ) : null}

          {manualCostWizardError ? (
            <div className={styles.budgetFormError} role="alert">{manualCostWizardError}</div>
          ) : null}
        </RecordingWizard>
      ) : null}

      {fuelCostInvoiceId ? <CostLedgerFuelEditor key={fuelCostInvoiceId} addedByLabel="" costLedgerEntry={{
        invoiceId: fuelCostInvoiceId,
        assetId: confirmingCostAsset ? selectedAssetId : undefined,
        onClose: closeFuelCostEditor,
        onSaved: () => {
          closeFuelCostEditor();
          void Promise.all([reloadData(), reloadBudgets()]).catch(() => setNotice({ tone: 'error', message: 'Fuel slip saved. Refresh Cost Ledger to see the updated totals.' }));
          dispatchCostLedgerUpdated();
          setNotice({ tone: 'success', message: 'Fuel slip updated in Cost Ledger.' });
        },
      }} /> : null}

      {managedInvoice && !confirmingCostAsset ? (
        <div className={`${fuelStyles.fuelSlipSubModalBackdrop} ${fuelStyles.accountFuelBackdrop} ${fuelStyles.slipManageBackdrop}`} data-website-overlay onClick={closeManageCost}>
          <div ref={manageCostRef} className={`${umbrellaStyles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${umbrellaStyles.manageModal} ${umbrellaStyles.manageTypography}`} role="dialog" aria-modal="true" aria-labelledby="manage-cost-title" aria-describedby="manage-cost-supplier" onClick={(event) => event.stopPropagation()}>
            <header className={`${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}`}>
              <div className={registerStyles.modalHeaderText}><h2 id="manage-cost-title">Manage cost</h2><p id="manage-cost-supplier">{managedInvoice.supplierName || 'Unknown supplier'} · {formatMoney(managedInvoice.totalIncVat)}</p></div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={closeManageCost} aria-label="Close manage cost" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>
            <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody} ${costCardStyles.manageBody}`}>
              <div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>
                <WholeRowGrid className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid} ${umbrellaStyles.softActions} ${costCardStyles.actions}`}>
              <button type="button" data-action-tone="edit" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => beginCostAssetChoice(managedInvoice)}><i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg></i><span><strong>Edit cost</strong><small className={umbrellaStyles.menuOptionSubtitle}>Update details.</small></span></button>
              <button type="button" data-action-tone="download" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction} ${umbrellaStyles.manageMenuReport}`} onClick={() => {
                if (!desktop.allow('exportCosts')) return;
                setDownloadEntry(managedInvoice);
                setManagedInvoice(null);
              }}>
                <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuReportIcon}`} aria-hidden="true"><DownloadIcon className={umbrellaStyles.manageMenuIconGlyph} /></i>
                <span><strong>Download cost</strong><small className={umbrellaStyles.menuOptionSubtitle}>Export a copy.</small></span>
              </button>
              <button type="button" data-action-tone="danger" className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => { setManagedInvoice(null); openDeleteInvoiceDialog(managedInvoice); }}><i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg></i><span><strong>{dealerMode ? 'Remove cost' : 'Delete cost'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>Remove this cost.</small></span></button>
                </WholeRowGrid>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {deleteCandidateInvoice ? (
        <div className={`${styles.modalBackdrop} ${styles.confirmDeleteBackdrop} ${styles.accountCostBackdrop}`} data-website-overlay onClick={closeDeleteInvoiceDialog}>
          <div
            className={`${styles.deleteConfirmModal} ${styles.accountCostModal} ${accountStyles.modalTheme}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-cost-confirm-title"
            aria-describedby="delete-cost-confirm-copy"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3 id="delete-cost-confirm-title">
                {dealerMode ? 'Remove this cost from your dealer or supplier records?' : 'Are you sure you want to delete this?'}
              </h3>
              <button
                type="button"
                className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton} ${styles.accountCostClose}`}
                onClick={closeDeleteInvoiceDialog}
                aria-label="Close delete confirmation"
                disabled={deletingInvoiceId === deleteCandidateInvoice.id}
                data-modal-close="true"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <div className={styles.deleteConfirmContent}>
              <p id="delete-cost-confirm-copy">
                {dealerMode
                  ? 'The cost will disappear from your dealer or supplier workspace. The owner will be notified and can choose whether to keep their copy in the Cost Ledger or delete it permanently.'
                  : 'This cost record will be permanently removed from the Asset Cost Tracking System, including saved invoice details and any attached invoice/photo file.'}
              </p>

              <div className={styles.deleteConfirmAsset}>
                <span>Selected cost record</span>
                <strong>{deleteCandidateInvoice.supplierName || 'Unknown supplier'}</strong>
                <small>
                  {[
                    deleteCandidateInvoice.assetTitle || 'Saved asset',
                    deleteCandidateInvoice.invoiceNumber || null,
                    deleteCandidateInvoice.vatAmount !== null ? `VAT ${formatMoney(deleteCandidateInvoice.vatAmount)}` : null,
                    `Total incl. VAT ${formatMoney(deleteCandidateInvoice.totalIncVat)}`,
                  ].filter(Boolean).join(' · ')}
                </small>
              </div>

              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.secondaryButton} onClick={closeDeleteInvoiceDialog} disabled={deletingInvoiceId === deleteCandidateInvoice.id}>
                  Cancel
                </button>

                <button
                  type="button"
                  className={`${styles.primaryButton} ${styles.deleteConfirmButton}`}
                  onClick={() => void confirmDeleteInvoice()}
                  disabled={deletingInvoiceId === deleteCandidateInvoice.id}
                >
                  <span>
                    {deletingInvoiceId === deleteCandidateInvoice.id
                      ? 'Removing...'
                      : dealerMode
                        ? 'Yes, remove from dealer or supplier records'
                        : 'Yes, delete cost record'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDiscard && (
        <LeadActionDialog title="Discard changes?" assetTitle="You’ll lose your unsaved changes to this cost."
          compactConfirmation closeLabel="Close and keep editing" className={costCardStyles.discardPrompt}
          onClose={() => setConfirmDiscard(false)} footer={<>
            <button type="button" className={costCardStyles.discardChanges} onClick={resetCostFlow}>Discard changes</button>
            <button type="button" autoFocus className={styles.primaryButton} onClick={() => setConfirmDiscard(false)}>Keep editing</button>
          </>}>{null}</LeadActionDialog>
      )}
    </main>
  );
}

