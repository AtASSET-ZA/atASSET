'use client';
import { RecordingProgress } from '../app/fuel/recording-fields';
import AtAssetSelect from './AdminSelect';
import MaintenanceEmailStatus from './MaintenanceEmailStatus';
import MaintenanceCompletionFields from './MaintenanceCompletionFields';
import {selectedWork, type TaskSelection} from '../lib/maintenance-selection';
import {availableLimits, completionText,workKind,technician,cardWork,cardTarget,cardUnits} from '../lib/maintenance-display';
import WorkshopJobPanel from './WorkshopJobPanel';
import {plannedDay,weekRange} from '../lib/workshop-job';
import {seasonalCountdown} from '../lib/average-usage-math';
import {DealerForecast} from './asset-register/UsageForecast';
import AssetPhotoNotice from './asset-register/AssetPhotoNotice';
import SingleAssetPicker from './SingleAssetPicker';

import MaintenanceScheduleFooter, {ReviewHistory, cardScheduleReview} from './MaintenanceScheduleFooter';
import { CheckIcon } from '../app/maintenance/ScheduleFields';
import { maintenanceUnit } from '../lib/maintenance-units';
import owner from '../app/maintenance/page.module.css';
import { maintenanceClients, pickerResults, type MaintenanceChoice, type MaintenanceSource } from '../lib/maintenance-client-picker';
import pickerStyles from './AssetPicker.module.css';
import AssetChooseIcon from './AssetChooseIcon';
import WholeRowGrid from './WholeRowGrid';
import registerActions from './asset-register/RegisterActionButton.module.css';
import { assetDetailLine, savedDetail } from '../lib/asset-display-details';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import SharedScheduledWork from './leads/SharedScheduledWork';
import SharedAssetWorkDialog from './leads/SharedAssetWorkDialog';
import SharedPhotoLayout from './leads/SharedPhotoLayout';
import cardLayout from './asset-register/AssetCardDetails.module.css';
import MaintenanceDetailsCard from './MaintenanceDetailsCard';
import { maintenanceLabel } from '../lib/maintenance-presentation';
import AppMaintenanceActions from './AppMaintenanceActions';
import LeadManageDialog from './leads/LeadManageDialog';
import AssetActionIcon from './asset-register/AssetActionIcon';
import manageActionStyles from './leads/ManageActionGrid.module.css';
import MaintenanceEntryChoice from './MaintenanceEntryChoice';
import dialogStyles from './AccountDialog.module.css';
import ProblemCard from './leads/LeadProblemCard';
import DateInput from './DateInput';

import FilterFlow, { FilterQuestion, FilterThresholdQuestion } from './FilterFlow';

import DropdownOverlay from './DropdownOverlay';
import { useEffect, useMemo, useRef, useState } from 'react';
import DealerCostOfOwnershipReportModal from './DealerCostOfOwnershipReportModal';
import MaintenanceDownload from './MaintenanceDownload';
import MaintenanceShare, {ShareIcon,shareSummary,WhatsAppIcon} from './MaintenanceShare';
import {PinSettings,PinIcon} from './ScopedPin';
import DealerMaintenanceScheduleModal from './DealerMaintenanceScheduleModal';
import DesktopServiceModal, { type DesktopServiceCompletion, type DesktopServiceRecord } from './DesktopServiceModal';
import LeadPhotoViewerModal from './LeadPhotoViewerModal';
import {
  WorkspaceTitlePanel,
  workspaceStyles,
} from './WorkspacePrimitives';
import type {
  DealerMaintenanceRecordSummary,
  DealerMaintenanceScheduleProposal,
  DealerMaintenanceTrackedAsset,
  DealerMaintenanceTrackerStatus,
} from '../lib/dealer-maintenance-tracker';
import assetStyles from '../app/asset-register/page.module.css';
import sharedStyles from '../app/leads/shared-assets.module.css';
import leadStyles from '../app/leads/page.module.css';
import styles from './DealerMaintenanceTrackerClient.module.css';

type TrackerStatusFilter = 'all' | 'attention' | 'upcoming' | 'done' | 'recurring' | 'open' | 'overdue' | 'waiting';
type FilterDropdownKey = 'owner' | 'status';
type HistoryRecordType = 'all' | 'maintenance' | 'notes';
type HistoryTimelineFilter = 'all' | '12months' | '90days' | 'custom';
type Option = { value: string; label: string };

type MaintenanceProximityFilters = {
  days: string;
  hours: string;
  km: string;
};

type Props = {
  initialAssets: DealerMaintenanceTrackedAsset[];
  dealerAppMode?: boolean;
  initialOpenAccessId?: string | null;
};

type TrackerResponse = {
  ok?: boolean;
  assets?: DealerMaintenanceTrackedAsset[];
  error?: string;
};

type TrackerCompletionResponse = {
  completed?: {newFindings?: Array<{id:string; label:string}>};
  nextRecord?: {id:string} | null;
  ok?: boolean;
  asset?: DealerMaintenanceTrackedAsset;
  error?: string;
};

type DealerServiceTarget = {
  tasks?:TaskSelection;
  asset: DealerMaintenanceTrackedAsset;
  record: DealerMaintenanceRecordSummary | DesktopServiceRecord;
  standalone?: boolean;
  fromReview?: boolean;
};

type DealerServiceSuccess = {
  findings?: Array<{id:string; label:string}>;
  assetId?: string;
  assetTitle: string;
  actionLabel: string;
};

type TrackerPhotoModal = {
  accessId: string;
  title: string;
  urls: string[];
  index: number;
};

type TrackerMaintenanceCard = DealerMaintenanceTrackedAsset & {
  trackerCardId: string;
  trackerCardKind: 'active' | 'done';
};

const statusOptions: Option[] = [
  { value: 'all', label: 'All tracked assets' },
  {value:'overdue',label:'Overdue'},
  {value:'waiting',label:'Action required'},
  { value: 'attention', label: 'Due or reading needed' },
  { value: 'upcoming', label: 'Upcoming / tracking' },
  { value: 'open', label: 'All open jobs' },
  { value: 'done', label: 'Done' },
  { value: 'recurring', label: 'Recurring schedules' },
];

const historyRecordTypeOptions: Option[] = [
  { value: 'all', label: 'All' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'notes', label: 'Problems & notes' },
];

const historyTimelineOptions: Option[] = [
  { value: 'all', label: 'All time' },
  { value: '12months', label: 'Last 12 months' },
  { value: '90days', label: 'Last 3 months' },
  { value: 'custom', label: 'Custom dates' },
];

const EMPTY_PROXIMITY_FILTERS: MaintenanceProximityFilters = {
  days: '',
  hours: '',
  km: '',
};

function SearchIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m16 16 4.4 4.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function RefreshIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M19.2 8.2A8 8 0 1 0 20 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M19.4 3.8v5.1h-5.1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function FilterIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 5h16M7 12h10M10 19h4" />
      <circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="19" r="1.5" />
    </svg>
  );
}

function ChevronDownIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ChevronLeftIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ChevronRightIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function CloseIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 6.5 11 11m0-11-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function DownloadIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 20h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ManageIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EmailIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16v11H4v-11Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="m5 8 7 5 7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function PhoneIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.2 6.7 6.7c-.8.8-.9 2.1-.3 3.3 1.4 2.7 4.9 6.2 7.6 7.6 1.2.6 2.5.5 3.3-.3l1.5-1.5-3.3-3.3-1.4 1.4c-1.7-.9-3.1-2.3-4-4l1.4-1.4-3.3-3.3Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function MaintenanceIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h12M7 12h12M7 19h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="4" cy="5" r="1" fill="currentColor" /><circle cx="4" cy="12" r="1" fill="currentColor" /><circle cx="4" cy="19" r="1" fill="currentColor" /></svg>;
}

function ServiceIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M14.8 6.2a5 5 0 0 0-6.5 6.5L3.5 17.5a2.1 2.1 0 0 0 3 3l4.8-4.8a5 5 0 0 0 6.5-6.5l-3 3-3-3 3-3Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ScheduleIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6.5 3v3M17.5 3v3M4 8.5h16" strokeLinecap="round" /><rect x="4" y="5" width="16" height="15" rx="3" /><path d="m8.5 14 2.1 2.1 4.9-5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function HistoryRecordIcon({ type, className = '' }: { type: HistoryRecordType; className?: string }) {
  if (type === 'maintenance') {
    return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v3m10-3v3M5 8h14M5 5h14v15H5V5Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /><path d="m9 14 2 2 4-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (type === 'notes') {
    return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6V3Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" /><path d="M15 3v4h4M9 11h6M9 15h6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></svg>;
  }
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h11M8 12h11M8 18h11" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /><circle cx="4.5" cy="6" r="1.25" fill="currentColor" /><circle cx="4.5" cy="12" r="1.25" fill="currentColor" /><circle cx="4.5" cy="18" r="1.25" fill="currentColor" /></svg>;
}

function formatUsage(value: number | null, metric: string | null): string {
  if (value === null || !Number.isFinite(value)) return 'Not recorded';
  if (metric === 'percentage') return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 }).replaceAll(',', ' ')}%`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 }).replaceAll(',', ' ')} ${maintenanceUnit(metric ?? 'hours', value)}`;
}

function trackingAssetMeta(asset: DealerMaintenanceTrackedAsset): string {
  return assetDetailLine(asset.detailFacts ?? []);
}

function cleanPhoneForTel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const prefix = trimmed.startsWith('+') ? '+' : '';
  return `${prefix}${trimmed.replace(/\D/g, '')}`;
}

function cleanPhoneForWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('27')) return digits;
  if (digits.startsWith('0') && digits.length >= 10) return `27${digits.slice(1)}`;
  return digits;
}

function cleanEmail(value: string): string {
  const firstAddress = value.split(/[;,]/)[0]?.trim() ?? '';
  const bracketMatch = firstAddress.match(/<([^>]+)>/);
  const email = (bracketMatch?.[1] ?? firstAddress).replace(/\s+/g, '');
  return email.includes('@') ? email : '';
}

function formatDate(value: string | null, includeTime = false): string {
  if (!value) return 'Not set';
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    timeZone: value.includes('T') ? 'Africa/Johannesburg' : 'UTC',
  }).format(parsed);
}

function dueLabel(record: DealerMaintenanceRecordSummary, fallbackMetric: string): string {
  if (record.triggerType === 'usage' && record.dueUsage == null) return record.calendarLimit ? formatDate(record.dueDate) : 'Usage not shared';
  if(record.calendarLimit)return `${formatUsage(record.dueUsage,record.usageMetric || fallbackMetric)} or ${formatDate(record.dueDate)}`;
  return record.triggerType === 'usage'
    ? formatUsage(record.dueUsage, record.usageMetric || fallbackMetric)
    : formatDate(record.dueDate);
}

function reminderText(record:DealerMaintenanceRecordSummary) {
  const amount=record.alertBeforeValue;
  const unit=record.alertBeforeUnit || '';
  const days=record.calendarLimit?.alertDays;
  const main=amount ? amount+' '+(amount===1 ? unit.replace(/s$/,'') : unit)+' before' : 'When due';
  return days==null ? main : main + (days ? ' or '+days+(days===1?' day':' days')+' before' : ' or on the due date');
}

function remainingLabel(record: DealerMaintenanceRecordSummary, fallbackMetric: string): string {
  if (record.status === 'done') return record.completedAtIso ? `Completed ${formatDate(record.completedAtIso)}` : 'Completed';
  if (record.triggerType === 'date' || record.dateLeads) {
    if (!record.dueDate) return 'Not set';
    const days = record.daysUntilDue ?? Math.ceil((new Date(`${record.dueDate}T00:00:00`).getTime() - Date.now()) / 86_400_000);
    if (days < 0) return days===-1?'1 day overdue':`${Math.abs(days)} days overdue`;
    if (days === 0) return 'Due today';
    return `${days} ${days===1?'day':'days'} remaining`;
  }
  if (record.remainingUsage === null) return record.dueUsage == null ? 'Usage not shared' : 'Usage needed';
  if (record.remainingUsage === 0) return 'Due now';
  if (record.remainingUsage < 0) return `${formatUsage(Math.abs(record.remainingUsage), record.usageMetric || fallbackMetric)} overdue`;
  return formatUsage(record.remainingUsage, record.usageMetric || fallbackMetric) + ' remaining';
}

function recurringLabel(record: DealerMaintenanceRecordSummary): string {
  if (!record.recurringEnabled) return 'Not recurring';
  if (record.triggerType === 'usage' && record.dueUsage == null) {
    return record.calendarLimit?.months ? `Every ${record.calendarLimit.months} months` : 'Recurring';
  }
  if (record.calendarLimit?.months) return `Every ${formatUsage(record.recurringIntervalValue,record.usageMetric || 'hours')} or ${record.calendarLimit.months} months`;
  if (record.recurringIntervalValue === null || !record.recurringIntervalUnit) return 'Recurring';
  return `Every ${record.recurringIntervalValue.toLocaleString('en-US').replaceAll(',', ' ')} ${maintenanceUnit(record.recurringIntervalUnit, record.recurringIntervalValue)}`;
}

function needsAttention(status: DealerMaintenanceTrackerStatus): boolean {
  return ['overdue', 'due', 'due_soon', 'usage_needed'].includes(status);
}

function numericProximityLimit(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function daysUntilMaintenance(dueDate: string): number | null {
  const todayKey = johannesburgDateKey(new Date().toISOString());
  const due = new Date(`${dueDate}T00:00:00Z`);
  const today = new Date(`${todayKey}T00:00:00Z`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(today.getTime())) return null;
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

const allDetails={kind:'all',person:'all',asset:'all'};
function matchesDetails(card:TrackerMaintenanceCard,filter:typeof allDetails){
  const job=card.nextMaintenance;
  return (filter.asset==='all'||filter.asset===card.assetId)
    && (filter.kind==='all'||!!job&&workKind(job)===filter.kind)
    && (filter.person==='all'||!!job&&technician(job)===filter.person);
}
function awaitingAttention(card:TrackerMaintenanceCard){
  const job=card.nextMaintenance?.job;
  return card.status!=='done' && (card.status==='usage_needed'||card.status==='due'
    || job?.status==='Scheduled' || job?.decision==='Declined'
    || card.scheduleProposals.some(p=>p.status==='pending')
    || card.permissions.canViewLoggedProblems && card.loggedProblems.some(p=>!p.notedAtIso));
}
function matchesStatus(asset: TrackerMaintenanceCard, statusFilter: TrackerStatusFilter) {
    if(statusFilter==='overdue')return asset.status==='overdue';
    if(statusFilter==='waiting')return awaitingAttention(asset);
    if (statusFilter === 'open' && (!asset.nextMaintenance || asset.status === 'done')) return false;
    if (statusFilter === 'attention' && !needsAttention(asset.status)) return false;
    if (statusFilter === 'upcoming' && !['upcoming', 'no_open'].includes(asset.status)) return false;
    if (statusFilter === 'recurring' && (asset.status === 'done' || !asset.nextMaintenance?.recurringEnabled)) return false;
    if (statusFilter === 'done' && asset.status !== 'done') return false;
    return true;
}

function assetMatchesProximityFilters(
  asset: DealerMaintenanceTrackedAsset,
  filters: MaintenanceProximityFilters,
): boolean {
  const dayLimit = numericProximityLimit(filters.days);
  const hourLimit = numericProximityLimit(filters.hours);
  const kilometreLimit = numericProximityLimit(filters.km);
  if (dayLimit === null && hourLimit === null && kilometreLimit === null) return true;

  return asset.openMaintenanceRecords.some((record) => {
    const date=plannedDay(record);
    if (date && dayLimit !== null) {
      const remainingDays = daysUntilMaintenance(date);
      if (remainingDays !== null && remainingDays <= dayLimit) return true;
    }
    if (record.triggerType === 'date') return false;

    if (record.remainingUsage === null) return false;
    const metric = record.usageMetric || asset.usageMetric;
    if (metric === 'hours') return hourLimit !== null && record.remainingUsage <= hourLimit;
    if (metric === 'km') return kilometreLimit !== null && record.remainingUsage <= kilometreLimit;
    return false;
  });
}

function trackerCardStatusClass(
  status: DealerMaintenanceTrackerStatus,
): string {
  if (needsAttention(status)) return `${leadStyles.leadThreadNew} ${styles.trackerCardAttention}`;
  if (status === 'done') return `${leadStyles.leadThreadDone} ${styles.trackerCardDone}`;
  return `${leadStyles.leadThreadActive} ${styles.trackerCardUpcoming}`;
}

function trackerStatusForRecord(record: DealerMaintenanceRecordSummary): DealerMaintenanceTrackerStatus {
  if (record.computedStatus === 'overdue') return 'overdue';
  if (record.computedStatus === 'due') return 'due';
  if (record.computedStatus === 'due_soon') return 'due_soon';
  // A hidden target is different from a visible target with no confirmed reading.
  if (!record.dateLeads && record.triggerType === 'usage' && record.dueUsage != null && record.currentUsage === null) return 'usage_needed';
  return 'upcoming';
}

function trackerStatusLabel(status: DealerMaintenanceTrackerStatus, record: Pick<DealerMaintenanceRecordSummary, 'triggerType' | 'dateLeads'> | null): string {
  if (status === 'overdue') return 'Overdue';
  if (status === 'due') return record?.triggerType === 'date' || record?.dateLeads ? 'Due today' : 'Due now';
  if (status === 'due_soon') return 'Due soon';
  if (status === 'usage_needed') return 'Usage needed';
  if (status === 'done') return 'Done';
  if (status === 'no_open') return 'Tracking';
  return 'Upcoming';
}

function completedMaintenanceTime(record: DealerMaintenanceRecordSummary): number {
  const parsed = new Date(record.completedAtIso || record.updatedAtIso || record.createdAtIso).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function completedMaintenanceCard(
  asset: DealerMaintenanceTrackedAsset,
  record: DealerMaintenanceRecordSummary,
): TrackerMaintenanceCard {
  return {
    ...asset,
    trackerCardId: `${asset.accessId}:done:${record.id}`,
    trackerCardKind: 'done',
    status: 'done',
    statusLabel: 'Done',
    nextMaintenance: record,
    openMaintenanceRecords: [],
    completedMaintenanceRecords: [record],
    maintenanceRecords: [record],
    // Problems belong to the live recurring cycle until the owner/dealer clears
    // them. A completed card keeps only resolved notes for historical context.
    loggedProblems: asset.loggedProblems.filter((problem) => Boolean(problem.notedAtIso)),
    scheduleProposals: [],
  };
}

function buildTrackerMaintenanceCards(asset: DealerMaintenanceTrackedAsset): TrackerMaintenanceCard[] {
  const hasActiveMaintenance = asset.openMaintenanceRecords.length > 0;
  const hasOpenProblems = asset.permissions.canViewLoggedProblems && asset.loggedProblems.some((problem) => !problem.notedAtIso);
  const hasPendingProposal = asset.scheduleProposals.some(
    (proposal) => proposal.status === 'pending',
  );
  const activeStatus = asset.nextMaintenance
    ? trackerStatusForRecord(asset.nextMaintenance)
    : hasPendingProposal
      ? 'upcoming'
      : 'no_open';
  const activeCard: TrackerMaintenanceCard | null = hasActiveMaintenance || hasPendingProposal || hasOpenProblems || !asset.completedMaintenanceRecords.length
    ? {
        ...asset,
        trackerCardId: `${asset.accessId}:active:${asset.nextMaintenance?.id || 'tracking'}`,
        trackerCardKind: 'active',
        status: activeStatus,
        statusLabel: hasPendingProposal && !asset.nextMaintenance
          ? 'Awaiting approval'
          : trackerStatusLabel(activeStatus, asset.nextMaintenance),
      }
    : null;
  const recurringCompletedCards = [...asset.completedMaintenanceRecords]
    .filter((record) => record.recurringEnabled)
    .sort((left, right) => completedMaintenanceTime(right) - completedMaintenanceTime(left))
    .map((record) => completedMaintenanceCard(asset, record));

  if (activeCard) {
    const otherSchedules = asset.openMaintenanceRecords.filter(record => record.id !== asset.nextMaintenance?.id)
      .map(record => {
        const status = trackerStatusForRecord(record);
        return {...activeCard, trackerCardId: asset.accessId + ':active:' + record.id,
          nextMaintenance: record, openMaintenanceRecords: [record], status, statusLabel: trackerStatusLabel(status, record)};
      });
    if (activeCard.nextMaintenance) activeCard.openMaintenanceRecords = [activeCard.nextMaintenance];
    return [activeCard, ...otherSchedules, ...recurringCompletedCards];
  }
  if (recurringCompletedCards.length) return recurringCompletedCards;

  const latestCompletedRecord = [...asset.completedMaintenanceRecords]
    .sort((left, right) => completedMaintenanceTime(right) - completedMaintenanceTime(left))[0];
  return latestCompletedRecord ? [completedMaintenanceCard(asset, latestCompletedRecord)] : [];
}

function trackerCardPriority(card: TrackerMaintenanceCard): number {
  if (card.status === 'overdue') return 0;
  if (card.status === 'due') return 1;
  if (card.status === 'due_soon') return 2;
  if (card.status === 'usage_needed') return 3;
  if (card.status === 'upcoming' || card.status === 'no_open') return 4;
  return 5;
}

function trackerCardTime(card: TrackerMaintenanceCard): number {
  const record = card.nextMaintenance ?? card.maintenanceRecords[0];
  return record ? completedMaintenanceTime(record) : 0;
}

function matchesSearch(asset: DealerMaintenanceTrackedAsset, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const searchText = [
    asset.ownerName,
    asset.assetTitle,
    asset.assetKind,
    asset.brandName,
    asset.modelName,
    asset.serialNumber,
    asset.registrationNumber,
    asset.statusLabel,
    asset.nextMaintenance?.title,
    asset.nextMaintenance?.assignedName,
    ...asset.maintenanceRecords.map((record) => `${record.title} ${record.notes} ${record.completedNotes}`),
    ...asset.loggedProblems.map((problem) => `${problem.summary} ${problem.note} ${problem.operatorName} ${problem.notedAtIso ? 'resolved noted' : 'open active'}`),
    ...asset.scheduleProposals.map((proposal) => `${proposal.title} ${proposal.notes} ${proposal.status} ${proposal.maintenanceType}`),
  ]
    .map((value) => String(value || '').toLowerCase())
    .join(' ');
  if (searchText.includes(query)) return true;
  const compactQuery = query.replace(/[^a-z0-9]/g, '');
  return compactQuery.length > 1 && searchText.replace(/[^a-z0-9]/g, '').includes(compactQuery);
}

function matchesMaintenanceSearch(record: DealerMaintenanceRecordSummary, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return [
    record.title,
    record.maintenanceType,
    record.computedStatusLabel,
    record.assignedName,
    record.notes,
    record.completedNotes,
    record.completedBy,
  ].some((value) => String(value || '').toLowerCase().includes(query));
}

function matchesProblemSearch(
  problem: DealerMaintenanceTrackedAsset['loggedProblems'][number],
  search: string,
): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return [
    problem.summary,
    problem.note,
    problem.operatorName,
    problem.actorType,
    problem.notedAtIso ? 'resolved noted completed' : 'open active',
  ].some((value) => String(value || '').toLowerCase().includes(query));
}

function johannesburgDateKey(value: string | null | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Africa/Johannesburg',
  }).formatToParts(parsed);
  const valueFor = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${valueFor('year')}-${valueFor('month')}-${valueFor('day')}`;
}

function matchesDateRange(value: string | null | undefined, fromDate: string, toDate: string): boolean {
  const key = johannesburgDateKey(value);
  if (!key) return !fromDate && !toDate;
  if (fromDate && key < fromDate) return false;
  if (toDate && key > toDate) return false;
  return true;
}

function historyTimelineDates(filter: HistoryTimelineFilter): { from: string; to: string } {
  if (filter === 'all' || filter === 'custom') return { from: '', to: '' };
  const today = new Date();
  const from = new Date(today);
  if (filter === '12months') from.setFullYear(from.getFullYear() - 1);
  if (filter === '90days') from.setDate(from.getDate() - 90);
  return {
    from: johannesburgDateKey(from.toISOString()),
    to: johannesburgDateKey(today.toISOString()),
  };
}

function maintenanceHistoryDate(record: DealerMaintenanceRecordSummary): string {
  return record.completedAtIso || record.updatedAtIso || record.createdAtIso;
}

function timeValue(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function Dropdown({
  label,
  value,
  options,
  dropdownKey,
  openDropdown,
  onOpenChange,
  onChange,
  nativeSelect = false,
}: {
  label: string;
  value: string;
  options: Option[];
  dropdownKey: string;
  openDropdown: string | null;
  onOpenChange: (key: string | null) => void;
  onChange: (value: string) => void;
  nativeSelect?: boolean;
}) {
  const isOpen = openDropdown === dropdownKey;
  const selected = options.find((option) => option.value === value) ?? options[0];

  if (nativeSelect) {
    return (
      <label className={`${assetStyles.field} ${leadStyles.leadFilterField} ${leadStyles.leadFilterNativeField}`}>
        <span>{label}</span>
        <AtAssetSelect
          className={leadStyles.leadFilterNativeSelect}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            onOpenChange(null);
          }}
          aria-label={label}
        >
          {options.map((option) => (
            <option key={`${dropdownKey}-native-${option.value}`} value={option.value}>
              {option.label}
            </option>
          ))}
        </AtAssetSelect>
      </label>
    );
  }

  return (
    <label className={`${assetStyles.field} ${leadStyles.leadFilterField} ${isOpen ? leadStyles.leadFilterFieldOpen : ''}`}>
      <span>{label}</span>
      <div className={leadStyles.leadFilterDropdown}>
        <button
          type="button"
          className={`${leadStyles.leadFilterSelectButton} ${isOpen ? leadStyles.leadFilterSelectButtonOpen : ''}`}
          onClick={() => onOpenChange(isOpen ? null : dropdownKey)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
        >
          <span>{selected?.label || 'Choose'}</span>
          <ChevronDownIcon className={leadStyles.leadFilterSelectIcon} />
        </button>
        {isOpen ? (
          <DropdownOverlay className={leadStyles.leadFilterSelectMenu} role="listbox" aria-label={label}>
            {options.map((option) => (
              <button
                type="button"
                key={option.value}
                className={`${leadStyles.leadFilterSelectOption} ${option.value === value ? leadStyles.leadFilterSelectOptionActive : ''}`}
                onClick={() => {
                  onChange(option.value);
                  onOpenChange(null);
                }}
              >
                {option.label}
              </button>
            ))}
          </DropdownOverlay>
        ) : null}
      </div>
    </label>
  );
}

function RecordCard({ record, asset }: { record: DealerMaintenanceRecordSummary; asset: DealerMaintenanceTrackedAsset }) {
  return (
    <article className={styles.recordCard}>
      <header>
        <div>
          <span>{workKind(record)==='repair' ? 'Repair' : record.maintenanceType === 'checkup' ? 'Checkup' : 'Service'}</span>
          <h4>{record.title}</h4>
        </div>
        <strong className={record.status === 'done' ? styles.recordDone : styles.recordOpen}>{record.computedStatus === 'due' && (record.triggerType === 'date' || record.dateLeads) ? 'Due today' : record.computedStatusLabel}</strong>
      </header>
      <div className={styles.recordGrid}>
        <div><span>{record.problemRepair ? 'Repair due' : record.maintenanceType === 'checkup' ? 'Checkup due' : 'Service due'}</span><strong>{dueLabel(record, asset.usageMetric)}</strong></div>
        {record.usageMetric && <div><span>Last confirmed usage</span><strong>{formatUsage(record.currentUsage, record.usageMetric)}</strong></div>}
        {record.estimatedUsage != null && <div><span>Estimated usage</span><strong>{formatUsage(record.estimatedUsage,record.usageMetric || asset.usageMetric)}</strong></div>}
        {record.estimatedDueDate && <div><span>Estimated {record.maintenanceType === 'checkup' ? 'checkup' : 'service'} date</span><strong>{formatDate(record.estimatedDueDate)}</strong></div>}
        <div><span>{record.status === 'done' ? 'Completed usage' : 'Remaining'}</span><strong>{record.status === 'done' ? formatUsage(record.completedUsage, record.usageMetric || asset.usageMetric) : remainingLabel(record, asset.usageMetric)}</strong></div>
        <div><span>Assigned to</span><strong>{record.assignedName || 'Unassigned'}</strong></div>
        <div><span>Recurring</span><strong>{recurringLabel(record)}</strong></div>
        <div><span>Updated</span><strong>{formatDate(record.updatedAtIso)}</strong></div>
      </div>
      {record.notes ? <div className={styles.note}><span>Maintenance note</span><p>{record.notes}</p></div> : null}
      {record.completedNotes ? <div className={`${styles.note} ${styles.completedNote}`}><span>Completion note</span><p>{completionText(record.completedNotes)}</p>{record.completedBy && !record.completedNotes.split('\n').some((line) => line.trim().toLocaleLowerCase() === `mechanic: ${record.completedBy}`.toLocaleLowerCase()) ? <small>Completed by {record.completedBy}</small> : null}</div> : null}
    </article>
  );
}


function ProposalCard({ proposal }: { proposal: DealerMaintenanceScheduleProposal }) {
  const status = proposal.status === 'approved'
    ? 'Approved'
    : proposal.status === 'declined'
      ? 'Disapproved'
      : 'Awaiting owner approval';
  const due = proposal.triggerType === 'date'
    ? formatDate(proposal.dueDate)
    : formatUsage(proposal.dueUsage, proposal.usageMetric);
  return (
    <article className={`${styles.recordCard} ${styles.proposalCard}`}>
      <header>
        <div>
          <span>Dealer or Supplier {proposal.maintenanceType === 'checkup' ? 'checkup' : 'service'}</span>
          <h4>{proposal.title}</h4>
        </div>
        <strong className={
          proposal.status === 'approved'
            ? styles.proposalApproved
            : proposal.status === 'declined'
              ? styles.proposalDeclined
              : styles.proposalPending
        }>
          {status}
        </strong>
      </header>
      <div className={styles.recordGrid}>
        <div><span>{proposal.maintenanceType === 'checkup' ? 'Checkup due' : 'Service due'}</span><strong>{due}</strong></div>
        <div><span>Created</span><strong>{formatDate(proposal.createdAtIso)}</strong></div>
        <div><span>Visibility</span><strong>{proposal.status === 'declined' ? 'Dealer or Supplier only' : proposal.status === 'approved' ? 'Owner and their dealer or supplier' : 'Owner decision pending'}</strong></div>
      </div>
      {proposal.notes ? <div className={styles.note}><span>Proposal note</span><p>{proposal.notes}</p></div> : null}
    </article>
  );
}

export default function DealerMaintenanceTrackerClient({ initialAssets, dealerAppMode = false, initialOpenAccessId = null }: Props) {
  const [assets, setAssets] = useState(initialAssets);
  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<TrackerStatusFilter>('all');
  const [draftOwnerFilter, updateDraftOwner] = useState('all');
  const [draftStatusFilter, setDraftStatusFilter] = useState<TrackerStatusFilter>('all');
  const [proximityFilters, setProximityFilters] = useState<MaintenanceProximityFilters>({ ...EMPTY_PROXIMITY_FILTERS });
  const [draftLimits, setDraftProximityFilters] = useState<MaintenanceProximityFilters>({ ...EMPTY_PROXIMITY_FILTERS });
  const [openFilterDropdown, setOpenFilterDropdown] = useState<FilterDropdownKey | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [photoIndexes, setPhotoIndexes] = useState<Record<string, number>>({});
  const [photoModal, setPhotoModal] = useState<TrackerPhotoModal | null>(null);
  const [openCardId, setOpenCardId] = useState<string | null>(() => {
    if (!initialOpenAccessId) return null;
    const initialCards = initialAssets.flatMap(buildTrackerMaintenanceCards);
    return initialCards.find((card) => card.accessId === initialOpenAccessId && card.trackerCardKind === 'active')?.trackerCardId
      ?? initialCards.find((card) => card.accessId === initialOpenAccessId)?.trackerCardId
      ?? null;
  });

  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [maintenanceViewAccessId, setMaintenanceViewAccessId] = useState<string | null>(null);
  const [maintenanceSearch, setMaintenanceSearch] = useState('');
  const [historyRecordType, setHistoryRecordType] = useState<HistoryRecordType>('all');
  const [historyTimelineFilter, setHistoryTimelineFilter] = useState<HistoryTimelineFilter>('all');
  const [historyOpenProblemsOnly, setHistoryOpenProblemsOnly] = useState(false);
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');
  const [historyAccessCheckId, setHistoryAccessCheckId] = useState<string | null>(null);
  const [reportAccessId, setReportAccessId] = useState<string | null>(null);
  const [costReportAccessId, setCostReportAccessId] = useState<string | null>(null);
  const [picker, setPicker] = useState<'source'|'add'|'download'|null>(null);
  const [source, setSource] = useState<MaintenanceSource>('own');
  const [sourceAssets, setSourceAssets] = useState<MaintenanceChoice[]>([]);
  const [pickerError, setPickerError] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<DealerMaintenanceTrackedAsset | null>(null);
  const [openingAsset, setOpeningAsset] = useState(false);
  const pickerRequest = useRef(0);
  const [pickerClientId, setPickerClientId] = useState<string | null>(null);
  const [loadingClients, setLoadingClients] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [timing, setTiming] = useState<DealerMaintenanceTrackedAsset|null>(null);
  const [newSchedule, setNewSchedule] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState<string|null>(null);
  const [scheduleAccessId, setScheduleAccessId] = useState<string | null>(null);
  const [shareRecord,setShareRecord]=useState<string|null>(null);
  const [pinRecord,setPinRecord]=useState<string|null>(null);
  const [managedAccessId, setManagedAccessId] = useState<string | null>(null);
  const [deleteTrackingTarget, setDeleteTrackingTarget] = useState<DealerMaintenanceTrackedAsset | null>(null);
  const [isDeletingTracking, setIsDeletingTracking] = useState(false);
  const [scheduleTasks,setScheduleTasks] = useState<TaskSelection>();
  const [workChoiceAsset, setWorkChoiceAsset] = useState<DealerMaintenanceTrackedAsset | null>(null);
  const [resumeReview,setResumeReview]=useState<string|null>(null);
  const [serviceTarget, setServiceTarget] = useState<DealerServiceTarget | null>(null);
  const [isSavingService, setIsSavingService] = useState(false);
  const [serviceSuccess, setServiceSuccess] = useState<DealerServiceSuccess | null>(null);

  useEffect(() => setAssets(initialAssets), [initialAssets]);

  useEffect(() => {
    if (!serviceSuccess || serviceSuccess.findings?.length) return;
    const returnTimer = window.setTimeout(() => setServiceSuccess(null), 2600);
    return () => window.clearTimeout(returnTimer);
  }, [serviceSuccess]);

  useEffect(() => {
    let cancelled = false;

    async function revalidateVisibleAccess() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/api/dealer/maintenance', { credentials: 'include', cache: 'no-store' });
        const payload = await response.json().catch(() => null) as TrackerResponse | null;
        if (!cancelled && response.ok && payload?.ok && Array.isArray(payload.assets)) {
          setAssets(payload.assets);
        }
      } catch {
        // Keep the last successful view during a temporary network failure.
      }
    }

    const intervalId = window.setInterval(() => void revalidateVisibleAccess(), 30_000);
    const handleFocus = () => void revalidateVisibleAccess();
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (!maintenanceViewAccessId) return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMaintenanceViewAccessId(null);
      setMaintenanceSearch('');
      setHistoryRecordType('all');
      setHistoryOpenProblemsOnly(false);
      setHistoryTimelineFilter('all');
      setHistoryFromDate('');
      setHistoryToDate('');
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [maintenanceViewAccessId]);

  const ownerOptions = useMemo<Option[]>(() => [
    { value: 'all', label: 'All asset owners' },
    ...Array.from(new Map(assets.map((asset) => [asset.ownerUserId, asset.ownerName])).entries())
      .sort((left, right) => left[1].localeCompare(right[1]))
      .map(([value, label]) => ({ value, label })),
  ], [assets]);

  const maintenanceCards = useMemo(
    () => assets
      .flatMap(buildTrackerMaintenanceCards)
      .sort((left, right) => {
        const priority = trackerCardPriority(left) - trackerCardPriority(right);
        if (priority) return priority;
        if(left.status!=='done'){
          const day=(plannedDay(left.nextMaintenance)||'9999-12-31').localeCompare(plannedDay(right.nextMaintenance)||'9999-12-31');
          if(day)return day;
        }
        const assetTitle = left.assetTitle.localeCompare(right.assetTitle);
        if (assetTitle) return assetTitle;
        return trackerCardTime(right) - trackerCardTime(left);
      }),
    [assets],
  );

  // Link-only assets arrive after the initial page. Honour a notification once,
  // without reopening a card the user closed on subsequent refreshes.
  const pendingOpen = useRef(openCardId ? null : initialOpenAccessId);
  useEffect(() => {
    const target = pendingOpen.current && maintenanceCards.find(card=>card.accessId===pendingOpen.current);
    if(target){
      pendingOpen.current=null;
      setOpenCardId(current=>current ?? target.trackerCardId);
      return;
    }
    setOpenCardId((current) => (
      current && !maintenanceCards.some((card) => card.trackerCardId === current)
        ? null
        : current
    ));
  }, [maintenanceCards]);

  const [details,setDetails]=useState(allDetails);
  const [draftDetails,setDraftDetails]=useState(allDetails);
  // Keep the normal overview compact. Include older one-off jobs when searching history.
  const historyCards=useMemo(()=>{
    const seen=new Set(maintenanceCards.map(card=>card.trackerCardId));
    return maintenanceCards.concat(assets.flatMap(asset=>asset.completedMaintenanceRecords
      .map(job=>completedMaintenanceCard(asset,job)).filter(card=>!seen.has(card.trackerCardId))));
  },[assets,maintenanceCards]);
  const optionsForOwner=filterOpen ? historyCards.filter(card=>draftOwnerFilter==='all'||card.ownerUserId===draftOwnerFilter) : [];
  const assetOptions=Array.from(new Map(optionsForOwner.map(c=>[c.assetId,
    [c.assetTitle,c.registrationNumber||c.serialNumber,c.ownerName].filter(Boolean).join(' · ')])).entries())
    .map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label));
  function setDraftOwnerFilter(value:string){
    updateDraftOwner(value);
    if(value!==draftOwnerFilter)setDraftDetails({...allDetails,kind:draftDetails.kind});
  }
  const people=Array.from(new Set(optionsForOwner.map(c=>c.nextMaintenance&&technician(c.nextMaintenance)).filter((v):v is string=>!!v))).sort();
  const [workloadOpen,setWorkloadOpen]=useState(false);
  const [week,setWeek]=useState<number|null>(null);
  const [start,end]=weekRange(week??0);
  const visiblePool=statusFilter==='done'||details.kind!=='all'||details.person!=='all'||details.asset!=='all' ? historyCards : maintenanceCards;
  const workload=useMemo(()=>visiblePool.filter(asset=>matchesDetails(asset,details) && matchesSearch(asset,search)
    && (ownerFilter==='all'||asset.ownerUserId===ownerFilter) && assetMatchesProximityFilters(asset, proximityFilters)),
    [visiblePool,details,search,ownerFilter,proximityFilters]);
  const filteredCards = useMemo(() => workload.filter((asset) => {
    if(week!==null){
      const date=plannedDay(asset.nextMaintenance);
      if(!date || date<start || date>end || asset.status==='done')return false;
    }
    return matchesStatus(asset,statusFilter);
  }), [workload,statusFilter,week,start,end]);

  const {attentionCount, doneCount, limits} = useMemo(() => {
    const candidates = filterOpen ? historyCards.filter(card => matchesDetails(card,draftDetails) &&
      (draftOwnerFilter === 'all' || card.ownerUserId === draftOwnerFilter) && matchesSearch(card, search)
    ) : [];
    const jobs = candidates.filter(card => matchesStatus(card, draftStatusFilter))
      .flatMap(card => card.openMaintenanceRecords.map(record => ({
        date: plannedDay(record),
        metric: record.triggerType === 'date' ? null : record.usageMetric || card.usageMetric,
        remaining: record.remainingUsage,
      })));
    return {
      attentionCount: candidates.filter(card => needsAttention(card.status)).length,
      doneCount: candidates.filter(card => card.status === 'done').length,
      limits: availableLimits(jobs, draftLimits),
    };
  }, [filterOpen, historyCards, draftDetails, draftOwnerFilter, draftStatusFilter, search, draftLimits]);
  const draftProximityFilters = limits.values;
  const hasActiveProximityFilter = Object.values(proximityFilters)
    .some((value) => numericProximityLimit(value) !== null);
  const hasActiveFilter = ownerFilter !== 'all' || statusFilter !== 'all' || hasActiveProximityFilter || Object.values(details).some(value=>value!=='all');
  const activeFilterLabel = hasActiveFilter ? 'Filtered' : 'Filter';
  const selectedManageAsset = managedAccessId
    ? maintenanceCards.find(card => card.trackerCardId === managedAccessId)
      ?? assets.find((asset) => asset.accessId === managedAccessId) ?? null
    : null;
  const managedAsset = selectedManageAsset?.sharedLink ? null : selectedManageAsset;
  const scheduleAsset = scheduleAccessId
    ? assets.find((asset) => asset.accessId === scheduleAccessId)
      ?? (selectedAsset?.accessId === scheduleAccessId ? selectedAsset : null)
    : null;
  const schedulePendingProposal = newSchedule || selectedSchedule ? null : scheduleAsset?.scheduleProposals.find(
    (proposal) => proposal.status === 'pending',
  ) ?? null;
  const [openedSchedule,setOpenedSchedule]=useState<DealerMaintenanceRecordSummary|null>(null);
  const scheduleActiveRecord = newSchedule || schedulePendingProposal
    ? null
    : selectedSchedule ? scheduleAsset?.openMaintenanceRecords.find(item => item.id === selectedSchedule) ?? null
    : scheduleAsset?.nextMaintenance ?? null;
  function recordWork(asset:DealerMaintenanceTrackedAsset, type:'service'|'checkup', repair=false, tasks?:TaskSelection) {
    if(!asset.permissions.canAddMaintenance) return;
    setWorkChoiceAsset(null);
    setServiceTarget({asset,standalone:true,tasks,record:{
      id:'',assetId:asset.assetId,assetTitle:asset.assetTitle,assetKind:asset.assetKind,
      maintenanceType:type, problemRepair:repair, title:repair?'Repair':type==='checkup'?'Checkup':'Service',
      currentUsage:asset.currentUsage,usageMetric:asset.usageMetric,
    }});
  }
  function checklistWork(asset:DealerMaintenanceTrackedAsset, selection:TaskSelection) {
    const {maintenanceType, problemRepair}=selectedWork(selection);
    recordWork(asset,maintenanceType,problemRepair,selection);
  }
  function checklistSchedule(asset:DealerMaintenanceTrackedAsset, selection:TaskSelection) {
    if (!asset.permissions.canCreateMaintenanceSchedules) return;
    setSelectedSchedule(null);
    setNewSchedule(true);
    setScheduleTasks(selection);
    setScheduleAccessId(asset.accessId);
  }
  function beginAdd(asset: DealerMaintenanceTrackedAsset) {
    if (asset.permissions.canAddMaintenance) setTiming(asset);
    else if (asset.permissions.canCreateMaintenanceSchedules) {
      setNewSchedule(true);
      setScheduleAccessId(asset.accessId);
    }
  }
  useEffect(() => {
    if (dealerAppMode || window.location.pathname !== '/tracking') return;
    const params = new URLSearchParams(window.location.search);
    const entry = params.get('entry');
    const assetId = params.get('assetId');
    const clientId = params.get('clientId');
    const source = params.get('source');
    if (!assetId || !clientId || !entry || !['record','schedule','add'].includes(entry)
      || (source!=='own' && source!=='registers')) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function launch() {
      try {
        const response = await fetch('/api/dealer/maintenance/choices?source='+source, {
          method:'POST', headers:{'Content-Type':'application/json'}, signal,
          body:JSON.stringify({assetId,clientId,registerOnly:true})
        });
        if (!response.ok) throw Error();
        const {asset} = await response.json() as {asset:DealerMaintenanceTrackedAsset};
        if (signal.aborted) return;
        if (asset.assetId!==assetId || asset.dealerUserId!==asset.ownerUserId) throw Error();
        setSelectedAsset(asset);
        if (entry==='record' && asset.permissions.canAddMaintenance) setWorkChoiceAsset(asset);
        else if (entry==='schedule' && asset.permissions.canCreateMaintenanceSchedules) {
          setNewSchedule(true);
          setScheduleAccessId(asset.accessId);
        } else setTiming(asset);
        window.history.replaceState(window.history.state,'','/tracking');
      } catch {
        if (!signal.aborted) setNotice({tone:'error',text:'Could not open this asset. Check access and try again.'});
      }
    }
    void launch();
    return ()=>controller.abort();
  },[dealerAppMode]);
  const clients = useMemo(() => maintenanceClients(sourceAssets), [sourceAssets]);
  const { client, visibleClients, visibleAssets } = pickerResults(clients, pickerClientId, pickerSearch, source);
  const choosingClient = picker === 'add' && source !== 'own' && !client;
  const pickerPlaceholder = 'Search clients or businesses';

  function chooseClient(id: string | null) {
    setPickerClientId(id);
    setPickerSearch('');
    setPickerError('');
  }

  function leavePicker(next: 'source' | null) {
    pickerRequest.current++;
    setLoadingClients(false);
    setOpeningAsset(false);
    setPickerError('');
    setPicker(next);
  }

  async function openSource(next: MaintenanceSource) {
    const request = ++pickerRequest.current;
    chooseClient(null);
    setSource(next);
    setPicker('add');
    setSourceAssets([]);
    setLoadingClients(true);
    try {
      const response = await fetch('/api/dealer/maintenance/choices?source=' + next, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.choices)) throw Error();
      if (request === pickerRequest.current) setSourceAssets(data.choices);
    } catch {
      if (request === pickerRequest.current) setPickerError('Could not load assets. Go back and try again.');
    } finally {
      if (request === pickerRequest.current) setLoadingClients(false);
    }
  }

  async function openChoice(item: MaintenanceChoice) {
    if (!client || openingAsset) return;
    const request = ++pickerRequest.current;
    setOpeningAsset(true);
    setPickerError('');
    try {
      const response = await fetch('/api/dealer/maintenance/choices?source=' + source, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId: item.assetId, clientId: client.id }),
      });
      const { asset } = await response.json();
      if (request !== pickerRequest.current) return;
      if (!response.ok || !asset || (!asset.permissions.canAddMaintenance && !asset.permissions.canCreateMaintenanceSchedules)) throw Error();
      setSelectedAsset(asset);
      setPicker(null);
      beginAdd(asset);
    } catch {
      if (request === pickerRequest.current) setPickerError('Could not open this asset. Check access and try again.');
    } finally {
      if (request === pickerRequest.current) setOpeningAsset(false);
    }
  }

  function saveTrackerAsset(updated: DealerMaintenanceTrackedAsset) {
    setAssets(current => current.some(item => item.accessId === updated.accessId)
      ? current.map(item => item.accessId === updated.accessId ? { ...updated, sharedLink: item.sharedLink } : item)
      : [{ ...updated, sharedLink: selectedAsset?.accessId === updated.accessId ? selectedAsset.sharedLink : updated.sharedLink }, ...current]);
  }
  const costReportAsset = costReportAccessId
    ? assets.find((asset) => asset.accessId === costReportAccessId) ?? null
    : null;
  const historyAsset = maintenanceViewAccessId
    ? assets.find((asset) => asset.accessId === maintenanceViewAccessId) ?? null
    : null;
  const historyItems = useMemo(() => {
    if (!historyAsset) return [];

    return [
      ...historyAsset.completedMaintenanceRecords.map((record) => ({
        kind: 'maintenance' as const,
        id: record.id,
        dateIso: maintenanceHistoryDate(record),
        record,
      })),
      ...historyAsset.loggedProblems.map((problem) => ({
        kind: 'issue' as const,
        id: problem.id,
        dateIso: problem.createdAtIso,
        problem,
      })),
    ]
      .filter((item) => {
        if (historyRecordType === 'maintenance' && item.kind !== 'maintenance') return false;
        if (historyRecordType === 'notes' && item.kind !== 'issue') return false;
        if (historyOpenProblemsOnly && (item.kind !== 'issue' || item.problem.notedAtIso)) return false;
        if (!matchesDateRange(item.dateIso, historyFromDate, historyToDate)) return false;
        return item.kind === 'maintenance'
          ? matchesMaintenanceSearch(item.record, maintenanceSearch)
          : matchesProblemSearch(item.problem, maintenanceSearch);
      })
      .sort((left, right) => timeValue(right.dateIso) - timeValue(left.dateIso));
  }, [historyAsset, historyFromDate, historyRecordType, historyToDate, maintenanceSearch, historyOpenProblemsOnly]);
  const totalHistoryCount = historyAsset
    ? historyAsset.completedMaintenanceRecords.length + historyAsset.loggedProblems.length
    : 0;
  const historyCategoryCount = historyAsset
    ? historyRecordType === 'notes' ? historyAsset.loggedProblems.length
      : historyRecordType === 'maintenance' ? historyAsset.completedMaintenanceRecords.length : totalHistoryCount
    : 0;
  const historyFiltersActive = Boolean(
    maintenanceSearch
    || historyOpenProblemsOnly
    || historyRecordType !== 'all'
    || historyTimelineFilter !== 'all'
    || historyFromDate
    || historyToDate,
  );

  async function completeService(completion: DesktopServiceCompletion) {
    if (!serviceTarget || isSavingService) return;
    const work = serviceTarget.record.problemRepair || /^Repaired\b/i.test(completion.completedNotes || '') ? 'Repair' : serviceTarget.record.maintenanceType === 'checkup' ? 'Checkup' : 'Service';
    setIsSavingService(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/dealer/maintenance/${serviceTarget.asset.accessId}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maintenanceId: serviceTarget.record.id,
          ...completion,
          maintenanceType: serviceTarget.record.maintenanceType,
          ...(serviceTarget.standalone ? { linkToScheduledMaintenance: false } : {}),
          confirmedComplete: true,
        }),
      });
      const payload = await response.json().catch(() => null) as TrackerCompletionResponse | null;
      if (!response.ok || !payload?.ok || !payload.asset) {
        throw new Error(payload?.error || `Failed to save the completed ${work.toLowerCase()}.`);
      }
      const refreshedAsset = payload.asset;
      saveTrackerAsset(refreshedAsset);
      setNotice({
        tone: 'success',
        text: serviceTarget.standalone ? `${work} saved to history.`
          : completion.linkToScheduledMaintenance === false
            ? `${work} saved separately. The scheduled maintenance remains open.`
            : payload.nextRecord
              ? `${work} completed. The next recurring maintenance is now being tracked.`
              : `${work} completed.`,
      });
      const child=refreshedAsset.openMaintenanceRecords.find(item=>item.id===payload.nextRecord?.id);
      if (!serviceTarget.standalone && completion.linkToScheduledMaintenance!==false &&
          serviceTarget.asset.permissions.canCreateMaintenanceSchedules && child && cardScheduleReview(child,true) &&
          serviceTarget.fromReview) {
        setResumeReview(child.id);
      } else setServiceSuccess({
        assetTitle: serviceTarget.asset.assetTitle,
        actionLabel: work,
        assetId: refreshedAsset.assetId,
        findings: !dealerAppMode && refreshedAsset.ownerUserId===refreshedAsset.dealerUserId
          ? payload.completed?.newFindings : undefined,
      });
      setServiceTarget(null);
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : `Failed to save the completed ${work.toLowerCase()}.` });
    } finally {
      setIsSavingService(false);
    }
  }

  function openFilters() {
    setDraftDetails(details);
    updateDraftOwner(ownerFilter);
    setDraftStatusFilter(statusFilter);
    setDraftProximityFilters({ ...proximityFilters });
    setOpenFilterDropdown(null);
    setFilterOpen(true);
  }

  function clearFilters() {
    setDetails(allDetails);setDraftDetails(allDetails);setWeek(null);setWorkloadOpen(false);
    setOwnerFilter('all');
    setStatusFilter('all');
    updateDraftOwner('all');
    setDraftStatusFilter('all');
    setProximityFilters({ ...EMPTY_PROXIMITY_FILTERS });
    setDraftProximityFilters({ ...EMPTY_PROXIMITY_FILTERS });
    setFilterOpen(false);
  }

  async function refreshSharedWork(){
    try {
      const response=await fetch('/api/dealer/maintenance',{cache:'no-store'});
      const data=await response.json();
      if (!response.ok || !data.ok || !Array.isArray(data.assets)) throw Error();
      setAssets(data.assets);
      return true;
    } catch {
      setNotice({tone:'error',text:'Refresh to see the latest maintenance.'});
      return false;
    }
  }

  const openAttempt = useRef(0);
  async function openAsset(asset: TrackerMaintenanceCard) {
    const attempt = ++openAttempt.current;
    const response = await fetch(asset.sharedLink ? `/api/asset-share-links/${asset.sharedLink.token}/assets/${asset.assetId}` : `/api/dealer/maintenance/${asset.accessId}`, {cache:'no-store'}).catch(() => null);
    if (attempt !== openAttempt.current) return;
    if (!response?.ok) {
      if (response?.status === 404) setAssets(current => current.filter(item => item.accessId !== asset.accessId));
      setNotice({tone:'error',text: response?.status === 404 ? 'This asset is no longer available.' : 'Could not check access. Please try again.'});
      return;
    }
    const payload=await response.json().catch(()=>null) as {asset?:DealerMaintenanceTrackedAsset}|null;
    if(attempt!==openAttempt.current || !payload?.asset || payload.asset.accessId!==asset.accessId)return;
    setAssets(current=>current.map(a=>a.accessId===asset.accessId ? {...payload.asset!,sharedLink:a.sharedLink} : a));
    setOpenCardId(asset.trackerCardId);
    if (maintenanceViewAccessId !== asset.accessId) {
      setMaintenanceViewAccessId(null);
      clearHistoryFilters();
    }
  }

  function closeAsset() {
    openAttempt.current++;
    setOpenCardId(null);
    setMaintenanceViewAccessId(null);
    setManagedAccessId(null);
    clearHistoryFilters();
  }

  function clearHistoryFilters() {
    setMaintenanceSearch('');
    setHistoryRecordType('all');
    setHistoryOpenProblemsOnly(false);
    setHistoryTimelineFilter('all');
    setHistoryFromDate('');
    setHistoryToDate('');
  }

  function chooseHistoryRecordType(recordType: HistoryRecordType) {
    setHistoryRecordType(recordType);
    setHistoryOpenProblemsOnly(false);
  }

  function chooseHistoryTimeline(filter: HistoryTimelineFilter) {
    setHistoryTimelineFilter(filter);
    if (filter === 'custom') {
      setHistoryFromDate('');
      setHistoryToDate('');
      return;
    }
    const dates = historyTimelineDates(filter);
    setHistoryFromDate(dates.from);
    setHistoryToDate(dates.to);
  }

  function showAllHistory() {
    setMaintenanceSearch('');
    setHistoryRecordType('all');
    setHistoryOpenProblemsOnly(false);
    setHistoryTimelineFilter('all');
    setHistoryFromDate('');
    setHistoryToDate('');
  }

  function closeHistory() {
    setMaintenanceViewAccessId(null);
    clearHistoryFilters();
  }

  async function toggleMaintenance(asset: DealerMaintenanceTrackedAsset, openProblemsOnly = false) {
    if (maintenanceViewAccessId === asset.accessId) {
      closeHistory();
      return;
    }

    if (historyAccessCheckId) return;
    setHistoryAccessCheckId(asset.accessId);
    setNotice(null);
    try {
      const response = await fetch('/api/dealer/maintenance', { credentials: 'include', cache: 'no-store' });
      const payload = await response.json().catch(() => null) as TrackerResponse | null;
      if (!response.ok || !payload?.ok || !Array.isArray(payload.assets)) {
        throw new Error(payload?.error || 'Failed to confirm maintenance tracking access.');
      }
      setAssets(payload.assets);
      if (!payload.assets.some((entry) => entry.accessId === asset.accessId)) {
        setOpenCardId(null);
        setMaintenanceViewAccessId(null);
        throw new Error('This asset is no longer shared with your business.');
      }
      clearHistoryFilters();
      if (openProblemsOnly) { setHistoryRecordType('notes'); setHistoryOpenProblemsOnly(true); }
      setMaintenanceViewAccessId(asset.accessId);
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Failed to confirm maintenance tracking access.',
      });
    } finally {
      setHistoryAccessCheckId(null);
    }
  }

  function selectedPhotoIndex(asset: DealerMaintenanceTrackedAsset): number {
    if (!asset.photoUrls.length) return 0;
    return Math.min(
      Math.max(photoIndexes[asset.accessId] ?? 0, 0),
      asset.photoUrls.length - 1,
    );
  }

  function selectPhoto(asset: DealerMaintenanceTrackedAsset, index: number) {
    if (!asset.photoUrls.length) return;
    setPhotoIndexes((current) => ({
      ...current,
      [asset.accessId]: Math.min(
        Math.max(index, 0),
        asset.photoUrls.length - 1,
      ),
    }));
  }

  function cyclePhoto(asset: DealerMaintenanceTrackedAsset, direction: -1 | 1) {
    if (asset.photoUrls.length <= 1) return;
    const currentIndex = selectedPhotoIndex(asset);
    selectPhoto(
      asset,
      (currentIndex + direction + asset.photoUrls.length) %
        asset.photoUrls.length,
    );
  }

  function openPhotoModal(
    asset: DealerMaintenanceTrackedAsset,
    index: number,
  ) {
    if (!asset.photoUrls.length) return;
    setPhotoModal({
      accessId: asset.accessId,
      title: asset.assetTitle,
      urls: [...asset.photoUrls],
      index: Math.min(Math.max(index, 0), asset.photoUrls.length - 1),
    });
  }

  function openWhatsApp(asset: DealerMaintenanceTrackedAsset) {
    const phone = cleanPhoneForWhatsApp(asset.ownerPhone);
    if (!phone) {
      setNotice({ tone: 'error', text: 'No owner cellphone number is saved for this tracked asset.' });
      return;
    }
    const message = encodeURIComponent(`Good day ${asset.ownerName}, I am following up about maintenance tracking for ${asset.assetTitle} on atASSET.`);
    window.open(`https://wa.me/${phone}?text=${message}`, '_blank', 'noopener,noreferrer');
    setManagedAccessId(null);
  }

  function callOwner(asset: DealerMaintenanceTrackedAsset) {
    const phone = cleanPhoneForTel(asset.ownerPhone);
    if (!phone) {
      setNotice({ tone: 'error', text: 'No owner contact number is saved for this tracked asset.' });
      return;
    }
    setManagedAccessId(null);
    window.location.href = `tel:${phone}`;
  }

  function emailOwner(asset: DealerMaintenanceTrackedAsset) {
    const email = cleanEmail(asset.ownerEmail);
    if (!email) {
      setNotice({ tone: 'error', text: 'No owner email address is saved for this tracked asset.' });
      return;
    }
    const subject = `atASSET maintenance tracking: ${asset.assetTitle}`;
    const body = `Good day ${asset.ownerName},\n\nI am following up about maintenance tracking for ${asset.assetTitle} on atASSET.\n\nKind regards`;
    setManagedAccessId(null);
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  function closeDeleteTrackingModal() {
    if (isDeletingTracking) return;
    setDeleteTrackingTarget(null);
  }

  async function confirmDeleteTracking() {
    if (!deleteTrackingTarget || isDeletingTracking) return;
    const accessId = deleteTrackingTarget.accessId;
    setIsDeletingTracking(true);
    setNotice(null);

    try {
      const response = await fetch(`/api/dealer/maintenance/${encodeURIComponent(accessId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const payload = await response.json().catch(() => null) as TrackerResponse | null;
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || 'Failed to delete the tracked asset.');
      }

      setAssets((current) => current.filter((asset) => asset.accessId !== accessId));
      setOpenCardId((current) => (current?.startsWith(`${accessId}:`) ? null : current));
      setMaintenanceViewAccessId((current) => (current === accessId ? null : current));
      setManagedAccessId((current) => (current === accessId ? null : current));
      setReportAccessId((current) => (current === accessId ? null : current));
      setScheduleAccessId((current) => (current === accessId ? null : current));
      setPhotoIndexes((current) => {
        const next = { ...current };
        delete next[accessId];
        return next;
      });
      setDeleteTrackingTarget(null);
      clearHistoryFilters();
      setNotice({ tone: 'success', text: 'Asset removed from Maintenance Tracker.' });
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Failed to delete the tracked asset.',
      });
    } finally {
      setIsDeletingTracking(false);
    }
  }

  return (
    <main className={`${owner.page} ${assetStyles.page} ${workspaceStyles.page} ${leadStyles.leadsPage} ${leadStyles.dealerOwnerParity} ${styles.trackerPage} ${dealerAppMode ? styles.dealerApp : styles.dealerDesktop}`}>
      <section className={`${assetStyles.shell} ${workspaceStyles.shell}`}>
        {notice ? <div role={notice.tone === 'error' ? 'alert' : 'status'} className={`${assetStyles.notice} ${notice.tone === 'success' ? assetStyles.noticeSuccess : assetStyles.noticeError}`}>{notice.text}</div> : null}

        <section className={`${assetStyles.registerPanel} ${leadStyles.leadsRegisterPanel}`}>
          <WorkspaceTitlePanel
            title={dealerAppMode ? 'MAINTENANCE' : 'MAINTENANCE TRACKING'}
            helpTopic="dealerTracking"
            className={styles.maintenanceTitlePanel}
          />

          <section className={owner.maintenanceActions} style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}} aria-label="Maintenance actions">
            <button type="button" className={`${owner.toolbarButton} ${owner.toolbarAddButton}`} onClick={() => { setSelectedAsset(null); setPicker('source'); }}><span className={owner.plusMark}>+</span> Add Maintenance</button>
            <button type="button" className={`${owner.toolbarButton} ${owner.primaryButton} ${owner.toolbarDownloadButton}`} onClick={() => {setPickerSearch('');setPicker('download')}}><DownloadIcon className={owner.buttonIcon}/> Download</button>
          </section>

          <section className={`${owner.invoiceToolbar} ${owner.maintenanceSearchToolbar}`} aria-label="Maintenance toolbar">
            <label className={owner.searchWrap}>
              <SearchIcon className={owner.searchIcon}/>
              <input className={owner.searchInput} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search customer, asset, registration or work..." aria-label="Search tracked equipment"/>
              {search && <button type="button" className={owner.clearSearchButton} onClick={()=>setSearch('')} aria-label="Clear search"><CloseIcon className={owner.buttonIcon}/></button>}
            </label>
            <button type="button" className={`${owner.toolbarButton} ${owner.toolbarFilterButton}`} onClick={openFilters}>
              <FilterIcon className={owner.buttonIcon}/>{activeFilterLabel}
            </button>
          </section>

          <div className={owner.workloadFilters} role="group" aria-label="Workload filters">
            <button type="button" className={owner.secondaryButtonSmall} aria-expanded={workloadOpen} aria-controls="maintenance-week-options"
              onClick={()=>setWorkloadOpen(open=>!open)}>Workload</button>
            {(['overdue','waiting'] as const).map(key=>{
              const count=workload.filter(card=>matchesStatus(card,key)).length;
              return count || statusFilter===key ? <button type="button" key={key} className={owner.secondaryButtonSmall}
                data-urgency={key} aria-pressed={statusFilter===key} onClick={()=>{
                  setWorkloadOpen(false);setWeek(null);setStatusFilter(statusFilter===key?'all':key);
                }}>{key==='overdue'?'Overdue':'Action required'} ({count})</button> : null;
            })}
            <div id="maintenance-week-options" className={owner.weekOptions} hidden={!workloadOpen}>
              <button type="button" className={owner.secondaryButtonSmall} aria-pressed={week===null}
                onClick={()=>{setWeek(null);setWorkloadOpen(false)}}>All dates</button>
              {[0,1].map(offset=>{
                const [from,to]=weekRange(offset);
                const count=workload.filter(card=>{
                  const day=plannedDay(card.nextMaintenance);
                  return card.status!=='done' && day && day>=from && day<=to;
                }).length;
                return <button type="button" key={offset} className={owner.secondaryButtonSmall} aria-pressed={week===offset}
                  onClick={()=>{setStatusFilter('all');setWeek(offset);setWorkloadOpen(false)}}>
                  {offset?'Next week':'This week'} ({count})
                </button>;
              })}
            </div>
            {week!==null && <div className={owner.weekNavigation}>
              <button type="button" className={owner.secondaryButtonSmall} onClick={()=>setWeek(week-1)} aria-label="Previous week">Previous</button>
              <button type="button" className={owner.secondaryButtonSmall} onClick={()=>{setWeek(null);setWorkloadOpen(false)}}>All dates</button>
              <strong aria-live="polite">{formatDate(start)} – {formatDate(end)} · {filteredCards.length} booked or due</strong>
              <button type="button" className={owner.secondaryButtonSmall} onClick={()=>setWeek(week+1)} aria-label="Move forward one week">Next</button>
            </div>}
          </div>
          {!filteredCards.length && <div className={`${assetStyles.emptyState} ${workspaceStyles.emptyState}`}>
            {week !== null ? <>
              <p>{search.trim() || hasActiveFilter ? 'No matching maintenance booked or due this week.' : 'No maintenance booked or due this week.'}</p>
              <button className={owner.secondaryButtonSmall} type="button" onClick={()=>{
                clearFilters(); setSearch(''); setWeek(null); setStatusFilter('open');
              }}>View all upcoming work</button>
            </> : assets.length ? 'No maintenance cards match this search or filter.' : 'No tracked assets yet. Assets appear here after an owner or Manager enables dealer or supplier maintenance tracking.'}
          </div>}

          <div className={leadStyles.leadStack}>
            {filteredCards.map((asset) => {
              const isOpen = openCardId === asset.trackerCardId;
              const identifier = asset.registrationNumber
                ? `Registration ${asset.registrationNumber}`
                : asset.serialNumber && `Serial / VIN ${asset.serialNumber}`;
              const isCompletedCard = asset.trackerCardKind === 'done';
              const photoIndex = selectedPhotoIndex(asset);
              const activePhotoUrl = asset.photoUrls[photoIndex] ?? '';
              const hasMultiplePhotos = asset.photoUrls.length > 1;
              const activeProblems = asset.loggedProblems.filter((problem) => !problem.notedAtIso);
              const pendingScheduleProposals = asset.scheduleProposals.filter((proposal) => proposal.status === 'pending');
              const isHistoryChecking = historyAccessCheckId === asset.accessId;
              const job = asset.nextMaintenance;
              const addHistory = asset.permissions.canAddMaintenance ? ()=>setWorkChoiceAsset(asset) : undefined;
              const reviewFirst = !!job && !isCompletedCard && asset.permissions.canCreateMaintenanceSchedules && !!cardScheduleReview(job);
              const footer = job && !isCompletedCard && <MaintenanceScheduleFooter record={job} assetId={asset.assetId} assetTitle={asset.assetTitle}
                resume={resumeReview===job.id} onResumed={()=>setResumeReview(null)}
                onReading={!dealerAppMode && asset.ownerUserId===asset.dealerUserId && !asset.sharedLink ? refreshSharedWork : undefined}
                onBatch={!asset.sharedLink && asset.permissions.canAddMaintenance && asset.permissions.canCreateMaintenanceSchedules &&
                  (job.triggerType==='date' || asset.ownerUserId===asset.dealerUserId || asset.permissions.canUpdateUsage) ? async catchUp=>{
                    const response=await fetch('/api/dealer/maintenance/'+encodeURIComponent(asset.accessId),{
                      method:'POST',headers:{'Content-Type':'application/json'},
                      body:JSON.stringify({maintenanceId:job.id,maintenanceType:job.maintenanceType,
                        confirmedComplete:true,quickComplete:true,catchUp})
                    });
                    const result:TrackerCompletionResponse=await response.json();
                    if(!response.ok || !result.ok || !result.asset)throw Error(result.error || 'Refresh the schedule and try again.');
                    saveTrackerAsset(result.asset);
                    const child=result.asset.openMaintenanceRecords.find(item=>item.id===result.nextRecord?.id);
                    if(child && cardScheduleReview(child,true)) setResumeReview(child.id);
                    setNotice({tone:'success',text:'Completed records saved: '+catchUp.entries.length+'.'});
                  } : undefined}
                onComplete={asset.permissions.canAddMaintenance ? ()=>setServiceTarget({asset,record:job,fromReview:true}) : undefined}
                onAdvance={asset.permissions.canCreateMaintenanceSchedules ? async review=>{
                  const endpoint=asset.sharedLink ? `/api/asset-share-links/${asset.sharedLink.token}/assets/${asset.assetId}`
                    : '/api/dealer/maintenance/'+encodeURIComponent(asset.accessId);
                  const response=await fetch(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({maintenanceId:job.id,maintenanceType:job.maintenanceType,review})});
                  const result=await response.json();
                  if(!response.ok || !result.ok || !result.asset) throw Error(result.error || 'Refresh and review the schedule again.');
                  saveTrackerAsset(result.asset);
                  setNotice({tone:'success',text:'Schedule moved forward. No work was marked complete.'});
                } : undefined}/>;
              if (!dealerAppMode || !isOpen || asset.sharedLink) {
                const record = asset.nextMaintenance;
                const work = record && cardWork(record);
                const statusText = isCompletedCard ? 'Completed' : asset.statusLabel;
                const timing = record && !isCompletedCard ? cardUnits(remainingLabel(record, asset.usageMetric)) : '';
                const target = !record ? { value: 'Not scheduled', caption: 'Maintenance' }
                  : isCompletedCard ? { value: formatDate(record.completedAtIso), caption: 'Completed on' }
                  : cardTarget(record, dueLabel(record, asset.usageMetric), record.recurringEnabled ? recurringLabel(record) : '');
                const danger = asset.status === 'overdue' || asset.status === 'due';
                const soon = asset.status === 'due_soon' || asset.status === 'usage_needed' || record?.job?.status==='Scheduled';
                const toggle = () => isOpen ? closeAsset() : void openAsset(asset);
                return <MaintenanceDetailsCard key={asset.trackerCardId} expanded={isOpen} onToggle={toggle}
                  data-tracker-card={isOpen ? 'open' : 'closed'}
                  data-maintenance-status={isCompletedCard ? 'completed' : danger ? 'attention' : soon ? 'due-soon' : 'upcoming'}
                  className={`${owner.invoiceRow} ${owner.ledgerCard} ${isCompletedCard ? owner.maintenanceCardDone : danger ? owner.maintenanceCardOpen : soon ? owner.maintenanceCardDueSoon : owner.maintenanceCardUpcoming}`}>
                  <div className={owner.invoiceHeader}>
                    <div className={owner.invoiceTitleBlock}>
                      <h2 className={owner.invoiceTitle}>{asset.assetTitle}</h2>
                      <p className={styles.ownerName}>{asset.ownerName}</p>
                      {work && <p className={owner.workSummary}><strong>{work.label}</strong>{work.summary && <> · {work.summary}</>}</p>}
                      <div className={owner.ledgerBadges}>
                        <span className={owner.maintenanceStatusPill}>
                          <span aria-hidden="true" className={owner.statusSymbol}>{isCompletedCard ? '✓' : danger ? '!' : '◷'}</span>{statusText}
                        </span>
                        {timing && timing !== statusText && timing !== target.value && <span className={owner.timingLabel}>{timing}</span>}
                        {!!activeProblems.length && <button type="button" className={owner.secondaryButtonSmall} onClick={() => void toggleMaintenance(asset,true)}>Open problems ({activeProblems.length})</button>}
                      </div>
                    </div>
                    <div className={owner.invoiceHeaderAside}>
                      <div className={owner.invoiceValueBlock}>
                        <strong className={owner.invoicePrice}>{target.value}</strong>
                        {target.caption && <span className={owner.invoiceVatLabel}>{target.caption}</span>}
                      </div>
                      {!asset.permissions.canAddMaintenance && <details className={styles.accessHint} data-tracker-actions onClick={event=>event.stopPropagation()}>
                        <summary>{asset.permissions.canCreateMaintenanceSchedules ? 'Scheduling access only' : 'View only'}</summary>
                        <p>{asset.permissions.canCreateMaintenanceSchedules ? 'You can schedule work. Ask the owner for permission to record completed work.' : 'Ask the owner for permission to schedule or record work.'}</p>
                      </details>}
                      <div data-tracker-actions className={`${owner.rowActions} ${styles.ownerActions}`}>
                        {!reviewFirst && record?.job?.status!=='Scheduled' && asset.permissions.canAddMaintenance && <button type="button" className={`${owner.secondaryButtonSmall} ${owner.invoiceOpenButton}`} onClick={() => record && !isCompletedCard ? setServiceTarget({asset,record}) : setWorkChoiceAsset(asset)}>
                          <CheckIcon />{isCompletedCard || !record ? 'Record work' : record.problemRepair ? 'Record repair' : record.maintenanceType === 'checkup' ? 'Record checkup' : 'Record service'}</button>}
                        <button type="button" className={`${owner.secondaryButtonSmall} ${owner.invoiceEditButton}`} aria-expanded={isOpen} onClick={toggle}><ChevronDownIcon className={owner.detailsChevron}/>{isOpen ? 'Hide details' : 'View details'}</button>
                        <button type="button" aria-label={`Manage ${asset.assetTitle}`} className={`${owner.secondaryButtonSmall} ${owner.ledgerManageButton}`} onClick={() => setManagedAccessId(asset.trackerCardId)}><ManageIcon className={owner.buttonIcon}/>Manage</button>
                      </div>
                    </div>
                  </div>
                  {record && !isCompletedCard && <>
                    {isOpen && record.estimatedDueDate && <p className={owner.ledgerMeta}>{seasonalCountdown(record.maintenanceType,record.estimatedDueDate)} · {formatDate(record.estimatedDueDate)}
                      {record.seasonalBasis?.map(s=>' · '+s.name+' season').join('')}</p>}
                    {record.readingWarning && <p className={owner.ledgerMeta}>{record.readingWarning}</p>}
                    {record.job && (isOpen || record.job.status==='Scheduled'
                      ? <WorkshopJobPanel key={record.job.version} job={record.job} id={record.id} access={asset.accessId} refresh={refreshSharedWork}/>
                      : <p className={owner.ledgerMeta}>{record.job.problem ? record.job.decision || 'Awaiting owner approval' : record.job.status}
                          {record.job.date && ' · '+formatDate(record.job.date)}</p>)}
                    {isOpen && record.brief?.instructions && <p className={owner.ledgerMeta}>Workshop instructions · {record.brief.instructions}</p>}
                  </>}
                  {isOpen && <section className={owner.ledgerDetails} aria-label="Maintenance details">
                    <h3>Maintenance details</h3>
                    <div className={owner.ledgerDetailsGrid}>
                      <dl className={owner.ledgerDetailGroup}>
                        <div><dt>Customer</dt><dd>{asset.ownerName}</dd></div>
                        {identifier && <div><dt>Asset ID</dt><dd>{identifier}</dd></div>}
                        {String(asset.usageMetric)!=='none' && <div><dt>Current usage</dt><dd>{formatUsage(asset.currentUsage,asset.usageMetric)}</dd></div>}
                        <div><dt>Work</dt><dd>{record?.title || asset.statusLabel}</dd></div>
                        {record && !isCompletedCard && <MaintenanceEmailStatus workshop key={record.id} id={record.id}/>}
                      </dl>
                      {isCompletedCard && record ? <>
                        <MaintenanceCompletionFields notes={record.completedNotes||record.notes||''} completedBy={record.completedBy}/>
                        <dl className={owner.ledgerDetailGroup}>
                          <div><dt>Completed on</dt><dd>{formatDate(record.completedAtIso)}</dd></div>
                          <div><dt>Usage at completion</dt><dd>{record.completedUsage==null?'Not recorded':formatUsage(record.completedUsage,record.usageMetric||asset.usageMetric)}</dd></div>
                        </dl>
                      </> : <>
                        <dl className={owner.ledgerDetailGroup}>
                          <div><dt>Assigned to</dt><dd>{record?.assignedName||'Unassigned'}</dd></div>
                          <div><dt>Notes</dt><dd>{record?.notes||'—'}</dd></div>
                        </dl>
                        <dl className={owner.ledgerDetailGroup}>
                          <div><dt>Interval</dt><dd>{record ? recurringLabel(record) : '—'}</dd></div>
                          <div><dt>Reminder</dt><dd>{record?.alertBeforeValue!=null ? reminderText(record) : '—'}</dd></div>
                        </dl>
                      </>}
                    </div>
                    <div className={owner.rowActions}>
                      <button type="button" aria-label="View maintenance history" className={`${owner.secondaryButtonSmall} ${owner.neutralAction}`} onClick={() => void toggleMaintenance(asset)} disabled={isHistoryChecking}>History</button>
                      {!asset.sharedLink && <button type="button" className={`${owner.secondaryButtonSmall} ${owner.stopAction}`} onClick={() => setDeleteTrackingTarget(asset)}>Stop tracking</button>}
                    </div>
                    {record && <ReviewHistory reviews={record.scheduleReviews} work={record.maintenanceType} onHistory={addHistory}/>}
                  </section>}
                  {footer}
                </MaintenanceDetailsCard>;
              }
              return (
                <MaintenanceDetailsCard data-tracker-card={isOpen ? 'open' : 'closed'} expanded={isOpen} onToggle={() => isOpen ? closeAsset() : openAsset(asset)} key={asset.trackerCardId} className={`${workspaceStyles.card} ${leadStyles.leadThread} ${trackerCardStatusClass(asset.status)} ${isOpen ? leadStyles.leadThreadOpen : ''} ${openCardId && !isOpen ? styles.trackerCardMuted : ''}`}>
                  <div className={sharedStyles.detailActions}>
                    <div className={leadStyles.clientActionRow}>
                      <button type="button" className={`${assetStyles.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionDanger} ${leadStyles.deleteLeadButton}`} onClick={() => setDeleteTrackingTarget(asset)}>Delete</button>
                      <button type="button" className={`${assetStyles.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionNeutral} ${leadStyles.closeLeadButton}`} onClick={closeAsset}>Close</button>
                    </div>
                  </div>
                  {isOpen ? (
                    <div className={`${assetStyles.assetCard} ${leadStyles.leadAssetCard} ${assetStyles.assetCardExpanded} ${styles.trackerExpandedCard}`}>
                      <div className={`${assetStyles.assetHeader} ${leadStyles.leadAssetHeader} ${styles.trackerExpandedHeader}`}>
                        <div className={`${assetStyles.assetTitleBlock} ${styles.trackerAssetIdentity}`}>
                          <h2>{asset.assetTitle}</h2>
                          {identifier && <p className={sharedStyles.detailIdentity}>{identifier}</p>}
                          <p className={sharedStyles.detailIdentity}>{asset.ownerName}</p>
                          {dealerAppMode ? (
                            <dl className={styles.trackerAssetFacts}>
                              {asset.detailFacts?.map(fact => <div key={fact.key}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
                            </dl>
                          ) : <p>{trackingAssetMeta(asset)}</p>}
                          {asset.grantedByName && asset.grantedByName !== asset.ownerName && <div className={assetStyles.assetMetaRow}><span className={assetStyles.assetSavedDateLabel}>Tracking shared by {asset.grantedByName}</span></div>}
                        </div>
                        <div className={`${assetStyles.assetHeaderAside} ${leadStyles.leadAssetHeaderAside} ${styles.trackerExpandedAside}`}>
                          <div className={`${assetStyles.valueBlock} ${leadStyles.leadValueBlock} ${styles.trackerStatusValue}`}>
                            <strong>{asset.statusLabel}</strong>
                            {!dealerAppMode ? <span>Maintenance status</span> : null}
                          </div>

                          <div className={`${assetStyles.assetHeaderActions} ${leadStyles.leadAssetHeaderActions} ${styles.trackerHeaderActions}`}>
                            {!reviewFirst && !isCompletedCard && asset.nextMaintenance && asset.permissions.canAddMaintenance ? (
                              <button
                                type="button"
                                className={`${assetStyles.optionsButton} ${styles.serviceActionButton} ${owner.recordScheduledWork}`}
                                onClick={() => setServiceTarget({ asset, record: asset.nextMaintenance as DealerMaintenanceRecordSummary })}
                                aria-haspopup="dialog"
                                aria-label={`Record ${asset.nextMaintenance.maintenanceType} for ${asset.assetTitle}`}
                              >
                                <ServiceIcon className={assetStyles.buttonIcon} />
                                <span>{asset.nextMaintenance.problemRepair ? 'Repair' : asset.nextMaintenance.maintenanceType === 'checkup' ? 'Checkup' : 'Service'}</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={`${assetStyles.optionsButton} ${assetStyles.sharedNoteActionButton} ${styles.maintenanceViewButton}`}
                              onClick={() => void toggleMaintenance(asset)}
                              disabled={Boolean(historyAccessCheckId)}
                              aria-haspopup="dialog"
                              aria-label="View maintenance history"
                            >
                              <MaintenanceIcon className={assetStyles.buttonIcon} />
                              <span>
                                {isHistoryChecking
                                  ? 'Checking…'
                                  : 'History'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className={`${assetStyles.optionsButton} ${leadStyles.leadManageButton} ${styles.manageButton}`}
                              onClick={() => setManagedAccessId(asset.trackerCardId)}
                              aria-label={`Manage ${asset.assetTitle}`}
                            >
                              <ManageIcon className={assetStyles.buttonIcon} />
                              <span>Manage</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <SharedPhotoLayout compact className={`${assetStyles.assetBody} ${leadStyles.leadAssetBody} ${styles.trackerAssetBody}`} gallery={
                        <div className={`${assetStyles.previewWrap} ${leadStyles.leadPreviewWrap} ${styles.trackerPhotoWrap}`}>
                          <div className={`${assetStyles.previewStage} ${leadStyles.leadPreviewStage} ${styles.trackerPhotoStage}`}>
                            {activePhotoUrl ? (
                              <>
                                <button
                                  type="button"
                                  className={leadStyles.leadPreviewOpenButton}
                                  onClick={() => openPhotoModal(asset, photoIndex)}
                                  data-tooltip="View photo"
                                  aria-label={`Open ${asset.assetTitle} photo ${photoIndex + 1}`}
                                >
                                  <img
                                    src={activePhotoUrl}
                                    alt={`${asset.assetTitle} photo ${photoIndex + 1}`}
                                    className={`${assetStyles.previewImage} ${leadStyles.leadPreviewImage}`}
                                  />
                                  <span className={`${leadStyles.leadPreviewOpenLabel} ${styles.trackerPhotoLabel}`}>Open photo</span>
                                </button>

                                {hasMultiplePhotos ? (
                                  <>
                                    <button
                                      type="button"
                                      className={`${assetStyles.previewNavButton} ${assetStyles.previewNavPrev}`}
                                      onClick={() => cyclePhoto(asset, -1)}
                                      data-tooltip="Previous photo"
                                      aria-label="Show previous photo"
                                    >
                                      <ChevronLeftIcon className={assetStyles.buttonIcon} />
                                    </button>
                                    <button
                                      type="button"
                                      className={`${assetStyles.previewNavButton} ${assetStyles.previewNavNext}`}
                                      onClick={() => cyclePhoto(asset, 1)}
                                      data-tooltip="Next photo"
                                      aria-label="Show next photo"
                                    >
                                      <ChevronRightIcon className={assetStyles.buttonIcon} />
                                    </button>
                                    <div className={assetStyles.previewCounter}>
                                      {photoIndex + 1} / {asset.photoUrls.length}
                                    </div>
                                  </>
                                ) : null}
                              </>
                            ) : (
                              <AssetPhotoNotice className={`${assetStyles.previewPlaceholder} ${leadStyles.leadPreviewPlaceholder}`} shared />
                            )}
                          </div>

                          {hasMultiplePhotos ? (
                            <div className={`${assetStyles.previewThumbRow} ${leadStyles.leadPreviewThumbRow}`}>
                              {asset.photoUrls.map((url, index) => (
                                <button
                                  type="button"
                                  key={`${asset.accessId}-tracking-photo-${index}`}
                                  className={`${assetStyles.previewThumbButton} ${leadStyles.leadPreviewThumbButton} ${index === photoIndex ? assetStyles.previewThumbButtonActive : ''}`}
                                  onClick={() => {
                                    selectPhoto(asset, index);
                                    openPhotoModal(asset, index);
                                  }}
                                  data-tooltip={`View photo ${index + 1}`}
                                  aria-label={`Open photo ${index + 1}`}
                                >
                                  <img
                                    src={url}
                                    alt={`${asset.assetTitle} thumbnail ${index + 1}`}
                                    className={`${assetStyles.previewThumbImage} ${leadStyles.leadPreviewThumbImage}`}
                                  />
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      }>
                        <div className={`${assetStyles.assetDetailsPanel} ${styles.trackerDetailsPanel}`}>
                          <div className={`${assetStyles.assetDetailsGrid} ${styles.trackerDetailsGrid}`}>
                            <div className={assetStyles.assetPrimaryDetails}>
                              <div className={styles.detailGroupHeader}><h3>Asset details</h3></div>
                              {savedDetail(asset.serialNumber) && <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="serial"/>Serial / VIN</span><strong>{asset.serialNumber}</strong></div>}
                              {savedDetail(asset.registrationNumber) && <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="registration"/>Registration</span><strong>{asset.registrationNumber}</strong></div>}
                              {asset.detailFacts?.map(fact => <div key={fact.key} className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind={fact.key}/>{fact.label}</span><strong>{fact.value}</strong></div>)}
                            </div>

                            <div className={assetStyles.assetPrimaryDetails}>
                              <div className={styles.detailGroupHeader}>
                                <h3>Maintenance details</h3>
                                <span className={`${styles.detailStatus} ${isCompletedCard ? styles.detailStatusComplete : ''}`}>
                                  <AssetDetailIcon kind="status" />{isCompletedCard ? 'Completed' : asset.statusLabel}
                                </span>
                              </div>
                              {job && <ReviewHistory reviews={job.scheduleReviews} work={job.maintenanceType} onHistory={addHistory}/>}
                              {dealerAppMode && <AppMaintenanceActions apiBase={`/api/dealer/maintenance/${asset.accessId}`} assetTitle={asset.assetTitle} scheduleLabel={asset.scheduleProposals.some(p => p.status === 'pending') ? 'Create schedule' : asset.nextMaintenance ? 'Edit schedule' : 'Schedule maintenance'} canViewChecklist={asset.permissions.canAddMaintenance || asset.permissions.canViewMaintenanceReports || asset.permissions.canCreateMaintenanceSchedules} canParts={asset.permissions.canViewParts || asset.permissions.canAddParts} onRecord={asset.permissions.canAddMaintenance ? tasks => tasks ? checklistWork(asset,tasks) : setWorkChoiceAsset(asset) : undefined} onSchedule={asset.permissions.canCreateMaintenanceSchedules ? tasks => {if(tasks)return checklistSchedule(asset,tasks);setSelectedSchedule(isCompletedCard ? null : asset.nextMaintenance?.id || null);setNewSchedule(isCompletedCard);setScheduleAccessId(asset.accessId)} : undefined} />}
                              <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="maintenance"/>{isCompletedCard ? 'Work type' : 'Next'}</span><strong>{asset.nextMaintenance?.title || 'Nothing currently due'}</strong></div>
                              <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="year"/>{isCompletedCard ? 'Completed on' : asset.nextMaintenance?.maintenanceType === 'checkup' ? 'Checkup due' : 'Service due'}</span><strong>{asset.nextMaintenance ? (isCompletedCard ? formatDate(asset.nextMaintenance.completedAtIso) : dueLabel(asset.nextMaintenance, asset.usageMetric)) : 'Not scheduled'}</strong></div>
                              <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="usage"/>{isCompletedCard ? 'Recorded usage' : 'Remaining'}</span><strong>{asset.nextMaintenance ? (isCompletedCard ? formatUsage(asset.nextMaintenance.completedUsage, asset.nextMaintenance.usageMetric || asset.usageMetric) : remainingLabel(asset.nextMaintenance, asset.usageMetric)) : 'No action required'}</strong></div>
                              <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="sharedBy"/>Shared by</span><strong>{asset.grantedByName || 'Asset owner'}</strong></div>
                              {asset.nextMaintenance?.recurringEnabled ? (
                                <div className={assetStyles.assetDetailRow}><span className={cardLayout.detailLabel}><AssetDetailIcon kind="recurring"/>Recurring</span><strong>{recurringLabel(asset.nextMaintenance)}</strong></div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </SharedPhotoLayout>

                      {!isCompletedCard && (activeProblems.length > 0 || pendingScheduleProposals.length > 0) ? (
                      <div className={styles.trackerSections}>
                        {asset.permissions.canViewLoggedProblems && activeProblems.length > 0 ? (
                          <button type="button" className={styles.openProblemsButton} onClick={() => toggleMaintenance(asset, true)} disabled={Boolean(historyAccessCheckId)}>
                            <AssetDetailIcon kind="maintenance" />
                            {activeProblems.length} open {activeProblems.length === 1 ? 'problem' : 'problems'}
                          </button>
                        ) : null}
                        {pendingScheduleProposals.length > 0 ? (
                        <details className={styles.section}>
                          <summary>
                            <div>
                              <span>Schedules from your dealer or supplier</span>
                              <h3>Awaiting owner approval</h3>
                              <small>{pendingScheduleProposals.length
                                ? `${pendingScheduleProposals.length} proposed schedule${pendingScheduleProposals.length === 1 ? '' : 's'} waiting for the owner.`
                                : 'No schedule decisions are waiting.'}</small>
                            </div>
                            <strong>
                              {pendingScheduleProposals.length}
                              <ChevronDownIcon className={styles.sectionChevron} />
                            </strong>
                          </summary>
                          {pendingScheduleProposals.length ? (
                            <div className={styles.recordList}>
                              {pendingScheduleProposals.map((proposal) => (
                                <ProposalCard key={proposal.id} proposal={proposal} />
                              ))}
                            </div>
                          ) : (
                            <div className={styles.sectionEmpty}>The owner has no proposed schedules waiting for a decision.</div>
                          )}
                        </details>

                        ) : null}
                      </div>
                      ) : null}
                    </div>
                  ) : null}
                  {footer}
                </MaintenanceDetailsCard>
              );
            })}
          </div>
        </section>
      </section>

      {deleteTrackingTarget ? (
        <div className={`${assetStyles.modalOverlay} ${assetStyles.confirmDeleteOverlay} ${workspaceStyles.modalOverlay}`} data-website-overlay>
          <div className={assetStyles.modalBackdrop} data-website-overlay onClick={closeDeleteTrackingModal} />
          <div
            className={`${assetStyles.deleteConfirmModal} ${workspaceStyles.modal} ${leadStyles.leadDeleteModal} ${styles.trackerDeleteModal} ${dialogStyles.surface}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-tracking-title"
            aria-describedby="delete-tracking-copy"
          >
            <div className={`${assetStyles.deleteConfirmContent} ${leadStyles.leadDeleteContent}`}>
              <div className={`${assetStyles.deleteConfirmHeader} ${workspaceStyles.modalHeader} ${dialogStyles.header} ${leadStyles.leadDeleteHeader} ${dialogStyles.inset}`}>
                <div>
                  <h3 id="delete-tracking-title">Delete tracking?</h3>
                  <p id="delete-tracking-copy">This removes the asset from your Maintenance Tracker.</p>
                </div>
                <button
                  type="button"
                  className={`${assetStyles.modalCloseButton} ${workspaceStyles.modalClose} ${dialogStyles.close} ${leadStyles.leadDeleteCloseButton}`}
                  onClick={closeDeleteTrackingModal}
                  aria-label="Close tracking delete confirmation"
                  disabled={isDeletingTracking}
                  data-modal-close="true"
                >
                  <CloseIcon className={assetStyles.buttonIcon} />
                </button>
              </div>

              <div className={`${assetStyles.deleteConfirmAsset} ${leadStyles.leadDeleteSummary}`}>
                <span>Selected tracking</span>
                <strong>{deleteTrackingTarget.ownerName}</strong>
                <small>{[deleteTrackingTarget.assetTitle, trackingAssetMeta(deleteTrackingTarget)].filter(Boolean).join(' · ')}</small>
              </div>

              <div className={leadStyles.leadDeleteWarning}>
                <strong>Maintenance tracking access will stop.</strong>
                <span>The owner’s records stay saved and they can share this asset with you again.</span>
              </div>

              <div className={`${assetStyles.deleteConfirmActions} ${workspaceStyles.modalFooter} ${leadStyles.leadDeleteActions}`}>
                <button
                  type="button"
                  className={`${assetStyles.primaryButton} ${assetStyles.deleteConfirmButton} ${leadStyles.leadDeleteConfirmButton}`}
                  onClick={() => void confirmDeleteTracking()}
                  disabled={isDeletingTracking}
                >
                  <span>{isDeletingTracking ? 'Deleting...' : 'Delete tracking'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {historyAsset ? (
        <div className={`${assetStyles.modalOverlay} ${workspaceStyles.modalOverlay} ${styles.historyModalOverlay}`} data-website-overlay>
          <div className={assetStyles.modalBackdrop} data-website-overlay onClick={closeHistory} />
          <section
            className={`${assetStyles.modalCard} ${workspaceStyles.modal} ${styles.historyModal} ${dialogStyles.surface} ${dialogStyles.flush}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="maintenance-history-title"
          >
            <header className={`${assetStyles.modalHeader} ${workspaceStyles.modalHeader} ${dialogStyles.header} ${styles.historyModalHeader}`}>
              <div className={assetStyles.modalHeaderText}>
                <h3 id="maintenance-history-title">Asset history</h3>
                <p>{historyAsset.assetTitle} · Maintenance, problems and notes.</p>
              </div>
              <button type="button" className={`${assetStyles.modalCloseButton} ${workspaceStyles.modalClose} ${dialogStyles.close}`} onClick={closeHistory} aria-label="Close maintenance history" data-modal-close="true">
                <CloseIcon className={assetStyles.buttonIcon} />
              </button>
            </header>

            <div className={`${assetStyles.modalScrollBody} ${workspaceStyles.modalBody} ${styles.historyModalBody} ${dialogStyles.body}`}>
                <section className={`${styles.historyStep} ${styles.historyChoiceStep}`} aria-label="Choose maintenance history information">
                <div className={styles.historyTypeTabs} aria-label="Filter maintenance history by record type">
                  {historyRecordTypeOptions.map((option) => {
                    const count = option.value === 'maintenance'
                      ? historyAsset.completedMaintenanceRecords.length
                      : option.value === 'notes'
                        ? historyAsset.loggedProblems.length
                        : totalHistoryCount;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={historyRecordType === option.value ? styles.historyTypeTabActive : ''}
                        aria-pressed={historyRecordType === option.value}
                        onClick={() => chooseHistoryRecordType(option.value as HistoryRecordType)}
                      >
                        {!dealerAppMode ? (
                          <span className={styles.historyChoiceIcon}>
                            <HistoryRecordIcon type={option.value as HistoryRecordType} />
                          </span>
                        ) : null}
                        <span className={styles.historyChoiceCopy}>
                          <strong>{option.label}</strong>
                        </span>
                        <b>{count}</b>
                      </button>
                    );
                  })}
                </div>
                </section>

                <div className={styles.historyToolbar}>
                  <label className={styles.maintenanceSearchField}>
                    <SearchIcon className={styles.maintenanceSearchIcon} />
                    <input type="search" value={maintenanceSearch}
                      onChange={(event) => setMaintenanceSearch(event.target.value)}
                      placeholder="Search work, notes or names"
                      aria-label={`Search maintenance history for ${historyAsset.assetTitle}`} />
                    {maintenanceSearch ? <button type="button" onClick={() => setMaintenanceSearch('')} aria-label="Clear history search"><CloseIcon className={assetStyles.buttonIcon} /></button> : null}
                  </label>
                  <label className={styles.historyPeriod}>
                    <span>Date range</span>
                    <AtAssetSelect value={historyTimelineFilter} onChange={(event) => chooseHistoryTimeline(event.target.value as HistoryTimelineFilter)} aria-label="History date range">
                      {historyTimelineOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </AtAssetSelect>
                  </label>
                </div>
                {historyTimelineFilter === 'custom' ? (
                  <div className={styles.historyDateRange}>
                    <label className={styles.historyDateField}>
                      <span>From date</span>
                      <DateInput autoSlashes
                        value={historyFromDate}
                        max={historyToDate || undefined}
                        onValueChange={(value) => setHistoryFromDate(value)}
                        aria-label={`Maintenance history from date for ${historyAsset.assetTitle}`}
                      />
                    </label>
                    <label className={styles.historyDateField}>
                      <span>To date</span>
                      <DateInput autoSlashes
                        value={historyToDate}
                        min={historyFromDate || undefined}
                        onValueChange={(value) => setHistoryToDate(value)}
                        aria-label={`Maintenance history to date for ${historyAsset.assetTitle}`}
                      />
                    </label>
                    <button
                      type="button"
                      className={`${assetStyles.secondaryButton} ${styles.historyClearButton}`}
                      onClick={() => {
                        setHistoryFromDate('');
                        setHistoryToDate('');
                      }}
                      disabled={!historyFromDate && !historyToDate}
                    >
                      Clear dates
                    </button>
                  </div>
                ) : null}


                <section className={`${styles.historyStep} ${styles.historyRecordsStep}`} aria-label="Maintenance history records">
                <div className={styles.historyListHeading}>
                  <span role="status">{historyOpenProblemsOnly ? 'Open problems · ' : ''}{historyItems.length} {historyItems.length === 1 ? 'record' : 'records'} · Newest first</span>
                  {historyFiltersActive ? <button type="button" className={styles.historyClearAllButton} onClick={showAllHistory}>Reset filters</button> : null}
                </div>

                {historyItems.length ? (
                  <div className={styles.historyTimeline}>
                    {historyItems.map((item) => (
                      <div key={`${item.kind}-${item.id}`} className={styles.historyTimelineItem}>
                        <div className={styles.historyTimelineRail} aria-hidden="true"><span /></div>
                        <div className={styles.historyTimelineEntry}>
                          <details className={styles.historyRecordDetails}>
                            <summary>
                              <span className={styles.historyRecordIcon} aria-hidden="true"><HistoryRecordIcon type={item.kind === 'maintenance' ? 'maintenance' : 'notes'} /></span>
                              <span className={styles.historyRecordHeading}>
                                <strong>{item.kind === 'maintenance' ? item.record.title : item.problem.summary || 'Problem or note'}</strong>
                                <span>{item.kind === 'maintenance' ? 'Maintenance completed' : item.problem.notedAtIso ? 'Resolved problem / note' : 'Open problem / note'} · <time dateTime={item.dateIso}>{formatDate(item.dateIso, item.kind!=='maintenance')}</time></span>
                              </span>
                              <span className={styles.historyExpandLabel}><span className={styles.historyShowLabel}>View details</span><span className={styles.historyHideLabel}>Hide details</span><span className={styles.historyExpandMark} aria-hidden="true" /></span>
                            </summary>
                          {item.kind === 'maintenance'
                            ? <RecordCard record={item.record} asset={historyAsset} />
                            : <ProblemCard problem={item.problem} historical />}
                          </details>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={`${styles.sectionEmpty} ${styles.historyEmptyState}`}>
                    <strong>{!totalHistoryCount ? 'No history saved yet' : !historyCategoryCount ? historyRecordType === 'notes' ? 'No problems or notes yet' : 'No completed maintenance yet' : 'No matching records'}</strong>
                    <span>{!totalHistoryCount ? 'Completed maintenance and saved notes will appear here.' : !historyCategoryCount ? historyRecordType === 'notes' ? 'Problems and notes reported for this asset will appear here.' : 'Completed services, checks and repairs will appear here.' : 'Try another search or reset the filters to see all history.'}</span>
                  </div>
                )}

                </section>
            </div>

            <footer className={`${assetStyles.formActions} ${workspaceStyles.modalFooter} ${styles.historyModalFooter} ${dialogStyles.footer}`}>
              <button type="button" className={assetStyles.secondaryButton} onClick={closeHistory}>Close</button>
            </footer>
          </section>
        </div>
      ) : null}

      {selectedManageAsset?.sharedLink ? <SharedScheduledWork assetTitle={selectedManageAsset.assetTitle} accessId={selectedManageAsset.accessId}
        showAssetLink={!dealerAppMode} link={selectedManageAsset.sharedLink} selection={selectedManageAsset.sharedLink.selection} canEdit={selectedManageAsset.permissions.canCreateMaintenanceSchedules}
        canRecord={!!selectedManageAsset.permissions.canAddMaintenance} onClose={()=>setManagedAccessId(null)} onChanged={refreshSharedWork}/> : null}
      {managedAsset && shareRecord && managedAsset.nextMaintenance?.id===shareRecord ? (
        <MaintenanceShare key={shareRecord} job={managedAsset.nextMaintenance}
          summary={shareSummary(managedAsset.assetTitle,managedAsset.nextMaintenance,dueLabel(managedAsset.nextMaintenance,managedAsset.usageMetric))}
          cancel={()=>{setShareRecord(null);setManagedAccessId(null)}}/>
      ) : managedAsset ? (
        <LeadManageDialog closeLabel="Close tracking management" title={managedAsset.assetTitle}
          description={trackingAssetMeta(managedAsset).replace('Current Usage:', 'Usage:')} onClose={() => {setShareRecord(null);setPinRecord(null);setManagedAccessId(null)}} ownerLayout={!dealerAppMode}>
          <div className={assetStyles.optionsContent}>
            {!pinRecord && managedAsset.permissions.canCreateMaintenanceSchedules && managedAsset.permissions.canUpdateUsage &&
              ['hours','km'].includes(managedAsset.usageMetric) && !managedAsset.inventoryRegisterId &&
              <DealerForecast key={managedAsset.accessId} accessId={managedAsset.accessId} metric={managedAsset.usageMetric}/>}
            {pinRecord && pinRecord===managedAsset.nextMaintenance?.id ? <PinSettings kind="job" id={pinRecord} back={()=>setPinRecord(null)}/> : <WholeRowGrid className={`${assetStyles.optionsGrid} ${assetStyles.assetOptionsGrid} ${assetStyles.ownerCommandGrid} ${manageActionStyles.grid} ${owner.maintenanceMenu} ${dealerAppMode ? '' : registerActions.menu}`} data-manage-actions>
              {!dealerAppMode && <button type="button" className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`}
                data-manage-action="details" onClick={()=>window.location.assign(managedAsset.inventoryRegisterId
                  ? '/asset-register?'+new URLSearchParams({registerId:managedAsset.inventoryRegisterId,assetId:managedAsset.assetId})
                  : '/leads?tracked='+encodeURIComponent(managedAsset.accessId))}>
                <AssetActionIcon action="details" className={assetStyles.buttonIcon}/><span><strong>View asset</strong><small>Open the asset record.</small></span>
              </button>}
              <AppMaintenanceActions ownerManage showPartsDownload={managedAsset.permissions.canViewParts && !managedAsset.permissions.canAddParts} apiBase={`/api/dealer/maintenance/${managedAsset.accessId}`} assetTitle={managedAsset.assetTitle} scheduleLabel={managedAsset.scheduleProposals.some(p => p.status === 'pending') ? 'Create schedule' : managedAsset.nextMaintenance?.status === 'upcoming' ? 'Edit schedule' : 'Schedule maintenance'} canViewChecklist={managedAsset.permissions.canAddMaintenance || managedAsset.permissions.canViewMaintenanceReports || managedAsset.permissions.canCreateMaintenanceSchedules} canParts={managedAsset.permissions.canViewParts || managedAsset.permissions.canAddParts} onRecord={managedAsset.permissions.canAddMaintenance ? (tasks) => { setManagedAccessId(null); if(tasks)return checklistWork(managedAsset,tasks); beginAdd(managedAsset); } : undefined} onSchedule={managedAsset.permissions.canCreateMaintenanceSchedules ? (tasks) => { setManagedAccessId(null); if(tasks)return checklistSchedule(managedAsset,tasks); setSelectedSchedule(managedAsset.nextMaintenance?.status === 'upcoming' ? managedAsset.nextMaintenance.id : null); setNewSchedule(managedAsset.nextMaintenance?.status === 'done'); setScheduleAccessId(managedAsset.accessId); } : undefined} />
              {!dealerAppMode && managedAsset.ownerUserId===managedAsset.dealerUserId && managedAsset.nextMaintenance?.status==='upcoming' &&
                <>
                <button data-maintenance-action="share" type="button" className={assetStyles.optionActionButton} onClick={()=>setShareRecord(managedAsset.nextMaintenance!.id)}>
                  <i aria-hidden="true"><ShareIcon/></i><span><strong>Share</strong><small>WhatsApp, QR code or link.</small></span></button>
                <button data-maintenance-action="pin" type="button" className={assetStyles.optionActionButton} onClick={()=>setPinRecord(managedAsset.nextMaintenance!.id)}>
                  <i aria-hidden="true"><PinIcon/></i><span><strong>Temporary PIN</strong><small>Manage access to this job.</small></span></button></>}
                  <button data-manage-action="whatsapp"
                    type="button"
                    className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction} ${assetStyles.optionFeaturedButton} ${leadStyles.whatsAppActionButton}`}
                    onClick={() => openWhatsApp(managedAsset)}
                    disabled={!cleanPhoneForWhatsApp(managedAsset.ownerPhone)}
                    title={!cleanPhoneForWhatsApp(managedAsset.ownerPhone) ? 'No owner cellphone number is saved.' : undefined}
                  >
                    <WhatsAppIcon className={`${assetStyles.buttonIcon} ${leadStyles.whatsAppIcon}`} />
                    <span>
                      <strong>WhatsApp owner</strong>
                      <small>{managedAsset.ownerPhone ? 'Message the owner.' : 'No owner number saved.'}</small>
                    </span>
                  </button>

                  <button data-manage-action="phone"
                    type="button"
                    className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`}
                    onClick={() => callOwner(managedAsset)}
                    disabled={!cleanPhoneForTel(managedAsset.ownerPhone)}
                    title={!cleanPhoneForTel(managedAsset.ownerPhone) ? 'No owner contact number is saved.' : undefined}
                  >
                    <PhoneIcon className={assetStyles.buttonIcon} />
                    <span>
                      <strong>Call owner</strong>
                      <small>{managedAsset.ownerPhone ? 'Call the owner.' : 'No owner number saved.'}</small>
                    </span>
                  </button>

                  <button data-manage-action="email"
                    type="button"
                    className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`}
                    onClick={() => emailOwner(managedAsset)}
                    disabled={!cleanEmail(managedAsset.ownerEmail)}
                    title={!cleanEmail(managedAsset.ownerEmail) ? 'No owner email address is saved.' : undefined}
                  >
                    <EmailIcon className={assetStyles.buttonIcon} />
                    <span>
                      <strong>Email owner</strong>
                      <small>{cleanEmail(managedAsset.ownerEmail) ? 'Email the owner.' : 'No owner email saved.'}</small>
                    </span>
                  </button>

                  <button data-manage-action="maintenanceReports"
                    type="button"
                    className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`}
                    onClick={() => {
                      setManagedAccessId(null);
                      setReportAccessId(managedAsset.accessId);
                    }}
                    disabled={!managedAsset.permissions.canViewMaintenanceReports}
                    title={!managedAsset.permissions.canViewMaintenanceReports ? 'The asset owner has not granted maintenance report access.' : undefined}
                  >
                    <AssetActionIcon action="reports" className={assetStyles.buttonIcon} />
                    <span>
                      <strong>Maintenance reports</strong>
                      <small>{managedAsset.permissions.canViewMaintenanceReports ? 'Download maintenance history.' : 'Owner permission is required.'}</small>
                    </span>
                  </button>

                  <button data-manage-action="costOfOwnership"
                    type="button"
                    className={`${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`}
                    onClick={() => {
                      setManagedAccessId(null);
                      setCostReportAccessId(managedAsset.accessId);
                    }}
                    disabled={!managedAsset.permissions.canViewCostOfOwnership}
                    title={!managedAsset.permissions.canViewCostOfOwnership
                      ? 'The asset owner has not granted Cost of Ownership access.'
                      : undefined}
                  >
                    <AssetActionIcon action="costOfOwnership" className={assetStyles.buttonIcon} />
                    <span>
                      <strong>Cost of ownership</strong>
                      <small>{managedAsset.permissions.canViewCostOfOwnership ? 'Download a cost report.' : 'Owner permission is required.'}</small>
                    </span>
                  </button>
            </WholeRowGrid>}
          </div>
        </LeadManageDialog>
      ) : null}

      {picker === 'source' && <MaintenanceEntryChoice step="source"
        assetTitle="Where would you like to choose an asset from?"
        onSource={openSource} onClose={() => leavePicker(null)} />}
      {picker === 'add' && !choosingClient && <SingleAssetPicker
        assets={visibleAssets.map(item => ({ ...item, id: item.assetId, title: item.assetTitle, client: item.ownerName }))}
        subtitle={client?.name ?? 'My own assets'} loading={loadingClients} busy={openingAsset} error={pickerError}
        onClose={() => leavePicker(null)}
        onBack={() => {
          if (source === 'own') return leavePicker('source');
          pickerRequest.current++;
          setOpeningAsset(false);
          chooseClient(null);
        }}
        onNext={openChoice} />}
      {choosingClient && <div className={`${owner.page} ${owner.modalBackdrop} ${pickerStyles.overlay}`} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="tracker-picker">
        <section className={`${owner.assetModal} ${pickerStyles.modal}`} data-asset-choice-surface="true" data-asset-choice-modal="true">
          <header className={owner.modalHeader} data-asset-choice-header="true">
            <div>
              <h2 id="tracker-picker">Choose client</h2>
              <p>{source === 'shared' ? 'Shared assets' : 'Client registers'}</p>
            </div>
            <button type="button" className={owner.closeButton} aria-label="Close client picker" data-modal-close="true" onClick={() => leavePicker(null)}>×</button>
          </header>
          <div className={owner.modalDivider}/>
          <div className={owner.pickerToolbar} data-asset-choice-toolbar="true">
            <input key={pickerPlaceholder} autoFocus value={pickerSearch} placeholder={pickerPlaceholder} aria-label={pickerPlaceholder} onChange={e=>setPickerSearch(e.target.value)}/>
            <button type="button" className={owner.secondaryButton} onClick={()=>setPickerSearch('')}>Clear</button>
          </div>
          <div key={pickerPlaceholder} className={owner.assetList} data-asset-choice-list="true">
            {visibleClients.map(item => (
              <button type="button" key={item.id} className={owner.assetRow} data-asset-choice-row="true" onClick={() => chooseClient(item.id)}>
                <span className={styles.clientIdentity}>
                  <svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <rect x="5" y="3" width="14" height="18" rx="2"/><path d="M2 21h20M9 7h1m4 0h1m-6 4h1m4 0h1m-5 10v-6h4v6"/>
                  </svg>
                  <span className={owner.assetInfo} data-asset-choice-copy="true">
                    <strong>{item.name}</strong>
                    <small data-asset-choice-meta="true">{item.assets.length} {item.assets.length === 1 ? 'asset' : 'assets'}</small>
                  </span>
                </span>
                <span className={owner.assetValue} data-asset-choice-value="true"><AssetChooseIcon/></span>
              </button>
            ))}
            {pickerError ? <p role="alert" className={owner.emptyState}>{pickerError}</p> :
              loadingClients ? <p role="status" className={owner.emptyState}>Loading clients…</p> :
              !visibleClients.length && <p className={owner.emptyState}>{pickerSearch ? 'No matching clients.' : 'No eligible assets available.'}</p>}
          </div>
          <footer className={owner.modalFooter} data-asset-choice-footer="true">
            <button type="button" className={owner.secondaryButton} onClick={() => leavePicker('source')}>Back</button>
          </footer>
        </section>
      </div>}
      {timing && <MaintenanceEntryChoice step="timing" assetTitle={timing.assetTitle} assetDetails={timing.ownerName}
        onClose={()=>setTiming(null)} onBack={selectedAsset?.accessId === timing.accessId ? () => { setTiming(null); setPicker('add'); } : undefined}
        onDone={()=>{setWorkChoiceAsset(timing);setTiming(null)}}
        onUpcoming={timing.permissions.canCreateMaintenanceSchedules ? ()=>{setNewSchedule(true);setScheduleAccessId(timing.accessId);setTiming(null)} : undefined}/>}
      {filterOpen ? (
        <FilterFlow title="Filter tracked equipment" headerProgress={(index,count)=><RecordingProgress index={index} count={count}/>} onClose={() => setFilterOpen(false)} onClear={clearFilters} onApply={() => { setDetails(draftDetails);setOwnerFilter(draftOwnerFilter); setStatusFilter(draftStatusFilter); if (draftStatusFilter === 'done') setWeek(null); setProximityFilters({ ...draftProximityFilters }); setOpenFilterDropdown(null); setFilterOpen(false); }}>
          <FilterQuestion label="Which asset owner?" presentation="list" value={draftOwnerFilter} options={ownerOptions} onChange={setDraftOwnerFilter} searchable searchPlaceholder="Search owners" />
          <FilterQuestion label="Which maintenance status?" presentation="cards" value={draftStatusFilter} options={statusOptions.map(option => ({...option,label:option.value === 'attention' ? 'Due or reading needed ('+attentionCount+')' : option.value === 'done' ? 'Done ('+doneCount+')' : option.label}))} onChange={(value) => setDraftStatusFilter(value as TrackerStatusFilter)} />
          <FilterQuestion label="Which work?" presentation="cards" value={draftDetails.kind}
            options={[{value:'all',label:'All work'},{value:'service',label:'Services'},{value:'repair',label:'Repairs'},{value:'checkup',label:'Checkups'}]}
            onChange={kind=>setDraftDetails({...draftDetails,kind})}/>
          {people.length>0 && <FilterQuestion label="Which technician?" presentation="list" searchable searchPlaceholder="Search technicians"
            value={draftDetails.person} options={[{value:'all',label:'All technicians'},...people.map(name=>({value:name,label:name}))]}
            onChange={person=>setDraftDetails({...draftDetails,person})}/>}
          {assetOptions.length>0 && <FilterQuestion label="Which asset?" assetPicker={{title:'Choose asset for maintenance filters',assets:assetOptions.map(asset=>({id:asset.value,title:asset.label}))}} searchable searchPlaceholder="Search assets"
            value={draftDetails.asset} options={[{value:'all',label:'All assets'},...assetOptions]}
            onChange={asset=>setDraftDetails({...draftDetails,asset})}/>}
          {limits.days && <FilterThresholdQuestion label="Due within how many days?" unit="days" value={draftProximityFilters.days} presets={[7, 30, 90]} onChange={(value) => setDraftProximityFilters((current) => ({ ...current, days: value }))} />}
          {limits.hours && <FilterThresholdQuestion label="Due within how many machine hours?" unit="machine hours" value={draftProximityFilters.hours} presets={[50, 100, 250]} onChange={(value) => setDraftProximityFilters((current) => ({ ...current, hours: value }))} />}
          {limits.km && <FilterThresholdQuestion label="Due within how many kilometres?" unit="kilometres" value={draftProximityFilters.km} presets={[500, 1000, 5000]} onChange={(value) => setDraftProximityFilters((current) => ({ ...current, km: value }))} />}

        </FilterFlow>
      ) : null}

      {(picker==='download' || reportAccessId) && <MaintenanceDownload workshop
        assets={assets.filter(a=>a.permissions.canViewMaintenanceReports && (!reportAccessId || a.accessId===reportAccessId))
          .map(a=>({id:a.assetId,title:a.assetTitle,meta:[a.ownerName,trackingAssetMeta(a)].filter(Boolean).join(' · '),serialNumber:a.serialNumber}))}
        lockedAssetId={reportAccessId ? assets.find(a=>a.accessId===reportAccessId)?.assetId : undefined}
        current={!reportAccessId && (search.trim() || hasActiveFilter || week!==null) ? filteredCards.flatMap(card=>
          card.permissions.canViewMaintenanceReports && card.nextMaintenance ? [{id:card.nextMaintenance.id,assetId:card.assetId}] : []) : undefined}
        years={assets.flatMap(a=>a.maintenanceRecords.map(record=>(record.completedAtIso || record.dueDate || '').slice(0,4)))}
        onClose={()=>{setReportAccessId(null);setPicker(null)}}/>}

      {serviceSuccess ? (
        <div className={styles.serviceSuccessOverlay} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="dealer-service-success-title">
          <section className={styles.serviceSuccessCard} role="status" aria-live="polite">
            <span className={styles.serviceSuccessIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7" /></svg>
            </span>
            <div data-modal-close-row>
              <h2 id="dealer-service-success-title">Saved to asset</h2>
              <button type="button" data-modal-close="true" aria-label="Close dialog" onClick={() => setServiceSuccess(null)} />
            </div>
            <p>{serviceSuccess.actionLabel} saved successfully for <strong>{serviceSuccess.assetTitle}</strong>.</p>
            {serviceSuccess.findings?.length ? serviceSuccess.findings.map(f=>
              <a key={f.id} href={'/maintenance?'+new URLSearchParams({assetId:serviceSuccess.assetId!,action:'schedule',problemId:f.id,returnTo:'/tracking'})}>
                Schedule repair{serviceSuccess.findings!.length>1 ? ' · '+f.label : ''}
              </a>) : <small>Returning to Maintenance…</small>}
            <button type="button" onClick={() => setServiceSuccess(null)}>Back to Maintenance</button>
          </section>
        </div>
      ) : null}

      {workChoiceAsset?.sharedLink ? <SharedAssetWorkDialog completedOnly action="maintenance"
        endpoint={`/api/asset-share-links/${workChoiceAsset.sharedLink.token}/assets/${workChoiceAsset.assetId}`}
        permissionSelection={workChoiceAsset.sharedLink.selection} assetTitle={workChoiceAsset.assetTitle}
        onClose={()=>setWorkChoiceAsset(null)} onSaved={()=>{setWorkChoiceAsset(null);void refreshSharedWork();}}/> : workChoiceAsset && <MaintenanceEntryChoice step="type" timing="done" assetTitle={workChoiceAsset.assetTitle} onClose={() => setWorkChoiceAsset(null)} onBack={() => {setTiming(workChoiceAsset);setWorkChoiceAsset(null)}} onType={type=>recordWork(workChoiceAsset,type)} onRepair={()=>recordWork(workChoiceAsset,'service',true)} />}

      {serviceTarget?.asset.sharedLink && 'computedStatus' in serviceTarget.record ?
        <SharedAssetWorkDialog action="maintenance" scheduled={serviceTarget.record} canManageSchedule={serviceTarget.asset.permissions.canCreateMaintenanceSchedules} assetTitle={serviceTarget.asset.assetTitle}
          endpoint={`/api/asset-share-links/${serviceTarget.asset.sharedLink.token}/assets/${serviceTarget.asset.assetId}`}
          permissionSelection={serviceTarget.asset.sharedLink.selection} onClose={()=>setServiceTarget(null)}
          onSaved={()=>{setServiceTarget(null);void refreshSharedWork();}}/> : serviceTarget ? (
        <DesktopServiceModal workshopDefaults
          findingEndpoint={serviceTarget.asset.permissions.canAddPhotos ? '/api/dealer/maintenance/'+encodeURIComponent(serviceTarget.asset.accessId)+'?evidence=1' : undefined}
          canUpdateUsage={serviceTarget.asset.ownerUserId===serviceTarget.asset.dealerUserId || serviceTarget.asset.permissions.canUpdateUsage===true}
          canManageSchedule={serviceTarget.asset.permissions.canCreateMaintenanceSchedules}
          pastIntervals={serviceTarget.fromReview}
          askScheduleLink={!serviceTarget.standalone && !serviceTarget.fromReview}
          initialTasks={serviceTarget.tasks}
          standalone={serviceTarget.standalone}
          checklistEndpoint={`/api/dealer/maintenance/${serviceTarget.asset.accessId}/checklist`}
          partsEndpoint={serviceTarget.asset.permissions.canViewParts || serviceTarget.asset.permissions.canAddParts ? `/api/dealer/maintenance/${serviceTarget.asset.accessId}/parts` : undefined}
          dealerAppMode={dealerAppMode}
          record={{
            ...serviceTarget.record,
            assetId: serviceTarget.asset.assetId,
            assetTitle: serviceTarget.asset.assetTitle,
            assetKind: serviceTarget.asset.assetKind,
            maintenanceIdentity: serviceTarget.asset.maintenanceIdentity,
            assetCategoryLabel: serviceTarget.asset.assetKind,
            assetYearModel: serviceTarget.asset.yearModel,
            assetCondition: serviceTarget.asset.condition,
            assetMeta: trackingAssetMeta(serviceTarget.asset),
            currentUsage: serviceTarget.record.currentUsage,
            usageMetric: serviceTarget.record.usageMetric || serviceTarget.asset.usageMetric,
          }}
          busy={isSavingService}
          onClose={() => setServiceTarget(null)}
          onBack={serviceTarget.fromReview ? () => {
            setResumeReview(serviceTarget.record.id);
            setServiceTarget(null);
          } : serviceTarget.standalone ? () => {
            setWorkChoiceAsset(serviceTarget.asset);
            setServiceTarget(null);
          } : undefined}
          onSubmit={completeService}
        />
      ) : null}

      {costReportAsset ? (
        <DealerCostOfOwnershipReportModal
          accessId={costReportAsset.accessId}
          assetTitle={costReportAsset.assetTitle}
          assetMeta={trackingAssetMeta(costReportAsset)}
          createdAtIso={costReportAsset.createdAtIso}
          updatedAtIso={costReportAsset.updatedAtIso}
          onClose={() => setCostReportAccessId(null)}
          onError={(message) => setNotice({ tone: 'error', text: message })}
        />
      ) : null}

      {scheduleAccessId && scheduleAsset ? (
        <DealerMaintenanceScheduleModal initialTasks={scheduleTasks} allowJobPin={!dealerAppMode && !scheduleAsset.sharedLink}
          externalShare={scheduleAsset.sharedLink}
          accessId={scheduleAccessId}
          initialProposal={schedulePendingProposal}
          key={openedSchedule?.id || scheduleAccessId}
          initialRecord={openedSchedule ?? scheduleActiveRecord}
          onExistingEdit={record=>setOpenedSchedule(record)}
          onExistingWork={(fresh,record)=>{
            setScheduleTasks(undefined);setScheduleAccessId(null);setNewSchedule(false);setSelectedSchedule(null);
            setServiceTarget({asset:{...fresh,sharedLink:scheduleAsset.sharedLink},record});
          }}
          onExistingReview={(fresh,record)=>{
            setScheduleTasks(undefined);setScheduleAccessId(null);setNewSchedule(false);setSelectedSchedule(null);
            clearFilters();setWeek(null);setSearch('');
            saveTrackerAsset({...fresh,sharedLink:scheduleAsset.sharedLink});
            setResumeReview(record.id);
          }}
          onClose={() => {setOpenedSchedule(null);setScheduleTasks(undefined);setScheduleAccessId(null);setNewSchedule(false);setSelectedSchedule(null)}}
          onAssetUpdated={(updatedAsset) => {
            saveTrackerAsset(updatedAsset);
            setNotice({ tone: 'success', text: openedSchedule || scheduleActiveRecord ? 'Maintenance schedule updated.' : 'Maintenance schedule created.' });
          }}
          onError={(message) => setNotice({ tone: 'error', text: message })}
        />
      ) : null}

      {photoModal ? (
        <LeadPhotoViewerModal
          assetKey={`tracking-${photoModal.accessId}`}
          title={photoModal.title}
          urls={photoModal.urls}
          initialIndex={photoModal.index}
          onClose={() => setPhotoModal(null)}
        />
      ) : null}

    </main>
  );
}
