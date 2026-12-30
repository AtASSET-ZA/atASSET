'use client';
import MaintenanceLinks from './MaintenanceLinks';
import {ReportPhotos} from '../../components/asset-register/OwnerProblemDialog';
import { RecordingProgress } from '../fuel/recording-fields';
import {selectedWork, type TaskSelection} from '../../lib/maintenance-selection';
import CompletedMaintenanceEditor from '../../components/CompletedMaintenanceEditor';
import {useMaintenanceExit} from '../../components/useMaintenanceExit';
import {completionText,workKind,cardWork,cardUnits,cardTarget} from '../../lib/maintenance-display';
import WorkshopJobPanel from '../../components/WorkshopJobPanel';
import type {WorkshopJob,Brief} from '../../lib/workshop-job';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { forecastCountdown, seasonalCountdown } from '../../lib/average-usage-math';
import type { PartsData } from '../../lib/asset-parts';
import MaintenanceFeedback, {useMaintenanceFields} from '../../components/MaintenanceFeedback';

import MaintenanceScheduleFooter, {ReviewHistory, cardScheduleReview} from '../../components/MaintenanceScheduleFooter';
import { maintenanceUnit, nextMaintenancePreview, type CompletionBatch } from '../../lib/maintenance-units';
import WholeRowGrid from '../../components/WholeRowGrid';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';

import CostDetailIcon from '../../components/CostDetailIcon';
import MaintenanceEmailStatus from '../../components/MaintenanceEmailStatus';
import MaintenanceCompletionFields from '../../components/MaintenanceCompletionFields';
import MaintenanceDetailsCard from '../../components/MaintenanceDetailsCard';
import { maintenanceLabel } from '../../lib/maintenance-presentation';
import MaintenanceTriggerChoices from '../../components/MaintenanceTriggerChoices';
import MaintenanceEntryChoice from '../../components/MaintenanceEntryChoice';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import { useLedgerCardFocus } from '../../lib/use-ledger-card-focus';
import focusStyles from '../../components/LedgerCardFocus.module.css';
import MaintenanceDownload from '../../components/MaintenanceDownload';
import downloadStyles from "../../components/ReportDownload.module.css";
import ListPagination, { type ListPageSize } from '../../components/ListPagination';

import MaintenanceChecklistBrowser from '../../components/MaintenanceChecklistBrowser';
import FilterFlow, { FilterQuestion } from '../../components/FilterFlow';


import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppHeader from '../../components/AppHeader';
import { matchMaintenanceType } from '../../lib/maintenance-type-search';
import type { MaintenanceIdentity } from '../../lib/maintenance-catalogue';
import DesktopServiceModal, { type DesktopServiceCompletion } from '../../components/DesktopServiceModal';
import MaintenanceAssetPicker from './MaintenanceAssetPicker';
import styles from './page.module.css';

import MaintenanceShare, {ShareIcon,shareSummary} from '../../components/MaintenanceShare';
import {matchingSchedule} from '../../lib/maintenance-completion-match';
import {PinSettings,PinIcon,TemporaryPinStep} from '../../components/ScopedPin';
import ScheduleManager, { ScheduleChoiceIcon } from './ScheduleManager';
import { scheduleSlides } from './schedule-steps';
import { parseScheduleRouting, type ScheduleRouting } from '../../lib/schedule-routing';

import accountStyles from '../account/page.module.css';
import fuelStyles from '../fuel/page.module.css';
import chooserStyles from '../../components/MaintenanceDownloadChooser.module.css';
import dialogStyles from '../../components/MaintenanceDialog.module.css';

import { dateOnly, formatUsage, numberText, titleCase, typeLabel } from './schedule-format';
import {
  CheckIcon, ChevronDownIcon, MaintenanceDropdown, ScheduleFields, ScheduleSummary, ReviewNote, calendarPayload,
  type DropdownOption, type IntervalUnit, type MaintenanceType, type ScheduleDraft, type TriggerType, type UsageMetric,
} from './ScheduleFields';

type MaintenanceStatus = 'upcoming' | 'done' | 'cancelled';

type ComputedStatus = 'upcoming' | 'due_soon' | 'due' | 'overdue' | 'done' | 'cancelled';

type AssetOption = {
  scheduledTypes?: MaintenanceType[];
  maintenanceIdentity?: MaintenanceIdentity;
  id: string;
  title: string;
  kind: string;
  categoryLabel: string;
  yearModel: number | null;
  usageReading: number | null;
  usageMetric: UsageMetric;
  condition: string;
  value: number;
  selectedMethod: string;
  serialNumber?: string;
  meta: string;
};

type FieldManagerOption = {
  assetIds?: string[];
  id: string;
  displayName: string;
  username: string;
  isActive: boolean;
};

type MaintenanceRecord = {
  capturedViaScan?: boolean;
  problemRepair?: boolean;
  scheduledByBusiness?: string;
  job?: WorkshopJob;
  brief?: Brief;
  routing?: ScheduleRouting;
  id: string;
  userId: string;
  assetId: string;
  assetTitle: string;
  assetKind: string;
  assetCategoryLabel: string;
  maintenanceIdentity?: MaintenanceIdentity;
  assetYearModel: number | null;
  assetUsageReading: number | null;
  assetUsageMetric: UsageMetric;
  assetCondition: string;
  assetValue: number;
  assetMeta: string;
  maintenanceType: MaintenanceType;
  triggerType: TriggerType;
  calendarLimit?: {alertDays:number; months:number|null} | null;
  readingWarning?: string;
  scheduleReviews?: import('../../lib/maintenance-units').ScheduleReview[];
  dateLeads?: boolean;
  status: MaintenanceStatus;
  computedStatus: ComputedStatus;
  computedStatusLabel: string;
  title: string;
  notes: string;
  assignedFieldManagerId: string | null;
  assignedName: string;
  dueDate: string | null;
  dueUsage: number | null;
  usageMetric: UsageMetric | null;
  currentUsage: number | null;
  estimatedUsage?: number | null;
  forecastNote?: string;
  usageChanged?: boolean;
  seasonalBasis?: import('../../lib/usage-forecast').SeasonalBasis[];
  measuredDueDate?: string | null;
  estimatedDueDate?: string | null;
  remainingUsage: number | null;
  daysUntilDue: number | null;
  alertBeforeValue: number | null;
  alertBeforeUnit: IntervalUnit | null;
  recurringEnabled: boolean;
  recurringIntervalValue: number | null;
  recurringIntervalUnit: IntervalUnit | null;
  generatedFromMaintenanceId: string | null;
  completedAtIso: string | null;
  completedUsage: number | null;
  completedNotes: string;
  completedBy: string;
  alertNotedAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
};

type MaintenanceSummary = {
  totalCount: number;
  openCount: number;
  doneCount: number;
  dueSoonCount: number;
  dueCount: number;
  overdueCount: number;
};

type MaintenancePayload = {
  completed?: {newFindings?: Finding[]};
  ok?: boolean;
  error?: string;
  nextRecord?: MaintenanceRecord | null;
  assets?: AssetOption[];
  fieldManagers?: FieldManagerOption[];
  records?: MaintenanceRecord[];
  summary?: MaintenanceSummary;
};

type Finding = {id:string; label:string};
type Notice = {
  findings?: Finding[];
  assetId?: string;
  type: 'success' | 'error';
  text: string;
} | null;

type MaintenanceFilters = {
  assetId: string;
  type: 'all' | MaintenanceType | 'repair';
  status: 'all' | 'upcoming' | 'done';
  assignedTo: 'all' | 'unassigned' | string;
};

type MaintenanceClientProps = {
  businessRegister?: {id:string; source:'own'|'registers'};
  initialProblem?: {id:string; note:string; photoUrls?:string[]};
  savedCost?:string;
  initialAssetId?: string;
  initialMaintenanceId?: string;
  initialOpenAdd?: boolean;
  initialEntryTiming?: 'done' | 'upcoming';
  initialOpenChecklists?: boolean;
  initialReturnTo?: string;
};

type MaintenanceDraft = ScheduleDraft & {
  brief?: Brief;
  emailOwner?: boolean;
  temporaryPin?:string;
  routing?: ScheduleRouting;
  assetId: string;
  title: string;
  chooseTeam?: boolean;
  assignedFieldManagerId: string;
  assignedName: string;
};

function OwnerScheduleSummary({ draft, member, workspace, editing }: {
  draft: MaintenanceDraft; member?: string; workspace: boolean; editing: boolean;
}) {
  const routing = draft.routing;
  const assigned = workspace ? member || 'Unassigned'
    : routing?.manager === 'workshop' ? 'Dealer or supplier by email'
    : routing?.manager === 'dealer' ? draft.assignedName || 'Dealer or supplier'
    : draft.assignedFieldManagerId === 'unassigned' ? 'Myself' : member || draft.assignedName || 'Team member';
  const email = workspace ? (draft.emailOwner === false ? 'Off' : 'Owner')
    : routing?.email === 'custom' ? routing.address : routing?.email === 'owner' ? 'My account'
    : routing?.email === 'dealer' ? 'Dealer account' : 'Off';
  return <ScheduleSummary draft={draft} assigned={assigned} email={workspace && editing ? undefined : email}
    pinEnabled={!workspace && !editing ? !!draft.temporaryPin : undefined} />;
}

const AssetPartsModal = dynamic(()=>import('../../components/AssetPartsModal'));

function SavedParts({assetId}:{assetId:string}) {
  const [open,setOpen]=useState(false);
  const [list,setList]=useState<PartsData['parts']|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if (!open || list) return;
    const controller=new AbortController();
    setError(false);
    fetch(`/api/asset-register/${encodeURIComponent(assetId)}/parts`,{cache:'no-store',signal:controller.signal})
      .then(async response=>{
        if (!response.ok) throw Error();
        const data:PartsData=await response.json();
        if (!controller.signal.aborted) setList(data.canView ? data.parts : []);
      }).catch(()=>{if (!controller.signal.aborted) setError(true);});
    return ()=>controller.abort();
  },[open,list,assetId]);
  return <details className={styles.savedParts} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Saved parts for this asset</summary>
    {error ? <p role="alert">Couldn’t load parts. Reopen to retry.</p> : !list ? <p>Loading parts…</p> :
      list.length ? <ul>{list.map(part=><li key={part.id}>{[part.name,part.brand,part.partNumber].filter(Boolean).join(' · ')}</li>)}</ul> :
      <p>No parts saved yet. Use Parts on the maintenance page to add them.</p>}
  </details>;
}

type ModalMode = 'parts-picker' | 'parts' | 'checklists' | 'timing' | 'check-schedule' | 'record-work' | 'asset-picker' | 'maintenance-type' | 'trigger-type' | 'form' | 'filter' | 'download' | 'completion-choice' | 'complete' | 'quick-clear' | 'delete' | null;


const EMPTY_SUMMARY: MaintenanceSummary = {
  totalCount: 0,
  openCount: 0,
  doneCount: 0,
  dueSoonCount: 0,
  dueCount: 0,
  overdueCount: 0,
};

const EMPTY_FILTERS: MaintenanceFilters = {
  assetId: 'all',
  type: 'all',
  status: 'all',
  assignedTo: 'all',
};

function filtersForInitialAsset(assetId: string): MaintenanceFilters {
  const normalizedAssetId = assetId.trim();
  return normalizedAssetId
    ? { ...EMPTY_FILTERS, assetId: normalizedAssetId }
    : { ...EMPTY_FILTERS };
}

function ScheduleIcon() {
  return <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 2v6m10-6v6M3 10h18M7 14h3m4 0h3M7 17h3" /></svg>;
}
function PartsIcon({className}:{className:string}) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/></svg>;
}

function ChecklistIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 6 2 2 3-4M12 6h9m-18 7 2 2 3-4M12 13h9M3 20h5m4 0h9" />
    </svg>
  );
}

function ManageIcon() {
  return <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" /><circle cx="12" cy="12" r="3" /></svg>;
}
function SearchIcon() {
  return (
    <svg className={styles.searchIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="m20.5 19.1-4.3-4.3a7.2 7.2 0 1 0-1.4 1.4l4.3 4.3a1 1 0 0 0 1.4-1.4ZM5 10.5a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0Z"
      />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h16M7 12h10M10 19h4" />
      <circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="19" r="1.5" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M11 4a1 1 0 1 1 2 0v8.6l2.3-2.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4l2.3 2.3V4Zm-5 14a1 1 0 0 1 1-1h10a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1Z" />
    </svg>
  );
}

function SelectedTickIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M9.2 16.6 4.9 12.3a1 1 0 1 1 1.4-1.4l2.9 2.9 8.5-8.5a1 1 0 0 1 1.4 1.4l-9.2 9.9a1 1 0 0 1-1.4 0Z" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M5 17.2V20h2.8L18.1 9.7l-2.8-2.8L5 17.2ZM20.3 7.5a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0l-1.6 1.6 3.8 3.8 1.6-1.6Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-2 6h10l-.7 10a2 2 0 0 1-2 1.9H9.7a2 2 0 0 1-2-1.9L7 9Zm3 2v7h2v-7h-2Zm4 0v7h2v-7h-2Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" />
    </svg>
  );
}

function money(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'R 0';
  return `R ${Math.round(value).toLocaleString('en-ZA')}`;
}

function todayInputDate(): string {
  return new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
}

function isoToInputDate(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 10);
}

function triggerLabel(value: TriggerType | string): string {
  return value === 'date' ? 'Specific date' : 'Usage';
}

function intervalUnitLabel(unit: IntervalUnit | string | null | undefined, value: number): string {
  if (unit === 'percentage' || unit === 'km' || unit === 'hours') return maintenanceUnit(unit, value);
  if (unit === 'days' || unit === 'weeks' || unit === 'months') return value === 1 ? unit.slice(0,-1) : unit;
  return '';
}

function maintenanceDueValue(record: MaintenanceRecord): string {
  if (record.calendarLimit) return `${formatUsage(record.dueUsage,record.usageMetric ?? record.assetUsageMetric)} or ${dateOnly(record.dueDate)}`;
  if (record.triggerType === 'date') return dateOnly(record.dueDate);
  return formatUsage(record.dueUsage, record.usageMetric ?? record.assetUsageMetric);
}

function repeatInterval(record: MaintenanceRecord): string {
  const { recurringIntervalValue: value, recurringIntervalUnit: unit } = record;
  if (!value || !unit) return '';
  if (record.calendarLimit?.months) return `Every ${formatUsage(value,record.usageMetric ?? record.assetUsageMetric)} or ${record.calendarLimit.months} months`;
  const label = intervalUnitLabel(unit, value);
  return `Every ${numberText(value)}${label === '%' ? '%' : ' ' + (value === 1 ? label.replace(/s$/, '') : label)}`;
}

function maintenanceCardTarget(record: MaintenanceRecord) {
  if (record.status === 'done') {
    if (record.completedAtIso) return { value: dateOnly(record.completedAtIso), caption: 'Completed on' };
    if (record.completedUsage != null) return {
      value: cardUnits(formatUsage(record.completedUsage, record.usageMetric ?? record.assetUsageMetric)),
      caption: 'Usage at completion',
    };
    return { value: 'Date not recorded', caption: '' };
  }
  if (record.status === 'cancelled') return { value: cardUnits(maintenanceDueValue(record)), caption: 'Originally scheduled' };
  const interval = record.recurringEnabled && record.recurringIntervalValue && record.recurringIntervalUnit
    ? repeatInterval(record) : '';
  return cardTarget(record, maintenanceDueValue(record), interval);
}

function maintenanceTimingLabel(record: MaintenanceRecord): string {
  if (record.status !== 'upcoming') return '';
  const remaining = (record.triggerType === 'date' || record.dateLeads) ? record.daysUntilDue : record.remainingUsage;
  if (remaining === null || !Number.isFinite(remaining)) return '';
  if (remaining === 0) return (record.triggerType === 'date' || record.dateLeads) ? 'Due today' : 'Due now';
  const amount = (record.triggerType === 'date' || record.dateLeads)
    ? `${numberText(Math.abs(remaining))} ${Math.abs(remaining) === 1 ? 'day' : 'days'}`
    : formatUsage(Math.abs(remaining), record.usageMetric ?? record.assetUsageMetric);
  return `${amount} ${remaining < 0 ? 'overdue' : 'remaining'}`;
}

function MaintenanceTiming({ text, status }: { text: string; status: string }) {
  if (!text || text === status) return null;
  return <span className={styles.timingLabel}>{cardUnits(text)}</span>;
}

function cleanMaintenanceAssetTitle(title: string): string {
  return title.replace(/^year\s+unknown\s*[-–:·]?\s*/i, '').trim() || 'Asset';
}

function maintenanceDisplayTitle(record: MaintenanceRecord): string {
  const title = record.title?.trim().replace(/^check-up$/i, 'Checkup');
  if ((record.problemRepair || /^repaired\b/i.test(record.completedNotes || '')) && (!title || /^(?:scheduled |completed )?(?:service|repair)$/i.test(title)))
    return record.status==='done'?'Completed repair':'Repair';
  if (record.status==='upcoming' && record.calendarLimit && !title) return typeLabel(record.maintenanceType);
  if (record.status === 'done' && ((!title && record.maintenanceType === 'service') || /^(next|scheduled) service$/i.test(title || ''))) return 'Completed service';
  if (record.status === 'done' && (!title || /^(next|scheduled) check[- ]?up$/i.test(title))) return 'Completed checkup';
  if (record.status === 'upcoming' && (!title || /^(next|scheduled) (service|check[- ]?up)$/i.test(title)) && record.recurringEnabled && record.recurringIntervalValue && record.recurringIntervalUnit) {
    if (record.recurringIntervalUnit === 'hours') {
      return `${record.maintenanceType === 'checkup' ? 'Checkup' : 'Service'} every ${numberText(record.recurringIntervalValue)} ${maintenanceUnit('hours', record.recurringIntervalValue)}`;
    }
    const unit = record.recurringIntervalUnit === 'percentage' ? '% life' : record.recurringIntervalUnit.replace(/s$/, '');
    return `${numberText(record.recurringIntervalValue)}-${unit} ${record.maintenanceType === 'checkup' ? 'checkup' : 'service'}`;
  }
  return title || (record.maintenanceType === 'checkup' ? 'Maintenance checkup' : 'Scheduled service');
}

function arrangeMaintenanceTimeline(records: MaintenanceRecord[]): MaintenanceRecord[] {
  const priority = (record: MaintenanceRecord) => {
    if (record.status === 'cancelled') return 5;
    if (record.status === 'done') return 4;
    if (record.computedStatus === 'overdue') return 0;
    if (record.computedStatus === 'due') return 1;
    if (record.computedStatus === 'due_soon') return 2;
    return 3;
  };
  // Stable sorting retains the server's ordering within each urgency group.
  return [...records].sort((a, b) => priority(a) - priority(b));
}

function maintenanceAlertLabel(record: MaintenanceRecord): string {
  if (record.alertBeforeValue !== null && record.alertBeforeUnit) {
    const first = record.alertBeforeValue ? numberText(record.alertBeforeValue) + ' ' + intervalUnitLabel(record.alertBeforeUnit, record.alertBeforeValue) + ' before' : 'When due';
    const days = record.calendarLimit?.alertDays;
    return days == null ? first : first + (days ? ' or ' + days + ' ' + intervalUnitLabel('days', days) + ' before' : ' or on the due date');
  }

  return 'Alert before -';
}

function defaultUsageInterval(metric: UsageMetric): number {
  if (metric === 'km') return 10_000;
  if (metric === 'percentage') return 10;
  return 250;
}

function defaultUsageAlert(metric: UsageMetric): number {
  if (metric === 'km') return 1_000;
  if (metric === 'percentage') return 5;
  return 20;
}

function defaultDueUsage(asset: AssetOption): string {
  const current = typeof asset.usageReading === 'number' && Number.isFinite(asset.usageReading) ? asset.usageReading : 0;
  return String(Math.round((current + defaultUsageInterval(asset.usageMetric)) * 100) / 100);
}

function emptyDraftForAsset(asset: AssetOption): MaintenanceDraft {
  return {
    assetId: asset.id,
    maintenanceType: 'service',
    triggerType: 'date',
    title: '',
    notes: '',
    routing: {manager:'team',dealerId:'',email:'owner',address:''},
    assignedFieldManagerId: 'unassigned',
    assignedName: '',
    dueDate: todayInputDate(),
    dueUsage: defaultDueUsage(asset),
    usageMetric: asset.usageMetric,
    alertBeforeValue: '7',
    alertBeforeUnit: 'days',
    recurringEnabled: false,
    recurringIntervalValue: '1',
    recurringIntervalUnit: 'months',
  };
}

function draftFromRecord(record: MaintenanceRecord): MaintenanceDraft {
  const usageMetric = record.usageMetric ?? record.assetUsageMetric;
  return {
    assetId: record.assetId,
    maintenanceType: record.maintenanceType,
    problemRepair: record.problemRepair,
    triggerType: record.triggerType,
    combined: !!record.calendarLimit,
    calendarDays: String(record.calendarLimit?.alertDays ?? 7),
    calendarMonths: String(record.calendarLimit?.months ?? 12),
    title: record.title || '',
    brief: record.brief,
    notes: record.notes || '',
    routing: record.routing ?? {manager:'team',dealerId:'',email:'off',address:''},
    assignedFieldManagerId: record.assignedFieldManagerId || 'unassigned',
    assignedName: record.assignedName || '',
    dueDate: isoToInputDate(record.dueDate),
    dueUsage: record.dueUsage !== null ? String(record.dueUsage) : '',
    usageMetric,
    alertBeforeValue: record.alertBeforeValue !== null ? String(record.alertBeforeValue) : record.triggerType === 'usage' ? String(defaultUsageAlert(usageMetric)) : '7',
    alertBeforeUnit: record.alertBeforeUnit ?? (record.triggerType === 'usage' ? usageMetric : 'days'),
    recurringEnabled: record.recurringEnabled,
    recurringIntervalValue: String(record.recurringIntervalValue ?? (record.triggerType === 'date' ? 1 : defaultUsageInterval(usageMetric))),
    recurringIntervalUnit: record.recurringIntervalUnit ?? (record.triggerType === 'usage' ? usageMetric : 'months'),
  };
}

function activeFilterCount(filters: MaintenanceFilters): number {
  return [filters.assetId !== 'all', filters.type !== 'all', filters.status !== 'all', filters.assignedTo !== 'all'].filter(Boolean).length;
}

function selectedAssetLabel(asset: AssetOption | undefined): string {
  if (!asset) return 'Selected asset';
  return [asset.title, asset.meta].filter(Boolean).join(' • ');
}

function draftPayload(draft: MaintenanceDraft) {
  const isUsage = draft.triggerType === 'usage';
  return {
    assetId: draft.assetId,
    oneOffRepair: !!draft.problemRepair,
    maintenanceType: draft.maintenanceType,
    triggerType: draft.triggerType,
    title: draft.title,
    brief:draft.brief,
    notes: draft.notes,
    assignedFieldManagerId: draft.assignedFieldManagerId === 'unassigned' ? null : draft.assignedFieldManagerId,
    assignedName: draft.assignedName,
    routing: draft.routing,
    emailOwner: draft.emailOwner,
    temporaryPin: draft.temporaryPin || undefined,
    dueDate: isUsage && !draft.combined ? null : draft.dueDate,
    calendarLimit: calendarPayload(draft),
    dueUsage: isUsage ? draft.dueUsage : null,
    usageMetric: isUsage ? draft.usageMetric : null,
    alertBeforeValue: draft.alertBeforeValue,
    alertBeforeUnit: draft.alertBeforeUnit,
    recurringEnabled: draft.recurringEnabled,
    recurringIntervalValue: draft.recurringEnabled ? draft.recurringIntervalValue : null,
    recurringIntervalUnit: draft.recurringEnabled ? draft.recurringIntervalUnit : null,
  };
}

function buildListUrl(filters: MaintenanceFilters): string {
  const params = new URLSearchParams();
  if (filters.assetId !== 'all') params.set('assetId', filters.assetId);
  if (filters.type !== 'all') params.set('type', filters.type);
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.assignedTo !== 'all') params.set('assignedTo', filters.assignedTo);
  const query = params.toString();
  return query ? `/api/maintenance?${query}` : '/api/maintenance';
}

function buildCompletionUrl(recordId: string, filters: MaintenanceFilters): string {
  const listUrl = buildListUrl(filters);
  const queryIndex = listUrl.indexOf('?');
  const query = queryIndex >= 0 ? listUrl.slice(queryIndex) : '';
  return `/api/maintenance/${recordId}/complete${query}`;
}

const FILTER_TYPE_OPTIONS: DropdownOption[] = [
  { value: 'all', label: 'All types' },
  { value: 'service', label: 'Service' },
  { value: 'checkup', label: 'Checkup' },
  { value: 'repair', label: 'Repair' },
];

const FILTER_STATUS_OPTIONS: DropdownOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'done', label: 'Done' },
];

function recordSearchText(record: MaintenanceRecord): string {
  return [
    record.assetTitle,
    record.scheduledByBusiness,
    record.assetMeta,
    record.assetCategoryLabel,
    record.maintenanceType,
    record.triggerType,
    record.computedStatusLabel,
    record.assignedName,
    record.notes,
    record.title,
    record.dueDate,
    record.dueUsage,
    record.currentUsage,
    record.usageMetric,
  ]
    .filter((value) => value !== null && typeof value !== 'undefined')
    .join(' ')
    .toLowerCase();
}

export default function MaintenanceClient({
  initialProblem, savedCost, businessRegister,
  initialAssetId = '',
  initialMaintenanceId = '',
  initialOpenAdd = false,
  initialEntryTiming,
  initialOpenChecklists = false,
  initialReturnTo = '',
}: MaintenanceClientProps = {}) {
  const desktop = useDesktopControls();
  const initialFilters = filtersForInitialAsset(initialAssetId);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [fieldManagers, setFieldManagers] = useState<FieldManagerOption[]>([]);
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [summary, setSummary] = useState<MaintenanceSummary>(EMPTY_SUMMARY);
  const [notice, setNotice] = useState<Notice>(null);
  const [isLoading, setIsLoading] = useState(true);
  const validation = useMaintenanceFields();
  const [isSaving, setIsSaving] = useState(false);
  const [scheduleStep, setScheduleStep] = useState(0);
  const [choosingManager, setChoosingManager] = useState(false);
  const [partsAsset,setPartsAsset]=useState<(Pick<AssetOption,'id'|'title'|'meta'> & {fromManage?:MaintenanceRecord})|null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [search, setSearch] = useState('');
  const [scheduleView, setScheduleView] = useState<'all' | 'upcoming' | 'recurring'>('all');
  const previousFilters = useRef<MaintenanceFilters | null>(null);
  const [checklistOrigin,setChecklistOrigin] = useState<MaintenanceRecord|null>(null);
  const [checklistAssetId, setChecklistAssetId] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<MaintenanceFilters>(initialFilters);
  const [draftFilters, setDraftFilters] = useState<MaintenanceFilters>(initialFilters);
  const [entryTiming, setEntryTiming] = useState<'done' | 'upcoming'>('upcoming');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MaintenanceDraft | null>(null);
  const [correction,setCorrection] = useState<MaintenanceRecord|null>(null);
  const [tasks,setTasks] = useState<TaskSelection>();
  const scheduleDirty = useRef(false);
  const exit = useMaintenanceExit();
  const [completedRepair,setCompletedRepair] = useState<MaintenanceRecord|null>(null);
  const dismissRepair = useCallback(()=>setCompletedRepair(null),[]);
  const workLabel = draft?.problemRepair ? 'repair' : draft?.maintenanceType;
  const teamMember = draft?.chooseTeam ?? Boolean(draft?.assignedFieldManagerId && draft.assignedFieldManagerId!=='unassigned');
  const eligibleTeam = draft ? fieldManagers.filter(member=>member.isActive && (member.assetIds?.includes(draft.assetId) || member.id===draft.assignedFieldManagerId)) : [];
  const slides = scheduleSlides(Boolean(desktop.workspace),draft?.routing,!editingRecordId,Boolean(draft?.temporaryPin),teamMember).filter(step=>!draft?.problemRepair || step!=='Repeat');
  const slide = slides[scheduleStep];
  const lastStep = slides.length - 1;
  const [initialLaunchHandled, setInitialLaunchHandled] = useState(!initialOpenAdd && !initialOpenChecklists);
  const [quickLaunchActive, setQuickLaunchActive] = useState(false);
  const [recordPendingDelete, setRecordPendingDelete] = useState<MaintenanceRecord | null>(null);
  const [reviewingPast,setReviewingPast]=useState(false);
  const [resumeReview,setResumeReview]=useState<string|null>(null);
  const [recordPendingComplete, setRecordPendingComplete] = useState<MaintenanceRecord | null>(null);
  const [quickReading,setQuickReading]=useState('');
  const [scheduleNext, setScheduleNext] = useState(true);
  const [recordPendingQuickClear, setRecordPendingQuickClear] = useState<MaintenanceRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [busyCompleteId, setBusyCompleteId] = useState<string | null>(null);
  const completeRequestInFlight = useRef(false);

  const [pageSize, setPageSize] = useState<ListPageSize>(6);
  const [page, setPage] = useState(1);
  const [expandedRecordId, setExpandedRecordId] = useLedgerCardFocus('maintenance');
  const [sharing,setSharing]=useState(false);
  const [pinEditor,setPinEditor]=useState(false);
  const [managedRecord, setManagedRecord] = useState<MaintenanceRecord | null>(null);
  const manageRef = useRef<HTMLElement>(null);
  const manageTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pageRef = useRef<HTMLElement>(null);

  function closeManage() {
    setSharing(false);
    setPinEditor(false);
    setManagedRecord(null);
    window.requestAnimationFrame(() => manageTriggerRef.current?.focus());
  }

  useEffect(() => {
    if (!managedRecord) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const pageElement = pageRef.current;
    pageElement?.setAttribute('inert', '');
    const frame = requestAnimationFrame(() => manageRef.current?.querySelector<HTMLButtonElement>('button')?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeManage(); }
      if (event.key !== 'Tab') return;
      const buttons = manageRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      pageElement?.removeAttribute('inert');
    };
  }, [managedRecord]);

  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const [otherSchedules,setOtherSchedules]=useState<MaintenanceRecord[]>([]);
  const draftAssetId=draft?.assetId;
  useEffect(()=>{
    setOtherSchedules([]);
    if(!draftAssetId||modalMode!=='maintenance-type'||entryTiming!=='upcoming'||!activeFilterCount(activeFilters))return;
    const controller=new AbortController();
    desktop.request(buildListUrl({...EMPTY_FILTERS,assetId:draftAssetId,status:'upcoming'}),{cache:'no-store',signal:controller.signal})
      .then(async response=>response.ok ? response.json() : null).then(payload=>{
        if(!controller.signal.aborted && Array.isArray(payload?.records))setOtherSchedules(payload.records);
      }).catch(()=>{ /* Keep duplicate creation blocked if schedules cannot be read. */ });
    return ()=>controller.abort();
  },[draftAssetId,modalMode,entryTiming,activeFilters]);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [lookupAttempt, retryLookup] = useState(0);
  const draftWork = draft?.maintenanceType;
  // With filters applied the scheduled job may be absent from the displayed list.
  // Wait for the scoped result before offering to save a separate record.
  useEffect(() => {
    if (modalMode !== 'check-schedule' || !draftAssetId || !draftWork) return;
    const controller = new AbortController();
    const url = buildListUrl({...EMPTY_FILTERS, assetId:draftAssetId, status:'upcoming'});
    desktop.request(url, {cache:'no-store', signal:controller.signal}).then(async response => {
      const payload: MaintenancePayload = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || payload.ok === false || !Array.isArray(payload.records)) throw Error();
      const open = payload.records.filter(item => item.assetId === draftAssetId);
      setRecordPendingComplete(matchingSchedule(open, draftWork) ?? null);
      setModalMode('record-work');
    }).catch(() => { if (!controller.signal.aborted) setLookupFailed(true); });
    return () => controller.abort();
  }, [modalMode, draftAssetId, draftWork, lookupAttempt]);

  const selectedDraftAsset = draft ? assetById.get(draft.assetId) : undefined;
  const selectedDraftRecord = editingRecordId ? records.find((record) => record.id === editingRecordId) : undefined;
  const quickLaunchReturnTo = (initialOpenAdd || initialOpenChecklists) && initialAssetId ? initialReturnTo : '';
  const assetEntryLocked = quickLaunchActive && Boolean(initialAssetId && assetById.has(initialAssetId));

  const refreshVersion = useRef(0);
  useEffect(() => () => { refreshVersion.current += 1; }, []);

  const applyPayload = useCallback((payload: MaintenancePayload) => {
    refreshVersion.current += 1; // A saved change invalidates older background reads.
    setAssets(Array.isArray(payload.assets) ? payload.assets : []);
    setFieldManagers(Array.isArray(payload.fieldManagers) ? payload.fieldManagers : []);
    setRecords(Array.isArray(payload.records) ? payload.records : []);
    setSummary(payload.summary ?? EMPTY_SUMMARY);
  }, []);

  const loadData = useCallback(
    async (filters = activeFilters, options: { silent?: boolean } = {}) => {
      const requestVersion = ++refreshVersion.current;
      const silent = options.silent === true;
      if (!silent) setIsLoading(true);
      try {
        const response = await desktop.request(buildListUrl(filters), { cache: 'no-store' });
        const payload = (await response.json().catch(() => ({}))) as MaintenancePayload;

        if (!response.ok || payload.ok === false) {
          throw new Error(payload.error || 'Maintenance data could not be loaded.');
        }

        if (requestVersion !== refreshVersion.current) return;
        applyPayload(payload);
        setIsLoading(false);
      } catch (error) {
        if (!silent && requestVersion === refreshVersion.current) {
          setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Maintenance data could not be loaded.' });
        }
      } finally {
        if (requestVersion === refreshVersion.current) setIsLoading(false);
      }
    },
    [activeFilters, applyPayload],
  );

  useEffect(() => {
    void loadData(activeFilters);
  }, [activeFilters, loadData]);

  useEffect(() => {
    if (initialLaunchHandled || isLoading) return;
    setInitialLaunchHandled(true);

    const requestedAssetId = initialAssetId.trim();
    const requestedAsset = assets.find((asset) => asset.id === requestedAssetId);
    if (requestedAsset) {
      setNotice(null);
      if (initialOpenChecklists) {
        setChecklistAssetId(requestedAssetId);
        setQuickLaunchActive(true);
        setModalMode('checklists');
        return;
      }
      setEditingRecordId(null);
      setPickerSearch('');
      setQuickLaunchActive(true);
      if (initialProblem) {
        setDraft({...emptyDraftForAsset(requestedAsset),problemRepair:true,title:'Repair'});
        setEntryTiming('upcoming');
        setScheduleStep(0);
        setModalMode('form');
        return;
      }
      setDraft(emptyDraftForAsset(requestedAsset));
      if (initialEntryTiming) {
        setEntryTiming(initialEntryTiming);
        setModalMode('maintenance-type');
      } else {
        setModalMode('timing');
      }
      return;
    }

    if (requestedAssetId) {
      setNotice({ type: 'error', text: 'This asset is not available for maintenance.' });
    }
  }, [assets, initialAssetId, initialProblem, initialOpenChecklists, initialEntryTiming, initialLaunchHandled, isLoading]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void loadData(activeFilters, { silent: true });
      }
    };
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('aim4price:asset-register-updated', refresh);
    window.addEventListener('aim4price:asset-register-refreshed', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('aim4price:asset-register-updated', refresh);
      window.removeEventListener('aim4price:asset-register-refreshed', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [activeFilters, loadData]);

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matchesType = matchMaintenanceType(query);
    const matchingRecords = query
      ? records.filter((record) => recordSearchText(record).includes(query) || matchesType(record.maintenanceIdentity))
      : records;
    return arrangeMaintenanceTimeline(matchingRecords.filter((record) => scheduleView === 'all' || (record.status === 'upcoming' && (scheduleView === 'upcoming' || record.recurringEnabled || Boolean(record.generatedFromMaintenanceId)))));
  }, [records, search, scheduleView]);

  const pageLimit = pageSize === 'all' ? Math.max(1, filteredRecords.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageLimit));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = filteredRecords.slice((safePage - 1) * pageLimit, safePage * pageLimit);
  const filtersCount = activeFilterCount(activeFilters);

  const openedReminder = useRef('');
  useEffect(() => {
    if (isLoading || !initialMaintenanceId || !initialAssetId || initialOpenAdd || initialOpenChecklists ||
        openedReminder.current === initialMaintenanceId) return;
    const index = filteredRecords.findIndex(row => row.id === initialMaintenanceId && row.assetId === initialAssetId);
    if (index < 0) return;
    openedReminder.current = initialMaintenanceId;
    const record = filteredRecords[index];
    setPage(Math.floor(index / pageLimit) + 1);
    setExpandedRecordId(record.id);
    if (record.status === 'upcoming') setResumeReview(record.id);
  }, [initialMaintenanceId, initialAssetId, initialOpenAdd, initialOpenChecklists, isLoading, filteredRecords, pageLimit, setExpandedRecordId]);

  useEffect(()=>{
    if(!resumeReview)return;
    const index=filteredRecords.findIndex(item=>item.id===resumeReview);
    if(index<0)setResumeReview(null);
    else setPage(Math.floor(index/pageLimit)+1);
  },[resumeReview,filteredRecords,pageLimit]);

  useEffect(() => {
    setPage(1);
  }, [search, activeFilters, scheduleView]);

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const filteredAssets = useMemo(() => {
    const query = pickerSearch.trim().toLowerCase();
    if (!query) return assets;
    const matchesType = matchMaintenanceType(query);
    return assets.filter((asset) => matchesType(asset.maintenanceIdentity) || [asset.title, asset.serialNumber, asset.meta, asset.kind, asset.categoryLabel].join(' ').toLowerCase().includes(query));
  }, [assets, pickerSearch]);

  const filterAssetOptions = useMemo<DropdownOption[]>(
    () => [
      { value: 'all', label: 'All saved assets' },
      ...assets.map((asset) => ({ value: asset.id, label: asset.title })),
    ],
    [assets],
  );

  const filterAssigneeOptions = useMemo<DropdownOption[]>(
    () => [
      { value: 'all', label: 'All assignees' },
      { value: 'unassigned', label: 'Unassigned' },
      ...fieldManagers.map((manager) => ({ value: manager.id, label: manager.displayName })),
    ],
    [fieldManagers],
  );

  const formAssigneeOptions = useMemo<DropdownOption[]>(
    () => [
      { value: 'unassigned', label: 'Unassigned' },
      ...fieldManagers.map((manager) => ({ value: manager.id, label: manager.displayName })),
    ],
    [fieldManagers],
  );

  function closeModal() {
    setChecklistOrigin(null);
    finishModal(false);
  }

  function finishModal(stay:boolean) {
    scheduleDirty.current = false;
    setTasks(undefined);
    setPartsAsset(null);
    const shouldReturn = quickLaunchActive && quickLaunchReturnTo;
    setModalMode(null);
    setPickerSearch('');
    setEditingRecordId(null);
    setRecordPendingDelete(null);
    setRecordPendingComplete(null);
    setRecordPendingQuickClear(null);
    setDraft(null);
    setQuickLaunchActive(false);

    if (shouldReturn && stay !== true) {
      window.location.assign(shouldReturn);
    }
  }

  function showSchedules(view: 'upcoming' | 'recurring') {
    if (scheduleView === 'all') previousFilters.current = activeFilters;
    setScheduleView(view);
    setActiveFilters((filters) => ({ ...filters, status: 'upcoming' }));
    setExpandedRecordId(null);
  }

  function showAllMaintenance() {
    setScheduleView('all');
    setActiveFilters(previousFilters.current ?? EMPTY_FILTERS);
    previousFilters.current = null;
    setExpandedRecordId(null);
  }

  function startRecording(asset: AssetOption, type: MaintenanceType, repair = false) {
    setRecordPendingComplete(null);
    setReviewingPast(false);
    if (!repair && desktop.can('completeMaintenance') && !quickLaunchReturnTo.startsWith('/disposed-assets')) {
      const open = matchingSchedule(records.filter(item => item.assetId === asset.id), type);
      if (!open && (activeFilterCount(activeFilters) || asset.scheduledTypes?.includes(type))) {
        setLookupFailed(false);
        setModalMode('check-schedule');
        return;
      }
      setRecordPendingComplete(open ?? null);
    }
    setModalMode('record-work');
  }

  function reviewExisting(item: MaintenanceRecord) {
    finishModal(true);
    setSearch('');
    setScheduleView('all');
    setActiveFilters({...EMPTY_FILTERS, assetId:item.assetId, status:'upcoming'});
    if (!records.some(r=>r.id===item.id)) setRecords([item]);
    setResumeReview(item.id);
  }

  function startChecklistWork(assetId: string, timing: 'done' | 'upcoming', selection:TaskSelection) {
    if (!desktop.allow(timing === 'done' ? 'recordMaintenance' : 'scheduleMaintenance')) return;
    const asset = assets.find((item) => item.id === assetId);
    if (!asset) return;
    setNotice(null);
    setEditingRecordId(null);
    setQuickLaunchActive(false);
    const selected = selectedWork(selection);
    setChecklistAssetId(assetId);
    setTasks(selection);
    setDraft({...emptyDraftForAsset(asset),...selected});
    setEntryTiming(timing);
    setScheduleStep(0);
    const existing = asset.scheduledTypes?.includes(selected.maintenanceType) ||
      records.some(r=>r.assetId===assetId && r.status==='upcoming' && !r.problemRepair && r.maintenanceType===selected.maintenanceType);
    if (timing==='done') startRecording(asset, selected.maintenanceType, selected.problemRepair);
    else if (selected.problemRepair) setModalMode('form');
    else setModalMode(existing ? 'maintenance-type' : 'trigger-type');
  }

  function openAddService() {
    if (!desktop.can('recordMaintenance') && !desktop.can('scheduleMaintenance')) {desktop.unavailable();return;}
    setNotice(null);
    setEditingRecordId(null);
    const asset = assets.find(item=>item.id===activeFilters.assetId);
    if(asset) return selectAsset(asset);
    setDraft(null);
    setPickerSearch('');
    setModalMode('asset-picker');
  }

  function selectAsset(asset: AssetOption) {
    if (modalMode==='parts-picker') {
      setPartsAsset(asset);
      setModalMode('parts');
      return;
    }
    setDraft(emptyDraftForAsset(asset));
    if (desktop.workspace && (!desktop.can('recordMaintenance') || !desktop.can('scheduleMaintenance'))) {setEntryTiming(desktop.can('recordMaintenance') ? 'done' : 'upcoming');setModalMode('maintenance-type');}
    else setModalMode('timing');
  }

  function chooseMaintenanceType(type: MaintenanceType, repair=false) {
    if (!selectedDraftAsset) return;
    const selection = tasks && selectedWork(tasks);
    const same = selection && selection.maintenanceType===type && selection.problemRepair===repair;
    if (!same) setTasks(undefined);
    setDraft({...emptyDraftForAsset(selectedDraftAsset), maintenanceType:type, problemRepair:repair,
      title:repair?'Repair':'', notes:same?selection.notes:''});
    setScheduleStep(0);
    if (entryTiming === 'done') startRecording(selectedDraftAsset, type, repair);
    else setModalMode(repair ? 'form' : 'trigger-type');
  }
  function backToWorkChoice() {
    setModalMode(tasks ? 'checklists' : 'maintenance-type');
  }
  function leaveSchedule(next:()=>void) {
    if (!isSaving) exit.request(scheduleDirty.current,()=>{ scheduleDirty.current=false; next(); });
  }

  function addPrevious(record: MaintenanceRecord) {
    const asset = assetById.get(record.assetId);
    if (!asset || !desktop.allow('recordMaintenance')) return;
    setNotice(null);
    setEntryTiming('done');
    setRecordPendingComplete(null);
    setDraft({...emptyDraftForAsset(asset),maintenanceType:record.maintenanceType});
    setModalMode('record-work');
  }

  async function savePastWork(completion: DesktopServiceCompletion) {
    if (!desktop.allow('recordMaintenance')) return;
    if (!draft || completeRequestInFlight.current) return;
    completeRequestInFlight.current = true;
    setIsSaving(true);
    try {
      const response = await desktop.request('/api/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...completion, assetId: draft.assetId, maintenanceType: draft.maintenanceType, status: 'done' }),
      });
      const payload = await response.json();
      if (!response.ok || payload.ok === false) throw new Error(payload.error || 'Could not save completed work.');
      await loadData(activeFilters, { silent: true });
      const findings = !desktop.workspace && payload.record?.newFindings;
      finishModal(Boolean(findings?.length));
      setNotice({ type: 'success', text: 'Completed work saved to maintenance history.', findings, assetId:draft.assetId });
    } finally {
      completeRequestInFlight.current = false;
      setIsSaving(false);
    }
  }

  function chooseTriggerType(triggerType: TriggerType, combined=false) {
    updateDraft({ triggerType,combined,...(combined ? {dueDate:''} : {}) });
    setScheduleStep(0);
    setModalMode('form');
  }

  function returnToAssetPicker() {
    setDraft(null);
    setPickerSearch('');
    setModalMode('asset-picker');
  }

  function openEdit(record: MaintenanceRecord) {
    if (!desktop.allow('scheduleMaintenance')) return;
    setNotice(null);
    if (record.status==='done' && !desktop.workspace) { setCorrection(record); return; }
    if (record.status!=='upcoming') return;
    scheduleDirty.current=false;
    setEditingRecordId(record.id);
    setDraft(draftFromRecord(record));
    setScheduleStep(0);
    setModalMode('form');
  }

  function updateDraft(update: Partial<MaintenanceDraft>) {
    if (modalMode==='form' && Object.entries(update).some(([key,value])=>draft?.[key as keyof MaintenanceDraft]!==value)) scheduleDirty.current=true;
    setNotice(null);
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, ...update };

      if (update.triggerType === 'usage') {
        const metric = next.usageMetric;
        next.alertBeforeUnit = metric;
        next.recurringIntervalUnit = metric;
        if (!next.alertBeforeValue || current.triggerType !== 'usage') next.alertBeforeValue = String(defaultUsageAlert(metric));
        if (!next.recurringIntervalValue || current.triggerType !== 'usage') next.recurringIntervalValue = String(defaultUsageInterval(metric));
      }

      if (update.triggerType === 'date') {
        next.alertBeforeUnit = 'days';
        next.recurringIntervalUnit = 'months';
        if (!next.alertBeforeValue || current.triggerType !== 'date') next.alertBeforeValue = '7';
        if (!next.recurringIntervalValue || current.triggerType !== 'date') next.recurringIntervalValue = '1';
      }

      return next;
    });
  }

  async function submitDraft() {
    if (!desktop.allow('scheduleMaintenance')) return;
    if (!draft) return;
    setIsSaving(true);
    setNotice(null);

    try {
      const endpoint = editingRecordId ? `/api/maintenance/${editingRecordId}` : '/api/maintenance';
      const method = editingRecordId ? 'PATCH' : 'POST';
      if (businessRegister && draft.problemRepair && !editingRecordId) {
        const tracking = await fetch('/api/dealer/maintenance/choices?source='+businessRegister.source,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({assetId:draft.assetId,clientId:businessRegister.id,registerOnly:true})
        });
        if (!tracking.ok) throw Error('Reopen the asset to check maintenance access.');
      }
      const response = await desktop.request(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...draftPayload(draft),problemId: draft.problemRepair && !editingRecordId ? initialProblem?.id : undefined}),
      });
      const payload = (await response.json().catch(() => ({}))) as MaintenancePayload;

      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || 'Maintenance record could not be saved.');
      }

      applyPayload(payload);
      setNotice({ type: 'success', text: editingRecordId ? 'Maintenance record updated.' : 'Maintenance record saved.' });
      closeModal();
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Maintenance record could not be saved.' });
    } finally {
      setIsSaving(false);
    }
  }

  function openComplete(record: MaintenanceRecord, fromReview=false) {
    if (!desktop.allow('completeMaintenance')) return;
    setNotice(null);
    setReviewingPast(fromReview);
    setRecordPendingComplete(record);
    setModalMode('completion-choice');
  }

  function openQuickClear(record: MaintenanceRecord) {
    if (!desktop.allow('completeMaintenance')) return;
    setNotice(null);
    setScheduleNext(true);
    setQuickReading('');
    setRecordPendingQuickClear(record);
    setModalMode('quick-clear');
  }

  function resumeAfterCompletion(record:MaintenanceRecord, payload:MaintenancePayload) {
    const child=payload.nextRecord ?? payload.records?.find(item=>item.generatedFromMaintenanceId===record.id);
    if(child && cardScheduleReview(child,true)) setResumeReview(child.id);
  }

  async function saveIntervalBatch(record:MaintenanceRecord,catchUp:CompletionBatch) {
    if(completeRequestInFlight.current)throw Error('Wait for the current save to finish.');
    completeRequestInFlight.current=true;
    try {
      const response=await desktop.request(buildCompletionUrl(record.id,activeFilters),{
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({status:'done',quickComplete:true,confirmedComplete:true,continueSchedule:true,catchUp})
      });
      const payload:MaintenancePayload=await response.json();
      if(!response.ok || !payload.ok)throw Error(payload.error || 'Check the selected intervals and try again.');
      applyPayload(payload);
      setNotice({type:'success',text:'Completed records saved: '+catchUp.entries.length+'.'});
      resumeAfterCompletion(record,payload);
    } finally {
      completeRequestInFlight.current=false;
    }
  }

  async function completeMaintenance(record: MaintenanceRecord, completion: DesktopServiceCompletion) {
    if (completeRequestInFlight.current) return;

    completeRequestInFlight.current = true;
    setBusyCompleteId(record.id);
    setNotice(null);

    try {
      const response = await desktop.request(buildCompletionUrl(record.id, activeFilters), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'done',
          ...completion,
          confirmedComplete: true,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as MaintenancePayload;

      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || 'Maintenance record could not be marked done.');
      }

      applyPayload(payload);
      setNotice({
        type: 'success',
        findings: desktop.workspace ? undefined : payload.completed?.newFindings,
        assetId:record.assetId,
        text: completion.linkToScheduledMaintenance === false
          ? 'Maintenance saved. The scheduled maintenance remains open.'
          : record.recurringEnabled && payload.nextRecord
          ? `Maintenance marked done. Next recurring maintenance is due ${payload.nextRecord.triggerType === 'date' ? 'on' : 'at'} ${maintenanceDueValue(payload.nextRecord)}.`
          : completion.continueSchedule === false
          ? 'Maintenance saved. The recurring schedule has ended.'
          : 'Maintenance marked done.',
      });
      if (!desktop.workspace && !businessRegister && record.problemRepair && completion.linkToScheduledMaintenance!==false)
        setCompletedRepair({...record,status:'done'});
      if(reviewingPast && completion.linkToScheduledMaintenance!==false)
        resumeAfterCompletion(record,payload);
      closeModal();
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Maintenance record could not be marked done.',
      });
      throw error;
    } finally {
      completeRequestInFlight.current = false;
      setBusyCompleteId(null);
    }
  }

  function quickReadingError(record:MaintenanceRecord) {
    if (record.triggerType!=='usage') return '';
    if (!quickReading.trim()) return (record.readingWarning || record.currentUsage == null) && scheduleNext && record.recurringEnabled
      ? desktop.can('updateUsage') ? 'Enter the actual reading to continue the schedule.' : 'Ask the owner to confirm the meter reading before continuing the schedule.'
      : '';
    const value=Number(quickReading);
    if ((record.usageMetric ?? record.assetUsageMetric) === 'percentage' && value > 100)
      return 'Enter a usage percentage between 0 and 100.';
    return Number.isFinite(value) && value>=(record.currentUsage??0) && value<1e12 && Number(value.toFixed(2))===value ? '' : 'Check the reading against the last confirmed value. Use up to two decimal places.';
  }

  function quickPreview(record: MaintenanceRecord) {
    const reading = quickReading.trim() && desktop.can('updateUsage')
      ? Number(quickReading) : record.readingWarning ? null : record.currentUsage;
    const preview = nextMaintenancePreview(record, todayInputDate(), quickReadingError(record) ? null : reading);
    return preview.replace(/^Next due /, `Next ${typeLabel(record.maintenanceType).toLowerCase()} due `);
  }

  async function quickCompleteMaintenance(record: MaintenanceRecord) {
    const error=quickReadingError(record);
    if(error){setNotice({type:'error',text:error});return;}
    if (completeRequestInFlight.current) return;

    completeRequestInFlight.current = true;
    setBusyCompleteId(record.id);
    setNotice(null);

    try {
      const response = await desktop.request(buildCompletionUrl(record.id, activeFilters), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'done',
          confirmedComplete: true,
          quickComplete: true,
          continueSchedule: scheduleNext,
          completedUsage: quickReading.trim() && desktop.can('updateUsage') ? Number(quickReading) : undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as MaintenancePayload;

      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || 'Maintenance could not be marked completed.');
      }

      applyPayload(payload);
      setNotice({
        type: 'success',
        text: record.recurringEnabled && payload.nextRecord
          ? `Maintenance marked completed. The next recurring maintenance is due ${payload.nextRecord.triggerType === 'date' ? 'on' : 'at'} ${maintenanceDueValue(payload.nextRecord)}.`
          : !scheduleNext && record.recurringEnabled
          ? 'Maintenance marked completed. Future repeats have stopped.'
          : 'Maintenance marked completed.',
      });
      if (!desktop.workspace && !businessRegister && record.problemRepair) setCompletedRepair({...record,status:'done'});
      closeModal();
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Maintenance could not be marked completed.',
      });
    } finally {
      completeRequestInFlight.current = false;
      setBusyCompleteId(null);
    }
  }

  function openDelete(record: MaintenanceRecord) {
    if (desktop.workspace) {desktop.unavailable();return;}
    setNotice(null);
    setRecordPendingDelete(record);
    setModalMode('delete');
  }

  async function deleteRecord() {
    if (!recordPendingDelete) return;
    const record = recordPendingDelete;

    setDeletingRecordId(record.id);
    setNotice(null);

    try {
      const response = await desktop.request(`/api/maintenance/${record.id}`, record.status==='done' ? {
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'hideCompletion',revision:record.updatedAtIso})
      } : { method: 'DELETE' });
      const payload = (await response.json().catch(() => ({}))) as MaintenancePayload;

      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || 'Maintenance record could not be deleted.');
      }

      applyPayload(payload);
      if (activeFilterCount(activeFilters)) await loadData(activeFilters,{silent:true});
      setNotice({ type:'success', text:record.status==='done' ? 'Hidden from Maintenance. Still included in reports.' : 'Schedule cancelled.' });
      closeModal();
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Maintenance record could not be deleted.' });
    } finally {
      setDeletingRecordId(null);
    }
  }

  function openFilters() {
    setDraftFilters(activeFilters);
    setModalMode('filter');
  }

  function applyFilters() {
    setActiveFilters(scheduleView === 'all' ? draftFilters : { ...draftFilters, status: 'upcoming' });
    setModalMode(null);
  }

  function clearFilters() {
    setDraftFilters(EMPTY_FILTERS);
    setActiveFilters(scheduleView === 'all' ? EMPTY_FILTERS : { ...EMPTY_FILTERS, status: 'upcoming' });
    setModalMode(null);
  }

  function openDownload() {
    if (!desktop.allow('exportMaintenance')) return;

    setModalMode('download');
  }

  return (
    <div className={styles.page}>
      {desktop.dialog}{!desktop.workspace?.native && <AppHeader active="maintenance" />}
      <main ref={pageRef} className={styles.shell}>
        {notice ? (
          <div
            className={`${styles.notice} ${notice.type === 'success' ? styles.noticeSuccess : styles.noticeError}`}
            role={notice.type === 'error' ? 'alert' : 'status'}
            aria-live={notice.type === 'error' ? 'assertive' : 'polite'}
          >
            {notice.text}
            {notice.assetId && notice.findings?.map(finding=>
              <a key={finding.id} className={styles.secondaryButtonSmall} href={'/maintenance?'+new URLSearchParams({
                assetId:notice.assetId!,problemId:finding.id,action:'schedule',returnTo:initialReturnTo || '/maintenance'
              })}>Schedule repair{notice.findings!.length>1 ? ' · '+finding.label : ''}</a>)}
          </div>
        ) : null}

        <section className={styles.pageTitleBlock}>
          <div>
            <PageHelpHeading topic="maintenance"><h1>ASSET MAINTENANCE</h1></PageHelpHeading>
          </div>
        </section>

        <section className={styles.maintenanceActions} data-parts={!desktop.workspace} aria-label="Maintenance actions">
          <button className={`${styles.toolbarButton} ${styles.toolbarAddButton}`} type="button" onClick={openAddService} data-tooltip="Add a maintenance record or schedule work for an asset." data-tooltip-style="description">
            <span className={styles.plusMark}>+</span><span>Add Maintenance</span>
          </button>
          <button className={`${styles.toolbarButton} ${styles.toolbarChecklistsButton}`} type="button" onClick={() => { setChecklistOrigin(null); setChecklistAssetId(activeFilters.assetId === 'all' ? '' : activeFilters.assetId); setModalMode('checklists'); }} data-tooltip="View checklists for asset checks, services and repairs." data-tooltip-style="description">
            <ChecklistIcon /><span>Checklists</span>
          </button>
          {!desktop.workspace && <button type="button" className={`${styles.toolbarButton} ${styles.toolbarSchedulesButton}`}
            onClick={()=>{
              const asset=assets.find(item=>item.id===activeFilters.assetId);
              if(asset) {setPartsAsset(asset);setModalMode('parts');}
              else {setPickerSearch('');setModalMode('parts-picker');}
            }} data-tooltip="Manage saved parts for an asset.">
            <PartsIcon className={styles.buttonIcon}/>
            <span>Parts</span>
          </button>}
          <button className={`${styles.toolbarButton} ${styles.primaryButton} ${styles.toolbarDownloadButton}`} type="button" onClick={openDownload} data-tooltip="Download your maintenance records." data-tooltip-style="description">
            <DownloadIcon /><span>Download</span>
          </button>
        </section>
        <section className={`${styles.invoiceToolbar} ${styles.maintenanceSearchToolbar}`} aria-label="Maintenance toolbar">
          <label className={styles.searchWrap}>
            <SearchIcon />
            <input
              className={styles.searchInput}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search assets, maintenance or notes…"
              aria-label="Search maintenance records"
            />
            {search ? (
              <button className={styles.clearSearchButton} type="button" onClick={() => setSearch('')} aria-label="Clear search">
                ×
              </button>
            ) : null}
          </label>
          <button className={`${styles.toolbarButton} ${styles.toolbarFilterButton}`} type="button" onClick={openFilters} data-tooltip="Filter maintenance records by asset, status or type." data-tooltip-style="description">
            <FilterIcon />Filter{filtersCount ? <strong>{filtersCount}</strong> : null}
          </button>
        </section>
        {assetById.has(activeFilters.assetId) && <div className={styles.assetContext}>
          <strong>{assetById.get(activeFilters.assetId)?.title}</strong>
          <button type="button" onClick={()=>setActiveFilters(current=>({...current,assetId:'all'}))}>Show all assets</button>
        </div>}
        {scheduleView !== 'all' ? <section className={styles.scheduleOverview} aria-label="Maintenance schedules">
          <div><h2>Maintenance schedules</h2><p>Due dates, usage intervals and assigned managers.</p></div>
          <div className={styles.scheduleTabs}>
            <button type="button" aria-pressed={scheduleView === 'upcoming'} onClick={() => showSchedules('upcoming')}>All upcoming</button>
            <button type="button" aria-pressed={scheduleView === 'recurring'} onClick={() => showSchedules('recurring')}>Recurring</button>
            <button type="button" onClick={showAllMaintenance}>Back to all maintenance</button>
          </div>
        </section> : null}

        <section className={styles.invoicePanel}>
          {isLoading ? (
            <div className={styles.emptyState}>Loading maintenance records...</div>
          ) : pagedRecords.length ? (
            <div className={styles.invoiceList}>
              {pagedRecords.map((record) => {
                const addHistory = desktop.can('recordMaintenance') && assetById.has(record.assetId) ? () => addPrevious(record) : undefined;
                const isDone = record.status === 'done';
                const canComplete = record.status === 'upcoming';
                const reviewFirst = canComplete && desktop.can('scheduleMaintenance') && desktop.can('completeMaintenance') && !!cardScheduleReview(record);
                const expanded = expandedRecordId === record.id;
                const detailsId = `maintenance-details-${record.id}`;
                const isRecurringFollowUp = Boolean(record.generatedFromMaintenanceId);
                const isUpcomingRecurringFollowUp = isRecurringFollowUp && !isDone;
                const needsAttention = !isDone && (record.computedStatus === 'due' || record.computedStatus === 'overdue');
                const isDueSoon = !isDone && record.computedStatus === 'due_soon';
                const basis = canComplete && !needsAttention && !reviewFirst && record.triggerType === 'usage'
                  && record.measuredDueDate && record.seasonalBasis?.length ? record.seasonalBasis : null;
                const cardStatusClass = isDone
                  ? styles.maintenanceCardDone
                  : needsAttention
                    ? styles.maintenanceCardOpen
                    : isDueSoon
                      ? styles.maintenanceCardDueSoon
                      : styles.maintenanceCardUpcoming;
                const statusPillClass = isDone
                  ? styles.maintenanceStatusGood
                  : needsAttention
                    ? styles.maintenanceStatusDanger
                    : isDueSoon
                      ? styles.maintenanceStatusWarning
                      : record.status === 'cancelled' ? styles.maintenanceStatusNeutral : styles.maintenanceStatusWarning;
                const work = cardWork(record);
                const target = maintenanceCardTarget(record);
                const meta = record.assetMeta?.replace(/^Year:\s*(\d{4})\s*·\s*/i,(prefix,year)=>record.assetTitle.includes(year)?'':prefix);
                const statusText = isDone ? 'Completed' : record.status === 'cancelled' ? 'Cancelled' : record.computedStatusLabel || 'Upcoming';

                return (
                  <MaintenanceDetailsCard
                    expanded={expanded}
                    onToggle={() => setExpandedRecordId(current => current === record.id ? null : record.id)}
                    data-scheduler={canComplete && !desktop.workspace ? (record.scheduledByBusiness ? 'dealer' : 'owner') : undefined}
                    data-ledger-card={`maintenance:${record.id}`}
                    className={`${focusStyles.card} ${expandedRecordId && !expanded ? focusStyles.muted : ''} ${styles.invoiceRow} ${styles.ledgerCard} ${cardStatusClass} ${isUpcomingRecurringFollowUp && isDueSoon && !needsAttention ? styles.maintenanceRecurringFollowUp : ''}`}
                    key={record.id}
                    data-maintenance-status={record.status === 'done' ? 'completed' : record.status === 'cancelled' ? 'cancelled' : needsAttention ? 'attention' : isDueSoon ? 'due-soon' : 'upcoming'}
                  >
                    <div className={styles.invoiceHeader}>
                      <div className={styles.invoiceTitleBlock}>
                        <h2 className={styles.invoiceTitle}>{cleanMaintenanceAssetTitle(record.assetTitle)}</h2>
                        <p className={styles.workSummary}><strong>{work.label}</strong>{work.summary && <> · {work.summary}</>}</p>
                        {canComplete && record.job && !desktop.workspace &&
                          <WorkshopJobPanel key={record.job.version} id={record.id} job={record.job} refresh={()=>loadData()}/>}
                        {canComplete && record.usageChanged && <p className={styles.scheduleRecordMeta}>Confirm the reading before booking.</p>}
                        <div className={styles.ledgerBadges}>
                          <span className={`${styles.maintenanceStatusPill} ${statusPillClass}`}><span aria-hidden="true" className={styles.statusSymbol}>{isDone ? '✓' : record.status === 'cancelled' ? '−' : needsAttention ? '!' : '◷'}</span>{statusText}</span>
                          <MaintenanceTiming text={maintenanceTimingLabel(record)} status={statusText} />
                        </div>
                      </div>

                      <div className={styles.invoiceHeaderAside}>
                        <div className={styles.invoiceValueBlock}>
                          <strong className={styles.invoicePrice}>{target.value}</strong>
                          {target.caption && <span className={styles.invoiceVatLabel}>{target.caption}</span>}
                      </div>

                        <div className={styles.rowActions}>
                          {!reviewFirst && canComplete && desktop.can('completeMaintenance') && <button
                            className={`${styles.secondaryButtonSmall} ${styles.invoiceOpenButton}`}
                            type="button" onClick={() => openComplete(record)}
                            disabled={busyCompleteId !== null}
                            aria-label={`Complete ${record.problemRepair ? 'repair' : record.maintenanceType} for ${record.assetTitle}`}>
                            <CheckIcon />
                            <span>{busyCompleteId === record.id ? 'Saving…' : record.problemRepair ? 'Complete repair' : record.maintenanceType==='checkup' ? 'Complete checkup' : 'Complete service'}</span>
                          </button>}
                          <button className={`${styles.secondaryButtonSmall} ${styles.invoiceEditButton}`} type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpandedRecordId(expanded ? null : record.id)}>
                            <ChevronDownIcon className={styles.detailsChevron} /><span>{expanded ? 'Hide details' : 'View details'}</span>
                          </button>
                          <button className={`${styles.secondaryButtonSmall} ${styles.ledgerManageButton}`} type="button" aria-haspopup="dialog" onClick={(event) => { manageTriggerRef.current = event.currentTarget; setManagedRecord(record); }} disabled={deletingRecordId === record.id || busyCompleteId !== null}>
                            <ManageIcon /><span>Manage</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    <section id={detailsId} hidden={!expanded} className={styles.ledgerDetails} aria-label="Maintenance details">
                      <h3>Maintenance details</h3>
                      <div className={styles.ledgerDetailsGrid}>
                        <dl className={styles.ledgerDetailGroup}>
                          <div><dt><CostDetailIcon kind="asset" />Asset</dt><dd>{cleanMaintenanceAssetTitle(record.assetTitle)}<span className={styles.ledgerAssetMeta}>{meta}</span></dd></div>
                          <div><dt><CostDetailIcon kind="document" />Family</dt><dd>{maintenanceLabel(record.assetCategoryLabel) || titleCase(record.assetKind || 'asset')}</dd></div>
                          {canComplete && !desktop.workspace && <div><dt><ScheduleChoiceIcon kind={record.scheduledByBusiness ? 'dealer' : 'team'} />Scheduled by</dt><dd>{record.scheduledByBusiness || 'You'}</dd></div>}
                          {expanded && canComplete && !desktop.workspace && <MaintenanceEmailStatus key={record.id} id={record.id}/>}
                        </dl>
                        <dl className={styles.ledgerDetailGroup}>
                          <div><dt><CostDetailIcon kind="maintenance" />Work</dt><dd>{maintenanceDisplayTitle(record)}</dd></div>
                          {!new RegExp('\\b'+workKind(record)+'\\b','i').test(maintenanceDisplayTitle(record)) && <div><dt><CostDetailIcon kind="document" />Type</dt><dd>{workKind(record)==='repair' ? 'Repair' : typeLabel(record.maintenanceType)}</dd></div>}
                          {isDone && record.completedBy && !record.completedNotes ? <div><dt><CostDetailIcon kind="person" />Completed by</dt><dd>{record.completedBy}</dd></div> : canComplete ? <div><dt><CostDetailIcon kind="person" />Assigned to</dt><dd>{record.assignedName || 'Unassigned'}</dd></div> : null}
                        </dl>
                        <dl className={styles.ledgerDetailGroup}>
                          {isDone ? <>
                            {record.completedAtIso ? <div><dt><CostDetailIcon kind="calendar" />Completed on</dt><dd>{dateOnly(record.completedAtIso)}</dd></div> : null}
                            {record.completedUsage !== null ? <div><dt><CostDetailIcon kind="usage" />Usage at completion</dt><dd>{formatUsage(record.completedUsage, record.usageMetric ?? record.assetUsageMetric)}</dd></div> : null}
                          </> : canComplete ? <>
                            <div><dt><CostDetailIcon kind={record.triggerType === 'date' ? 'calendar' : 'usage'} />{record.calendarLimit ? 'Whichever comes first' : record.triggerType === 'date' ? 'Scheduled date' : 'Scheduled usage'}</dt><dd>{maintenanceDueValue(record)}</dd></div>
                            {record.alertBeforeValue !== null && record.alertBeforeUnit ? <div><dt><CostDetailIcon kind={record.triggerType === "usage" ? "usage" : "clock"} />Reminder</dt><dd>{maintenanceAlertLabel(record)}</dd></div> : null}
                          </> : null}
                          {record.recurringEnabled && record.recurringIntervalValue && record.recurringIntervalUnit ? <div><dt><CostDetailIcon kind="calendar" />Interval</dt><dd>{repeatInterval(record)}</dd></div> : null}
                          <div><dt><CostDetailIcon kind="clock" />Updated</dt><dd>{dateOnly(record.updatedAtIso)}</dd></div>
                          {canComplete && record.alertNotedAtIso ? <div><dt><CostDetailIcon kind="calendar" />Alert noted</dt><dd>{dateOnly(record.alertNotedAtIso)}</dd></div> : null}
                        </dl>
                      </div>
                      {canComplete && !basis && (record.forecastNote || record.measuredDueDate || record.estimatedDueDate) &&
                        <p className={styles.scheduleRecordMeta}>
                          {record.measuredDueDate ? 'Estimated ' + dateOnly(record.measuredDueDate) + ' · ' + forecastCountdown(record.measuredDueDate)
                            : record.estimatedDueDate && !record.dateLeads ? 'Estimated ' + dateOnly(record.estimatedDueDate) : ''}
                          {record.forecastNote && <span>{record.forecastNote}</span>}
                        </p>}
                      {record.notes ? <div className={styles.ledgerNotes}><h4><CostDetailIcon kind="document" />Notes</h4><p>{record.notes}</p></div> : null}
                      {record.completedNotes ? <div className={styles.ledgerNotes}><h4><CostDetailIcon kind="document" />Completion notes</h4><MaintenanceCompletionFields notes={record.completedNotes} completedBy={record.completedBy}/></div> : null}
                      {expanded && !desktop.workspace && !businessRegister && (isDone || record.problemRepair) && /^[a-f0-9-]{36}$/i.test(record.id) &&
                        <MaintenanceLinks key={record.id} record={record} suggested={initialMaintenanceId===record.id ? savedCost : undefined}/>}
                      <ReviewHistory reviews={record.scheduleReviews} work={record.maintenanceType} onHistory={addHistory}/>
                    </section>
                    {expanded && basis && record.measuredDueDate && <div className={styles.seasonalForecast}>
                      <CostDetailIcon kind="calendar" />
                      <div>
                        <strong>{seasonalCountdown(record.maintenanceType, record.measuredDueDate)}</strong>
                        {basis.map(({name, weekly, metric}, index) => <span key={index}>
                            {name}{/\bseason$/i.test(name) ? '' : ' season'} • {weekly.toLocaleString('en-ZA', {maximumFractionDigits:4})} {metric === 'km' ? 'km' : weekly === 1 ? 'hour' : 'hours'} per week
                          </span>)}
                      </div>
                      <div>
                        <span>Estimated date</span>
                        <time dateTime={record.measuredDueDate}>{
                          new Date(record.measuredDueDate).toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
                        }</time>
                      </div>
                    </div>}
                    {canComplete && <MaintenanceScheduleFooter record={record} assetId={record.assetId} assetTitle={record.assetTitle}
                      onReading={!desktop.workspace ? ()=>loadData(activeFilters,{silent:true}) : undefined}
                      resume={resumeReview===record.id} onResumed={()=>setResumeReview(null)}
                      onBatch={desktop.can('completeMaintenance') && desktop.can('scheduleMaintenance') &&
                        (record.triggerType==='date' || desktop.can('updateUsage')) ? batch=>saveIntervalBatch(record,batch) : undefined}
                      onComplete={desktop.can('completeMaintenance') ? details=>{
                        openComplete(record,true);
                        if(details)setModalMode('complete');
                      } : undefined}
                      onAdvance={desktop.can('scheduleMaintenance') ? async review=>{
                        const response=await desktop.request('/api/maintenance/'+encodeURIComponent(record.id),{
                          method:'PATCH',headers:{'Content-Type':'application/json'},
                          body:JSON.stringify({assetId:record.assetId,maintenanceType:record.maintenanceType,review})
                        });
                        const result=await response.json();
                        if(!response.ok || !result.ok) throw Error(result.error || 'Refresh and review the schedule again.');
                        setNotice({type:'success',text:'Schedule restarted. Add earlier work any time under View details.'});
                        await loadData(activeFilters);
                      } : undefined}/>}
                  </MaintenanceDetailsCard>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState}>No maintenance records match the current view.</div>
          )}

          {!isLoading && filteredRecords.length > 0 ? (
            <ListPagination
              label="Maintenance record pages" itemCount={filteredRecords.length} itemLabel="record"
              page={safePage}
              pageCount={totalPages}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          ) : null}
        </section>
      </main>

      {managedRecord && sharing ? (
        <MaintenanceShare key={managedRecord.id} job={managedRecord}
          summary={shareSummary(managedRecord.assetTitle,managedRecord,maintenanceDueValue(managedRecord))}
          cancel={closeManage}/>
      ) : managedRecord ? (
        <div className={`${styles.modalBackdrop} ${styles.ledgerManageBackdrop}`} data-website-overlay onClick={closeManage}>
          <section ref={manageRef} className={`${umbrellaStyles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${umbrellaStyles.manageModal} ${umbrellaStyles.manageTypography}`} role="dialog" aria-modal="true" aria-labelledby="maintenance-manage-title" onClick={(event) => event.stopPropagation()}>
            <header className={`${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}`}>
              <div className={registerStyles.modalHeaderText}><h2 id="maintenance-manage-title">Manage maintenance</h2>
                <p>{managedRecord.assetTitle}</p></div>
              <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={closeManage} aria-label="Close manage maintenance" data-modal-close="true">×</button>
            </header>
            <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody}`}>
              <div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>
                {pinEditor ? <PinSettings kind="job" id={managedRecord.id} back={()=>setPinEditor(false)}/> : <WholeRowGrid className={`${styles.maintenanceMenu} ${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid}`}>
              {desktop.can('scheduleMaintenance') && (managedRecord.status === 'upcoming' || (!desktop.workspace && managedRecord.status==='done' && /^[a-f0-9-]{36}$/i.test(managedRecord.id))) && <button data-maintenance-action="edit" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} type="button" onClick={() => { setManagedRecord(null); openEdit(managedRecord); }}><i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg></i><span><strong>Edit</strong><small className={umbrellaStyles.menuOptionSubtitle}>{managedRecord.status==='done'?'Correct completed work.':'Update maintenance details.'}</small></span></button>}
              <button data-maintenance-action="checklist" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction} ${umbrellaStyles.manageMenuReport}`} type="button" onClick={() => { setChecklistOrigin(managedRecord); setChecklistAssetId(managedRecord.assetId); setManagedRecord(null); setModalMode('checklists'); }}><i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuReportIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="m7 8 1 1 2-2m-3 7 1 1 2-2M13 8h4m-4 6h4" /></svg></i><span><strong>Checklists</strong><small className={umbrellaStyles.menuOptionSubtitle}>Choose tasks or download a checklist.</small></span></button>
              {!desktop.workspace && managedRecord.status==='upcoming' && <button data-maintenance-action="share" type="button" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction}`} onClick={()=>setSharing(true)}>
                <i className={umbrellaStyles.manageMenuIconTile}><ShareIcon/></i><span><strong>Share</strong><small className={umbrellaStyles.menuOptionSubtitle}>WhatsApp, QR code or link.</small></span></button>}
              {!desktop.workspace && managedRecord.assetId && (
                <button data-maintenance-action="parts" type="button" aria-haspopup="dialog"
                  className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction}`}
                  onClick={() => {
                    setPartsAsset({id:managedRecord.assetId, title:managedRecord.assetTitle, meta:managedRecord.assetMeta, fromManage:managedRecord});
                    setManagedRecord(null);
                    setModalMode('parts');
                  }}>
                  <i className={umbrellaStyles.manageMenuIconTile} aria-hidden="true"><PartsIcon className={umbrellaStyles.manageMenuIconGlyph}/></i>
                  <span><strong>Parts</strong><small className={umbrellaStyles.menuOptionSubtitle}>Manage or download saved parts.</small></span>
                </button>
              )}
              {!desktop.workspace && managedRecord.status==='upcoming' && <button data-maintenance-action="pin" type="button" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction}`} onClick={()=>setPinEditor(true)}>
                <i className={umbrellaStyles.manageMenuIconTile}><PinIcon/></i><span><strong>Temporary PIN</strong><small className={umbrellaStyles.menuOptionSubtitle}>Manage access to this job.</small></span></button>}
              {!desktop.workspace && (managedRecord.status==='upcoming' || (managedRecord.status==='done' && /^[a-f0-9-]{36}$/i.test(managedRecord.id))) && <button data-maintenance-action="delete"  className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} type="button" onClick={() => { setManagedRecord(null); openDelete(managedRecord); }} disabled={deletingRecordId === managedRecord.id}><i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg></i><span><strong>{managedRecord.status==='done'?'Hide from list':'Cancel schedule'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>{managedRecord.status==='done'?'Keep completed work in reports.':'Stop this job and its reminders.'}</small></span></button>}
                </WholeRowGrid>}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {modalMode==='parts' && partsAsset && !desktop.workspace && createPortal(
        <AssetPartsModal endpoint={`/api/asset-register/${encodeURIComponent(partsAsset.id)}/parts`}
          assetTitle={partsAsset.title} assetSubtitle={partsAsset.meta} onClose={closeModal}
          onBack={()=>{
            setPartsAsset(null);
            if (partsAsset.fromManage) {
              setModalMode(null);
              setManagedRecord(partsAsset.fromManage);
            } else setModalMode('parts-picker');
          }}/>,document.body)}
      {modalMode === 'asset-picker' || modalMode === 'parts-picker' ? (
        <MaintenanceAssetPicker title={modalMode==='parts-picker'?'Choose asset for parts':'Choose asset for maintenance'}
          filteredAssets={filteredAssets} pickerSearch={pickerSearch} setPickerSearch={setPickerSearch}
          closeModal={closeModal} selectAsset={selectAsset}
          detail={asset=>asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'} />
      ) : null}

      {modalMode === 'timing' && draft ? (
        <MaintenanceEntryChoice step="timing" assetTitle={selectedDraftAsset?.title || ''} onClose={closeModal}
          onBack={!assetEntryLocked ? returnToAssetPicker : undefined}
          onDone={() => { if (!desktop.allow('recordMaintenance')) return; setEntryTiming('done'); setModalMode('maintenance-type'); }}
          onUpcoming={desktop.can('scheduleMaintenance') ? () => { setEntryTiming('upcoming'); setModalMode('maintenance-type'); } : undefined} />
      ) : null}

      {modalMode === 'check-schedule' && selectedDraftAsset && (
        <MaintenanceEntryChoice step="review" title="Check scheduled work" assetTitle={selectedDraftAsset.title}
          onClose={closeModal} onBack={backToWorkChoice} busy={false} choices={[]}
          footer={<>
            <button type="button" className={styles.secondaryButton} onClick={backToWorkChoice}>Back</button>
            {lookupFailed && <button type="button" className={dialogStyles.primaryAction}
              onClick={()=>{setLookupFailed(false);retryLookup(value=>value+1)}}>Try again</button>}
          </>}>
          <p role="status">{lookupFailed ? 'Could not check this asset’s schedule.' : 'Checking for scheduled work…'}</p>
        </MaintenanceEntryChoice>
      )}
      {modalMode === 'record-work' && draft && selectedDraftAsset ? (
        <DesktopServiceModal
          askScheduleLink={!!recordPendingComplete}
          reviewSchedule={recordPendingComplete && desktop.can('scheduleMaintenance') && cardScheduleReview(recordPendingComplete)
            ? () => reviewExisting(recordPendingComplete) : undefined}
          canManageSchedule={desktop.can('scheduleMaintenance')}
          initialTasks={tasks}
          allowFindingPhotos={!desktop.workspace}
          record={recordPendingComplete ?? { id: selectedDraftAsset.id, assetId: selectedDraftAsset.id, assetTitle: selectedDraftAsset.title,
            maintenanceIdentity: selectedDraftAsset.maintenanceIdentity,
            assetKind: selectedDraftAsset.kind, assetCategoryLabel: selectedDraftAsset.categoryLabel,
            assetMeta: selectedDraftAsset.meta,
            maintenanceType: draft.maintenanceType, problemRepair:draft.problemRepair, title: 'Completed work',
            currentUsage: selectedDraftAsset.usageReading, usageMetric: selectedDraftAsset.usageMetric }}
          standalone={!recordPendingComplete}
          canUpdateUsage={desktop.can('updateUsage')}
          busy={isSaving || busyCompleteId !== null}
          onBack={backToWorkChoice}
          onClose={closeModal}
          onSubmit={recordPendingComplete ? completion=>completeMaintenance(recordPendingComplete,completion) : savePastWork}
        />
      ) : null}

      {modalMode === 'maintenance-type' && draft ? (
        <MaintenanceEntryChoice step="type" existing={type=>{
          const item=[...records,...otherSchedules].find(r=>r.assetId===draft.assetId && r.status==='upcoming' && !r.problemRepair && r.maintenanceType===type);
          if(!item)return;
          const complete=desktop.can('completeMaintenance');
          const manage=desktop.can('scheduleMaintenance');
          const missed=complete && manage && !!cardScheduleReview(item);
          return {
            summary:[maintenanceDueValue(item),item.computedStatusLabel,item.assignedName].filter(Boolean).join(' · '),
            edit:manage && !missed ? ()=>openEdit(item) : undefined,
            complete:complete && !missed ? ()=>openComplete(item) : undefined,
            review:missed ? ()=>reviewExisting(item) : undefined,
          };
        }} scheduledTypes={selectedDraftAsset?.scheduledTypes ??
          records.filter(record => record.assetId === draft.assetId && !record.problemRepair && record.status === 'upcoming').map(record => record.maintenanceType)} historicalRecord={draft.assetId === initialAssetId && quickLaunchReturnTo.startsWith('/disposed-assets')} timing={entryTiming} assetTitle={selectedDraftAsset?.title || ''} assetDetails={selectedDraftAsset?.meta}
          onClose={closeModal} onBack={() => setModalMode(tasks?'checklists':'timing')} onType={chooseMaintenanceType} onRepair={()=>chooseMaintenanceType('service',true)} />
      ) : null}

      {exit.confirmation}
      {correction && <CompletedMaintenanceEditor key={correction.id} record={correction} kind={workKind(correction)}
        onClose={()=>setCorrection(null)} save={async edit=>{
          const response = await desktop.request('/api/maintenance/'+correction.id,{
            method:'PATCH',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action:'correctCompletion',revision:correction.updatedAtIso,edit})
          });
          const data = await response.json();
          if(!response.ok || !data.ok) throw Error(data.error || 'Could not save changes.');
          setCorrection(null);
          applyPayload(data);
          if (activeFilterCount(activeFilters)) await loadData(activeFilters,{silent:true});
          setNotice({type:'success',text:'Completed work updated.'});
        }} />}
      {completedRepair && <MaintenanceLinks key={completedRepair.id} record={completedRepair} prompt dismiss={dismissRepair}/>}
      {modalMode === 'trigger-type' && draft ? (
        <div className={styles.modalBackdrop} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="maintenance-trigger-title">
          <section data-maintenance-dialog className={`${styles.formModal} ${styles.maintenanceStepModal} ${styles.schedulingDialog}`}>
            <header className={styles.modalHeader}>
              <div>
                <h2 id="maintenance-trigger-title">When is the {draft.maintenanceType} due?</h2>
                <p>{selectedDraftAsset?.title}</p>
                {selectedDraftAsset?.meta && <p>{selectedDraftAsset.meta}</p>}
              </div>
              <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={()=>leaveSchedule(closeModal)} aria-label="Close maintenance trigger selection" data-modal-close="true">
                <CloseIcon />
              </button>
            </header>
            <div className={styles.modalDivider} />
            <MaintenanceTriggerChoices
              maintenanceType={draft.maintenanceType}
              usageMetric={selectedDraftAsset?.usageMetric ?? draft.usageMetric}
              onChoose={chooseTriggerType}
            />
            <footer className={styles.modalFooter}>
              <button className={styles.secondaryButton} type="button" onClick={()=>leaveSchedule(backToWorkChoice)}>Back</button>
            </footer>
          </section>
        </div>
      ) : null}

      {modalMode === 'form' && draft ? (
        <div className={styles.modalBackdrop} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="maintenance-form-title">
          <section data-maintenance-dialog data-review={slide === 'Notes' || undefined} className={`${styles.formModal} ${styles.schedulingDialog} ${styles.simpleScheduleDialog} ${styles.ownerSchedule}`}>
            <header className={styles.modalHeader} data-flow-progress>
              <div>
                <h2 id="maintenance-form-title">{slide === 'Notes' ? `Review ${workLabel} schedule` : editingRecordId ? `Edit ${workLabel} schedule` : `Schedule ${workLabel}`}</h2>
                <p>{cleanMaintenanceAssetTitle(selectedDraftAsset?.title || selectedDraftRecord?.assetTitle || 'Selected asset')}</p>
              </div>
              <RecordingProgress index={scheduleStep} count={slides.length} />
              <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={()=>leaveSchedule(closeModal)} aria-label="Close maintenance form" data-modal-close="true">
                <CloseIcon />
              </button>
            </header>

            <span className={styles.scheduleHiddenLabel} role="status">{slide === 'Notes' ? 'Review schedule' : slide}</span>
            <div key={scheduleStep} className={`${styles.formModalScrollBody} ${dialogStyles.body}`}>
              <div className={styles.scheduleQuestion}>
                {draft.problemRepair && !editingRecordId && initialProblem && slide==='Notes' &&
                  <details><summary>Reported problem</summary><p>{initialProblem.note}</p>
                    {!!initialProblem.photoUrls?.length && <ReportPhotos urls={initialProblem.photoUrls}/>}
                  </details>}
                {slide==='Notes' && <OwnerScheduleSummary draft={draft} member={fieldManagers.find(m=>m.id===draft.assignedFieldManagerId)?.displayName}
                  workspace={!!desktop.workspace} editing={!!editingRecordId} />}
                {slide==='Your temporary PIN' ? <TemporaryPinStep emailEnabled={draft.routing?.email !== 'off'} key={draft.temporaryPin} maintenanceType={draft.problemRepair?'repair':draft.maintenanceType} pin={draft.temporaryPin!} change={temporaryPin=>updateDraft({temporaryPin})}/> : slide==='Manager' || slide==='Assign to' || slide==='Contact method' || slide==='Dealer' || slide==='Email reminder' ? (
                  <ScheduleManager creating={!editingRecordId} temporaryPin={draft.temporaryPin} maintenanceType={draft.problemRepair?'repair':draft.maintenanceType} slide={slide} onBack={()=>setScheduleStep(scheduleStep-1)} onAdvance={()=>{setNotice(null);setScheduleStep(scheduleStep+1);}}
                    onPending={setChoosingManager} assetId={draft.assetId} title={selectedDraftAsset?.title || selectedDraftRecord?.assetTitle || 'Selected asset'}
                    hasTeam={eligibleTeam.length>0} assignedToMember={teamMember} routing={draft.routing} assignedName={draft.assignedName} update={updateDraft}>
                    <MaintenanceDropdown person label="Assign to" value={draft.assignedFieldManagerId}
                      options={[{value:'unassigned',label:'Choose a team member'},...eligibleTeam.map(m=>({value:m.id,label:m.displayName}))]}
                      onChange={assignedFieldManagerId=>updateDraft({assignedFieldManagerId, assignedName:'', temporaryPin:'',
                        routing:{manager:'team',dealerId:'',email:assignedFieldManagerId==='unassigned'?'owner':'off',address:''}})} />
                  </ScheduleManager>
                ) : slide === 'Assignment' ? (
                  <>
                    <MaintenanceDropdown person label="Assign to (optional)" value={draft.assignedFieldManagerId}
                      options={formAssigneeOptions} onChange={assignedFieldManagerId => updateDraft({ assignedFieldManagerId })} />
                    {!editingRecordId && <label className={styles.repeatChoice}>Email reminders to the owner
                      <input type="checkbox" checked={draft.emailOwner!==false} onChange={e=>updateDraft({emailOwner:e.target.checked})}/>
                    </label>}
                  </>
                ) : <ScheduleFields editing={!!editingRecordId} step={slide==='Notes' ? 4 : scheduleStep} draft={draft} update={updateDraft}
                  current={selectedDraftAsset?.usageReading ?? selectedDraftRecord?.currentUsage ?? null} />}
                {slide==='Notes' && !desktop.workspace && <>
                  {(draft.routing?.manager!=='team' || teamMember || draft.routing.email==='custom' || draft.brief?.instructions || draft.brief?.checklist) && <ReviewNote title="Workshop instructions"  workshop sharing={draft.brief?.checklist} value={draft.brief?.instructions || ''} limit={1000}
                    onChange={instructions=>updateDraft({brief:{instructions,checklist:!!draft.brief?.checklist}})}>
                    <label className={styles.repeatChoice}><CostDetailIcon kind="clipboardCheck"/>Share saved checklist for this job
                      <input type="checkbox" checked={!!draft.brief?.checklist} onChange={e=>updateDraft({brief:{instructions:draft.brief?.instructions||'',checklist:e.target.checked}})}/>
                    </label>
                    {selectedDraftAsset && <SavedParts key={selectedDraftAsset.id} assetId={selectedDraftAsset.id}/>}
                  </ReviewNote>}
                  {draft.routing?.email==='custom' && !editingRecordId && <p>{draft.temporaryPin?'The workshop can complete this job using the temporary PIN.':'Reminder only. This email grants no access.'}</p>}
                </>}
              </div>
              {validation.feedback ?? (notice?.type === 'error' ? <MaintenanceFeedback selector={slide === 'Dealer' && !draft.routing?.dealerId ? '[data-dealer-choice]' : undefined}>{notice.text}</MaintenanceFeedback> : null)}
            </div>
            <footer className={styles.modalFooter}>
              {scheduleStep > 0 || !editingRecordId ? <button className={styles.secondaryButton} type="button" disabled={isSaving} onClick={() => { setNotice(null); if (scheduleStep > 0) setScheduleStep((step) => step - 1); else if(draft.problemRepair) leaveSchedule(initialProblem ? closeModal : backToWorkChoice); else setModalMode('trigger-type'); }}>Back</button> : null}
              {slide !== 'Manager' && slide !== 'Contact method' && !(slide==='Dealer' && choosingManager) && <button className={dialogStyles.primaryAction} data-primary-action type="button" disabled={isSaving || (slide === 'Dealer' && choosingManager)} onClick={(event) => {
                if (slide==='Assign to' && !eligibleTeam.some(member=>member.id===draft.assignedFieldManagerId)) {
                  setNotice({type:'error', text:'Choose a team member.'});
                  return;
                }
                if (slide === 'Dealer' && !draft.routing?.dealerId) {
                  setNotice({type:'error', text:'Choose a dealer or supplier to continue.'});
                  return;
                }
                if (!validation.validate(event.currentTarget.closest('section'))) return;
                if (slide === 'Email reminder' && draft.routing) {
                  try { parseScheduleRouting(draft.routing); }
                  catch (error) { setNotice({type:'error',text:(error as Error).message}); return; }
                }
                setNotice(null);
                if (scheduleStep < lastStep) setScheduleStep((step) => step + 1);
                else void submitDraft();
              }}>
                {isSaving ? 'Saving...' : scheduleStep < lastStep ? 'Next' : editingRecordId ? 'Save changes' : `Schedule ${workLabel}`}
              </button>}
            </footer>
          </section>
        </div>
      ) : null}

      {modalMode === 'quick-clear' && recordPendingQuickClear ? (
        <div className={styles.modalBackdrop} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="maintenance-quick-clear-title" aria-describedby={recordPendingQuickClear.maintenanceType === 'checkup' ? 'quick-checkup-warning maintenance-quick-clear-description' : 'maintenance-quick-clear-description'}>
          <section data-maintenance-dialog className={`${styles.deleteConfirmModal} ${styles.maintenanceQuickClearModal} ${styles.schedulingDialog}`}>
            <header className={styles.modalHeader}>
              <div>
                <h2 id="maintenance-quick-clear-title">
                  {recordPendingQuickClear.problemRepair ? 'Mark repair as complete?' : <>Mark {typeLabel(recordPendingQuickClear.maintenanceType).toLowerCase()} as complete?</>}
                </h2>
                <p>{cleanMaintenanceAssetTitle(recordPendingQuickClear.assetTitle)}</p>
              </div>
              <button
                className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
                type="button"
                onClick={()=>exit.request(!!quickReading || !scheduleNext,closeModal)}
                disabled={busyCompleteId === recordPendingQuickClear.id}
                aria-label="Close maintenance completion confirmation"
                data-modal-close="true"
              >
                <span aria-hidden="true">×</span>
              </button>
            </header>
            <div className={styles.modalDivider} />
            <div className={styles.deleteConfirmBody}>
              {recordPendingQuickClear.maintenanceType === 'checkup' && (
                <p id="quick-checkup-warning">Quick completion skips individual check results. Choose Record checkup details to log problems or photos.</p>
              )}
              <dl id="maintenance-quick-clear-description" className={styles.completionReadings}>
                <div>
                  <dt>{recordPendingQuickClear.triggerType === 'usage' ? 'Last confirmed reading' : 'Completion date'}</dt>
                  <dd>{recordPendingQuickClear.triggerType === 'date' ? 'Today'
                    : recordPendingQuickClear.currentUsage == null ? 'Not recorded'
                    : formatUsage(recordPendingQuickClear.currentUsage, recordPendingQuickClear.usageMetric ?? recordPendingQuickClear.assetUsageMetric)}</dd>
                </div>
                <div><dt>Scheduled for</dt><dd>{maintenanceDueValue(recordPendingQuickClear)}</dd></div>
                {recordPendingQuickClear.triggerType === 'usage' && desktop.can('updateUsage') && (
                  <div className={styles.completionInput}>
                    <dt><label htmlFor="completion-reading">{recordPendingQuickClear.maintenanceType === 'checkup' ? 'Checked at' : 'Serviced at'}</label></dt>
                    <dd data-maintenance-box>
                      <input id="completion-reading" type="number" inputMode="decimal" step="0.01"
                        min={recordPendingQuickClear.currentUsage ?? 0}
                        max={(recordPendingQuickClear.usageMetric ?? recordPendingQuickClear.assetUsageMetric) === 'percentage' ? 100 : undefined}
                        placeholder={recordPendingQuickClear.readingWarning ? '' : String(recordPendingQuickClear.currentUsage ?? '')}
                        aria-describedby="completion-unit" disabled={busyCompleteId === recordPendingQuickClear.id}
                        value={quickReading} onChange={event=>{setQuickReading(event.target.value);setNotice(null);}} />
                      <span id="completion-unit">{maintenanceUnit(recordPendingQuickClear.usageMetric ?? recordPendingQuickClear.assetUsageMetric)}</span>
                    </dd>
                  </div>
                )}
              </dl>
              {recordPendingQuickClear.triggerType === 'usage' && recordPendingQuickClear.readingWarning && !desktop.can('updateUsage') && (
                <p>Ask the owner to confirm the reading before repeating this job.</p>
              )}
              {desktop.can('scheduleMaintenance') && recordPendingQuickClear.recurringEnabled && <label className={styles.repeatChoice}>
                <span>
                  <strong>Schedule next {typeLabel(recordPendingQuickClear.maintenanceType).toLowerCase()}</strong>
                  <small aria-live="polite">{scheduleNext ? quickPreview(recordPendingQuickClear) : 'No further reminders will be scheduled.'}</small>
                </span>
                <input type="checkbox" role="switch" checked={scheduleNext} disabled={busyCompleteId === recordPendingQuickClear.id} onChange={(event) => {setScheduleNext(event.target.checked);setNotice(null);}} />
              </label>}
              {notice?.type === 'error' && <MaintenanceFeedback selector={quickReadingError(recordPendingQuickClear) ? 'input[type=number]' : undefined}>{notice.text}</MaintenanceFeedback>}
            </div>
            <footer className={styles.modalFooter}>
              <button
                className={dialogStyles.primaryAction}
                type="button"
                onClick={() => void quickCompleteMaintenance(recordPendingQuickClear)}
                disabled={busyCompleteId === recordPendingQuickClear.id}
                aria-busy={busyCompleteId === recordPendingQuickClear.id}
              >
                {busyCompleteId === recordPendingQuickClear.id ? 'Saving...' : 'Mark complete'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {modalMode === 'completion-choice' && recordPendingComplete && (
        <MaintenanceEntryChoice step="completion" work={recordPendingComplete.problemRepair ? 'repair' : recordPendingComplete.maintenanceType}
          assetTitle={recordPendingComplete.assetTitle} assetDetails={recordPendingComplete.assetMeta}
          onClose={closeModal} onQuick={() => openQuickClear(recordPendingComplete)}
          onDetails={() => setModalMode('complete')} />
      )}

      {modalMode === 'complete' && recordPendingComplete ? (
        <DesktopServiceModal
          allowFindingPhotos={!desktop.workspace}
          record={recordPendingComplete}
          pastIntervals={reviewingPast}
          canUpdateUsage={desktop.can('updateUsage')}
          canManageSchedule={desktop.can('scheduleMaintenance')}
          busy={busyCompleteId === recordPendingComplete.id}
          onBack={() => {
            if (!reviewingPast) return setModalMode('completion-choice');
            closeModal();
            setResumeReview(recordPendingComplete.id);
          }}
          onClose={closeModal}
          onSubmit={(completion) => completeMaintenance(recordPendingComplete, completion)}
        />
      ) : null}

      {modalMode === 'delete' && recordPendingDelete ? (
        <div className={styles.modalBackdrop} data-website-overlay role="dialog" aria-modal="true" aria-labelledby="maintenance-delete-title">
          <section data-maintenance-dialog className={`${styles.deleteConfirmModal} ${styles.schedulingDialog} ${styles.deleteMaintenance}`}>
            <header className={styles.modalHeader}>
              <div>
                <h2 id="maintenance-delete-title">{recordPendingDelete.status==='done'?'Hide completed work?':'Cancel this schedule?'}</h2>
              </div>
              <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={closeModal} aria-label="Close delete confirmation" data-modal-close="true">
                <CloseIcon />
              </button>
            </header>
            <div className={styles.modalDivider} />
            <div className={styles.deleteConfirmBody}>
              {notice?.type==='error' && <p role="alert">{notice.text}</p>}
              {recordPendingDelete.status==='done' ? <p>This hides the entry from your Maintenance list. It stays completed in reports. Linked costs and future schedules stay unchanged.</p> : recordPendingDelete.scheduledByBusiness ? <p>This cancels the schedule created by {recordPendingDelete.scheduledByBusiness} for both you and the business. Reminders will stop. Completed maintenance history will stay in your reports.</p> : <p>This removes the record from the maintenance flow and cancels this scheduled work. It stays in reports as cancelled, with its saved details. Previous maintenance history is kept.</p>}
              <div className={styles.deleteRecordSummary}>
                <span>Selected maintenance record</span>
                <strong>{recordPendingDelete.assetTitle}</strong>
                <small>{workKind(recordPendingDelete)} · {recordPendingDelete.status==='done' ? dateOnly(recordPendingDelete.completedAtIso) : maintenanceDueValue(recordPendingDelete)}</small>
              </div>
            </div>
            <footer className={styles.modalFooter}>
              <button className={styles.secondaryButton} type="button" disabled={!!deletingRecordId} onClick={closeModal}>Back</button>
              <button className={styles.deleteConfirmButton} type="button" onClick={() => void deleteRecord()} disabled={deletingRecordId === recordPendingDelete.id}>
                {deletingRecordId === recordPendingDelete.id ? 'Saving…' : recordPendingDelete.status==='done'?'Hide from list':'Cancel schedule'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {modalMode === 'checklists' ? <MaintenanceChecklistBrowser
        onBack={checklistOrigin ? ()=>{ setModalMode(null); setManagedRecord(checklistOrigin); setChecklistOrigin(null); } : undefined}
        assets={assets.filter(asset=>!checklistOrigin || asset.id===checklistOrigin.assetId).map((asset) => ({
        ...asset,
        title: cleanMaintenanceAssetTitle(asset.title),
        headerMeta: asset.meta,
      }))} initialAssetId={checklistAssetId} initialSelection={tasks} onClose={closeModal} onStartWork={startChecklistWork} /> : null}

      {modalMode === 'filter' ? (
        <FilterFlow title="Filter maintenance records" headerProgress={(index,count)=><RecordingProgress index={index} count={count}/>} onClose={closeModal} onClear={clearFilters} onApply={applyFilters}>
          <FilterQuestion
            assetPicker={{title: "Choose asset for maintenance filters", assets: assets}}
            label="Which asset?"
            value={draftFilters.assetId}
            options={filterAssetOptions}
            searchable
            searchPlaceholder="Search saved assets"
            noMatchesLabel="No saved assets found"
            onChange={(value) => setDraftFilters((current) => ({ ...current, assetId: value }))}
          />
            <FilterQuestion
              label="Which work?" presentation="cards"
              value={draftFilters.type}
              options={FILTER_TYPE_OPTIONS}
              onChange={(value) => setDraftFilters((current) => ({ ...current, type: value as MaintenanceFilters['type'] }))}
            />
            {scheduleView === 'all' ? <FilterQuestion
              label="Which maintenance status?" presentation="cards"
              value={draftFilters.status}
              options={FILTER_STATUS_OPTIONS}
              onChange={(value) => setDraftFilters((current) => ({ ...current, status: value as MaintenanceFilters['status'] }))}
            /> : null}
            <FilterQuestion
              label="Assigned to" presentation="list" searchable={filterAssigneeOptions.length > 8} searchPlaceholder="Search assignees"
              value={draftFilters.assignedTo}
              options={filterAssigneeOptions}
              onChange={(value) => setDraftFilters((current) => ({ ...current, assignedTo: value }))}
            />
        </FilterFlow>
      ) : null}

      {modalMode === 'download' && <MaintenanceDownload assets={assets}
        years={records.flatMap(record=>[record.dueDate,record.completedAtIso].filter(Boolean).map(date=>String(date).slice(0,4)))}
        current={filtersCount || search.trim() || scheduleView!=='all' ? filteredRecords : undefined}
        canIncludeCosts={!desktop.workspace && !businessRegister} membership={desktop.workspace?.membershipId}
        pdfOnly={Boolean(desktop.workspace)} onClose={closeModal}/>}

    </div>
  );
}

