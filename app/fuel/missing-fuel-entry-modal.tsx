'use client';
import { StepFeedback, useAssetFlowTransition } from '../../components/asset-register/useAssetFlowTransition';
import { fuelNext, useFuelGuidance, type FuelErrors } from '../../components/FuelGuidance';
import type { FuelErrorField } from '../../lib/fuel-ledger';
import choice from '../maintenance/page.module.css';
import capture from '../../components/CaptureChoiceModal.module.css';
import dialog from '../../components/MaintenanceDialog.module.css';
import WholeRowGrid from '../../components/WholeRowGrid';
import AssetChooseIcon from '../../components/AssetChooseIcon';
import AssetSerialNumber from '../../components/AssetSerialNumber';
import AssetPickerDetail from '../../components/AssetPickerDetail';


import { RecordingWizard } from './recording-wizard';
import { StorageFieldIcon, FuelSlipDetailIcon } from './recording-icons';
import wizardStyles from '../../components/AimWizardModal.module.css';
import pickerStyles from '../../components/AssetPicker.module.css';
import FuelWorkField from '../../components/FuelWorkField';
import DateInput from '../../components/DateInput';

import DropdownOverlay from '../../components/DropdownOverlay';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type SVGProps } from 'react';
import styles from './page.module.css';
import { FuelLevelFields, RecordingContext, RecordingProgress } from './recording-fields';
import { formatFuelSlipDate, levelErrors, tankIssueRate, type TankPurchase } from '../../lib/fuel-recording';
import accountStyles from '../account/page.module.css';

export type MissingFuelStorage = {
  updatedAtIso?: string;
  id: string;
  name: string;
  fuelType: string;
  capacityLitres: number | null;
  currentLitres: number;
  balanceNeedsChecking?: boolean;
  balanceVerificationStatus?: 'verified' | 'needs_check';
  balanceCheckReason?: string;
};

export type MissingFuelAsset = {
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

export type MissingFuelLedgerPayload = {
  ok: boolean;
  duplicate?: boolean;
  storages?: MissingFuelStorage[];
  assets?: MissingFuelAsset[];
  recentEvents?: unknown[];
  recentFuelSlips?: unknown[];
  summary?: unknown;
  error?: string;
  field?: FuelErrorField;
  message?: string;
  event?: { id?: string; entryAddedAtIso?: string; addedByName?: string };
};

type UsageMetric = 'hours' | 'km' | 'percentage' | 'none';
type TankBalanceTreatment = 'already_reflected' | 'not_yet_reflected' | 'not_sure' | '';
const issueSteps = ['asset', 'details', 'levels', 'usage', 'activity', 'context', 'review', 'balance'] as const;
type MissingEntryStep = typeof issueSteps[number];
const issueFieldStep: Partial<Record<FuelErrorField, MissingEntryStep>> = {
  issueDate: 'details', issueTime: 'details', litres: 'details', usageReading: 'usage', workAreaText: 'context', treatment: 'balance',
};
const issueQuestions: Record<Exclude<MissingEntryStep, 'asset' | 'review'>, string> = {
  details: 'How much fuel was issued and when?',
  levels: 'What were the fuel levels before and after filling?',
  usage: 'Who filled up and what was the reading?',
  activity: 'What was the fuel used for?',
  context: 'Where was the fuel used?',
  balance: 'Should this fuel be deducted from the tank balance?',
};

type MissingEntryDraft = {
  issueDate: string;
  usageMetric: UsageMetric;
  usageReading: string;
  assetFuelPercentBefore: string;
  litres: string;
  assetFuelPercentAfter: string;
  operatorName: string;
  activityText: string;
  operatorNotApplicable: boolean;
  workAreaText: string;
  note: string;
};

type ReconcileDraft = {
  currentLitres: string;
  measurementDate: string;
  measurementTime: string;
  note: string;
};

function IconBase(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />;
}

function GearIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.03.03-2.86 2.86-.03-.03A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21h-4v-.05a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.88.34l-.03.03-2.86-2.86.03-.03A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3v-4h.05a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.88l-.03-.03 2.86-2.86.03.03A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3h4v.05a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.03-.03 2.86 2.86-.03.03A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.55 1H21v4h-.05a1.7 1.7 0 0 0-1.55 1Z" /></IconBase>;
}

export function FuelPumpIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="M2 21h14M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 10h10m0 3h2a1 1 0 0 1 1 1v3a2 2 0 0 0 4 0V9l-4-4m2 2v3h2" /></IconBase>;
}

function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="m6 6 12 12M18 6 6 18" /></IconBase>;
}

function GaugeIcon() {
  return (
    <IconBase>
      <path d="M3.3 18a10 10 0 1 1 17.4 0M4 12h1M7 7l1 1M12 5v1M19 12h1M12 15l5-8" />
      <circle cx="12" cy="15" r="1.5" />
    </IconBase>
  );
}


function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="m6 9 6 6 6-6" /></IconBase>;
}

function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="m5 12 4 4L19 6" /></IconBase>;
}

function WarningIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="M10.3 3.6 2.4 18a2 2 0 0 0 1.8 3h15.6a2 2 0 0 0 1.8-3L13.7 3.6a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></IconBase>;
}

function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `${prefix}:${crypto.randomUUID()}`;
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function johannesburgNow(at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` };
}

// Recheck a future time when the minute changes, even if the user has stopped typing.
function useJohannesburgClock() {
  const [now, setNow] = useState(() => johannesburgNow());
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(johannesburgNow()), 60_000 - Date.now() % 60_000);
    return () => window.clearTimeout(timer);
  }, [now]);
  return now;
}

function formatNumber(value: number | null | undefined, maximumFractionDigits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not recorded';
  return value.toLocaleString('en-US', { maximumFractionDigits }).replace(/,/g, ' ');
}

function formatLitres(value: number | null | undefined): string {
  return value === null || value === undefined ? 'Not recorded' : `${formatNumber(value, 3)} L`;
}

function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `R${value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function usageUnit(metric: UsageMetric): string {
  if (metric === 'hours') return 'hours';
  if (metric === 'km') return 'km';
  if (metric === 'percentage') return '%';
  return '';
}

function defaultMetric(asset: MissingFuelAsset): UsageMetric {
  if (asset.usageMetric === 'both') return asset.kind === 'vehicle' ? 'km' : 'hours';
  return asset.usageMetric;
}

function savedUsageText(asset: MissingFuelAsset): string {
  if (asset.usageMetric === 'percentage') {
    return asset.lifeWorkedPercent === null || !Number.isFinite(asset.lifeWorkedPercent)
      ? 'Not recorded'
      : `${formatNumber(asset.lifeWorkedPercent, 1)}% worked`;
  }

  if (asset.hours === null || !Number.isFinite(asset.hours)) return 'Not recorded';
  if (asset.usageMetric === 'km') return `${formatNumber(asset.hours, 0)} km`;
  if (asset.usageMetric === 'hours') return `${formatNumber(asset.hours, 1)} hours`;
  if (asset.usageMetric === 'both') return `${formatNumber(asset.hours, 1)} — unit not specified`;
  return 'Not recorded';
}

type UsageOption = {
  value: UsageMetric;
  label: string;
  description: string;
};

function usageOptionsForAsset(asset: MissingFuelAsset): UsageOption[] {
  const noReadingOption: UsageOption = {
    value: 'none',
    label: 'No reading available',
    description: 'Use this when the meter reading was not captured at the time.',
  };

  if (asset.usageMetric === 'both') {
    return [
      { value: 'hours', label: 'Hour meter (hours)', description: 'Enter the engine hours at the time of refuelling.' },
      { value: 'km', label: 'Odometer (km)', description: 'Enter the kilometres at the time of refuelling.' },
      noReadingOption,
    ];
  }

  if (asset.usageMetric === 'hours') {
    return [
      { value: 'hours', label: 'Engine hours', description: 'This is the saved usage type for this asset.' },
      noReadingOption,
    ];
  }

  if (asset.usageMetric === 'km') {
    return [
      { value: 'km', label: 'Kilometres / odometer', description: 'This is the saved usage type for this asset.' },
      noReadingOption,
    ];
  }

  if (asset.usageMetric === 'percentage') {
    return [
      { value: 'percentage', label: 'Life worked percentage', description: 'This is the saved usage type for this asset.' },
      noReadingOption,
    ];
  }

  return [noReadingOption];
}

function assetPickerDetail(asset: MissingFuelAsset): string {
  return [
    asset.assetTypeLabel || 'Asset',
    asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET',
  ].filter(Boolean).join(' • ');
}

function emptyDraft(): MissingEntryDraft {
  return {
    issueDate: johannesburgNow().date,
    usageMetric: 'none', usageReading: '', assetFuelPercentBefore: '', litres: '', assetFuelPercentAfter: '',
    operatorName: '', activityText: '', operatorNotApplicable: false, workAreaText: '', note: '',
  };
}

function parseNumber(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ManageFuelStorageChoiceModal({ storage, fuelTypeLabel, onClose, onManage, onAdjust, onMissingEntry, onReport, menu, scanActions }: {
  scanActions?: { issue: boolean; reading?: () => void };
  menu?: {
    reading:()=>void;
    qr:()=>void;
    pin:()=>void;
    archive:()=>void;
  };
  storage: MissingFuelStorage;
  onClose: () => void;
  fuelTypeLabel: string;
  onManage: () => void;
  onAdjust: () => void;
  onMissingEntry: () => void;
  onReport?: () => void;
}) {
  const flow = useAssetFlowTransition(250);
  const title = menu ? 'Manage Tank' : storage.name;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({preventScroll:true});
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (flow.pending) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose,flow.pending]);

  function action(label:string, description:string, tone:string, icon:React.ReactNode, click?:()=>void, feedback: 'menu' | 'destination' = 'menu') {
    // Wizards show their own step indicator after validation. Never flash both.
    return click && <button type="button" className={choice.maintenanceChoiceCard} data-tone={tone}
      disabled={flow.pending} onClick={feedback === 'destination' ? click : event => flow.start(event.currentTarget, label, click)}>
      <span className={choice.maintenanceChoiceIcon}>{icon}</span>
      <strong>{label}</strong><small>{description}</small>
    </button>;
  }
  const qr = <IconBase><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4h-4M14 19v2M21 14h-1"/></IconBase>;
  const download = <IconBase><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/></IconBase>;
  const Grid = menu ? 'div' : WholeRowGrid;
  const details = action('Tank Details','Edit settings and alerts.',menu ? 'sage' : 'blue',<GearIcon/>,onManage,'destination');
  const adjust = action('Adjust Stock','Correct the fuel balance.','orange',<GaugeIcon/>,onAdjust,'destination');
  return (
    <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay data-compact-phone-actions style={{ zIndex: 26000 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="manage-storage-choice-title" className={`${choice.formModal} ${choice.maintenanceStepModal} ${choice.schedulingDialog} ${capture.captureDialog} ${styles.tankMenu}`} data-owner-menu={menu ? true : undefined} data-three-choices={scanActions || menu || onReport ? undefined : true}>
        {flow.feedback}
        <div className={choice.modalHeader}>
          <div>
            <h2 id="manage-storage-choice-title" tabIndex={-1} ref={heading}>{title}</h2>
            <p className={styles.tankSummary}>
              {menu && <span>{storage.name}</span>}
              <span>{fuelTypeLabel}</span>
              {!scanActions && <strong>{formatLitres(storage.currentLitres)} available</strong>}
              {!scanActions && storage.capacityLitres !== null && <span>{formatLitres(storage.capacityLitres)} capacity</span>}
            </p>
          </div>
          <button type="button" className={`${styles.closeButton} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={onClose} aria-label="Close storage options" data-modal-close="true"><span aria-hidden="true">×</span></button>
        </div>
        <div className={choice.modalDivider} />
        <div className={choice.maintenanceChoiceBody}>
          <Grid className={`${choice.maintenanceChoiceGrid} ${capture.cards} ${menu ? styles.ownerTankGrid : ''}`}>
            {scanActions ? <>
              {scanActions.issue && action('Record Fuel Use','Log fuel issued from this tank.','green',<FuelPumpIcon/>,onMissingEntry,'destination')}
              {action('Record Physical Reading','Enter the measured fuel level.','blue',
                <IconBase><path d="M7 3h10v18H7zM7 7h5M7 11h3M7 15h5"/></IconBase>,scanActions.reading,'destination')}
            </> : !menu ? <>
              {details}
              {action('Record fuel use','Log fuel issued from this tank.','green',<FuelPumpIcon/>,onMissingEntry,'destination')}
              {adjust}
              {action('Download report','Export fuel records.','purple',download,onReport,'destination')}
            </> : <>
              {details}
              {action('Record Physical Reading','Enter the measured fuel level.','green',
                <IconBase><path d="M7 3h10v18H7zM7 7h5M7 11h3M7 15h5"/></IconBase>,menu.reading,'destination')}
              {adjust}
              {action('QR Code','View, print or download the QR code.','blue',qr,menu.qr)}
              {action('QR PIN','Change the tank PIN.','purple',
                <IconBase><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></IconBase>,menu.pin)}
              {action('Archive Tank','Remove from active storage.','red',
                <IconBase><path d="M3 4h18v4H3zM5 8v12h14V8m-9 4h4"/></IconBase>,menu.archive)}
            </>}
          </Grid>
        </div>
        {!menu && onReport && (
          <footer className={`${choice.modalFooter} ${styles.tankMenuFooter}`}>
            <button type="button" className={dialog.cancelAction} onClick={onClose}>Cancel</button>
          </footer>
        )}
      </section>
    </div>
  );
}

type FuelIssue = Awaited<ReturnType<typeof import('../../lib/fuel-ledger').storageHistory>>[number];

function draftFromIssue(row: FuelIssue, asset: MissingFuelAsset): MissingEntryDraft {
  const operatorNotApplicable = /^n\/?a$/i.test(row.operatorName.trim());
  return {
    issueDate: row.issueDate, litres: String(row.litres),
    assetFuelPercentBefore: String(row.assetFuelPercentBefore ?? ''),
    assetFuelPercentAfter: String(row.assetFuelPercentAfter ?? ''),
    usageMetric: row.assetUsageReading == null ? 'none' : row.assetUsageMetric || defaultMetric(asset),
    usageReading: String(row.assetUsageReading ?? ''),
    operatorNotApplicable, operatorName: operatorNotApplicable ? '' : row.operatorName,
    activityText: row.activityText, workAreaText: row.workAreaText || row.locationText, note: row.note,
  };
}

function editBalance(row: FuelIssue, litres: number | null, treatment: TankBalanceTreatment) {
  if (row.anchored || litres === null) return row.current;
  const original = ['already_reflected', 'not_sure'].includes(row.tankBalanceTreatment) ? 0 : row.litres;
  const revised = treatment === 'not_yet_reflected' ? litres : 0;
  return Math.round((row.current + original - revised) * 1000) / 1000;
}

export function MissingFuelEntryModal({ edit, assetEntryUrl, autoReturn, initialAssetId, historicalAssetId, workChoices, scanHeaders, tankEndpoint, storage, fuelTypeLabel, purchases, assets, addedByLabel, onClose, onExit, onDone = onClose, onLedgerUpdated, onReconcile }: {
  storage: MissingFuelStorage;
  fuelTypeLabel: string;
  edit?: FuelIssue;
  assetEntryUrl?: string;
  autoReturn?: boolean;
  initialAssetId?: string;
  historicalAssetId?: string;
  workChoices?: import('../../lib/fuel-work-choice-options').FuelWorkChoice[];
  scanHeaders?: Record<string, string>;
  tankEndpoint?: string;
  purchases?: TankPurchase[];
  assets: MissingFuelAsset[];
  addedByLabel?: string;

  onClose: () => void;
  onExit: () => void;
  onDone?: () => void;
  onLedgerUpdated: (payload: MissingFuelLedgerPayload) => void;
  onReconcile?: () => void;
}) {
  const eligibleAssets = useMemo(
    () => edit ? assets.filter(asset => asset.id === edit.assetId) : assets.filter((asset) =>
      asset.canReceiveFuel && !asset.workUseExcluded &&
      (asset.disposed ? asset.id === historicalAssetId : asset.isActive !== false)),
    [assets, edit, historicalAssetId],
  );
  const initialAsset = eligibleAssets.find(item => item.id === (edit?.assetId ?? initialAssetId));
  const [step, setStep] = useState<MissingEntryStep>(initialAsset ? 'details' : 'asset');
  const [assetId, setAssetId] = useState(initialAsset?.id || '');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<MissingEntryDraft>(() => edit && initialAsset ? draftFromIssue(edit, initialAsset) : initialAsset ? { ...emptyDraft(), ...(initialAsset.disposalDay ? {issueDate: ''} : {}), usageMetric: defaultMetric(initialAsset) } : emptyDraft());
  const now = useJohannesburgClock();
  const [treatment, setTreatment] = useState<TankBalanceTreatment>(edit ? edit.tankBalanceTreatment || 'not_yet_reflected' : '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [usageMenuOpen, setUsageMenuOpen] = useState(false);
  const usageButtonRef = useRef<HTMLButtonElement>(null);
  const usageOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [idempotencyKey] = useState(() => createIdempotencyKey('missing-fuel'));

  const selectedAsset = useMemo(() => eligibleAssets.find((asset) => asset.id === assetId) ?? null, [assetId, eligibleAssets]);
  const filteredAssets = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return eligibleAssets;
    return eligibleAssets.filter((asset) => [asset.title, asset.brandName, asset.modelName, asset.assetTypeLabel, asset.kind, asset.plateLabel, asset.serialNumber, asset.publicAssetCode].join(' ').toLowerCase().includes(term));
  }, [eligibleAssets, search]);
  const usageOptions = useMemo(() => selectedAsset ? usageOptionsForAsset(selectedAsset) : [], [selectedAsset]);
  useEffect(() => {
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => { document.body.style.overflow = bodyOverflow; document.documentElement.style.overflow = rootOverflow; };
  }, []);
  const selectedUsageOption = usageOptions.find((option) => option.value === draft.usageMetric) ?? usageOptions[0];
  const litres = parseNumber(draft.litres);
  const currentAfterDeduction = tankEndpoint ? 0 : edit ? editBalance(edit, litres, treatment) : treatment === 'not_yet_reflected' && litres !== null ? storage.currentLitres - litres : storage.currentLitres;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isSaving || document.querySelector('dialog[open]')) return;
      if (usageMenuOpen) {
        event.preventDefault();
        setUsageMenuOpen(false);
        return;
      }
      onClose();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!usageMenuOpen) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('[data-backtrack-usage-select="true"]')) setUsageMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isSaving, onClose, usageMenuOpen]);

  function chooseAsset(asset: MissingFuelAsset) {
    guide.reset();
    setAssetId(asset.id);
    setTreatment('');
    if (asset.id !== assetId) {
      setDraft({ ...emptyDraft(), usageMetric: defaultMetric(asset) });
    }
    setUsageMenuOpen(false);
    setError('');
    setStep('details');
  }

  function focusUsageOption(index: number) {
    if (!usageOptions.length) return;
    const normalizedIndex = (index + usageOptions.length) % usageOptions.length;
    window.requestAnimationFrame(() => usageOptionRefs.current[normalizedIndex]?.focus());
  }

  function openUsageMenuAt(index: number) {
    if (usageOptions.length <= 1) return;
    setUsageMenuOpen(true);
    focusUsageOption(index);
  }

  function toggleUsageMenu() {
    if (usageMenuOpen) {
      setUsageMenuOpen(false);
      return;
    }
    const selectedIndex = Math.max(0, usageOptions.findIndex((option) => option.value === draft.usageMetric));
    openUsageMenuAt(selectedIndex);
  }

  function handleUsageButtonKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const selectedIndex = Math.max(0, usageOptions.findIndex((option) => option.value === draft.usageMetric));
    if (event.key === 'Home') openUsageMenuAt(0);
    else if (event.key === 'End') openUsageMenuAt(usageOptions.length - 1);
    else openUsageMenuAt(selectedIndex);
  }

  function handleUsageOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setUsageMenuOpen(false);
      usageButtonRef.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') focusUsageOption(0);
    else if (event.key === 'End') focusUsageOption(usageOptions.length - 1);
    else focusUsageOption(index + (event.key === 'ArrowDown' ? 1 : -1));
  }

  function chooseUsageOption(option: UsageOption) {
    if (option.value !== draft.usageMetric) guide.clearRejection('usageReading');
    setDraft({ ...draft, usageMetric: option.value, usageReading: option.value === draft.usageMetric ? draft.usageReading : '' });
    setUsageMenuOpen(false);
    window.requestAnimationFrame(() => usageButtonRef.current?.focus());
  }

  const disposalDay = selectedAsset?.id === historicalAssetId ? selectedAsset?.disposalDay : undefined;
  const latestIssueDay = disposalDay && disposalDay < now.date ? disposalDay : now.date;
  const stepIndex = issueSteps.indexOf(step);
  const rate = purchases && step === 'review'
    ? tankIssueRate(purchases, storage.id, draft.issueDate, '')
    : null;

  const insufficient = currentAfterDeduction < 0 || (edit != null && storage.capacityLitres != null && currentAfterDeduction > storage.capacityLitres);
  function validateStep(page: MissingEntryStep): FuelErrors {
    const errors: FuelErrors = {};
    if (page === 'details') {
      if (!draft.issueDate || draft.issueDate > latestIssueDay) errors.issueDate = disposalDay
        ? 'Choose a date on or before ' + formatFuelSlipDate(latestIssueDay) + '.' : 'Choose today or an earlier date.';
      if (litres === null || litres <= 0) errors.litres = 'Enter more than 0 litres.';
    }
    if (page === 'levels') return levelErrors(draft);
    if (page === 'usage') {
      const usage = parseNumber(draft.usageReading);
      if (draft.usageMetric !== 'none' && (usage === null || usage < 0)) {
        errors.usageReading = selectedAsset?.usageMetric === 'both'
          ? 'Enter a reading or choose No reading available.'
          : 'Enter a reading or select N/A.';
      } else if (draft.usageMetric === 'percentage' && usage !== null && usage > 100) {
        errors.usageReading = 'Enter a percentage from 0 to 100.';
      }
      if (!draft.operatorNotApplicable && draft.operatorName.trim().length < 2) {
        errors.operatorName = 'Enter at least two characters or select N/A.';
      }
    }
    if (page === 'activity' && (draft.activityText.trim().length < 3 || /^(work|other|general|fuel|activity|n\/?a|none)$/i.test(draft.activityText.trim()))) {
      errors.activityText = 'Choose or describe the specific activity.';
    }
    if (page === 'context' && !draft.workAreaText.trim()) {
      errors.workAreaText = 'Enter the location, route or work area.';
    }
    if (page === 'balance') {
      if (!treatment) errors.treatment = 'Choose how to update the tank balance.';
      else if (insufficient) errors.treatment = currentAfterDeduction > 0 ? 'This change would exceed tank capacity.' : 'Insufficient stock. Choose “I’m not sure” to flag the tank for a balance check.';
    }
    return errors;
  }

  const guide = useFuelGuidance(validateStep(step), step === 'balance' && insufficient);

  const [beforeEdit, setBeforeEdit] = useState<MissingEntryDraft | null>(null);
  function editSection(page:MissingEntryStep, label:string) {
    return <button type="button" className={styles.slipEditSection} aria-label={'Edit ' + label}
      onClick={() => { guide.reset(); setError(''); setBeforeEdit(draft); setStep(page); }}>Edit</button>;
  }

  function advance() {
    if (!selectedAsset) { setStep('asset'); setError('Choose the asset that received the fuel.'); return; }
    if (!guide.validate()) return;
    setUsageMenuOpen(false);
    if (beforeEdit) {
      if (!edit && beforeEdit.litres !== draft.litres) setTreatment('');
      setBeforeEdit(null);
      setStep('review');
      return;
    }
    if (!edit && step !== 'review') setTreatment('');
    setStep(issueSteps[stepIndex + 1]);
  }

  const [duplicateKey,setDuplicateKey] = useState('');
  const fillKey = JSON.stringify([assetId,draft,treatment]);
  useEffect(() => { if (step !== 'balance') setDuplicateKey(''); }, [step]);
  async function saveEntry() {
    if (isSaving) return;
    if (!selectedAsset) { setStep('asset'); setError('Choose the asset that received the fuel.'); return; }
    for (const page of issueSteps) {
      const [first] = Object.keys(validateStep(page));
      if (first) { setStep(page); guide.reject(first); return; }
    }
    if (!guide.validate()) return;

    setIsSaving(true);
    setError('');
    try {
      const payload = {
        ...(assetEntryUrl ? { storageId: storage.id } : {}),
        confirmDuplicate: duplicateKey === fillKey,
        assetId: selectedAsset.id,
        historicalDisposalEntry: selectedAsset.disposed === true && selectedAsset.id === historicalAssetId,
        issueDate: draft.issueDate,
        issueTime: null, issueTimeRecorded: false,
        usageMetric: draft.usageMetric,
        usageReading: draft.usageMetric === 'none' ? null : parseNumber(draft.usageReading),
        assetFuelPercentBefore: parseNumber(draft.assetFuelPercentBefore),
        litres,
        assetFuelPercentAfter: parseNumber(draft.assetFuelPercentAfter),
        operatorName: draft.operatorNotApplicable ? 'N/A' : draft.operatorName,
        workAreaText: draft.workAreaText.trim(),
        note: draft.note,
        activityText: draft.activityText,
        tankBalanceTreatment: treatment,
        idempotencyKey,
      };
      if (edit) {
        const body = new FormData();
        body.set('movement', JSON.stringify({
          confirmDuplicate: payload.confirmDuplicate, action: 'edit', id: edit.id, revision: edit.revision, tankRevision: edit.tankRevision,
          current: edit.current, date: payload.issueDate, litres, total: edit.totalAmount,
          prior: payload.assetFuelPercentBefore, level: payload.assetFuelPercentAfter,
          metric: payload.usageMetric, reading: payload.usageReading, operator: payload.operatorName,
          activity: payload.activityText, place: payload.workAreaText, note: payload.note,
          treatment,
        }));
        const response = await fetch('/api/fuel/storage/' + encodeURIComponent(storage.id) + '/movements', { method: 'POST', body });
        const result = await response.json();
        if (result.duplicate) setDuplicateKey(fillKey);
        if (!response.ok || !result.ok) throw new Error(result.error || 'Could not update fuel use.');
        onLedgerUpdated(result);
        onDone();
        return;
      }
      const response = await fetch(assetEntryUrl ? assetEntryUrl + '&action=save' : tankEndpoint ? tankEndpoint + '?action=missing-entry' : `/api/fuel/storage/${encodeURIComponent(storage.id)}/missing-entry`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...scanHeaders }, body: JSON.stringify(payload),
      });
      const data = await response.json() as MissingFuelLedgerPayload;
      if (!response.ok || !data.ok) {
        if (data.duplicate) setDuplicateKey(fillKey);
        const page = data.field && issueFieldStep[data.field];
        if (page && data.field && data.error) {
          setStep(page);
          guide.reject(data.field, data.error);
          return;
        }
        throw new Error(data.error || 'Unable to save fuel use.');
      }
      onLedgerUpdated(data);
      if (autoReturn) onDone();
      else setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save fuel use.');
    } finally {
      setIsSaving(false);
    }
  }

  const wizardRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (step === 'asset') return;
    const dialog = wizardRef.current;
    if (!dialog) return;
    dialog.scrollTop = 0;
    const body = dialog.querySelector('[data-fuel-slip-scroll-body]');
    if (body) body.scrollTop = 0;
    if (!error && !dialog.querySelector('[aria-invalid="true"]')) dialog.querySelector('h2')?.focus({ preventScroll: true });
  }, [step, error, saved]);

  const metric = selectedAsset?.usageMetric;
  const missingReading = draft.usageMetric === 'none';
  if (edit && !selectedAsset) return <RecordingWizard id="missing-fuel" title="Edit fuel use" step="details"
    subtitle={storage.name} progress={null} busy={false} onClose={onExit}
    actions={<button type="button" className={styles.secondaryButton} onClick={onClose}>Back</button>}>
    <p role="alert">The original asset is unavailable. Refresh the history and try again.</p>
  </RecordingWizard>;
  if (!saved && step !== 'asset') {
    return (
      <RecordingWizard
        formRef={wizardRef}
        id="missing-fuel"
        title={step === 'review' ? 'Review fuel use' : edit ? 'Edit fuel use' : 'Record fuel use'}
        step={step}
        progress={<RecordingProgress index={stepIndex - 1} count={issueSteps.length - 1} />}
        question={step === 'review' ? undefined : step === 'usage' && metric === 'none' ? 'Who filled up?' : issueQuestions[step]}
        subtitle={step === 'review' ? selectedAsset?.title : <>{selectedAsset?.title} · {storage.name}</>}
        busy={isSaving}
        onClose={onExit}
        actions={<>
          <button type="button" className={`${styles.secondaryButton} ${wizardStyles.secondaryAction}`} disabled={isSaving} onClick={() => {
            guide.reset();
            setError('');
            setUsageMenuOpen(false);
            if (beforeEdit) { setDraft(beforeEdit); setBeforeEdit(null); setStep('review'); return; }
            if (initialAsset && issueSteps[stepIndex - 1] === 'asset') { onClose(); return; }
            setStep(issueSteps[stepIndex - 1]);
          }}>{beforeEdit ? 'Cancel edit' : 'Back'}</button>
          {step === 'balance' ? (
            <button type="button" className={`${styles.primaryButton} ${wizardStyles.primaryAction} ${guide.action}`} onClick={() => void saveEntry()}
              disabled={isSaving || insufficient}>{isSaving ? 'Saving...' : duplicateKey === fillKey ? 'Save separate fill' : edit ? 'Save changes' : 'Save entry'}</button>
          ) : <button type="button" className={`${styles.primaryButton} ${wizardStyles.primaryAction} ${guide.action}`} onClick={advance}>{beforeEdit ? 'Return to review' : 'Next'}</button>}
        </>}
      >
        {error && <div className={styles.fuelSlipValidationNotice} role="alert">{error}</div>}
        {step === 'details' && selectedAsset ? (
          <section className={styles.invoiceFormCard}>
            <div className={`${styles.formGrid} ${styles.fuelUsageGrid} ${styles.issueDetails}`}>
              <label>
                <span className={styles.fuelEntryLabel}>Date issued</span>
                {disposalDay && <small>On or before {formatFuelSlipDate(disposalDay)} (disposal date)</small>}
                <DateInput {...guide.field('issueDate')} aria-label="Date issued" value={draft.issueDate} max={latestIssueDay}
                  onValueChange={issueDate => { guide.clearRejection('issueDate', 'usageReading'); setDraft({ ...draft, issueDate }); }} />
                {guide.hint('issueDate')}
              </label>
              <label>
                <span className={styles.fuelEntryLabel}>Litres issued</span>
                <span className={styles.fuelEntryInput}><StorageFieldIcon kind="capacity" />
                  <input {...guide.field('litres')} aria-label="Litres issued" type="number" inputMode="decimal" min="0.001" step="0.001" value={draft.litres} onChange={event => setDraft({ ...draft, litres: event.target.value })} />
                </span>
                {guide.hint('litres')}
              </label>
              <label>
                <span className={styles.fuelEntryLabel}>Fuel type</span>
                <span className={styles.fuelEntryInput}><StorageFieldIcon kind="fuel" /><input readOnly value={fuelTypeLabel} /></span>
              </label>
            </div>
            {!tankEndpoint && <p className={styles.pastHint} role="status">{formatLitres(storage.currentLitres)} available
              {!edit && litres !== null && litres > storage.currentLitres && ' · Not enough to deduct now. Check the litres or confirm whether this was already deducted.'}</p>}
          </section>
        ) : null}
        {step === 'levels' && <section className={styles.invoiceFormCard}>
          <FuelLevelFields draft={draft} guide={guide} onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
        </section>}
        {step === 'usage' && selectedAsset && (
          <section className={styles.invoiceFormCard}>
            <div className={`${styles.formGrid} ${styles.fuelUsageGrid}`}>
              {metric !== 'none' && <div>
                {metric === 'both' ? (
                  <div
                    className={`${styles.backtrackUsageSelect} ${usageMenuOpen ? styles.backtrackUsageSelectOpen : ''}`}
                    data-backtrack-usage-select="true"
                    onBlur={(event) => {
                      const nextTarget = event.relatedTarget instanceof Node ? event.relatedTarget : null;
                      if (!(nextTarget instanceof Element && nextTarget.closest('[data-backtrack-usage-select="true"]'))) setUsageMenuOpen(false);
                    }}
                  >
                    <button
                      type="button"
                      ref={usageButtonRef}
                      className={`${styles.backtrackUsageSelectButton} ${usageMenuOpen ? styles.backtrackUsageSelectButtonOpen : ''}`}
                      onClick={toggleUsageMenu}
                      onKeyDown={handleUsageButtonKeyDown}
                      disabled={usageOptions.length <= 1}
                      aria-haspopup="listbox"
                      aria-expanded={usageMenuOpen}
                    >
                      <span>{selectedUsageOption?.label ?? 'Choose the saved usage type'}</span>
                      <ChevronDownIcon />
                    </button>
                    {usageMenuOpen ? (
                      <DropdownOverlay data-backtrack-usage-select="true" className={styles.backtrackUsageSelectMenu} role="listbox" aria-label="Usage for this fuel issue">
                        {usageOptions.map((option, index) => {
                          const isSelected = option.value === draft.usageMetric;
                          return (
                            <button
                              type="button"
                              key={option.value}
                              ref={(element) => { usageOptionRefs.current[index] = element; }}
                              className={`${styles.backtrackUsageOption} ${isSelected ? styles.backtrackUsageOptionActive : ''}`}
                              onClick={() => chooseUsageOption(option)}
                              onKeyDown={(event) => handleUsageOptionKeyDown(event, index)}
                              role="option"
                              aria-selected={isSelected}
                            >
                              <span><strong>{option.label}</strong><small>{option.description}</small></span>
                              {isSelected ? <CheckIcon /> : null}
                            </button>
                          );
                        })}
                      </DropdownOverlay>
                    ) : null}
                  </div>
                ) : <div className={styles.fuelUsageLabel}>
                  <label htmlFor="issue-reading">{metric === 'hours' ? 'Engine hours' : metric === 'km' ? 'Odometer (km)' : metric === 'percentage' ? 'Life worked (%)' : 'Usage'} at refuelling</label>
                </div>}
                <span className={`${styles.fuelEntryInput} ${metric !== 'both' ? styles.fuelInputWithNa : ''}`}>
                  <FuelSlipDetailIcon kind={draft.usageMetric === 'hours' || metric === 'hours' ? 'updated' : 'gauge'} />
                  <input {...guide.field('usageReading')} id="issue-reading" aria-label="Reading at refuelling" type="number" inputMode="decimal" min="0" max={draft.usageMetric === 'percentage' ? 100 : undefined}
                    step="0.01" value={draft.usageReading} placeholder={missingReading ? 'N/A' : undefined} disabled={missingReading}
                    onChange={event => { guide.clearRejection('usageReading'); setError(''); setDraft({ ...draft, usageReading: event.target.value }); }} />
                  {metric !== 'both' && (
                    <button type="button" className={styles.fuelUsageNa} aria-label="Mark usage as not applicable" aria-pressed={missingReading}
                      onClick={() => { guide.clearRejection('usageReading'); setDraft({ ...draft, usageMetric: missingReading ? defaultMetric(selectedAsset) : 'none', usageReading: '' }); }}>N/A</button>
                  )}
                </span>
                {guide.hint('usageReading')}
                <div className={styles.pastHint}>Latest reading {savedUsageText(selectedAsset)}</div>
                {!missingReading && selectedAsset.hours != null && ['km','hours'].includes(draft.usageMetric) &&
                  draft.issueDate === now.date && draft.usageReading && Number(draft.usageReading) < selectedAsset.hours &&
                  <p role="status" className={styles.fuelWatch}>Below the latest reading. Check the date and meter before continuing.</p>}
              </div>}
              <div>
                <div className={styles.fuelUsageLabel}><label htmlFor="issue-operator">Operator / manager name</label></div>
                <span className={`${styles.fuelEntryInput} ${styles.fuelInputWithNa}`}>
                  <FuelSlipDetailIcon kind="operator" />
                  <input {...guide.field('operatorName')} id="issue-operator" placeholder="Enter name" maxLength={100} disabled={draft.operatorNotApplicable}
                    value={draft.operatorNotApplicable ? 'N/A' : draft.operatorName}
                    onChange={event => setDraft({ ...draft, operatorName: event.target.value })} />
                  <button type="button" className={styles.fuelUsageNa} aria-label="Mark operator as not applicable" aria-pressed={draft.operatorNotApplicable}
                    onClick={() => setDraft({ ...draft, operatorNotApplicable: !draft.operatorNotApplicable })}>N/A</button>
                </span>
                {guide.hint('operatorName')}
              </div>
            </div>
          </section>
        )}
        {step === 'activity' && selectedAsset && (
          <section className={styles.invoiceFormCard}>
            <FuelWorkField guided asset={selectedAsset} choices={workChoices} value={draft.activityText} guidance={guide}
              onChange={activityText => setDraft({ ...draft, activityText })} />
            {guide.hint('activityText')}
          </section>
        )}
        {step === 'context' && (
          <section className={styles.invoiceFormCard}>
            <RecordingContext draft={draft} guide={guide} onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
          </section>
        )}
        {step === 'review' && selectedAsset ? (
          <>
            <div className={styles.slipPurchase}>
              <div><strong>{storage.name}</strong><span>{formatFuelSlipDate(draft.issueDate)}</span></div>
              <div><strong>{formatLitres(litres)} {fuelTypeLabel}</strong>
                {!tankEndpoint && <span>{edit ? (insufficient ? 'Check tank balance' : formatLitres(currentAfterDeduction) + ' after edit') : litres != null && litres <= storage.currentLitres ? formatLitres(storage.currentLitres - litres) + ' if deducted' : 'Insufficient stock to deduct'}</span>}</div>
              {!tankEndpoint && <strong>{formatLitres(storage.currentLitres)} available</strong>}
              {editSection('details','date and litres')}
            </div>
            <dl className={styles.slipReviewGrid}>
              <div><dt>Fuel levels {editSection('levels','fuel levels')}</dt><dd>{draft.assetFuelPercentBefore}% → {draft.assetFuelPercentAfter}%</dd></div>
              <div><dt>Usage / operator {editSection('usage','usage and operator')}</dt>
                <dd>{[!missingReading && formatNumber(parseNumber(draft.usageReading), 2) + ' ' + usageUnit(draft.usageMetric),
                  !draft.operatorNotApplicable && draft.operatorName].filter(Boolean).join(' · ') || 'N/A'}</dd></div>
              <div><dt>Activity {editSection('activity','activity')}</dt><dd>{draft.activityText}</dd></div>
              <div><dt>Location {editSection('context','location and notes')}</dt><dd>{draft.workAreaText}{draft.note && <small>Notes · {draft.note}</small>}</dd></div>
              {edit?.totalAmount != null ? <div><dt>Recorded fuel value</dt><dd>{formatCurrency(edit.totalAmount)}</dd></div> : rate !== null && litres !== null && <div><dt>Estimated cost · last recorded purchase</dt><dd>{formatCurrency(rate * litres)} ({formatCurrency(rate)}/L)</dd></div>}
            </dl>
          </>
        ) : null}
        {step === 'balance' && (
          <section className={styles.invoiceFormCard}>
            <div {...guide.field('treatment', styles.pastChoices, { choice: true })} role="group" aria-label="Tank balance decision">
              <button type="button" className={!treatment ? fuelNext : undefined} disabled={isSaving} aria-pressed={treatment === 'not_yet_reflected'} onClick={() => { setTreatment('not_yet_reflected'); setError(''); }}>Yes, deduct {formatLitres(litres)}</button>
              <button type="button" className={!treatment ? fuelNext : undefined} disabled={isSaving} aria-pressed={treatment === 'already_reflected'} onClick={() => { guide.clearRejection('treatment'); setTreatment('already_reflected'); setError(''); }}>No, already deducted</button>
              <button type="button" className={!treatment ? fuelNext : undefined} disabled={isSaving} aria-pressed={treatment === 'not_sure'} onClick={() => { guide.clearRejection('treatment'); setTreatment('not_sure'); setError(''); }}>I’m not sure</button>
            </div>
            {guide.hint('treatment')}
            <div aria-live="polite">
              {!tankEndpoint && <div className={styles.tankPreview}>
                <svg viewBox="0 0 64 40" aria-hidden="true"><rect x="3" y="7" width="58" height="27" rx="13"/><path d="M16 7v27M48 7v27M28 7V3h8v4M16 34v4M48 34v4"/></svg>
                <div>Current balance<strong>{formatLitres(storage.currentLitres)}</strong></div>
                <span aria-hidden="true">⟶</span>
                <div>New balance<strong>{!treatment || insufficient ? '—' : formatLitres(currentAfterDeduction)}</strong></div>
              </div>}
              {edit?.anchored && <p>A later tank reading fixes the current balance.</p>}
              {edit && !edit.anchored && <p>This replaces the original {formatLitres(edit.litres)} entry.</p>}
              {treatment === 'not_sure' && !edit && <p>The tank balance will stay unchanged and be flagged for a balance check.</p>}
            </div>
          </section>
        )}
      </RecordingWizard>
    );
  }

  const footer = saved ? (
    <div className={`${styles.missingEntryFooter} ${styles.missingEntrySuccessFooter}`}>
      <button type="button" className={styles.primaryButton} onClick={onDone}>Done</button>
    </div>
  ) : (
    <div className={styles.missingEntryFooter} data-asset-choice-footer="true">
      <button type="button" className={styles.secondaryButton} onClick={onClose}>Cancel</button>
    </div>
  );

  return (
    <div className={`${styles.fuelSlipFlowBackdrop} ${styles.desktopMissingEntryModal} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true" aria-labelledby="missing-fuel-title">
      <div className={`${styles.missingEntryModal} ${saved ? styles.missingEntrySuccessModal : ''} ${styles.accountFuelModal} ${accountStyles.modalTheme} ${step === 'asset' && !saved ? pickerStyles.modal : ''}`} data-asset-choice-modal={step === 'asset' && !saved ? 'true' : undefined}>
        {!saved && step === 'asset' && <StepFeedback label="Choose an asset" />}
        <header className={styles.missingEntryHeader} data-asset-choice-header={step === 'asset' && !saved ? 'true' : undefined}>
          <div><h2 id="missing-fuel-title">Record fuel use</h2><p>{step === 'asset' ? 'Choose an asset' : selectedAsset?.title} • {storage.name}</p></div>
          <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={onExit} disabled={isSaving} aria-label="Close fuel use" data-modal-close="true"><span aria-hidden="true">×</span></button>
        </header>

        <div className={step === 'asset' && !saved ? pickerStyles.contents : styles.missingEntryScrollBody}>
          {saved ? (
            <section className={styles.missingEntrySuccess}>
              <span className={styles.successIcon}><CheckIcon /></span>
              <h3>Fuel use saved</h3>
              <p>This fuel use has been added to the ledger.</p>
            </section>
          ) : (
            <>
              {error ? <div className={styles.missingEntryError} role="alert">{error}</div> : null}

              {step === 'asset' ? (
                <section className={pickerStyles.contents}>
                  <div className={`${styles.pickerToolbar} ${styles.backtrackPickerToolbar}`} data-asset-choice-toolbar="true">
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search assets..." aria-label="Search eligible assets" />
                    <button type="button" className={styles.secondaryButton} onClick={() => setSearch('')}>Clear</button>
                  </div>
                  <div className={`${styles.assetList} ${styles.backtrackAssetList}`} data-asset-choice-list="true">
                    {filteredAssets.map((asset) => (
                      <button key={asset.id} type="button" className={styles.assetRow} data-asset-choice-row="true" onClick={() => chooseAsset(asset)}>
                        <span className={styles.assetInfo} data-asset-choice-copy="true">
                          <strong>{asset.title}</strong>
                          {asset.detailLine && <small data-asset-choice-meta="true">{asset.detailLine}</small>}
                          <AssetPickerDetail>{assetPickerDetail(asset)}</AssetPickerDetail>
                          <AssetSerialNumber value={asset.serialNumber} />
                        </span>
                        <span data-asset-choice-value="true"><AssetChooseIcon /></span>
                      </button>
                    ))}
                    {!filteredAssets.length ? <div className={styles.emptyState}>No matching included assets found.</div> : null}
                  </div>
                </section>
              ) : null}

            </>
          )}
        </div>
        {footer}
      </div>
    </div>
  );
}

export function ReconcileFuelBalanceModal({ readingOnly = false, fuelTypeLabel, scanHeaders, tankEndpoint, storage, onClose, onExit, onDone = onClose, onLedgerUpdated }: {
  readingOnly?: boolean;
  fuelTypeLabel?: string;
  scanHeaders?: Record<string, string>;
  tankEndpoint?: string;
  storage: MissingFuelStorage;

  onClose: () => void;
  onExit: () => void;
  onDone?: () => void;
  onLedgerUpdated: (payload: MissingFuelLedgerPayload) => void;
}) {
  const now = useJohannesburgClock();
  const [draft, setDraft] = useState<ReconcileDraft>({ currentLitres: '', measurementDate: now.date, measurementTime: '', note: '' });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey] = useState(() => createIdempotencyKey(readingOnly ? 'fuel-dip' : 'fuel-reconciliation'));
  const [openingLitres] = useState(storage.currentLitres);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !isSaving) onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isSaving, onClose]);

  const currentLitres = parseNumber(draft.currentLitres);
  const errors: FuelErrors = {};
  if (currentLitres === null || currentLitres < 0) errors.currentLitres = 'Enter the measured litres, including zero if empty.';
  else if (storage.capacityLitres != null && currentLitres > storage.capacityLitres) errors.currentLitres = `Enter no more than ${formatLitres(storage.capacityLitres)}.`;
  if (!readingOnly) {
    if (!draft.measurementDate || draft.measurementDate > now.date) errors.measurementDate = 'Choose today or an earlier date.';
    if (!draft.measurementTime) errors.measurementTime = 'Enter the measurement time.';
    else if (draft.measurementDate === now.date && draft.measurementTime > now.time) errors.measurementTime = 'Choose the current time or an earlier measurement time.';
  }
  const guide = useFuelGuidance(errors);

  async function save() {
    if (isSaving || !guide.validate()) return;
    setIsSaving(true); setError('');
    try {
      const endpoint = '/api/fuel/storage/' + encodeURIComponent(storage.id);
      const response = await fetch(tankEndpoint ? tankEndpoint + '?action=reading' : readingOnly ? endpoint + '/stock' : endpoint + '/reconcile', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...scanHeaders },
        body: JSON.stringify(tankEndpoint
          ? { currentLitres, revision: storage.updatedAtIso, note: draft.note, clientEventId: idempotencyKey }
          : readingOnly
          ? { mode: 'dip', currentLitres, expectedCurrentLitres: openingLitres, note: draft.note, clientEventId: idempotencyKey }
          : { currentLitres, measurementDate: draft.measurementDate, measurementTime: draft.measurementTime, note: draft.note, idempotencyKey }),
      });
      const data = await response.json() as MissingFuelLedgerPayload;
      if (!response.ok || !data.ok) {
        if (data.error && (data.field === 'currentLitres' || data.field === 'measurementDate' || data.field === 'measurementTime')) {
          guide.reject(data.field, data.error);
          return;
        }
        throw new Error(data.error || 'Failed to reconcile the tank balance.');
      }
      onLedgerUpdated(data); onDone();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Failed to reconcile the tank balance.'); }
    finally { setIsSaving(false); }
  }

  return (
    <div className={`${styles.fuelSlipFlowBackdrop} ${styles.accountFuelBackdrop}`} data-fuel-recording data-website-overlay role="dialog" aria-modal="true" aria-labelledby="reconcile-fuel-title">
      <div data-tank-reading={readingOnly || undefined} className={`${styles.reconcileBalanceModal} ${styles.accountFuelModal} ${accountStyles.modalTheme}`}>
        <header className={styles.missingEntryHeader}>
          <div>
            {!readingOnly && <span className={styles.missingEntryEyebrow}>Physical reconciliation</span>}
            <h2 id="reconcile-fuel-title">{readingOnly ? 'Record physical reading' : 'Reconcile Balance'}</h2>
            {readingOnly ? (
              <p className={styles.tankSummary}>
                <span>{storage.name}</span>
                <span>{fuelTypeLabel ?? storage.fuelType}</span>
                {!tankEndpoint && <strong>{formatLitres(storage.currentLitres)} available</strong>}
                {!tankEndpoint && storage.capacityLitres !== null && <span>{formatLitres(storage.capacityLitres)} capacity</span>}
              </p>
            ) : <p>{storage.name}</p>}
          </div>
          <button type="button" className={`${styles.closeButton} ${styles.accountFuelClose} ${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={onExit} disabled={isSaving} aria-label={readingOnly ? "Close physical reading" : "Close reconciliation"} data-modal-close="true"><span aria-hidden="true">×</span></button></header>
        <div className={styles.missingEntryScrollBody}>
          {!readingOnly && <div className={styles.balanceWarningBox}><WarningIcon /><div><strong>Balance needs checking</strong><span>{storage.balanceCheckReason || 'Measure the tank physically before replacing the recorded current balance.'}</span></div></div>}
          {error ? <div className={styles.missingEntryError} role="alert">{error}</div> : null}
          {!readingOnly && <div className={styles.reconcileCurrentCard}><span>Current book balance</span><strong>{formatLitres(storage.currentLitres)}</strong><small>Fixed capacity: {formatLitres(storage.capacityLitres)}</small></div>}
          <div className={styles.missingFormGrid}>
            <label>
              <span>{readingOnly ? 'Measured fuel level (L)' : 'Physically measured current litres *'}</span>
              <div className={styles.inputWithSuffix}>
                {readingOnly && <IconBase><path d="M3 15 15 3l6 6L9 21zM6 12l3 3m0-6 2 2m1-5 3 3"/></IconBase>}
                <input placeholder={readingOnly ? 'Enter measured litres' : undefined} {...guide.field('currentLitres')} type="number" min="0" max={storage.capacityLitres ?? undefined} step="0.001" value={draft.currentLitres} onChange={(event) => setDraft({ ...draft, currentLitres: event.target.value })} /><em>L</em></div>{guide.hint('currentLitres')}</label>
            {!readingOnly && <><label><span>Measurement date *</span><DateInput {...guide.field('measurementDate')} max={now.date} value={draft.measurementDate}
              onValueChange={measurementDate => { guide.clearRejection('measurementDate', 'measurementTime'); setDraft({ ...draft, measurementDate }); }} />{guide.hint('measurementDate')}</label>
            <label><span>Measurement time *</span><input {...guide.field('measurementTime')} type="time" max={draft.measurementDate === now.date ? now.time : undefined}
              value={draft.measurementTime} onChange={(event) => setDraft({ ...draft, measurementTime: event.target.value })} />{guide.hint('measurementTime')}</label></>}
            <label className={styles.fullWidthField}><span>{readingOnly ? 'Notes (optional)' : 'Reconciliation note'}</span><textarea {...guide.field('note')} rows={3} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder={readingOnly ? 'Add a note' : 'Optional measurement note'} /></label>
          </div>
          {readingOnly ? <div className={styles.readingNotice}>
            <IconBase><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></IconBase>
            Saving sets the tank balance to this reading and records the current date and time.
          </div>
            : <div className={styles.lateEntryAuditNotice}><strong>Separate audit event</strong><span>Saving creates a present-day reconciliation record with the previous and new current litres. It does not create or count another fuel issue.</span></div>}
        </div>
        <div className={styles.missingEntryFooter}><button type="button" className={styles.secondaryButton} onClick={onClose} disabled={isSaving}>Cancel</button><button type="button" className={`${styles.primaryButton} ${styles.backtrackPrimaryButton} ${guide.action}`} onClick={() => void save()} disabled={isSaving}>{isSaving ? 'Saving...' : readingOnly ? 'Save reading' : 'Save Reconciliation'}</button></div>
      </div>
    </div>
  );
}
