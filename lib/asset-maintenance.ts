import { validatedCorrection, type CompletionEdit } from './maintenance-correction';
import { parseScheduleRouting, type ScheduleRouting } from './schedule-routing';
import { maintenanceUnit, addDateInterval, nextCalendarDate, scheduleReview, restartTargets, elapsedTarget, validatePastWork, type CompletionBatch, type ScheduleReview } from './maintenance-units';
import { registerAssetDetailLine } from './asset-display-details';
import {estimatedServiceDate} from './average-usage-math';
import {installMaintenanceAssetLifecycle} from './maintenance-asset-lifecycle';
import {installAssetHistoryTriggers} from './asset-history-schema';
import { maintenanceIdentity, validateMaintenanceWork, type MaintenanceIdentity, type MaintenanceWorkSnapshot } from './maintenance-catalogue';
import { getDb } from './db';
import { requestedDisposedAsset, getAssetRegisterItemById, listAssetRegisterItems, type AssetRegisterItem } from './asset-register-db';
import { listAssetRegisters } from './asset-registers';
import { resolveAssetUsage, confirmedAssetUsage } from './asset-usage';
import { ensureOwnerAppTables, listOwnerAppUsers } from './owner-app';
import { isDatabaseSchemaReady } from './database-schema-readiness';
import {
  listCompletedMaintenanceScanEventsForAssets,
  type AssetMaintenanceStatus as ScanMaintenanceStatus,
} from './scan-assets';
import type { PoolClient } from 'pg';

export type AssetMaintenanceType = 'service' | 'checkup';
export type AssetMaintenanceTriggerType = 'date' | 'usage';
export type AssetMaintenanceStatus = 'upcoming' | 'done' | 'cancelled';
export type AssetMaintenanceUsageMetric = 'hours' | 'km' | 'percentage';
export type AssetMaintenanceComputedStatus = 'upcoming' | 'due_soon' | 'due' | 'overdue' | 'done' | 'cancelled';
export type AssetMaintenanceDateIntervalUnit = 'days' | 'weeks' | 'months';
export type AssetMaintenanceUsageIntervalUnit = 'hours' | 'km' | 'percentage';
export type AssetMaintenanceIntervalUnit = AssetMaintenanceDateIntervalUnit | AssetMaintenanceUsageIntervalUnit;

export type AssetMaintenanceAssetOption = {
  scheduledTypes?: AssetMaintenanceType[];
  registerId?: string | null;
  id: string;
  title: string;
  kind: string;
  categoryLabel: string;
  maintenanceIdentity?: MaintenanceIdentity;
  yearModel: number | null;
  usageReading: number | null;
  usageEstimated?: boolean;
  usageMetric: AssetMaintenanceUsageMetric;
  condition: string;
  value: number;
  selectedMethod: string;
  serialNumber?: string;
  meta: string;
};

export type AssetMaintenanceFieldManagerOption = {
  id: string;
  displayName: string;
  username: string;
  isActive: boolean;
};

export type CalendarLimit = { alertDays: number; months: number | null };

export function calendarLimitFor(value: unknown, date: unknown, repeat: boolean): CalendarLimit | null {
  if (value == null) return null;
  if (!isRecord(value) || !/^\d{4}-\d{2}-\d{2}$/.test(asText(date)) || !completionDateOnly(date)) throw Error('DUE_DATE_REQUIRED');
  const {alertDays,months} = value;
  if (typeof alertDays !== 'number' || !Number.isSafeInteger(alertDays) || alertDays < 0 || alertDays > 36500)
    throw Error('INVALID_CALENDAR_REMINDER');
  if (!repeat) return { alertDays, months:null };
  if (typeof months !== 'number' || !Number.isSafeInteger(months) || months < 1 || months > 1200)
    throw Error('RECURRING_INTERVAL_REQUIRED');
  return { alertDays, months };
}

export type AssetMaintenanceRecord = {
  reportLinkDetails?: string;
  // Present only on the response that first saved the findings.
  newFindings?: Array<{id:string; label:string}>;
  hiddenFromMaintenance?: boolean;
  problemRepair?: boolean;
  scheduleReviews?: ScheduleReview[];
  calendarLimit?: CalendarLimit | null;
  dateLeads?: boolean;
  brief?: import('./workshop-job').Brief;
  job?: import('./workshop-job').WorkshopJob;
  readingWarning?: string;

  reminderRevision?: string;
  scheduledByBusiness?: string;
  id: string;
  userId: string;
  assetId: string;
  assetTitle: string;
  assetKind: string;
  assetCategoryLabel: string;
  maintenanceIdentity?: MaintenanceIdentity;
  assetYearModel: number | null;
  assetUsageReading: number | null;
  assetUsageMetric: AssetMaintenanceUsageMetric;
  assetCondition: string;
  assetValue: number;
  assetMeta: string;
  maintenanceType: AssetMaintenanceType;
  triggerType: AssetMaintenanceTriggerType;
  status: AssetMaintenanceStatus;
  computedStatus: AssetMaintenanceComputedStatus;
  computedStatusLabel: string;
  title: string;
  notes: string;
  assignedFieldManagerId: string | null;
  assignedName: string;
  dueDate: string | null;
  dueUsage: number | null;
  usageMetric: AssetMaintenanceUsageMetric | null;
  currentUsage: number | null;
  estimatedUsage?: number | null;
  forecastNote?: string;
  usageChanged?: boolean;
  seasonalBasis?: import('./usage-forecast').SeasonalBasis[];
  measuredDueDate?: string | null;
  estimatedDueDate?: string | null;
  remainingUsage: number | null;
  daysUntilDue: number | null;
  alertBeforeValue: number | null;
  alertBeforeUnit: AssetMaintenanceIntervalUnit | null;
  recurringEnabled: boolean;
  recurringIntervalValue: number | null;
  recurringIntervalUnit: AssetMaintenanceIntervalUnit | null;
  generatedFromMaintenanceId: string | null;
  sourceScanEventId: string | null;
  capturedViaScan?: boolean;
  completedAtIso: string | null;
  completedUsage: number | null;
  completedNotes: string;
  maintenanceWork?: MaintenanceWorkSnapshot[] | null;
  completedBy: string;
  sourcePhotoUrls: string[];
  sourceLatitude: number | null;
  sourceLongitude: number | null;
  sourceLocationText: string;
  alertNotedAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
};

export type AssetMaintenanceSummary = {
  totalCount: number;
  openCount: number;
  doneCount: number;
  dueSoonCount: number;
  dueCount: number;
  overdueCount: number;
};

export type AssetMaintenanceListFilters = {
  reminderViewer?: string;
  /** Internal report option; normal maintenance lists exclude cancelled records. */
  includeCancelled?: boolean;
  assetId?: string | null;
  type?: AssetMaintenanceType | 'repair' | 'all' | null;
  status?: 'all' | 'upcoming' | 'done' | null;
  assignedTo?: string | null;
};

export type AssetMaintenanceDataOptions = {
  ownerRouting?: boolean;
  includeCompletedScanHistory?: boolean;
  completedScanHistoryAssetIds?: string[];
};

export type AssetMaintenanceListResult = {
  assets: AssetMaintenanceAssetOption[];
  fieldManagers: AssetMaintenanceFieldManagerOption[];
  records: AssetMaintenanceRecord[];
  summary: AssetMaintenanceSummary;
};

export type AssetMaintenanceDraftInput = {
  oneOffRepair?: boolean;
  problemId?: unknown;
  review?: unknown;
  emailOwner?: boolean;
  calendarLimit?: unknown;
  temporaryPin?: unknown;
  dealerRecipient?: unknown;
  instructions?: unknown;
  brief?: unknown;
  routing?: unknown;
  assetId?: unknown;
  maintenanceType?: unknown;
  triggerType?: unknown;
  status?: unknown;
  title?: unknown;
  notes?: unknown;
  assignedFieldManagerId?: unknown;
  assignedName?: unknown;
  dueDate?: unknown;
  dueUsage?: unknown;
  usageMetric?: unknown;
  alertBeforeValue?: unknown;
  alertBeforeUnit?: unknown;
  recurringEnabled?: unknown;
  recurringIntervalValue?: unknown;
  recurringIntervalUnit?: unknown;
};

export type AssetMaintenanceCompleteInput = {
  offlineEventId?: string;
  continueSchedule?: unknown;
  completedAt?: unknown;
  completedUsage?: unknown;
  completedNotes?: unknown;
  maintenanceWork?: unknown;
  completedBy?: unknown;
  sourceScanEventId?: unknown;
};

export type AssetMaintenanceStandaloneCompletionInput = AssetMaintenanceCompleteInput & {
  assetId?: unknown;
  maintenanceType?: unknown;
};

export type AssetMaintenanceCompletionGuard = {
  catchUp?: CompletionBatch;
  after?: (client: import('pg').PoolClient, record: AssetMaintenanceRecord) => Promise<void>;
  before?: (client: import('pg').PoolClient) => Promise<void>;
  assetId?: string | null;
  assignedFieldManagerId?: string | null;
  maintenanceType?: AssetMaintenanceType | null;
  allowUnknownDetails?: boolean;
};

export type AssetMaintenanceCompletionOptions = {
  ownerRouting?: boolean;
  allowUnknownDetails?: boolean;
  before?: (client: import('pg').PoolClient) => Promise<void>;
  after?: (client: import('pg').PoolClient, record: AssetMaintenanceRecord) => Promise<void>;
};

export type AssetMaintenanceProcedureKind = 'checked' | 'serviced' | 'repaired';

export type AssetMaintenanceAlert = {
  id: string;
  assetRegisterItemId: string;
  maintenanceType: AssetMaintenanceType;
  triggerType: AssetMaintenanceTriggerType;
  computedStatus: AssetMaintenanceComputedStatus;
  computedStatusLabel: string;
  heading: string;
  body: string;
  dueDate: string | null;
  dueUsage: number | null;
  currentUsage: number | null;
  usageMetric: AssetMaintenanceUsageMetric | null;
  alertBeforeValue: number | null;
  alertBeforeUnit: AssetMaintenanceIntervalUnit | null;
  updatedAtIso: string;
  createdAtIso: string;
};

type MaintenanceRow = {
  is_repair?: boolean;
  hidden_from_maintenance?: boolean;
  linked_problem_id?: string | null;
  schedule_reviews?: ScheduleReview[];
  calendar_limit?: CalendarLimit | null;
  meter_confirmed_at?: string | Date | null;
  reminder_revision?: Date | string | null;
  id: string;
  user_id: string;
  asset_register_item_id: string;
  maintenance_type: string | null;
  trigger_type: string | null;
  status: string | null;
  title: string | null;
  notes: string | null;
  assigned_field_manager_id: string | null;
  assigned_name: string | null;
  due_date: string | Date | null;
  due_usage: string | number | null;
  usage_metric: string | null;
  alert_before_value: string | number | null;
  alert_before_unit: string | null;
  recurring_enabled: boolean | null;
  recurring_interval_value: string | number | null;
  recurring_interval_unit: string | null;
  generated_from_maintenance_id: string | null;
  source_scan_event_id: string | null;
  completed_at: string | Date | null;
  completed_usage: string | number | null;
  completed_notes: string | null;
  maintenance_work?: MaintenanceWorkSnapshot[] | null;
  completed_by: string | null;
  source_captured_at?: string | Date | null;
  source_photo_urls?: unknown;
  source_latitude?: string | number | null;
  source_longitude?: string | number | null;
  source_location_text?: string | null;
  alert_noted_at: string | Date | null;
  created_at: string | Date | null;
  updated_at: string | Date | null;
  asset_serial_number?: string | null;
  asset_title: string | null;
  asset_kind: string | null;
  asset_category_label: string | null;
  asset_year_model: string | number | null;
  asset_hours: string | number | null;
  asset_life_worked_percent: string | number | null;
  asset_condition: string | null;
  asset_value: string | number | null;
  asset_selected_value: string | number | null;
  asset_selected_method: string | null;
  asset_specs_json: unknown;
  asset_maintenance_specs_json?: unknown;
  asset_family_id?: number | string | null;
  asset_family_key?: string | null;
  asset_sector_id?: number | string | null;
  field_manager_display_name?: string | null;
};

type MaintenanceOwnerRow = MaintenanceRow & {
  asset_owner_user_id?: string | null;
};

type MaintenanceQueryClient = Pick<PoolClient, 'query'>;

type AssetForAlert = {
  id: string;
  title?: string;
  kind?: string;
  hours?: number | null;
  lifeWorkedPercent?: number | null;
  specsJson?: Record<string, unknown>;
};

let assetMaintenanceTablesPromise: Promise<void> | null = null;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function isAssetMaintenanceRecordId(value: unknown): boolean {
  return UUID_PATTERN.test(String(value ?? '').trim());
}

export function assetMaintenanceProcedureKindFromNote(value: unknown): AssetMaintenanceProcedureKind | null {
  const note = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!note) return null;

  const lines = note
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const firstLine = (lines[0] ?? '').toLowerCase();
  const compactNote = lines.join(' ').toLowerCase();

  if (/^repaired(?:\b|$)/.test(firstLine) || compactNote.includes('repair details:')) {
    return 'repaired';
  }

  if (
    /^serviced(?:\b|$)/.test(firstLine)
    || compactNote.includes('work done:')
    || compactNote.includes('service items:')
    || compactNote.includes('serviced items:')
  ) {
    return 'serviced';
  }

  if (/^checked(?:\b|$)/.test(firstLine) || compactNote.includes('checked items:')) {
    return 'checked';
  }

  return null;
}

export function assetMaintenanceProcedureMatchesType(
  maintenanceType: AssetMaintenanceType,
  procedureKind: AssetMaintenanceProcedureKind | null,
): boolean {
  return maintenanceType === 'checkup'
    ? procedureKind === 'checked'
    : procedureKind === 'serviced' || procedureKind === 'repaired';
}

export function unknownMaintenanceCompletionNote(
  maintenanceType: AssetMaintenanceType,
): string {
  return maintenanceType === 'checkup'
    ? 'Check-up done, no additional information available.'
    : 'Service done, no additional information available.';
}

function asLongText(value: unknown, maxLength = 5000): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .slice(0, maxLength);
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value * 100) / 100;
  }

  const raw = String(value ?? '').trim();
  if (!raw) return null;

  const normalized = raw
    .replace(/%/g, '')
    .replace(/hours?|hrs?/gi, '')
    .replace(/kilomet(er|re)s?|kms?/gi, '')
    .replace(/,/g, '.')
    .replace(/[^0-9.-]/g, '');

  if (!normalized || !/[0-9]/.test(normalized)) return null;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
}

function nonNegativeNumber(value: unknown): number | null {
  const parsed = asNumber(value);
  return parsed === null ? null : Math.max(0, parsed);
}

function positiveNumber(value: unknown): number | null {
  const parsed = asNumber(value);
  return parsed === null || parsed <= 0 ? null : parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(asText).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(asText).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function toIsoString(value: unknown): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  return '';
}

function toNullableIsoString(value: unknown): string | null {
  if (value === null || typeof value === 'undefined' || value === '') return null;
  return toIsoString(value) || null;
}

function toDateOnly(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);

  const text = asText(value);
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)?.[0];
  if (iso) return iso;

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function completionDateOnly(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsedDateOnly = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(parsedDateOnly.getTime()) || parsedDateOnly.toISOString().slice(0, 10) !== text ? null : text;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);
  const valueByType = new Map(parts.map((part) => [part.type, part.value]));
  return `${valueByType.get('year')}-${valueByType.get('month')}-${valueByType.get('day')}`;
}

function normalizeMaintenanceType(value: unknown): AssetMaintenanceType {
  return asText(value).toLowerCase() === 'checkup' ? 'checkup' : 'service';
}

function normalizeTriggerType(value: unknown): AssetMaintenanceTriggerType {
  return asText(value).toLowerCase() === 'usage' ? 'usage' : 'date';
}

function normalizeStatus(value: unknown): AssetMaintenanceStatus {
  const normalized = asText(value).toLowerCase();
  if (normalized === 'done') return 'done';
  if (normalized === 'cancelled' || normalized === 'canceled') return 'cancelled';
  return 'upcoming';
}

function normalizeUsageMetric(value: unknown, fallback: AssetMaintenanceUsageMetric = 'hours'): AssetMaintenanceUsageMetric {
  const normalized = asText(value).toLowerCase().replace(/[\s_-]+/g, '');

  if (normalized === 'km' || normalized === 'kms' || normalized === 'kilometres' || normalized === 'kilometers' || normalized === 'kilometre' || normalized === 'kilometer') {
    return 'km';
  }

  if (normalized === 'percentage' || normalized === 'percent' || normalized === '%' || normalized === 'lifepercent' || normalized === 'lifeworkedpercent') {
    return 'percentage';
  }

  if (normalized === 'hours' || normalized === 'hour' || normalized === 'hrs' || normalized === 'hr') {
    return 'hours';
  }

  return fallback;
}

function normalizeIntervalUnit(value: unknown, fallback: AssetMaintenanceIntervalUnit): AssetMaintenanceIntervalUnit {
  const normalized = asText(value).toLowerCase().replace(/[\s_-]+/g, '');

  if (normalized === 'day' || normalized === 'days') return 'days';
  if (normalized === 'week' || normalized === 'weeks') return 'weeks';
  if (normalized === 'month' || normalized === 'months') return 'months';
  if (normalized === 'km' || normalized === 'kms' || normalized === 'kilometres' || normalized === 'kilometers') return 'km';
  if (normalized === 'percentage' || normalized === 'percent' || normalized === '%') return 'percentage';
  if (normalized === 'hour' || normalized === 'hours' || normalized === 'hr' || normalized === 'hrs') return 'hours';

  return fallback;
}

function normalizeBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = asText(value).toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on';
}

function conditionLabel(value: unknown): string {
  const normalized = asText(value).toLowerCase();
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
      .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : ''))
      .join(' ')
  );
}

function numberFromSpecs(specs: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const parsed = asNumber(specs[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

function usageMetricFromSpecs(specs: Record<string, unknown>, fallback: AssetMaintenanceUsageMetric): AssetMaintenanceUsageMetric {
  return normalizeUsageMetric(
    specs.usageMetric ??
      specs.usage_metric ??
      specs.usageUnit ??
      specs.usage_unit ??
      specs.usageMetricType ??
      specs.usage_metric_type ??
      specs.usage_basis ??
      specs.usageBasis,
    fallback,
  );
}

function assetUsageMetric(asset: AssetRegisterItem | AssetForAlert | { kind?: string; specsJson?: Record<string, unknown>; lifeWorkedPercent?: number | null; hours?: number | null }): AssetMaintenanceUsageMetric {
  const metric = resolveAssetUsage(asset).metric;
  return metric === 'not_applicable' ? (asset.kind === 'vehicle' ? 'km' : 'hours') : metric;
}

function assetUsageReading(asset: AssetRegisterItem | AssetForAlert | { kind?: string; specsJson?: Record<string, unknown>; lifeWorkedPercent?: number | null; hours?: number | null }, metric: AssetMaintenanceUsageMetric): number | null {
  const specs = isRecord(asset.specsJson) ? asset.specsJson : {};
  const resolved = resolveAssetUsage(asset);

  if (resolved.metric === metric) return confirmedAssetUsage(asset);

  if (metric === 'percentage') {
    return asNumber(asset.lifeWorkedPercent) ?? numberFromSpecs(specs, [
      'lifeWorkedPercent',
      'life_worked_percent',
      'workedPercent',
      'worked_percent',
      'percentWorked',
      'percent_worked',
      'lifetimeWorkedPercent',
      'lifetime_worked_percent',
      'lifetimeUsedPercent',
      'lifetime_used_percent',
    ]);
  }

  const reading = asNumber(asset.hours) ?? numberFromSpecs(specs, ['usageAmount', 'usage_amount', 'hours', 'engine_hours', 'km', 'kilometres', 'kilometers']);
  return reading !== null && reading > 0 ? reading : null;
}

function formatUsage(value: number | null | undefined, metric: AssetMaintenanceUsageMetric): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';

  if (metric === 'percentage') {
    return `${value.toLocaleString('en-ZA', { maximumFractionDigits: 1 })}%`;
  }

  const reading = Math.round(value);
  return `${reading.toLocaleString('en-ZA')} ${maintenanceUnit(metric, reading)}`;
}

function formatDateLabel(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function mapAssetOption(asset: AssetRegisterItem): AssetMaintenanceAssetOption {
  const usageMetric = assetUsageMetric(asset);
  const usageReading = assetUsageReading(asset, usageMetric);
  const categoryLabel = asText(asset.equipmentFamilyLabel) || asText(asset.kind) || 'Asset';
  const value = Math.round(Number(asset.selectedValueExVat || asset.value || 0));
  const condition = conditionLabel(asset.condition);
  const option: AssetMaintenanceAssetOption = {
    registerId: asset.registerId,
    usageEstimated: resolveAssetUsage(asset).estimated===true,
    id: asset.id,
    title: asText(asset.title) || 'Saved asset',
    kind: asText(asset.kind) || 'asset',
    categoryLabel,
    maintenanceIdentity: maintenanceIdentity(asset),
    yearModel: asNumber(asset.yearModel),
    usageReading,
    usageMetric,
    condition,
    value,
    selectedMethod: asText(asset.selectedMethod) || 'aim4price',
    serialNumber: asText(asset.serialNumber),
    meta: registerAssetDetailLine(asset),
  };
  return option;
}

function assetOptionFromMaintenanceRow(row: MaintenanceRow): AssetMaintenanceAssetOption {
  const specs = isRecord(row.asset_specs_json) ? row.asset_specs_json : {};
  const kind = asText(row.asset_kind) || 'asset';
  const explicitMetric = normalizeUsageMetric(row.usage_metric, usageMetricFromSpecs(specs, kind === 'vehicle' ? 'km' : 'hours'));
  const assetMetric = row.usage_metric ? explicitMetric : assetUsageMetric({
    id: asText(row.asset_register_item_id),
    kind,
    hours: asNumber(row.asset_hours),
    lifeWorkedPercent: asNumber(row.asset_life_worked_percent),
    specsJson: specs,
  });
  const usageReading = assetUsageReading(
    {
      id: asText(row.asset_register_item_id),
      kind,
      hours: asNumber(row.asset_hours),
      lifeWorkedPercent: asNumber(row.asset_life_worked_percent),
      specsJson: specs,
    },
    assetMetric,
  );
  const option: AssetMaintenanceAssetOption = {
    id: asText(row.asset_register_item_id),
    title: asText(row.asset_title) || 'Saved asset',
    kind,
    maintenanceIdentity: maintenanceIdentity({ equipmentFamilyId: asNumber(row.asset_family_id), equipmentFamilyKey: row.asset_family_key, sectorId: asNumber(row.asset_sector_id), specsJson: isRecord(row.asset_maintenance_specs_json) ? row.asset_maintenance_specs_json : specs, equipmentFamilyLabel: row.asset_category_label }),
    categoryLabel: asText(row.asset_category_label) || kind || 'Asset',
    yearModel: asNumber(row.asset_year_model),
    usageReading,
    usageMetric: assetMetric,
    condition: conditionLabel(row.asset_condition),
    value: Math.round(asNumber(row.asset_selected_value) ?? asNumber(row.asset_value) ?? 0),
    selectedMethod: asText(row.asset_selected_method) || 'aim4price',
    serialNumber: asText(row.asset_serial_number),
    meta: '',
  };

  return { ...option, meta: registerAssetDetailLine({
    kind, specsJson: specs, yearModel: option.yearModel, condition: asText(row.asset_condition),
    hours: asNumber(row.asset_hours), lifeWorkedPercent: asNumber(row.asset_life_worked_percent),
  }) };
}

function statusLabel(status: AssetMaintenanceComputedStatus): string {
  if (status === 'done') return 'Done';
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'overdue') return 'Overdue';
  if (status === 'due') return 'Due';
  if (status === 'due_soon') return 'Due soon';
  return 'Upcoming';
}

function todayJohannesburgDateOnly(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valueByType = new Map(parts.map((part) => [part.type, part.value]));
  return `${valueByType.get('year')}-${valueByType.get('month')}-${valueByType.get('day')}`;
}

function daysBetweenDateOnly(left: string, right: string): number {
  const leftDate = new Date(`${left}T00:00:00Z`);
  const rightDate = new Date(`${right}T00:00:00Z`);
  return Math.round((leftDate.getTime() - rightDate.getTime()) / 86_400_000);
}

function defaultAlertBefore(metricOrUnit: AssetMaintenanceUsageMetric | 'date'): { value: number; unit: AssetMaintenanceIntervalUnit } {
  if (metricOrUnit === 'date') return { value: 7, unit: 'days' };
  if (metricOrUnit === 'km') return { value: 1000, unit: 'km' };
  if (metricOrUnit === 'percentage') return { value: 5, unit: 'percentage' };
  return { value: 20, unit: 'hours' };
}

function computeRecordStatus(input: {
  status: AssetMaintenanceStatus;
  triggerType: AssetMaintenanceTriggerType;
  dueDate: string | null;
  dueUsage: number | null;
  currentUsage: number | null;
  alertBeforeValue: number | null;
  alertBeforeUnit: AssetMaintenanceIntervalUnit | null;
  usageMetric: AssetMaintenanceUsageMetric | null;
}): { computedStatus: AssetMaintenanceComputedStatus; daysUntilDue: number | null; remainingUsage: number | null } {
  if (input.status === 'done') return { computedStatus: 'done', daysUntilDue: null, remainingUsage: null };
  if (input.status === 'cancelled') return { computedStatus: 'cancelled', daysUntilDue: null, remainingUsage: null };

  if (input.triggerType === 'date') {
    if (!input.dueDate) return { computedStatus: 'upcoming', daysUntilDue: null, remainingUsage: null };
    const today = todayJohannesburgDateOnly();
    const daysUntilDue = daysBetweenDateOnly(input.dueDate,today);
    const alertValue = input.alertBeforeValue ?? defaultAlertBefore('date').value;

    if (daysUntilDue < 0) return { computedStatus: 'overdue', daysUntilDue, remainingUsage: null };
    if (daysUntilDue === 0) return { computedStatus: 'due', daysUntilDue, remainingUsage: null };
    const remindOn = addDateInterval(input.dueDate,-alertValue,input.alertBeforeUnit);
    if (today >= remindOn) return { computedStatus: 'due_soon', daysUntilDue, remainingUsage: null };

    return { computedStatus: 'upcoming', daysUntilDue, remainingUsage: null };
  }

  if (typeof input.dueUsage !== 'number' || !Number.isFinite(input.dueUsage) || typeof input.currentUsage !== 'number' || !Number.isFinite(input.currentUsage)) {
    return { computedStatus: 'upcoming', daysUntilDue: null, remainingUsage: null };
  }

  const remainingUsage = Math.round((input.dueUsage - input.currentUsage) * 100) / 100;
  const alertValue = input.alertBeforeValue ?? defaultAlertBefore(input.usageMetric ?? 'hours').value;

  if (remainingUsage < 0) return { computedStatus: 'overdue', daysUntilDue: null, remainingUsage };
  if (remainingUsage === 0) return { computedStatus: 'due', daysUntilDue: null, remainingUsage };
  if (remainingUsage <= alertValue) return { computedStatus: 'due_soon', daysUntilDue: null, remainingUsage };

  return { computedStatus: 'upcoming', daysUntilDue: null, remainingUsage };
}

function readingWarning(confirmed: string | Date | null | undefined, reading:number|null) {
  if (reading == null) return 'No confirmed meter reading.';
  const date = confirmed && completionDateOnly(toIsoString(confirmed));
  if (!date) return 'Last reading date unknown.';
  const age = daysBetweenDateOnly(todayJohannesburgDateOnly(),date);
  return age >= 30 ? `Last confirmed reading was ${age} days ago.` : undefined;
}

function mapMaintenanceRow(row: MaintenanceRow): AssetMaintenanceRecord {
  const asset = assetOptionFromMaintenanceRow(row);
  const maintenanceType = normalizeMaintenanceType(row.maintenance_type);
  const triggerType = normalizeTriggerType(row.trigger_type);
  const status = normalizeStatus(row.status);
  const dueDate = toDateOnly(row.due_date);
  const dueUsage = asNumber(row.due_usage);
  const usageMetric = triggerType === 'usage' ? normalizeUsageMetric(row.usage_metric, asset.usageMetric) : null;
  const meter = {hours:asNumber(row.asset_hours),lifeWorkedPercent:asNumber(row.asset_life_worked_percent),kind:asText(row.asset_kind),specsJson:isRecord(row.asset_specs_json)?row.asset_specs_json:{}};
  const metadata = isRecord(meter.specsJson.trackingUsage) ? meter.specsJson.trackingUsage : {};
  // Estimates are planning guidance only. Never use them for status or reminders.
  const unconfirmedEstimate = metadata.estimated === true && metadata.metric === usageMetric && metadata.baselineValue == null;
  const currentUsage = triggerType === 'usage' && !unconfirmedEstimate ? confirmedAssetUsage(meter) : null;
  const estimatedDueDate = metadata.sharedAverage !== true && status === 'upcoming' && triggerType === 'usage' && metadata.source === 'Average usage' && metadata.enabled === true && metadata.metric === usageMetric && dueUsage !== null && asset.usageReading !== null
    ? estimatedServiceDate(asset.usageReading,dueUsage,Number(metadata.dailyUsage),Array.isArray(metadata.workingDays)?metadata.workingDays:[]) : null;
  const alertBeforeValue = asNumber(row.alert_before_value);
  const alertBeforeUnit = row.alert_before_unit ? normalizeIntervalUnit(row.alert_before_unit, triggerType === 'date' ? 'days' : usageMetric ?? 'hours') : null;
  const primary = computeRecordStatus({
    status,
    triggerType,
    dueDate,
    dueUsage,
    currentUsage,
    alertBeforeValue,
    alertBeforeUnit,
    usageMetric,
  });
  const calendarLimit = triggerType === 'usage' && dueDate ? row.calendar_limit : null;
  const calendar = calendarLimit && computeRecordStatus({
    status,triggerType:'date',dueDate,dueUsage:null,currentUsage:null,
    alertBeforeValue:calendarLimit.alertDays,alertBeforeUnit:'days',usageMetric:null,
  });
  const rank = (s:AssetMaintenanceComputedStatus) => s==='overdue'?3:s==='due'?2:s==='due_soon'?1:0;
  // Compare urgency, never a number of hours with a number of days.
  const dateLeads = !!calendar && status==='upcoming' && (
    rank(calendar.computedStatus)>rank(primary.computedStatus) ||
    (rank(calendar.computedStatus)===rank(primary.computedStatus) &&
      (calendar.computedStatus!=='upcoming' || !estimatedDueDate || dueDate!<=estimatedDueDate))
  );
  const statusInfo = {...primary,daysUntilDue:calendar?.daysUntilDue ?? primary.daysUntilDue,
    computedStatus:dateLeads && calendar ? calendar.computedStatus : primary.computedStatus};
  const baseline = metadata.metric===usageMetric && typeof metadata.baselineAt==='string' ? metadata.baselineAt : null;
  return {
    id: asText(row.id),
    calendarLimit, dateLeads,
    scheduleReviews: row.schedule_reviews ?? [],
    readingWarning: status==='upcoming' && (usageMetric==='hours'||usageMetric==='km')
      ? readingWarning(baseline ?? row.meter_confirmed_at,currentUsage) : undefined,
    userId: asText(row.user_id),
    assetId: asset.id,
    assetTitle: asset.title,
    assetKind: asset.kind,
    assetCategoryLabel: asset.categoryLabel,
    maintenanceIdentity: asset.maintenanceIdentity,
    assetYearModel: asset.yearModel,
    assetUsageReading: asset.usageReading,
    assetUsageMetric: asset.usageMetric,
    assetCondition: asset.condition,
    assetValue: asset.value,
    assetMeta: asset.meta,
    maintenanceType,
    triggerType,
    status,
    computedStatus: statusInfo.computedStatus,
    computedStatusLabel: statusLabel(statusInfo.computedStatus),
    hiddenFromMaintenance: row.hidden_from_maintenance || undefined,
    problemRepair: row.linked_problem_id || row.is_repair ? true : undefined,
    title: asText(row.title),
    notes: asLongText(row.notes),
    reminderRevision: row.reminder_revision ? toIsoString(row.reminder_revision) : undefined,
    assignedFieldManagerId: asText(row.assigned_field_manager_id) || null,
    assignedName: asText(row.assigned_name) || asText(row.field_manager_display_name),
    dueDate,
    dueUsage,
    usageMetric,
    currentUsage,
    estimatedUsage:null,
    estimatedDueDate,
    remainingUsage: statusInfo.remainingUsage,
    daysUntilDue: statusInfo.daysUntilDue,
    alertBeforeValue,
    alertBeforeUnit,
    recurringEnabled: Boolean(row.recurring_enabled),
    recurringIntervalValue: asNumber(row.recurring_interval_value),
    recurringIntervalUnit: row.recurring_interval_unit ? normalizeIntervalUnit(row.recurring_interval_unit, triggerType === 'date' ? 'months' : usageMetric ?? 'hours') : null,
    generatedFromMaintenanceId: asText(row.generated_from_maintenance_id) || null,
    sourceScanEventId: asText(row.source_scan_event_id) || null,
    // Desktop submissions also store their retry key in source_scan_event_id. Only a joined event proves a scan.
    capturedViaScan: row.source_captured_at != null,
    completedAtIso: toNullableIsoString(row.source_captured_at) ?? toNullableIsoString(row.completed_at),
    completedUsage: asNumber(row.completed_usage),
    completedNotes: asLongText(row.completed_notes),
    maintenanceWork: row.maintenance_work || null,
    completedBy: asText(row.completed_by),
    sourcePhotoUrls: asStringArray(row.source_photo_urls),
    sourceLatitude: asNumber(row.source_latitude),
    sourceLongitude: asNumber(row.source_longitude),
    sourceLocationText: asText(row.source_location_text),
    alertNotedAtIso: toNullableIsoString(row.alert_noted_at),
    createdAtIso: toIsoString(row.created_at),
    updatedAtIso: toIsoString(row.updated_at ?? row.created_at),
  };
}

function sortMaintenanceRecords(records: AssetMaintenanceRecord[]): AssetMaintenanceRecord[] {
  return [...records].sort((left, right) => {
    const leftOpen = left.status === 'upcoming';
    const rightOpen = right.status === 'upcoming';

    if (leftOpen !== rightOpen) return leftOpen ? -1 : 1;

    if (leftOpen && rightOpen) {
      const urgency = (record: AssetMaintenanceRecord) => {
        if (record.computedStatus === 'overdue') return 0;
        if (record.computedStatus === 'due') return 1;
        return record.computedStatus==='due_soon'?2:3;
      };
      const urgencyDiff = urgency(left) - urgency(right);
      if (urgencyDiff !== 0) return urgencyDiff;

      if (left.triggerType === 'date' && right.triggerType === 'date') {
        const leftDate = left.dueDate ? new Date(`${left.dueDate}T00:00:00Z`).getTime() : Number.POSITIVE_INFINITY;
        const rightDate = right.dueDate ? new Date(`${right.dueDate}T00:00:00Z`).getTime() : Number.POSITIVE_INFINITY;
        if (leftDate !== rightDate) return leftDate - rightDate;
      }

      if (left.triggerType === 'usage' && right.triggerType === 'usage') {
        const leftRemaining = typeof left.remainingUsage === 'number' ? left.remainingUsage : Number.POSITIVE_INFINITY;
        const rightRemaining = typeof right.remainingUsage === 'number' ? right.remainingUsage : Number.POSITIVE_INFINITY;
        if (leftRemaining !== rightRemaining) return leftRemaining - rightRemaining;
      }

      if (left.triggerType !== right.triggerType) return left.triggerType === 'date' ? -1 : 1;

      const updatedDiff = new Date(right.updatedAtIso).getTime() - new Date(left.updatedAtIso).getTime();
      if (updatedDiff !== 0) return updatedDiff;
      return right.id.localeCompare(left.id);
    }

    const leftDoneTime = new Date(left.completedAtIso ?? left.updatedAtIso).getTime();
    const rightDoneTime = new Date(right.completedAtIso ?? right.updatedAtIso).getTime();
    if (leftDoneTime !== rightDoneTime) return rightDoneTime - leftDoneTime;

    return right.id.localeCompare(left.id);
  });
}

async function ensureAssetMaintenanceTablesOnce(): Promise<void> {
  const db = getDb();
  const schemaReady = await isDatabaseSchemaReady(() => db.query(`
    select
      id,
      user_id,
      asset_register_item_id,
      maintenance_type,
      trigger_type,
      status,
      title,
      notes,
      reminder_revision, calendar_limit, schedule_reviews,
      (select meter_confirmed_at from public.asset_register_items limit 1),
      (select job_version from maintenance_schedule_routes limit 1),
      (select record_id from maintenance_assignment_emails limit 1),
      assigned_field_manager_id,
      assigned_name,
      due_date,
      due_usage,
      usage_metric,
      alert_before_value,
      alert_before_unit,
      recurring_enabled,
      recurring_interval_value,
      recurring_interval_unit,
      generated_from_maintenance_id,
      source_scan_event_id,
      linked_problem_id,
      is_repair, hidden_from_maintenance, completion_edits,
      linked_cost_id,
      completed_at,
      completed_usage,
      completed_notes,
      maintenance_work,
      completed_by,
      alert_noted_at,
      created_at,
      updated_at
    from public.asset_maintenance_records
    where false
  `));

  if (schemaReady) {
    return;
  }

  await ensureOwnerAppTables();
  await db.query(`create extension if not exists pgcrypto`);

  await db.query(`
    create table if not exists public.asset_maintenance_records (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      asset_register_item_id uuid not null references public.asset_register_items(id) on delete cascade,
      maintenance_type text not null default 'service',
      trigger_type text not null,
      status text not null default 'upcoming',
      title text,
      notes text,
      assigned_field_manager_id uuid null references public.owner_app_users(id) on delete set null,
      assigned_name text,
      due_date date,
      due_usage numeric(14,2),
      usage_metric text,
      alert_before_value numeric(14,2),
      alert_before_unit text,
      recurring_enabled boolean not null default false,
      recurring_interval_value numeric(14,2),
      recurring_interval_unit text,
      generated_from_maintenance_id uuid,
      source_scan_event_id uuid,
      completed_at timestamptz,
      completed_usage numeric(14,2),
      completed_notes text,
      maintenance_work jsonb,
      completed_by text,
      alert_noted_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `);

  await db.query(`alter table public.asset_maintenance_records add column if not exists title text`);
  await db.query(`ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS calendar_limit jsonb;
ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS schedule_reviews jsonb;
ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS linked_problem_id text;
ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS linked_cost_id uuid;
ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS is_repair boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hidden_from_maintenance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS completion_edits jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS maintenance_open_problem ON public.asset_maintenance_records(user_id,linked_problem_id)
  WHERE linked_problem_id IS NOT NULL AND status='upcoming';
ALTER TABLE public.asset_register_items ADD COLUMN IF NOT EXISTS meter_confirmed_at timestamptz;

-- Runs before reconcile_tracking_usage_reading consumes the same-reading flag.
CREATE OR REPLACE FUNCTION public.maintenance_meter_confirmation() RETURNS trigger LANGUAGE plpgsql AS $meter$
BEGIN
  IF current_setting('aim4price.tracking_usage_write',true)='on' THEN
    IF nullif(current_setting('aim4price.actual_meter_at',true),'') IS NOT NULL THEN
      NEW.meter_confirmed_at := current_setting('aim4price.actual_meter_at')::timestamptz;
      PERFORM set_config('aim4price.actual_meter_at','',true);
    END IF;
  ELSIF (to_jsonb(NEW)->>'life_worked_percent') IS NOT NULL AND
    (NEW.hours IS NULL OR coalesce(NEW.specs_json->>'usageMode',NEW.specs_json->>'usageBasis','') LIKE 'percent%') THEN
    IF TG_OP='INSERT' OR (to_jsonb(NEW)->>'life_worked_percent') IS DISTINCT FROM (to_jsonb(OLD)->>'life_worked_percent')
      OR current_setting('aim4price.confirm_usage',true)='on' THEN
      NEW.meter_confirmed_at:=clock_timestamp();
    END IF;
  ELSIF NEW.hours IS NULL THEN
    NEW.meter_confirmed_at := NULL;
  ELSIF TG_OP='INSERT' OR NEW.hours IS DISTINCT FROM OLD.hours OR current_setting('aim4price.confirm_usage',true)='on' THEN
    NEW.meter_confirmed_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $meter$;
CREATE OR REPLACE TRIGGER maintenance_meter_confirmation BEFORE INSERT OR UPDATE ON public.asset_register_items
  FOR EACH ROW EXECUTE FUNCTION public.maintenance_meter_confirmation();`);
  // Null preserves existing delivery keys until the schedule target changes.
  await db.query('ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS reminder_revision timestamptz');
  // Keep addresses outside the audited record and dealer-facing maintenance history.
  await db.query(`CREATE TABLE IF NOT EXISTS public.maintenance_schedule_routes (
    record_id uuid PRIMARY KEY REFERENCES public.asset_maintenance_records(id) ON DELETE CASCADE,
    owner_id text NOT NULL, asset_id uuid NOT NULL, routing jsonb NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(), member_id uuid
  )`);
  await db.query(`ALTER TABLE maintenance_schedule_routes
    ADD COLUMN IF NOT EXISTS job_brief jsonb,
    ADD COLUMN IF NOT EXISTS workshop_job jsonb,
    ADD COLUMN IF NOT EXISTS job_version uuid NOT NULL DEFAULT gen_random_uuid()`);
  await db.query(`CREATE TABLE IF NOT EXISTS maintenance_assignment_emails (
    record_id uuid PRIMARY KEY REFERENCES maintenance_schedule_routes(record_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(), next_attempt timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists assigned_name text`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists completed_notes text`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists maintenance_work jsonb`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists completed_by text`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists alert_noted_at timestamptz`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists generated_from_maintenance_id uuid`);
  await db.query(`alter table public.asset_maintenance_records add column if not exists source_scan_event_id uuid`);

  await db.query(`create index if not exists asset_maintenance_records_user_id_idx on public.asset_maintenance_records (user_id)`);
  await db.query(`create index if not exists asset_maintenance_records_asset_register_item_id_idx on public.asset_maintenance_records (asset_register_item_id)`);
  await db.query(`create index if not exists asset_maintenance_records_status_idx on public.asset_maintenance_records (status)`);
  await db.query(`create index if not exists asset_maintenance_records_due_date_idx on public.asset_maintenance_records (due_date)`);
  await db.query(`create index if not exists asset_maintenance_records_due_usage_idx on public.asset_maintenance_records (due_usage)`);
  await db.query(`create index if not exists asset_maintenance_records_assigned_field_manager_id_idx on public.asset_maintenance_records (assigned_field_manager_id)`);
  await db.query(`create index if not exists asset_maintenance_records_created_at_idx on public.asset_maintenance_records (created_at)`);
  await db.query(`
    create unique index if not exists asset_maintenance_records_generated_from_active_idx
    on public.asset_maintenance_records (generated_from_maintenance_id)
    where generated_from_maintenance_id is not null and status <> 'cancelled'
  `);
  await db.query(`
    create unique index if not exists asset_maintenance_records_source_scan_event_idx
    on public.asset_maintenance_records (source_scan_event_id)
    where source_scan_event_id is not null
  `);
}

export async function ensureAssetMaintenanceTables(): Promise<void> {
  if (!assetMaintenanceTablesPromise) {
    assetMaintenanceTablesPromise = ensureAssetMaintenanceTablesOnce().then(installAssetHistoryTriggers).then(installMaintenanceAssetLifecycle).catch((error) => {
      assetMaintenanceTablesPromise = null;
      throw error;
    });
  }

  return assetMaintenanceTablesPromise;
}

export async function listAssetMaintenanceAssets(userId: string, requestedId?: string | null): Promise<AssetMaintenanceAssetOption[]> {
  try {
    const registers = await listAssetRegisters(userId);
    const assetGroups = await Promise.all(
      registers.map(async (register) => {
        try {
          return await listAssetRegisterItems(userId, register.id);
        } catch (error) {
          if (error instanceof Error && error.message === 'ASSET_REGISTER_NOT_FOUND') return [];
          throw error;
        }
      }),
    );

    const assetOptionsById = new Map<string, AssetMaintenanceAssetOption>();

    for (const asset of assetGroups.flat()) {
      if (!assetOptionsById.has(asset.id)) {
        assetOptionsById.set(asset.id, mapAssetOption(asset));
      }
    }

    if (requestedId && !assetOptionsById.has(requestedId)) {
      const disposed = await requestedDisposedAsset(userId,requestedId);
      if (disposed) assetOptionsById.set(disposed.id,mapAssetOption(disposed));
    }
    return Array.from(assetOptionsById.values()).sort((left, right) => left.title.localeCompare(right.title));
  } catch (error) {
    if (error instanceof Error && error.message === 'ASSET_REGISTER_NOT_FOUND') return [];
    throw error;
  }
}

export async function listAssetMaintenanceFieldManagers(userId: string): Promise<AssetMaintenanceFieldManagerOption[]> {
  try {
    const managers = await listOwnerAppUsers(userId);
    return managers
      .map((manager) => ({
        id: manager.id,
        displayName: manager.displayName || manager.username || 'Manager',
        username: manager.username,
        isActive: manager.isActive,
      }))
      .sort((left, right) => Number(right.isActive) - Number(left.isActive) || left.displayName.localeCompare(right.displayName));
  } catch {
    return [];
  }
}

function buildMaintenanceFilterClause(filters: AssetMaintenanceListFilters, values: unknown[]): string {
  const clauses = [`m.user_id = $1`];
  if (!filters.includeCancelled) clauses.push(`coalesce(m.status, 'upcoming') <> 'cancelled'`);

  if (filters.assetId) {
    values.push(filters.assetId);
    clauses.push(`m.asset_register_item_id = $${values.length}::uuid`);
  }

  if (filters.type && filters.type !== 'all') {
    // Repairs are persisted under the service type; classify their work below.
    values.push(filters.type === 'repair' ? 'service' : filters.type);
    clauses.push(`lower(coalesce(m.maintenance_type, 'service')) = $${values.length}`);
  }

  if (filters.status && filters.status !== 'all') {
    values.push(filters.status === 'done' ? 'done' : 'upcoming');
    clauses.push(`lower(coalesce(m.status, 'upcoming')) = $${values.length}`);
  }

  if (filters.reminderViewer) {
    values.push(filters.reminderViewer);
    clauses.push(`EXISTS(SELECT 1 FROM maintenance_schedule_routes sr WHERE sr.record_id=m.id AND (
      (sr.routing->>'manager'='team' AND sr.member_id IS NULL AND sr.owner_id=$${values.length})
      OR (sr.routing->>'manager'='dealer' AND coalesce(sr.routing->>'dealerStaffId','')='' AND sr.routing->>'dealerId'=$${values.length})))`);
  }
  if (filters.assignedTo) {
    if (filters.assignedTo === 'unassigned') {
      clauses.push(`m.assigned_field_manager_id is null and nullif(trim(coalesce(m.assigned_name, '')), '') is null`);
    } else if (filters.assignedTo.startsWith('team:')) {
      values.push(filters.assignedTo.slice(5));
      clauses.push(`EXISTS(SELECT 1 FROM maintenance_schedule_routes sr WHERE sr.record_id=m.id AND sr.member_id::text=$${values.length})`);
    } else if (filters.assignedTo !== 'all') {
      values.push(filters.assignedTo);
      clauses.push(`m.assigned_field_manager_id = $${values.length}::uuid`);
    }
  }

  return clauses.join(' and ');
}

function maintenanceSelectSql(whereClause: string): string {
  return `
    select
      m.*,
      to_jsonb(ai)->>'meter_confirmed_at' AS meter_confirmed_at,
      ef.id as asset_family_id,
      ef.family_key as asset_family_key,
      coalesce(to_jsonb(ai)->>'sector_id', ef.sector_id::text) as asset_sector_id,
      coalesce(
        nullif(to_jsonb(ai)->>'title', ''),
        nullif(to_jsonb(ai)->>'asset_name', ''),
        nullif(to_jsonb(ai)->>'model_name', ''),
        nullif(to_jsonb(ai)->>'typed_model_name', ''),
        'Saved asset'
      ) as asset_title,
      to_jsonb(ai)->>'serial_number' as asset_serial_number,
      coalesce(nullif(to_jsonb(ai)->>'kind', ''), nullif(to_jsonb(ai)->>'asset_type', ''), 'asset') as asset_kind,
      coalesce(nullif(ef.family_label, ''), nullif(to_jsonb(ai)->>'kind', ''), 'Asset') as asset_category_label,
      nullif(coalesce(to_jsonb(ai)->>'year_model', to_jsonb(ai)->>'year'), '') as asset_year_model,
      nullif(coalesce(to_jsonb(ai)->>'hours', to_jsonb(ai)->>'engine_hours'), '') as asset_hours,
      nullif(coalesce(to_jsonb(ai)->>'life_worked_percent', to_jsonb(ai)->'specs_json'->>'life_worked_percent', to_jsonb(ai)->'specs_json'->>'lifeWorkedPercent'), '') as asset_life_worked_percent,
      nullif(to_jsonb(ai)->>'condition', '') as asset_condition,
      nullif(
        coalesce(
          to_jsonb(ai)->>'value',
          to_jsonb(ai)->>'selected_value_ex_vat',
          to_jsonb(ai)->>'selected_value',
          to_jsonb(ai)->>'saved_value_ex_vat',
          to_jsonb(ai)->>'aim4price_value_ex_vat',
          to_jsonb(ai)->>'aim4price_value',
          to_jsonb(ai)->>'market_mid_ex_vat',
          to_jsonb(ai)->>'market_value_ex_vat',
          to_jsonb(ai)->>'market_value',
          to_jsonb(ai)->>'valuation_amount',
          to_jsonb(ai)->>'manual_value'
        ),
        ''
      ) as asset_value,
      nullif(
        coalesce(
          to_jsonb(ai)->>'selected_value_ex_vat',
          to_jsonb(ai)->>'selected_value',
          to_jsonb(ai)->>'saved_value_ex_vat',
          to_jsonb(ai)->>'value',
          to_jsonb(ai)->>'aim4price_value_ex_vat',
          to_jsonb(ai)->>'aim4price_value',
          to_jsonb(ai)->>'market_mid_ex_vat',
          to_jsonb(ai)->>'market_value_ex_vat',
          to_jsonb(ai)->>'market_value',
          to_jsonb(ai)->>'valuation_amount',
          to_jsonb(ai)->>'manual_value'
        ),
        ''
      ) as asset_selected_value,
      nullif(coalesce(to_jsonb(ai)->>'selected_method', to_jsonb(ai)->>'method', to_jsonb(ai)->>'valuation_method'), '') as asset_selected_method,
      coalesce(to_jsonb(vr)->'specs_json', '{}'::jsonb) || coalesce(to_jsonb(ai)->'specs_json', '{}'::jsonb) as asset_maintenance_specs_json,
      coalesce(to_jsonb(ai)->'specs_json', '{}'::jsonb) as asset_specs_json,
      fm.display_name as field_manager_display_name,
      coalesce(to_jsonb(se)->'photo_urls', '[]'::jsonb) as source_photo_urls,
      nullif(to_jsonb(se)->>'latitude', '')::double precision as source_latitude,
      nullif(to_jsonb(se)->>'longitude', '')::double precision as source_longitude,
      coalesce(to_jsonb(se)->>'location_text', '') as source_location_text,
      se.created_at as source_captured_at,
      ai.user_id::text as asset_owner_user_id
    from public.asset_maintenance_records m
    join public.asset_register_items ai
      on ai.id = m.asset_register_item_id
     and ai.user_id = m.user_id
     and (coalesce(m.status, 'upcoming') <> 'upcoming' or coalesce(to_jsonb(ai)->>'lifecycle_state', 'active') = 'active')
    left join public.valuation_runs vr
      on vr.id::text = nullif(to_jsonb(ai)->>'valuation_run_id', '')
    left join public.equipment_models em
      on em.id::text = nullif(to_jsonb(ai)->>'equipment_model_id', '')
    left join public.equipment_families ef
      on ef.id::text = coalesce(
        nullif(to_jsonb(ai)->>'equipment_family_id', ''),
        nullif(to_jsonb(vr)->>'equipment_family_id', ''),
        nullif(to_jsonb(em)->>'equipment_family_id', '')
      )
    left join public.owner_app_users fm
      on fm.id = m.assigned_field_manager_id
    left join public.asset_scan_events se
      on se.id = m.source_scan_event_id
    ${whereClause}
  `;
}

async function optionalCompletedScanHistory(assetIds:string[]):Promise<ScanMaintenanceStatus[]> {
  try {
    return await listCompletedMaintenanceScanEventsForAssets(assetIds);
  } catch (error) {
    // Historical scan rows pre-date the maintenance table and can vary across
    // deployed schemas. They enrich reports, but must never block the current
    // maintenance report from opening.
    console.warn(
      'atASSET completed maintenance scan history could not be loaded.',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

/** The same completed services and scheduled readings used in the maintenance register. */
export async function dealerServiceFacts(owner:string,assets:AssetRegisterItem[]) {
  if(!assets.length)return new Map<string,Record<string,string>>();
  await ensureAssetMaintenanceTables();
  const ids=assets.map(asset=>asset.id);
  const [persisted,events]=await Promise.all([
    getDb().query<MaintenanceRow>(maintenanceSelectSql("where m.user_id=$1 and m.asset_register_item_id=any($2::uuid[]) and m.status in ('done','upcoming')"),[owner,ids]),
    optionalCompletedScanHistory(ids),
  ]);
  const records=mergeCompletedScanHistory(owner,assets.map(mapAssetOption),persisted.rows.map(mapMaintenanceRow),events,{});
  return summariseDealerServices(records);
}

function summariseDealerServices(records:AssetMaintenanceRecord[]) {
  const facts=new Map<string,Record<string,string>>();
  for(const record of records) {
    const values=facts.get(record.assetId) ?? {};
    const metric=record.usageMetric ?? record.assetUsageMetric;
    if(!values['Last completed service'] && assetMaintenanceRecordProcedureKind(record)==='serviced') {
      values['Last completed service']=[formatDateLabel(record.completedAtIso?.slice(0,10)),formatUsage(record.completedUsage,metric)].filter(Boolean).join(' · ') || 'Completed';
    } else if(!values['Next service'] && record.status==='upcoming' && record.maintenanceType==='service' &&
        !/repair/i.test(record.title) && assetMaintenanceProcedureKindFromNote(record.notes)!=='repaired') {
      values['Next service']=[formatDateLabel(record.dueDate),formatUsage(record.dueUsage,metric)].filter(Boolean).join(' or ') || 'Scheduled';
      const days=record.triggerType==='date'||record.dateLeads ? record.daysUntilDue : null;
      const remaining=days ?? record.remainingUsage;
      if(remaining!=null) {
        const magnitude=Math.abs(remaining);
        const distance=days!=null ? magnitude+' day'+(magnitude===1?'':'s')
          : metric==='percentage' ? magnitude+' percentage point'+(magnitude===1?'':'s')
          : magnitude.toLocaleString('en-ZA')+' '+maintenanceUnit(metric, magnitude);
        const reminder=remaining<0 ? 'Service overdue by '+distance
          : remaining===0 ? (days==null?'Service due now':'Service due today') : 'Next service in '+distance;
        values['Service status']=record.computedStatusLabel;
        values['Service reminder']=days==null && record.estimatedUsage!=null ? 'Estimated · '+reminder : reminder;
      }
    }
    facts.set(record.assetId,values);
  }
  return facts;
}

export async function listAssetMaintenanceRecords(userId: string, filters: AssetMaintenanceListFilters = {}): Promise<AssetMaintenanceRecord[]> {
  await ensureAssetMaintenanceTables();

  const values: unknown[] = [userId];
  const filterClause = buildMaintenanceFilterClause(filters, values);
  const result = await getDb().query<MaintenanceRow>(
    `
      ${maintenanceSelectSql(`where ${filterClause}`)}
      order by m.created_at desc, m.id desc
    `,
    values,
  );

  const records = result.rows.map(mapMaintenanceRow);
  return sortMaintenanceRecords(filters.type === 'repair'
    ? records.filter((record) => assetMaintenanceRecordProcedureKind(record) === 'repaired')
    : records);
}

export function assetMaintenanceRecordProcedureKind(record: AssetMaintenanceRecord): AssetMaintenanceProcedureKind | null {
  if (record.problemRepair) return 'repaired';
  if (record.status !== 'done') return null;

  const savedKind = assetMaintenanceProcedureKindFromNote(record.completedNotes)
    ?? assetMaintenanceProcedureKindFromNote(record.notes);
  if (savedKind) return savedKind;

  const title = String(record.title ?? '').trim().toLowerCase();
  if (title.includes('repair')) return 'repaired';
  if (title.includes('check')) return 'checked';
  if (title.includes('service')) return 'serviced';
  return record.maintenanceType === 'checkup' ? 'checked' : 'serviced';
}

export function calculateAssetMaintenanceSummary(records: AssetMaintenanceRecord[]): AssetMaintenanceSummary {
  return {
    totalCount: records.length,
    openCount: records.filter((record) => record.status === 'upcoming').length,
    doneCount: records.filter((record) => record.status === 'done').length,
    dueSoonCount: records.filter((record) => record.computedStatus === 'due_soon').length,
    dueCount: records.filter((record) => record.computedStatus === 'due').length,
    overdueCount: records.filter((record) => record.computedStatus === 'overdue').length,
  };
}

function maintenanceHistoryDateOnly(value: string | null | undefined): string {
  const parsed = value ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : '';
}

function normalizedMaintenanceHistoryText(value: unknown): string {
  return asText(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function scanHistoryMatchesPersistedRecord(
  event: ScanMaintenanceStatus,
  record: AssetMaintenanceRecord,
): boolean {
  if (record.sourceScanEventId && record.sourceScanEventId === event.id) return true;
  if (record.status !== 'done' || record.assetId !== event.assetRegisterItemId) return false;

  const eventType: AssetMaintenanceType = event.kind === 'checked' ? 'checkup' : 'service';
  if (record.maintenanceType !== eventType) return false;

  const eventDate = maintenanceHistoryDateOnly(event.createdAtIso);
  const recordDate = maintenanceHistoryDateOnly(record.completedAtIso || record.updatedAtIso);
  if (!eventDate || eventDate !== recordDate) return false;

  const eventText = normalizedMaintenanceHistoryText(event.sourceNote || event.summary || event.note);
  const recordText = normalizedMaintenanceHistoryText(record.completedNotes || record.notes);
  const sameDetails = Boolean(
    eventText
    && recordText
    && (eventText.includes(recordText) || recordText.includes(eventText)),
  );
  const eventOperator = normalizedMaintenanceHistoryText(event.operatorName);
  const recordOperator = normalizedMaintenanceHistoryText(record.completedBy || record.assignedName);
  const sameOperator = Boolean(eventOperator && recordOperator && eventOperator === recordOperator);

  return sameDetails || sameOperator;
}

function completedScanHistoryRecord(
  userId: string,
  event: ScanMaintenanceStatus,
  asset: AssetMaintenanceAssetOption,
): AssetMaintenanceRecord {
  const maintenanceType: AssetMaintenanceType = event.kind === 'checked' ? 'checkup' : 'service';
  const title = event.kind === 'checked' ? 'Check-up' : event.kind === 'repaired' ? 'Repair' : 'Service';

  return {
    id: `scan-history:${event.id}`,
    userId,
    assetId: asset.id,
    assetTitle: asset.title,
    assetKind: asset.kind,
    assetCategoryLabel: asset.categoryLabel,
    maintenanceIdentity: asset.maintenanceIdentity,
    assetYearModel: asset.yearModel,
    assetUsageReading: asset.usageReading,
    assetUsageMetric: asset.usageMetric,
    assetCondition: asset.condition,
    assetValue: asset.value,
    assetMeta: asset.meta,
    maintenanceType,
    triggerType: 'date',
    status: 'done',
    computedStatus: 'done',
    computedStatusLabel: 'Done',
    title,
    notes: '',
    assignedFieldManagerId: null,
    assignedName: event.operatorName,
    dueDate: null,
    dueUsage: null,
    usageMetric: null,
    currentUsage: null,
    remainingUsage: null,
    daysUntilDue: null,
    alertBeforeValue: null,
    alertBeforeUnit: null,
    recurringEnabled: false,
    recurringIntervalValue: null,
    recurringIntervalUnit: null,
    generatedFromMaintenanceId: null,
    sourceScanEventId: event.id,
    capturedViaScan: true,
    completedAtIso: event.createdAtIso,
    completedUsage: event.usageReading,
    completedNotes: event.sourceNote || event.summary || event.note,
    maintenanceWork: event.maintenanceWork || null,
    completedBy: event.operatorName,
    sourcePhotoUrls: event.photoUrls,
    sourceLatitude: event.latitude,
    sourceLongitude: event.longitude,
    sourceLocationText: event.locationText,
    alertNotedAtIso: event.notedAtIso,
    createdAtIso: event.createdAtIso,
    updatedAtIso: event.createdAtIso,
  };
}

function mergeCompletedScanHistory(
  userId: string,
  assets: AssetMaintenanceAssetOption[],
  records: AssetMaintenanceRecord[],
  events: ScanMaintenanceStatus[],
  filters: AssetMaintenanceListFilters,
): AssetMaintenanceRecord[] {
  if (filters.status === 'upcoming') return records;
  if (filters.assignedTo && filters.assignedTo !== 'all') return records;

  const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
  const merged = [...records];

  for (const event of events) {
    const asset = assetsById.get(event.assetRegisterItemId);
    if (!asset) continue;
    if (filters.assetId && asset.id !== filters.assetId) continue;

    const eventType: AssetMaintenanceType = event.kind === 'checked' ? 'checkup' : 'service';
    if (filters.type === 'repair') {
      if (event.kind !== 'repaired') continue;
    } else if (filters.type && filters.type !== 'all' && filters.type !== eventType) continue;
    if (merged.some((record) => scanHistoryMatchesPersistedRecord(event, record))) continue;

    merged.push(completedScanHistoryRecord(userId, event, asset));
  }

  return sortMaintenanceRecords(merged);
}

// Hide only from the owner's workspace. Reports and shared service history keep completed work.
export function visibleMaintenanceRecords(history: AssetMaintenanceRecord[], filters: AssetMaintenanceListFilters, options: AssetMaintenanceDataOptions) {
  return options.ownerRouting && !filters.includeCancelled
    ? history.filter(record => !record.hiddenFromMaintenance) : history;
}

export async function listAssetMaintenanceData(
  userId: string,
  filters: AssetMaintenanceListFilters = {},
  options: AssetMaintenanceDataOptions = {},
): Promise<AssetMaintenanceListResult> {
  const [assets, fieldManagers, persistedRecords] = await Promise.all([
    listAssetMaintenanceAssets(userId,filters.assetId),
    listAssetMaintenanceFieldManagers(userId),
    listAssetMaintenanceRecords(userId, filters),
  ]);

  // Only owner responses include private reminder addresses. Shared reports use the public record.
  if (options.ownerRouting) {
    // The picker must also see schedules hidden by the current list filters.
    const openTypes = new Map<string, Set<AssetMaintenanceType>>();
    const filtered = filters.assetId || filters.status === 'done' || (filters.type && filters.type !== 'all')
      || (filters.assignedTo && filters.assignedTo !== 'all') || filters.reminderViewer;
    const open = filtered
      ? (await getDb().query<{assetId:string; maintenanceType:string}>(`
          SELECT asset_register_item_id AS "assetId", maintenance_type AS "maintenanceType"
          FROM public.asset_maintenance_records
          WHERE user_id=$1 AND coalesce(status,'upcoming')='upcoming' AND linked_problem_id IS NULL AND NOT is_repair
        `, [userId])).rows
      : persistedRecords.filter(record => record.status === 'upcoming' && !record.problemRepair);
    for (const record of open) {
      const types = openTypes.get(record.assetId) ?? new Set<AssetMaintenanceType>();
      types.add(normalizeMaintenanceType(record.maintenanceType));
      openTypes.set(record.assetId, types);
    }
    for (const asset of assets) asset.scheduledTypes = Array.from(openTypes.get(asset.id) ?? []);
    const {maintenanceMembers}=await import('./maintenance-members');
    const {teamCanAccessAsset}=await import('./team-access-policy');
    const members=await maintenanceMembers(userId);
    for (const grant of members) {
      const option={id:'team:'+grant.id,displayName:grant.displayName || grant.username || grant.email,
        username:grant.username||'',isActive:true,assetIds:assets.filter(a=>teamCanAccessAsset(grant,a)).map(a=>a.id)};
      fieldManagers.push(option);
    }
  }
  if (options.ownerRouting && persistedRecords.length) {
    const { maintenanceSchedulers } = await import('./maintenance-schedulers');
    const { ensureMaintenanceReminders } = await import('./maintenance-reminders');
    const { ensureDealerMaintenanceTrackerTables } = await import('./dealer-maintenance-tracker');
    await Promise.all([ensureMaintenanceReminders(), ensureDealerMaintenanceTrackerTables()]);
    const { loadMeasuredUsage } = await import('./measured-usage');
    const needsEstimate = new Set(persistedRecords.filter(r=>r.status==='upcoming' && r.triggerType==='usage' &&
      !r.estimatedDueDate && (r.computedStatus==='upcoming'||r.computedStatus==='due_soon')).map(r=>r.assetId));
    const {readForecasts}=await import('./usage-forecast-store');
    const {forecast}=await import('./usage-forecast');
    const [plans,rates, result, schedulers] = await Promise.all([
      readForecasts(getDb(),userId,Array.from(needsEstimate)),
      loadMeasuredUsage(getDb(),userId,assets.filter(a=>needsEstimate.has(a.id)),true),
      getDb().query('SELECT record_id AS id, member_id, job_brief, workshop_job, job_version, routing AS schedule_routing FROM maintenance_schedule_routes WHERE owner_id=$1 AND record_id=ANY($2::uuid[])', [userId, persistedRecords.map(r => r.id)]),
      maintenanceSchedulers(getDb(), userId, persistedRecords.filter(r => r.status === 'upcoming').map(r => r.id)),
    ]);
    const routes = new Map(result.rows.map(row => [row.id, row]));
    for (const record of persistedRecords) {
      const plan=plans.get(record.assetId)?.plan;
      // An undated percentage starts from the day the owner set the rate.
      const rate=rates.get(record.assetId) ?? (record.usageMetric==='percentage' && plan?.metric==='percentage' &&
        plan.start && record.currentUsage!=null ? {metric:'percentage',date:plan.start,value:record.currentUsage,
          days:0,count:1,daily:0,monthly:0,annual:0} : undefined);
      const allowForecast=plans.get(record.assetId)?.maintenance!==false;
      if (allowForecast && rate && record.status==='upcoming' && record.triggerType==='usage' && !record.estimatedDueDate &&
          rate.metric===record.usageMetric && (record.computedStatus==='upcoming'||record.computedStatus==='due_soon')) {
        const prediction=forecast(rate,plans.get(record.assetId)?.plan,record.currentUsage,record.dueUsage,record.calendarLimit ? record.dueDate : null);
        record.measuredDueDate=prediction?.date;
        record.seasonalBasis=prediction?.seasons;
        const approved=plans.get(record.assetId)?.accepted;
        record.forecastNote=prediction?.note;
        if(prediction?.date && approved?.metric===rate.metric && Math.abs(rate.daily-approved.daily)>approved.daily*.3) {
          record.usageChanged=true;
          record.forecastNote+=' · Usage changed by over 30%. Review average usage.';
        }
      }
      record.scheduledByBusiness = schedulers.get(record.id);
      const row=routes.get(record.id);
      if (!row) continue;
      const routing=row.schedule_routing as ScheduleRouting;
      record.brief=row.job_brief??undefined;
      if(routing.manager==='dealer')record.job={status:'Scheduled',...row.workshop_job,version:row.job_version};
      if(row.schedule_routing.dealerManaged){
        // Only the scheduling business can see its internal reminder address.
        Object.assign(record,{routing:{manager:'dealer',dealerId:routing.dealerId,email:'off',address:''}});
        continue;
      }
      Object.assign(record,{routing:routing.email==='owner' && (row.member_id || routing.manager!=='team')
        ? {...routing,email:'off'} : routing});
      if (row.member_id && !record.assignedFieldManagerId) record.assignedFieldManagerId='team:'+row.member_id;
    }
  }
  const permittedAssetIds = new Set(assets.map((asset) => asset.id));
  const requestedHistoryAssetIds = options.completedScanHistoryAssetIds
    ?? (filters.assetId ? [filters.assetId] : assets.map((asset) => asset.id));
  const relevantAssetIds = Array.from(
    new Set(requestedHistoryAssetIds.filter((assetId) => permittedAssetIds.has(assetId))),
  );
  let completedScanHistory: ScanMaintenanceStatus[] = [];

  if (options.includeCompletedScanHistory && filters.status !== 'upcoming') {
    completedScanHistory = await optionalCompletedScanHistory(relevantAssetIds);
  }

  const history = options.includeCompletedScanHistory
    ? mergeCompletedScanHistory(userId, assets, persistedRecords, completedScanHistory, filters)
    : persistedRecords;
  const records = visibleMaintenanceRecords(history, filters, options);

  return {
    assets,
    fieldManagers,
    records,
    summary: calculateAssetMaintenanceSummary(records),
  };
}

async function getAssetMaintenanceRecordByIdWithClient(
  client: MaintenanceQueryClient,
  userId: string,
  maintenanceId: string,
  lockRecord = false,
): Promise<AssetMaintenanceRecord | null> {
  if (!isAssetMaintenanceRecordId(maintenanceId)) {
    return null;
  }

  const result = await client.query<MaintenanceRow>(
    `
      ${maintenanceSelectSql(`where m.user_id = $1 and m.id = $2::uuid`)}
      limit 1
      ${lockRecord ? 'for update of m' : ''}
    `,
    [userId, maintenanceId],
  );

  return result.rows[0] ? mapMaintenanceRow(result.rows[0]) : null;
}

export async function getAssetMaintenanceRecordById(userId: string, maintenanceId: string): Promise<AssetMaintenanceRecord | null> {
  await ensureAssetMaintenanceTables();
  return getAssetMaintenanceRecordByIdWithClient(getDb(), userId, maintenanceId);
}

async function getAssetMaintenanceRecordBySourceScanEventIdWithClient(
  client: MaintenanceQueryClient,
  userId: string,
  sourceScanEventId: string,
): Promise<AssetMaintenanceRecord | null> {
  if (!isAssetMaintenanceRecordId(sourceScanEventId)) return null;

  const result = await client.query<MaintenanceRow>(
    `
      ${maintenanceSelectSql(`where m.user_id = $1 and m.source_scan_event_id = $2::uuid`)}
      limit 1
    `,
    [userId, sourceScanEventId],
  );

  return result.rows[0] ? mapMaintenanceRow(result.rows[0]) : null;
}

export async function getAssetMaintenanceRecordBySourceScanEventId(
  userId: string,
  sourceScanEventId: string,
): Promise<AssetMaintenanceRecord | null> {
  await ensureAssetMaintenanceTables();
  return getAssetMaintenanceRecordBySourceScanEventIdWithClient(
    getDb(),
    userId,
    asText(sourceScanEventId),
  );
}

export async function getAssignedFieldManagerMaintenanceRecord(input: {
  ownerUserId: string;
  managerId: string;
  assetId: string;
  maintenanceId: string;
  allowDone?: boolean;
}): Promise<AssetMaintenanceRecord | null> {
  const ownerUserId = asText(input.ownerUserId);
  const managerId = asText(input.managerId);
  const assetId = asText(input.assetId);
  const maintenanceId = asText(input.maintenanceId);

  if (
    !ownerUserId
    || !isAssetMaintenanceRecordId(managerId)
    || !isAssetMaintenanceRecordId(assetId)
    || !isAssetMaintenanceRecordId(maintenanceId)
  ) {
    return null;
  }

  const record = await getAssetMaintenanceRecordById(ownerUserId, maintenanceId);

  if (
    !record
    || record.userId !== ownerUserId
    || record.assetId !== assetId
    || record.assignedFieldManagerId !== managerId
    || record.status === 'cancelled'
    || (!input.allowDone && record.status !== 'upcoming')
  ) {
    return null;
  }

  return record;
}

async function verifyAssetBelongsToUser(userId: string, assetId: string): Promise<AssetRegisterItem> {
  const asset = await getAssetRegisterItemById(userId, assetId);

  if (!asset) {
    throw new Error('ASSET_NOT_FOUND');
  }

  return asset;
}

/** Service evidence supersedes estimates, never a newer confirmed meter or another usage unit. */
async function confirmMaintenanceMeterReading(client: PoolClient,userId:string,assetId:string,actual:number|null,date:string,metric:string) {
  if (actual === null || date !== todayJohannesburgDateOnly() || !['hours','km','percentage'].includes(metric)) return;
  const live = (await client.query(`SELECT hours,kind,specs_json,to_jsonb(ai)->>'life_worked_percent' AS wear FROM public.asset_register_items ai WHERE id=$1 AND user_id=$2 FOR UPDATE`,[assetId,userId])).rows[0];
  if (!live || resolveAssetUsage({hours:live.hours,kind:live.kind,specsJson:live.specs_json,lifeWorkedPercent:live.wear}).metric !== metric) return;
  const confirmed = confirmedAssetUsage({hours:live.hours,kind:live.kind,specsJson:live.specs_json,lifeWorkedPercent:live.wear});
  if (confirmed !== null && actual < confirmed) throw Error('COMPLETION_USAGE_LOWER_THAN_CURRENT');
  await client.query("SELECT set_config('aim4price.confirm_usage','on',true)");
  if(metric==='percentage'){
    await client.query(`UPDATE public.asset_register_items SET life_worked_percent=$3,life_remaining_percent=100-$3::numeric,
      specs_json=coalesce(specs_json,'{}'::jsonb)||jsonb_build_object('lifeWorkedPercent',$3::numeric,'life_worked_percent',$3::numeric),
      updated_at=now() WHERE id=$1 AND user_id=$2`,[assetId,userId,actual]);
    return;
  }
  await client.query('UPDATE public.asset_register_items SET hours=$3,updated_at=now() WHERE id=$1 AND user_id=$2',[assetId,userId,actual]);
}

// One resolvable problem per finding. Run only on first completion, inside the
// same transaction. A QR event already carries its own Notes/Problems entry.
async function recordCheckupFindings(client:PoolClient, record:AssetMaintenanceRecord) {
  if (record.maintenanceType !== 'checkup') return;
  const problems = record.maintenanceWork?.flatMap(work => work.items.filter(item =>
    item.action === 'checked' && item.result === 'problem' && item.problem)) ?? [];
  if (!problems.length) return;
  if (record.sourceScanEventId) {
    const existing = await client.query("SELECT id FROM public.asset_scan_events WHERE id=$1::uuid AND asset_id=$2::uuid AND note ILIKE '%Notes/Problems:%'", [record.sourceScanEventId, record.assetId]);
    if (existing.rows.length) return;
  }
  for (const item of problems) {
    const photos = item.photos ?? [];
    for (const url of photos) {
      const id = url.split('/').pop()!;
      const upload = await client.query(id.startsWith('bkt-')
        ? "SELECT 1 FROM public.asset_register_bucket_uploads WHERE id=$1 AND user_id=$2 AND upload_category='photo' AND storage_state='ready'"
        : "SELECT 1 FROM public.asset_register_uploads WHERE id::text=$1 AND user_id=$2 AND upload_category='photo'",
        [id, record.userId]);
      if (!upload.rows.length) throw Error('This photo is unavailable. Please attach it again.');
    }
    const finding = await client.query(`INSERT INTO public.asset_scan_events
      (id, asset_id, actor_type, operator_name, note, photo_urls, created_at)
      VALUES (gen_random_uuid(),$1::uuid,'owner_session',$2,$3,$4::jsonb,now()) RETURNING id`,
      [record.assetId, record.completedBy, 'Notes/Problems: Checkup — ' + item.label + ' — ' + item.problem, JSON.stringify(photos)]);
    (record.newFindings ??= []).push({id:finding.rows[0].id, label:item.label});
  }
}

export async function recordStandaloneAssetMaintenanceCompletion(
  userId: string,
  input: AssetMaintenanceStandaloneCompletionInput,
  options: AssetMaintenanceCompletionOptions = {},
): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();

  const assetId = asText(input.assetId);
  const sourceScanEventId = asText(input.sourceScanEventId);
  if (!assetId) throw new Error('ASSET_NOT_FOUND');
  if (!isAssetMaintenanceRecordId(sourceScanEventId)) {
    throw new Error('MAINTENANCE_SOURCE_EVENT_REQUIRED');
  }

  const asset = await verifyAssetBelongsToUser(userId, assetId);
  const maintenanceType = normalizeMaintenanceType(input.maintenanceType);
  const maintenanceWork = validateMaintenanceWork(input.maintenanceWork);
  const completedNotes = asLongText(input.completedNotes);
  const completedBy = asText(input.completedBy);
  const procedureKind = assetMaintenanceProcedureKindFromNote(completedNotes);

  if (
    !options.allowUnknownDetails
    && !assetMaintenanceProcedureMatchesType(maintenanceType, procedureKind)
  ) {
    throw new Error('COMPLETION_DETAILS_REQUIRED');
  }
  if (!completedBy) throw new Error('COMPLETION_PERFORMER_REQUIRED');
  if (
    !options.allowUnknownDetails
    && maintenanceType === 'service'
    && (!/^Company:\s*\S/im.test(completedNotes) || !/^Mechanic:\s*\S/im.test(completedNotes))
  ) {
    throw new Error('COMPLETION_SERVICE_PROVIDER_REQUIRED');
  }

  const requestedCompletedAt = asText(input.completedAt);
  const parsedCompletedAt = requestedCompletedAt ? new Date(requestedCompletedAt) : new Date();
  if (Number.isNaN(parsedCompletedAt.getTime())) {
    throw new Error('COMPLETION_DATE_INVALID');
  }
  const completedAtIso = parsedCompletedAt.toISOString();
  const usageMetric = assetUsageMetric(asset);
  const completedUsage = asNumber(input.completedUsage);
  if (input.completedUsage != null && input.completedUsage !== '' && (completedUsage === null || completedUsage < 0 ||
      (usageMetric === 'percentage' && completedUsage > 100))) throw Error('COMPLETION_USAGE_REQUIRED');
  const triggerType: AssetMaintenanceTriggerType =
    completedUsage === null ? 'date' : 'usage';
  const title = procedureKind === 'repaired'
    ? 'Repair'
    : maintenanceType === 'checkup'
      ? 'Check-up'
      : 'Service';

  const client = await getDb().connect();

  try {
    await client.query('begin');
    await options.before?.(client);
    const {checkCostDate}=await import('./financial-asset-history');
    await checkCostDate(client,userId,assetId,completionDateOnly(completedAtIso));

    const existing = await getAssetMaintenanceRecordBySourceScanEventIdWithClient(
      client,
      userId,
      sourceScanEventId,
    );
    if (existing) {
      await client.query('commit');
      return existing;
    }

    const result = await client.query<{ id: string }>(
      `
        insert into public.asset_maintenance_records (
          user_id,
          asset_register_item_id,
          maintenance_type,
          trigger_type,
          status,
          title,
          due_date,
          due_usage,
          usage_metric,
          recurring_enabled,
          source_scan_event_id,
          completed_at,
          completed_usage,
          completed_notes,
          maintenance_work,
          completed_by,
          alert_noted_at,
          created_at,
          updated_at
        )
        values (
          $1,
          $2::uuid,
          $3,
          $4,
          'done',
          $5,
          $6::date,
          $7,
          $8,
          false,
          $9::uuid,
          $10::timestamptz,
          $7,
          $11,
          $13::jsonb,
          $12,
          now(),
          $10::timestamptz,
          now()
        )
        on conflict do nothing
        returning id::text as id
      `,
      [
        userId,
        assetId,
        maintenanceType,
        triggerType,
        title,
        triggerType === 'date' ? completedAtIso.slice(0, 10) : null,
        completedUsage,
        triggerType === 'usage' ? usageMetric : null,
        sourceScanEventId,
        completedAtIso,
        completedNotes,
        completedBy,
        JSON.stringify(maintenanceWork),
      ],
    );

    if (result.rows[0]?.id) await confirmMaintenanceMeterReading(client,userId,assetId,completedUsage,toDateOnly(input.completedAt) || todayJohannesburgDateOnly(),usageMetric);

    const record = result.rows[0]?.id
      ? await getAssetMaintenanceRecordByIdWithClient(
          client,
          userId,
          result.rows[0].id,
        )
      : await getAssetMaintenanceRecordBySourceScanEventIdWithClient(
          client,
          userId,
          sourceScanEventId,
        );

    if (!record || record.status !== 'done') {
      throw new Error('MAINTENANCE_NOT_FOUND');
    }

    if (result.rows[0]?.id) await recordCheckupFindings(client,record);
    await options.after?.(client,record);
    await client.query('commit');
    return record;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

async function resolveAssignedManager(userId: string, managerIdInput: unknown, assignedNameInput: unknown): Promise<{ id: string | null; name: string }> {
  const managerId = asText(managerIdInput);

  if (!managerId || managerId === 'all' || managerId === 'unassigned') {
    return { id: null, name: asText(assignedNameInput) };
  }

  const managers = await listAssetMaintenanceFieldManagers(userId);
  const manager = managers.find((entry) => entry.id === managerId);

  if (!manager) {
    throw new Error('FIELD_MANAGER_NOT_FOUND');
  }

  return { id: manager.id, name: manager.displayName };
}

function normalizeDraftForSave(userId: string, input: AssetMaintenanceDraftInput, asset: AssetRegisterItem, existing?: AssetMaintenanceRecord) {
  const triggerType = normalizeTriggerType(input.triggerType ?? existing?.triggerType ?? 'date');
  const maintenanceType = normalizeMaintenanceType(input.maintenanceType ?? existing?.maintenanceType ?? 'service');
  const assetMetric = assetUsageMetric(asset);
  const usageMetric = triggerType === 'usage' ? normalizeUsageMetric(input.usageMetric ?? existing?.usageMetric ?? assetMetric, assetMetric) : null;
  const limit = input.calendarLimit === undefined ? existing?.calendarLimit : input.calendarLimit;
  const targetDate = input.dueDate ?? existing?.dueDate;
  const dueDate = triggerType === 'date' || limit ? toDateOnly(targetDate) : null;
  const dueUsage = triggerType === 'usage' ? nonNegativeNumber(input.dueUsage ?? existing?.dueUsage) : null;
  const defaultAlert = defaultAlertBefore(triggerType === 'date' ? 'date' : usageMetric ?? assetMetric);
  const alertBeforeValue = nonNegativeNumber(input.alertBeforeValue ?? existing?.alertBeforeValue ?? defaultAlert.value);
  const alertBeforeUnit = normalizeIntervalUnit(input.alertBeforeUnit ?? existing?.alertBeforeUnit ?? defaultAlert.unit, defaultAlert.unit);
  const recurringEnabled = normalizeBoolean(input.recurringEnabled ?? existing?.recurringEnabled ?? false);
  const recurringFallbackUnit = triggerType === 'date' ? 'months' : usageMetric ?? assetMetric;
  const recurringIntervalValue = recurringEnabled ? positiveNumber(input.recurringIntervalValue ?? existing?.recurringIntervalValue) : null;
  const recurringIntervalUnit = recurringEnabled ? normalizeIntervalUnit(input.recurringIntervalUnit ?? existing?.recurringIntervalUnit ?? recurringFallbackUnit, recurringFallbackUnit) : null;

  if (triggerType === 'date' && !dueDate) {
    throw new Error('DUE_DATE_REQUIRED');
  }

  if (triggerType === 'usage' && (dueUsage === null || (usageMetric === 'percentage' && dueUsage > 100))) {
    throw new Error('DUE_USAGE_REQUIRED');
  }

  if (recurringEnabled && (recurringIntervalValue === null ||
      (triggerType === 'date' && (!Number.isInteger(recurringIntervalValue) ||
        !['days', 'weeks', 'months'].includes(recurringIntervalUnit ?? '') ||
        recurringIntervalValue > (recurringIntervalUnit === 'months' ? 1200 : 36500))) ||
      (usageMetric === 'percentage' && recurringIntervalValue > 100))) {
    throw new Error('RECURRING_INTERVAL_REQUIRED');
  }

  return {
    userId,
    assetId: asset.id,
    maintenanceType,
    triggerType,
    calendarLimit: triggerType==='usage' ? calendarLimitFor(limit,targetDate,recurringEnabled) : null,
    title: asText(input.title ?? existing?.title).slice(0, 180),
    notes: asLongText(input.notes ?? existing?.notes),
    dueDate,
    dueUsage,
    usageMetric,
    alertBeforeValue,
    alertBeforeUnit,
    recurringEnabled,
    recurringIntervalValue,
    recurringIntervalUnit,
  };
}

export async function saveScheduleRouting(db: import('pg').PoolClient, record: Pick<AssetMaintenanceRecord,"id"|"assetId"|"userId">, routing: ScheduleRouting, memberId: string|null, notify=true) {
  // The caller holds the schedule lock. Preserve pending mail on ordinary edits.
  const previous = (await db.query(`SELECT
      asset_id IS DISTINCT FROM $2 OR member_id IS DISTINCT FROM $3
      OR routing IS DISTINCT FROM $4::jsonb AS changed
    FROM maintenance_schedule_routes WHERE record_id=$1 FOR UPDATE`,
    [record.id,record.assetId,memberId,routing])).rows[0];
  const reassigned = previous?.changed === true;
  if (reassigned) await db.query('UPDATE maintenance_schedule_routes SET workshop_job=null,job_version=gen_random_uuid(),job_brief=null WHERE record_id=$1',[record.id]);
  if (reassigned) await db.query('DELETE FROM maintenance_assignment_emails WHERE record_id=$1',[record.id]);
  await db.query(`INSERT INTO maintenance_schedule_routes AS previous(record_id,owner_id,asset_id,routing,member_id)
    VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT(record_id) DO UPDATE SET routing=excluded.routing, asset_id=excluded.asset_id,
    member_id=excluded.member_id, assigned_at=CASE WHEN previous.member_id IS DISTINCT FROM excluded.member_id
      OR previous.routing->>'dealerStaffId' IS DISTINCT FROM excluded.routing->>'dealerStaffId'
      OR previous.routing->>'dealerId' IS DISTINCT FROM excluded.routing->>'dealerId'
    THEN now() ELSE previous.assigned_at END`, [record.id,record.userId,record.assetId,routing,memberId]);
  if (notify && (!previous || reassigned) && (routing.email==='custom'||routing.email==='dealer')) {
    await db.query('INSERT INTO maintenance_assignment_emails(record_id) VALUES($1) ON CONFLICT DO NOTHING',[record.id]);
  }
}

async function scheduleAssignment(db: import('pg').PoolClient, userId: string, assetId: string, input: AssetMaintenanceDraftInput, routing: ScheduleRouting) {
  if (routing.manager === 'workshop') return { id: null, name: 'External workshop' };
  if (routing.manager === 'dealer') {
    const access = await db.query(`SELECT coalesce(nullif(p.business_name,''),nullif(p.display_name,''),u.name) AS name
      FROM dealer_maintenance_access a JOIN "user" u ON u.id=a.dealer_user_id
      LEFT JOIN account_profiles p ON p.user_id=a.dealer_user_id
      WHERE a.owner_user_id=$1 AND a.asset_register_item_id=$2::uuid AND a.dealer_user_id=$3
      AND a.is_active AND (a.can_view_maintenance_reports OR a.can_create_maintenance_schedules) FOR SHARE OF a`, [userId,assetId,routing.dealerId]);
    if (!access.rows.length) throw new Error('Share maintenance access with this dealer or supplier first.');
    return { id: null, name: access.rows[0].name || 'Dealer or supplier' };
  }
  if (typeof input.assignedFieldManagerId==='string' && input.assignedFieldManagerId.startsWith('team:')) {
    const {checkMaintenanceMember}=await import('./maintenance-members');
    const asset=await verifyAssetBelongsToUser(userId,assetId);
    const grant=await checkMaintenanceMember(userId,input.assignedFieldManagerId.slice(5),asset,db);
    return {id:null,memberId:grant.id,name:grant.displayName||grant.username||grant.email};
  }
  if (!input.assignedFieldManagerId) return { id: null, name: 'Owner' };
  const manager = (await listAssetMaintenanceFieldManagers(userId)).find(m => m.id === input.assignedFieldManagerId && m.isActive);
  if (!manager) throw new Error('Choose an active team member.');
  return { id: manager.id, name: manager.displayName };
}

// The dealer scheduler takes the same asset lock before checking for open work.
async function reserveSchedule(db:MaintenanceQueryClient,userId:string,assetId:string,type:string,except?:string) {
  const lock=await db.query("SELECT id FROM public.asset_register_items WHERE user_id=$1 AND id=$2::uuid AND coalesce(to_jsonb(asset_register_items)->>'lifecycle_state','active')='active' FOR UPDATE",[userId,assetId]);
  if (!lock.rows.length) throw Error('ASSET_NOT_FOUND');
  const open=await db.query(`SELECT id FROM public.asset_maintenance_records WHERE user_id=$1 AND asset_register_item_id=$2::uuid
    AND maintenance_type=$3 AND status='upcoming' AND linked_problem_id IS NULL AND NOT is_repair AND ($4::uuid IS NULL OR id<>$4::uuid) LIMIT 1`,[userId,assetId,type,except??null]);
  if (open.rows.length) throw Error('This asset already has an open '+type+'. Edit or complete it before scheduling another.');
}

export async function createAssetMaintenanceRecord(userId: string, input: AssetMaintenanceDraftInput, guard: AssetMaintenanceCompletionOptions = {}): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();
  if (guard.ownerRouting && input.temporaryPin) await (await import('./scoped-pins')).ensureJobPins();

  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    await guard.before?.(db);
  const assetId = asText(input.assetId);
  if (!assetId) throw new Error('ASSET_NOT_FOUND');

  const asset = await verifyAssetBelongsToUser(userId, assetId);
  const routing = guard.ownerRouting && input.routing !== undefined ? parseScheduleRouting(input.routing) : null;
  const assigned = routing ? await scheduleAssignment(db, userId, assetId, input, routing)
    : await resolveAssignedManager(userId, input.assignedFieldManagerId, input.assignedName);
  const draft = normalizeDraftForSave(userId, input, asset);
  const problemId = asText(input.problemId);
  const oneOffRepair = input.oneOffRepair === true;
  if (problemId || oneOffRepair) {
    if ((problemId && !guard.ownerRouting) || draft.maintenanceType !== 'service' || draft.triggerType !== 'date' || draft.recurringEnabled)
      throw Error('Select a one-off repair date.');
    const { reserveProblemRepair } = await import('./maintenance-links');
    if (problemId) await reserveProblemRepair(db,userId,assetId,problemId);
    draft.title = 'Repair';
  } else await reserveSchedule(db,userId,assetId,draft.maintenanceType);
  const result = await db.query<{ id: string }>(
    `
      insert into public.asset_maintenance_records (
        user_id,
        asset_register_item_id,
        maintenance_type,
        trigger_type,
        status,
        title,
        notes,
        assigned_field_manager_id,
        assigned_name,
        due_date,
        due_usage,
        usage_metric,
        alert_before_value,
        alert_before_unit,
        recurring_enabled,
        recurring_interval_value,
        recurring_interval_unit, calendar_limit, linked_problem_id, is_repair,
        created_at,
        updated_at
      )
      values (
        $1,
        $2::uuid,
        $3,
        $4,
        'upcoming',
        $5,
        $6,
        $7::uuid,
        $8,
        $9::date,
        $10,
        $11,
        $12,
        $13,
        $14,
        $15,
        $16, $17::jsonb, $18, $19,
        now(),
        now()
      )
      returning id::text as id
    `,
    [
      userId,
      draft.assetId,
      draft.maintenanceType,
      draft.triggerType,
      draft.title,
      draft.notes,
      assigned.id,
      assigned.name,
      draft.dueDate,
      draft.dueUsage,
      draft.usageMetric,
      draft.alertBeforeValue,
      draft.alertBeforeUnit,
      draft.recurringEnabled,
      draft.recurringIntervalValue,
      draft.recurringIntervalUnit,
      draft.calendarLimit,
      problemId || null,
      oneOffRepair,
    ],
  );

  const created = await getAssetMaintenanceRecordByIdWithClient(db, userId, result.rows[0]?.id ?? '');
  if (!created) throw new Error('MAINTENANCE_NOT_FOUND');
  if (routing) await saveScheduleRouting(db, created, routing, 'memberId' in assigned ? String(assigned.memberId) : assigned.id,true);
  else if (!guard.ownerRouting) {
    // Staff can choose the owner mailbox or switch reminders off, never set another recipient.
    await saveScheduleRouting(db,created,parseScheduleRouting({manager:'team',email:input.emailOwner===false?'off':'owner'}),null,false);
  }
  if (guard.ownerRouting && routing && input.temporaryPin) {
    await (await import('./scoped-pins')).setJobPin(db,userId,created.id,input.temporaryPin);
  }
  if(guard.ownerRouting && input.brief!==undefined){
    const {jobBrief}=await import('./workshop-job');
    await db.query('UPDATE maintenance_schedule_routes SET job_brief=$2 WHERE record_id=$1 AND owner_id=$3',[created.id,jobBrief(input.brief),userId]);
  }
  await guard.after?.(db, created);
  await db.query('COMMIT');
  return created;
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}

export async function updateAssetMaintenanceRecord(userId: string, maintenanceId: string, input: AssetMaintenanceDraftInput, guard: AssetMaintenanceCompletionOptions = {}): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();

  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    await guard.before?.(db);
  // Lock the asset before the job, in the same order as completion.
  const scheduled = await getAssetMaintenanceRecordByIdWithClient(db,userId,maintenanceId);
  if (!scheduled) throw Error('MAINTENANCE_NOT_FOUND');
  if (input.review !== undefined) {
    // Serialize with meter updates and completion. Never accept a new target from the client.
    const locked = await db.query(`SELECT id FROM public.asset_register_items a WHERE user_id=$1 AND id=$2
      AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' FOR UPDATE`, [userId, scheduled.assetId]);
    if (!locked.rowCount || input.assetId !== scheduled.assetId) throw Error('MAINTENANCE_NOT_FOUND');
    const current = await getAssetMaintenanceRecordByIdWithClient(db,userId,maintenanceId,true);
    let plan = current && scheduleReview(current,todayJohannesburgDateOnly(),!!current.generatedFromMaintenanceId);
    const expected = input.review;
    if (!current || current.assetId !== scheduled.assetId || !plan || !isRecord(expected) ||
        expected.updatedAtIso !== current.updatedAtIso || input.maintenanceType !== current.maintenanceType ||
        Object.entries(plan).some(([key,value]) => expected[key] !== value)) {
      throw Error('The schedule or reading changed. Refresh and review it again.');
    }
    let interval = current.recurringIntervalValue;
    let limit = current.calendarLimit;
    if (expected.restart !== undefined) {
      const restart = expected.restart;
      if (!isRecord(restart) || typeof restart.value !== 'number' ||
          (limit && typeof restart.months !== 'number')) throw Error('Enter a valid repeat interval.');
      const months = typeof restart.months === 'number' ? restart.months : undefined;
      const targets = restartTargets(current, plan, {value:restart.value,months});
      if (!targets) throw Error('Check the interval and meter limit.');
      interval = restart.value;
      if (limit) limit = {...limit,months:months!};
      plan = {...plan,...targets};
    }
    if (plan.nextUsage != null && (plan.nextUsage >= 1e12 || (plan.metric === 'percentage' && plan.nextUsage > 100)))
      throw Error('The next reading exceeds the meter limit. Edit the schedule instead.');
    await db.query(`UPDATE public.asset_maintenance_records SET due_date=$3::date, due_usage=$4,
      schedule_reviews=coalesce(schedule_reviews,'[]'::jsonb) || $5::jsonb,
      recurring_interval_value=$6, calendar_limit=$7::jsonb,
      reminder_revision=clock_timestamp(), alert_noted_at=null, updated_at=clock_timestamp()
      WHERE user_id=$1 AND id=$2::uuid AND status='upcoming'`,
      [userId, maintenanceId, plan.nextDate, plan.nextUsage, JSON.stringify([{...plan,previousInterval:current.recurringIntervalValue,interval}]),interval,limit ?? null]);
    const reviewed = await getAssetMaintenanceRecordByIdWithClient(db,userId,maintenanceId);
    if (!reviewed) throw Error('MAINTENANCE_NOT_FOUND');
    await guard.after?.(db, reviewed);
    await db.query('COMMIT');
    return reviewed;
  }
  const targetAsset=asText(input.assetId)||scheduled.assetId;
  const targetType=normalizeMaintenanceType(input.maintenanceType??scheduled.maintenanceType);
  if (targetAsset!==scheduled.assetId || targetType!==scheduled.maintenanceType)
    await reserveSchedule(db,userId,targetAsset,targetType,maintenanceId);
  const existing = await getAssetMaintenanceRecordByIdWithClient(db, userId, maintenanceId, true);
  if (existing && (scheduled.assetId!==existing.assetId || scheduled.maintenanceType!==existing.maintenanceType)) throw Error('The schedule changed. Reload before editing.');
  if (!existing || existing.status === 'cancelled') throw new Error('MAINTENANCE_NOT_FOUND');
  if (existing.status !== 'upcoming') throw new Error('Only upcoming schedules can be edited.');
  if (guard.before && (asText(input.assetId) !== existing.assetId || (input.assignedFieldManagerId ?? existing.assignedFieldManagerId) !== existing.assignedFieldManagerId || (input.assignedName ?? existing.assignedName) !== existing.assignedName)) throw new Error('The schedule changed. Reload before editing.');

  const assetId = asText(input.assetId) || existing.assetId;
  const asset = await verifyAssetBelongsToUser(userId, assetId);
  let routing = guard.ownerRouting && input.routing !== undefined ? parseScheduleRouting(input.routing) : null;
  // Editing a date on the owner's side must not reset the dealer's staff assignment.
  if (routing?.manager==='dealer' && routing.email==='off' && assetId===existing.assetId) {
    const retained=await db.query(`SELECT record_id FROM maintenance_schedule_routes
      WHERE record_id=$1 AND routing->>'dealerManaged'='true' AND routing->>'dealerId'=$2 FOR UPDATE`,
      [existing.id,routing.dealerId]);
    if(retained.rowCount) routing=null;
  }
  const assigned = routing ? await scheduleAssignment(db, userId, assetId, input, routing)
    : await resolveAssignedManager(userId, input.assignedFieldManagerId ?? existing.assignedFieldManagerId, input.assignedName ?? existing.assignedName);
  const draft = normalizeDraftForSave(userId, { ...input, assetId }, asset, existing);
  if (existing.problemRepair) {
    if (assetId !== existing.assetId || draft.maintenanceType !== existing.maintenanceType || draft.recurringEnabled || draft.triggerType !== 'date')
      throw Error('Keep the repair on this asset with a single due date.');
    draft.title = 'Repair';
  }

  await db.query(
    `
      update public.asset_maintenance_records
      set
        asset_register_item_id = $3::uuid,
        maintenance_type = $4,
        trigger_type = $5,
        title = $6,
        notes = $7,
        assigned_field_manager_id = $8::uuid,
        assigned_name = $9,
        due_date = $10::date,
        due_usage = $11,
        usage_metric = $12,
        alert_before_value = $13,
        alert_before_unit = $14,
        recurring_enabled = $15,
        recurring_interval_value = $16,
        recurring_interval_unit = $17, calendar_limit = $18::jsonb,
        reminder_revision = CASE WHEN
          (asset_register_item_id, maintenance_type, trigger_type, due_date, due_usage, usage_metric)
          IS DISTINCT FROM ($3::uuid, $4, $5, $10::date, $11, $12)
          THEN clock_timestamp() ELSE reminder_revision END,
        alert_noted_at = null,
        updated_at = now()
      where user_id = $1
        and id = $2::uuid
    `,
    [
      userId,
      maintenanceId,
      draft.assetId,
      draft.maintenanceType,
      draft.triggerType,
      draft.title,
      draft.notes,
      assigned.id,
      assigned.name,
      draft.dueDate,
      draft.dueUsage,
      draft.usageMetric,
      draft.alertBeforeValue,
      draft.alertBeforeUnit,
      draft.recurringEnabled,
      draft.recurringIntervalValue,
      draft.recurringIntervalUnit,
      draft.calendarLimit,
    ],
  );

  const updated = await getAssetMaintenanceRecordByIdWithClient(db, userId, maintenanceId, true);
  if (!updated) throw new Error('MAINTENANCE_NOT_FOUND');
  if (routing) await saveScheduleRouting(db, updated, routing, 'memberId' in assigned ? String(assigned.memberId) : assigned.id);
  else if (existing.assetId !== assetId) await db.query('DELETE FROM maintenance_schedule_routes WHERE record_id=$1',[maintenanceId]);
  if(guard.ownerRouting && input.brief!==undefined){
    const {jobBrief}=await import('./workshop-job');
    await db.query('UPDATE maintenance_schedule_routes SET job_brief=$2 WHERE record_id=$1 AND owner_id=$3',[updated.id,jobBrief(input.brief),userId]);
  }
  await guard.after?.(db, updated);
  await db.query('COMMIT');
  return updated;
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}

// Corrections are owner-scoped, version checked and never run the completion
// pipeline again (meter, costs, new findings, next schedule or notifications).
export async function changeCompletedMaintenance(
  userId: string, id: string, change: {action: 'hideCompletion' | 'correctCompletion'; revision: string; edit?: CompletionEdit},
  guard: AssetMaintenanceCompletionOptions,
) {
  await ensureAssetMaintenanceTables();
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    const previous = await getAssetMaintenanceRecordByIdWithClient(client, userId, id, true);
    if (!previous || previous.status !== 'done' || previous.hiddenFromMaintenance ||
        change.revision !== previous.updatedAtIso) throw Error('This record has changed. Refresh and try again.');
    if (change.action === 'hideCompletion') {
      await client.query(`UPDATE public.asset_maintenance_records SET hidden_from_maintenance=true, updated_at=now()
        WHERE user_id=$1 AND id=$2::uuid AND status='done'`, [userId,id]);
    } else {
      if (!change.edit) throw Error('Enter the completed work details.');
      const fixed = validatedCorrection(previous, change.edit, new Date().toLocaleDateString('sv-SE',{timeZone:'Africa/Johannesburg'}));
      if(fixed.date!==previous.completedAtIso) {
        const {checkCostDate}=await import('./financial-asset-history');
        await checkCostDate(client,userId,previous.assetId,completionDateOnly(fixed.date));
      }
      await client.query(`UPDATE public.asset_maintenance_records
        SET completion_edits=coalesce(completion_edits,'[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'editedAt',now(),'editedBy',user_id,'date',completed_at,'usage',completed_usage,'notes',completed_notes,'completedBy',completed_by)),
          completed_at=$3::timestamptz, completed_usage=$4, completed_notes=$5, completed_by=$6, updated_at=now()
        WHERE user_id=$1 AND id=$2::uuid AND status='done'`, [userId,id,fixed.date,fixed.usage,fixed.notes,fixed.completedBy]);
      await guard.after?.(client,previous);
    }
    await client.query('COMMIT');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function cancelAssetMaintenanceRecord(userId: string, maintenanceId: string): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();

  const existing = await getAssetMaintenanceRecordById(userId, maintenanceId);
  if (!existing || existing.status === 'cancelled') throw new Error('MAINTENANCE_NOT_FOUND');
  if (existing.status !== 'upcoming') throw Error('Only upcoming schedules can be cancelled.');

  const cancelled = await getDb().query(
    `
      update public.asset_maintenance_records
      set status = 'cancelled', updated_at = now()
      where user_id = $1
        and id = $2::uuid
        and status = 'upcoming'
    `,
    [userId, maintenanceId],
  );

  if (!cancelled.rowCount) throw Error('The schedule changed. Refresh and try again.');
  return { ...existing, status: 'cancelled', computedStatus: 'cancelled', computedStatusLabel: 'Cancelled', updatedAtIso: new Date().toISOString() };
}

async function getActiveRecurringChild(
  client: MaintenanceQueryClient,
  userId: string,
  maintenanceId: string,
): Promise<AssetMaintenanceRecord | null> {
  const result = await client.query<{ id: string }>(
    `
      select id::text as id
      from public.asset_maintenance_records
      where user_id = $1
        and generated_from_maintenance_id = $2::uuid
        and status <> 'cancelled'
      order by created_at desc, id desc
      limit 1
    `,
    [userId, maintenanceId],
  );

  const childId = result.rows[0]?.id;
  return childId ? getAssetMaintenanceRecordByIdWithClient(client, userId, childId) : null;
}

async function createNextRecurringRecord(
  client: MaintenanceQueryClient,
  userId: string,
  completedRecord: AssetMaintenanceRecord,
): Promise<AssetMaintenanceRecord | null> {
  if (!completedRecord.recurringEnabled || !completedRecord.recurringIntervalValue || !completedRecord.recurringIntervalUnit) {
    return null;
  }

  const existingChild = await getActiveRecurringChild(client, userId, completedRecord.id);
  if (existingChild) return existingChild;

  let nextDueUsage: number | null = null;

  const completedOn = completionDateOnly(completedRecord.completedAtIso) ?? todayJohannesburgDateOnly();
  const nextDueDate = nextCalendarDate(completedRecord,completedOn);
  if (completedRecord.triggerType === 'usage') {
    // Recurring usage is measured from when the work was actually completed.
    // If an owner services early at 2 500 hours on a 250-hour interval, the
    // replacement is due at 2 750 hours rather than the old schedule plus 250.
    const baseUsage = completedRecord.completedUsage;
    if (baseUsage===null) throw Error('COMPLETION_USAGE_REQUIRED');
    nextDueUsage = Math.round((baseUsage + completedRecord.recurringIntervalValue) * 100) / 100;
  }

  const result = await client.query<{ id: string }>(
    `
      insert into public.asset_maintenance_records (
        user_id,
        asset_register_item_id,
        maintenance_type,
        trigger_type,
        status,
        title,
        notes,
        assigned_field_manager_id,
        assigned_name,
        due_date,
        due_usage,
        usage_metric,
        alert_before_value,
        alert_before_unit,
        recurring_enabled,
        recurring_interval_value,
        recurring_interval_unit,
        generated_from_maintenance_id, calendar_limit,
        created_at,
        updated_at
      )
      select
        $1,
        $2::uuid,
        $3,
        $4,
        'upcoming',
        $5,
        $6,
        $7::uuid,
        $8,
        $9::date,
        $10,
        $11,
        $12,
        $13,
        $14,
        $15,
        $16,
        $17::uuid, $18::jsonb,
        now(),
        now()
      where exists (
        select 1
        from public.asset_maintenance_records
        where user_id = $1
          and id = $17::uuid
          and status = 'done'
      )
      on conflict do nothing
      returning id::text as id
    `,
    [
      userId,
      completedRecord.assetId,
      completedRecord.maintenanceType,
      completedRecord.triggerType,
      completedRecord.title,
      completedRecord.notes,
      completedRecord.assignedFieldManagerId,
      completedRecord.assignedName,
      nextDueDate,
      nextDueUsage,
      completedRecord.usageMetric,
      completedRecord.alertBeforeValue,
      completedRecord.alertBeforeUnit,
      completedRecord.recurringEnabled,
      completedRecord.recurringIntervalValue,
      completedRecord.recurringIntervalUnit,
      completedRecord.id,
      completedRecord.calendarLimit ?? null,
    ],
  );

  const createdId = result.rows[0]?.id;
  if (createdId) await client.query(`INSERT INTO maintenance_schedule_routes(record_id,owner_id,asset_id,routing,member_id)
    SELECT $1,owner_id,asset_id,routing,member_id FROM maintenance_schedule_routes
    WHERE record_id=$2 AND owner_id=$3 AND asset_id=$4`,[createdId,completedRecord.id,userId,completedRecord.assetId]);
  return createdId
    ? getAssetMaintenanceRecordByIdWithClient(client, userId, createdId)
    : getActiveRecurringChild(client, userId, completedRecord.id);
}

// The caller holds both the asset and job locks. Each confirmed interval uses
// the ordinary recurring chain and routing. Never write past readings to the asset.
async function recordPastIntervals(client: PoolClient, userId: string, first: AssetMaintenanceRecord,
  batch: CompletionBatch, actor: string, guard: AssetMaintenanceCompletionGuard) {
  const plan = scheduleReview(first,todayJohannesburgDateOnly(),!!first.generatedFromMaintenanceId);
  if (!guard.allowUnknownDetails || !actor || !plan || !batch || batch.updatedAtIso !== first.updatedAtIso)
    throw Error('The schedule or reading changed. Refresh and review it again.');
  const error = validatePastWork(first,plan,batch);
  if (error) throw Error(error);
  let job = first;
  let previous = -1;
  let completed = first;
  for (const entry of batch.entries) {
    const target = elapsedTarget(first,plan,entry.index);
    const skipped = entry.index - previous - 1;
    const dueDate = target.date ?? job.dueDate;
    const dueUsage = target.usage ?? job.dueUsage;
    const history = skipped ? [{...plan, count:skipped, fromDate:job.dueDate,fromUsage:job.dueUsage,
      nextDate:dueDate,nextUsage:dueUsage}] : [];
    const update = await client.query(`UPDATE public.asset_maintenance_records
      SET status='done', completed_at=$3::timestamptz, completed_usage=$4, completed_by=$5,
          completed_notes=$6, due_date=$7::date, due_usage=$8, alert_noted_at=now(), updated_at=clock_timestamp(),
          schedule_reviews=coalesce(schedule_reviews,'[]'::jsonb) || $9::jsonb
      WHERE user_id=$1 AND id=$2::uuid AND status='upcoming' RETURNING id`,
      [userId,job.id,entry.date+'T12:00:00+02:00',entry.reading,actor,
       unknownMaintenanceCompletionNote(job.maintenanceType),dueDate,dueUsage,JSON.stringify(history)]);
    if (update.rows.length !== 1) throw Error('The schedule changed. Refresh and try again.');
    const saved = await getAssetMaintenanceRecordByIdWithClient(client,userId,job.id);
    if (!saved || saved.status!=='done') throw Error('MAINTENANCE_NOT_FOUND');
    completed = saved;
    const child = await createNextRecurringRecord(client,userId,completed);
    if (!child || child.status!=='upcoming') throw Error('Could not continue the recurring schedule.');
    await guard.after?.(client,completed);
    job = child;
    previous = entry.index;
  }
  return {completed,nextRecord:job};
}

export async function completeAssetMaintenanceRecord(
  userId: string,
  maintenanceId: string,
  input: AssetMaintenanceCompleteInput = {},
  guard: AssetMaintenanceCompletionGuard = {},
): Promise<{ completed: AssetMaintenanceRecord; nextRecord: AssetMaintenanceRecord | null }> {
  if (input.continueSchedule !== undefined && typeof input.continueSchedule !== 'boolean') throw new Error('COMPLETION_SCHEDULE_CHOICE_INVALID');
  await ensureAssetMaintenanceTables();
  if (input.offlineEventId) {
    if (!/^[a-f0-9]{64}$/.test(input.offlineEventId)) throw new Error('COMPLETION_EVENT_INVALID');
    await getDb().query('create table if not exists public.app_offline_completions (user_id text not null, maintenance_id uuid not null, event_id text not null, primary key (user_id, event_id))');
  }
  const client = await getDb().connect();

  try {
    await client.query('begin');
    await guard.before?.(client);
    if(!guard.before&&!input.sourceScanEventId)await client.query("SELECT set_config('aim4price.audit_actor',$1,true),set_config('aim4price.audit_source','Owner maintenance',true)",[userId]);

    if (input.offlineEventId) {
      await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId + ':maintenance:' + input.offlineEventId]);
      const prior = await client.query<{ maintenance_id: string }>('select maintenance_id::text from public.app_offline_completions where user_id = $1 and event_id = $2', [userId, input.offlineEventId]);
      if (prior.rows[0] && prior.rows[0].maintenance_id !== maintenanceId) throw new Error('COMPLETION_EVENT_REUSED');
    }
    await client.query(`SELECT id FROM public.asset_register_items WHERE user_id=$1 AND id=(SELECT asset_register_item_id FROM public.asset_maintenance_records WHERE id=$2::uuid AND user_id=$1) FOR UPDATE`,[userId,maintenanceId]);
    const existing = await getAssetMaintenanceRecordByIdWithClient(
      client,
      userId,
      maintenanceId,
      true,
    );
    if (!existing || existing.status === 'cancelled') throw new Error('MAINTENANCE_NOT_FOUND');

    const guardedAssetId = asText(guard.assetId) || null;
    const guardedManagerId = asText(guard.assignedFieldManagerId) || null;
    const guardedMaintenanceType = guard.maintenanceType ?? null;

    if (
      (guardedAssetId && existing.assetId !== guardedAssetId)
      || (guardedManagerId && existing.assignedFieldManagerId !== guardedManagerId)
      || (guardedMaintenanceType && existing.maintenanceType !== guardedMaintenanceType)
    ) {
      throw new Error('MAINTENANCE_NOT_FOUND');
    }

    if (guard.catchUp !== undefined) {
      const result = await recordPastIntervals(client,userId,existing,guard.catchUp,asText(input.completedBy),guard);
      await client.query('commit');
      return result;
    }
    if (input.offlineEventId && existing.status === 'done') {
      const receipt = await client.query('select 1 from public.app_offline_completions where user_id = $1 and event_id = $2 and maintenance_id = $3::uuid', [userId, input.offlineEventId, maintenanceId]);
      if (!receipt.rowCount) throw new Error('COMPLETION_ALREADY_RECORDED');
    }
    let completed = existing;

    if (existing.status !== 'done') {
      // Completion is intentionally independent of whether the saved reading has
      // reached the due target. Owners may service an asset early.
      const sourceScanEventId = asText(input.sourceScanEventId);
      const requestedCompletedAt = asText(input.completedAt);
      const completedDate = requestedCompletedAt ? completionDateOnly(requestedCompletedAt) : null;
      if (requestedCompletedAt && !completedDate) throw new Error('COMPLETION_DATE_INVALID');
      if (completedDate && completedDate > todayJohannesburgDateOnly()) {
        throw new Error('COMPLETION_DATE_IN_FUTURE');
      }
      const historical = !!completedDate && completedDate < todayJohannesburgDateOnly();
      const supplied = asNumber(input.completedUsage);
      if (input.completedUsage != null && (supplied === null || supplied < 0 ||
          ((existing.usageMetric ?? existing.assetUsageMetric) === 'percentage' && supplied > 100))) throw Error('COMPLETION_USAGE_REQUIRED');
      // A retry, estimate or historical entry must never invent a new meter baseline.
      const needsActual = historical || !!existing.readingWarning || !!sourceScanEventId;
      const completedUsage = existing.triggerType === 'usage'
        ? supplied ?? (needsActual ? null : existing.currentUsage)
        : supplied;
      if (existing.triggerType==='usage' && completedUsage===null && existing.recurringEnabled && input.continueSchedule!==false)
        throw Error('COMPLETION_USAGE_REQUIRED');
      if (
        !historical && completedUsage !== null
        && existing.currentUsage !== null
        && completedUsage < existing.currentUsage
      ) {
        throw new Error('COMPLETION_USAGE_LOWER_THAN_CURRENT');
      }

      const maintenanceWork = validateMaintenanceWork(input.maintenanceWork);
      const notes = asLongText(input.completedNotes);
      const completedNotes = existing.problemRepair ? notes.replace(/^serviced\b/i,'Repaired') : notes;
      const completedBy = asText(input.completedBy);
      if (sourceScanEventId && !isAssetMaintenanceRecordId(sourceScanEventId)) {
        throw new Error('MAINTENANCE_SOURCE_EVENT_REQUIRED');
      }
      const procedureKind = assetMaintenanceProcedureKindFromNote(completedNotes);
      if (
        !guard.allowUnknownDetails
        && !assetMaintenanceProcedureMatchesType(existing.maintenanceType, procedureKind)
      ) {
        throw new Error('COMPLETION_DETAILS_REQUIRED');
      }
      if (!completedBy) throw new Error('COMPLETION_PERFORMER_REQUIRED');
      if (
        !guard.allowUnknownDetails
        && existing.maintenanceType === 'service'
        && (!/^Company:\s*\S/im.test(completedNotes) || !/^Mechanic:\s*\S/im.test(completedNotes))
      ) {
        throw new Error('COMPLETION_SERVICE_PROVIDER_REQUIRED');
      }

      const completedAtIso = completedDate
        ? /^\d{4}-\d{2}-\d{2}$/.test(requestedCompletedAt)
          ? `${completedDate}T12:00:00+02:00`
          : new Date(requestedCompletedAt).toISOString()
        : new Date().toISOString();

      await client.query(
        `
          update public.asset_maintenance_records
          set
            status = 'done',
            recurring_enabled = case when $9::boolean = false then false else recurring_enabled end,
            completed_at = $3::timestamptz,
            completed_usage = $4,
            completed_notes = $5,
            maintenance_work = $8::jsonb,
            completed_by = $6,
            source_scan_event_id = coalesce($7::uuid, source_scan_event_id),
            alert_noted_at = now(),
            updated_at = now()
          where user_id = $1
            and id = $2::uuid
            and lower(trim(coalesce(status, 'upcoming'))) not in ('done', 'cancelled', 'canceled')
        `,
        [
          userId,
          maintenanceId,
          completedAtIso,
          completedUsage,
          completedNotes,
          completedBy,
          sourceScanEventId || null,
          JSON.stringify(maintenanceWork),
          input.continueSchedule !== false,
        ],
      );

      if (!sourceScanEventId) await confirmMaintenanceMeterReading(client,userId,existing.assetId,nonNegativeNumber(input.completedUsage),completedDate || todayJohannesburgDateOnly(),existing.assetUsageMetric);

      const updated = await getAssetMaintenanceRecordByIdWithClient(client, userId, maintenanceId);
      if (!updated || updated.status !== 'done') throw new Error('MAINTENANCE_NOT_FOUND');
      completed = updated;
    }

    // A replay may return the original follow-up but must not replace a cancelled one.
    if (existing.status==='done') {
      const nextRecord=await getActiveRecurringChild(client,userId,completed.id);
      await client.query('commit');
      return {completed,nextRecord};
    }
    await recordCheckupFindings(client,completed);
    const nextRecord = await createNextRecurringRecord(client, userId, completed);
    await guard.after?.(client, completed);
    if (input.offlineEventId) await client.query('insert into public.app_offline_completions (user_id, maintenance_id, event_id) values ($1,$2::uuid,$3) on conflict do nothing', [userId, maintenanceId, input.offlineEventId]);
    await client.query('commit');
    return { completed, nextRecord };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export async function reopenAssetMaintenanceRecord(userId: string, maintenanceId: string): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();

  const db = getDb();
  const client = await db.connect();

  try {
    await client.query('begin');

    await client.query(`SELECT id FROM public.asset_register_items WHERE user_id=$1 AND id=(SELECT asset_register_item_id FROM public.asset_maintenance_records WHERE id=$2::uuid AND user_id=$1) FOR UPDATE`,[userId,maintenanceId]);
    const recordResult = await client.query<{ status: string; asset_id:string; maintenance_type:string }>(
      `
        select coalesce(status, 'upcoming') as status,asset_register_item_id as asset_id,maintenance_type
        from public.asset_maintenance_records
        where user_id = $1
          and id = $2::uuid
          and coalesce(status, 'upcoming') <> 'cancelled'
        for update
      `,
      [userId, maintenanceId],
    );
    const status = normalizeStatus(recordResult.rows[0]?.status);

    if (!recordResult.rows[0]) throw new Error('MAINTENANCE_NOT_FOUND');

    if (status === 'done') {
      const childResult = await client.query<{ id: string; status: string }>(
        `
          select id::text as id, coalesce(status, 'upcoming') as status
          from public.asset_maintenance_records
          where user_id = $1
            and generated_from_maintenance_id = $2::uuid
            and status <> 'cancelled'
          order by created_at desc, id desc
          limit 1
          for update
        `,
        [userId, maintenanceId],
      );
      const child = childResult.rows[0];

      if (child && normalizeStatus(child.status) === 'done') {
        throw new Error('RECURRING_FOLLOWUP_ALREADY_COMPLETED');
      }

      await reserveSchedule(client,userId,recordResult.rows[0].asset_id,recordResult.rows[0].maintenance_type,child?.id);
      if (child) {
        await client.query(
          `
            update public.asset_maintenance_records
            set status = 'cancelled', updated_at = now()
            where user_id = $1
              and id = $2::uuid
              and coalesce(status, 'upcoming') = 'upcoming'
          `,
          [userId, child.id],
        );
      }

      await client.query(
        `
          update public.asset_maintenance_records
          set
            status = 'upcoming',
            -- Ending a cycle retains its interval. Only an explicit reopen restores it.
            recurring_enabled = coalesce(recurring_interval_value > 0 and
              recurring_interval_unit in ('days','weeks','months','hours','km','percentage'), false),
            completed_at = null,
            completed_usage = null,
            completed_notes = null,
            maintenance_work = null,
            completed_by = null,
            alert_noted_at = null,
            updated_at = now()
          where user_id = $1
            and id = $2::uuid
            and status = 'done'
        `,
        [userId, maintenanceId],
      );
    }

    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }

  const reopened = await getAssetMaintenanceRecordById(userId, maintenanceId);
  if (!reopened || reopened.status !== 'upcoming') throw new Error('MAINTENANCE_NOT_FOUND');
  return reopened;
}

export async function markAssetMaintenanceAlertNoted(userId: string, maintenanceId: string): Promise<AssetMaintenanceRecord> {
  await ensureAssetMaintenanceTables();

  await getDb().query(
    `
      update public.asset_maintenance_records
      set alert_noted_at = now(), updated_at = now()
      where user_id = $1
        and id = $2::uuid
        and coalesce(status, 'upcoming') = 'upcoming'
    `,
    [userId, maintenanceId],
  );

  const record = await getAssetMaintenanceRecordById(userId, maintenanceId);
  if (!record) throw new Error('MAINTENANCE_NOT_FOUND');
  return record;
}

function alertPriority(alert: AssetMaintenanceAlert): number {
  if (alert.computedStatus === 'overdue') return 0;
  if (alert.computedStatus === 'due') return 1;
  if (alert.computedStatus === 'due_soon') return 2;
  return 3;
}

export function buildAlertBody(record: AssetMaintenanceRecord): string {
  const typeLabel = record.problemRepair ? 'Repair' : record.maintenanceType === 'checkup' ? 'Checkup' : 'Service';
  const metric = record.usageMetric ?? record.assetUsageMetric;

  if (record.calendarLimit && record.dueDate) {
    return `${typeLabel} due at ${formatUsage(record.dueUsage,metric)} or on ${formatDateLabel(record.dueDate)}, whichever comes first.`;
  }
  if (record.triggerType === 'date') {
    if (!record.dueDate) return `${typeLabel} is upcoming.`;
    if (record.computedStatus === 'overdue' && typeof record.daysUntilDue === 'number') {
      const days = Math.abs(record.daysUntilDue);
      return `${typeLabel} overdue by ${days.toLocaleString('en-ZA')} day${days === 1 ? '' : 's'}.`;
    }
    return `${typeLabel} due on ${formatDateLabel(record.dueDate)}.`;
  }

  if (record.computedStatus === 'overdue' && typeof record.remainingUsage === 'number') {
    const overdue = Math.abs(record.remainingUsage);
    return `${typeLabel} overdue by ${formatUsage(overdue, metric)}.`;
  }

  const due = formatUsage(record.dueUsage, metric) || '-';
  const current = formatUsage(record.currentUsage, metric) || '-';
  return `${typeLabel} due at ${due}. Current reading: ${current}.`;
}

export async function attachUpcomingMaintenanceAlertsToAssets<T extends AssetForAlert>(
  ownerUserId: string,
  assets: T[],
): Promise<Array<T & { maintenanceAlert: AssetMaintenanceAlert | null; maintenanceAlerts: AssetMaintenanceAlert[] }>> {
  if (!assets.length) return [];

  await ensureAssetMaintenanceTables();

  const assetIds = assets.map((asset) => asText(asset.id)).filter(Boolean);
  if (!assetIds.length) return assets.map((asset) => ({ ...asset, maintenanceAlert: null, maintenanceAlerts: [] }));

  const result = await getDb().query<MaintenanceRow>(
    `
      ${maintenanceSelectSql(`where m.user_id = $1 and m.asset_register_item_id = any($2::uuid[]) and coalesce(m.status, 'upcoming') = 'upcoming' and m.alert_noted_at is null`)}
      order by m.created_at desc, m.id desc
    `,
    [ownerUserId, assetIds],
  );

  const records = result.rows.map(mapMaintenanceRow).filter((record) => {
    if (record.status !== 'upcoming') return false;
    return record.computedStatus === 'overdue' || record.computedStatus === 'due' || record.computedStatus === 'due_soon';
  });

  const allAlertsByAssetId = new Map<string, AssetMaintenanceAlert[]>();
  const alertsByAssetId = new Map<string, AssetMaintenanceAlert>();

  records.forEach((record) => {
    const alert: AssetMaintenanceAlert = {
      id: record.id,
      assetRegisterItemId: record.assetId,
      maintenanceType: record.maintenanceType,
      triggerType: record.triggerType,
      computedStatus: record.computedStatus,
      computedStatusLabel: record.computedStatusLabel,
      heading: record.computedStatus === 'overdue' ? 'Maintenance overdue'
        : record.computedStatus === 'due' ? 'Maintenance due' : 'Maintenance upcoming',
      body: buildAlertBody(record),
      dueDate: record.dueDate,
      dueUsage: record.dueUsage,
      currentUsage: record.currentUsage,
      usageMetric: record.usageMetric,
      alertBeforeValue: record.alertBeforeValue,
      alertBeforeUnit: record.alertBeforeUnit,
      updatedAtIso: record.updatedAtIso,
      createdAtIso: record.createdAtIso,
    };

    const alerts = allAlertsByAssetId.get(record.assetId) ?? [];
    alerts.push(alert);
    allAlertsByAssetId.set(record.assetId, alerts);
    const current = alertsByAssetId.get(record.assetId);
    if (!current || alertPriority(alert) < alertPriority(current)) {
      alertsByAssetId.set(record.assetId, alert);
      return;
    }

    if (alertPriority(alert) === alertPriority(current)) {
      const currentRecord = records.find((entry) => entry.id === current.id);
      if (!currentRecord) {
        alertsByAssetId.set(record.assetId, alert);
        return;
      }

      if (record.triggerType === 'date' && currentRecord.triggerType === 'date') {
        const currentDate = currentRecord.dueDate ? new Date(`${currentRecord.dueDate}T00:00:00Z`).getTime() : Number.POSITIVE_INFINITY;
        const nextDate = record.dueDate ? new Date(`${record.dueDate}T00:00:00Z`).getTime() : Number.POSITIVE_INFINITY;
        if (nextDate < currentDate) alertsByAssetId.set(record.assetId, alert);
        return;
      }

      const currentRemaining = typeof currentRecord.remainingUsage === 'number' ? currentRecord.remainingUsage : Number.POSITIVE_INFINITY;
      const nextRemaining = typeof record.remainingUsage === 'number' ? record.remainingUsage : Number.POSITIVE_INFINITY;
      if (nextRemaining < currentRemaining) alertsByAssetId.set(record.assetId, alert);
    }
  });

  return assets.map((asset) => ({
    ...asset,
    maintenanceAlert: alertsByAssetId.get(asset.id) ?? null,
    maintenanceAlerts: (allAlertsByAssetId.get(asset.id) ?? []).sort((a, b) => alertPriority(a) - alertPriority(b)),
  }));
}


