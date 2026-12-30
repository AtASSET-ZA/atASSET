'use client';
import { RecordingProgress } from '../app/fuel/recording-fields';
import SuggestionInput from './SuggestionInput';
import { completionOptions, completedSnapshot, matchesWork, partKey } from '../lib/completed-work';
import CompletionReview from './CompletionReview';
import CheckResult, { type Finding } from './CheckResult';
import MaintenanceFeedback from './MaintenanceFeedback';
import { useVisibleRows } from './useVisibleRows';
import { maintenanceUnit, nextMaintenancePreview } from '../lib/maintenance-units';
import { assetDetailLine, assetDisplayFacts } from '../lib/asset-display-details';
import { sameAssetPart, type PartsData } from '../lib/asset-parts';
import DateInput from './DateInput';
import ServiceWorkItem, { type ServiceWorkDetail } from './ServiceWorkItem';

import { useEffect, useRef, useMemo, useState, type KeyboardEvent, type FormEvent } from 'react';
import {
  buildMaintenanceCompletionNote,
  checkedOptionsForProfile,
  resolveAssetServiceProfile,
  servicedOptionsForProfile,
} from '../lib/maintenance-service-guidelines';
import styles from './DesktopServiceModal.module.css';
import MaintenanceEntryChoice from './MaintenanceEntryChoice';
import CostDetailIcon from './CostDetailIcon';
import dialogStyles from './MaintenanceDialog.module.css';
import { useAssetChecklistItems } from '../lib/use-asset-checklist-items';
import { useMaintenanceChecklist } from '../lib/use-maintenance-checklist';
import { checklistOptions, buildMaintenanceWorkSnapshot, buildCustomMaintenanceWorkSnapshot, type MaintenanceIdentity, type MaintenanceWorkSnapshot } from '../lib/maintenance-catalogue';

export type DesktopServiceCompletion = {
  completedAt: string;
  completedUsage: number | null;
  completedNotes: string;
  completedBy: string;
  linkToScheduledMaintenance?: boolean;
  continueSchedule?: boolean;
  clientEventId: string;
  maintenanceWork?: MaintenanceWorkSnapshot[];
};

export type DesktopServiceRecord = {
  brief?: import('../lib/workshop-job').Brief;
  assetId?: string;
  id: string;
  assetTitle: string;
  maintenanceIdentity?: MaintenanceIdentity;
  assetKind: string;
  assetCategoryLabel?: string | null;
  assetYearModel?: number | null;
  assetCondition?: string | null;
  assetMeta?: string | null;
  problemRepair?: boolean;
  maintenanceType: 'service' | 'checkup';
  readingWarning?:string;
  calendarLimit?: {months:number|null;alertDays:number}|null;
  triggerType?: 'date' | 'usage';
  dueDate?: string | null;
  dueUsage?: number | null;
  title: string;
  currentUsage: number | null;
  usageMetric: 'hours' | 'km' | 'percentage' | null;
  assetUsageMetric?: 'hours' | 'km' | 'percentage' | null;
  assignedName?: string | null;
  recurringEnabled?: boolean;
  recurringIntervalValue?: number | null;
  recurringIntervalUnit?: string | null;
};

import type {TaskSelection} from '../lib/maintenance-selection';
import {useMaintenanceExit} from './useMaintenanceExit';

type Props = {
  initialTasks?:TaskSelection;
  uploadFindingPhotos?: (files: File[]) => Promise<string[]>;
  allowFindingPhotos?: boolean;
  workshopDefaults?: boolean;
  findingEndpoint?: string;
  initialOperatorName?: string;
  canUpdateUsage?: boolean;
  checklistEndpoint?: string;
  partsEndpoint?: string;
  record: DesktopServiceRecord;
  busy?: boolean;
  canManageSchedule?: boolean;
  pastIntervals?: boolean;
  askScheduleLink?: boolean;
  reviewSchedule?: () => void;
  pendingAcceptance?: boolean;
  dealerAppMode?: boolean;
  standalone?: boolean;
  onBack?: () => void;
  onClose: () => void;
  onSubmit: (completion: DesktopServiceCompletion) => void | Promise<void>;
};

function todayInputValue(): string {
  return new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
}

function intervalLabel(record: DesktopServiceRecord): string {
  if (!record.recurringEnabled || !record.recurringIntervalValue || !record.recurringIntervalUnit) return '';
  const value = record.recurringIntervalValue;
  const interval = maintenanceUnit(record.recurringIntervalUnit, value);
  const unit = value === 1 ? interval.replace(/s$/, '') : interval;
  return `Every ${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })} ${unit}` + (record.calendarLimit?.months ? " or "+record.calendarLimit.months+" months" : "");
}

function CloseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 6.5 11 11m0-11-11 11" /></svg>;
}

function serviceAssetDetails(record: DesktopServiceRecord): string {
  if (record.assetMeta != null) return record.assetMeta;
  const metric = record.assetUsageMetric ?? record.usageMetric;
  const usage = record.currentUsage != null && metric
    ? `${record.currentUsage.toLocaleString('en-ZA')} ${maintenanceUnit(metric, record.currentUsage)}`
    : '';
  const condition = record.assetCondition?.replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  return assetDetailLine(assetDisplayFacts({ yearModel: record.assetYearModel, usage, condition }));
}

export default function DesktopServiceModal({
  uploadFindingPhotos,
  workshopDefaults=false, findingEndpoint,
  allowFindingPhotos = false,
  initialOperatorName,
  record, initialTasks,
  canUpdateUsage = true,
  busy: submitting = false,
  canManageSchedule = true,
  pastIntervals = false,
  askScheduleLink = false,
  reviewSchedule, pendingAcceptance = false,
  checklistEndpoint,
  dealerAppMode = false,
  standalone = false,
  onBack,
  onClose,
  partsEndpoint,
  onSubmit,
}: Props) {
  const assetDetails = serviceAssetDetails(record).replace(/\bUsage:/, 'Current usage:').replace(/(\d)\s+%/g, '$1%');
  const [savingPart, setSavingPart] = useState(false);
  const busy = submitting || savingPart;
  const [partsData, setPartsData] = useState<PartsData | null>(null);
  const [loadingParts, setLoadingParts] = useState(false);
  const [partsError, setPartsError] = useState('');
  const [partsReload, setPartsReload] = useState(0);
  const [workDetails, setWorkDetails] = useState<Record<string, ServiceWorkDetail>>({});
  const [workEditor, setWorkEditor] = useState<string | null>(null);
  const referenceEndpoint = partsEndpoint || (!dealerAppMode && !checklistEndpoint && record.assetId ? `/api/asset-register/${record.assetId}/parts` : undefined);
  useEffect(() => {
    setPartsData(null);
    setPartsError('');
    setLoadingParts(!!referenceEndpoint);
    if (!referenceEndpoint) return;
    const controller = new AbortController();
    fetch(referenceEndpoint, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: PartsData = await response.json();
        if (!controller.signal.aborted) setPartsData(data);
      })
      .catch(() => { if (!controller.signal.aborted) setPartsError('Could not load saved parts.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingParts(false); });
    return () => controller.abort();
  }, [referenceEndpoint, partsReload]);

  async function saveReferencePart(key: string, part: ServiceWorkDetail['parts'][number]) {
    if (!referenceEndpoint || !partsData?.canAdd) throw new Error('Cannot save to this asset’s parts list.');
    if (partsData.parts.some(existing => sameAssetPart(existing, part))) return;
    const itemKey = partsData.suggestions.some(item => item.id === key) ? key : 'other';
    setSavingPart(true);
    try {
      const response = await fetch(referenceEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...part, itemKey, requestId: crypto.randomUUID(), reuseExisting: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not save the part. Try again.');
      if (partsData.canView) setPartsReload(current => current + 1);
    } finally {
      setSavingPart(false);
    }
  }
  const mode = record.maintenanceType === 'checkup' ? 'checked' : 'serviced';
  const profile = useMemo(() => resolveAssetServiceProfile({
    title: record.assetTitle,
    kind: record.assetKind,
    categoryLabel: record.assetCategoryLabel,
    usageMetric: record.usageMetric ?? record.assetUsageMetric,
  }), [record.assetCategoryLabel, record.assetKind, record.assetTitle, record.assetUsageMetric, record.usageMetric]);
  const [workSearch,setWorkSearch]=useState('');
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const baseChecklist = useMaintenanceChecklist(record, selectedItems.length > 0);
  const savedChecklist = useAssetChecklistItems((dealerAppMode && !checklistEndpoint) ? undefined : record.assetId, checklistEndpoint);
  const checklist = { ...baseChecklist, customItems: savedChecklist.items };
  const repairChecklist = { ...checklist, items: [] };
  const repairOptions = mode === 'serviced' ? checklistOptions(repairChecklist, 'repaired') : [];
  const options = [...(checklist.items.length || checklist.customItems.length ? completionOptions(checklist, mode) : (mode === 'checked' ? checkedOptionsForProfile(profile) : servicedOptionsForProfile(profile)).map((option, index) => ({ ...option, id: `fallback_${index}` }))), ...repairOptions];
  const today = todayInputValue();
  const [completedAt, setCompletedAt] = useState(pastIntervals ? '' : today);
  const [completedUsage, setCompletedUsage] = useState(pastIntervals || standalone || record.readingWarning || record.currentUsage === null ? '' : String(record.currentUsage));
  const [technicians,setTechnicians]=useState<string[]>([]);
  const [company, setCompany] = useState('');
  const companyTouched=useRef(false);
  useEffect(()=>{
    if(!workshopDefaults)return;
    const controller=new AbortController();
    fetch('/api/dealer/maintenance/workshop-profile',{cache:'no-store',signal:controller.signal})
      .then(async response=>response.ok ? response.json() : null).then(data=>{
        if(!data || controller.signal.aborted)return;
        if(!companyTouched.current && data.company)setCompany(data.company);
        setTechnicians(data.names || []);
      }).catch(()=>{ /* Manual entry is always available. */ });
    return ()=>controller.abort();
  },[workshopDefaults]);
  const [mechanic, setMechanic] = useState(initialOperatorName || (record.maintenanceType === 'checkup' && !workshopDefaults && record.assignedName!=='External workshop' ? record.assignedName?.trim() || '' : ''));
  const [ownItem, setOwnItem] = useState('');
  const [customItems, setCustomItems] = useState<string[]>([]);
  const initialised = useRef(false);
  const touched = useRef(false);
  const exit = useMaintenanceExit();
  function dismiss(next=onClose) {
    if(!busy) exit.request(touched.current, next);
  }
  useEffect(()=>{
    if (!initialTasks || initialised.current || savedChecklist.loading || savedChecklist.error) return;
    initialised.current=true;
    // Checklist wording can differ from the corresponding completed action.
    // Keep unmatched custom labels visible and editable, never mark results good.
    const labels = initialTasks.items.map(item =>
      options.find(option=>option.id===item.id)?.label ?? item.label);
    setCustomItems(labels.filter(label=>!options.some(option=>option.label===label)));
    setSelectedItems([...new Set(labels)]);
  },[initialTasks,options,savedChecklist.loading,savedChecklist.error]);
  const [inHouse, setInHouse] = useState(mode === 'checked' && !workshopDefaults);
  const [error, setError] = useState('');
  const [attempt,setAttempt] = useState<{message:string; field:string} | null>(null);
  const [stage, setStage] = useState(1);
  const rowLimit = useVisibleRows(workEditor || (mode === 'checked' && selectedItems.length > 0) ? 0 : 7);
  const stageRef = useRef<HTMLDivElement>(null);
  const [clientEventId] = useState(() => globalThis.crypto.randomUUID());
  const [scheduleDecision, setScheduleDecision] = useState<
    'scheduled' | 'separate' | null
  >(askScheduleLink ? null : 'scheduled');
  const [continueSchedule, setContinueSchedule] = useState(true);
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; if (trigger?.isConnected) trigger.focus(); };
  }, []);
  useEffect(() => { dialogRef.current?.focus(); }, [scheduleDecision]);
  // Keep the inline editor in the scrollable checklist and isolate its controls.
  const editorTrigger = useRef<HTMLElement | null>(null);
  function changeEditor(next: string | null) {
    if (next && document.activeElement instanceof HTMLElement) editorTrigger.current = document.activeElement;
    setWorkEditor(next);
    setError('');
  }
  useEffect(() => {
    if (!workEditor) {
      editorTrigger.current?.focus({ preventScroll: true });
      editorTrigger.current = null;
      return;
    }
    const editor = stageRef.current?.querySelector<HTMLElement>('[data-keyboard-flow]');
    if (!editor) { setWorkEditor(null); return; }
    editor.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    editor.scrollIntoView({ block: 'nearest' });
  }, [workEditor]);
  function backgroundRef(element: HTMLElement | null) {
    if (element) element.inert = !!workEditor;
  }
  function dialogKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !busy) {
      event.preventDefault();
      event.stopPropagation();
      if (workEditor) changeEditor(null);
      else dismiss();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, a[href]') ?? []).filter(element => !element.closest('[inert]') && element.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  const previousChoice = useRef<'scheduled' | 'separate' | null>(null);
  useEffect(() => { stageRef.current?.scrollTo(0, 0); stageRef.current?.focus(); }, [stage, scheduleDecision]);
  function chooseSchedule(value: 'scheduled' | 'separate') {
    if (value !== previousChoice.current) {
      setContinueSchedule(true);
      setCompletedUsage(value === 'scheduled' && (!completedAt || completedAt === today) && !record.readingWarning && record.currentUsage != null
        ? String(record.currentUsage) : '');
      if (value === 'separate' && completedAt === today) setCompletedAt('');
      if (value === 'scheduled' && !completedAt) setCompletedAt(today);
    }
    previousChoice.current = value;
    setStage(1);
    setScheduleDecision(value);
    setError('');
  }
  const repair = record.problemRepair;
  const actionName = repair ? 'repair' : record.maintenanceType === 'checkup' ? 'checkup' : 'service';
  const metric = record.usageMetric ?? record.assetUsageMetric ?? 'hours';
  const unit = maintenanceUnit(metric);
  const isSeparateCompletion = scheduleDecision === 'separate';
  const requiresUsageReading = canUpdateUsage && !standalone && !isSeparateCompletion && record.triggerType === 'usage';
  const asksRecurrence = canManageSchedule && !standalone && !isSeparateCompletion && !!record.recurringEnabled;
  const stageCount = 4;
  const reviewing = stage === stageCount;
  const usage = !canUpdateUsage || completedUsage.trim() === '' ? null : Number(completedUsage);
  const preview = () => nextMaintenancePreview(record, completedAt,
    usage ?? (completedAt === today && !record.readingWarning ? record.currentUsage : null));
  const nextSchedule = () => {
    if (standalone) return '';
    if (isSeparateCompletion) return 'The existing schedule stays open.';
    if (!record.recurringEnabled || continueSchedule === false) return 'This schedule will close.';
    return preview().replace('Next due ', 'Next '+actionName+' due ');
  };
  const scheduledDescription = record.triggerType === 'usage' && record.dueUsage != null
    ? `Complete the ${actionName} due at ${record.dueUsage.toLocaleString('en-ZA')}${unit === '%' ? '%' : ' ' + maintenanceUnit(metric, record.dueUsage)}${record.calendarLimit && record.dueDate ? ' or '+new Date(record.dueDate+'T00:00:00Z').toLocaleDateString('en-GB',{dateStyle:'long',timeZone:'UTC'}) : ''}.`
    : record.dueDate
      ? `Complete the ${actionName} due ${new Date(record.dueDate.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}.`
      : `Complete the scheduled ${actionName}.`;
  const workOptions = [...options, ...customItems.map((label, index) => ({ id: `custom_${index}`, label, description: '' }))];
  const visibleWork = workOptions.filter(option=>{
    if (!workSearch.trim()) return true;
    const detail=workDetails[option.label];
    const parts=[...(detail?.parts ?? []),...(partsData?.parts ?? []).filter(part=>part.itemKey===partKey(option.id))];
    return matchesWork(workSearch,option.label,detail?.label??'',option.description,
      ...parts.flatMap(part=>[part.name,part.partNumber,part.brand]));
  });

  const [findings, setFindings] = useState<Map<string,Finding>>(() => new Map());
  function updateFinding(label:string, value?:Finding) {
    touched.current=true;
    setFindings(previous => {
      const next = new Map(previous);
      if (value) next.set(label, value);
      else next.delete(label);
      return next;
    });
  }

  async function attachPhotos(label:string, files:File[]) {
    const finding = findings.get(label);
    if (!finding || busy) return;
    const photos = finding.photos || [];
    if (files.length + photos.length > 3) { setError('Choose up to three photos per problem.'); return; }
    setSavingPart(true);
    setError('');
    try {
      if (uploadFindingPhotos) {
        const urls = await uploadFindingPhotos(files);
        updateFinding(label,{...finding, photos:[...photos,...urls]});
        return;
      }
      const body = new FormData();
      body.set('uploadType','photo');
      files.forEach(file=>body.append('files',file));
      const response = await fetch(findingEndpoint || '/api/asset-register/uploads',{method:'POST',body});
      const data = await response.json();
      if (!response.ok || data.uploads?.length !== files.length) throw Error(data.error || 'Unable to attach photos.');
      updateFinding(label,{...finding, photos:[...photos,...data.uploads.map((photo:{url:string})=>photo.url)]});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach photos.');
    } finally { setSavingPart(false); }
  }
  function selectItem(label: string) {
    setSelectedItems(items => items.includes(label) ? items : [...items, label]);
  }

  function toggleItem(label: string) {
    touched.current=true;
    if (!selectedItems.includes(label)) return selectItem(label);
    updateFinding(label);
    setSelectedItems(items => items.filter(item => item !== label));
  }

  function addWorkItem() {
    const label = ownItem.trim();
    if (!label || busy) return;
    if (!options.some(option => option.label === label) && !customItems.includes(label)) {
      if (customItems.length >= 20) return;
      setCustomItems(items => [...items, label]);
    }
    selectItem(label);
    setWorkSearch('');
    setOwnItem('');
  }

  function stageError(current: number): string {
    if (current === 1 && workEditor) return 'Save or close the item editor before continuing.';
    if (current === 1 && !selectedItems.length) {
      return 'Select at least one completed item.';
    }
    if(current===1 && mode==='checked'){
      if(ownItem.trim())return 'Add the extra check or clear it before continuing.';
      if(selectedItems.some(label=>!findings.get(label)?.result))
        return 'Choose All good or Problem found for each selected check.';
    }
    if (current === 1 && selectedItems.some(label => {
      const finding = findings.get(label);
      return finding?.result === 'problem' && !finding.problem.trim();
    })) return 'Describe each problem before continuing.';
    if (current === 2) {
      if (!completedAt || !Number.isFinite(new Date(completedAt).getTime())) return `Select the date the ${actionName} was completed.`;
      if (completedAt > today) return 'The completion date cannot be in the future.';
      const usage = !canUpdateUsage || completedUsage.trim() === '' ? null : Number(completedUsage);
      if (requiresUsageReading && usage === null) return `Enter the final ${metric === 'hours' ? 'hour meter' : unit} reading for this usage-based maintenance.`;
      if (usage !== null && (!Number.isFinite(usage) || usage < 0)) return 'Enter a valid non-negative usage reading.';
      if (metric === 'percentage' && usage !== null && usage > 100) return 'Enter a usage percentage between 0 and 100.';
      if (completedAt===today && !standalone && !isSeparateCompletion && usage !== null && record.currentUsage !== null && usage < record.currentUsage) {
        return `The completed reading cannot be lower than the saved ${record.currentUsage.toLocaleString('en-ZA')} ${maintenanceUnit(metric, record.currentUsage)}.`;
      }
    }
    if (current === 3) {
      if (mode === 'serviced' && !inHouse && !company.trim()) return 'Enter the company or workshop name.';
      if (!mechanic.trim()) {
        if (mode === 'checked') return 'Enter who completed the checkup.';
        return inHouse ? 'Enter who did the work.' : 'Enter the technician name.';
      }
    }
    if (!canUpdateUsage && record.triggerType==='usage' && !standalone && !isSeparateCompletion && record.recurringEnabled &&
        (record.readingWarning || completedAt<today || record.currentUsage==null) &&
        ((current===3 && !asksRecurrence) || (current===4 && continueSchedule===true)))
      return 'Ask the owner to confirm usage or record the completed work with its actual meter reading.';
    if (current === 4 && asksRecurrence && continueSchedule === null) return 'Choose whether to continue or end this schedule.';
    return '';
  }

  function nextStage() {
    if (busy) return;
    const message = stageError(stage);
    if (message) return showMissingField(stage,message);
    setError('');
    setAttempt(null);
    setStage(current => Math.min(current + 1, stageCount));
  }

  function showMissingField(current:number, message:string) {
    let field = '';
    if (current===1 && !workEditor) field='[data-work-list]';
    if(current===1 && message.startsWith('Choose All good')){
      setWorkSearch('');
      field='[data-unanswered] button';
    }
    if(current===1 && message.startsWith('Add the extra')) field='[data-extra-check]';
    if (current===1 && message.startsWith('Describe')) {
      setWorkSearch('');
      field='textarea[data-finding]:placeholder-shown';
    }
    if (current===2) field=!completedAt || completedAt>today || !Number.isFinite(new Date(completedAt).getTime())
      ? 'input[aria-label="Completion date"]' : 'input[type=number]';
    if (current===3 && (mode==='serviced' && !inHouse && !company.trim() || !mechanic.trim()))
      field=mode==='serviced' && !inHouse && !company.trim() ? '[data-company]' : '[data-mechanic]';
    if (current===4 && asksRecurrence) field='input[name=continue-schedule]';
    setAttempt({message,field});
    setError('');
  }
  useEffect(()=>{
    if (attempt && stageError(stage)!==attempt.message) setAttempt(null);
  });

  function previousStage() {
    setAttempt(null);
    setError('');
    if (workEditor) { setWorkEditor(null); return; }
    if (stage > 1) setStage(current => current - 1);
    else if (askScheduleLink && scheduleDecision !== null) setScheduleDecision(null);
    else dismiss(onBack ?? onClose);
  }

  function buildWork(): MaintenanceWorkSnapshot[] {
    const ownWork = buildCustomMaintenanceWorkSnapshot(checklist, mode, [...customItems.filter(item => selectedItems.includes(item)), ownItem]);
    // Preserve the catalogue IDs while saving record-specific wording and parts.
    const snapshots = [completedSnapshot(checklist, mode, selectedItems), ...(mode === 'serviced' && repairOptions.some(item => selectedItems.includes(item.label)) ? [buildMaintenanceWorkSnapshot(repairChecklist, 'repaired', selectedItems)] : []), ...(ownWork.items.length ? [ownWork] : [])];
    const captured = new Set(snapshots.flatMap(work => work.items.map(item => item.label)));
    const fallback = options.filter(option => selectedItems.includes(option.label) && !captured.has(option.label));
    snapshots[0].items.push(...fallback.map(option => ({ id: option.id, label: option.label, action: mode as 'checked' | 'serviced' })));
    return snapshots.map(work => ({ ...work, items: work.items.map(item => {
      const detail = workDetails[item.label];
      const finding = findings.get(item.label);
      return { ...item, ...(finding?.result === 'problem' ? {...finding, problem:finding.problem.trim()} : finding ? {result:finding.result} : {}), label: detail?.label || item.label, ...(detail?.parts.length ? { parts: detail.parts } : {}) };
    }) }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (stage < stageCount) { nextStage(); return; }
    setError('');
    for (let current = 1; current <= stageCount; current++) {
      const message = stageError(current);
      if (message) { setStage(current); showMissingField(current,message); return; }
    }

    try {
      const maintenanceWork = buildWork();
      const workLabels = maintenanceWork.flatMap(work => work.items.map(item => item.label + (item.result === 'good' ? ' (all good)' : '')));
      const problems = maintenanceWork.flatMap(work => work.items.filter(item => item.result === 'problem')
        .map(item => 'Problem found — ' + item.label + ' — ' + item.problem?.replace(/[\r\n]+/g,' ')));
      const partNotes = maintenanceWork.flatMap(work => work.items.filter(item => item.parts?.length).map(item => `${item.label} — Parts: ${item.parts!.map(part => `${part.name} (${part.partNumber}${part.brand ? ` · ${part.brand}` : ''})`).join('; ')}`));
      const summary = buildMaintenanceCompletionNote({
          serviceMode: mode,
          checkedItems: mode === 'checked' ? workLabels : [],
          servicedItems: mode === 'serviced' ? workLabels : [],
          repairDetails: '',
          serviceCompany: inHouse ? 'Owner / in-house' : company,
          mechanicName: mechanic,
          note: problems.join('\n'),
        });
      // Part numbers alone must never create a QR problem report.
      const completedNotes = [repair ? summary.replace(/^Serviced\b/i, 'Repaired') : summary, ...(mode==='checked' && !inHouse && company.trim() ? ['Company: '+company.trim()] : []), ...partNotes].join('\n');
      if (completedNotes.length > 5000) { setStage(1); setError('This record is too long. Shorten the work notes or split it into separate records.'); return; }
      await onSubmit({
        completedAt,
        completedUsage: usage,
        completedNotes,
        maintenanceWork,
        completedBy: mechanic.trim(),
        linkToScheduledMaintenance: !standalone && scheduleDecision !== 'separate',
        ...(asksRecurrence ? { continueSchedule: continueSchedule === true } : {}),
        clientEventId,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save completed work.");
    }
  }

  if (askScheduleLink && scheduleDecision === null) {
    return <>{exit.confirmation}<MaintenanceEntryChoice step="review" title="What work did you complete?"
      assetTitle={record.assetTitle} assetDetails={assetDetails} busy={busy} onClose={()=>dismiss()}
      onBack={onBack ? ()=>dismiss(onBack) : undefined}
      choices={[
        ...(pendingAcceptance ? [] : [{
          tone:'green' as const, label:reviewSchedule ? 'Review schedule' : 'Complete scheduled '+actionName,
          description:reviewSchedule ? 'Review missed intervals before completing this job.' : scheduledDescription,
          icon:<CostDetailIcon kind="clipboardCheck"/>, onClick:reviewSchedule ?? (()=>chooseSchedule('scheduled')),
        }]),
        {tone:'blue',label:'Other work',description:`Keep the scheduled ${actionName} open.`,
          icon:<CostDetailIcon kind="maintenance"/>,onClick:()=>chooseSchedule('separate')},
      ]}>
      {pendingAcceptance && <p role="status">Accept the scheduled job on its card before completing it here.</p>}
    </MaintenanceEntryChoice></>;
  }

  return (
    <div className={styles.overlay} data-website-overlay role="presentation">
      {exit.confirmation}
      <button className={`${styles.backdrop} ${!dealerAppMode ? dialogStyles.backdrop : ''}`} type="button" onClick={()=>dismiss()} aria-label="Close service form" disabled={busy} />
      <section onChangeCapture={event=>{ if ((event.target as HTMLInputElement).type!=='search') touched.current=true; }}
        className={`${styles.modal} ${!dealerAppMode ? styles.completionModal : ''}`} data-work-selection={stage===1 || undefined} ref={dialogRef} tabIndex={-1} onKeyDown={dialogKeys} role="dialog" aria-modal="true" aria-labelledby="desktop-service-title">
        <header ref={backgroundRef} className={styles.header} data-flow-progress>
          <div>
            <h2 id="desktop-service-title">{reviewing ? `Review completed ${actionName}` : standalone || isSeparateCompletion ? `Record completed ${actionName}` : `Complete scheduled ${actionName}`}</h2>
            <p>{record.assetTitle}</p>
              {!reviewing && assetDetails && <p>{assetDetails}</p>}
          </div>
          {/* Focus moves to the labelled step body. Keep the live region for the work selection count. */}
          <RecordingProgress index={stage-1} count={stageCount} announce={false}/>
          <button className={`${styles.closeButton} ${!dealerAppMode ? styles.squareClose : ''}`} type="button" onClick={()=>dismiss()} aria-label="Close service form" disabled={busy} data-modal-close="true">
            <CloseIcon />
          </button>
        </header>

        <form noValidate onSubmit={(event) => void submit(event)}>
          <div className={styles.body} ref={stageRef} tabIndex={-1} aria-label={`Step ${stage} of ${stageCount}`}>
            {stage===1 && record.brief?.instructions && <p style={{overflowWrap:'anywhere'}}><strong>Workshop instructions</strong> · {record.brief.instructions}</p>}
            {stage === 1 ? <section className={styles.section}>
              <div ref={backgroundRef} className={styles.workHeading}>
                <h3>{mode === 'checked' ? 'What was checked?' : 'What work was done?'}</h3>
                <div>
                  <span aria-live="polite">{selectedItems.length} selected{mode==='checked' && selectedItems.some(item=>!findings.has(item)) ? ' · Choose a result for each check' : ''}</span>
                  <button type="button" disabled={busy || savedChecklist.loading || !!savedChecklist.error || !selectedItems.length}
                    onClick={() => { touched.current=true; setSelectedItems([]); setFindings(new Map()); }}>
                    Clear selection
                  </button>
                </div>
              </div>
              <label ref={backgroundRef} className={`${styles.field} ${styles.workSearch}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
                </svg>
                <input type="search" aria-label="Search work or parts" placeholder="Search work or parts"
                  value={workSearch} onChange={e=>setWorkSearch(e.target.value)}
                  onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
              </label>
              {savedChecklist.loading ? <p ref={backgroundRef} role="status">Loading your saved checklist items…</p> : null}
              {savedChecklist.error ? <p ref={backgroundRef} role="alert">Your saved checklist items could not be loaded. <button type="button" onClick={savedChecklist.reload}>Try again</button></p> : null}
              <div ref={rowLimit} className={styles.checklist} data-work-list tabIndex={-1} role="group" aria-label="Completed items">
                {!visibleWork.length && !savedChecklist.loading && <p role="status">No matches. Try another search or add an item below.</p>}
                {visibleWork.map(option => {
                  const custom = customItems.includes(option.label);
                  return <ServiceWorkItem key={option.id} itemKey={option.id}
                    value={workDetails[option.label] || { label: option.label, parts: [] }} description={option.description}
                    selected={selectedItems.includes(option.label)} busy={busy}
                    referenceParts={partsData?.parts ?? []} loadingParts={loadingParts}
                    saveReference={partsData?.canAdd ? (key,part)=>saveReferencePart(partKey(key),part) : undefined} partsError={partsError} reloadParts={() => setPartsReload(value => value + 1)}
                    editor={workEditor} setEditor={changeEditor}
                    onToggle={() => toggleItem(option.label)}
                    onChange={detail => { setWorkDetails(current => ({ ...current, [option.label]: detail })); selectItem(option.label); }}
                    onRemove={custom ? () => { updateFinding(option.label); setCustomItems(items => items.filter(item => item !== option.label)); setSelectedItems(items => items.filter(item => item !== option.label)); setWorkDetails(current => { const next = { ...current }; delete next[option.label]; return next; }); setWorkEditor(null); } : undefined}
                  >
                    {mode === 'checked' && <CheckResult label={workDetails[option.label]?.label || option.label}
                      value={findings.get(option.label)} disabled={busy} change={value=>updateFinding(option.label,value)}
                      upload={findingEndpoint || allowFindingPhotos || uploadFindingPhotos ? files=>void attachPhotos(option.label,files) : undefined} />}
                  </ServiceWorkItem>;
                })}
              </div>
              <div ref={backgroundRef} className={styles.customWork}>
                <label className={styles.field}>
                  <span>{mode === 'checked' ? 'Add another check' : 'Add other work'}</span>
                  <input type="text" data-extra-check maxLength={160} value={ownItem} onChange={(event) => setOwnItem(event.target.value)} placeholder={mode === 'checked' ? 'e.g. Checked trailer brake lights' : 'e.g. Replaced hydraulic hose'} onKeyDown={(event) => {
                    if (event.key === 'Enter') { event.preventDefault(); addWorkItem(); }
                  }} />
                </label>
                <button type="button" className={styles.cancelButton} disabled={!ownItem.trim() || customItems.length >= 20 || busy} onClick={addWorkItem}>+ Add item</button>
              </div>
              {!selectedItems.length && ownItem.trim() && <strong role="status">Select “+ Add item” to include this work before continuing.</strong>}
            </section> : null}

            {stage === 2 ? <section className={styles.section}>
              <div className={styles.sectionHeading}>
                <h3>When was the {actionName} completed?</h3>
              </div>
              <div className={styles.fieldGrid}>
                <label className={styles.field}>
                  <span>Completion date</span>
                  <DateInput autoSlashes aria-label="Completion date" value={completedAt} max={today} onValueChange={(value) => {if(value!==completedAt)setCompletedUsage('');setCompletedAt(value);}} required />
                </label>
                {!canUpdateUsage && <p>Only the owner or a person with usage update permission can enter a meter reading.</p>}
                {record.readingWarning && !isSeparateCompletion && <p>{record.readingWarning} {canUpdateUsage?'Confirm the actual reading at completion.':'Ask the owner to update usage before repeating this job.'}</p>}
                {canUpdateUsage && <label className={styles.field}>
                  <span>Usage at completion <small>({requiresUsageReading ? 'required' : 'optional'})</small></span>
                  <div className={styles.usageInput}>
                    <input type="number" min={standalone || isSeparateCompletion || completedAt<today ? 0 : record.currentUsage ?? 0} step="0.01" max={metric === 'percentage' ? 100 : undefined} value={completedUsage} onChange={(event) => setCompletedUsage(event.target.value)} placeholder="Enter reading" required={requiresUsageReading} />
                    <b>{unit}</b>
                  </div>
                </label>}
              </div>
            </section> : null}

            {stage === 3 ? <section className={styles.section}>
              <div className={styles.sectionHeading}>
                <h3 id="work-provider-title">{mode === 'checked' ? 'Who completed the checkup?' : 'Who did the work?'}</h3>
              </div>
              <div className={styles.providerChoices} role="radiogroup" aria-labelledby="work-provider-title">
                <label>
                  <input type="radio" name="provider" value="in-house" checked={inHouse} disabled={busy} onChange={() => { setInHouse(true); setError(''); }} />
                  <span aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="4"/><path d="M10 21H2v-2a7 7 0 0 1 11-5M19 10a4 4 0 0 0-4 5l-4 4a1.7 1.7 0 0 0 2.4 2.4l4-4a4 4 0 0 0 5-4l-2.3 2.2-2.8-2.8z"/></svg></span>
                  In-house
                </label>
                <label>
                  <input type="radio" name="provider" value="external" checked={!inHouse} disabled={busy} onChange={() => { setInHouse(false); setError(''); }} />
                  <span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m2 9 10-7 10 7v13H2zM6 22V12h12v10M6 15h12M6 18h12M10 9l3-3m-1 0 2 2"/></svg></span>
                  External workshop
                </label>
              </div>
              <div className={styles.fieldGrid}>
                {!inHouse ? (
                  <label className={styles.field}>
                    <span>Company or workshop{mode === 'checked' ? ' (optional)' : ''}</span>
                    <input type="text" data-company value={company} onChange={(event) => {companyTouched.current=true;setCompany(event.target.value)}} placeholder="Enter business name" required={mode==='serviced'} />
                  </label>
                ) : null}
                <label className={`${styles.field} ${inHouse ? styles.fieldWide : ''}`}>
                  <span>{mode === 'checked' ? 'Checked by' : inHouse ? 'Completed by' : 'Technician name'}</span>
                  <SuggestionInput type="text" data-mechanic suggestions={technicians} value={mechanic} onChange={(event) => setMechanic(event.target.value)} placeholder={mode === 'checked' ? 'Name of person who checked the asset' : 'Enter full name'} required />
                </label>

              </div>
            </section> : null}

            {reviewing && asksRecurrence && (
              <label className={styles.repeatOnReview} data-maintenance-box>
                <span><strong>Continue the schedule</strong>
                  <small>{continueSchedule ? intervalLabel(record) : 'End the schedule after this '+actionName+'.'}</small>
                </span>
                <input type="checkbox" role="switch" name="continue-schedule" checked={continueSchedule}
                  disabled={busy} onChange={event=>setContinueSchedule(event.target.checked)} />
              </label>
            )}
            {reviewing && <CompletionReview work={buildWork()} completedAt={completedAt}
              reading={usage === null ? '' : usage.toLocaleString('en-ZA') + (unit === '%' ? '% usage' : ' '+maintenanceUnit(metric,usage))}
              mechanic={mechanic.trim()} provider={inHouse ? 'In-house' : company.trim() || 'External workshop'}
              next={nextSchedule()}/>}
            {attempt && <MaintenanceFeedback selector={attempt.field} attempt={attempt}>{attempt.message}</MaintenanceFeedback>}
            {error && <div ref={backgroundRef}><MaintenanceFeedback>{error}</MaintenanceFeedback></div>}
          </div>

          <footer ref={backgroundRef} className={styles.footer}>
            {stage > 1 || onBack || askScheduleLink ? <button className={styles.cancelButton} type="button" disabled={busy} onClick={previousStage}>Back</button> : null}
            <button className={dialogStyles.primaryAction} type="submit" disabled={busy || (stage === 1 && (!!workEditor || (!selectedItems.length && !!ownItem.trim())))}>
              {stage < stageCount ? 'Next' : busy
                ? `Saving…`
                : standalone || isSeparateCompletion
                  ? 'Save to history'
                  : asksRecurrence
                    ? continueSchedule ? 'Save & continue schedule' : 'Save & end schedule'
                    : `Save completed ${actionName}`}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
