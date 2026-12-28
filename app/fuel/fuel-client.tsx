'use client';
import { StepFeedback, useAssetFlowTransition } from '../../components/asset-register/useAssetFlowTransition';
import { fuelPriceWarning } from '../../lib/fuel-price';
import { FuelAssetInsights, StorageFillReview, type CorrectionField } from './FuelAssetInsights';
import { fuelNext, useFuelGuidance, type FuelErrors, type FuelGuide } from '../../components/FuelGuidance';
import TankScanPanel from '../../components/TankScanPanel';
import scanPanel from '../../components/TankScanPanel.module.css';
import WholeRowGrid from '../../components/WholeRowGrid';
import { PageHelpHeading } from '../../components/PageHelp';
import TeamFuelEntry from '../../components/team/TeamFuelEntry';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import AssetChooseIcon from '../../components/AssetChooseIcon';
import captureAttachmentStyles from '../../components/CaptureAttachment.module.css';
import attachmentStyles from '../my-invoices/manual-cost-attachment.module.css';
import CaptureUploadDropzone from '../../components/CaptureUploadDropzone';
import SavedAssetPicker from '../../components/SavedAssetPicker';
import AssetPickerDetail from '../../components/AssetPickerDetail';

import WorkspaceViewSwitch from '../../components/WorkspaceViewSwitch';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import FuelWorkField from '../../components/FuelWorkField';
import { openAssetQrLabel } from '../../lib/asset-qr-label';
import CaptureAllowanceModal from '../../components/CaptureAllowanceModal';
import { useCaptureAllowance } from '../../lib/use-capture-allowance';
import DateInput from '../../components/DateInput';
import FuelManageMenu from './FuelManageMenu';
import RegisterPickerRow from '../../components/asset-register/RegisterPickerRow';
import registerPicker from '../../components/asset-register/MoveAssetDestinationPicker.module.css';
import registerStyles from '../asset-register/page.module.css';
import { useLedgerCardFocus } from '../../lib/use-ledger-card-focus';
import focusStyles from '../../components/LedgerCardFocus.module.css';
import { downloadCanonicalReportFile } from '../../lib/report-open';
import ReportDownloadFlow from '../../components/ReportDownloadFlow';
import downloadStyles from "../../components/ReportDownload.module.css";
import ListPagination, { type ListPageSize } from '../../components/ListPagination';

import FilterFlow, { FilterQuestion } from '../../components/FilterFlow';

import { useSearchParams } from 'next/navigation';

import { openCanonicalReportUrl } from '../../lib/report-open';

import pickerStyles from '../../components/AssetPicker.module.css';
import AssetSerialNumber from '../../components/AssetSerialNumber';

import DocumentFileLink from '../../components/DocumentFileLink';

import AssetQrDialog from '../../components/AssetQrDialog';

import DropdownOverlay from '../../components/DropdownOverlay';
import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type SVGProps } from 'react';
import AppHeader from '../../components/AppHeader';
import CaptureRequestStatusList, { type CaptureRequestStatusItem } from '../../components/CaptureRequestStatusList';
import styles from './page.module.css';
import tone from '../../components/AssetChoiceTone.module.css';
import detailLayout from '../../components/CostDetailIcon.module.css';
import costStyles from '../my-invoices/page.module.css';
import { appRealmForPath } from '../../lib/app-realm';
import choiceStyles from '../maintenance/page.module.css';
import maintenanceDialog from '../../components/MaintenanceDialog.module.css';
import { useLeadDialog } from '../../components/leads/useLeadDialog';
import CaptureChoiceModal from '../../components/CaptureChoiceModal';
import accountStyles from '../account/page.module.css';
import { RecordingWizard } from './recording-wizard';
import { StorageFieldIcon, FuelSlipDetailIcon } from './recording-icons';
import wizardStyles from '../../components/AimWizardModal.module.css';
import { fuelSlipDecimalToInput, updateFuelPurchase, type FuelPurchaseField, parseFuelSlipDecimal } from '../../lib/fuel-slip-number';
import FuelBatch from './FuelBatch';
import choiceTone from '../../components/AssetChoiceTone.module.css';
import ScopeChoice from '../../components/ScopeChoice';
import reportFlow from '../../components/ReportDownloadFlow.module.css';
import StorageMovements, { StorageHistory, type StorageReportScope } from './StorageMovements';
import { ManageFuelStorageChoiceModal, MissingFuelEntryModal, ReconcileFuelBalanceModal, type MissingFuelLedgerPayload } from './missing-fuel-entry-modal';

import { FuelLevelFields, RecordingContext, RecordingProgress } from './recording-fields';
import { formatFuelSlipDate, levelErrors, fuelPercent } from '../../lib/fuel-recording';

type FuelStorageStatus = 'active' | 'archived';
type ModalMode = 'pick-history' | 'pick-report' | 'storage-delivery' | 'add-fuel-choice' | 'asset-storage-choice' | 'create-storage' | 'edit-storage' | 'manage-storage-choice' | 'fuel-batch' | 'slip-batch' | 'missing-entry' | 'reconcile-balance' | 'pin' | 'report' | 'qr' | 'fuel-slip' | 'fuel-slip-menu' | 'fuel-slip-manager' | 'exclusions' | null;
type FuelSlipFlowStep = 'source-choice' | 'target-manual' | 'target-automatic' | 'manual-form' | 'upload' | 'review' | null;
type FuelSlipFormPage = 'details' | 'levels' | 'extra' | 'activity' | 'payment' | 'context' | 'attachment' | 'confirm';

function getFuelSlipFormPages(): FuelSlipFormPage[] {
  return ['details', 'levels', 'extra', 'activity', 'payment', 'context', 'attachment', 'confirm'];
}

const FUEL_SLIP_PAGE_COPY: Record<FuelSlipFormPage, { title: string; question?: string }> = {
  details: { title: 'Fuel purchase', question: 'What are the fuel purchase details?' },
  levels: { title: 'Fuel levels', question: 'What were the fuel levels before and after filling?' },
  extra: { title: 'Usage and operator', question: 'Who filled up and what was the reading?' },
  activity: { title: 'Activity', question: 'What was the fuel used for?' },
  payment: { title: 'Payment details · Optional', question: 'Add slip or payment details?' },
  context: { title: 'Location and notes', question: 'Where was the fuel used?' },
  attachment: { title: 'Supporting slip · Optional', question: 'Would you like to attach a fuel slip?' },
  confirm: { title: 'Purchase summary' },
};
type ReportFormat = 'pdf' | 'xlsx';
type FuelSlipManagerFilterKey = 'target' | 'capture' | 'year' | 'month';
type FuelSlipCaptureFilter = 'all' | 'manual' | 'automatic' | 'needs_review';

type FuelLedgerStorage = {
  id: string;
  name: string;
  fuelType: string;
  capacityLitres: number | null;
  currentLitres: number;
  stockPercent: number | null;
  reorderLevelLitres: number | null;
  locationLabel: string;
  notes: string;
  dipstickNote: string;
  dipstickNoteUpdatedAtIso: string | null;
  status: FuelStorageStatus;
  publicFuelStorageCode: string;
  pinEnabled: boolean;
  hasPin: boolean;
  pinUpdatedAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
  balanceVerificationStatus?: 'verified' | 'needs_check';
  balanceNeedsChecking?: boolean;
  balanceCheckReason?: string;
  balanceCheckSourceEventId?: string;
  balanceCheckMarkedAtIso?: string | null;
};

type FuelLedgerEvent = {
  operatorName?: string;
  activityText?: string;
  workAreaText?: string;
  id: string;
  storageId: string;
  storageName: string;
  eventType: string;
  sourceType?: string;
  sourceLabel?: string;
  fuelSlipId?: string;
  totalAmount?: number | null;
  documentFileUrl?: string;
  paymentMethod?: string;
  cardNumberMasked?: string;
  litres: number;
  createdAtIso: string;
};

type FuelLedgerAsset = {
  detailLine: string;
  id: string;
  title: string;
  kind: string;
  assetTypeLabel: string;
  brandName: string;
  modelName: string;
  serialNumber: string;
  plateLabel: string;
  publicAssetCode: string;
  hours: number | null;
  fuelPercent: number | null;
  yearModel?: number | null;
  condition?: string;
  selectedMethod?: string;
  currentValue?: number | null;
  canReceiveFuel: boolean;
  isActive?: boolean;
  disposed?: boolean;
  disposalDay?: string;
  usageMetric: 'hours' | 'km' | 'both' | 'percentage' | 'none';
  lifeWorkedPercent: number | null;
  workUseExcluded: boolean;
  workUseExclusionReason: string;
};

type FuelSlipRecord = {
  assetUsageMetric?: FuelLedgerAsset['usageMetric'];
  id: string;
  sourceType: 'fuel_slip';
  sourceLabel: 'Fuel Slip';
  targetType: 'asset' | 'storage_tank';
  assetId: string;
  assetTitle: string;
  storageId: string;
  storageName: string;
  fuelStorageEventId: string;
  assetInvoiceId: string;
  invoiceDocumentId: string;
  uploadId: string;
  documentFileUrl: string;
  originalFilename: string;
  contentType: string;
  byteSize: number | null;
  supplierName: string;
  supplierVatNumber: string;
  slipNumber: string;
  transactionNumber: string;
  documentDate: string;
  documentTime: string;
  fuelType: string;
  litres: number | null;
  pricePerLitre: number | null;
  totalAmount: number | null;
  vatAmount: number | null;
  vatIncluded: boolean | null;
  vatRate: number | null;
  paymentMethod: string;
  cardType: string;
  cardNumberMasked: string;
  cardLast4: string;
  merchantNumber: string;
  terminalNumber: string;
  siteNumber: string;
  usageNotApplicable?: boolean;
  operatorNotApplicable?: boolean;
  odometerReading: number | null;
  hourMeterReading: number | null;
  operatorName: string;
  activityText: string;
  workAreaText: string;
  note: string;
  assetFuelPercentBefore: number | null;
  assetFuelPercentAfter: number | null;
  extractionStatus: 'manual' | 'extracted' | 'needs_review';
  ocrConfidence: number | null;
  reviewRequired: boolean;
  rawExtractedText: string;
  extractionWarnings: string[];
  workUseExcluded: boolean;
  workUseExclusionReason: string;
  recordStatus: 'active' | 'voided';
  voidedAtIso: string | null;
  voidedByName: string;
  voidReason: string;
  createdAtIso: string;
  updatedAtIso: string;
};

type FuelLedgerSummary = {
  totalStorageUnits: number;
  totalCapacityLitres: number;
  currentLitres: number;
  currentStockPercent: number | null;
  lowStorageCount: number;
  issuedLitres30Days: number;
  filledLitres30Days: number;
  activeAssetsCount: number;
};

type FuelLedgerResponse = {
  workChoices?: import('../../lib/fuel-work-choice-options').FuelWorkChoice[];
  ok: boolean;
  storages?: FuelLedgerStorage[];
  recentEvents?: FuelLedgerEvent[];
  recentFuelSlips?: FuelSlipRecord[];
  fuelSlip?: FuelSlipRecord;
  assets?: FuelLedgerAsset[];
  summary?: FuelLedgerSummary;
  error?: string;
  field?: string;
  pendingReview?: boolean;
  message?: string;
};

type FuelLedgerAuditEvent = {
  id: string;
  action: string;
  actorName: string;
  actorEmail: string;
  reason: string;
  createdAtIso: string;
};

type StorageDraft = {
  name: string;
  fuelType: string;
  capacityLitres: string;
  currentLitres: string;
  reorderLevelLitres: string;
  locationLabel: string;
  notes: string;
  pin: string;
};

type FuelSlipDraft = {
  id: string;
  pendingAttachment?: boolean;
  mode: 'manual' | 'automatic';
  targetKey: string;
  uploadId: string;
  documentFileUrl: string;
  originalFilename: string;
  contentType: string;
  byteSize: number | null;
  supplierName: string;
  supplierVatNumber: string;
  slipNumber: string;
  transactionNumber: string;
  documentDate: string;
  documentTime: string;
  fuelType: string;
  litres: string;
  calculatedField?: FuelPurchaseField;
  pricePerLitre: string;
  totalAmount: string;
  vatAmount: string;
  vatIncluded: string;
  vatRate: string;
  paymentMethod: string;
  cardType: string;
  cardNumberMasked: string;
  cardLast4: string;
  merchantNumber: string;
  terminalNumber: string;
  siteNumber: string;
  usageNotApplicable: boolean;
  operatorNotApplicable: boolean;
  odometerReading: string;
  hourMeterReading: string;
  operatorName: string;
  activityText: string;
  workAreaText: string;
  note: string;
  assetFuelPercentBefore: string;
  assetFuelPercentAfter: string;
  extractionStatus: 'manual' | 'extracted' | 'needs_review';
  ocrConfidence: number | null;
  reviewRequired: boolean;
  rawExtractedText: string;
  extractionWarnings: string[];
};

type FuelSlipMissingFieldKey =
  | 'supplierName'
  | 'assetFuelPercentBefore'
  | 'assetFuelPercentAfter'
  | 'documentDate'
  | 'fuelType'
  | 'litres'
  | 'totalAmount'
  | 'odometerReading'
  | 'hourMeterReading'
  | 'operatorName'
  | 'activityText'
  | 'workAreaText';

type FuelSlipValidationTargetType = 'asset' | null;
type FuelSlipValidationUsageMetric = FuelLedgerAsset['usageMetric'] | null;

type FuelSlipExtractionDraft = {
  supplierName?: string;
  supplierVatNumber?: string;
  slipNumber?: string;
  transactionNumber?: string;
  documentDate?: string;
  documentTime?: string;
  fuelType?: string;
  litres?: number | null;
  pricePerLitre?: number | null;
  totalAmount?: number | null;
  vatAmount?: number | null;
  vatIncluded?: boolean | null;
  vatRate?: number | null;
  paymentMethod?: string;
  cardType?: string;
  cardNumberMasked?: string;
  cardLast4?: string;
  merchantNumber?: string;
  terminalNumber?: string;
  siteNumber?: string;
  extractionStatus?: 'manual' | 'extracted' | 'needs_review';
  ocrConfidence?: number | null;
  reviewRequired?: boolean;
};

type FuelSlipExtractResponse = {
  ok: boolean;
  upload?: {
    uploadId: string;
    documentFileUrl: string;
    originalFilename: string;
    contentType: string;
    byteSize: number | null;
  };
  extraction?: {
    draft: FuelSlipExtractionDraft;
    rawText: string;
    warnings: string[];
  };
  error?: string;
  pendingReview?: boolean;
  message?: string;
};

type FuelCaptureRequestResponse = {
  ok: boolean;
  request?: CaptureRequestStatusItem;
  requests?: CaptureRequestStatusItem[];
  message?: string;
  error?: string;
};

type Notice = {
  tone: 'success' | 'error';
  message: string;
};

type ReportSelectOption = {
  value: string;
  label: string;
};

type FuelSlipManagerFilterState = {
  targetKey: string;
  capture: FuelSlipCaptureFilter;
  year: string;
  month: string;
};

type ReportSelectProps = {
  label: string;
  value: string;
  options: ReportSelectOption[];
  isOpen: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
};

type FuelSlipFilterDropdownProps = {
  label: string;
  dropdownKey: FuelSlipManagerFilterKey;
  value: string;
  options: ReportSelectOption[];
  openDropdown: FuelSlipManagerFilterKey | null;
  disabled?: boolean;
  searchable?: boolean;
  searchValue?: string;
  searchPlaceholder?: string;
  noMatchesLabel?: string;
  onOpenChange: (key: FuelSlipManagerFilterKey | null) => void;
  onChange: (value: string) => void;
  onSearchChange?: (value: string) => void;
};

type StorageFuelTypeSelectProps = {
  value: string;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
};

const FUEL_TYPE_OPTIONS: ReportSelectOption[] = [
  { value: 'diesel', label: 'Diesel' },
  { value: 'petrol', label: 'Petrol' },
  { value: 'adblue', label: 'AdBlue' },
  { value: 'paraffin', label: 'Paraffin' },
];

const FUEL_SLIP_TYPE_OPTIONS = [
  'Diesel', 'Petrol', 'Paraffin', 'AdBlue',
];

const emptyStorageDraft: StorageDraft = {
  name: '',
  fuelType: 'diesel',
  capacityLitres: '',
  currentLitres: '',
  reorderLevelLitres: '',
  locationLabel: '',
  notes: '',
  pin: '',
};

const emptyFuelSlipDraft: FuelSlipDraft = {
  id: '',
  mode: 'manual',
  targetKey: '',
  uploadId: '',
  documentFileUrl: '',
  originalFilename: '',
  contentType: '',
  byteSize: null,
  supplierName: '',
  supplierVatNumber: '',
  slipNumber: '',
  transactionNumber: '',
  documentDate: '',
  documentTime: '',
  fuelType: '',
  litres: '',
  pricePerLitre: '',
  totalAmount: '',
  vatAmount: '',
  vatIncluded: '',
  vatRate: '',
  paymentMethod: '',
  cardType: '',
  cardNumberMasked: '',
  cardLast4: '',
  merchantNumber: '',
  terminalNumber: '',
  siteNumber: '',
  usageNotApplicable: false,
  operatorNotApplicable: false,
  odometerReading: '',
  hourMeterReading: '',
  operatorName: '',
  activityText: '',
  workAreaText: '',
  note: '',
  assetFuelPercentBefore: '',
  assetFuelPercentAfter: '',
  extractionStatus: 'manual',
  ocrConfidence: null,
  reviewRequired: false,
  rawExtractedText: '',
  extractionWarnings: [],
};

const MONTH_LABELS = [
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

const REPORT_SOURCE_ALL_STORAGE_UNITS = 'all_storage_units';

const DEFAULT_FUEL_SLIP_MANAGER_FILTERS: FuelSlipManagerFilterState = {
  targetKey: 'all',
  capture: 'all',
  year: 'all',
  month: 'all',
};

function normalizeFuelSlipWarningText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function isGenericFuelSlipCompletionWarning(value: unknown): boolean {
  const normalized = normalizeFuelSlipWarningText(value).toLowerCase();

  if (!normalized) return false;
  if (normalized.startsWith('fuel slip saved as not completed')) return true;
  if (normalized.startsWith('fuel slip saved for review')) return true;
  if (normalized === 'complete the missing fuel slip fields before posting fuel usage.') return true;
  if (normalized.includes('before it can post to the fuel ledger')) return true;
  if (normalized.includes('enter the required odometer or hour-meter reading before posting fuel usage')) return true;

  return false;
}

function getVisibleFuelSlipExtractionWarnings(warnings: unknown): string[] {
  if (!Array.isArray(warnings)) return [];

  return warnings
    .map((warning) => normalizeFuelSlipWarningText(warning))
    .filter((warning) => warning && !isGenericFuelSlipCompletionWarning(warning))
    .slice(0, 12);
}

function fuelSlipTargetTypeFromKey(targetKey: string): FuelSlipValidationTargetType {
  const [targetType] = targetKey.split(':');
  if (targetType === 'asset') return targetType;
  return null;
}

function hasFuelSlipPositiveNumber(value: string, decimals: number): boolean {
  const parsed = parseFuelSlipDecimal(value, decimals);
  return parsed !== null && parsed > 0;
}

function hasFuelSlipNonNegativeNumber(value: string, decimals: number): boolean {
  const parsed = parseFuelSlipDecimal(value, decimals);
  return parsed !== null && parsed >= 0;
}

function getFuelSlipMissingFields(
  draft: FuelSlipDraft,
  targetType: FuelSlipValidationTargetType,
  usageMetric: FuelSlipValidationUsageMetric,
  assetResolved: boolean,
): FuelSlipMissingFieldKey[] {
  const missing: FuelSlipMissingFieldKey[] = [];

  if (!draft.supplierName.trim()) missing.push('supplierName');
  if (!draft.documentDate.trim()) missing.push('documentDate');
  if (!draft.fuelType.trim()) missing.push('fuelType');
  if (!hasFuelSlipPositiveNumber(draft.litres, 3)) missing.push('litres');
  if (!hasFuelSlipNonNegativeNumber(draft.totalAmount, 2)) missing.push('totalAmount');

  if (targetType === 'asset') {
    missing.push(...Object.keys(levelErrors(draft)) as FuelSlipMissingFieldKey[]);
    const effectiveUsageMetric: FuelSlipValidationUsageMetric = draft.usageNotApplicable || !assetResolved ? 'none' : usageMetric;

    if (effectiveUsageMetric === 'km') {
      if (!hasFuelSlipNonNegativeNumber(draft.odometerReading, 2)) missing.push('odometerReading');
    } else if (effectiveUsageMetric === 'hours') {
      if (!hasFuelSlipNonNegativeNumber(draft.hourMeterReading, 2)) missing.push('hourMeterReading');
    } else if (effectiveUsageMetric === 'both') {
      const hasOdometer = hasFuelSlipNonNegativeNumber(draft.odometerReading, 2);
      const hasHours = hasFuelSlipNonNegativeNumber(draft.hourMeterReading, 2);

      if (!hasOdometer && !hasHours) {
        missing.push('odometerReading');
      }
    }

    if (!draft.operatorNotApplicable && !draft.operatorName.trim()) missing.push('operatorName');
    if (!draft.activityText.trim()) missing.push('activityText');
    if (!draft.workAreaText.trim()) missing.push('workAreaText');
  }

  return missing;
}

function getFuelSlipMissingFieldPage(field: FuelSlipMissingFieldKey): FuelSlipFormPage {
  if (field === 'assetFuelPercentBefore' || field === 'assetFuelPercentAfter') return 'levels';
  return field === 'supplierName' || field === 'documentDate' || field === 'fuelType' || field === 'litres' || field === 'totalAmount'
    ? 'details'
    : field === 'activityText' ? 'activity' : field === 'workAreaText' ? 'context' : 'extra';
}

function IconBase(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />;
}

const adjustmentReasons = ['Physical dip reading', 'Meter correction', 'Recording error', 'Spillage or loss', 'Other'] as const;
type TankAdjustment = {
  reading: string;
  reason: typeof adjustmentReasons[number] | '';
  explanation?: string;
  fromDetails?: boolean;
  stage?: 'reading' | 'reason' | 'person' | 'review';
  person?: string;
  measuredAt?: string;
};

function tankFieldErrors(draft: StorageDraft, creating: boolean, secondStep: boolean, correction: TankAdjustment | null, confirmPin: string): FuelErrors {
  const errors: FuelErrors = {};
  const validLitres = (value: string) => /^\d+(\.\d{1,3})?$/.test(value) && Number.isFinite(Number(value));
  const litresMessage = 'Enter litres with up to three decimal places.';
  if (!secondStep) {
    if (draft.name.trim().length < 2) errors.name = 'Enter a tank name with at least two characters.';
    if (draft.capacityLitres && !validLitres(draft.capacityLitres)) errors.capacityLitres = litresMessage;
    if (draft.reorderLevelLitres && !validLitres(draft.reorderLevelLitres)) errors.reorderLevelLitres = litresMessage;
    else if (draft.capacityLitres && Number(draft.reorderLevelLitres) > Number(draft.capacityLitres)) {
      errors.reorderLevelLitres = 'The reorder level cannot exceed the tank capacity.';
    }
    return errors;
  }
  const reading = correction ? correction.reading : draft.currentLitres;
  if (correction && !reading) errors.reading = 'Enter the new stock level in litres.';
  else if (reading && !validLitres(reading)) errors.reading = litresMessage;
  else if (draft.capacityLitres && Number(reading) > Number(draft.capacityLitres)) {
    errors.reading = creating || correction ? 'Stock cannot exceed the tank capacity.' : 'Adjust stock or go back and increase the tank capacity.';
  }
  if (creating) {
    if (!/^\d{4,8}$/.test(draft.pin)) errors.pin = 'Enter a PIN of 4 to 8 digits.';
    if (!confirmPin) errors.confirmPin = 'Repeat the QR PIN.';
    else if (draft.pin !== confirmPin) errors.confirmPin = 'The QR PINs do not match.';
  }
  if (correction && !correction.reason) errors.reason = 'Choose a reason for the adjustment.';
  if (correction?.reason === 'Other' && !correction.explanation?.trim()) errors.explanation = 'Explain the stock adjustment.';
  return errors;
}

function formatTankNumber(value: number) {
  return value.toLocaleString('en-US', { maximumFractionDigits: 3 }).replace(/,/g, ' ');
}

function tankLitres(value: number | null) {
  return value !== null && Number.isFinite(value) ? formatTankNumber(value) + ' L' : '—';
}

function LitresField({ guide, field, value, onChange, icon, required, placeholder = 'Enter litres' }: {
  value: string;
  onChange: (value: string) => void;
  guide: FuelGuide;
  field: 'capacityLitres' | 'reorderLevelLitres' | 'reading';
  icon?: 'capacity' | 'reorder' | 'fuel';
  placeholder?: string;
  required?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const display = !editing && /^\d+(\.\d{1,3})?$/.test(value)
    ? formatTankNumber(Number(value))
    : value;
  return (
    <>
      <span className={styles.storageInput}>
        {icon && <StorageFieldIcon kind={icon} />}
        <input inputMode="decimal" {...guide.field(field)} value={display} required={required} pattern="[0-9 ]+([.,][0-9]{1,3})?"
          title="Enter litres with up to three decimal places" placeholder={placeholder}
          onFocus={event => event.target.select()} onBlur={() => setEditing(false)}
          onChange={event => { setEditing(true); onChange(event.target.value.replace(/\s/g, '').replace(',', '.')); }} />
        <span className={styles.litreSuffix}>L</span>
      </span>
      {guide.hint(field)}
    </>
  );
}

function TankPinField({ guide, field, label, value, onChange, hint }: {
  guide: FuelGuide;
  field: 'pin' | 'confirmPin';
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const control = guide.field(field);
  return (
    <div className={styles.tankPinField}>
      <label htmlFor={id}>{label}</label>
      <span className={styles.storageInput}>
        <StorageFieldIcon kind="pin" />
        <input id={id} type={visible ? 'text' : 'password'} autoComplete="new-password" inputMode="numeric"
          required pattern="[0-9]{4,8}" title="Use 4 to 8 digits" value={value}
          {...control} aria-describedby={control['aria-describedby'] ?? (hint ? id + '-hint' : undefined)} onChange={event => onChange(event.target.value)} />
        <button type="button" className={styles.tankPinToggle} aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
          onClick={() => setVisible(!visible)}>
          <IconBase width="20" height="20" aria-hidden="true">
            <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3l18 18" />}
          </IconBase>
        </button>
      </span>
      {guide.hint(field) ?? (hint && <small id={id + '-hint'}>{hint}</small>)}
    </div>
  );
}

function OpeningGauge({ draft }: { draft: StorageDraft }) {
  const capacity = Number(draft.capacityLitres);
  const level = Number(draft.currentLitres);
  const valid = capacity > 0 && Number.isFinite(level) && level >= 0;
  const percent = valid ? Math.round(level / capacity * 100) : 0;
  return (
    <div className={styles.openingGauge} aria-live="polite">
      <div className={styles.tankRow}>
        <strong>{draft.capacityLitres ? tankLitres(capacity) + ' capacity' : 'Capacity not set'}</strong>
        {valid && <strong>{level > capacity ? 'Above capacity' : percent + '% full'}</strong>}
      </div>
      {valid && <div className={styles.tankGauge} aria-hidden="true"><span style={{ width: Math.min(percent, 100) + '%' }} /></div>}
    </div>
  );
}

function stockDifference(draft: StorageDraft, reading: string) {
  const delta = Math.round((Number(reading) - Number(draft.currentLitres)) * 1000) / 1000;
  return reading && Number.isFinite(delta)
    ? (delta > 0 ? '+' : delta < 0 ? '−' : '') + tankLitres(Math.abs(delta)) : '—';
}

function adjustmentErrors(draft: StorageDraft, correction: TankAdjustment): FuelErrors {
  const errors = tankFieldErrors(draft, false, true, correction, '');
  if (!errors.reading && Number(correction.reading) === Number(draft.currentLitres)) {
    errors.reading = 'Enter a level different from the current stock.';
  }
  if (!correction.person?.trim()) errors.person = 'Enter the name of the person responsible.';
  switch (correction.stage) {
    case 'reason': return { reason: errors.reason, explanation: errors.explanation };
    case 'person': return { person: errors.person };
    case 'review': return errors;
    default: return { reading: errors.reading };
  }
}

function adjustmentTime(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

const reasonIcons = {
  'Physical dip reading': <path d="M10 15V2h5v13M10 5h2.5M10 8h1.5M10 11h2.5M2 16q5-3 10 0t10 0M2 21q5-3 10 0t10 0" />,
  'Meter correction': <><path d="M5 19H3a10 10 0 1 1 18 0h-2M12 5v2M5 8l1.5 1.5M3 14h2m14 0h2M13.5 15.5 19 10"/><circle cx="12" cy="17" r="2"/></>,
  'Recording error': <path d="M9 22H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9l5 5v3M13 2v6h5M6 11h7m-7 4h4m2 3 7-7 3 3-7 7-4 1zM17 13l3 3" />,
  'Spillage or loss': <path d="M2 16 8 4q.5-1 2-1h5l1 3h3l3 3-2 2-2-2h-2l-6 12zM9 4l1 3h3l1-3M20 14q-5 7 0 7t0-7Z" />,
  Other: <><circle cx="12" cy="12" r="10"/><path strokeWidth="3" d="M7 12h.01M12 12h.01M17 12h.01"/></>,
};

function TankLevels({ guide, draft, adjustment, onAdjustment }: {
  guide: FuelGuide;
  draft: StorageDraft;
  adjustment: TankAdjustment | null;
  onAdjustment: (next: TankAdjustment) => void;
}) {
  const current = Number(draft.currentLitres);
  const capacity = draft.capacityLitres ? Number(draft.capacityLitres) : null;
  const percent = capacity && capacity > 0 ? Math.round(current / capacity * 100) : null;
  if (adjustment?.stage === 'reason') {
    return (
      <section className={styles.tankLevels}>
        <fieldset className={styles.adjustReasons}>
          <legend>Why are you adjusting the stock?</legend>
          <div {...guide.field('reason', '', { choice: true })} role="radiogroup" aria-label="Reason for adjustment">
            {adjustmentReasons.map(reason => (
              <label key={reason} data-reason={reason}>
                <input type="radio" name="adjustmentReason" required checked={adjustment.reason === reason}
                  value={reason} onChange={() => onAdjustment({ ...adjustment, reason })} />
                <span><IconBase strokeWidth="1.7">{reasonIcons[reason]}</IconBase>{reason}</span>
              </label>
            ))}
          </div>
          {guide.hint('reason')}
        </fieldset>
        <label className={styles.adjustExplanation}>Notes{adjustment.reason === 'Other' ? ' (required)' : ' (optional)'}
          <input {...guide.field('explanation')} required={adjustment.reason === 'Other'} maxLength={200} placeholder="Add a note" value={adjustment.explanation ?? ''}
            onChange={event => onAdjustment({ ...adjustment, explanation: event.target.value })} />
          {guide.hint('explanation')}
        </label>
      </section>
    );
  }
  if (adjustment?.stage === 'person') {
    return (
      <section className={styles.tankLevels}>
        <h3>Who made the adjustment?</h3>
        <div className={styles.adjustFields}>
          <label>Person responsible
            <span className={styles.storageInput}>
              <IconBase className={styles.storageFieldIcon}><circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></IconBase>
              <input {...guide.field('person')} autoComplete="off" required maxLength={120} placeholder="Enter full name"
                value={adjustment.person ?? ''} onChange={event => onAdjustment({ ...adjustment, person: event.target.value })} />
            </span>
            {guide.hint('person')}
          </label>
          <div>Date and time
            <time className={styles.tankDelta} dateTime={adjustment.measuredAt}>
              <IconBase><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></IconBase>
              {adjustmentTime(adjustment.measuredAt)}
            </time>
          </div>
        </div>
      </section>
    );
  }
  if (adjustment?.stage === 'review') {
    return (
      <section className={styles.tankLevels}>
        <dl className={styles.stockTotals}>
          <div><dt>Current stock</dt><dd>{tankLitres(current)}</dd></div>
          <div><dt>Adjustment</dt><dd data-direction={Number(adjustment.reading) < current ? 'decrease' : Number(adjustment.reading) > current ? 'increase' : undefined}>
            {stockDifference(draft, adjustment.reading)}
          </dd></div>
          <div><dt>New stock</dt><dd>{tankLitres(Number(adjustment.reading))}</dd></div>
        </dl>
        <dl className={styles.stockDetails}>
          <div><dt>Reason</dt><dd>{adjustment.reason}</dd></div>
          <div><dt>Person responsible</dt><dd>{adjustment.person?.trim()}</dd></div>
          <div><dt>Date and time</dt><dd>{adjustmentTime(adjustment.measuredAt)}</dd></div>
          {adjustment.explanation?.trim() && <div className={styles.stockNote}><dt>Notes</dt><dd>{adjustment.explanation.trim()}</dd></div>}
        </dl>
      </section>
    );
  }
  return (
    <section className={styles.tankLevels} aria-label="Fuel levels">
      <div className={styles.tankRow}>
        <span><strong>{tankLitres(current)} available</strong>{capacity !== null && ' of ' + tankLitres(capacity)}</span>
        {percent !== null && <strong>{percent}% full</strong>}
      </div>
      {percent !== null && <div className={styles.tankGauge} aria-hidden="true"><span style={{ width: Math.min(percent, 100) + '%' }} /></div>}
      {adjustment ? (
        <>
          <div className={styles.adjustFields}>
            <label>New stock level
              <LitresField guide={guide} field="reading" required icon="fuel" value={adjustment.reading} onChange={reading => onAdjustment({ ...adjustment, reading })} />
            </label>
            <div>Stock adjustment
              <output aria-label="Stock adjustment" className={styles.tankDelta}>
                {stockDifference(draft, adjustment.reading)}
              </output>
            </div>
          </div>
        </>
      ) : (
        <div className={styles.tankRow}>
          <button type="button" {...guide.field('reading', styles.adjustStock)} onClick={() => onAdjustment({ reading: '', reason: '', fromDetails: true })}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4" /></svg>
            Adjust stock
          </button>
          {guide.hint('reading')}
        </div>
      )}
    </section>
  );
}

function TankPicker({ tanks, downloading, choose, close, lastTank }: {
  lastTank?: string;
  tanks: FuelLedgerStorage[];
  downloading: boolean;
  choose: (tank: FuelLedgerStorage | null) => void;
  close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState('');
  const flow = useAssetFlowTransition(250);
  const [specific, setSpecific] = useState(false);
  const scope = downloading && !specific;
  const search = useRef<HTMLInputElement>(null);
  const Title = scope ? 'h2' : 'h3';
  const list = useRef<HTMLDivElement>(null);
  const visible = tanks.filter(tank => matchesSearch(tank, query));
  useEffect(() => {
    const trigger = document.activeElement;
    return () => { if (trigger instanceof HTMLElement) trigger.focus({preventScroll:true}); };
  }, []);

  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query]);
  useEffect(() => {
    (scope ? heading : search).current?.focus({preventScroll:true});
  }, [scope]);
  return <div className={scope ? `${reportFlow.overlay} ${downloadStyles.backdrop}` : registerPicker.overlay}
    data-website-overlay data-page-scroll-lock data-account-asset-modal={!scope || undefined}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    {!scope && <div className={registerPicker.backdrop} onClick={close}/>}
    <div className={scope ? `${reportFlow.surface} ${downloadStyles.dialog}`
      : [registerStyles.modalCard, registerStyles.changeRegisterModal, registerStyles.assetEntryModal, accountStyles.modalTheme, registerPicker.addRegisterBody].join(' ')}
      style={{position: 'relative'}} data-download-dialog={scope || undefined} data-scope-kind={scope ? 'fuelStorage' : undefined}
      role="dialog" aria-modal="true" aria-labelledby="tank-picker-title" aria-describedby="tank-picker-question"
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); close(); }
        if (event.key !== 'Tab') return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('button,input');
        const last = controls[controls.length - 1];
        if (event.shiftKey && (event.target === controls[0] || event.target === heading.current)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault(); controls[0].focus();
        }
      }}>
      {flow.feedback}
      <header data-download-header={scope || undefined} className={scope ? undefined : registerStyles.modalHeader+' '+registerStyles.changeRegisterModalHeader}>
        <div className={scope ? undefined : registerStyles.modalHeaderText}>
          <Title id="tank-picker-title" ref={heading} tabIndex={-1}>{scope ? 'Download Fuel Storage Report' : 'Choose Storage Tank'}</Title>
          <p id="tank-picker-question">{scope ? 'Which storage units should the report include?'
            : downloading ? 'Select a tank for your fuel storage report.' : "Which tank’s fuel history would you like to view?"}</p>
        </div>
        <button type="button" className={scope ? undefined : accountStyles.modalCloseButton+' '+accountStyles.passwordModalCloseButton} onClick={close} aria-label="Close tank selection" data-modal-close="true"><span aria-hidden="true">×</span></button>
      </header>
      {scope ? <>
        <div className={reportFlow.body} data-download-body="true">
          <WholeRowGrid data-download-grid="true">
            <ScopeChoice colour="green" label="All storage units" description="One combined report for all tanks."
              icon={<IconBase><rect x="8" y="8" width="13" height="14" rx="1.5"/><path d="M16 8V2H3v14h5M12 12h5m-5 3h5m-5 3h5"/></IconBase>}
              onClick={() => choose(null)}/>
            <ScopeChoice colour="blue" icon={<StorageViewIcon/>} label="Specific storage unit"
              description="Choose one tank for your report." onClick={() => flow.start(heading.current, 'Specific storage unit', () => setSpecific(true))}/>
          </WholeRowGrid>
        </div>
        <footer data-download-footer="true"><button type="button" onClick={close}>Cancel</button></footer>
      </> : <>
        <div className={registerStyles.changeRegisterToolbar}>
          <label className={registerStyles.changeRegisterSearchWrap} style={{gridColumn:'1 / -1'}}>
            <SearchIcon className={registerStyles.changeRegisterSearchIcon}/>
            <input ref={search} type="search" aria-label="Search storage tanks"
              placeholder="Search by tank name, fuel type or location..." value={query} onChange={event => setQuery(event.target.value)}/>
          </label>
        </div>
        <div ref={list} className={registerStyles.changeRegisterList+' '+registerPicker.registerRows} role="group" aria-label="Available storage tanks">
          {visible.map(tank => <RegisterPickerRow key={tank.id} disabled={false} selected={lastTank===tank.id}
            option={{value:tank.id, label:tank.name, icon:'tank', detailLabel:'Available', detailValue:formatLitres(tank.currentLitres),
              description:[formatFuelType(tank.fuelType), tank.locationLabel].filter(Boolean).join(' · ')}}
            onSelect={() => downloading ? choose(tank) : flow.start(search.current, tank.name, () => choose(tank))}/>)}
          {!visible.length && <p role="status" className={registerStyles.changeRegisterEmptyState}>No matching storage tanks.</p>}
        </div>
        {downloading && <footer className={registerPicker.footer}>
          <div className={registerPicker.actions}><button type="button" onClick={() => {
            setQuery('');
            setSpecific(false);
          }}>Back</button></div>
        </footer>}
      </>}
    </div>
  </div>;
}

function StorageViewIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></IconBase>;
}

function SlipManageIcon() {
  return <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" /><circle cx="12" cy="12" r="3" /></svg>;
}
function AssetPillIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="7" width="16" height="13" rx="3" /><path d="M9 7V4h6v3M9 12h6" /></svg>;
}

function GearIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 15.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z" />
      <path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.04.04a2.15 2.15 0 1 1-3.04 3.04l-.04-.04a1.8 1.8 0 0 0-1.98-.36 1.8 1.8 0 0 0-1.08 1.65V21.4a2.15 2.15 0 1 1-4.3 0v-.09a1.8 1.8 0 0 0-1.08-1.65 1.8 1.8 0 0 0-1.98.36l-.04.04a2.15 2.15 0 1 1-3.04-3.04l.04-.04A1.8 1.8 0 0 0 4.6 15a1.8 1.8 0 0 0-1.65-1.08h-.1a2.15 2.15 0 1 1 0-4.3h.1A1.8 1.8 0 0 0 4.6 8.54a1.8 1.8 0 0 0-.36-1.98l-.04-.04a2.15 2.15 0 1 1 3.04-3.04l.04.04a1.8 1.8 0 0 0 1.98.36A1.8 1.8 0 0 0 10.34 2.2V2.1a2.15 2.15 0 1 1 4.3 0v.1a1.8 1.8 0 0 0 1.08 1.65 1.8 1.8 0 0 0 1.98-.36l.04-.04a2.15 2.15 0 1 1 3.04 3.04l-.04.04a1.8 1.8 0 0 0-.36 1.98 1.8 1.8 0 0 0 1.65 1.08h.1a2.15 2.15 0 1 1 0 4.3h-.1A1.8 1.8 0 0 0 19.4 15Z" />
    </IconBase>
  );
}

function QrIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M4 4h6v6H4z" />
      <path d="M14 4h6v6h-6z" />
      <path d="M4 14h6v6H4z" />
      <path d="M14 14h2v2h-2z" />
      <path d="M18 14h2v4h-2z" />
      <path d="M14 18h4v2h-4z" />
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

function LockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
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

function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3v11" />
      <path d="m7 9 5 5 5-5" />
      <path d="M5 20h14" />
    </IconBase>
  );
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

function ExclusionIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 18 18 6" />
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

function FuelSlipsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M7 3h10v18l-2-1.2L13 21l-2-1.2L9 21l-2-1.2z" />
      <path d="M10 8h4" />
      <path d="M10 12h4" />
      <path d="M10 16h2" />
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

function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="m6 9 6 6 6-6" />
    </IconBase>
  );
}

function PdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M6 2h8l4 4v16H6z" />
      <path d="M14 2v5h5" />
      <path d="M8 13h1.5a1.5 1.5 0 0 0 0-3H8v6" />
      <path d="M12.5 16v-6h1.2a2.3 2.3 0 0 1 0 6z" />
      <path d="M17 10h3" />
      <path d="M17 13h2" />
      <path d="M17 10v6" />
    </IconBase>
  );
}

function SpreadsheetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M4 4h16v16H4z" />
      <path d="M4 9h16" />
      <path d="M4 14h16" />
      <path d="M9 4v16" />
      <path d="M14 4v16" />
    </IconBase>
  );
}

type ExportGraphicProps = {
  src: string;
  alt: string;
  icon: ReactNode;
};

function ExportGraphic({ src, alt, icon }: ExportGraphicProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return <span className={styles.exportGraphicFallback}>{icon}</span>;
  }

  return <img src={src} alt={alt} className={styles.exportGraphicImage} onError={() => setHasError(true)} />;
}

function ReportSelect({ label, value, options, isOpen, disabled = false, onToggle, onChange }: ReportSelectProps) {
  const selectedOption = options.find((option) => option.value === value) ?? options[0];

  return (
    <div className={`${styles.reportSelectField} ${isOpen ? styles.reportSelectFieldOpen : ''} ${disabled ? styles.reportSelectFieldDisabled : ''}`} data-report-select-root="true">
      <span className={styles.reportSelectLabel}>{label}</span>
      <button type="button" className={styles.reportSelectButton} onClick={onToggle} disabled={disabled} aria-haspopup="listbox" aria-expanded={isOpen}>
        <span>{selectedOption?.label ?? 'Select option'}</span>
        <ChevronDownIcon className={styles.reportSelectChevron} />
      </button>

      {isOpen && !disabled ? (
        <DropdownOverlay className={styles.reportSelectMenu} role="listbox" aria-label={label}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`${styles.reportSelectOption} ${option.value === value ? styles.reportSelectOptionActive : ''}`}
              onClick={() => onChange(option.value)}
              role="option"
              aria-selected={option.value === value}
            >
              {option.label}
            </button>
          ))}
        </DropdownOverlay>
      ) : null}
    </div>
  );
}

function FuelSlipFilterDropdown({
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
}: FuelSlipFilterDropdownProps) {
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
        data-fuel-slip-custom-select-root="true"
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

function FuelSlipTypeSelect({ value, onChange, guide }: { value: string; onChange: (value: string) => void; guide: FuelGuide }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    options.current[Math.max(0, FUEL_SLIP_TYPE_OPTIONS.indexOf(value))]?.focus();
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !document.getElementById(menuId)?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, menuId, value]);

  return <div className={styles.fuelSlipTypeSelect}>
    <button ref={trigger} type="button" {...guide.field('fuelType', styles.fuelSlipTypeTrigger)}
      aria-label="Fuel type" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? menuId : undefined}
      data-fuel-slip-field="fuelType" onClick={() => setOpen(!open)}
      onKeyDown={(event) => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); } }}>
      <StorageFieldIcon kind="fuel" /><span>{value || 'Choose fuel type'}</span><ChevronDownIcon />
    </button>
    {open ? <DropdownOverlay id={menuId} maxHeight={1100} anchorRef={trigger} className={`${styles.storageFuelTypeMenu} ${styles.fuelSlipTypeMenu}`} role="listbox" aria-label="Fuel type"
      onKeyDown={(event) => {
        const index = options.current.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
        else if (event.key === 'Tab') { setOpen(false); trigger.current?.focus(); }
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const last = FUEL_SLIP_TYPE_OPTIONS.length - 1;
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : (index + (event.key === 'ArrowDown' ? 1 : last)) % (last + 1);
          options.current[next]?.focus();
        }
      }}>
      {FUEL_SLIP_TYPE_OPTIONS.map((fuelType, index) => <button key={fuelType} ref={(node) => { options.current[index] = node; }} type="button" role="option" aria-selected={value === fuelType}
        className={`${styles.storageFuelTypeOption} ${value === fuelType ? styles.storageFuelTypeOptionActive : ''}`}
        onClick={() => { onChange(fuelType); setOpen(false); trigger.current?.focus(); }}>
        <span>{fuelType}</span>{value === fuelType ? <span aria-hidden="true">✓</span> : null}
      </button>)}
    </DropdownOverlay> : null}
  </div>;
}

function StorageFuelTypeSelect({ value, isOpen, onToggle, onChange }: StorageFuelTypeSelectProps) {
  const selectedOption = FUEL_TYPE_OPTIONS.find((option) => option.value === value);

  return (
    <div className={`${styles.storageFuelTypeSelect} ${isOpen ? styles.storageFuelTypeSelectOpen : ''}`} data-storage-fuel-select-root="true">
      <button type="button" className={styles.storageFuelTypeButton} onClick={onToggle} aria-haspopup="listbox" aria-expanded={isOpen} aria-label="Select fuel type">
        <StorageFieldIcon kind="fuel" />
        <span>{selectedOption?.label ?? formatFuelType(value)}</span>
        <ChevronDownIcon className={styles.storageFuelTypeChevron} />
      </button>

      {isOpen ? (
        <DropdownOverlay maxHeight={1100} className={styles.storageFuelTypeMenu} role="listbox" aria-label="Fuel type">
          {FUEL_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`${styles.storageFuelTypeOption} ${option.value === value ? styles.storageFuelTypeOptionActive : ''}`}
              onClick={() => onChange(option.value)}
              role="option"
              aria-selected={option.value === value}
            >
              {option.label}
            </button>
          ))}
        </DropdownOverlay>
      ) : null}
    </div>
  );
}

function PlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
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

function ManualFuelSlipIcon(props: SVGProps<SVGSVGElement>) {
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

function AutomaticFuelSlipIcon(props: SVGProps<SVGSVGElement>) {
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

function formatLitres(value: number | null | undefined): string {
  if (value === null || typeof value === 'undefined' || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('en-ZA', { maximumFractionDigits: 3 })} L`;
}

function fuelSlipReading(slip: FuelSlipRecord, metric: FuelSlipRecord['assetUsageMetric']) {
  const km = slip.odometerReading;
  const hours = slip.hourMeterReading;
  const label = km != null && hours != null ? 'Kilometres / hours'
    : km != null ? 'Kilometres' : hours != null ? 'Hours'
    : metric === 'km' ? 'Kilometres' : metric === 'hours' ? 'Hours' : 'Reading';
  const value = slip.usageNotApplicable ? 'N/A' : [
    km != null && `${km.toLocaleString('en-ZA')} km`,
    hours != null && `${hours.toLocaleString('en-ZA')} h`,
  ].filter(Boolean).join(' · ') || 'Not recorded';
  return { label, value };
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || typeof value === 'undefined' || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}

function formatFuelType(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'adblue') return 'AdBlue';
  if (!normalized) return 'Fuel';
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function formatCurrency(value: number | null | undefined): string {
  if (value === null || typeof value === 'undefined' || !Number.isFinite(value)) return '—';
  return `R${value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fuelSlipTargetLabel(slip: FuelSlipRecord, fallback = fuelSlipTargetTypeLabel(slip)): string {
  return slip.assetTitle?.trim() || fallback;
}

function fuelSlipStatusLabel(slip: FuelSlipRecord): string {
  if (slip.reviewRequired || slip.extractionStatus === 'needs_review') return 'Not completed';
  if (slip.extractionStatus === 'extracted') return 'Automatically captured';
  return 'Manual entry';
}

function formatFuelSlipDateTime(value: string | null | undefined): string {
  if (!value) return 'Date not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function fuelSlipRecordedDate(slip: FuelSlipRecord): Date | null {
  if (slip.documentDate) {
    const rawTime = /^\d{2}:\d{2}(?::\d{2})?$/.test(slip.documentTime) ? slip.documentTime : '00:00:00';
    const time = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
    const documentDate = new Date(`${slip.documentDate.slice(0, 10)}T${time}`);

    if (!Number.isNaN(documentDate.getTime())) {
      return documentDate;
    }
  }

  if (slip.createdAtIso) {
    const createdDate = new Date(slip.createdAtIso);
    if (!Number.isNaN(createdDate.getTime())) return createdDate;
  }

  return null;
}

function fuelSlipYearKey(slip: FuelSlipRecord): string {
  const date = fuelSlipRecordedDate(slip);
  return date ? String(date.getFullYear()) : '';
}

function fuelSlipMonthKey(slip: FuelSlipRecord): string {
  const date = fuelSlipRecordedDate(slip);
  return date ? String(date.getMonth() + 1) : '';
}

function fuelSlipTargetKey(slip: FuelSlipRecord): string {
  return slip.assetId ? `asset:${slip.assetId}` : 'asset';
}

function fuelSlipNeedsReview(slip: FuelSlipRecord): boolean {
  return Boolean(slip.reviewRequired || slip.extractionStatus === 'needs_review');
}

function fuelSlipCaptureKey(slip: FuelSlipRecord): FuelSlipCaptureFilter {
  if (fuelSlipNeedsReview(slip)) return 'needs_review';
  if (slip.extractionStatus === 'extracted') return 'automatic';
  return 'manual';
}

function fuelSlipTargetTypeLabel(slip: FuelSlipRecord): string {
  return 'Asset';
}

function buildFuelSlipDraftFromRecord(slip: FuelSlipRecord): FuelSlipDraft {
  const needsReview = fuelSlipNeedsReview(slip);

  return {
    ...emptyFuelSlipDraft,
    id: slip.id,
    mode: slip.extractionStatus === 'manual' ? 'manual' : 'automatic',
    targetKey: fuelSlipTargetKey(slip),
    uploadId: slip.uploadId || '',
    documentFileUrl: slip.documentFileUrl || '',
    originalFilename: slip.originalFilename || '',
    contentType: slip.contentType || '',
    byteSize: slip.byteSize,
    supplierName: slip.supplierName || '',
    supplierVatNumber: slip.supplierVatNumber || '',
    slipNumber: slip.slipNumber || '',
    transactionNumber: slip.transactionNumber || '',
    documentDate: slip.documentDate || '',
    documentTime: slip.documentTime || '',
    fuelType: slip.fuelType || '',
    litres: numberToInput(slip.litres, 3),
    pricePerLitre: numberToInput(slip.pricePerLitre, 4),
    totalAmount: numberToInput(slip.totalAmount, 2),
    vatAmount: numberToInput(slip.vatAmount, 2),
    vatIncluded: slip.vatIncluded === null ? '' : String(slip.vatIncluded),
    vatRate: numberToInput(slip.vatRate, 4),
    paymentMethod: slip.paymentMethod || '',
    cardType: slip.cardType || '',
    cardNumberMasked: slip.cardNumberMasked || '',
    cardLast4: cardLast4FromValue(slip.cardLast4 || slip.cardNumberMasked),
    merchantNumber: slip.merchantNumber || '',
    terminalNumber: slip.terminalNumber || '',
    siteNumber: slip.siteNumber || '',
    usageNotApplicable: slip.usageNotApplicable === true,
    operatorNotApplicable: slip.operatorNotApplicable === true,
    odometerReading: numberToInput(slip.odometerReading, 2),
    hourMeterReading: numberToInput(slip.hourMeterReading, 2),
    operatorName: slip.operatorName || '',
    activityText: slip.activityText || '',
    workAreaText: slip.workAreaText || '',
    note: slip.note || '',
    assetFuelPercentBefore: numberToInput(slip.assetFuelPercentBefore, 0),
    assetFuelPercentAfter: numberToInput(slip.assetFuelPercentAfter, 0),
    extractionStatus: slip.extractionStatus,
    ocrConfidence: slip.ocrConfidence,
    reviewRequired: needsReview,
    rawExtractedText: slip.rawExtractedText || '',
    extractionWarnings: getVisibleFuelSlipExtractionWarnings(slip.extractionWarnings),
  };
}

function fuelSlipSearchText(slip: FuelSlipRecord): string {
  return [
    slip.supplierName,
    slip.supplierVatNumber,
    slip.slipNumber,
    slip.transactionNumber,
    slip.fuelType,
    slip.paymentMethod,
    cardLast4FromValue(slip.cardLast4 || slip.cardNumberMasked),
    slip.assetTitle,
    slip.operatorName,
    slip.activityText,
    slip.workAreaText,
    slip.note,
    slip.originalFilename,
    formatCurrency(slip.totalAmount),
    formatLitres(slip.litres),
  ]
    .join(' ')
    .toLowerCase();
}

function matchesFuelSlipManagerFilters(slip: FuelSlipRecord, filters: FuelSlipManagerFilterState, searchTerm: string): boolean {
  if (filters.targetKey !== 'all' && fuelSlipTargetKey(slip) !== filters.targetKey) return false;
  if (filters.capture !== 'all' && fuelSlipCaptureKey(slip) !== filters.capture) return false;
  if (filters.year !== 'all' && fuelSlipYearKey(slip) !== filters.year) return false;
  if (filters.month !== 'all' && fuelSlipMonthKey(slip) !== filters.month) return false;
  if (searchTerm && !fuelSlipSearchText(slip).includes(searchTerm)) {
    const compact = (value?: string) => (value || '').toLowerCase().replace(/[\s./_-]+/g, '');
    const reference = compact(searchTerm);
    return Boolean(reference) && [slip.slipNumber, slip.transactionNumber]
      .some(value => compact(value).includes(reference));
  }
  return true;
}

function getFuelSlipYearOptions(slips: FuelSlipRecord[]): string[] {
  const years = new Set<string>();

  for (const slip of slips) {
    const year = fuelSlipYearKey(slip);
    if (year) years.add(year);
  }

  return Array.from(years).sort((a, b) => Number(b) - Number(a));
}

function numberToInput(value: number | null | undefined, decimals?: number): string {
  return fuelSlipDecimalToInput(value, decimals);
}

function booleanToInput(value: boolean | null | undefined): string {
  if (value === true) return 'true';
  if (value === false) return 'false';
  return '';
}

function numberInputToValue(value: string, decimals = 2): number | null {
  return parseFuelSlipDecimal(value, decimals);
}

function safeFuelSlipCardMask(last4: string): string {
  return /^\d{4}$/.test(last4) ? `************${last4}` : '';
}

function cardLast4FromValue(value: unknown): string {
  const text = String(value ?? '').trim().slice(0, 240);
  if (!text) return '';

  const maskClass = String.raw`[*xX#•·●∙]`;
  const masked = new RegExp(String.raw`(?:\b\d{4,6}[\s-]*)?(?:${maskClass}{1,}[\s-]*){1,8}(\d{4})\b`).exec(text);
  if (masked) return masked[1];

  const firstMasked = new RegExp(String.raw`\b\d{4,6}[\s-]*(?:${maskClass}{1,}[\s-]*){1,6}(\d{4})\b`).exec(text);
  if (firstMasked) return firstMasked[1];

  if ((text.match(new RegExp(maskClass, 'g')) ?? []).length >= 2) {
    const maskedTail = new RegExp(String.raw`(?:${maskClass}\s*){2,}.{0,48}?(\d{4})\b`).exec(text);
    if (maskedTail) return maskedTail[1];
  }

  const contextTail = /(?:ending|last\s*4|last\s*four|card|kaart|pan|acc(?:ount)?)[^\d]{0,32}(\d{4})\b/i.exec(text);
  if (contextTail) return contextTail[1];

  const digits = text.replace(/\D/g, '');
  if (digits.length >= 13 && digits.length <= 19) return digits.slice(-4);
  if (/^\d{4}$/.test(digits)) return digits;

  return '';
}

function normalizeFuelSlipCard(value: unknown, fallbackLast4?: unknown): { masked: string; last4: string } {
  const fallbackDigits = String(fallbackLast4 ?? '').replace(/\D/g, '').slice(-4);
  const last4 = cardLast4FromValue(value) || (/^\d{4}$/.test(fallbackDigits) ? fallbackDigits : '');
  return { masked: safeFuelSlipCardMask(last4), last4 };
}

const FUEL_SLIP_TECHNICAL_NUMBER_LINE = /\b(?:UTI|UTL|UIL|URL|UTIL|AID|IAD|CTQ|TVR|AC|RRN|TSN|terminal\s*(?:id|number|no|nr)?|merchant\s*(?:id|number|no|nr)?|batch\s*(?:number|no|nr)?|auth(?:orisation|orization)?\s*(?:code|number|no|nr)?|trace\s*(?:number|no|nr)?)\b/i;
const FUEL_SLIP_CARD_CONTEXT = /\b(?:card|pan|account|acc|visa|master\s*card|mastercard|debit|credit|kaart|eft|ending|last\s*4|last\s*four)\b/i;

function isFuelSlipTechnicalOnlyNumberLine(line: string): boolean {
  const text = String(line ?? '').replace(/\u00a0/g, ' ').trim();
  return FUEL_SLIP_TECHNICAL_NUMBER_LINE.test(text) && !FUEL_SLIP_CARD_CONTEXT.test(text);
}

function sanitizeFuelSlipSensitiveLine(line: string): string {
  if (isFuelSlipTechnicalOnlyNumberLine(line)) return line;

  const maskClass = String.raw`[*xX#•·●∙]`;
  return line
    .replace(new RegExp(String.raw`\b\d{4,6}[\s-]*(?:${maskClass}{1,}[\s-]*){1,6}\d{4}\b`, 'g'), (match) => normalizeFuelSlipCard(match).masked || match)
    .replace(new RegExp(String.raw`\b(?:${maskClass}{1,}[\s-]*){1,8}\d{4}\b`, 'g'), (match) => normalizeFuelSlipCard(match).masked || match)
    .replace(/\b(?:\d[ \t-]?){13,19}\b/g, (match) => normalizeFuelSlipCard(match).masked || match);
}

function sanitizeFuelSlipSensitiveText(value: unknown): string {
  return String(value ?? '')
    .split(/(\r?\n)/)
    .map((part) => (/^\r?\n$/.test(part) ? part : sanitizeFuelSlipSensitiveLine(part)))
    .join('');
}

function formatCardEnding(value: unknown, fallbackLast4?: unknown): string {
  const card = normalizeFuelSlipCard(value, fallbackLast4);
  return card.last4 ? `Card ending ${card.last4}` : '';
}

function applyExtractionToFuelSlipDraft(current: FuelSlipDraft, response: FuelSlipExtractResponse): FuelSlipDraft {
  const extracted = response.extraction?.draft ?? {};
  const upload = response.upload;

  return {
    ...current,
    mode: 'automatic',
    uploadId: upload?.uploadId ?? current.uploadId,
    documentFileUrl: upload?.documentFileUrl ?? current.documentFileUrl,
    originalFilename: upload?.originalFilename ?? current.originalFilename,
    contentType: upload?.contentType ?? current.contentType,
    byteSize: typeof upload?.byteSize === 'number' ? upload.byteSize : current.byteSize,
    supplierName: extracted.supplierName ?? current.supplierName,
    supplierVatNumber: extracted.supplierVatNumber ?? current.supplierVatNumber,
    slipNumber: extracted.slipNumber ?? current.slipNumber,
    transactionNumber: extracted.transactionNumber ?? current.transactionNumber,
    documentDate: extracted.documentDate ?? current.documentDate,
    documentTime: extracted.documentTime ?? current.documentTime,
    fuelType: extracted.fuelType ?? current.fuelType,
    calculatedField: undefined,
    litres: numberToInput(extracted.litres, 3) || current.litres,
    pricePerLitre: numberToInput(extracted.pricePerLitre, 4) || current.pricePerLitre,
    totalAmount: numberToInput(extracted.totalAmount, 2) || current.totalAmount,
    vatAmount: numberToInput(extracted.vatAmount, 2) || current.vatAmount,
    vatIncluded: booleanToInput(extracted.vatIncluded) || current.vatIncluded,
    vatRate: numberToInput(extracted.vatRate, 4) || current.vatRate,
    paymentMethod: extracted.paymentMethod ?? current.paymentMethod,
    cardType: extracted.cardType ?? current.cardType,
    cardNumberMasked: normalizeFuelSlipCard(extracted.cardLast4 || extracted.cardNumberMasked || current.cardLast4 || current.cardNumberMasked, current.cardLast4).masked,
    cardLast4: normalizeFuelSlipCard(extracted.cardLast4 || extracted.cardNumberMasked || current.cardLast4 || current.cardNumberMasked, current.cardLast4).last4,
    merchantNumber: extracted.merchantNumber ?? current.merchantNumber,
    terminalNumber: extracted.terminalNumber ?? current.terminalNumber,
    siteNumber: extracted.siteNumber ?? current.siteNumber,
    extractionStatus: extracted.extractionStatus ?? 'needs_review',
    ocrConfidence: typeof extracted.ocrConfidence === 'number' ? extracted.ocrConfidence : current.ocrConfidence,
    reviewRequired: Boolean(extracted.reviewRequired ?? response.extraction?.warnings?.length),
    rawExtractedText: sanitizeFuelSlipSensitiveText(response.extraction?.rawText ?? current.rawExtractedText),
    extractionWarnings: getVisibleFuelSlipExtractionWarnings(response.extraction?.warnings ?? current.extractionWarnings),
  };
}

function buildStorageDraft(storage?: FuelLedgerStorage): StorageDraft {
  if (!storage) return emptyStorageDraft;

  return {
    name: storage.name,
    fuelType: storage.fuelType,
    capacityLitres: storage.capacityLitres === null ? '' : String(storage.capacityLitres),
    currentLitres: String(storage.currentLitres),
    reorderLevelLitres: storage.reorderLevelLitres === null ? '' : String(storage.reorderLevelLitres),
    locationLabel: storage.locationLabel,
    notes: storage.notes,
    pin: '',
  };
}

function buildApiBodyFromStorageDraft(draft: StorageDraft) {
  return {
    name: draft.name,
    fuelType: draft.fuelType,
    capacityLitres: draft.capacityLitres === '' ? null : Number(draft.capacityLitres),
    currentLitres: draft.currentLitres === '' ? null : Number(draft.currentLitres),
    reorderLevelLitres: draft.reorderLevelLitres === '' ? null : Number(draft.reorderLevelLitres),
    locationLabel: draft.locationLabel,
    notes: draft.notes,
    pin: draft.pin,
  };
}

function isLowStorage(storage: FuelLedgerStorage): boolean {
  return storage.reorderLevelLitres !== null && storage.currentLitres < storage.reorderLevelLitres;
}

function getDipstickNote(storage: FuelLedgerStorage): string {
  return storage.dipstickNote.trim();
}

function TankBalance({storage, history = false}: {storage: FuelLedgerStorage; history?: boolean}) {
  const percent = storage.stockPercent;
  const capacityKnown = (storage.capacityLitres ?? 0) > 0;
  const known = capacityKnown && percent != null && Number.isFinite(percent);
  return <div className={history ? styles.historyBalance : styles.cardBalance}
    data-low={isLowStorage(storage) || undefined} aria-label="Current fuel balance" role="group">
    <div className={styles.storageDetails}>
      <span>{formatFuelType(storage.fuelType)}</span>
      <span>{formatLitres(storage.currentLitres)} available</span>
      <span>{capacityKnown ? formatLitres(storage.capacityLitres) + ' capacity' : 'Capacity not set'}</span>
    </div>
    {known && <>
      <div className={styles.progressTrack} aria-hidden="true">
        <span style={{width: Math.max(0, Math.min(100, percent)) + '%'}} />
      </div>
      <strong>{formatPercent(percent)}</strong>
    </>}
  </div>;
}

function matchesSearch(storage: FuelLedgerStorage, searchTerm: string): boolean {
  const normalizedSearch = searchTerm.trim().toLowerCase();
  if (!normalizedSearch) return true;

  const searchableText = [
    storage.name,
    formatFuelType(storage.fuelType),
    storage.fuelType,
    storage.publicFuelStorageCode,
    storage.locationLabel,
  ]
    .join(' ')
    .toLowerCase();
  return searchableText.includes(normalizedSearch);
}

function fuelSlipAssetDetail(asset: FuelLedgerAsset): string {
  return [
    asset.assetTypeLabel || 'Asset',
    asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET',
  ].filter(Boolean).join(' • ');
}

function isIncludedFuelEntryAsset(asset: FuelLedgerAsset): boolean {
  return !asset.disposed && asset.canReceiveFuel && asset.isActive !== false && !asset.workUseExcluded;
}

function matchesFuelSlipAsset(asset: FuelLedgerAsset, searchTerm: string): boolean {
  const normalizedSearch = searchTerm.trim().toLowerCase();
  if (!normalizedSearch) return true;

  return [
    asset.title,
    asset.assetTypeLabel,
    asset.brandName,
    asset.modelName,
    asset.serialNumber,
    asset.plateLabel,
    asset.publicAssetCode,
    asset.condition,
    asset.selectedMethod,
  ].join(' ').toLowerCase().includes(normalizedSearch);
}

function reportDateParts(entry: { createdAtIso?: string; documentDate?: string }): { year: string; month: string } | null {
  const dateValue = entry.documentDate || entry.createdAtIso;
  const date = new Date(entry.documentDate ? `${entry.documentDate}T00:00:00` : String(dateValue ?? ''));
  if (Number.isNaN(date.getTime())) return null;

  return {
    year: String(date.getFullYear()),
    month: String(date.getMonth() + 1).padStart(2, '0'),
  };
}

function getMonthOptions(entries: Array<{ createdAtIso?: string; documentDate?: string }>, year: string): string[] {
  const months = new Set<string>();

  for (const entry of entries) {
    const parts = reportDateParts(entry);
    if (!parts) continue;
    if (year !== 'all' && parts.year !== year) continue;
    months.add(parts.month);
  }

  return Array.from(months).sort((a, b) => Number(a) - Number(b));
}

function getYearOptions(entries: Array<{ createdAtIso?: string; documentDate?: string }>): string[] {
  const years = new Set<string>();

  for (const entry of entries) {
    const parts = reportDateParts(entry);
    if (parts) years.add(parts.year);
  }

  if (!years.size) {
    years.add(String(new Date().getFullYear()));
  }

  return Array.from(years).sort((a, b) => Number(b) - Number(a));
}

function buildReportUrl(sourceId: string, year: string, month: string, format: ReportFormat = 'pdf', ): string {
  const url = new URL('/api/fuel/report', window.location.origin);
  url.searchParams.set('format', format);

  url.searchParams.set('includeFuelSlips', 'false');
  if (sourceId && sourceId !== REPORT_SOURCE_ALL_STORAGE_UNITS) {
    url.searchParams.set('storageId', sourceId);
  }

  if (year !== 'all') {
    url.searchParams.set('year', year);
  }

  if (year !== 'all' && month !== 'all') {
    url.searchParams.set('month', month);
  }

  return url.toString();
}

function toAbsoluteUrl(value?: string | null): string | null {
  const text = String(value ?? '').trim();

  if (!text) {
    return null;
  }

  if (/^(https?:|data:|blob:)/i.test(text)) {
    return text;
  }

  if (typeof window === 'undefined') {
    return text;
  }

  try {
    return new URL(text, window.location.origin).toString();
  } catch {
    return text;
  }
}

function AssetFuelChooser({ quickLaunchAsset, onTank, storages, pastFuel, choosingStorage, onSlip, onStorage, onBack, onCancel }: {
  quickLaunchAsset: FuelLedgerAsset;
  onTank?: (storage: FuelLedgerStorage) => void;
  storages: FuelLedgerStorage[];
  pastFuel: boolean;
  choosingStorage: boolean;
  onSlip: () => void;
  onStorage: () => void;
  onBack: () => void;
  onCancel: () => void;
}) {
  const dialog = useLeadDialog(onBack);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [choosingStorage]);
  const tanks = storages.filter(storage => onTank ? storage.status === 'active' : storage.publicFuelStorageCode?.trim());
  return (
    <div className={`${choiceStyles.page} ${choiceStyles.modalBackdrop} ${choiceStyles.maintenanceChoiceBackdrop}`}
      data-fuel-recording data-website-overlay style={{ zIndex: 26000 }} role="dialog" aria-modal="true" aria-labelledby="asset-add-fuel-title"
      ref={node => { dialog.current = node; }} tabIndex={-1}>
      <section style={{position:"relative"}} className={`${choiceStyles.formModal} ${choiceStyles.maintenanceStepModal} ${choiceStyles.schedulingDialog}`}>
        {choosingStorage && <StepFeedback label="Choose fuel storage" />}
        <header className={choiceStyles.modalHeader}>
          <div>
            <h2 id="asset-add-fuel-title" className={styles.fuelChoiceHeading} ref={heading} tabIndex={-1}>{choosingStorage ? 'Choose fuel storage' : pastFuel ? 'Add old fuel record' : 'Add fuel'}</h2>
            <p>{quickLaunchAsset.title}</p>
          </div>
          <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={onCancel} aria-label="Close add fuel" data-modal-close="true"><span aria-hidden="true">×</span></button>
        </header>
        <div className={choiceStyles.modalDivider} />
        <div className={choiceStyles.maintenanceChoiceBody} key={choosingStorage ? 'storage' : 'source'}>
          <WholeRowGrid className={choiceStyles.maintenanceChoiceGrid}>
            {!choosingStorage ? <>
              <button type="button" className={choiceStyles.maintenanceChoiceCard} onClick={onSlip}>
                <span className={choiceStyles.maintenanceChoiceIcon}><ManualFuelSlipIcon /></span>
                <strong>Fuel slip</strong><small>Enter a slip manually or upload it.</small>
              </button>
              <button type="button" className={choiceStyles.maintenanceChoiceCard} onClick={onStorage}>
                <span className={choiceStyles.maintenanceChoiceIcon}><StorageViewIcon /></span>
                <strong>From fuel storage</strong><small>Record fuel issued from one of your tanks.</small>
              </button>
            </> : tanks.length ? tanks.map(storage => (
              <a key={storage.id} onClick={onTank ? event => { event.preventDefault(); onTank(storage); } : undefined} className={styles.tankChoiceRow} href={`${buildFuelScanUrl(storage)}?assetId=${encodeURIComponent(quickLaunchAsset.id)}`}>
                <span className={choiceStyles.maintenanceChoiceIcon}><StorageViewIcon /></span>
                <span><strong>{storage.name}</strong><small>{formatFuelType(storage.fuelType)}</small></span>
                <span className={styles.tankBalance}><strong>{tankLitres(storage.currentLitres)}</strong><small>Available</small></span>
                <ChevronRightIcon />
              </a>
            )) : <p className={styles.noTankChoice}>No fuel storage is available yet. Add a tank in the Fuel Ledger first.</p>}
          </WholeRowGrid>
        </div>
        <footer className={choiceStyles.modalFooter}>
          <button type="button" className={choiceStyles.secondaryButton} onClick={onBack}>Back</button>
          <button type="button" className={maintenanceDialog.cancelAction} onClick={onCancel}>Cancel</button>
        </footer>
      </section>
    </div>
  );
}

function buildFuelScanUrl(storage: FuelLedgerStorage): string | null {
  const publicFuelStorageCode = String(storage.publicFuelStorageCode ?? '').trim();

  if (!publicFuelStorageCode) {
    return null;
  }

  return toAbsoluteUrl(`/fuel-scan/${encodeURIComponent(publicFuelStorageCode)}`);
}

function buildFuelQrPrintUrl(storage: FuelLedgerStorage): string {
  return `/api/fuel/storage/${encodeURIComponent(storage.id)}/qr?format=print`;
}

function parseDownloadFileName(response: Response, fallback: string): string {
  const disposition = response.headers.get('content-disposition') || '';
  const quotedMatch = /filename="([^"]+)"/i.exec(disposition);
  const plainMatch = /filename=([^;]+)/i.exec(disposition);

  return (quotedMatch?.[1] || plainMatch?.[1] || fallback).trim();
}

function downloadBlob(blob: Blob, fileName: string) {
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
}

export default function FuelClient({
  draftScope,
  addedByLabel,
  scan,
  initialAssetId = '',
  initialOpenAdd = false,
  assetScan,
  initialReturnTo = '',
  costLedgerEntry,
}: {
  draftScope?: string;
  addedByLabel: string;
  scan?: {
    tankId: string;
    tankName: string;
    assetId: string;
    onFinish: (tank: string) => Promise<void>;
    endpoint: string;
    account: boolean;
    onAccessChange: () => void;
  };
  costLedgerEntry?: { invoiceId: string; assetId?: string; onClose: () => void; onSaved: () => void };

  initialAssetId?: string;
  initialOpenAdd?: boolean;
  assetScan?: {
    source: 'slip' | 'storage';
    entryUrl?: string;
    title: string;
    back: () => void;
    exit: () => void;
    saved: (message?: string) => void;
    onReady: (ready: boolean) => void;
  };
  initialReturnTo?: string;
}) {
  const searchParams = useSearchParams();
  const storageFillId = searchParams.get('storageFill');
  const fillAssetId = searchParams.get('fillAsset');
  const isSlipsPage = !scan && searchParams.get('view') === 'slips';
  const fuelPageRef = useRef<HTMLElement>(null);

  function switchFuelView() {
    if (historyPage) return showHistory(false);
    const url = new URL(window.location.href);
    for (const name of ['history','tank','storageFill','fillAsset']) url.searchParams.delete(name);
    url.searchParams.set('view', isSlipsPage ? 'storage' : 'slips');
    window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
    closeModal();
    window.scrollTo({ top: 0 });
  }

  const desktop = useDesktopControls();
  const scopedApiUrl = desktop.url;
  const [scanChoices, setScanChoices] = useState<import('../../lib/fuel-work-choice-options').FuelWorkChoice[]>([]);
  const entryUrl = assetScan?.entryUrl;
  const canViewHistory = !scan && !assetScan && !desktop.workspace && !entryUrl && !costLedgerEntry && !isSlipsPage;
  const [lastTank,setLastTank] = useState('');
  const requestedHistory = canViewHistory && searchParams.get('history') === '1';
  const historyTank = searchParams.get('tank') || '';


  function showHistory(enabled: boolean, tank = '', focus = '') {
    const url = new URL(window.location.href);
    url.searchParams.set('view','storage');
    for (const name of ['history','tank','storageFill','fillAsset']) url.searchParams.delete(name);
    if (enabled) url.searchParams.set('history','1');
    if (tank) { url.searchParams.set('tank',tank); setLastTank(tank); }
    if (focus) url.searchParams.set('storageFill',focus);
    window.history.pushState(null,'',url);
    closeModal();
    window.scrollTo({top:0});
  }

  function recordMovement(action:'storage-delivery'|'fuel-batch') {
    if (!activeTank) return;
    setSelectedStorageId(activeTank.id);
    setModalMode(action);
  }

  const manualScanSlip = assetScan?.source === 'slip' && Boolean(entryUrl || desktop.workspace);
  const scanHeaders: Record<string, string> = scan ? { 'x-tank-scan': '1', 'x-tank-access': scan.account ? 'account' : 'pin' } : {};
  const [storages, setStorages] = useState<FuelLedgerStorage[]>([]);
  const [recentEvents, setRecentEvents] = useState<FuelLedgerEvent[]>([]);
  const [assets, setAssets] = useState<FuelLedgerAsset[]>([]);
  const reportAssets = useMemo(() => assets.map(asset => ({
    ...asset,
    meta: [asset.detailLine, asset.assetTypeLabel].filter(Boolean).join(' · '),
  })), [assets]);
  const [purchases, setPurchases] = useState<FuelSlipRecord[]>([]);
  // Historical deliveries remain available for storage issue costing only.
  const recentFuelSlips = useMemo(() => purchases.filter(slip => slip.targetType === 'asset'), [purchases]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedLedger, setHasLoadedLedger] = useState(false);
  const activeTank = requestedHistory ? storages.find(tank => tank.id === historyTank)
    ?? (!historyTank && storages.length === 1 ? storages[0] : undefined) : undefined;
  const historyPage = Boolean(activeTank);

  // Older bookmarks may point to the combined history or an archived tank.
  useEffect(() => {
    if (!requestedHistory || !hasLoadedLedger || activeTank) return;
    const url = new URL(window.location.href);
    for (const name of ['history','tank','storageFill','fillAsset']) url.searchParams.delete(name);
    window.history.replaceState(null,'',url);
    if (storages.length) setModalMode('pick-history');
    else setNotice({tone:'error',message:'No active storage tanks are available.'});
  },[requestedHistory,hasLoadedLedger,activeTank,storages]);

  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [captureRequests, setCaptureRequests] = useState<CaptureRequestStatusItem[]>([]);
  const historyReportRef = useRef<StorageReportScope>(null);
  const [reportScope, setReportScope] = useState<StorageReportScope | null>(null);
  const [reportStorage, setReportStorage] = useState<FuelLedgerStorage | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedStorageId, setSelectedStorageId] = useState<string | null>(null);
  const [deleteCandidateStorage, setDeleteCandidateStorage] = useState<FuelLedgerStorage | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [adjustment, setAdjustment] = useState<TankAdjustment | null>(null);
  const [tankSecondStep, setTankSecondStep] = useState(false);
  const adjustingStock = modalMode === 'edit-storage' && tankSecondStep && adjustment !== null;
  const [confirmPin, setConfirmPin] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [storageDraft, setStorageDraft] = useState<StorageDraft>(emptyStorageDraft);
  const [pinDraft, setPinDraft] = useState('');
  const tankGuide = useFuelGuidance(modalMode === 'pin'
    ? { pin: /^\d{4,8}$/.test(pinDraft) ? undefined : 'Enter a PIN of 4 to 8 digits.' }
    : adjustingStock ? adjustmentErrors(storageDraft, adjustment)
    : tankFieldErrors(storageDraft, modalMode === 'create-storage', tankSecondStep, null, confirmPin),
    false, modalMode !== 'create-storage' ? undefined : tankSecondStep ? {
      reading: !storageDraft.currentLitres,
    } : {
      name: !storageDraft.name.trim(),
      locationLabel: !storageDraft.locationLabel.trim(),
      capacityLitres: !storageDraft.capacityLitres,
      reorderLevelLitres: !storageDraft.reorderLevelLitres,
      notes: false,
    });
  const [searchText, setSearchText] = useState('');

  const [isStorageFuelSelectOpen, setIsStorageFuelSelectOpen] = useState(false);
  const [copiedScanLinkStorageId, setCopiedScanLinkStorageId] = useState<string | null>(null);
  const [fuelSlipDraft, setFuelSlipDraft] = useState<FuelSlipDraft>(emptyFuelSlipDraft);
  const savedSlipDraft = useRef<FuelSlipDraft | null>(null);
  const [sectionStart, setSectionStart] = useState<FuelSlipDraft | null>(null);
  const levelDialog = useRef<HTMLDialogElement>(null);
  const confirmedLevel = useRef<string | null>(null);
  const duplicateDialog = useRef<HTMLDialogElement>(null);
  const discardDialog = useRef<HTMLDialogElement>(null);
  const [fuelSlipFlow, setFuelSlipFlow] = useState<FuelSlipFlowStep>(null);
  const [paymentExpanded, setPaymentExpanded] = useState(false);
  const [fuelSlipFormPage, setFuelSlipFormPage] = useState<FuelSlipFormPage>('details');
  const [isUploadingFuelEvidence, setIsUploadingFuelEvidence] = useState(false);
  const [fuelEvidenceError, setFuelEvidenceError] = useState('');
  const fuelEvidenceRequestRef = useRef(0);
  useEffect(() => () => { fuelEvidenceRequestRef.current += 1; }, []);
  const [fuelSlipPickerSearch, setFuelSlipPickerSearch] = useState('');
  const [fuelSlipUploadFile, setFuelSlipUploadFile] = useState<File | null>(null);
  const [isExtractingFuelSlip, setIsExtractingFuelSlip] = useState(false);
  const [fuelSlipUploadFileName, setFuelSlipUploadFileName] = useState('');
  const [fuelSlipManagerSearch, setFuelSlipManagerSearch] = useState('');
  const [fuelSlipManagerFilters, setFuelSlipManagerFilters] = useState<FuelSlipManagerFilterState>(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
  const [draftFuelSlipManagerFilters, setDraftFuelSlipManagerFilters] = useState<FuelSlipManagerFilterState>(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
  const [fuelSlipManagerFilterOpen, setFuelSlipManagerFilterOpen] = useState(false);
  const [openFuelSlipManagerFilterSelect, setOpenFuelSlipManagerFilterSelect] = useState<FuelSlipManagerFilterKey | null>(null);
  const [fuelSlipManagerTargetSearch, setFuelSlipManagerTargetSearch] = useState('');
  const [fuelSlipDownloadOpen, setFuelSlipDownloadOpen] = useState(false);

  const [fuelSlipPageSize, setFuelSlipPageSize] = useState<ListPageSize>(6);
  const [storagePageSize, setStoragePageSize] = useState<ListPageSize>(6);
  const [storagePage, setStoragePage] = useState(1);
  const [currentFuelSlipManagerPage, setCurrentFuelSlipManagerPage] = useState(1);
  const [expandedFuelSlipId, setExpandedFuelSlipId] = useLedgerCardFocus('fuel-slip');
  const [managedFuelSlip, setManagedFuelSlip] = useState<FuelSlipRecord | null>(null);
  const historySlipOpened=useRef<string|null>(null);
  useEffect(()=>{const id=searchParams.get('slipId');if(!id||historySlipOpened.current===id)return;const slip=recentFuelSlips.find(item=>item.id===id);if(slip){historySlipOpened.current=id;setManagedFuelSlip(slip);}},[recentFuelSlips,searchParams]);

  const [fuelSlipReturnToManager, setFuelSlipReturnToManager] = useState(false);

  const [deleteCandidateFuelSlip, setDeleteCandidateFuelSlip] = useState<FuelSlipRecord | null>(null);
  const [busyFuelSlipDeleteId, setBusyFuelSlipDeleteId] = useState<string | null>(null);
  const [exclusionSearch, setExclusionSearch] = useState('');
  const [exclusionGroup, setExclusionGroup] = useState<'included' | 'excluded' | null>(null);
  const [selectedExclusionAssetIds, setSelectedExclusionAssetIds] = useState<string[]>([]);
  const [isExclusionEditorOpen, setIsExclusionEditorOpen] = useState(false);
  const [exclusionReason, setExclusionReason] = useState('');
  const [busyExclusionAssetId, setBusyExclusionAssetId] = useState<string | null>(null);
  const [historyFuelSlip, setHistoryFuelSlip] = useState<FuelSlipRecord | null>(null);
  const [fuelHistoryEvents, setFuelHistoryEvents] = useState<FuelLedgerAuditEvent[]>([]);
  const [isFuelHistoryLoading, setIsFuelHistoryLoading] = useState(false);
  const [fuelHistoryError, setFuelHistoryError] = useState('');
  const [quickLaunchAssetId, setQuickLaunchAssetId] = useState<string | null>(null);
  const initialQuickLaunchHandledRef = useRef(false);
  const fuelSlipManagerListRef = useRef<HTMLDivElement | null>(null);
  const fuelSlipManagerChildDialogRef = useRef<HTMLDivElement | null>(null);
  const fuelSlipManagerChildTriggerRef = useRef<HTMLElement | null>(null);
  const fuelSlipManagerChildOpenRef = useRef(false);
  const fuelSlipExtractionRequestRef = useRef(0);

  const selectedStorage = useMemo(
    () => storages.find((storage) => storage.id === selectedStorageId) ?? null,
    [selectedStorageId, storages],
  );

  const visibleStorages = useMemo(
    () => storages.filter((storage) => matchesSearch(storage, searchText)),
    [searchText, storages],
  );
  const storageLimit = storagePageSize === 'all' ? Math.max(1, visibleStorages.length) : storagePageSize;
  const storagePages = Math.max(1, Math.ceil(visibleStorages.length / storageLimit));
  const safeStoragePage = Math.min(storagePage, storagePages);
  const pagedStorages = visibleStorages.slice((safeStoragePage - 1) * storageLimit, safeStoragePage * storageLimit);
  useEffect(() => { setStoragePage(1); }, [searchText]);
  useEffect(() => { setStoragePage(current => Math.min(current, storagePages)); }, [storagePages]);
  const includedFuelAssets = useMemo(
    () => assets.filter(isIncludedFuelEntryAsset).filter(item => !assetScan || item.id === initialAssetId),
    [assets, assetScan, initialAssetId],
  );

  const pastFuel = Boolean(quickLaunchAssetId && quickLaunchAssetId === initialAssetId && initialReturnTo?.startsWith('/disposed-assets'));
  const historicalEntryAssets = useMemo(() => {
    if (!pastFuel || assetScan || scan || desktop.workspace) return includedFuelAssets;
    return assets.filter(asset => asset.id === initialAssetId && asset.disposed && asset.canReceiveFuel && !asset.workUseExcluded);
  }, [pastFuel,initialAssetId,assetScan,scan,desktop.workspace,assets,includedFuelAssets]);

  const selectedExclusionAssets = useMemo(() => {
    const selectedIds = new Set(selectedExclusionAssetIds);
    return assets.filter((asset) => !asset.disposed && selectedIds.has(asset.id));
  }, [assets, selectedExclusionAssetIds]);
  const selectedExclusionAssetIdSet = useMemo(
    () => new Set(selectedExclusionAssetIds),
    [selectedExclusionAssetIds],
  );
  const exclusionSelectionAction = exclusionGroup === 'excluded' ? 'include' : 'exclude';
  const exclusionGuide = useFuelGuidance({
    reason: exclusionSelectionAction === 'exclude' && exclusionReason.trim().length < 2
      ? 'Enter a short reason for excluding the selected assets.' : undefined,
  });
  const quickLaunchAsset = useMemo(
    () => quickLaunchAssetId ? assets.find((asset) => asset.id === quickLaunchAssetId) ?? null : null,
    [assets, quickLaunchAssetId],
  );
  const filteredExclusionAssets = useMemo(() => {
    const term = exclusionSearch.trim().toLowerCase();
    return assets.filter((asset) => !asset.disposed && exclusionGroup !== null
      && Boolean(asset.workUseExcluded) === (exclusionGroup === 'excluded')
      && (!term || matchesFuelSlipAsset(asset, term)));
  }, [assets, exclusionSearch, exclusionGroup]);
  const bulkSelectableExclusionAssets = filteredExclusionAssets;
  const areAllBulkSelectableExclusionAssetsSelected = Boolean(bulkSelectableExclusionAssets.length)
    && bulkSelectableExclusionAssets.every((asset) => selectedExclusionAssetIdSet.has(asset.id));

  const reportDateEntries = useMemo(
    () => [...recentEvents, ...recentFuelSlips.map((slip) => ({ createdAtIso: slip.createdAtIso, documentDate: slip.documentDate }))],
    [recentEvents, recentFuelSlips],
  );
  const yearOptions = useMemo(() => getYearOptions(reportDateEntries), [reportDateEntries]);

  const selectedFuelSlipTarget = useMemo(() => {
    if (!fuelSlipDraft.targetKey) return null;
    const [type, id] = fuelSlipDraft.targetKey.split(':');
    if (type === 'asset') return { type: 'asset' as const, asset: assets.find((asset) => asset.id === id) ?? null, id };
    return null;
  }, [assets, fuelSlipDraft.targetKey]);

  const selectedFuelSlipAsset = selectedFuelSlipTarget?.type === 'asset' ? selectedFuelSlipTarget.asset : null;
  const selectedFuelSlipTargetType = selectedFuelSlipTarget?.type ?? fuelSlipTargetTypeFromKey(fuelSlipDraft.targetKey);
  const linkedSlip = selectedFuelSlipTarget?.type === 'asset' && !selectedFuelSlipAsset && fuelSlipDraft.id
    ? recentFuelSlips.find(slip => slip.id === fuelSlipDraft.id && slip.assetId === selectedFuelSlipTarget.id)
    : undefined;
  const selectedFuelSlipUsageMetric = selectedFuelSlipAsset?.usageMetric ?? linkedSlip?.assetUsageMetric ?? null;
  const selectedFuelSlipAssetResolved = selectedFuelSlipTargetType !== 'asset' || selectedFuelSlipUsageMetric !== null;
  const showFuelSlipOdometer = selectedFuelSlipUsageMetric === 'km' || selectedFuelSlipUsageMetric === 'both';
  const showFuelSlipHours = selectedFuelSlipUsageMetric === 'hours' || selectedFuelSlipUsageMetric === 'both';
  const slipPages = getFuelSlipFormPages().filter(page => !manualScanSlip || page !== 'attachment');
  const hasPaymentDetails = [fuelSlipDraft.cardLast4, fuelSlipDraft.slipNumber, fuelSlipDraft.transactionNumber,
    fuelSlipDraft.paymentMethod, fuelSlipDraft.cardType].some(value => value?.trim());
  const showPaymentChoice = fuelSlipFormPage === 'payment' && !paymentExpanded && !hasPaymentDetails;
  const slipHeading = fuelSlipFormPage === 'payment' && !showPaymentChoice ? 'What are the slip or payment details?'
    : fuelSlipFormPage === 'attachment' && (fuelSlipDraft.documentFileUrl || fuelSlipDraft.originalFilename) ? 'Is this the correct fuel slip?'
    : fuelSlipFormPage === 'extra' && !showFuelSlipOdometer && !showFuelSlipHours ? 'Who filled up?'
    : FUEL_SLIP_PAGE_COPY[fuelSlipFormPage].question;
  const slipProgress = <RecordingProgress index={slipPages.indexOf(fuelSlipFormPage)} count={slipPages.length} />;
  const slipStepTitle = FUEL_SLIP_PAGE_COPY[fuelSlipFormPage].title;
  // The fuel download endpoint only resolves attachments already linked to a saved slip.
  const useSavedFuelDocument = !desktop.workspace && Boolean(fuelSlipDraft.id) && !fuelSlipDraft.pendingAttachment;
  const optionalPageEmpty = fuelSlipFormPage === 'payment'
    ? !hasPaymentDetails
    : fuelSlipFormPage === 'attachment' && !fuelSlipDraft.documentFileUrl && !fuelSlipDraft.originalFilename;
  const fuelSlipSearchTerm = fuelSlipPickerSearch.trim().toLowerCase();
  const filteredFuelSlipAssets = useMemo(
    () => historicalEntryAssets.filter((asset) => matchesFuelSlipAsset(asset, fuelSlipSearchTerm)),
    [fuelSlipSearchTerm, historicalEntryAssets],
  );
  const selectedFuelSlipTargetName = selectedFuelSlipTarget?.asset?.title || linkedSlip?.assetTitle || 'Selected asset';

  const slipSubtitle = fuelSlipFormPage === 'confirm' || fuelSlipFormPage === 'activity' || showPaymentChoice
    ? selectedFuelSlipTargetName
    : fuelSlipFlow === 'review' ? slipStepTitle : <>{selectedFuelSlipTargetName} · {slipStepTitle}</>;
  const fuelSlipTargetPickerTitle = 'Choose Saved Asset';
  const fuelSlipMissingFields = useMemo(
    () => getFuelSlipMissingFields(fuelSlipDraft, selectedFuelSlipTargetType, selectedFuelSlipUsageMetric, selectedFuelSlipAssetResolved),
    [fuelSlipDraft, selectedFuelSlipAssetResolved, selectedFuelSlipTargetType, selectedFuelSlipUsageMetric],
  );
  const disposalDay = pastFuel ? quickLaunchAsset?.disposalDay : undefined;
  const slipErrors: FuelErrors = {};
  if (fuelSlipFlow === 'upload') {
    if (!fuelSlipUploadFile) slipErrors.file = 'Choose a fuel slip photo or PDF.';
    if (selectedFuelSlipTargetType === 'asset') Object.assign(slipErrors, levelErrors(fuelSlipDraft));
  } else if (fuelSlipFormPage === 'levels') {
    Object.assign(slipErrors, levelErrors(fuelSlipDraft));
  } else {
    const eitherReading = selectedFuelSlipUsageMetric === 'both';
    const messages: FuelErrors = {
      supplierName: 'Enter the supplier or garage name.',
      documentDate: 'Enter a valid slip date.',
      fuelType: 'Choose a fuel type.',
      litres: 'Enter more than 0 litres.',
      totalAmount: 'Enter the price per litre or the total amount.',
      odometerReading: eitherReading ? 'Enter km or hours, or select N/A.' : 'Enter the odometer reading or select N/A.',
      hourMeterReading: eitherReading ? 'Enter km or hours, or select N/A.' : 'Enter the hours or select N/A.',
      operatorName: 'Enter a name or select N/A.',
      activityText: 'Choose an activity or enter one manually.',
      workAreaText: 'Enter the location, route or work area.',
    };
    for (const field of fuelSlipMissingFields) {
      if (getFuelSlipMissingFieldPage(field) === fuelSlipFormPage) slipErrors[field] = messages[field];
    }
  }

  if (disposalDay && fuelSlipFormPage === 'details' && fuelSlipFlow !== 'upload' &&
      (!fuelSlipDraft.documentDate || fuelSlipDraft.documentDate > disposalDay)) {
    slipErrors.documentDate = 'Enter a slip date on or before ' + formatFuelSlipDate(disposalDay) + '.';
  }
  const prompts: Record<string, boolean> = {};
  if (fuelSlipFlow !== 'upload') {
    if (fuelSlipFormPage === 'details') {
      prompts.supplierName = !fuelSlipDraft.supplierName.trim();
      prompts.documentDate = !fuelSlipDraft.documentDate;
      prompts.fuelType = !fuelSlipDraft.fuelType;
      prompts.litres = !fuelSlipDraft.litres;
      prompts.pricePerLitre = !fuelSlipDraft.pricePerLitre && !fuelSlipDraft.totalAmount;
      prompts.totalAmount = !fuelSlipDraft.totalAmount;
    } else if (fuelSlipFormPage === 'payment' && !showPaymentChoice) {
      for (const key of ['cardLast4', 'slipNumber', 'transactionNumber', 'paymentMethod', 'cardType'] as const) {
        prompts[key] = !fuelSlipDraft[key].trim();
      }
    }
  }
  const slipGuide = useFuelGuidance(slipErrors, fuelSlipFlow === 'review' &&
    (fuelSlipDraft.reviewRequired || fuelSlipDraft.extractionStatus === 'needs_review'), prompts);
  const slipAction = notice?.tone === 'error' || optionalPageEmpty || fuelEvidenceError ? '' : slipGuide.action;
  const visibleFuelSlipExtractionWarnings = useMemo(
    () => getVisibleFuelSlipExtractionWarnings(fuelSlipDraft.extractionWarnings),
    [fuelSlipDraft.extractionWarnings],
  );
  const fuelSlipManagerSearchTerm = fuelSlipManagerSearch.trim().toLowerCase();

  const fuelSlipManagerTargetOptions = useMemo<ReportSelectOption[]>(
    () => [
      { value: 'all', label: 'All saved assets' },
      ...assets.map((asset) => ({ value: `asset:${asset.id}`, label: asset.title || 'Saved asset' })),
    ],
    [assets, storages],
  );

  const fuelSlipManagerYearOptions = useMemo<ReportSelectOption[]>(
    () => [
      { value: 'all', label: 'All fuel slip years' },
      ...getFuelSlipYearOptions(recentFuelSlips).map((year) => ({ value: year, label: year })),
    ],
    [recentFuelSlips],
  );

  const fuelSlipManagerMonthOptions = useMemo<ReportSelectOption[]>(
    () => [
      { value: 'all', label: 'All fuel slip months' },
      ...MONTH_LABELS.map((month, index) => ({ value: String(index + 1), label: month })),
    ],
    [],
  );

  const visibleFuelSlipManagerSlips = useMemo(
    () => recentFuelSlips.filter((slip) => matchesFuelSlipManagerFilters(slip, fuelSlipManagerFilters, fuelSlipManagerSearchTerm)),
    [fuelSlipManagerFilters, fuelSlipManagerSearchTerm, recentFuelSlips],
  );

  const incompleteSlipCount = useMemo(() => visibleFuelSlipManagerSlips.filter(fuelSlipNeedsReview).length,
    [visibleFuelSlipManagerSlips]);

  // Completing the last outstanding slip should return to the normal list.
  useEffect(() => {
    if (hasLoadedLedger && !isLoading && fuelSlipManagerFilters.capture === 'needs_review'
      && !recentFuelSlips.some(fuelSlipNeedsReview)) {
      setFuelSlipManagerFilters(current => ({ ...current, capture: 'all' }));
    }
  }, [hasLoadedLedger, isLoading, fuelSlipManagerFilters.capture, recentFuelSlips]);

  const fuelSlipLimit = fuelSlipPageSize === 'all' ? Math.max(1, visibleFuelSlipManagerSlips.length) : fuelSlipPageSize;
  const totalFuelSlipManagerPages = useMemo(
    () => Math.max(1, Math.ceil(visibleFuelSlipManagerSlips.length / fuelSlipLimit)),
    [visibleFuelSlipManagerSlips.length, fuelSlipLimit],
  );
  const safeFuelSlipManagerPage = Math.min(currentFuelSlipManagerPage, totalFuelSlipManagerPages);
  const paginatedFuelSlipManagerSlips = useMemo(() => {
    const startIndex = (safeFuelSlipManagerPage - 1) * fuelSlipLimit;
    return visibleFuelSlipManagerSlips.slice(startIndex, startIndex + fuelSlipLimit);
  }, [safeFuelSlipManagerPage, visibleFuelSlipManagerSlips, fuelSlipLimit]);
  const shouldShowFuelSlipManagerPagination = visibleFuelSlipManagerSlips.length > 0;
  const activeFuelSlipManagerFilterCount = useMemo(() => [
    fuelSlipManagerFilters.targetKey !== 'all',
    fuelSlipManagerFilters.capture !== 'all',
    fuelSlipManagerFilters.year !== 'all',
    fuelSlipManagerFilters.month !== 'all',
  ].filter(Boolean).length, [fuelSlipManagerFilters]);
  const activeFuelSlipManagerFilterChips = useMemo(() => {
    const chips: Array<{ id: FuelSlipManagerFilterKey; label: string }> = [];

    if (fuelSlipManagerFilters.targetKey !== 'all') {
      const target = fuelSlipManagerTargetOptions.find((option) => option.value === fuelSlipManagerFilters.targetKey);
      chips.push({ id: 'target', label: `Target: ${target?.label ?? 'Selected target'}` });
    }
    if (fuelSlipManagerFilters.capture !== 'all') {
      chips.push({ id: 'capture', label: 'Incomplete slips' });
    }
    if (fuelSlipManagerFilters.year !== 'all') {
      chips.push({ id: 'year', label: `Year: ${fuelSlipManagerFilters.year}` });
    }
    if (fuelSlipManagerFilters.month !== 'all') {
      const month = fuelSlipManagerMonthOptions.find((option) => option.value === fuelSlipManagerFilters.month);
      chips.push({ id: 'month', label: `Month: ${month?.label ?? fuelSlipManagerFilters.month}` });
    }

    return chips;
  }, [fuelSlipManagerFilters, fuelSlipManagerMonthOptions, fuelSlipManagerTargetOptions]);
  const activeFuelSlipManagerRefinementCount = activeFuelSlipManagerFilterCount + (fuelSlipManagerSearch.trim() ? 1 : 0);
  const isFuelSlipManagerChildDialogOpen = fuelSlipManagerFilterOpen
    || fuelSlipDownloadOpen
    || Boolean(historyFuelSlip)
    || Boolean(deleteCandidateFuelSlip)
    || Boolean(managedFuelSlip);

  useEffect(() => {
    if (!isSlipsPage || (!isFuelSlipManagerChildDialogOpen && (!modalMode || modalMode === 'fuel-slip-manager'))) return;
    const page = fuelPageRef.current;
    const overflow = document.body.style.overflow;
    page?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    return () => { page?.removeAttribute('inert'); document.body.style.overflow = overflow; };
  }, [isSlipsPage, isFuelSlipManagerChildDialogOpen, modalMode]);

  async function loadLedger(options: { silent?: boolean; discardAssetsOnError?: boolean } = {}) {
    if (!options.silent) {
      setIsLoading(true);
    }

    try {
      const ledgerUrl = costLedgerEntry ? `/api/fuel?invoiceId=${encodeURIComponent(costLedgerEntry.invoiceId)}` : initialReturnTo?.startsWith('/disposed-assets') ? '/api/fuel?disposedAssetId='+encodeURIComponent(initialAssetId) : '/api/fuel';
      const response = entryUrl
        ? await fetch(entryUrl + '&action=load', { method: 'POST', cache: 'no-store' })
        : scan?.endpoint
        ? await fetch(scan.endpoint + '?action=load', { method: 'POST', headers: scanHeaders, cache: 'no-store' })
        : await desktop.request(ledgerUrl, { credentials: 'include', cache: 'no-store' });
      const payload = (await response.json()) as FuelLedgerResponse;
      const data = payload;

      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'Failed to load Fuel Ledger.');
      }

      if (scan && !data.storages?.some(tank => tank.id === scan.tankId && tank.status === 'active')) {
        throw new Error('This tank is unavailable or you do not have access to it.');
      }
      if (data.workChoices) setScanChoices(data.workChoices);
      setStorages(data.storages ?? []);
      setRecentEvents(data.recentEvents ?? []);
      setAssets(data.assets ?? []);
      setPurchases(data.recentFuelSlips ?? []);
      setHasLoadedLedger(true);
    } catch (error) {
      setHasLoadedLedger(false);
      if (options.discardAssetsOnError) setAssets([]);
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to load Fuel Ledger.' });
    } finally {
      if (!options.silent) {
        setIsLoading(false);
      }
    }
  }

  async function loadCaptureRequests() {
    if (desktop.workspace) return;
    try {
      const response = await desktop.request(scopedApiUrl('/api/capture-requests?requestType=fuel_slip&active=1'), {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await response.json()) as FuelCaptureRequestResponse;
      if (response.ok && data.ok) setCaptureRequests(data.requests ?? []);
    } catch {
      // The Fuel Ledger remains available if capture status cannot load.
    }
  }

  async function retractCaptureRequest(requestId: string): Promise<void> {
    const response = await desktop.request(`/api/capture-requests/${encodeURIComponent(requestId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const data = (await response.json().catch(() => null)) as FuelCaptureRequestResponse | null;
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || 'This submission could not be retracted. Please try again.');
    }

    setCaptureRequests((current) => current.filter((request) => request.id !== requestId));
    setNotice({
      tone: 'success',
      message: data.message || 'Submission retracted. It was removed from assisted capture.',
    });
  }

  useEffect(() => {
    void loadLedger();
    if (!costLedgerEntry && !scan && !assetScan) void loadCaptureRequests();
  }, []);

  // Keep the source chooser mounted through chunk and ledger loading.
  const onAssetReady = assetScan?.onReady;
  const assetPanelReady = Boolean(modalMode || notice);
  useLayoutEffect(() => {
    if (assetPanelReady) onAssetReady?.(true);
  }, [assetPanelReady, onAssetReady]);


  const [scanMenu, setScanMenu] = useState(false);
  const [openedScan, setOpenedScan] = useState(false);
  const [finishingScan, setFinishingScan] = useState(false);
  const [finishError, setFinishError] = useState('');
  async function finishScan(tank: string) {
    if (!scan || finishingScan) return;
    setFinishingScan(true);
    setFinishError('');
    try {
      await scan.onFinish(tank);
    } catch {
      setFinishError('Could not end tank access. Check your connection and try again.');
      setFinishingScan(false);
    }
  }
  const scannedTank = scan && storages.find(tank => tank.id === scan.tankId && tank.status === 'active');
  useEffect(() => {
    if (!scannedTank || isLoading || !hasLoadedLedger || openedScan) return;
    setOpenedScan(true);
    openManageStorageChoice(scannedTank, true);
    if (scan?.assetId && !desktop.workspace && includedFuelAssets.some(asset => asset.id === scan.assetId)) {
      openMissingFuelEntry(scannedTank);
    }
  }, [openedScan, scannedTank, scan, desktop.workspace, includedFuelAssets, isLoading, hasLoadedLedger]);

  const costEntryOpened = useRef(false);
  useEffect(() => {
    if (!costLedgerEntry || !hasLoadedLedger || costEntryOpened.current) return;
    costEntryOpened.current = true;
    const slip = recentFuelSlips.find((item) => item.assetInvoiceId === costLedgerEntry.invoiceId);
    if (slip) openFuelSlipReview(slip);
    else setNotice({ tone: 'error', message: 'The linked fuel slip is unavailable or you do not have access to it.' });
  }, [costLedgerEntry, hasLoadedLedger, recentFuelSlips]);

  useEffect(() => {
    if (!initialOpenAdd || initialQuickLaunchHandledRef.current || isLoading || !hasLoadedLedger) return;

    initialQuickLaunchHandledRef.current = true;
    const requestedAssetId = initialAssetId.trim();

    if (!requestedAssetId) {
      setNotice({ tone: 'error', message: 'The Add fuel link does not identify an asset. Open Manage on the asset and try again.' });
      return;
    }

    const requestedAsset = assets.find((asset) => asset.id === requestedAssetId);
    if (!requestedAsset) {
      setNotice({ tone: 'error', message: 'The selected asset is no longer available in the Fuel Ledger.' });
      return;
    }

    if (!requestedAsset.canReceiveFuel) {
      setNotice({ tone: 'error', message: `${requestedAsset.title} is not configured to receive fuel.` });
      return;
    }

    if (requestedAsset.workUseExcluded) {
      setNotice({ tone: 'error', message: `${requestedAsset.title} is excluded from work-use fuel. Include it again under Fuel Ledger exclusions before adding a fuel slip.` });
      return;
    }

    slipGuide.reset();
    setQuickLaunchAssetId(requestedAsset.id);
    setFuelSlipDraft({ ...emptyFuelSlipDraft, targetKey: `asset:${requestedAsset.id}` });
    setFuelSlipFlow(manualScanSlip ? 'manual-form' : 'source-choice');
    setFuelSlipFormPage('details');
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode(assetScan?.source === 'slip' ? 'fuel-slip' : assetScan ? 'asset-storage-choice' : 'add-fuel-choice');
  }, [assets, hasLoadedLedger, initialAssetId, initialOpenAdd, isLoading]);

  useEffect(() => {
    if (!isStorageFuelSelectOpen) return undefined;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-storage-fuel-select-root="true"]')) {
        setIsStorageFuelSelectOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isStorageFuelSelectOpen]);

  useEffect(() => {
    setCurrentFuelSlipManagerPage(1);
    setExpandedFuelSlipId(null);
  }, [fuelSlipManagerFilters, fuelSlipManagerSearch]);

  useEffect(() => {
    setCurrentFuelSlipManagerPage((page) => Math.min(page, totalFuelSlipManagerPages));
  }, [totalFuelSlipManagerPages]);

  useEffect(() => {
    if (modalMode !== 'fuel-slip-manager') return;
    if (fuelSlipManagerListRef.current) fuelSlipManagerListRef.current.scrollTop = 0;
  }, [fuelSlipManagerFilters, fuelSlipManagerSearch, fuelSlipPageSize, modalMode, safeFuelSlipManagerPage]);

  useEffect(() => {
    const wasOpen = fuelSlipManagerChildOpenRef.current;
    fuelSlipManagerChildOpenRef.current = isFuelSlipManagerChildDialogOpen;

    if (isFuelSlipManagerChildDialogOpen) {
      const frame = window.requestAnimationFrame(() => {
        const dialog = fuelSlipManagerChildDialogRef.current;
        const firstControl = dialog?.querySelector<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        );
        firstControl?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(frame);
    }

    if (wasOpen && !isFuelSlipManagerChildDialogOpen) {
      const trigger = fuelSlipManagerChildTriggerRef.current;
      fuelSlipManagerChildTriggerRef.current = null;
      const frame = window.requestAnimationFrame(() => {
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(frame);
    }

    return undefined;
  }, [isFuelSlipManagerChildDialogOpen, managedFuelSlip, historyFuelSlip, deleteCandidateFuelSlip, fuelSlipManagerFilterOpen, fuelSlipDownloadOpen]);

  useEffect(() => {
    if (modalMode !== 'fuel-slip-manager' && (!isSlipsPage || modalMode !== null)) return undefined;

    function handleFuelSlipManagerKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (managedFuelSlip) { event.preventDefault(); setManagedFuelSlip(null); return; }
        if (openFuelSlipManagerFilterSelect) {
          event.preventDefault();
          setOpenFuelSlipManagerFilterSelect(null);
          return;
        }

        if (deleteCandidateFuelSlip) {
          event.preventDefault();
          if (!busyFuelSlipDeleteId) setDeleteCandidateFuelSlip(null);
          return;
        }
        if (historyFuelSlip) {
          event.preventDefault();
          closeFuelSlipHistory();
          return;
        }
        if (fuelSlipDownloadOpen) {
          event.preventDefault();
          closeFuelSlipDownloadPanel();
          return;
        }
        if (fuelSlipManagerFilterOpen) {
          event.preventDefault();
          closeFuelSlipManagerFilterPanel();
          return;
        }
        event.preventDefault();
        dismissModal();
        return;
      }

      if (event.key !== 'Tab' || !isFuelSlipManagerChildDialogOpen) return;
      const dialog = fuelSlipManagerChildDialogRef.current;
      if (!dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      )).filter((control) => control.offsetParent !== null);
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleFuelSlipManagerKeyDown);
    return () => document.removeEventListener('keydown', handleFuelSlipManagerKeyDown);
  }, [
    managedFuelSlip,
    busyFuelSlipDeleteId,
    deleteCandidateFuelSlip,
    fuelSlipDownloadOpen,
    fuelSlipManagerFilterOpen,
    historyFuelSlip,
    isFuelSlipManagerChildDialogOpen,
    isSlipsPage,
    modalMode,
    openFuelSlipManagerFilterSelect,
  ]);



  useEffect(() => {
    const managerDropdownOpen = fuelSlipManagerFilterOpen && Boolean(openFuelSlipManagerFilterSelect);

    if (!managerDropdownOpen) return undefined;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-fuel-slip-custom-select-root="true"]')) {
        setOpenFuelSlipManagerFilterSelect(null);

      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [fuelSlipManagerFilterOpen, openFuelSlipManagerFilterSelect]);

  function openCreateStorage() {
    if (!desktop.allow('manageFuelStorage')) return;
    tankGuide.reset();
    setScanMenu(false);
    setSelectedStorageId(null);
    setStorageDraft(emptyStorageDraft);
    setConfirmPin('');
    setTankSecondStep(false);
    setShowNotes(false);
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode('create-storage');
  }

  function openManageStorageChoice(storage: FuelLedgerStorage, fromScan = false) {
    setScanMenu(fromScan);
    setSelectedStorageId(storage.id);
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode('manage-storage-choice');
  }

  function openEditStorage(storage: FuelLedgerStorage, start: 'details' | 'adjust' = 'details') {
    if (!desktop.allow('manageFuelStorage')) return;
    setSelectedStorageId(storage.id);
    tankGuide.reset();
    setAdjustment(start === 'adjust' ? { reading: '', reason: '' } : null);
    setShowNotes(false);
    setTankSecondStep(start === 'adjust');
    setStorageDraft(buildStorageDraft(storage));
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode('edit-storage');
  }

  function openMissingFuelEntry(storage: FuelLedgerStorage) {
    if (desktop.workspace && !entryUrl && !scan) { desktop.unavailable(); return; }
    setSelectedStorageId(storage.id);
    setNotice(null);
    setModalMode('missing-entry');
  }

  function storageWarnings(storage: FuelLedgerStorage) {
    const storageIsLow = isLowStorage(storage);
    const balanceNeedsChecking = storage.balanceNeedsChecking || storage.balanceVerificationStatus === 'needs_check';
    const dipstickNoteText = getDipstickNote(storage);
    if (!storageIsLow && !balanceNeedsChecking && !dipstickNoteText) return null;
    return (
      <div className={styles.storageWarningList}>
        {storageIsLow ? (
          <div className={styles.storageWarningNote}>
            <div>
              <strong>Storage below reorder level</strong>
              <span>{formatLitres(storage.currentLitres)} remaining. Please reorder fuel.</span>
            </div>
          </div>
        ) : null}

        {balanceNeedsChecking ? (
          <div className={`${styles.storageWarningNote} ${styles.balanceCheckWarning}`}>
            <div>
              <strong>Balance needs checking</strong>
              <span>{storage.balanceCheckReason || 'Measure the tank physically and reconcile the recorded current litres.'}</span>
            </div>
            {historyPage ? <strong>Manage Tank → Record Physical Reading</strong> : (
              <button type="button" className={styles.reconcileBalanceButton} onClick={() => openReconcileBalance(storage)} disabled={isSaving}>
                Reconcile Balance
              </button>
            )}
          </div>
        ) : null}

        {dipstickNoteText ? (
          <div className={styles.storageWarningNote}>
            <div>
              <strong>Dipstick note</strong>
              <span>{dipstickNoteText}</span>
            </div>
            {(
              <button type="button" className={styles.clearDipstickButton} onClick={() => handleClearDipstickNote(storage)} disabled={isSaving}>
                Clear note
              </button>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  function openReconcileBalance(storage: FuelLedgerStorage) {
    if (desktop.workspace && !scan) { desktop.unavailable(); return; }
    setSelectedStorageId(storage.id);
    setNotice(null);
    setModalMode('reconcile-balance');
  }

  function openPin(storage: FuelLedgerStorage) {
    tankGuide.reset();
    if (desktop.workspace) { desktop.unavailable(); return; }
    setSelectedStorageId(storage.id);
    setPinDraft('');
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode('pin');
  }

  function openQrModal(storage: FuelLedgerStorage) {
    if (desktop.workspace) { desktop.unavailable(); return; }
    setSelectedStorageId(storage.id);
    setCopiedScanLinkStorageId(null);
    setIsStorageFuelSelectOpen(false);
    setNotice(null);
    setModalMode('qr');
  }

  function openFuelSlipMenu() {

    slipGuide.reset();
    setFuelSlipFlow(null);
    setFuelSlipFormPage('details');
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setIsStorageFuelSelectOpen(false);
    setQuickLaunchAssetId(null);
    setNotice(null);
    setModalMode('fuel-slip-menu');
  }

  function rememberFuelSlipManagerChildTrigger() {
    const activeElement = document.activeElement;
    fuelSlipManagerChildTriggerRef.current = activeElement instanceof HTMLElement ? activeElement : null;
  }

  function openFuelSlipModal(returnToManager = false) {
    if (!desktop.allow('addFuel')) return;
    slipGuide.reset();
    setFuelSlipReturnToManager(returnToManager);
    setFuelSlipDraft(emptyFuelSlipDraft);
    setFuelSlipFlow('source-choice');
    setFuelSlipFormPage('details');
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setIsStorageFuelSelectOpen(false);
    setQuickLaunchAssetId(null);
    setNotice(null);
    setModalMode('fuel-slip');
    void loadLedger({ discardAssetsOnError: true });
  }

  function openFuelSlipManager() {
    slipGuide.reset();
    setFuelSlipReturnToManager(false);
    setDraftFuelSlipManagerFilters(fuelSlipManagerFilters);
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setDeleteCandidateFuelSlip(null);
    setExpandedFuelSlipId(null);
    setFuelSlipFlow(null);
    setFuelSlipFormPage('details');
    setIsStorageFuelSelectOpen(false);
    setQuickLaunchAssetId(null);
    setNotice(null);
    setModalMode('fuel-slip-manager');
  }

  const correctionFocus = useRef<string | null>(null);
  useEffect(() => {
    const key = correctionFocus.current;
    if (!key || modalMode !== 'fuel-slip' || fuelSlipFlow !== 'review') return;
    const frame = requestAnimationFrame(() => {
      correctionFocus.current = null;
      const body = document.querySelector<HTMLElement>('[data-fuel-slip-scroll-body="true"]');
      const target = body?.querySelector<HTMLElement>(`[data-fuel-slip-field="${key}"]`) ?? body?.querySelector<HTMLElement>(`[data-fuel-control$="${key}"]`);
      const control = target?.matches(':disabled') ? target.parentElement?.querySelector<HTMLElement>('button[aria-pressed]') : target;
      control?.focus({preventScroll:true});
      control?.scrollIntoView({block:'nearest'});
    });
    return () => cancelAnimationFrame(frame);
  }, [modalMode, fuelSlipFlow, fuelSlipFormPage]);

  const [timeCorrection,setTimeCorrection] = useState('');
  function openFuelSlipReview(slip: FuelSlipRecord, correction?: CorrectionField) {
    if (!desktop.allow('editFuel')) return;
    slipGuide.reset();
    setFuelSlipReturnToManager(true);
    setTimeCorrection(correction === 'documentTime' ? slip.id : '');
    const draft = buildFuelSlipDraftFromRecord(slip);
    if (costLedgerEntry?.assetId && costLedgerEntry.assetId !== slip.assetId) {
      draft.targetKey = `asset:${costLedgerEntry.assetId}`;
    }
    savedSlipDraft.current = draft;
    setFuelSlipDraft(correction === 'reading' && draft.usageNotApplicable ? { ...draft, usageNotApplicable: false } : draft);
    setFuelSlipFlow('review');
    setFuelSlipFormPage(fuelSlipNeedsReview(slip) ? 'details' : 'confirm');
    correctionFocus.current = null;
    if (correction) {
      const metric = assets.find(asset => asset.id === slip.assetId)?.usageMetric ?? slip.assetUsageMetric ?? null;
      const hours = metric === 'hours' || (metric === 'both' && slip.hourMeterReading != null && slip.odometerReading == null);
      const field = correction === 'reading' ? (hours ? 'hourMeterReading' : 'odometerReading')
        : correction === 'review' ? getFuelSlipMissingFields(draft, 'asset', metric, !!metric)[0] ?? 'supplierName'
        : correction === 'documentTime' ? 'documentDate' : correction;
      correctionFocus.current = field;
      setSectionStart(draft);
      setPaymentExpanded(false);
      setFuelSlipFormPage(getFuelSlipMissingFieldPage(field));
    }
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setDeleteCandidateFuelSlip(null);
    setIsStorageFuelSelectOpen(false);
    setQuickLaunchAssetId(null);
    setNotice(null);
    setModalMode('fuel-slip');
  }

  function openFuelSlipDeleteConfirm(slip: FuelSlipRecord) {
    if (!desktop.allow('voidFuel')) return;
    rememberFuelSlipManagerChildTrigger();
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setDeleteCandidateFuelSlip(slip);
    setNotice(null);
  }

  async function openFuelSlipHistory(slip: FuelSlipRecord) {
    if (desktop.workspace) { desktop.unavailable(); return; }
    rememberFuelSlipManagerChildTrigger();
    setHistoryFuelSlip(slip);
    setFuelHistoryEvents([]);
    setFuelHistoryError('');
    setIsFuelHistoryLoading(true);
    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/audit?recordType=fuel_slip&recordId=${encodeURIComponent(slip.id)}`), {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await response.json()) as { ok: boolean; events?: FuelLedgerAuditEvent[]; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || 'Change history could not be loaded.');
      setFuelHistoryEvents(data.events ?? []);
    } catch (error) {
      setFuelHistoryError(error instanceof Error ? error.message : 'Change history could not be loaded.');
    } finally {
      setIsFuelHistoryLoading(false);
    }
  }

  function closeFuelSlipHistory() {
    setHistoryFuelSlip(null);
    setFuelHistoryEvents([]);
    setFuelHistoryError('');
    setIsFuelHistoryLoading(false);
  }

  async function downloadStorageReport(format:ReportFormat, assetId:string, year:string, month:string, history?:StorageReportScope) {
    const url = new URL(buildReportUrl(reportStorage?.id ?? REPORT_SOURCE_ALL_STORAGE_UNITS,year,month,format),window.location.origin);
    if (desktop.workspace) url.searchParams.set('desktopMembershipId', desktop.workspace.membershipId);
    if (assetId !== 'all') url.searchParams.set('assetId',assetId);
    if (history) {
      const {kind,from,to} = history.filters;
      url.searchParams.set('history','1');
      if (month !== 'all') url.searchParams.set('month',month);
      if (kind !== 'all') url.searchParams.set('kind',kind);
      if (from) url.searchParams.set('from',from);
      if (to) url.searchParams.set('to',to);
      if (history.query) url.searchParams.set('q',history.query);
    }
    if (format === 'xlsx') await downloadCanonicalReportFile(url.toString());
    else if (!openCanonicalReportUrl(url.toString())) throw new Error('Allow pop-ups to open your report.');
  }

  function openStorageReport(storage: FuelLedgerStorage | null) {
    if (!desktop.allow('exportFuel')) return;
    if (storage) setLastTank(storage.id);
    const history = historyReportRef.current;
    setReportScope(history?.description && history.tankId === storage?.id ? history : null);
    setReportStorage(storage);
    setNotice(null);
    setModalMode('report');
  }

  function openReportModal() {
    if (!desktop.allow('exportFuel')) return;
    if (activeTank) return openStorageReport(activeTank);
    if (storages.length === 1) return openStorageReport(storages[0]);
    if (storages.length > 1) return setModalMode('pick-report');
    openStorageReport(null);
  }

  function openExclusionsModal() {
    setExclusionGroup(null);
    setExclusionSearch('');
    setSelectedExclusionAssetIds([]);
    setIsExclusionEditorOpen(false);
    setExclusionReason('');
    setNotice(null);
    setModalMode('exclusions');
  }

  function chooseExclusionGroup(group: 'included' | 'excluded' | null) {
    setExclusionGroup(group);
    setExclusionSearch('');
    setSelectedExclusionAssetIds([]);
    setIsExclusionEditorOpen(false);
    setExclusionReason('');
    setNotice(null);
  }

  function toggleExclusionAsset(asset: FuelLedgerAsset) {
    const alreadySelected = selectedExclusionAssetIdSet.has(asset.id);
    const currentStatus = selectedExclusionAssets[0]?.workUseExcluded;
    if (!alreadySelected && typeof currentStatus === 'boolean' && currentStatus !== asset.workUseExcluded) {
      setNotice({
        tone: 'error',
        message: `Clear the current selection before choosing assets to ${asset.workUseExcluded ? 'include again' : 'exclude'}.`,
      });
      return;
    }

    setSelectedExclusionAssetIds((currentIds) => {
      if (currentIds.includes(asset.id)) return currentIds.filter((assetId) => assetId !== asset.id);
      return [...currentIds, asset.id];
    });
    setIsExclusionEditorOpen(false);
    setExclusionReason('');
    setNotice(null);
  }

  function toggleAllVisibleExclusionAssets() {
    const selectableAssetIds = bulkSelectableExclusionAssets.map((asset) => asset.id);
    if (!selectableAssetIds.length) return;

    const selectableAssetIdSet = new Set(selectableAssetIds);
    setSelectedExclusionAssetIds((currentIds) => {
      const currentIdSet = new Set(currentIds);
      const allSelected = selectableAssetIds.every((assetId) => currentIdSet.has(assetId));
      if (allSelected) return currentIds.filter((assetId) => !selectableAssetIdSet.has(assetId));
      return [...currentIds, ...selectableAssetIds.filter((assetId) => !currentIdSet.has(assetId))];
    });
    setIsExclusionEditorOpen(false);
    setExclusionReason('');
    setNotice(null);
  }

  function openExclusionEditor() {
    if (desktop.workspace) { desktop.unavailable(); return; }
    if (!selectedExclusionAssets.length) return;
    setExclusionReason('');
    setNotice(null);
    exclusionGuide.reset();
    setIsExclusionEditorOpen(true);
  }

  async function updateSelectedAssetWorkUseExclusions() {
    if (busyExclusionAssetId || !selectedExclusionAssets.length) return;
    const excluded = exclusionSelectionAction === 'exclude';
    if (!exclusionGuide.validate()) return;

    setNotice(null);
    const savedAssetIds = new Set<string>();
    try {
      for (const asset of selectedExclusionAssets) {
        setBusyExclusionAssetId(asset.id);
        const response = await desktop.request(scopedApiUrl(`/api/fuel/exclusions/${encodeURIComponent(asset.id)}`), {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ excluded, reason: excluded ? exclusionReason.trim() : '' }),
        });
        await applyLedgerResponse(response);
        savedAssetIds.add(asset.id);
      }

      const assetLabel = selectedExclusionAssets.length === 1 ? 'asset' : 'assets';
      setNotice({
        tone: 'success',
        message: `${selectedExclusionAssets.length} ${assetLabel} ${excluded ? 'excluded from' : 'included in'} work-use totals.`,
      });
      setSelectedExclusionAssetIds([]);
      setIsExclusionEditorOpen(false);
      setExclusionReason('');
    } catch (error) {
      setSelectedExclusionAssetIds((currentIds) => currentIds.filter((assetId) => !savedAssetIds.has(assetId)));
      setIsExclusionEditorOpen(false);
      const savedPrefix = savedAssetIds.size ? `${savedAssetIds.size} saved. ` : '';
      setNotice({ tone: 'error', message: `${savedPrefix}${error instanceof Error ? error.message : 'The exclusions could not be updated.'}` });
    } finally {
      setBusyExclusionAssetId(null);
    }
  }

  function returnFromQuickLaunch(): boolean {
    if (!quickLaunchAssetId || !initialReturnTo || typeof window === 'undefined') return false;

    try {
      const target = new URL(initialReturnTo, window.location.origin);
      if (target.origin !== window.location.origin) return false;
      window.location.assign(`${target.pathname}${target.search}${target.hash}`);
      return true;
    } catch {
      return false;
    }
  }

  const slipFormOpen = (fuelSlipFlow === 'manual-form' || fuelSlipFlow === 'review') && modalMode === 'fuel-slip';
  const originalSlip = fuelSlipDraft.id ? savedSlipDraft.current : { ...emptyFuelSlipDraft, targetKey: fuelSlipDraft.targetKey };
  const beforeFill = fuelPercent(fuelSlipDraft.assetFuelPercentBefore);
  const unchangedLevel = beforeFill !== null && beforeFill === fuelPercent(fuelSlipDraft.assetFuelPercentAfter)
    ? JSON.stringify([fuelSlipDraft.targetKey, fuelSlipDraft.id, beforeFill, fuelSlipDraft.litres]) : null;
  useEffect(() => { confirmedLevel.current = null; }, [unchangedLevel, modalMode, fuelSlipFlow]);

  async function confirmFuelLevels() {
    if (!unchangedLevel || confirmedLevel.current === unchangedLevel) return true;
    const dialog = levelDialog.current;
    if (!dialog || dialog.open) return false;
    const proceed = await new Promise<boolean>(resolve => {
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), {once: true});
      dialog.showModal();
    });
    if (proceed) confirmedLevel.current = unchangedLevel;
    else {
      if (fuelSlipFlow !== 'upload' && fuelSlipFormPage === 'confirm') {
        setSectionStart(fuelSlipDraft);
        setFuelSlipFormPage('levels');
      }
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-fuel-slip-field="assetFuelPercentBefore"]')?.focus());
    }
    return proceed;
  }

  function renderLevelWarning() {
    return <dialog ref={levelDialog} className={styles.slipDiscard} aria-labelledby="unchanged-fuel-title">
      <div className={styles.modalHeader}>
        <h3 id="unchanged-fuel-title">The fuel level hasn’t changed. Is this correct?</h3>
        <button type="button" data-modal-close="true" aria-label="Close fuel level warning"
          onClick={() => levelDialog.current?.close()}><span aria-hidden="true">×</span></button>
      </div>
      <p>Before filling {beforeFill}% · After filling {beforeFill}%</p>
      <div className={styles.deleteConfirmActions}>
        <button type="button" className={styles.secondaryButton} onClick={() => levelDialog.current?.close()}>Edit levels</button>
        <button type="button" className={styles.primaryButton} onClick={() => levelDialog.current?.close('confirm')}>Continue anyway</button>
      </div>
    </dialog>;
  }

  const slipDirty = slipFormOpen && JSON.stringify(fuelSlipDraft) !== JSON.stringify(originalSlip);
  useEffect(() => {
    if (!slipFormOpen) setSectionStart(null);
    if (!slipDirty || isSaving) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [slipDirty, slipFormOpen, isSaving]);

  function exitFuelFlow() {
    if (slipDirty) {
      discardDialog.current?.showModal();
      return;
    }
    finishFuelExit();
  }

  function finishFuelExit() {
    if (isSaving || isExtractingFuelSlip || isUploadingFuelEvidence || busyFuelSlipDeleteId) return;
    if (costLedgerEntry) { costLedgerEntry.onClose(); return; }
    closeModal();
  }

  function dismissModal() {
    if (isSaving || isExtractingFuelSlip || busyExclusionAssetId) return;
    if (modalMode === 'fuel-slip') { closeFuelSlipFlow(); return; }
    if (assetScan && modalMode === 'missing-entry') { setModalMode('asset-storage-choice'); return; }
    if (assetScan && modalMode === 'asset-storage-choice') { assetScan.back(); return; }
    if (modalMode === 'asset-storage-choice') { setModalMode('add-fuel-choice'); return; }
    if (canViewHistory && modalMode === 'missing-entry') { setModalMode('fuel-batch'); return; }
    if (canViewHistory && !historyPage && modalMode === 'reconcile-balance') { closeModal(); return; }
    if (selectedStorageId && ['edit-storage', 'missing-entry', 'reconcile-balance', 'pin', 'qr'].includes(modalMode || '')) {
      setModalMode('manage-storage-choice');
      return;
    }
    closeModal();
  }

  function closeStorageReport() {
    if (selectedStorage && reportStorage && !historyPage) openManageStorageChoice(reportStorage);
    else closeModal();
  }

  function closeModal() {
    if (isSaving || isUploadingFuelEvidence || busyExclusionAssetId) return;
    if (assetScan) { assetScan.exit(); return; }
    // Only closing the storage scan menu should offer to end the session.
    if (scan && scannedTank && modalMode !== 'manage-storage-choice') {
      openManageStorageChoice(scannedTank, true);
      return;
    }
    fuelEvidenceRequestRef.current += 1;
    setFuelEvidenceError('');
    fuelSlipExtractionRequestRef.current += 1;
    const shouldReturnToAsset = Boolean(quickLaunchAssetId && initialReturnTo);
    setModalMode(null);
    setAdjustment(null);
    setReportStorage(null);
    setManagedFuelSlip(null);
    tankGuide.reset();
    setScanMenu(false);
    setSelectedStorageId(null);
    setStorageDraft(emptyStorageDraft);
    setConfirmPin('');
    setTankSecondStep(false);
    setShowNotes(false);
    setPinDraft('');

    setIsStorageFuelSelectOpen(false);
    setCopiedScanLinkStorageId(null);
    setFuelSlipDraft(emptyFuelSlipDraft);
    setFuelSlipFlow(null);
    setFuelSlipFormPage('details');
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setIsExtractingFuelSlip(false);
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setDeleteCandidateFuelSlip(null);
    setBusyFuelSlipDeleteId(null);

    slipGuide.reset();
    setFuelSlipReturnToManager(false);
    setExclusionSearch('');
    setSelectedExclusionAssetIds([]);
    setIsExclusionEditorOpen(false);
    setExclusionReason('');
    setQuickLaunchAssetId(null);
    closeFuelSlipHistory();
    if (shouldReturnToAsset) returnFromQuickLaunch();
  }

  function closeFuelSlipFlow(options: { force?: boolean } = {}) {
    if ((isSaving || isExtractingFuelSlip || isUploadingFuelEvidence) && !options.force) return;
    if (costLedgerEntry) { costLedgerEntry.onClose(); return; }
    if (!options.force) {
      if (fuelSlipFlow === 'manual-form' || fuelSlipFlow === 'review') { handleFuelSlipFormBack(); return; }
      if (fuelSlipFlow === 'upload') { handleFuelSlipUploadBack(); return; }
      if (fuelSlipFlow === 'target-manual' || fuelSlipFlow === 'target-automatic') { setFuelSlipFlow('source-choice'); return; }
      if (assetScan && fuelSlipFlow === 'source-choice') { assetScan.back(); return; }
      if (quickLaunchAssetId && fuelSlipFlow === 'source-choice') { setModalMode('add-fuel-choice'); return; }
    }
    if (!fuelSlipReturnToManager) {
      closeModal();
      return;
    }

    fuelSlipExtractionRequestRef.current += 1;
    setIsExtractingFuelSlip(false);
    slipGuide.reset();
    setFuelSlipDraft(emptyFuelSlipDraft);
    setFuelSlipFlow(null);
    setFuelSlipFormPage('details');
    setFuelSlipPickerSearch('');
    setFuelSlipUploadFile(null);
    setFuelSlipUploadFileName('');
    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipDownloadOpen(false);

    setQuickLaunchAssetId(null);
    setFuelSlipReturnToManager(false);
    if (historyPage) setModalMode(null);
    else setModalMode('fuel-slip-manager');
  }

  function clearSearch() {
    setSearchText('');
  }

  function applyLedgerData(data: FuelLedgerResponse | MissingFuelLedgerPayload) {
    if (data.storages) setStorages(data.storages as FuelLedgerStorage[]);
    if (data.recentEvents) setRecentEvents(data.recentEvents as FuelLedgerEvent[]);
    if (data.assets) setAssets(data.assets as FuelLedgerAsset[]);
    if (data.recentFuelSlips) setPurchases(data.recentFuelSlips as FuelSlipRecord[]);
  }

  async function applyLedgerResponse(response: Response): Promise<FuelLedgerResponse> {
    const data = (await response.json()) as FuelLedgerResponse;

    if (!response.ok || !data.ok) {
      throw Object.assign(new Error(data.error || 'Fuel Ledger action failed.'), { field: data.field });
    }

    applyLedgerData(data);
    return data;
  }

  async function handleStorageSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || !tankGuide.validate()) return;
    if (!tankSecondStep) {
      setIsStorageFuelSelectOpen(false);
      setNotice(null);
      setTankSecondStep(true);
      return;
    }
    if (adjustingStock && adjustment.stage !== 'review') {
      setNotice(null);
      if (adjustment.stage === 'reason') {
        const signedInName = scan?.endpoint || addedByLabel.includes('@') || addedByLabel === 'Signed-in owner account'
          ? '' : addedByLabel.trim().slice(0, 120);
        setAdjustment({ ...adjustment, stage: 'person', person: adjustment.person ?? signedInName,
          measuredAt: adjustment.measuredAt ?? new Date().toISOString() });
      } else {
        setAdjustment({ ...adjustment, stage: adjustment.stage === 'person' ? 'review' : 'reason' });
      }
      return;
    }
    setIsSaving(true);
    setNotice(null);

    try {
      const isEdit = modalMode === 'edit-storage';
      if (isEdit && !selectedStorage) throw new Error('Reopen the tank to refresh its details.');
      const body = buildApiBodyFromStorageDraft(storageDraft);
      const correction = isEdit ? adjustment : null;
      const level = correction ? Number(correction.reading) : body.currentLitres;
      if (scan) return;
      const response = await desktop.request(
        scopedApiUrl(isEdit && selectedStorage ? `/api/fuel/storage/${selectedStorage.id}` : '/api/fuel'), {
        method: isEdit ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...scanHeaders },
        body: JSON.stringify(isEdit ? {
          ...body,
          currentLitres: correction ? level : undefined,
          expectedCurrentLitres: correction ? body.currentLitres : undefined,
          adjustmentPerson: correction?.person?.trim(),
          adjustmentAt: correction?.measuredAt,
          adjustmentNote: correction?.reason === 'Other' ? undefined : correction?.explanation?.trim(),
          auditReason: correction?.reason === 'Other' ? 'Other: ' + correction.explanation?.trim() : correction?.reason,
        } : body),
      });

      await applyLedgerResponse(response);
      setNotice({ tone: 'success', message: isEdit ? 'Fuel storage updated.' : 'Fuel storage created. Print the QR label before using it.' });
      closeModal();
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to save fuel storage.' });
    } finally {
      setIsSaving(false);
    }
  }

  function setFuelSlipField<K extends keyof FuelSlipDraft>(field: K, value: FuelSlipDraft[K]) {
    if (['documentDate', 'odometerReading', 'hourMeterReading', 'usageNotApplicable'].includes(field)) {
      slipGuide.clearRejection('odometerReading', 'hourMeterReading');
    }
    setFuelSlipDraft((current) => ({ ...current, [field]: value }));
  }

  function setFuelSlipNumericField(field: FuelPurchaseField, value: string) {
    if (field === 'litres' || fuelSlipDraft.calculatedField === 'litres') slipGuide.clearRejection('litres');
    setFuelSlipDraft(current => updateFuelPurchase(current, field, value));
  }

  function handleFuelSlipCardLast4Change(value: string) {
    const digits = value.replace(/\D/g, '');
    const last4 = digits.length > 4 ? digits.slice(-4) : digits.slice(0, 4);
    const masked = safeFuelSlipCardMask(last4);
    setFuelSlipDraft((current) => ({
      ...current,
      cardNumberMasked: masked,
      cardLast4: last4,
    }));
  }

  function startFuelSlipFlow(mode: 'manual' | 'automatic') {
    slipGuide.reset();
    const lockedTargetKey = quickLaunchAssetId ? `asset:${quickLaunchAssetId}` : '';
    setFuelSlipDraft(current => current.mode === mode ? current : ({
      ...emptyFuelSlipDraft,
      mode,
      targetKey: lockedTargetKey,
      extractionStatus: mode === 'manual' ? 'manual' : 'needs_review',
      reviewRequired: mode === 'automatic',
    }));
    setFuelSlipPickerSearch('');
    setFuelSlipFormPage('details');
    setFuelSlipFlow(quickLaunchAssetId
      ? mode === 'manual' ? 'manual-form' : 'upload'
      : mode === 'manual' ? 'target-manual' : 'target-automatic');
  }

  function handleFuelSlipTargetChange(value: string) {
    slipGuide.reset();
    setFuelSlipDraft((current) => current.targetKey === value ? current : ({
      ...current,
      targetKey: value,
      usageNotApplicable: false,
      operatorNotApplicable: false,
      odometerReading: '',
      hourMeterReading: '',
      operatorName: '',
      activityText: '',
      workAreaText: '',
      note: '',
      assetFuelPercentBefore: '',
      assetFuelPercentAfter: '',
    }));
  }

  function selectFuelSlipTarget(value: string) {
    handleFuelSlipTargetChange(value);
    setFuelSlipPickerSearch('');
    setFuelSlipFormPage('details');
    setFuelSlipFlow(fuelSlipFlow === 'target-manual' ? 'manual-form' : 'upload');
  }

  function handleFuelSlipUploadFiles(files: File[]) {
    const file = files[0] ?? null;
    setNotice(null);
    setFuelSlipUploadFile(file);
    setFuelSlipUploadFileName(file?.name ?? '');
    setFuelSlipDraft((current) => ({
      ...current,
      mode: 'automatic',
      uploadId: '',
      documentFileUrl: '',
      originalFilename: '',
      contentType: '',
      byteSize: null,
      rawExtractedText: '',
      extractionWarnings: [],
      extractionStatus: 'needs_review',
      reviewRequired: true,
    }));
  }

  const allowanceEndpoint = scopedApiUrl('/api/capture-allowance?type=fuel_slip');
  const captureAllowance = useCaptureAllowance(modalMode === 'fuel-slip' && fuelSlipFlow === 'upload', allowanceEndpoint);

  async function handleFuelSlipExtract() {
    if (isExtractingFuelSlip || !captureAllowance.ready) return;

    if (!slipGuide.validate() || !fuelSlipUploadFile) return;

    const [targetType, targetId] = fuelSlipDraft.targetKey.split(':');
    if (targetType !== 'asset' || !targetId) {
      setNotice({ tone: 'error', message: 'Choose an asset first.' });
      return;
    }

    if (unchangedLevel && !(await confirmFuelLevels())) return;
    const extractionRequest = fuelSlipExtractionRequestRef.current + 1;
    fuelSlipExtractionRequestRef.current = extractionRequest;
    setIsExtractingFuelSlip(true);
    setNotice(null);

    try {
      const formData = new FormData();
      formData.append('file', fuelSlipUploadFile);
      formData.append('targetType', targetType);
      formData.append('targetId', targetId);
      if (targetType === 'asset') {
        formData.append('submittedPayload', JSON.stringify({
          assetFuelPercentBefore: fuelPercent(fuelSlipDraft.assetFuelPercentBefore),
          assetFuelPercentAfter: fuelPercent(fuelSlipDraft.assetFuelPercentAfter),
        }));
      }

      const response = await desktop.request(scopedApiUrl('/api/capture-requests/fuel-slip'), {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = (await response.json()) as FuelCaptureRequestResponse & { code?: string };

      if (fuelSlipExtractionRequestRef.current !== extractionRequest) return;
      if (data.code === 'CAPTURE_DAILY_LIMIT') { captureAllowance.markBlocked(); return; }

      if (!response.ok || !data.ok || !data.request) {
        throw new Error(data.error || 'The fuel slip could not be sent for atASSET capture.');
      }

      setCaptureRequests((current) => [data.request!, ...current.filter((request) => request.id !== data.request!.id)]);
      if (assetScan) { assetScan.saved('Slip sent for processing'); return; }
      closeFuelSlipFlow({ force: true });
      setNotice({
        tone: 'success',
        message: `${data.request.referenceCode} received. atASSET will capture, verify and allocate it within 24 hours.`,
      });
    } catch (error) {
      if (fuelSlipExtractionRequestRef.current !== extractionRequest) return;
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The fuel slip could not be sent for capture.' });
    } finally {
      if (fuelSlipExtractionRequestRef.current === extractionRequest) setIsExtractingFuelSlip(false);
    }
  }

  function preventFuelSlipImplicitSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  async function handleFuelSlipSaveClick() {
    if (isUploadingFuelEvidence || isSaving) return;
    if (!selectedFuelSlipAssetResolved) {
      handleFuelSlipStepSelect('extra');
      return;
    }
    const [targetType, targetId] = fuelSlipDraft.targetKey.split(':');
    const card = normalizeFuelSlipCard(fuelSlipDraft.cardLast4 || fuelSlipDraft.cardNumberMasked);

    if (targetType !== 'asset') {
      setNotice({ tone: 'error', message: 'Choose asset.' });
      return;
    }

    if (!fuelSlipDraft.id && targetType === 'asset') {
      const targetAsset = assets.find((asset) => asset.id === targetId);
      if (!targetAsset || !historicalEntryAssets.includes(targetAsset)) {
        setFuelSlipDraft((current) => ({ ...current, targetKey: '' }));
        setFuelSlipFlow(fuelSlipDraft.mode === 'manual' ? 'target-manual' : 'target-automatic');
        setNotice({
          tone: 'error',
          message: targetAsset?.workUseExcluded
            ? `${targetAsset.title} is excluded from fuel entry. Include it again under Fuel Ledger exclusions before adding a fuel slip.`
            : 'That asset is no longer available for fuel entry. Choose another included asset.',
        });
        return;
      }
    }

    const missingFields = getFuelSlipMissingFields(
      fuelSlipDraft,
      targetType,
      selectedFuelSlipUsageMetric,
      selectedFuelSlipAssetResolved,
    );

    if (missingFields.length) {
      const firstMissingField = missingFields[0];
      setFuelSlipFormPage(getFuelSlipMissingFieldPage(firstMissingField));
      slipGuide.reject(firstMissingField);
      return;
    }

    if (unchangedLevel && !(await confirmFuelLevels())) return;
    setIsSaving(true);
    setNotice(null);

    try {
      const reviewingExistingSlip = Boolean(fuelSlipDraft.id);
      const payload = {
        id: fuelSlipDraft.id || undefined,
        fuelSlipId: fuelSlipDraft.id || undefined,
        mode: fuelSlipDraft.mode,
        targetType,
        targetId,
        assetId: targetId,
        uploadId: fuelSlipDraft.uploadId || null,
        documentFileUrl: fuelSlipDraft.documentFileUrl || null,
        originalFilename: fuelSlipDraft.originalFilename || null,
        contentType: fuelSlipDraft.contentType || null,
        byteSize: fuelSlipDraft.byteSize,
        supplierName: fuelSlipDraft.supplierName.trim(),
        supplierVatNumber: fuelSlipDraft.supplierVatNumber,
        slipNumber: fuelSlipDraft.slipNumber,
        transactionNumber: fuelSlipDraft.transactionNumber,
        documentDate: fuelSlipDraft.documentDate,
        documentTime: fuelSlipDraft.documentTime,
        fuelType: fuelSlipDraft.fuelType,
        litres: numberInputToValue(fuelSlipDraft.litres, 3),
        pricePerLitre: numberInputToValue(fuelSlipDraft.pricePerLitre, 4),
        totalAmount: numberInputToValue(fuelSlipDraft.totalAmount, 2),
        vatAmount: numberInputToValue(fuelSlipDraft.vatAmount, 2),
        vatIncluded: fuelSlipDraft.vatIncluded === '' ? null : fuelSlipDraft.vatIncluded === 'true',
        vatRate: numberInputToValue(fuelSlipDraft.vatRate, 4),
        paymentMethod: fuelSlipDraft.paymentMethod,
        cardType: fuelSlipDraft.cardType,
        cardNumberMasked: card.masked,
        cardLast4: card.last4,
        merchantNumber: fuelSlipDraft.merchantNumber,
        terminalNumber: fuelSlipDraft.terminalNumber,
        siteNumber: fuelSlipDraft.siteNumber,
        usageNotApplicable: fuelSlipDraft.usageNotApplicable,
        odometerReading: fuelSlipDraft.usageNotApplicable || !showFuelSlipOdometer ? null : numberInputToValue(fuelSlipDraft.odometerReading, 2),
        hourMeterReading: fuelSlipDraft.usageNotApplicable || !showFuelSlipHours ? null : numberInputToValue(fuelSlipDraft.hourMeterReading, 2),
        operatorNotApplicable: fuelSlipDraft.operatorNotApplicable,
        operatorName: fuelSlipDraft.operatorNotApplicable ? null : fuelSlipDraft.operatorName,
        activityText: fuelSlipDraft.activityText,
        workAreaText: fuelSlipDraft.workAreaText.trim(),
        note: fuelSlipDraft.note,
        assetFuelPercentBefore: fuelPercent(fuelSlipDraft.assetFuelPercentBefore),
        assetFuelPercentAfter: fuelPercent(fuelSlipDraft.assetFuelPercentAfter),
        extractionStatus: fuelSlipDraft.extractionStatus,
        ocrConfidence: fuelSlipDraft.ocrConfidence,
        reviewRequired: fuelSlipDraft.reviewRequired,
        rawExtractedText: sanitizeFuelSlipSensitiveText(fuelSlipDraft.rawExtractedText),
        extractionWarnings: fuelSlipDraft.extractionWarnings,
      };

      const send = (confirmDuplicate: boolean) => entryUrl ? fetch(entryUrl + '&action=save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({...payload,confirmDuplicate}),
      }) : desktop.request(
        scopedApiUrl(reviewingExistingSlip ? `/api/fuel/slips/${encodeURIComponent(fuelSlipDraft.id)}` : '/api/fuel/slips'),
        {
          method: reviewingExistingSlip ? 'PATCH' : 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({...payload,confirmDuplicate,historicalDisposalEntry: historicalEntryAssets.some(asset => asset.id === payload.assetId && asset.disposed)}),
        },
      );

      let response = await send(false);
      if (response.status === 409 && (await response.clone().json().catch(() => null))?.duplicate) {
        const dialog = duplicateDialog.current;
        if (!dialog) return;
        const proceed = await new Promise<boolean>(resolve => {
          dialog.returnValue = '';
          dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
          dialog.showModal();
        });
        if (!proceed) return;
        response = await send(true);
      }
      const data = await applyLedgerResponse(response);

      if (data.pendingReview) {
        const returnedSlip = data.fuelSlip ?? data.recentFuelSlips?.find((slip) => slip.id === (fuelSlipDraft.id || data.fuelSlip?.id));
        if (returnedSlip) {
          setFuelSlipDraft(buildFuelSlipDraftFromRecord(returnedSlip));
        }
        const followUpMissingFields = returnedSlip
          ? getFuelSlipMissingFields(
            buildFuelSlipDraftFromRecord(returnedSlip),
            fuelSlipTargetTypeFromKey(fuelSlipTargetKey(returnedSlip)),
            selectedFuelSlipUsageMetric,
            selectedFuelSlipAssetResolved,
          )
          : missingFields;
        const firstMissingField = followUpMissingFields[0] ?? 'operatorName';
        setFuelSlipFormPage(getFuelSlipMissingFieldPage(firstMissingField));
        slipGuide.reject(firstMissingField);
        return;
      }

      slipGuide.reset();
      setNotice({ tone: 'success', message: data.message || 'Fuel Slip saved to Fuel Ledger.' });
      if (costLedgerEntry) { costLedgerEntry.onSaved(); return; }

      if (assetScan) { assetScan.saved(); return; }
      if (returnFromQuickLaunch()) return;

      setFuelSlipDraft(emptyFuelSlipDraft);
      setFuelSlipFlow(null);
      setFuelSlipFormPage('details');
      setFuelSlipPickerSearch('');
      setFuelSlipUploadFile(null);
      setFuelSlipUploadFileName('');
      setFuelSlipManagerFilterOpen(false);
      setOpenFuelSlipManagerFilterSelect(null);
      setFuelSlipDownloadOpen(false);

      if (reviewingExistingSlip) {
        setExpandedFuelSlipId(fuelSlipDraft.id);
      } else {
        setFuelSlipManagerSearch('');
        setFuelSlipManagerFilters(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
        setDraftFuelSlipManagerFilters(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
        setFuelSlipManagerTargetSearch('');
        setCurrentFuelSlipManagerPage(1);
        setExpandedFuelSlipId(null);
      }
      setQuickLaunchAssetId(null);
      setFuelSlipReturnToManager(false);
      if (historyPage) setModalMode(null);
      else setModalMode('fuel-slip-manager');
    } catch (error) {
      if (error instanceof Error && 'field' in error && error.field === 'usageReading') {
        const field = showFuelSlipHours && (!showFuelSlipOdometer || fuelSlipDraft.hourMeterReading.trim()) ? 'hourMeterReading' : 'odometerReading';
        setNotice(null);
        setSectionStart(fuelSlipDraft);
        setFuelSlipFormPage(getFuelSlipMissingFieldPage(field));
        slipGuide.reject(field, error.message);
      } else if (error instanceof Error && 'field' in error &&
        (error.field === 'litres' || error.field === 'supplierName' || error.field === 'workAreaText')) {
        setFuelSlipFormPage(getFuelSlipMissingFieldPage(error.field));
        slipGuide.reject(error.field, error.message);
      } else {
        setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to save fuel slip.' });
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function confirmVoidFuelSlip() {
    if (!deleteCandidateFuelSlip || busyFuelSlipDeleteId) return;

    setBusyFuelSlipDeleteId(deleteCandidateFuelSlip.id);
    setNotice(null);

    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/slips/${encodeURIComponent(deleteCandidateFuelSlip.id)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permanent: true }),
      });

      const data = await applyLedgerResponse(response);
      setNotice({ tone: 'success', message: data.message || 'Fuel slip permanently deleted.' });
      setDeleteCandidateFuelSlip(null);
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to delete fuel slip.' });
    } finally {
      setBusyFuelSlipDeleteId(null);
    }
  }

  async function handlePinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStorage || isSaving || !tankGuide.validate()) return;
    setIsSaving(true);
    setNotice(null);

    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/storage/${selectedStorage.id}/pin`), {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinDraft }),
      });
      const data = (await response.json()) as { ok: boolean; storage?: FuelLedgerStorage; error?: string };

      if (!response.ok || !data.ok || !data.storage) {
        throw new Error(data.error || 'Failed to save fuel PIN.');
      }

      setStorages((current) => current.map((storage) => (storage.id === data.storage?.id ? data.storage : storage)));
      setNotice({ tone: 'success', message: 'Fuel QR PIN updated.' });
      closeModal();
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to save fuel PIN.' });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopyFuelScanLink(storage: FuelLedgerStorage) {
    const scanUrl = buildFuelScanUrl(storage);

    if (!scanUrl) {
      setNotice({ tone: 'error', message: 'This fuel storage unit does not have a scan link yet.' });
      return;
    }

    function markScanLinkCopied() {
      setCopiedScanLinkStorageId(storage.id);
      window.setTimeout(() => {
        setCopiedScanLinkStorageId((current) => (current === storage.id ? null : current));
      }, 2200);
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(scanUrl);
        markScanLinkCopied();
        setNotice({ tone: 'success', message: 'Fuel scan link copied.' });
        return;
      }

      window.prompt('Copy this fuel scan link', scanUrl);
      markScanLinkCopied();
      setNotice({ tone: 'success', message: 'Fuel scan link ready to copy.' });
    } catch (error) {
      setCopiedScanLinkStorageId(null);
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Failed to copy the fuel scan link.',
      });
    }
  }

  async function handlePrintFuelQrLabel(storage: FuelLedgerStorage) {
    try {
      await openAssetQrLabel(scopedApiUrl(buildFuelQrPrintUrl(storage)));
      setNotice({ tone: 'success', message: 'Fuel tank label opened. Choose Print / Save Label to print or save a PDF.' });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Unable to open the fuel tank label.' });
    }
  }

  async function handleDownloadFuelQr(storage: FuelLedgerStorage) {
    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/storage/${encodeURIComponent(storage.id)}/qr?format=png&download=1`), {
        headers: { 'x-aim4price-client-realm': appRealmForPath(window.location.pathname) ?? 'website' },
        credentials: 'include',
        cache: 'no-store',
      });

      if (!response.ok) {
        try {
          const data = (await response.json()) as { error?: string };
          throw new Error(data.error ?? 'Failed to download the fuel QR image.');
        } catch (error) {
          if (error instanceof Error) {
            throw error;
          }

          throw new Error('Failed to download the fuel QR image.');
        }
      }

      const blob = await response.blob();
      const fallbackName = `${storage.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'fuel-storage'}-qr.png`;
      const fileName = parseDownloadFileName(response, fallbackName);
      downloadBlob(blob, fileName);
      setNotice({ tone: 'success', message: 'Fuel QR image downloaded.' });
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Failed to download the fuel QR image.',
      });
    }
  }

  function openFuelSlipManagerFilterPanel() {
    rememberFuelSlipManagerChildTrigger();
    setDraftFuelSlipManagerFilters(fuelSlipManagerFilters);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(false);

    setFuelSlipManagerFilterOpen(true);
  }

  function closeFuelSlipManagerFilterPanel() {
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipManagerFilterOpen(false);
  }

  function clearFuelSlipManagerFilters() {
    setDraftFuelSlipManagerFilters(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
    setFuelSlipManagerFilters(DEFAULT_FUEL_SLIP_MANAGER_FILTERS);
    setCurrentFuelSlipManagerPage(1);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipManagerFilterOpen(false);
  }

  function removeFuelSlipManagerFilter(filter: FuelSlipManagerFilterKey) {
    setFuelSlipManagerFilters((current) => {
      if (filter === 'target') return { ...current, targetKey: 'all' };
      if (filter === 'capture') return { ...current, capture: 'all' };
      if (filter === 'year') return { ...current, year: 'all' };
      return { ...current, month: 'all' };
    });
    setCurrentFuelSlipManagerPage(1);
  }

  function applyFuelSlipManagerFilters() {
    setFuelSlipManagerFilters(draftFuelSlipManagerFilters);
    setCurrentFuelSlipManagerPage(1);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipManagerFilterOpen(false);
  }

  async function downloadSlips(format:ReportFormat, assetId:string, scope:{ids:string[]} | {filters:{assetId:string;year:string;month:string;capture:string}}) {
    const response = await desktop.request(scopedApiUrl('/api/fuel/slips/export'), {method:'POST',credentials:'include',headers:{'Content-Type':'application/json','x-aim4price-client-realm':appRealmForPath(window.location.pathname) ?? 'website'},body:JSON.stringify({format,...scope})});
    if(!response.ok) { const payload = await response.json(); throw new Error(payload.error || 'Unable to download fuel slips.'); }
    const assetName = assets.find(asset=>asset.id === assetId)?.title || 'all';
    const filename = assetName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    downloadBlob(await response.blob(), filename + '-fuel-slips.' + format);
  }

  function openFuelSlipDownloadPanel() {
    if (!desktop.allow('exportFuel')) return;

    rememberFuelSlipManagerChildTrigger();

    setFuelSlipManagerFilterOpen(false);
    setOpenFuelSlipManagerFilterSelect(null);
    setFuelSlipManagerTargetSearch('');
    setFuelSlipDownloadOpen(true);
  }

  function closeFuelSlipDownloadPanel() {

    setFuelSlipDownloadOpen(false);
  }

  async function handleClearDipstickNote(storage: FuelLedgerStorage) {
    setIsSaving(true);
    setNotice(null);

    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/storage/${storage.id}/dipstick`), {
        method: 'DELETE',
        credentials: 'include',
      });

      await applyLedgerResponse(response);
      setNotice({ tone: 'success', message: 'Dipstick note cleared.' });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to clear dipstick note.' });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmArchiveStorage() {
    if (!deleteCandidateStorage) return;

    setBusyDeleteId(deleteCandidateStorage.id);
    setNotice(null);

    try {
      const response = await desktop.request(scopedApiUrl(`/api/fuel/storage/${deleteCandidateStorage.id}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Archived from Fuel Ledger' }),
      });

      const data = await applyLedgerResponse(response);
      setNotice({ tone: 'success', message: data.message || 'Fuel storage archived. Its ledger history has been kept.' });
      setDeleteCandidateStorage(null);
      if (historyPage) showHistory(false);
      else if (modalMode === 'manage-storage-choice') closeModal();
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Failed to archive storage.' });
    } finally {
      setBusyDeleteId(null);
    }
  }

  function toggleStorageFuelSelect() {
    setIsStorageFuelSelectOpen((current) => !current);
  }

  function selectStorageFuelType(value: string) {
    setStorageDraft((current) => ({ ...current, fuelType: value }));
    setIsStorageFuelSelectOpen(false);
  }

  const hasActiveSearch = searchText.trim().length > 0;

  function handleFuelSlipFormBack() {
    if (isUploadingFuelEvidence) return;
    slipGuide.reset();
    if (sectionStart) {
      setFuelSlipDraft(sectionStart);
      setSectionStart(null);
      handleFuelSlipStepSelect('confirm');
      return;
    }
    if (fuelSlipFormPage === 'payment' && paymentExpanded && !hasPaymentDetails) {
      setPaymentExpanded(false);
      focusFuelSlipFirstEditableField();
      return;
    }
    const pages = slipPages;
    const index = pages.indexOf(fuelSlipFormPage);
    if (index > 0) {
      handleFuelSlipStepSelect(pages[index - 1]);
      return;
    }

    if (slipDirty) { exitFuelFlow(); return; }
    if (fuelSlipFlow === 'manual-form') {
      if (manualScanSlip && assetScan) { assetScan.back(); return; }
      setFuelSlipFlow(quickLaunchAssetId ? 'source-choice' : 'target-manual');
      return;
    }

    if (fuelSlipDraft.id) {
      if (costLedgerEntry) { costLedgerEntry.onClose(); return; }
      setFuelSlipFlow(null);
      setFuelSlipReturnToManager(false);
      if (historyPage) setModalMode(null);
      else setModalMode('fuel-slip-manager');
      return;
    }

    setFuelSlipFlow('upload');
  }

  function handleFuelSlipUploadBack() {
    if (isExtractingFuelSlip) return;
    slipGuide.reset();
    setFuelSlipFlow(quickLaunchAssetId ? 'source-choice' : 'target-automatic');
  }

  function focusFuelSlipFirstEditableField() {
    window.requestAnimationFrame(() => {
      const scrollBody = document.querySelector<HTMLElement>('[data-fuel-slip-scroll-body="true"]');
      scrollBody?.scrollTo({ top: 0, left: 0, behavior: 'auto' });

      const firstEditableField = scrollBody?.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button[data-payment-choice]',
      );
      if (firstEditableField) firstEditableField.focus({ preventScroll: true });
      else if (scrollBody?.tabIndex === 0) scrollBody.focus({ preventScroll: true });
    });
  }

  function handleFuelSlipStepSelect(page: FuelSlipFormPage) {
    setPaymentExpanded(page === 'payment' && hasPaymentDetails);
    setFuelSlipFormPage(page);
    setFuelEvidenceError('');
    focusFuelSlipFirstEditableField();
  }

  async function handleFuelSlipNextPage() {
    if (isUploadingFuelEvidence || (fuelSlipFormPage === 'extra' && !selectedFuelSlipAssetResolved)) return;
    if (!slipGuide.validate()) return;
    if (fuelSlipFormPage === 'levels' && unchangedLevel && !(await confirmFuelLevels())) return;
    if (sectionStart) {
      setSectionStart(null);
      handleFuelSlipStepSelect('confirm');
      return;
    }
    const pages = slipPages;
    handleFuelSlipStepSelect(pages[Math.min(pages.indexOf(fuelSlipFormPage) + 1, pages.length - 1)]);
  }

  function renderFuelSlipDetailsFields() {
    const { className: priceCue, ...priceProps } = slipGuide.field('pricePerLitre', styles.invoiceCurrencyInput);
    const { className: amountCue, ...amountProps } = slipGuide.field('totalAmount', styles.invoiceCurrencyInput);
    return (
      <section className={`${styles.invoiceFormCard} ${styles.purchaseCard}`}>
        <div className={styles.formGrid}>
          <label>
            <span className={styles.fuelEntryLabel}>Supplier / garage</span>
            <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="supplier" /><input {...slipGuide.field('supplierName')} required maxLength={180} data-fuel-slip-field="supplierName" value={fuelSlipDraft.supplierName} onChange={(event) => setFuelSlipField('supplierName', event.target.value)} placeholder="Supplier name" /></span>
            {slipGuide.hint('supplierName')}
          </label>
          <label>
            <span className={styles.fuelEntryLabel}>Slip date</span>
            {disposalDay && <small>On or before {formatFuelSlipDate(disposalDay)} (disposal date)</small>}
            <DateInput autoSlashes max={disposalDay} value={fuelSlipDraft.documentDate} onValueChange={(value) => setFuelSlipField('documentDate', value)} {...slipGuide.field('documentDate')} data-fuel-slip-field="documentDate" />
            {slipGuide.hint('documentDate')}
          </label>
          {timeCorrection && timeCorrection === fuelSlipDraft.id && <label>
            <span className={styles.fuelEntryLabel}>Time on receipt</span>
            <input type="time" value={fuelSlipDraft.documentTime.slice(0,5)}
              onChange={event=>setFuelSlipField('documentTime',event.target.value)} />
          </label>}
          <div className={styles.slipTypeField}>
            <span className={styles.fuelEntryLabel}>Fuel type</span>
            <FuelSlipTypeSelect value={fuelSlipDraft.fuelType} onChange={(value) => setFuelSlipField('fuelType', value)} guide={slipGuide} />
            {slipGuide.hint('fuelType')}
          </div>
        </div>
        <div className={styles.formGrid}>
          <label>
            <span className={styles.fuelEntryLabel}>Litres</span>
            <span className={styles.fuelEntryInput}><StorageFieldIcon kind="capacity" /><input type="text" inputMode="decimal" value={fuelSlipDraft.litres} onChange={(event) => setFuelSlipNumericField('litres', event.target.value)} placeholder="25.21" {...slipGuide.field('litres')} data-fuel-slip-field="litres" /></span>
            {slipGuide.hint('litres')}
          </label>
          <label className={styles.invoiceCurrencyField}>
            <span className={styles.fuelEntryLabel}>Price per litre</span>
            <div className={priceCue}>
              <span aria-hidden="true">R</span>
              <input {...priceProps} type="text" inputMode="decimal" value={fuelSlipDraft.pricePerLitre} onChange={(event) => setFuelSlipNumericField('pricePerLitre', event.target.value)} placeholder="19.83" />
            </div>
          </label>
          <label className={styles.invoiceCurrencyField}>
            <span className={styles.fuelEntryLabel}>Total amount</span>
            <div className={amountCue}>
              <span aria-hidden="true">R</span>
              <input type="text" inputMode="decimal" value={fuelSlipDraft.totalAmount} onChange={(event) => setFuelSlipNumericField('totalAmount', event.target.value)} placeholder="500.00" {...amountProps} data-fuel-slip-field="totalAmount" />
            </div>
            {slipGuide.hint('totalAmount')}
          </label>

        </div>

      </section>
    );
  }

  function renderFuelSlipPaymentFields() {
    if (showPaymentChoice) {
      return (
        <div className={styles.paymentChoices}>
          <button type="button" data-payment-choice disabled={isSaving || isUploadingFuelEvidence} onClick={() => {
            setPaymentExpanded(true);
            focusFuelSlipFirstEditableField();
          }}>
            <FuelSlipDetailIcon kind="card" />
            <span><strong>Yes, add details</strong>Slip number or card details</span>
          </button>
          <button type="button" disabled={isSaving || isUploadingFuelEvidence} onClick={handleFuelSlipNextPage}>
            <StorageFieldIcon kind="location" />
            <span><strong>No, skip this step</strong>{sectionStart ? 'Return to review' : 'Continue to location and notes'}</span>
          </button>
        </div>
      );
    }
    return (
      <section className={styles.invoiceFormCard}>
          <div className={styles.formGrid}>
          <label>
            <span className={styles.fuelEntryLabel}>Last 4 card digits</span>
            <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="card" /><input {...slipGuide.field('cardLast4')} placeholder="Optional" value={fuelSlipDraft.cardLast4} onChange={(event) => handleFuelSlipCardLast4Change(event.target.value)} inputMode="numeric" maxLength={4} pattern="[0-9]{0,4}" /></span>
          </label>
          <label>
            <span className={styles.fuelEntryLabel}>Reference number</span>
            <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="reference" /><input {...slipGuide.field('slipNumber')} placeholder="Optional" value={fuelSlipDraft.slipNumber} onChange={(event) => setFuelSlipField('slipNumber', event.target.value)} /></span>
          </label>
          <label>
            <span className={styles.fuelEntryLabel}>Transaction number</span>
            <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="transaction" /><input {...slipGuide.field('transactionNumber')} placeholder="Optional" value={fuelSlipDraft.transactionNumber} onChange={(event) => setFuelSlipField('transactionNumber', event.target.value)} /></span>
          </label>
            <label>
              <span className={styles.fuelEntryLabel}>Payment method</span>
              <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="card" /><input {...slipGuide.field('paymentMethod')} placeholder="Optional" value={fuelSlipDraft.paymentMethod} onChange={(event) => setFuelSlipField('paymentMethod', event.target.value)} /></span>
            </label>
            <label>
              <span className={styles.fuelEntryLabel}>Card type</span>
              <span className={styles.fuelEntryInput}><FuelSlipDetailIcon kind="card" /><input {...slipGuide.field('cardType')} placeholder="Optional" value={fuelSlipDraft.cardType} onChange={(event) => setFuelSlipField('cardType', event.target.value)} /></span>
            </label>
          </div>
      </section>
    );
  }

  function renderFuelSlipExtraFields() {
    const isAssetSlip = selectedFuelSlipTargetType === 'asset';
    const usageHelp = !fuelSlipDraft.usageNotApplicable && selectedFuelSlipUsageMetric === 'both'
        ? 'This asset accepts km and hours. Enter either reading, or select N/A for usage.'
        : '';

    return (
      <section className={styles.invoiceFormCard}>
        {!selectedFuelSlipAssetResolved && <p role="alert" className={styles.fuelSlipValidationNotice}>
          The linked asset is unavailable. <button type="button" disabled={isLoading} onClick={() => void loadLedger()}>Retry</button>
        </p>}
        {usageHelp ? <p className={styles.fuelSlipHelperText}>{usageHelp}</p> : null}

        <div className={`${styles.formGrid} ${styles.fuelUsageGrid}`}>
          {isAssetSlip && showFuelSlipOdometer ? (
            <div>
              <div className={styles.fuelUsageLabel}><label htmlFor="fuel-slip-odometer">Current km / odometer</label></div>
              <span className={`${styles.fuelEntryInput} ${styles.fuelInputWithNa}`}><FuelSlipDetailIcon kind="gauge" /><input type="text" inputMode="numeric" id="fuel-slip-odometer" disabled={fuelSlipDraft.usageNotApplicable} value={fuelSlipDraft.usageNotApplicable ? 'N/A' : fuelSlipDraft.odometerReading} onChange={(event) => setFuelSlipField('odometerReading', event.target.value)} placeholder="Current km" {...slipGuide.field('odometerReading')} data-fuel-slip-field="odometerReading" /><button type="button" className={styles.fuelUsageNa} aria-pressed={fuelSlipDraft.usageNotApplicable} aria-label="Mark usage as not applicable" onClick={() => setFuelSlipField('usageNotApplicable', !fuelSlipDraft.usageNotApplicable)}>N/A</button></span>
              {slipGuide.hint('odometerReading')}
            </div>
          ) : null}
          {isAssetSlip && showFuelSlipHours ? (
            <div>
              <div className={styles.fuelUsageLabel}><label htmlFor="fuel-slip-hours">Current hours</label></div>
              <span className={`${styles.fuelEntryInput} ${styles.fuelInputWithNa}`}><FuelSlipDetailIcon kind="updated" /><input type="text" inputMode="decimal" id="fuel-slip-hours" disabled={fuelSlipDraft.usageNotApplicable} value={fuelSlipDraft.usageNotApplicable ? 'N/A' : fuelSlipDraft.hourMeterReading} onChange={(event) => setFuelSlipField('hourMeterReading', event.target.value)} placeholder="Current hours" {...slipGuide.field('hourMeterReading')} data-fuel-slip-field="hourMeterReading" />{!showFuelSlipOdometer ? <button type="button" className={styles.fuelUsageNa} aria-pressed={fuelSlipDraft.usageNotApplicable} aria-label="Mark usage as not applicable" onClick={() => setFuelSlipField('usageNotApplicable', !fuelSlipDraft.usageNotApplicable)}>N/A</button> : null}</span>
              {slipGuide.hint('hourMeterReading')}
            </div>
          ) : null}
          <div>
            <div className={styles.fuelUsageLabel}><label htmlFor="fuel-slip-operator">Operator / manager name</label></div>
            <span className={`${styles.fuelEntryInput} ${styles.fuelInputWithNa}`}><FuelSlipDetailIcon kind="operator" /><input id="fuel-slip-operator" disabled={fuelSlipDraft.operatorNotApplicable} value={fuelSlipDraft.operatorNotApplicable ? 'N/A' : fuelSlipDraft.operatorName} onChange={(event) => setFuelSlipField('operatorName', event.target.value)} placeholder="Enter name" {...slipGuide.field('operatorName')} data-fuel-slip-field="operatorName" /><button type="button" className={styles.fuelUsageNa} aria-pressed={fuelSlipDraft.operatorNotApplicable} aria-label="Mark operator as not applicable" onClick={() => setFuelSlipDraft(current => ({ ...current, operatorNotApplicable: !current.operatorNotApplicable }))}>N/A</button></span>
            {isAssetSlip ? slipGuide.hint('operatorName') : null}
          </div>
        </div>
      </section>
    );
  }

  function renderFuelSlipActivityFields() {
    return <section className={styles.invoiceFormCard}>
      <FuelWorkField guided choices={entryUrl ? scanChoices : undefined} asset={selectedFuelSlipAsset} value={fuelSlipDraft.activityText} onChange={value => setFuelSlipField('activityText', value)} guidance={slipGuide} />
      {slipGuide.hint('activityText')}
    </section>;
  }

  function renderFuelSlipContextFields() {
    return <section className={styles.invoiceFormCard}>
      <RecordingContext draft={fuelSlipDraft} guide={slipGuide} onChange={setFuelSlipField} showLocation={selectedFuelSlipTargetType === 'asset'} />
    </section>;
  }

  async function handleFuelEvidenceUpload(file: File | undefined) {
    if (!file || isUploadingFuelEvidence) return;
    setFuelEvidenceError('');
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type) || !file.size || file.size > 25 * 1024 * 1024) {
      setFuelEvidenceError('Choose a JPG, PNG, WEBP or PDF up to 25 MB.');
      return;
    }
    const requestId = ++fuelEvidenceRequestRef.current;
    setIsUploadingFuelEvidence(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await desktop.request(scopedApiUrl('/api/fuel/slips/upload'), { method: 'POST', credentials: 'include', headers: { 'x-aim4price-client-realm': appRealmForPath(window.location.pathname) ?? 'website' }, body });
      const result = await response.json();
      const upload = result.uploads?.[0];
      if (!response.ok || !upload?.uploadId || !upload?.url) throw new Error(result.error || 'The attachment could not be uploaded. Try again.');
      if (requestId !== fuelEvidenceRequestRef.current) return;
      setFuelSlipDraft(current => ({ ...current, pendingAttachment: true, uploadId: upload.uploadId, documentFileUrl: upload.url,
        originalFilename: upload.fileName, contentType: upload.contentType, byteSize: upload.byteSize }));
    } catch (error) {
      if (requestId === fuelEvidenceRequestRef.current) setFuelEvidenceError(error instanceof Error ? error.message : 'The attachment could not be uploaded.');
    } finally {
      if (requestId === fuelEvidenceRequestRef.current) setIsUploadingFuelEvidence(false);
    }
  }

  function renderFuelSlipAttachment() {
    return <section className={`${styles.invoiceFormCard} ${styles.fuelEvidenceCard}`}>
      <CaptureUploadDropzone
        clickableZone
        title="Drop a slip here or browse"
        description="PDF, JPG, PNG or WebP · Up to 25 MB · No credits used"
        selectedLabel="Replace file"
        inputLabel="Choose supporting fuel slip or photo"
        selectedCount={fuelSlipDraft.documentFileUrl ? 1 : 0}
        maxFileSizeMb={25}
        disabled={isUploadingFuelEvidence || isSaving}
        onFiles={files => { void handleFuelEvidenceUpload(files[0]); }}
      />
      {fuelSlipDraft.documentFileUrl ? <div className={`${attachmentStyles.fileRow} ${styles.fuelEvidenceRow}`}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m21.44 11.05-9.19 9.19a6.5 6.5 0 0 1-9.19-9.19l9.19-9.19a4.33 4.33 0 0 1 6.13 6.13l-9.2 9.19a2.17 2.17 0 0 1-3.06-3.06l8.48-8.48" />
        </svg>
        <DocumentFileLink className={attachmentStyles.fileName} href={desktop.url(fuelSlipDraft.documentFileUrl)} fuelDocument={useSavedFuelDocument} fuelSource={fuelSlipDraft.documentFileUrl} target="_blank" rel="noreferrer">{fuelSlipDraft.originalFilename || 'Uploaded file'}</DocumentFileLink>
        <button type="button" disabled={isUploadingFuelEvidence || isSaving} onClick={() => {
          setFuelEvidenceError('');
          setFuelSlipDraft(current => ({ ...current, pendingAttachment: false, uploadId: '', documentFileUrl: '', originalFilename: '', contentType: '', byteSize: null }));
        }}>Remove</button>
      </div> : null}
      {isUploadingFuelEvidence ? <p role="status">Uploading supporting file…</p> : null}
      {fuelEvidenceError ? <p role="alert" className={styles.fuelSlipValidationNotice}>{fuelEvidenceError}</p> : null}
    </section>;
  }

  function renderFuelSlipConfirmation() {
    const draft = fuelSlipDraft;
    const isAsset = selectedFuelSlipTargetType === 'asset';
    const price = numberInputToValue(draft.pricePerLitre, 4);
    const total = numberInputToValue(draft.totalAmount, 2);
    // Embedded browsers without en-ZA locale data fall back to US separators.
    function rand(value: number, precision = 2) {
      const amount = value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: precision });
      return 'R' + amount.replace(/,/g, '\u00a0').replace('.', ',');
    }
    const reading = draft.usageNotApplicable ? '' : [
      showFuelSlipOdometer && draft.odometerReading && `${numberInputToValue(draft.odometerReading, 2)?.toLocaleString('en-ZA')} km`,
      showFuelSlipHours && draft.hourMeterReading && `${numberInputToValue(draft.hourMeterReading, 2)?.toLocaleString('en-ZA')} hours`,
    ].filter(Boolean).join(' · ');
    const operator = draft.operatorNotApplicable ? '' : draft.operatorName;
    const usage = [reading, operator].filter(Boolean).join(' · ') || 'N/A';
    const priceWarning = !desktop.workspace && !entryUrl && !scan && fuelPriceWarning({
      id: draft.id, fuelType: draft.fuelType, documentDate: draft.documentDate, documentTime: draft.documentTime,
      litres: numberInputToValue(draft.litres, 3), totalAmount: total, pricePerLitre: price,
    }, recentFuelSlips);
    const ending = formatCardEnding(draft.cardLast4);
    const card = draft.cardType && ending ? ending.replace(/^Card/, draft.cardType) : draft.cardType || ending;
    const payment = [card && /^card$/i.test(draft.paymentMethod) ? '' : draft.paymentMethod, card].filter(Boolean).join(' · ');
    function editSection(page: FuelSlipFormPage) {
      return <button type="button" className={styles.slipEditSection}
        aria-label={'Edit ' + FUEL_SLIP_PAGE_COPY[page].title} disabled={isSaving}
        onClick={() => {
          setSectionStart(draft);
          slipGuide.reset();
          handleFuelSlipStepSelect(page);
          if (page === 'payment') setPaymentExpanded(true);
        }}>Edit</button>;
    }
    return <>
      <div className={styles.slipPurchase}>
        <div>
          <strong>{draft.supplierName || 'Supplier not provided'}</strong>
          <span>{formatFuelSlipDate(draft.documentDate)}</span>
        </div>
        <div>
          <strong>{formatLitres(numberInputToValue(draft.litres, 3))} {formatFuelType(draft.fuelType)}</strong>
          {price !== null && <span>{rand(price, 4)}/L</span>}
        </div>
        <strong>{total === null ? '—' : rand(total)}</strong>
        {editSection('details')}
      </div>
      {priceWarning && <p className={styles.fuelWatch}>{priceWarning}</p>}
      <dl className={styles.slipReviewGrid}>
        {isAsset && <div><dt>Fuel levels {editSection('levels')}</dt><dd>{draft.assetFuelPercentBefore}% → {draft.assetFuelPercentAfter}%</dd></div>}
        <div><dt>Location {editSection('context')}</dt><dd>{draft.workAreaText || 'Not recorded'}</dd></div>
        <div><dt>Usage / operator {editSection('extra')}</dt><dd>{usage}</dd></div>
        <div><dt>Payment {editSection('payment')}</dt><dd>{payment || 'Not recorded'}
          {draft.slipNumber && <small>Reference number · {draft.slipNumber}</small>}
          {draft.transactionNumber && <small>Transaction number · {draft.transactionNumber}</small>}
        </dd></div>
        {isAsset && <div><dt>Activity {editSection('activity')}</dt><dd>{draft.activityText || 'Not recorded'}</dd></div>}
        {(slipPages.includes('attachment') || draft.documentFileUrl) && <div><dt>Attachment {slipPages.includes('attachment') && editSection('attachment')}</dt>
          <dd>{renderFuelSlipReviewLink() || 'None'}</dd></div>}
        {draft.note && <div className={styles.slipNotes}><dt>Notes {editSection('context')}</dt><dd>{draft.note}</dd></div>}
      </dl>
    </>;
  }

  function renderFuelSlipReviewLink() {
    const draft = fuelSlipDraft;
    if (fuelSlipFormPage !== 'confirm' || !draft.documentFileUrl) return null;
    return (
      <div className={styles.slipEvidence}>
        <DocumentFileLink className={styles.reviewLink} href={desktop.url(draft.documentFileUrl)}
          fuelDocument={useSavedFuelDocument} fuelSource={draft.documentFileUrl} target="_blank" rel="noreferrer">
          <FuelSlipDetailIcon kind="attachment" />View slip
        </DocumentFileLink>
      </div>
    );
  }

  function renderFuelSlipCurrentPage() {
    switch (fuelSlipFormPage) {
      case 'details': return renderFuelSlipDetailsFields();
      case 'levels': return <section className={styles.invoiceFormCard}>
        <FuelLevelFields draft={fuelSlipDraft} onChange={setFuelSlipField} guide={slipGuide} />
      </section>;
      case 'extra': return renderFuelSlipExtraFields();
      case 'activity': return renderFuelSlipActivityFields();
      case 'payment': return renderFuelSlipPaymentFields();
      case 'context': return renderFuelSlipContextFields();
      case 'attachment': return renderFuelSlipAttachment();
      case 'confirm': return renderFuelSlipConfirmation();
    }
  }

  const fuelSlipResults = isLoading ? <div className={styles.fuelSlipManagerEmptyState} role="status">Loading saved fuel slips...</div> : (<>
              {activeFuelSlipManagerRefinementCount ? <section className={styles.fuelSlipManagerContextBar} aria-label="Current fuel slip view">
                <div className={styles.fuelSlipManagerContextLead}>
                  <span className={styles.fuelSlipManagerContextIcon} aria-hidden="true"><FilterIcon /></span>
                  <span className={styles.fuelSlipManagerContextCopy}>
                    <strong>{activeFuelSlipManagerRefinementCount ? 'Refined view' : 'All saved slips'}</strong>
                    <small>{activeFuelSlipManagerRefinementCount
                      ? `${activeFuelSlipManagerRefinementCount} active ${activeFuelSlipManagerRefinementCount === 1 ? 'search or filter' : 'searches and filters'}`
                      : recentFuelSlips.length >= 2000
                        ? 'Latest 2,000 loaded slips'
                        : `${recentFuelSlips.length.toLocaleString('en-ZA')} loaded ${recentFuelSlips.length === 1 ? 'slip' : 'slips'}`}</small>
                  </span>
                </div>
                {activeFuelSlipManagerRefinementCount ? (
                  <div className={styles.fuelSlipManagerContextChips} role="group" aria-label="Active fuel slip search and filters">
                    {fuelSlipManagerSearch.trim() ? (
                      <button type="button" title={fuelSlipManagerSearch.trim()} onClick={() => setFuelSlipManagerSearch('')} aria-label={`Remove search for ${fuelSlipManagerSearch.trim()}`}>
                        <span>Search: “{fuelSlipManagerSearch.trim()}”</span>
                        <strong aria-hidden="true">×</strong>
                      </button>
                    ) : null}
                    {activeFuelSlipManagerFilterChips.map((chip) => (
                      <button type="button" key={chip.id} title={chip.label} onClick={() => removeFuelSlipManagerFilter(chip.id)} aria-label={`Remove ${chip.label} filter`}>
                        <span>{chip.label}</span>
                        <strong aria-hidden="true">×</strong>
                      </button>
                    ))}
                  </div>
                ) : null}
                {activeFuelSlipManagerRefinementCount ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFuelSlipManagerSearch('');
                      clearFuelSlipManagerFilters();
                    }}
                  >
                    Clear all
                  </button>
                ) : null}
              </section> : null}

              {incompleteSlipCount > 0 && fuelSlipManagerFilters.capture === 'all' && (
                <button type="button" className={styles.incompleteSlips}
                  onClick={() => setFuelSlipManagerFilters(current => ({ ...current, capture: 'needs_review' }))}>
                  <span>{incompleteSlipCount} incomplete fuel {incompleteSlipCount === 1 ? 'slip' : 'slips'}</span>
                  <strong>Review</strong>
                </button>
              )}
              <section className={styles.fuelSlipManagerPanel} aria-label="Saved fuel slips">
                <div className={styles.fuelSlipManagerList}>
                  {isLoading ? <div className={styles.fuelSlipManagerEmptyState}>Loading saved fuel slips...</div> : null}

                  {!isLoading && !recentFuelSlips.length ? (
                    <div className={styles.fuelSlipManagerEmptyState}>
                      <strong>No fuel slips yet</strong>
                      <span>Add the first slip to start building a searchable fuel history.</span>
                      {(
                        <button type="button" className={styles.primaryButton} onClick={() => openFuelSlipModal(true)}>
                          <PlusIcon className={styles.buttonIcon} />
                          <span>Add fuel slip</span>
                        </button>
                      )}
                    </div>
                  ) : null}

                  {!isLoading && recentFuelSlips.length > 0 && !visibleFuelSlipManagerSlips.length ? (
                    <div className={styles.fuelSlipManagerEmptyState}>
                      <strong>No matching fuel slips</strong>
                      <span>Try a different supplier, asset, date or status.</span>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => {
                          setFuelSlipManagerSearch('');
                          clearFuelSlipManagerFilters();
                        }}
                      >
                        Show all fuel slips
                      </button>
                    </div>
                  ) : null}

                  {!isLoading ? paginatedFuelSlipManagerSlips.map((slip) => {
                    const needsReview = fuelSlipNeedsReview(slip);
                    const deletingThisSlip = busyFuelSlipDeleteId === slip.id;
                    const isExpanded = expandedFuelSlipId === slip.id;
                    const metric = isExpanded ? assets.find(asset => asset.id === slip.assetId)?.usageMetric || slip.assetUsageMetric : undefined;
                    const reading = isExpanded ? fuelSlipReading(slip, metric) : null;
                    const ownerInsights = !desktop.workspace && !entryUrl && !scan;
                    const priceWarning = ownerInsights && fuelPriceWarning(slip, recentFuelSlips);
                    const detailsId = `fuel-slip-manager-details-${slip.id}`;

                    return (
                      <LedgerDetailsCard expanded={isExpanded} onToggle={() => setExpandedFuelSlipId((current) => current === slip.id ? null : slip.id)}
                        data-ledger-card={`fuel-slip:${slip.id}`}
                        className={`${styles.fuelSlipManagerRow} ${styles.slipLedgerCard} ${focusStyles.card} ${expandedFuelSlipId && !isExpanded ? focusStyles.muted : ''}`}
                        data-needs-review={needsReview ? 'true' : undefined}
                        key={slip.id}
                        data-expanded={isExpanded ? 'true' : undefined}
                        aria-label={`${slip.supplierName || 'Unknown supplier'} fuel slip`}
                      >
                        <div className={styles.slipLedgerHeader}>
                          <div className={styles.slipLedgerIdentity}>
                            <h3>{slip.supplierName || 'Unknown supplier'}</h3>
                            <p className={styles.slipLedgerMeta}>{slip.slipNumber ? `Slip ${slip.slipNumber} · ` : ''}{formatFuelSlipDate(slip.documentDate)}</p>
                            <p className={`${styles.slipLedgerFuel} ${styles.slipPurchaseSummary}`}>{slip.fuelType || 'Fuel not recorded'} · {formatLitres(slip.litres)}{slip.pricePerLitre !== null && (!desktop.workspace || desktop.can('viewFuelCosts')) ? ` · ${formatCurrency(slip.pricePerLitre)}/L` : ''}</p>
                            {priceWarning && <p className={styles.fuelWatch}>{priceWarning}</p>}
                            <div className={styles.slipLedgerPills}>
                              <span className={styles.slipLedgerAsset}><AssetPillIcon /><span>{fuelSlipTargetLabel(slip)}</span></span>
                          {needsReview ? (
                            <button
                              type="button"
                              className={`${styles.fuelSlipManagerStatusBadge} ${styles.fuelSlipManagerStatusReview} ${styles.fuelSlipManagerStatusAction}`}
                              onClick={() => openFuelSlipReview(slip)}
                              aria-label={`Review incomplete fuel slip from ${slip.supplierName || 'unknown supplier'} on ${formatFuelSlipDate(slip.documentDate)}`}
                            >
                              Review needed
                            </button>
                          ) : (
                            <span className={`${styles.fuelSlipManagerStatusBadge} ${needsReview ? styles.fuelSlipManagerStatusReview : ''}`} aria-label={`Status: ${fuelSlipStatusLabel(slip)}`}>
                              {slip.extractionStatus === 'extracted' ? <AutomaticFuelSlipIcon /> : <OpenFileIcon />}
                              <span>{fuelSlipStatusLabel(slip)}</span>
                            </span>
                          )}
                            </div>
                          </div>
                          <div className={styles.slipLedgerAside}>
                            <div className={styles.slipLedgerAmount}><strong>{desktop.workspace && !desktop.can('viewFuelCosts') ? <span data-desktop-hidden-value aria-label="Price restricted">R ••• •••</span> : formatCurrency(slip.totalAmount)}</strong><span>Total amount</span></div>
                            <div className={styles.slipLedgerActions}>
                              {slip.documentFileUrl ? (
                                <DocumentFileLink className={`${styles.secondaryButton} ${styles.fuelSlipManagerOpenButton}`} href={desktop.url(slip.documentFileUrl)} fuelDocument={!desktop.workspace} fuelSource={slip.documentFileUrl} target="_blank" rel="noreferrer">
                                  <OpenFileIcon className={styles.buttonIcon} />
                                  <span>Open file</span>
                                </DocumentFileLink>
                              ) : (
                                <button type="button" className={`${styles.secondaryButton} ${styles.fuelSlipManagerOpenButton}`} disabled title="No file attached to this fuel slip">
                                  <OpenFileIcon className={styles.buttonIcon} /><span>No file</span>
                                </button>
                              )}
                              <button type="button" className={styles.fuelSlipManagerExpandButton} onClick={() => setExpandedFuelSlipId((current) => current === slip.id ? null : slip.id)} aria-expanded={isExpanded} aria-controls={detailsId} aria-label={`${isExpanded ? 'Hide' : 'View'} details for ${slip.supplierName || 'unknown supplier'} on ${formatFuelSlipDate(slip.documentDate)}`}>
                                <ChevronDownIcon aria-hidden="true" /><span>{isExpanded ? 'Hide details' : 'View details'}</span>
                              </button>
                              <button type="button" className={`${styles.secondaryButton} ${styles.slipManageButton}`} aria-haspopup="dialog" onClick={() => { rememberFuelSlipManagerChildTrigger(); setManagedFuelSlip(slip); }} disabled={deletingThisSlip}>
                                <SlipManageIcon /><span>Manage</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {isExpanded ? (
                          <div className={styles.fuelSlipManagerExpanded} id={detailsId}>
                            <h4 className={styles.slipLedgerDetailsTitle}>Fuel slip details</h4>
                            <div className={`${styles.fuelSlipManagerSecondaryGrid} ${styles.fuelSlipDetailGrid} ${detailLayout.detailsGrid}`}>
                              <div className={detailLayout.detailGroup}>
                                <span>
                                  <small><FuelSlipDetailIcon kind="target" />{fuelSlipTargetTypeLabel(slip)}</small>
                                  <strong>{fuelSlipTargetLabel(slip, 'Not recorded')}</strong>
                                </span>
                                <span>
                                  <small><FuelSlipDetailIcon kind="gauge" />{reading?.label}</small>
                                  <strong>{reading?.value}</strong>
                                </span>
                                <span>
                                  <small><StorageFieldIcon kind="fuel" />Fuel levels</small>
                                  <strong>{slip.assetFuelPercentBefore == null && slip.assetFuelPercentAfter == null
                                    ? 'Not recorded'
                                    : `${formatPercent(slip.assetFuelPercentBefore)} → ${formatPercent(slip.assetFuelPercentAfter)}`}</strong>
                                </span>
                              </div>
                              <div className={detailLayout.detailGroup}>
                                <span>
                                  <small><FuelSlipDetailIcon kind="operator" />Operator</small>
                                  <strong>{slip.operatorNotApplicable ? 'N/A' : slip.operatorName || 'Not recorded'}</strong>
                                </span>
                                <span>
                                  <small><FuelSlipDetailIcon kind="work" />Activity</small>
                                  <strong>{slip.activityText || 'Not recorded'}</strong>
                                </span>
                                <span>
                                  <small><StorageFieldIcon kind="location" />Location</small>
                                  <strong>{slip.workAreaText || 'Not recorded'}</strong>
                                </span>
                              </div>
                              <div className={detailLayout.detailGroup}>
                                <span>
                                  <small><FuelSlipDetailIcon kind="card" />Payment method</small>
                                  <strong>{slip.paymentMethod || slip.cardType || (slip.cardLast4 || slip.cardNumberMasked ? 'Card' : 'Not recorded')}</strong>
                                </span>
                                <span>
                                  <small><FuelSlipDetailIcon kind="reference" />Slip reference</small>
                                  <strong>{slip.slipNumber || 'Not recorded'}</strong>
                                </span>
                                <span>
                                  <small><FuelSlipDetailIcon kind="updated" />Last updated</small>
                                  <strong>{slip.updatedAtIso ? formatFuelSlipDateTime(slip.updatedAtIso) : 'Not recorded'}</strong>
                                </span>
                              </div>
                            </div>
                            {ownerInsights && slip.assetId && <FuelAssetInsights
                              key={slip.id + slip.updatedAtIso} assetId={slip.assetId} title={slip.assetTitle}
                              metric={metric || (slip.hourMeterReading != null ? 'hours' : slip.odometerReading != null ? 'km' : '')}
                              slips={recentFuelSlips} />}
                          </div>
                        ) : null}
                      </LedgerDetailsCard>
                    );
                  }) : null}
                </div>

                {!isLoading && shouldShowFuelSlipManagerPagination ? (
                  <ListPagination
                    label="Fuel slips pagination" itemCount={visibleFuelSlipManagerSlips.length} itemLabel="slip"
                    page={safeFuelSlipManagerPage}
                    pageCount={totalFuelSlipManagerPages}
                    pageSize={fuelSlipPageSize}
                    onPageChange={setCurrentFuelSlipManagerPage}
                    onPageSizeChange={(size) => { setFuelSlipPageSize(size); setCurrentFuelSlipManagerPage(1); }}
                  />
                ) : null}
              </section>
  </>);

  return (
    <>
      {costLedgerEntry && !modalMode ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${wizardStyles.overlay} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay>
          <div className={`${styles.formModal} ${wizardStyles.dialog} ${accountStyles.modalTheme}`} role="dialog" aria-modal="true" aria-label="Open fuel slip">
            <div className={wizardStyles.header}><h2>Fuel slip</h2><button type="button" className={accountStyles.modalCloseButton} onClick={costLedgerEntry.onClose} aria-label="Close" data-modal-close="true">×</button></div>
            <div className={wizardStyles.body}><p role={notice?.tone === 'error' ? 'alert' : 'status'}>{notice?.message || 'Loading fuel slip…'}</p></div>
          </div>
        </div>
      ) : null}
      {scan && <>
        {desktop.dialog}
        {!modalMode && (openedScan && scannedTank && hasLoadedLedger ? (
          <TankScanPanel tank={scannedTank.name} title="Are you finished?">
            {finishError && <p role="alert" className={scanPanel.error}>{finishError}</p>}
            <div className={`${scanPanel.actions} ${scanPanel.confirm}`}>
              <button type="button" disabled={finishingScan} onClick={() => {
                setFinishError('');
                openManageStorageChoice(scannedTank, true);
              }}>No</button>
              <button type="button" disabled={finishingScan} className={scanPanel.primary}
                onClick={() => void finishScan(scannedTank.name)}>{finishingScan ? 'Ending…' : 'Yes'}</button>
            </div>
          </TankScanPanel>
        ) : (
          <TankScanPanel tank={scan.tankName} title="Fuel storage" onClose={() => window.location.assign('/')}>
            {isLoading || hasLoadedLedger ? <div role="status">Opening tank…</div> : <>
              {notice && <p role="alert" className={scanPanel.error}>{notice.message}</p>}
              <div className={scanPanel.actions}>
                <button type="button" onClick={scan.onAccessChange}>Change access</button>
                <button type="button" className={scanPanel.primary} onClick={() => void loadLedger()}>Retry</button>
              </div>
            </>}
          </TankScanPanel>
        ))}
      </>}
      {assetScan && <>
        {desktop.dialog}
        {!modalMode && notice && <TankScanPanel title="Record fuel" tank={assetScan.title} onClose={assetScan.exit}>
          <p role="alert" className={scanPanel.error}>{notice.message}</p>
          <div className={scanPanel.actions}><button type="button" onClick={assetScan.back}>Back</button></div>
        </TankScanPanel>}
      </>}
      {!costLedgerEntry && !scan && !assetScan ? <main className={styles.page} ref={fuelPageRef}>
        <>{desktop.dialog}{!desktop.workspace?.native && <AppHeader active="none" />}</>

        <section className={styles.shell}>
          {notice ? <div className={`${styles.notice} ${notice.tone === 'error' ? styles.noticeError : styles.noticeSuccess}`}>{notice.message}</div> : null}

          <TeamFuelEntry tanks={storages} assets={assets} onSaved={()=>loadLedger({silent:true})} />
          <section className={styles.ledgerPanel}>
            <div className={styles.panelHeader}>
              <div className={styles.pageTitleBlock}>
                <PageHelpHeading inset reserveSwitch topic={isSlipsPage ? 'fuelSlips' : 'fuelStorage'}><h1 className={historyPage ? styles.tankHistoryTitle : undefined}>{isSlipsPage ? 'FUEL SLIP TRACKING' : activeTank ? activeTank.name.toUpperCase() : 'FUEL STORAGE SYSTEM'}</h1></PageHelpHeading>
                <div className={styles.titleViewSwitch}><WorkspaceViewSwitch label={historyPage ? 'Back to Fuel Storage' : isSlipsPage ? 'Switch to Storage Tanks' : 'Switch to Fuel Slips'} onClick={switchFuelView} /></div>
              </div>

              <div className={styles.topActions}>
                <div className={styles.topActionButtons} data-four-actions={historyPage || undefined}>
                  {(
                    <button
                      type="button"
                      className={`${styles.secondaryButton} ${styles.topActionButton} ${styles.topAddButton}`}
                      disabled={historyPage && isLoading} onClick={historyPage ? () => recordMovement('fuel-batch') : isSlipsPage ? () => openFuelSlipModal(true) : openCreateStorage}
                     data-tooltip={historyPage ? 'Record fuel issued from a storage tank.' : isSlipsPage ? 'Add a fuel receipt and link it to an asset.' : 'Add a storage tank to track fuel levels and movements.'} data-tooltip-style="description">
                      <PlusIcon className={styles.buttonIcon} />
                      <span>{historyPage ? 'Record Fuel Use' : isSlipsPage ? 'Add Fuel Slip' : 'Add Storage Tank'}</span>
                    </button>
                  )}
                  {historyPage ? <button type="button"
                    className={`${styles.secondaryButton} ${styles.topActionButton} ${styles.topExclusionsButton}`}
                    disabled={isLoading} onClick={()=>recordMovement('storage-delivery')}>
                    <IconBase className={styles.buttonIcon}><path d="M2 17V5h13v12H8m7-9h4l3 5v4h-1M2 17h2m11 0h2"/><circle cx="6" cy="17" r="2"/><circle cx="19" cy="17" r="2"/></IconBase>
                    <span>Record Delivery</span>
                  </button> :
                  <button
                    type="button"
                    className={`${styles.secondaryButton} ${styles.topActionButton} ${styles.topExclusionsButton}`}
                    onClick={openExclusionsModal}
                   data-tooltip="Choose which assets count towards fuel work-use totals." data-tooltip-style="description">
                    <ExclusionIcon className={styles.buttonIcon} />
                    <span>Excluded Assets</span>
                  </button>}
                  {activeTank && <button type="button"
                    className={`${styles.secondaryButton} ${styles.topActionButton} ${styles.topHistoryButton} ${choiceTone.card}`} data-tone="purple"
                    disabled={isLoading} onClick={() => openManageStorageChoice(activeTank)}>
                    <GearIcon className={styles.buttonIcon} />
                    <span>Manage Tank</span>
                  </button>}
                  <button
                    type="button"
                    className={`${styles.secondaryButton} ${styles.topActionButton} ${styles.topReportButton}`}
                    disabled={!isSlipsPage && !hasLoadedLedger} onClick={isSlipsPage ? openFuelSlipDownloadPanel : openReportModal}
                   data-tooltip={isSlipsPage ? 'Download your fuel slip records.' : 'Download your storage tank fuel records.'} data-tooltip-style="description">
                    <DownloadIcon className={styles.buttonIcon} />
                    <span>Download</span>
                  </button>
                </div>

                {!historyPage && <div className={styles.slipSearchRow}>
                <label className={styles.searchWrap}>
                  <SearchIcon className={styles.searchIcon} />
                  <input
                    type="search"
                    className={styles.searchInput}
                    value={isSlipsPage ? fuelSlipManagerSearch : searchText}
                    onChange={(event) => isSlipsPage ? setFuelSlipManagerSearch(event.target.value) : setSearchText(event.target.value)}
                    placeholder={isSlipsPage ? 'Search supplier, asset or slip number...' : 'Search by storage name, type or serial'}
                    aria-label={isSlipsPage ? 'Search saved fuel slips' : 'Search by storage name, type or serial'}
                  />
                  {(isSlipsPage ? fuelSlipManagerSearch.trim() : hasActiveSearch) ? (
                    <button type="button" className={styles.clearSearchButton} onClick={isSlipsPage ? () => setFuelSlipManagerSearch('') : clearSearch} aria-label="Clear search">
                      ×
                    </button>
                  ) : null}
                </label>
                  {isSlipsPage ? <button type="button" className={styles.slipFilterButton} onClick={openFuelSlipManagerFilterPanel} data-tooltip="Filter fuel slips to narrow your search." data-tooltip-style="description">
                    <FilterIcon className={styles.buttonIcon} /><span>Filter</span>
                  </button> : null}
                </div>}
              </div>
            </div>

            {!historyPage && <CaptureRequestStatusList
              requests={captureRequests}
              title="Fuel slips being captured"
              onRetract={retractCaptureRequest}
            />}

            {activeTank ? <StorageHistory reportRef={historyReportRef} assets={reportAssets} issueAssets={assets}
              balance={<><TankBalance storage={activeTank} history />{storageWarnings(activeTank)}</>}
              purchases={desktop.workspace && !desktop.can('viewFuelCosts') ? undefined : purchases} months={fuelSlipManagerMonthOptions} key={activeTank.id} tank={activeTank} fuelType={formatFuelType(activeTank.fuelType)}
              focusId={storageFillId || ''} refresh={()=>void loadLedger({silent:true})}
              icons={{search:<SearchIcon className={styles.searchIcon}/>,filter:<FilterIcon className={styles.buttonIcon}/>,manage:<SlipManageIcon/>,
                file:<OpenFileIcon className={styles.buttonIcon}/>,expand:<ChevronDownIcon aria-hidden="true"/>,activity:<AssetPillIcon/>}}
              insights={item => <FuelAssetInsights key={item.id+item.tankRevision} assetId={item.assetId} title={item.assetTitle || assets.find(asset => asset.id === item.assetId)?.title || item.assetSerialNumber || 'Linked asset'}
                metric={assets.find(asset => asset.id === item.assetId)?.usageMetric || item.assetUsageMetric}
                slips={recentFuelSlips} />}
            /> : isSlipsPage ? <section className={styles.fuelSlipTrackingPage} aria-label="Fuel slip tracking">{fuelSlipResults}</section> : (<>
            {storageFillId && fillAssetId && !scan && !assetScan && !desktop.workspace &&
              <StorageFillReview key={storageFillId + fillAssetId} id={storageFillId} assetId={fillAssetId}
                tanks={storages.map(tank => tank.id)} onManage={id => {
                  const tank = storages.find(item => item.id === id);
                  if (tank) showHistory(true,tank.id,storageFillId);
                }} />}
            {!isLoading && !storages.length ? (
              <div className={styles.emptyState}>
                <strong>No fuel storage yet.</strong>
                <span>{'Add your first tank, bowser or storage unit.'}</span>
                {(
                  <button type="button" className={styles.primaryButton} onClick={openCreateStorage}>
                    <PlusIcon className={styles.buttonIcon} />
                    <span>Add Storage Tank</span>
                  </button>
                )}
              </div>
            ) : null}

            {!isLoading && storages.length > 0 && visibleStorages.length === 0 ? (
              <div className={styles.emptyState}>
                <strong>No storage matches the search.</strong>
                <button type="button" className={styles.secondaryButton} onClick={clearSearch}>
                  Clear Search
                </button>
              </div>
            ) : null}

            <div className={styles.storageList}>
              {pagedStorages.map((storage) => {
                const storageIsLow = isLowStorage(storage);
                const dipstickNoteText = getDipstickNote(storage);
                const balanceNeedsChecking = Boolean(storage.balanceNeedsChecking || storage.balanceVerificationStatus === 'needs_check');
                const hasStorageWarning = storageIsLow || Boolean(dipstickNoteText) || balanceNeedsChecking;

                return (
                  <article key={storage.id} data-open-tank={canViewHistory || undefined} className={`${styles.storageCard} ${hasStorageWarning ? styles.storageCardLow : ''}`}>
                    <div className={styles.storageInfo}>
                      <div className={styles.storageHeadingRow}>
                        <div className={styles.storageTitleBlock}>
                          <h2>{storage.name}</h2>
                        </div>
                      </div>
                      <TankBalance storage={storage} />
                    </div>

                    <div className={styles.storageHeaderAside}>
                      <div className={styles.unitActions}>
                        {canViewHistory ? <button type="button" className={styles.openTank}
                          aria-label={`Open ${storage.name}`} disabled={isSaving} onClick={() => showHistory(true, storage.id)}>
                          <span>Open tank</span>
                          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M10 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-8M3 12h12m-5-5 5 5-5 5" />
                          </svg>
                        </button> : <>
                        <button type="button" className={styles.unitButton} onClick={() => openQrModal(storage)} disabled={isSaving}>
                          <QrIcon className={styles.buttonIcon}/><span>QR Code</span>
                        </button>
                        <button type="button" className={`${styles.unitButton} ${styles.manageUnitButton}`} onClick={() => openManageStorageChoice(storage)} disabled={isSaving} data-tooltip="Manage this tank, history, access and reports." data-tooltip-style="description">
                          <GearIcon className={styles.buttonIcon} />
                          <span>Manage</span>
                        </button>
                        <button
                          type="button"
                          className={`${styles.unitButton} ${styles.changePinButton}`}
                          onClick={() => openPin(storage)}
                          disabled={isSaving}
                        >
                          <LockIcon className={styles.buttonIcon} />
                          <span>QR PIN</span>
                        </button>
                        <button type="button" className={`${styles.unitButton} ${styles.deleteUnitButton}`} onClick={() => setDeleteCandidateStorage(storage)} disabled={isSaving}>
                          <TrashIcon className={styles.buttonIcon} />
                          <span>Archive Unit</span>
                        </button>
                        </>}
                      </div>
                    </div>

                    {hasStorageWarning && (canViewHistory
                      ? <strong className={styles.warningSummary}>{[
                          storageIsLow && 'Low fuel', balanceNeedsChecking && 'Balance needs checking', dipstickNoteText && 'Dipstick note',
                        ].filter(Boolean).join(' · ')}</strong>
                      : storageWarnings(storage))}
                  </article>
                );
              })}
            </div>

            {!isLoading && visibleStorages.length > 0 ? <ListPagination
              label="Fuel ledger pagination" itemCount={visibleStorages.length} itemLabel="storage unit"
              page={safeStoragePage}
              pageCount={storagePages}
              pageSize={storagePageSize}
              onPageChange={setStoragePage}
              onPageSizeChange={(size) => { setStoragePageSize(size); setStoragePage(1); }}
            /> : null}
            </>)}
          </section>
        </section>

        <nav className={styles.mobileQuickActions} aria-label="Fuel quick actions">
          {(
            <button type="button" className={styles.mobileQuickButton} disabled={historyPage && isLoading} onClick={historyPage ? () => recordMovement('fuel-batch') : isSlipsPage ? () => openFuelSlipModal(true) : openCreateStorage}>
              <PlusIcon className={styles.buttonIcon} />
              <span>{historyPage ? 'Record Fuel Use' : 'Add'}</span>
            </button>
          )}
          <button type="button" className={styles.mobileQuickButton} onClick={switchFuelView}>
            {isSlipsPage || historyPage ? <StorageViewIcon className={styles.buttonIcon} /> : <FuelSlipsIcon className={styles.buttonIcon} />}
            <span>{historyPage ? 'Back to Fuel Storage' : isSlipsPage ? 'Switch to Storage' : 'Switch to Fuel Slips'}</span>
          </button>
          {activeTank && <button type="button" className={styles.mobileQuickButton} onClick={()=>openManageStorageChoice(activeTank)}>Manage Tank</button>}
          {historyPage ? <button type="button" className={styles.mobileQuickButton} onClick={()=>recordMovement('storage-delivery')}>Record Delivery</button>
          : <button type="button" className={styles.mobileQuickButton} onClick={openExclusionsModal} data-tooltip="Choose which assets count towards fuel work-use totals." data-tooltip-style="description">
            <ExclusionIcon className={styles.buttonIcon} />
            <span>Excluded Assets</span>
          </button>}
          <button type="button" className={styles.mobileQuickButton} disabled={!isSlipsPage && !hasLoadedLedger} onClick={isSlipsPage ? openFuelSlipDownloadPanel : openReportModal} data-tooltip={isSlipsPage ? 'Download your fuel slip records.' : 'Download your storage tank fuel records.'} data-tooltip-style="description">
            <DownloadIcon className={styles.buttonIcon} />
            <span>Reports</span>
          </button>
        </nav>
      </main> : null}

      {modalMode === 'manage-storage-choice' && selectedStorage && !deleteCandidateStorage ? (
        <ManageFuelStorageChoiceModal
          storage={selectedStorage}
          scanActions={scan ? {
            issue: !desktop.workspace || desktop.can('recordFuelIssues'),
            reading: !desktop.workspace || desktop.can('refillFuel') ? () => openReconcileBalance(selectedStorage) : undefined,
          } : undefined}
          menu={canViewHistory && !scanMenu ? {
            reading:()=>openReconcileBalance(selectedStorage),
            qr:()=>openQrModal(selectedStorage),
            pin:()=>openPin(selectedStorage),
            archive:()=>setDeleteCandidateStorage(selectedStorage),
          } : undefined}
          onClose={dismissModal}
          fuelTypeLabel={formatFuelType(selectedStorage.fuelType)}
          onManage={() => openEditStorage(selectedStorage)}
          onAdjust={() => openEditStorage(selectedStorage, 'adjust')}
          onMissingEntry={() => scan || assetScan || desktop.workspace ? openMissingFuelEntry(selectedStorage) : setModalMode('fuel-batch')}
          onReport={scanMenu || canViewHistory ? undefined : () => openStorageReport(selectedStorage)}
        />
      ) : null}

      {(modalMode === 'pick-history' || modalMode === 'pick-report') &&
        <TankPicker lastTank={lastTank} tanks={storages} downloading={modalMode === 'pick-report'} close={closeModal}
          choose={tank => {
            if (modalMode === 'pick-report') openStorageReport(tank);
            else if (tank) showHistory(true,tank.id);
          }}/>}

      {modalMode === 'storage-delivery' && selectedStorage && !scan && !assetScan && !desktop.workspace && !entryUrl &&
        <StorageMovements tank={selectedStorage} back={historyPage ? closeModal : () => setModalMode('manage-storage-choice')}
          close={closeModal} refresh={() => void loadLedger({silent:true})} />}

      {modalMode === 'fuel-batch' && selectedStorage && (
        <FuelBatch draftScope={draftScope} storage={selectedStorage} history={recentEvents} assets={includedFuelAssets}
          onSingle={() => openMissingFuelEntry(selectedStorage)}
          onBack={canViewHistory ? closeModal : () => setModalMode('manage-storage-choice')} onClose={closeModal}
          onSaved={count => {
            closeModal();
            setNotice({tone:'success', message: count + ' fuel entries saved.'});
            void loadLedger({silent:true});
          }}
        />
      )}

      {modalMode === 'missing-entry' && selectedStorage ? (
        <MissingFuelEntryModal
          storage={selectedStorage}
          fuelTypeLabel={formatFuelType(selectedStorage.fuelType)}
          initialAssetId={assetScan || pastFuel ? initialAssetId : scan?.assetId}
          historicalAssetId={pastFuel ? initialAssetId : undefined}
          scanHeaders={scanHeaders}
          tankEndpoint={scan?.endpoint}
          assetEntryUrl={entryUrl}
          autoReturn={Boolean(assetScan)}
          workChoices={entryUrl || scan?.endpoint ? scanChoices : undefined}
          purchases={scan?.endpoint || desktop.workspace && !desktop.can('viewFuelCosts') ? undefined : purchases}
          assets={historicalEntryAssets}
          addedByLabel={addedByLabel}

          onClose={dismissModal}
          onExit={historyPage ? dismissModal : exitFuelFlow}
          onDone={assetScan?.saved ?? (scan || canViewHistory ? exitFuelFlow : dismissModal)}
          onLedgerUpdated={applyLedgerData}
          onReconcile={() => openReconcileBalance(selectedStorage)}
        />
      ) : null}

      {modalMode === 'reconcile-balance' && selectedStorage ? (
        <ReconcileFuelBalanceModal
          fuelTypeLabel={formatFuelType(selectedStorage.fuelType)}
          scanHeaders={scanHeaders}
          tankEndpoint={scan?.endpoint}
          storage={selectedStorage}

          onClose={dismissModal}
          readingOnly={Boolean(scan) || historyPage && !selectedStorage.balanceNeedsChecking && selectedStorage.balanceVerificationStatus !== 'needs_check'}
          onExit={historyPage ? dismissModal : exitFuelFlow}
          onDone={scan || historyPage ? exitFuelFlow : dismissModal}
          onLedgerUpdated={(data: MissingFuelLedgerPayload) => {
            applyLedgerData(data);
            setNotice({ tone: 'success', message: selectedStorage.balanceNeedsChecking ? 'Tank balance reconciled.' : 'Physical reading saved.' });
          }}
        />
      ) : null}

      {modalMode === 'exclusions' ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop}`} data-website-overlay role="dialog" aria-modal="true" aria-label="Excluded Assets">
          <div className={`${styles.assetModal} ${styles.exclusionsModal} ${styles.accountFuelModal} ${accountStyles.modalTheme} ${!isExclusionEditorOpen ? pickerStyles.modal : ''}`} data-asset-choice-surface="true" data-asset-choice-modal="true">
            <StepFeedback key={isExclusionEditorOpen ? 'confirm' : exclusionGroup ?? 'groups'}
              label={isExclusionEditorOpen ? 'Confirm changes' : exclusionGroup === 'included' ? 'Included assets' : 'Excluded assets'} />
            <div className={styles.modalHeader} data-asset-choice-header="true">
              <div>
                <h2>
                  {isExclusionEditorOpen
                    ? exclusionSelectionAction === 'exclude' ? 'Confirm Fuel Exclusions' : 'Confirm Work-use Inclusion'
                    : exclusionGroup === null ? 'Excluded Assets' : exclusionGroup === 'included' ? 'Included assets' : 'Excluded assets'}
                </h2>
                <p>
                  {isExclusionEditorOpen
                    ? `${selectedExclusionAssets.length} ${selectedExclusionAssets.length === 1 ? 'asset' : 'assets'} selected.`
                    : exclusionGroup === null ? 'Choose which assets you want to manage.' : exclusionGroup === 'included' ? 'Select assets to exclude from work-use totals.' : 'Select assets to include in work-use totals again.'}
                </p>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={dismissModal} aria-label="Close exclusions" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>
            <div className={styles.modalDivider} />

            {notice ? <div className={`${styles.exclusionNotice} ${notice.tone === 'error' ? styles.noticeError : styles.noticeSuccess}`}>{notice.message}</div> : null}

            {exclusionGroup === null ? (
              <div className={styles.exclusionChoiceGrid}>
                <button type="button" className={`${styles.exclusionChoiceCard} ${tone.card}`} data-tone="green" onClick={() => chooseExclusionGroup('included')}>
                  <span className={`${styles.exclusionChoiceIcon} ${tone.icon}`} aria-hidden="true"><IconBase><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></IconBase></span>
                  <strong>Included</strong>
                  <small>Assets counting towards work use.</small>
                  <span className={styles.exclusionChoiceCount}>{assets.filter((asset) => !asset.disposed && !asset.workUseExcluded).length} assets</span>
                </button>
                <button type="button" className={`${styles.exclusionChoiceCard} ${tone.card}`} data-tone="red" onClick={() => chooseExclusionGroup('excluded')}>
                  <span className={`${styles.exclusionChoiceIcon} ${tone.icon}`} aria-hidden="true"><ExclusionIcon /></span>
                  <strong>Excluded</strong>
                  <small>Assets outside work-use totals.</small>
                  <span className={styles.exclusionChoiceCount}>{assets.filter((asset) => !asset.disposed && asset.workUseExcluded).length} assets</span>
                </button>
              </div>
            ) : isExclusionEditorOpen ? (
              <div className={styles.exclusionEditor}>
                <div className={styles.exclusionEditorHeading}>
                  <h3>{exclusionSelectionAction === 'exclude' ? 'Exclude these assets from work-use totals?' : 'Include these assets in work-use totals again?'}</h3>
                  <p>
                    Fuel movement and tank balances will stay unchanged. Only the work-use classification changes, and the change is kept in history.
                  </p>
                </div>
                <div className={styles.exclusionSelectedAssets}>
                  {selectedExclusionAssets.map((asset) => (
                    <div key={asset.id}>
                      <strong>{asset.title}</strong>
                      {asset.detailLine && <small>{asset.detailLine}</small>}
                    </div>
                  ))}
                </div>
                {exclusionSelectionAction === 'exclude' ? (
                  <label className={styles.exclusionReasonField}>
                    <span>Reason for all selected assets</span>
                    <input
                      {...exclusionGuide.field('reason')}
                      value={exclusionReason}
                      onChange={(event) => setExclusionReason(event.target.value)}
                      placeholder="Example: Generator serving normal houses"
                      maxLength={500}
                      autoFocus
                    />
                    {exclusionGuide.hint('reason') ?? <small>Only exclude an asset when its fuel is fully outside work use.</small>}
                  </label>
                ) : (
                  <div className={styles.exclusionReasonSummary}>
                    <span>What will happen</span>
                    <strong>The selected assets will count as work use again. Their previous exclusion reasons remain available in change history.</strong>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className={`${styles.pickerToolbar} ${styles.exclusionPickerToolbar}`} data-asset-choice-toolbar="true">
                  <input
                    value={exclusionSearch}
                    onChange={(event) => setExclusionSearch(event.target.value)}
                    placeholder="Search assets..."
                    aria-label="Search saved assets for fuel exclusions"
                  />
                  <button
                    type="button"
                    className={`${styles.secondaryButton} ${styles.exclusionSelectAllButton}`}
                    onClick={toggleAllVisibleExclusionAssets}
                    disabled={!bulkSelectableExclusionAssets.length}
                    aria-pressed={areAllBulkSelectableExclusionAssetsSelected}
                    aria-label={areAllBulkSelectableExclusionAssetsSelected
                      ? 'Unselect all shown assets'
                      : exclusionSelectionAction === 'include'
                        ? 'Select all shown excluded assets to include again'
                        : 'Select all shown assets to exclude'}
                  >
                    {areAllBulkSelectableExclusionAssetsSelected
                      ? `Unselect shown (${bulkSelectableExclusionAssets.length})`
                      : exclusionSelectionAction === 'include'
                        ? `Select all excluded (${bulkSelectableExclusionAssets.length})`
                        : `Select all shown (${bulkSelectableExclusionAssets.length})`}
                  </button>
                  <button type="button" className={styles.secondaryButton} onClick={() => setExclusionSearch('')}>Clear</button>
                </div>
                <div className={styles.assetList} data-asset-choice-list="true">
                  {isLoading ? <div className={styles.emptyState}>Loading saved assets...</div> : filteredExclusionAssets.length ? filteredExclusionAssets.map((asset) => {
                    const isSelected = selectedExclusionAssetIdSet.has(asset.id);
                    return (
                      <button
                        type="button"
                        key={asset.id}
                        className={styles.assetRow}
                        onClick={() => toggleExclusionAsset(asset)}
                        aria-pressed={isSelected}
                        data-asset-choice-row="true"
                        data-asset-choice-selected={isSelected ? 'true' : undefined}
                      >
                        <span className={styles.assetInfo} data-asset-choice-copy="true">
                          <strong>{asset.title}</strong>
                          {asset.detailLine && <small data-asset-choice-meta="true">{asset.detailLine}</small>}
                          <AssetPickerDetail>{asset.workUseExcluded ? asset.workUseExclusionReason || 'Not used for work purposes' : 'Fuel entries currently count as work use'}</AssetPickerDetail>
                          <AssetSerialNumber value={asset.serialNumber} />
                        </span>
                        <span className={styles.assetValue} data-asset-choice-value="true">
                          <span className={`${pickerStyles.select} ${pickerStyles.multi}`}>
                            <i aria-hidden="true">{isSelected ? '✓' : ''}</i>
                            <strong>{isSelected ? 'Selected' : asset.workUseExcluded ? 'Include again' : 'Exclude'}</strong>
                          </span>
                        </span>
                      </button>
                    );
                  }) : <div className={styles.emptyState}>{exclusionSearch ? 'No matching assets found.' : exclusionGroup === 'excluded' ? 'No excluded assets.' : 'No included assets.'}</div>}
                </div>
              </>
            )}

            <div className={styles.modalFooter} data-asset-choice-footer="true">
              {exclusionGroup === null ? (
                <button type="button" className={styles.secondaryButton} onClick={dismissModal}>Close</button>
              ) : isExclusionEditorOpen ? (
                <>
                  <button type="button" className={styles.secondaryButton} onClick={() => setIsExclusionEditorOpen(false)} disabled={Boolean(busyExclusionAssetId)}>Back</button>
                  <button
                    type="button"
                    className={`${styles.primaryButton} ${exclusionGuide.action} ${exclusionSelectionAction === 'exclude' ? styles.exclusionDangerButton : ''}`}
                    onClick={() => void updateSelectedAssetWorkUseExclusions()}
                    disabled={Boolean(busyExclusionAssetId)}
                  >
                    {busyExclusionAssetId
                      ? 'Saving...'
                      : exclusionSelectionAction === 'exclude'
                        ? `Exclude ${selectedExclusionAssets.length} ${selectedExclusionAssets.length === 1 ? 'asset' : 'assets'}`
                        : `Include ${selectedExclusionAssets.length} ${selectedExclusionAssets.length === 1 ? 'asset' : 'assets'}`}
                  </button>
                </>
              ) : (
                <>
                  <span className={styles.exclusionSelectionCount} aria-live="polite">
                    {selectedExclusionAssets.length
                      ? `${selectedExclusionAssets.length} selected to ${exclusionSelectionAction === 'include' ? 'include again' : 'exclude'}`
                      : 'Select one or more assets'}
                  </span>
                  {selectedExclusionAssets.length ? (
                    <button type="button" className={styles.secondaryButton} onClick={() => setSelectedExclusionAssetIds([])}>Clear selection</button>
                  ) : null}
                  <button type="button" className={styles.secondaryButton} onClick={() => chooseExclusionGroup(null)}>Back</button>
                  <button type="button" className={`${styles.primaryButton} ${fuelNext}`} data-asset-choice-action="primary" onClick={openExclusionEditor} disabled={!selectedExclusionAssets.length}>
                    {selectedExclusionAssets.length
                      ? exclusionSelectionAction === 'exclude'
                        ? `Review exclusions (${selectedExclusionAssets.length})`
                        : `Review inclusions (${selectedExclusionAssets.length})`
                      : 'Review selection'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {modalMode === 'fuel-slip-menu' ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true" aria-label="Fuel slips">
          <div
            className={`${styles.downloadModal} ${styles.sourceChoiceModal} ${styles.fuelSlipChoiceModal} ${styles.fuelSlipMenuModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}
            data-fuel-slip-choice-modal="menu"
          >
            <div className={styles.modalHeader}>
              <div>
                <h2>Fuel slips</h2>
                <p>Review saved fuel slips or add one to an included asset.</p>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={dismissModal} aria-label="Close fuel slips" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>
            <div className={styles.modalDivider} />
            <WholeRowGrid className={styles.sourceChoiceGrid}>
              <button type="button" className={`${styles.sourceChoiceOption} ${styles.fuelSlipChoiceOption}`} onClick={openFuelSlipManager}>
                <span className={styles.choiceGraphic}>
                  <FuelSlipsIcon />
                </span>
                <span className={styles.choiceTitleBlock}>
                  <strong>Manage fuel slips</strong>
                  <small>Review, download or delete saved slips.</small>
                </span>
                <span className={styles.fuelSlipChoiceArrow} aria-hidden="true">
                  <ChevronRightIcon />
                </span>
              </button>
              <button type="button" className={`${styles.sourceChoiceOption} ${styles.fuelSlipChoiceOption}`} onClick={() => openFuelSlipModal()}>
                <span className={styles.choiceGraphic}>
                  <PlusIcon />
                </span>
                <span className={styles.choiceTitleBlock}>
                  <strong>Add fuel slip</strong>
                  <small>Capture a new slip manually or from a file.</small>
                </span>
                <span className={styles.fuelSlipChoiceArrow} aria-hidden="true">
                  <ChevronRightIcon />
                </span>
              </button>
            </WholeRowGrid>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.secondaryButton} onClick={dismissModal}>Cancel</button>
            </div>
          </div>
        </div>
      ) : null}

      {modalMode === 'fuel-slip-manager' && !isSlipsPage ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${styles.fuelSlipManagerBackdrop} ${styles.accountFuelBackdrop}`} data-website-overlay>
          <div
            className={`${styles.fuelSlipManagerModal} ${wizardStyles.dialog} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="fuel-slip-manager-title"
            aria-hidden={isFuelSlipManagerChildDialogOpen ? true : undefined}
          >
            <div className={`${styles.fuelSlipManagerHeader} ${wizardStyles.header}`}>
              <div className={`${wizardStyles.headerText} ${styles.fuelSlipManagerHeaderCopy}`}>
                <h2 id="fuel-slip-manager-title">Manage fuel slips</h2>
                <p>Review fuel purchases and their linked assets.</p>
              </div>
              <button type="button" className={`${styles.closeButton} ${wizardStyles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={dismissModal} aria-label="Close manage fuel slips" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>

            <div className={`${styles.fuelSlipManagerBody} ${wizardStyles.body}`} ref={fuelSlipManagerListRef}>
              <section className={styles.fuelSlipManagerToolbar} aria-label="Fuel slip manager controls">
                <label className={styles.searchWrap}>
                  <SearchIcon className={styles.searchIcon} />
                  <input
                    type="search"
                    className={styles.searchInput}
                    value={fuelSlipManagerSearch}
                    onChange={(event) => setFuelSlipManagerSearch(event.target.value)}
                    placeholder="Search supplier, target, slip or transaction number..."
                    aria-label="Search saved fuel slips"
                  />
                  {fuelSlipManagerSearch.trim() ? (
                    <button type="button" className={styles.clearSearchButton} onClick={() => setFuelSlipManagerSearch('')} aria-label="Clear fuel slip search">
                      ×
                    </button>
                  ) : null}
                </label>

                <div className={styles.fuelSlipManagerToolbarButtons}>
                  {(
                    <button type="button" className={`${styles.secondaryButton} ${styles.fuelSlipManagerToolbarButton} ${styles.fuelSlipManagerAddButton}`} onClick={() => openFuelSlipModal(true)}>
                      <PlusIcon className={styles.buttonIcon} />
                      <span>Add fuel slip</span>
                    </button>
                  )}
                  <button type="button" className={`${styles.secondaryButton} ${styles.fuelSlipManagerToolbarButton} ${styles.fuelSlipManagerFilterButton}`} onClick={openFuelSlipManagerFilterPanel} data-tooltip="Filter fuel slips to narrow your search." data-tooltip-style="description">
                    <FilterIcon className={styles.buttonIcon} />
                    <span>Filter</span>
                    {activeFuelSlipManagerFilterCount ? <strong>{activeFuelSlipManagerFilterCount}</strong> : null}
                  </button>
                  <button
                    type="button"
                    className={`${styles.primaryButton} ${styles.fuelSlipManagerToolbarButton} ${styles.fuelSlipManagerDownloadButton}`}
                    onClick={openFuelSlipDownloadPanel}
                    disabled={!recentFuelSlips.length}
                   data-tooltip="Download your fuel slip records." data-tooltip-style="description">
                    <DownloadIcon className={styles.buttonIcon} />
                    <span>Download</span>
                  </button>
                </div>
              </section>

              {fuelSlipResults}
            </div>
          </div>
        </div>
      ) : null}

      {(modalMode === 'fuel-slip-manager' || isSlipsPage) && managedFuelSlip ? (
        <FuelManageMenu dialogRef={fuelSlipManagerChildDialogRef}
          subtitle={(managedFuelSlip.supplierName || 'Fuel slip') + ' · ' + formatFuelSlipDate(managedFuelSlip.documentDate)}
          review={fuelSlipNeedsReview(managedFuelSlip)}
          dismiss={() => setManagedFuelSlip(null)} close={exitFuelFlow}
          edit={() => { setManagedFuelSlip(null); openFuelSlipReview(managedFuelSlip); }}
          remove={() => {
            const trigger = fuelSlipManagerChildTriggerRef.current;
            setManagedFuelSlip(null);
            openFuelSlipDeleteConfirm(managedFuelSlip);
            fuelSlipManagerChildTriggerRef.current = trigger;
          }} />
      ) : null}

      {(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipManagerFilterOpen ? (
        <FilterFlow title="Filter fuel slips"
          headerProgress={(index, count) => <RecordingProgress index={index} count={count} />}
          onClose={closeFuelSlipManagerFilterPanel} onClear={clearFuelSlipManagerFilters} onApply={applyFuelSlipManagerFilters} dialogRef={fuelSlipManagerChildDialogRef}>
          <FilterQuestion
            assetPicker={{title: "Choose asset for fuel slip filters", assets: reportAssets.map(asset=>({...asset,id:`asset:${asset.id}`}))}}
            label="Which asset?"
            value={draftFuelSlipManagerFilters.targetKey}
            options={fuelSlipManagerTargetOptions}
            searchable
            searchPlaceholder="Search saved assets"
            noMatchesLabel="No matching targets found"
            onChange={(value) => setDraftFuelSlipManagerFilters((current) => ({ ...current, targetKey: value }))}
          />
          <FilterQuestion
            label="Which year?"
            presentation="year" value={draftFuelSlipManagerFilters.year}
            options={fuelSlipManagerYearOptions}
            onChange={(value) => setDraftFuelSlipManagerFilters((current) => ({ ...current, year: value }))}
          />
          <FilterQuestion
            label="Which month?"
            presentation="month" year={draftFuelSlipManagerFilters.year} value={draftFuelSlipManagerFilters.month}
            options={fuelSlipManagerMonthOptions}
            onChange={(value) => setDraftFuelSlipManagerFilters((current) => ({ ...current, month: value }))}
          />
        </FilterFlow>
      ) : null}

      {(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipDownloadOpen ? <ReportDownloadFlow pdfOnly={Boolean(desktop.workspace)} instantDownload compactTimeline title="Fuel slip reports" allLabel="All fuel slips" scopeKind="fuelSlips" assets={reportAssets}
        currentResults={activeFuelSlipManagerRefinementCount ? {
          description: [...activeFuelSlipManagerFilterChips.map(chip=>chip.label),fuelSlipManagerSearch.trim() && 'Search: “'+fuelSlipManagerSearch.trim()+'”'].filter(Boolean).join(' · '),
          empty: !visibleFuelSlipManagerSlips.length,
          download: format => {
            const {targetKey,year,month,capture} = fuelSlipManagerFilters;
            const assetId = targetKey.startsWith('asset:') ? targetKey.slice(6) : 'all';
            // The export API accepts IDs for searches and other selections it cannot express as filters.
            return downloadSlips(format,assetId, fuelSlipManagerSearchTerm || targetKey === 'asset' || (year === 'all' && month !== 'all')
              ? {ids:visibleFuelSlipManagerSlips.map(slip=>slip.id)}
              : {filters:{assetId,year,month,capture}});
          },
        } : undefined}
        onExit={closeFuelSlipDownloadPanel} onClose={closeFuelSlipDownloadPanel}
        onDownload={selection => downloadSlips(selection.format,selection.assetId,{filters:{assetId:selection.assetId,year:selection.year,month:selection.month,capture:'all'}})} /> : null}

      {(modalMode === 'fuel-slip-manager' || isSlipsPage) && historyFuelSlip ? (
        <div className={`${styles.fuelSlipSubModalBackdrop} ${styles.accountFuelBackdrop}`} data-website-overlay>
          <div className={`${styles.fuelSlipFilterModal} ${styles.fuelHistoryModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`} ref={fuelSlipManagerChildDialogRef} role="dialog" aria-modal="true" aria-labelledby="fuel-slip-history-title">
            <div className={styles.modalHeader}>
              <div>
                <h2 id="fuel-slip-history-title">Change history</h2>
                <p>{historyFuelSlip.supplierName || 'Fuel slip'} · {formatFuelSlipDate(historyFuelSlip.documentDate)}</p>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={exitFuelFlow} aria-label="Close change history" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>
            <div className={styles.modalDivider} />
            <div className={styles.fuelHistoryList}>
              {isFuelHistoryLoading ? <div className={styles.fuelSlipManagerEmptyState}>Loading change history...</div> : null}
              {fuelHistoryError ? <div className={`${styles.exclusionNotice} ${styles.noticeError}`}>{fuelHistoryError}</div> : null}
              {!isFuelHistoryLoading && !fuelHistoryError && !fuelHistoryEvents.length ? (
                <div className={styles.fuelSlipManagerEmptyState}>No recorded changes yet.</div>
              ) : null}
              {fuelHistoryEvents.map((event) => (
                <article className={styles.fuelHistoryRow} key={event.id}>
                  <div>
                    <strong>{event.action === 'created' ? 'Created' : event.action === 'updated' ? 'Corrected' : event.action === 'deleted' ? 'Deleted' : event.action === 'voided' ? 'Voided' : event.action}</strong>
                    <span>{formatFuelSlipDateTime(event.createdAtIso)}</span>
                  </div>
                  <p>{event.actorName || event.actorEmail || 'Account user'}{event.reason ? ` · ${event.reason}` : ''}</p>
                </article>
              ))}
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.secondaryButton} onClick={closeFuelSlipHistory}>Close</button>
            </div>
          </div>
        </div>
      ) : null}

      {(modalMode === 'fuel-slip-manager' || isSlipsPage) && deleteCandidateFuelSlip ? (
        <div className={`${styles.modalOverlay} ${styles.confirmDeleteOverlay} ${styles.fuelSlipDeleteOverlay} ${styles.accountFuelBackdrop}`} data-website-overlay>
          <div className={`${styles.deleteConfirmModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`} ref={fuelSlipManagerChildDialogRef} role="alertdialog" aria-modal="true" aria-labelledby="fuel-slip-delete-title" aria-describedby="fuel-slip-delete-copy">
            <button
              type="button"
              className={`${styles.deleteConfirmCloseButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
              onClick={exitFuelFlow}
              aria-label="Close delete fuel slip confirmation"
              disabled={busyFuelSlipDeleteId === deleteCandidateFuelSlip.id}
              data-modal-close="true"
            ><span aria-hidden="true">×</span></button>

            <div className={styles.deleteConfirmContent}>
              <h3 id="fuel-slip-delete-title">Delete this fuel slip?</h3>
              <p id="fuel-slip-delete-copy">
                This fuel slip will be permanently deleted. This action cannot be undone.
              </p>

              <div className={styles.deleteConfirmAsset}>
                <span>Selected fuel slip</span>
                <strong>Supplier: {deleteCandidateFuelSlip.supplierName || 'Unknown supplier'}</strong>
                <small>
                  Target: {fuelSlipTargetLabel(deleteCandidateFuelSlip)} · Date: {formatFuelSlipDate(deleteCandidateFuelSlip.documentDate)} · Litres: {formatLitres(deleteCandidateFuelSlip.litres)} · Total amount: {formatCurrency(deleteCandidateFuelSlip.totalAmount)}
                </small>
              </div>

              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setDeleteCandidateFuelSlip(null)} disabled={busyFuelSlipDeleteId === deleteCandidateFuelSlip.id}>
                  Cancel
                </button>

                <button type="button" className={`${styles.primaryButton} ${styles.deleteConfirmButton}`} onClick={confirmVoidFuelSlip} disabled={busyFuelSlipDeleteId === deleteCandidateFuelSlip.id}>
                  <span>{busyFuelSlipDeleteId === deleteCandidateFuelSlip.id ? 'Deleting…' : 'Yes, delete'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {(modalMode === 'add-fuel-choice' || modalMode === 'asset-storage-choice') && quickLaunchAsset ? (
        <AssetFuelChooser quickLaunchAsset={quickLaunchAsset} storages={storages} pastFuel={pastFuel}
          onTank={assetScan || pastFuel ? openMissingFuelEntry : undefined}
          choosingStorage={modalMode === 'asset-storage-choice'}
          onSlip={() => setModalMode('fuel-slip')} onStorage={() => setModalMode('asset-storage-choice')}
          onBack={dismissModal} onCancel={closeModal} />
      ) : null}

      {modalMode === 'slip-batch' && (
        <FuelBatch draftScope={draftScope} slips assets={includedFuelAssets}
          history={recentFuelSlips.filter(s => s.targetType === 'asset' && s.recordStatus === 'active' && !s.reviewRequired)}
          onBack={() => setModalMode('fuel-slip')}
          onClose={() => closeFuelSlipFlow({ force: true })}
          onSaved={count => {
            closeFuelSlipFlow({ force: true });
            setNotice({tone:'success', message: count + (count === 1 ? ' fuel slip saved.' : ' fuel slips saved.')});
            void loadLedger({silent:true});
          }}
        />
      )}

      {modalMode === 'fuel-slip' && fuelSlipFlow === 'source-choice' ? (
        <CaptureChoiceModal
          kind="slip"
          title={pastFuel ? 'Add old fuel slip' : 'Add fuel slip'}
          subtitle={quickLaunchAsset?.title || 'How would you like to capture your fuel slip?'}
          onManual={() => startFuelSlipFlow('manual')}
          onUpload={() => startFuelSlipFlow('automatic')}
          onBulk={isSlipsPage && !assetScan && !quickLaunchAssetId && !desktop.workspace && !costLedgerEntry && !pastFuel
            ? () => setModalMode('slip-batch') : undefined}
          onBack={assetScan?.back ?? (quickLaunchAsset ? () => setModalMode('add-fuel-choice') : undefined)}
          onClose={exitFuelFlow}
          onCancel={() => closeFuelSlipFlow({ force: true })}
        />
      ) : null}

      {modalMode === 'fuel-slip' && (fuelSlipFlow === 'target-manual' || fuelSlipFlow === 'target-automatic') ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay>
          <SavedAssetPicker className={`${styles.assetModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}
            titleId="fuel-slip-target-title" title={fuelSlipTargetPickerTitle}
            description="Select an included asset for this fuel slip."
            searchLabel="Search assets" search={fuelSlipPickerSearch} onSearch={setFuelSlipPickerSearch}
            onExit={exitFuelFlow}
            onCancel={() => closeFuelSlipFlow()}>
            {isLoading ? (
              <div className={styles.emptyState}>Loading assets...</div>
            ) : filteredFuelSlipAssets.length ? (
              <>
                {filteredFuelSlipAssets.map((asset) => (
                  <button
                    type="button"
                    key={`asset-${asset.id}`}
                    className={styles.assetRow}
                    data-asset-choice-row="true"
                    onClick={() => selectFuelSlipTarget(`asset:${asset.id}`)}
                  >
                    <span className={styles.assetInfo} data-asset-choice-copy="true">
                      <strong>{asset.title}</strong>
                      {asset.detailLine && <small data-asset-choice-meta="true">{asset.detailLine}</small>}
                      <AssetPickerDetail>{fuelSlipAssetDetail(asset)}</AssetPickerDetail>
                      <AssetSerialNumber value={asset.serialNumber} />
                    </span>
                    <span className={styles.assetValue} data-asset-choice-value="true">
                      <AssetChooseIcon />
                    </span>
                  </button>
                ))}
              </>
            ) : <div className={styles.emptyState}>No matching assets found.</div>}
          </SavedAssetPicker>
        </div>
      ) : null}

      {captureAllowance.blocked ? <CaptureAllowanceModal endpoint={allowanceEndpoint} ledger="Fuel" onExit={exitFuelFlow} onClose={() => closeFuelSlipFlow()} /> : null}
      {modalMode === 'fuel-slip' && fuelSlipFlow === 'upload' && !captureAllowance.blocked ? (
        <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop} ${wizardStyles.overlay}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true" aria-labelledby="fuel-slip-upload-title">
          <div className={`${styles.formModal} ${styles.costUploadModal} ${styles.accountFuelModal} ${accountStyles.modalTheme} ${wizardStyles.dialog} ${captureAttachmentStyles.dialog}`}>
            <div className={`${styles.modalHeader} ${wizardStyles.header} ${captureAttachmentStyles.header}`}>
              <div>
                <h2 id="fuel-slip-upload-title">Automatic upload</h2>
                <p>{selectedFuelSlipTargetName} · Fuel slip or photo</p>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={exitFuelFlow} aria-label="Close" disabled={isExtractingFuelSlip} data-modal-close="true"><span aria-hidden="true">×</span></button>
            </div>
            <div className={`${styles.formModalScrollBody} ${wizardStyles.body} ${captureAttachmentStyles.body}`}>
              <section className={captureAttachmentStyles.panel}>
                <h3>Fuel slip or photo</h3>
                <p>atASSET captures, verifies and allocates your fuel slip within 24 hours.</p>
                <div role="group" aria-label="Fuel slip attachment">
                  <CaptureUploadDropzone
                    clickableZone
                    browseProps={slipGuide.field('file')}
                    title="Drop fuel slip here or browse"
                    description="One PDF or photo · PDF, JPG, PNG or WebP · 12 MB per file"
                    inputLabel="Choose fuel slip or photo"
                    selectedCount={fuelSlipUploadFile ? 1 : 0}
                    disabled={isSaving || isExtractingFuelSlip}
                    onFiles={handleFuelSlipUploadFiles}
                  />
                </div>
                {slipGuide.hint('file')}
                {fuelSlipUploadFileName ? <div className={attachmentStyles.fileRow}>
                  <span className={attachmentStyles.fileName} role="status">{fuelSlipUploadFileName}</span>
                  <button type="button" disabled={isExtractingFuelSlip} onClick={() => handleFuelSlipUploadFiles([])}>Remove</button>
                </div> : null}
                {selectedFuelSlipTargetType === 'asset' && (
                  <FuelLevelFields draft={fuelSlipDraft} onChange={setFuelSlipField} guide={slipGuide} />
                )}
                {notice?.tone === 'error' && <p role="alert" className={styles.noticeError}>{notice.message}</p>}
                {renderLevelWarning()}
                <p role="status">{captureAllowance.label}</p>
                {captureAllowance.error ? <p role="alert">{captureAllowance.error} <button type="button" className={styles.secondaryButton} onClick={captureAllowance.retry}>Try again</button></p> : null}
              </section>
            </div>
            <div className={`${styles.modalFooter} ${wizardStyles.footer} ${captureAttachmentStyles.footer}`}>
              <button type="button" className={styles.secondaryButton} onClick={handleFuelSlipUploadBack} disabled={isExtractingFuelSlip}>Back</button>
              <button type="button" className={`${styles.primaryButton} ${slipAction}`} onClick={handleFuelSlipExtract} disabled={!captureAllowance.ready || isExtractingFuelSlip}>
                {isExtractingFuelSlip ? 'Sending fuel slip/photo...' : 'Upload automatically'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modalMode === 'fuel-slip' && (fuelSlipFlow === 'manual-form' || fuelSlipFlow === 'review') ? (
        <RecordingWizard
          id={fuelSlipFlow === 'review' ? 'fuel-slip-review' : 'fuel-slip-manual'}
          title={fuelSlipFlow === 'review' || fuelSlipFormPage === 'confirm' ? 'Review fuel slip' : 'Enter fuel slip manually'}
          step={fuelSlipFormPage}
          progress={slipProgress}
          question={slipHeading}
          paymentOptions={showPaymentChoice}
          subtitle={slipSubtitle}
          busy={isSaving || isUploadingFuelEvidence}
          onClose={exitFuelFlow}
          onSubmit={preventFuelSlipImplicitSubmit}
          actions={<>
            <button type="button" className={`${styles.secondaryButton} ${wizardStyles.secondaryAction}`} onClick={handleFuelSlipFormBack} disabled={isSaving || isUploadingFuelEvidence}>{sectionStart ? 'Cancel edit' : 'Back'}</button>
            {showPaymentChoice ? null : fuelSlipFormPage !== 'confirm' ? (
              <button type="button" className={`${styles.primaryButton} ${wizardStyles.primaryAction} ${slipAction}`} onClick={handleFuelSlipNextPage}
                disabled={isSaving || isUploadingFuelEvidence || (fuelSlipFormPage === 'extra' && !selectedFuelSlipAssetResolved)}>
                {sectionStart ? 'Return to review' : optionalPageEmpty ? 'Skip' : 'Next'}
              </button>
            ) : (
              <button type="button" className={`${styles.primaryButton} ${wizardStyles.primaryAction} ${slipAction}`} onClick={handleFuelSlipSaveClick} disabled={isSaving || isUploadingFuelEvidence}>
                {isSaving ? 'Saving...' : fuelSlipDraft.id ? 'Save changes' : 'Save fuel slip'}
              </button>
            )}
          </>}
        >
          {notice?.tone === 'error' ? <p className={styles.noticeError} role="alert">{notice.message}</p> : null}
          {fuelSlipFlow === 'review' && fuelSlipFormPage === 'confirm' && visibleFuelSlipExtractionWarnings.length ? (
            <div className={styles.warningBox}>
              {visibleFuelSlipExtractionWarnings.map((warning) => <p key={warning}>{warning}</p>)}
            </div>
          ) : null}
          {renderFuelSlipCurrentPage()}
          {renderLevelWarning()}
          <dialog ref={duplicateDialog} className={styles.slipDiscard} aria-labelledby="duplicate-slip-title">
            <div className={styles.modalHeader}>
              <h3 id="duplicate-slip-title">Possible duplicate fuel entry</h3>
              <button type="button" data-modal-close="true" aria-label="Close duplicate warning"
                onClick={() => duplicateDialog.current?.close()}><span aria-hidden="true">×</span></button>
            </div>
            <p>Check Fuel Slips and Fuel Storage for a matching fill or supplier reference.</p>
            <p>Save only if this was a separate fill.</p>
            <div className={styles.deleteConfirmActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => duplicateDialog.current?.close()}>Check slip</button>
              <button type="button" className={styles.primaryButton} onClick={() => duplicateDialog.current?.close('confirm')}>Save anyway</button>
            </div>
          </dialog>
          <dialog ref={discardDialog} className={styles.slipDiscard} aria-labelledby="discard-slip-title">
            <div className={styles.modalHeader}>
              <h3 id="discard-slip-title">Discard unsaved changes?</h3>
              <button type="button" data-modal-close="true" aria-label="Close discard confirmation"
                onClick={() => discardDialog.current?.close()}><span aria-hidden="true">×</span></button>
            </div>
            <p>Your changes to this fuel slip haven’t been saved.</p>
            <div className={styles.deleteConfirmActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => discardDialog.current?.close()}>Keep editing</button>
              <button type="button" className={`${styles.primaryButton} ${styles.deleteConfirmButton}`} onClick={() => {
                discardDialog.current?.close();
                finishFuelExit();
              }}>Discard</button>
            </div>
          </dialog>
        </RecordingWizard>
      ) : null}

      {modalMode === 'create-storage' || modalMode === 'edit-storage' ? (
        <div className={`${styles.modalOverlay} ${styles.accountFuelBackdrop} ${styles.storageEditorBackdrop}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true" aria-labelledby="storage-editor-title" aria-describedby="storage-editor-description">
          <form className={`${styles.modalCard} ${styles.accountFuelModal} ${styles.storageEditor} ${styles.tankEditor} ${accountStyles.modalTheme}`} noValidate onSubmit={handleStorageSubmit}>
            <StepFeedback key={adjustingStock ? adjustment.stage ?? 'reading' : tankSecondStep ? 'level' : 'details'}
              label={adjustingStock ? ({reading:'Adjust Stock', reason:'Adjustment reason', person:'Operator', review:'Adjustment summary'}[adjustment.stage ?? 'reading'])
                : tankSecondStep ? 'Tank balance' : 'Tank Details'} />
            <div className={styles.modalHeader}>
              <div>
                <h2 id="storage-editor-title">{adjustingStock ? (adjustment.stage === 'review' ? 'Adjustment summary' : 'Adjust stock') : modalMode === 'create-storage' ? 'Add storage tank' : selectedStorage?.name ?? 'Manage Fuel Storage'}</h2>
                <p id="storage-editor-description">
                  {adjustingStock ? <>{storageDraft.name}{adjustment.stage === 'review' && ' · ' + formatFuelType(storageDraft.fuelType)}{(adjustment.stage === 'reason' || adjustment.stage === 'person') &&
                    ' • ' + stockDifference(storageDraft, adjustment.reading)}</> : modalMode === 'edit-storage'
                    ? tankSecondStep ? 'Review the fuel level and adjust stock if needed.' : 'Update the tank details.'
                    : tankSecondStep ? 'Set the opening balance and QR PIN.' : 'Enter the tank details.'}
                </p>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={historyPage ? dismissModal : exitFuelFlow} disabled={isSaving} data-modal-close="true" aria-label="Close dialog"><span aria-hidden="true">×</span></button>
            </div>

            {tankSecondStep && modalMode === 'edit-storage' ? (
              <TankLevels key={adjustment?.stage ?? 'reading'} guide={tankGuide} draft={storageDraft} adjustment={adjustment}
                onAdjustment={next => {
                  if (!adjustment) tankGuide.reset();
                  setNotice(null);
                  setAdjustment(next);
                }} />
            ) : tankSecondStep ? (
              <div key="access" className={`${styles.formGrid} ${styles.storageEditorGrid} ${styles.tankAccess}`}>
                <label>Opening balance
                  <LitresField guide={tankGuide} field="reading" icon="fuel" placeholder="0" value={storageDraft.currentLitres}
                    onChange={currentLitres => setStorageDraft(current => ({ ...current, currentLitres }))} />
                </label>
                <OpeningGauge draft={storageDraft} />
                <TankPinField guide={tankGuide} field="pin" label="QR PIN" value={storageDraft.pin} hint="Use 4 to 8 digits."
                  onChange={pin => setStorageDraft(current => ({ ...current, pin }))} />
                <TankPinField guide={tankGuide} field="confirmPin" label="Confirm QR PIN" value={confirmPin} onChange={setConfirmPin} />
              </div>
            ) : (
              <div className={`${styles.formGrid} ${styles.storageEditorGrid}`}>
                <label className={styles.storageNameField}>
                  Tank name
                  <span className={styles.storageInput}>
                    <StorageFieldIcon kind="name" />
                    <input {...tankGuide.field('name')} value={storageDraft.name} onChange={(event) => setStorageDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Main diesel tank" required />
                  </span>
                  {tankGuide.hint('name')}
                </label>
                <div className={styles.storageFuelTypeField}>
                  <span>Fuel type</span>
                  <StorageFuelTypeSelect value={storageDraft.fuelType} isOpen={isStorageFuelSelectOpen} onToggle={toggleStorageFuelSelect} onChange={selectStorageFuelType} />
                </div>
                <label className={styles.locationLabelField}>
                  Location
                  <span className={styles.storageInput}>
                    <StorageFieldIcon kind="location" />
                    <input {...tankGuide.field('locationLabel')} value={storageDraft.locationLabel} onChange={(event) => setStorageDraft((current) => ({ ...current, locationLabel: event.target.value }))} placeholder="Yard / Workshop / Farm 1" />
                  </span>
                </label>
                <label>Capacity
                  <LitresField guide={tankGuide} field="capacityLitres" icon="capacity" value={storageDraft.capacityLitres} placeholder="10 000"
                    onChange={capacityLitres => setStorageDraft(current => ({ ...current, capacityLitres }))} />
                </label>
                <label>Reorder at
                  <LitresField guide={tankGuide} field="reorderLevelLitres" icon="reorder" value={storageDraft.reorderLevelLitres} placeholder="1 500"
                    onChange={reorderLevelLitres => setStorageDraft(current => ({ ...current, reorderLevelLitres }))} />
                </label>
                <div className={`${styles.tankRow} ${styles.setupNotes}`}>
                  <button type="button" aria-expanded={showNotes} onClick={() => setShowNotes(!showNotes)}>
                    {showNotes ? 'Hide notes' : storageDraft.notes ? 'View notes' : '+ Add notes'}
                  </button>
                </div>
                {showNotes && (
                  <label className={styles.fullField}>
                    Notes (optional)
                    <span className={styles.storageInput}>
                      <StorageFieldIcon kind="notes" />
                      <textarea {...tankGuide.field('notes')} value={storageDraft.notes} onChange={(event) => setStorageDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional storage notes" rows={2} />
                    </span>
                  </label>
                )}
              </div>
            )}
            {notice?.tone === 'error' && <div role="alert" className={styles.noticeError}>{notice.message}</div>}

            <div className={styles.fuelModalFooter}>
              {adjustingStock ? (
                <button type="button" className={styles.fuelModalCancelButton} disabled={isSaving}
                  onClick={() => {
                    tankGuide.reset();
                    if (adjustment.stage && adjustment.stage !== 'reading') {
                      setNotice(null);
                      setAdjustment({ ...adjustment, stage: adjustment.stage === 'review' ? 'person' : adjustment.stage === 'person' ? 'reason' : 'reading' });
                      return;
                    }
                    if (!adjustment.fromDetails) return dismissModal();
                    setNotice(null);
                    setAdjustment(null);
                  }}>{adjustment.stage && adjustment.stage !== 'reading' ? 'Back' : 'Cancel'}</button>
              ) : tankSecondStep ? (
                <button type="button" className={styles.fuelModalCancelButton} disabled={isSaving}
                  onClick={() => { tankGuide.reset(); setNotice(null); setTankSecondStep(false); }}>Back</button>
              ) : (
                <button type="button" className={styles.fuelModalCancelButton} onClick={dismissModal} disabled={isSaving}>Cancel</button>
              )}
              <button type="submit" className={`${styles.fuelModalPrimaryButton} ${tankGuide.action}`} disabled={isSaving}>
                {isSaving ? 'Saving...' : adjustingStock ? (adjustment.stage === 'review' ? 'Save adjustment' : 'Next') : !tankSecondStep ? 'Next' : modalMode === 'edit-storage' ? 'Save changes' : 'Create tank'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {modalMode === 'pin' && selectedStorage ? (
        <div className={`${styles.modalOverlay} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true">
          <form className={`${styles.modalCardSmall} ${styles.accountFuelModal} ${accountStyles.modalTheme}`} noValidate onSubmit={handlePinSubmit}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{selectedStorage.name}</h2>
              </div>
              <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={historyPage ? dismissModal : exitFuelFlow} disabled={isSaving} data-modal-close="true" aria-label="Close dialog"><span aria-hidden="true">×</span></button>
            </div>
            <label className={styles.pinField}>
              New PIN
              <input {...tankGuide.field('pin')} value={pinDraft} onChange={(event) => setPinDraft(event.target.value)} inputMode="numeric" placeholder="4 to 8 digits" required />
              {tankGuide.hint('pin')}
            </label>
            {notice?.tone === 'error' && <div role="alert" className={styles.noticeError}>{notice.message}</div>}
            <div className={styles.fuelModalFooter}>
              <button type="button" className={styles.fuelModalCancelButton} onClick={dismissModal} disabled={isSaving}>Cancel</button>
              <button type="submit" className={`${styles.fuelModalPrimaryButton} ${tankGuide.action}`} disabled={isSaving}>{isSaving ? 'Saving...' : 'Save PIN'}</button>
            </div>
          </form>
        </div>
      ) : null}

      {modalMode === 'qr' && selectedStorage ? (
        <div className={`${styles.modalOverlay} ${styles.subModalOverlay} ${styles.accountFuelBackdrop}`} data-website-overlay>
          <div className={styles.modalBackdrop} onClick={dismissModal} />

          <AssetQrDialog
            titleId="fuel-qr-title"
            kind="tank"
            title={selectedStorage.name}
            value={selectedStorage.publicFuelStorageCode ? buildFuelScanUrl(selectedStorage) : null}
            copied={copiedScanLinkStorageId === selectedStorage.id}
            onClose={canViewHistory ? dismissModal : exitFuelFlow}
            onPrint={() => handlePrintFuelQrLabel(selectedStorage)}
            onDownload={() => void handleDownloadFuelQr(selectedStorage)}
            onCopy={() => void handleCopyFuelScanLink(selectedStorage)}
          />
        </div>
      ) : null}

      {modalMode === 'report' ? <ReportDownloadFlow pdfOnly={Boolean(desktop.workspace)} instantDownload compactTimeline title={reportStorage ? `${reportStorage.name} report` : "Fuel storage reports"} scopeKind="fuelStorage" allLabel="All storage records" assets={reportAssets} years={yearOptions}
        currentResults={reportScope ? {
          description: [reportStorage?.name,reportScope.description].join(' · '),
          empty: reportScope.empty,
          download: format => downloadStorageReport(format,reportScope.filters.asset,reportScope.filters.year,reportScope.filters.month,reportScope),
        } : undefined}
        onExit={closeStorageReport} onClose={closeStorageReport}
        onDownload={selection => downloadStorageReport(selection.format,selection.assetId,selection.year,selection.month)} /> : null}

      {deleteCandidateStorage ? (
        <div className={`${styles.modalOverlay} ${styles.confirmDeleteOverlay} ${styles.accountFuelBackdrop}`} data-website-overlay role="alertdialog" aria-modal="true" aria-labelledby="delete-fuel-title" aria-describedby="delete-fuel-copy">
          <div className={`${styles.deleteConfirmModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}>
            <button
              type="button"
              className={`${styles.deleteConfirmCloseButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
              onClick={() => setDeleteCandidateStorage(null)}
              aria-label="Close archive confirmation"
              disabled={busyDeleteId === deleteCandidateStorage.id}
              data-modal-close="true"
            ><span aria-hidden="true">×</span></button>

            <div className={styles.deleteConfirmContent}>
              <h3 id="delete-fuel-title">Archive this storage unit?</h3>
              <p id="delete-fuel-copy">
                <strong>{deleteCandidateStorage.name}</strong> will disappear from active storage and its QR access will stop. Its issue history and report records will be kept.
              </p>

              <div className={styles.deleteConfirmAsset}>
                <span>Selected storage unit</span>
                <strong>{deleteCandidateStorage.name}</strong>
                <small>{formatFuelType(deleteCandidateStorage.fuelType)} · {formatLitres(deleteCandidateStorage.currentLitres)} available · {deleteCandidateStorage.locationLabel || deleteCandidateStorage.publicFuelStorageCode}</small>
              </div>

              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setDeleteCandidateStorage(null)} disabled={busyDeleteId === deleteCandidateStorage.id}>
                  Cancel
                </button>

                <button
                  type="button"
                  className={`${styles.primaryButton} ${styles.deleteConfirmButton}`}
                  onClick={() => void handleConfirmArchiveStorage()}
                  disabled={busyDeleteId === deleteCandidateStorage.id}
                >
                  <span>{busyDeleteId === deleteCandidateStorage.id ? 'Archiving...' : 'Yes, archive unit'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

