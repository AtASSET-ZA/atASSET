'use client';
import { RecordingProgress } from '../app/fuel/recording-fields';
import { ScheduleChoiceIcon } from '../app/maintenance/ScheduleManager';
import tone from './AssetChoiceTone.module.css';
import {selectedWork, type TaskSelection} from '../lib/maintenance-selection';
import {useMaintenanceExit} from './useMaintenanceExit';
import {reminderDeadline} from '../lib/maintenance-units';
import {cardScheduleReview} from './MaintenanceScheduleFooter';
import MaintenanceFeedback, {useMaintenanceFields} from './MaintenanceFeedback';
import {TemporaryPinChoice,TemporaryPinStep} from './ScopedPin';
import type {DealerRecipient} from '../lib/dealer-schedule-recipients';
import { assetDetailLine } from '../lib/asset-display-details';
import MaintenanceTriggerChoices from './MaintenanceTriggerChoices';
import MaintenanceEntryChoice from './MaintenanceEntryChoice';
import { useLeadDialog } from './leads/useLeadDialog';
import { MaintenanceDropdown, ScheduleFields, ScheduleSummary, ReviewNote, calendarPayload, type DropdownOption, type ScheduleDraft } from '../app/maintenance/ScheduleFields';
import { useEffect, useRef, useState } from 'react';
import type {
  DealerMaintenanceRecordSummary,
  DealerMaintenanceScheduleProposal,
  DealerMaintenanceTrackedAsset,
} from '../lib/dealer-maintenance-tracker';
import maintenanceStyles from './MaintenanceDialog.module.css';
import styles from '../app/maintenance/page.module.css';
import accountStyles from '../app/account/page.module.css';

type Props = {
  initialTasks?:TaskSelection;
  onExistingEdit?: (record:DealerMaintenanceRecordSummary)=>void;
  onExistingWork?: (asset:DealerMaintenanceTrackedAsset,record:DealerMaintenanceRecordSummary)=>void;
  onExistingReview?: (asset:DealerMaintenanceTrackedAsset,record:DealerMaintenanceRecordSummary)=>void;
  allowJobPin?:boolean;
  externalShare?: { token: string; assetId: string };
  accessId: string;
  leadId?: string | null;
  initialProposal?: DealerMaintenanceScheduleProposal | null;
  initialRecord?: DealerMaintenanceRecordSummary | null;
  onClose: () => void;
  onAssetUpdated?: (asset: DealerMaintenanceTrackedAsset) => void;
  onError?: (message: string) => void;
};

type ScheduleStep = 'maintenance-type' | 'trigger-type' | 'form';

type Draft = Omit<ScheduleDraft, 'usageMetric'>;

type AssetResponse = {
  staff?: DropdownOption[];
  recipients?: Record<string,DealerRecipient>;
  ok?: boolean;
  asset?: DealerMaintenanceTrackedAsset;
  error?: string;
};

type SaveResponse = {
  ok?: boolean;
  asset?: DealerMaintenanceTrackedAsset;
  error?: string;
};

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" />
    </svg>
  );
}

function todayInputDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date());
}

function defaultUsageInterval(metric: DealerMaintenanceTrackedAsset['usageMetric']): number {
  if (metric === 'km') return 10_000;
  if (metric === 'percentage') return 10;
  return 250;
}

function defaultUsageAlert(metric: DealerMaintenanceTrackedAsset['usageMetric']): number {
  if (metric === 'km') return 1_000;
  if (metric === 'percentage') return 5;
  return 20;
}

function emptyDraft(asset?: DealerMaintenanceTrackedAsset | null): Draft {
  const metric = asset?.usageMetric ?? 'hours';
  const currentUsage = typeof asset?.currentUsage === 'number' ? asset.currentUsage : 0;
  return {
    maintenanceType: 'service',
    triggerType: 'date',
    notes: '',
    dueDate: todayInputDate(),
    dueUsage: String(Math.round((currentUsage + defaultUsageInterval(metric)) * 100) / 100),
    alertBeforeValue: '7',
    alertBeforeUnit: 'days',
    recurringEnabled: false,
    recurringIntervalValue: '1',
    recurringIntervalUnit: 'months',
  };
}

function draftFromProposal(
  proposal: DealerMaintenanceScheduleProposal,
  asset: DealerMaintenanceTrackedAsset,
): Draft {
  return {
    maintenanceType: proposal.maintenanceType,
    triggerType: proposal.triggerType,
    notes: proposal.notes,
    dueDate: proposal.dueDate || todayInputDate(),
    dueUsage: proposal.dueUsage === null ? '' : String(proposal.dueUsage),
    alertBeforeValue: proposal.alertBeforeValue === null ? '0' : String(proposal.alertBeforeValue),
    alertBeforeUnit: (proposal.alertBeforeUnit || (proposal.triggerType === 'date' ? 'days' : asset.usageMetric)) as Draft['alertBeforeUnit'],
    recurringEnabled: proposal.recurringEnabled,
    recurringIntervalValue: String(proposal.recurringIntervalValue ?? (proposal.triggerType === 'date' ? 1 : defaultUsageInterval(asset.usageMetric))),
    recurringIntervalUnit: (proposal.recurringIntervalUnit || (proposal.triggerType === 'date' ? 'months' : asset.usageMetric)) as Draft['recurringIntervalUnit'],
  };
}

function draftFromRecord(
  record: DealerMaintenanceRecordSummary,
  asset: DealerMaintenanceTrackedAsset,
): Draft {
  return {
    maintenanceType: record.maintenanceType,
    problemRepair:record.problemRepair,
    triggerType: record.triggerType,
    combined: !!record.calendarLimit,
    calendarDays: String(record.calendarLimit?.alertDays ?? 7),
    calendarMonths: String(record.calendarLimit?.months ?? 12),
    notes: record.notes,
    dueDate: record.dueDate || todayInputDate(),
    dueUsage: record.dueUsage === null ? '' : String(record.dueUsage),
    alertBeforeValue: record.alertBeforeValue === null ? '0' : String(record.alertBeforeValue),
    alertBeforeUnit: (record.alertBeforeUnit || (record.triggerType === 'date' ? 'days' : asset.usageMetric)) as Draft['alertBeforeUnit'],
    recurringEnabled: record.recurringEnabled,
    recurringIntervalValue: String(record.recurringIntervalValue ?? (record.triggerType === 'date' ? 1 : defaultUsageInterval(asset.usageMetric))),
    recurringIntervalUnit: (record.recurringIntervalUnit || (record.triggerType === 'date' ? 'months' : asset.usageMetric)) as Draft['recurringIntervalUnit'],
  };
}

function selectedAssetLabel(asset: DealerMaintenanceTrackedAsset): string {
  return assetDetailLine(asset.detailFacts ?? []);
}

export default function DealerMaintenanceScheduleModal({
  onExistingEdit,onExistingWork,onExistingReview, initialTasks,
  accessId,
  allowJobPin=false,
  externalShare,
  leadId,
  initialProposal = null,
  initialRecord = null,
  onClose,
  onAssetUpdated,
  onError,
}: Props) {
  const [asset, setAsset] = useState<DealerMaintenanceTrackedAsset | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft());
  const [step, setStep] = useState<ScheduleStep>('maintenance-type');
  const [staff,setStaff] = useState<DropdownOption[]>([]);
  const [chooseStaff,setChooseStaff]=useState(false);
  const [recipient,setRecipient] = useState<DealerRecipient|null>(null);
  const [instructions,setInstructions]=useState(initialRecord?.brief?.instructions||'');
  const [temporaryPin,setTemporaryPin]=useState('');
  const offerPin=allowJobPin && !initialRecord && recipient && asset?.ownerUserId===asset?.dealerUserId;
  const lastStep = offerPin ? (temporaryPin ? 7 : 6) : recipient ? 5 : 3;
  const [scheduleStep, setScheduleStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const validation = useMaintenanceFields();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const exit=useMaintenanceExit();
  const dirty=useRef(false);
  const work=draft.problemRepair?'repair':draft.maintenanceType;
  const dialogRef = useLeadDialog(dismiss, saving);
  function dismiss() {
    if (!saving) exit.request(dirty.current,onClose);
  }
  function leaveType() {
    exit.request(dirty.current,()=>{
      dirty.current=false;
      setChooseStaff(false);
      setRecipient(previous=>previous ? {staffId:'',email:'dealer',address:''} : null);
      setTemporaryPin('');
      setInstructions('');
      setScheduleStep(0);
      setStep('maintenance-type');
    });
  }
  function goBack() {
    if (saving) return;
    setError('');
    if (step==='form' && scheduleStep===3 && chooseStaff) { setChooseStaff(false);return; }
    if (step === 'form' && scheduleStep > 0) setScheduleStep(current => draft.problemRepair && current===3 ? 1 : current-1);
    else if(step==='form' && !initialRecord && !initialProposal) {
      if(!draft.problemRepair) setStep('trigger-type');
      else leaveType();
    } else if (step === 'trigger-type') leaveType();
    else onClose();
  }

  useEffect(() => {
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('[data-schedule-step]')?.focus({ preventScroll: true });
  }, [step, scheduleStep]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(externalShare ? `/api/asset-share-links/${externalShare.token}/assets/${externalShare.assetId}?recipients=1` : `/api/dealer/maintenance/${encodeURIComponent(accessId)}?recipients=1`, {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as AssetResponse | null;
        if (!response.ok || !payload?.ok || !payload.asset) {
          throw new Error(payload?.error || 'Failed to load the shared asset.');
        }
        if (!payload.asset.permissions.canCreateMaintenanceSchedules) {
          throw new Error('The asset owner has not enabled scheduling by a dealer or supplier.');
        }
        setAsset(payload.asset);
        setStaff(payload.staff || []);
        setChooseStaff(false);
        setRecipient(externalShare && !payload.staff ? null : initialRecord ? payload.recipients?.[initialRecord.id] ?? null
          : {staffId:'',email:'dealer',address:''});
        setScheduleStep(0);
        if (initialProposal) {
          setDraft(draftFromProposal(initialProposal, payload.asset));
          setStep('form');
        } else if (initialRecord) {
          setDraft(draftFromRecord(initialRecord, payload.asset));
          setStep('form');
        } else if (initialTasks) {
          const selected=selectedWork(initialTasks);
          const exists=!selected.problemRepair && payload.asset.openMaintenanceRecords.some(item=>!item.problemRepair && item.maintenanceType===selected.maintenanceType);
          setDraft({...emptyDraft(payload.asset),...selected});
          setStep(exists?'maintenance-type':selected.problemRepair?'form':'trigger-type');
        } else {
          setDraft(emptyDraft(payload.asset));
          setStep('maintenance-type');
        }
      } catch (cause) {
        if (controller.signal.aborted) return;
        const message = cause instanceof Error ? cause.message : 'Failed to load the shared asset.';
        setError(message);
        onError?.(message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [accessId, initialProposal?.id, initialRecord?.id, externalShare?.token, externalShare?.assetId, initialTasks]);

  function updateDraft(update: Partial<Draft>) {
    if (step==='form') dirty.current=true;
    setDraft((current) => {
      const next = { ...current, ...update };
      if (update.triggerType === 'date' && current.triggerType !== 'date') {
        next.alertBeforeValue = '7';
        next.alertBeforeUnit = 'days';
        next.recurringIntervalValue = '1';
        next.recurringIntervalUnit = 'months';
      }
      if (update.triggerType === 'usage' && current.triggerType !== 'usage' && asset) {
        next.alertBeforeValue = String(defaultUsageAlert(asset.usageMetric));
        next.alertBeforeUnit = asset.usageMetric;
        next.recurringIntervalValue = String(defaultUsageInterval(asset.usageMetric));
        next.recurringIntervalUnit = asset.usageMetric;
      }
      return next;
    });
    setError('');
  }

  async function submit() {
    if (!asset || saving) return;
    if ((draft.triggerType === 'date' || draft.combined) && !draft.dueDate) {
      setError('Choose a due date.');
      return;
    }
    if (draft.triggerType === 'usage' && draft.dueUsage.trim() === '') {
      setError('Enter a usage target.');
      return;
    }
    if (draft.recurringEnabled && draft.recurringIntervalValue.trim() === '') {
      setError('Enter a recurring interval.');
      return;
    }

    if (!Number.isFinite(Number(draft.alertBeforeValue)) || Number(draft.alertBeforeValue) < 0
      || (draft.triggerType === 'date' && !Number.isInteger(Number(draft.alertBeforeValue)))) {
      setError('Enter a valid reminder amount.'); return;
    }
    if (draft.triggerType === 'usage' && (!Number.isFinite(Number(draft.dueUsage)) || Number(draft.dueUsage) < 0)) {
      setError('Enter a valid usage target.'); return;
    }
    if (draft.recurringEnabled && (!Number.isFinite(Number(draft.recurringIntervalValue)) || Number(draft.recurringIntervalValue) <= 0
      || (draft.triggerType === 'date' && !Number.isInteger(Number(draft.recurringIntervalValue))))) {
      setError('Enter a valid repeat interval.'); return;
    }
    setSaving(true);
    setError('');
    try {
      const schedulePayload = {
        ...(offerPin && temporaryPin ? {temporaryPin}:{}),
        ...(recipient ? {dealerRecipient:recipient,instructions} : {}),
        accessId,
        leadId: leadId || null,
        maintenanceType: draft.maintenanceType,
        oneOffRepair: !!draft.problemRepair,
        triggerType: draft.triggerType,
        title: initialProposal?.title || initialRecord?.title || '',
        notes: draft.notes,
        dueDate: draft.triggerType === 'date' || draft.combined ? draft.dueDate : null,
        calendarLimit: calendarPayload(draft),
        dueUsage: draft.triggerType === 'usage' ? draft.dueUsage : null,
        usageMetric: draft.triggerType === 'usage' ? asset.usageMetric : null,
        alertBeforeValue: draft.alertBeforeValue,
        alertBeforeUnit: draft.alertBeforeUnit,
        recurringEnabled: draft.recurringEnabled,
        recurringIntervalValue: draft.recurringEnabled ? draft.recurringIntervalValue : null,
        recurringIntervalUnit: draft.recurringEnabled ? draft.recurringIntervalUnit : null,
      };
      const editingActiveSchedule = Boolean(initialRecord);
      const editingProposal = Boolean(initialProposal);
      const endpoint = externalShare ? `/api/asset-share-links/${externalShare.token}/assets/${externalShare.assetId}` : editingActiveSchedule
        ? `/api/dealer/maintenance/${encodeURIComponent(accessId)}`
        : '/api/dealer/maintenance/schedule-proposals';
      const response = await fetch(endpoint, {
        method: editingActiveSchedule || editingProposal ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...schedulePayload,
          ...(initialRecord ? { maintenanceId: initialRecord.id } : {}),
          ...(initialProposal ? { proposalId: initialProposal.id } : {}),
        }),
      });
      const payload = await response.json().catch(() => null) as SaveResponse | null;
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || (editingActiveSchedule || editingProposal
          ? 'Failed to update the maintenance schedule.'
          : 'Failed to save the maintenance schedule.'));
      }
      if (!payload.asset) throw new Error('The saved maintenance schedule could not be loaded.');
      onAssetUpdated?.(payload.asset);
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Failed to save the maintenance schedule.';
      setError(message);
      onError?.(message);
    } finally {
      setSaving(false);
    }
  }

  if (loading || !asset) {
    return (
      <div className={`${styles.page} ${styles.modalBackdrop} ${styles.maintenanceChoiceBackdrop}`} data-website-overlay style={externalShare ? { zIndex: 26000 } : undefined} role="dialog" ref={node => { dialogRef.current = node; }} tabIndex={-1} aria-modal="true" aria-labelledby="dealer-schedule-loading-title">
        <section data-maintenance-dialog className={`${styles.formModal} ${styles.maintenanceStepModal} ${styles.schedulingDialog}`}>
          <header className={styles.modalHeader}>
            <div>
              <h2 id="dealer-schedule-loading-title">{initialRecord ? 'Edit schedule' : initialProposal ? `Schedule ${work}` : 'Schedule maintenance'}</h2>
              <p>{loading ? 'Loading the shared asset…' : 'The shared asset could not be opened.'}</p>
            </div>
            <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={dismiss} aria-label="Close maintenance schedule" data-modal-close="true">
              <CloseIcon />
            </button>
          </header>
          <div className={styles.modalDivider} />
          <div className={styles.maintenanceChoiceBody}>
            <div className={styles.emptyState}>{error || 'Loading…'}</div>
          </div>
        </section>
      </div>
    );
  }

  if (step === 'maintenance-type') {
    return <MaintenanceEntryChoice step="type" timing="upcoming" existing={type=>{
      const job=asset.openMaintenanceRecords.find(item=>!item.problemRepair && item.maintenanceType===type);
      if (!job) return;
      const missed=!!cardScheduleReview(job);
      const due=reminderDeadline(job);
      return {
        summary:[due,job.computedStatusLabel,job.assignedName].filter(Boolean).join(' · '),
        review:missed && onExistingReview ? ()=>onExistingReview(asset,job) : undefined,
        complete:!missed && asset.permissions.canAddMaintenance && onExistingWork ? ()=>onExistingWork(asset,job) : undefined,
        edit:!missed && onExistingEdit ? ()=>onExistingEdit(job) : undefined
      };
    }} scheduledTypes={asset.openMaintenanceRecords.filter(item=>!item.problemRepair).map(record => record.maintenanceType)} assetTitle={asset.assetTitle} assetDetails={selectedAssetLabel(asset)}
      onClose={dismiss} onRepair={()=>{
        setDraft({...emptyDraft(asset), problemRepair:true,notes:initialTasks?.mode==='repaired'?selectedWork(initialTasks).notes:''});
        setScheduleStep(0);setStep('form');
      }} onType={maintenanceType => {
        const selected=initialTasks && selectedWork(initialTasks);
        setDraft({...emptyDraft(asset),maintenanceType,notes:selected && !selected.problemRepair && selected.maintenanceType===maintenanceType?selected.notes:''});
        setStep('trigger-type');
      }} />;

  }

  if (step === 'trigger-type') {
    return (
      <div className={`${styles.page} ${styles.modalBackdrop} ${styles.maintenanceChoiceBackdrop}`} data-website-overlay style={externalShare ? { zIndex: 26000 } : undefined} role="dialog" ref={node => { dialogRef.current = node; }} tabIndex={-1} aria-modal="true" aria-labelledby="dealer-maintenance-trigger-title">
        <section data-maintenance-dialog className={`${styles.formModal} ${styles.maintenanceStepModal} ${styles.schedulingDialog}`}>
          <header className={styles.modalHeader}>
            <div>
              <h2 id="dealer-maintenance-trigger-title">When is the {draft.maintenanceType} due?</h2>
              <p>{asset.assetTitle}</p>
              <p>{selectedAssetLabel(asset)}</p>
            </div>
            <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={dismiss} aria-label="Close maintenance trigger selection" data-modal-close="true">
              <CloseIcon />
            </button>
          </header>
          <div className={styles.modalDivider} />
          {exit.confirmation}
          <MaintenanceTriggerChoices
            maintenanceType={draft.maintenanceType}
            usageMetric={asset.usageMetric}
            onChoose={(triggerType,combined=false) => {
              updateDraft({triggerType,combined,...(combined ? {dueDate:''} : {})});
              setScheduleStep(0);
              setStep('form');
            }}
          />
          <footer className={styles.modalFooter}>
            <button className={styles.secondaryButton} type="button" onClick={leaveType}>Back</button>
          </footer>
        </section>
      </div>
    );
  }

  return (
    <div className={`${styles.page} ${styles.modalBackdrop} ${styles.maintenanceChoiceBackdrop}`} data-website-overlay style={externalShare ? { zIndex: 26000 } : undefined} role="dialog" ref={node => { dialogRef.current = node; }} tabIndex={-1} aria-modal="true" aria-labelledby="dealer-maintenance-form-title">
      {exit.confirmation}
      <section onChangeCapture={()=>{dirty.current=true;}} data-maintenance-dialog data-review={scheduleStep === lastStep || undefined} className={`${styles.formModal} ${styles.schedulingDialog} ${styles.simpleScheduleDialog} ${styles.ownerSchedule}`}>
        <header className={styles.modalHeader} data-flow-progress>
          <div>
            <h2 id="dealer-maintenance-form-title">{scheduleStep === lastStep ? `Review ${work} schedule` : initialRecord ? `Edit ${work} schedule` : `Schedule ${work}`}</h2>
            <p>{asset.assetTitle}</p>
          </div>
          <RecordingProgress index={scheduleStep - (draft.problemRepair && scheduleStep>2 ? 1 : 0)} count={lastStep + (draft.problemRepair ? 0 : 1)} />
          <button className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} type="button" onClick={dismiss} disabled={saving} aria-label="Close maintenance form" data-modal-close="true">
            <CloseIcon />
          </button>
        </header>
        <span className={styles.scheduleHiddenLabel} role="status" tabIndex={-1} data-schedule-step>
          Step {scheduleStep + (draft.problemRepair && scheduleStep>2 ? 0 : 1)} of {lastStep + (draft.problemRepair ? 0 : 1)} · {scheduleStep === lastStep ? 'Notes' : ['Due', 'Reminder', 'Repeat', 'Assignment', 'Email reminder','Temporary PIN','Your temporary PIN'][scheduleStep]}
        </span>
        <div key={scheduleStep} className={`${styles.formModalScrollBody} ${maintenanceStyles.body}`}>
          <div className={styles.scheduleQuestion}>
            {scheduleStep === lastStep && <ScheduleSummary draft={{...draft, usageMetric:asset.usageMetric}}
              assigned={recipient ? (recipient.staffId ? staff.find(option=>option.value===recipient.staffId)?.label || 'Staff member' : 'My business account') : undefined}
              email={recipient ? (recipient.email==='custom' ? recipient.address : recipient.email==='dealer' ? 'My business email' : 'Off') : undefined}
              pinEnabled={offerPin ? !!temporaryPin : undefined}/>}
            {scheduleStep===lastStep && recipient?.email==='custom' && !temporaryPin && <p>Email alone grants no job access.</p>}
            {scheduleStep===5 && offerPin ? (
              <TemporaryPinChoice external={recipient?.email==='custom'} maintenanceType={work} pin={temporaryPin} choose={pin=>{
                if (temporaryPin !== pin) dirty.current=true;
                setTemporaryPin(pin);
                setScheduleStep(scheduleStep + 1);
              }}/>
            ) : scheduleStep===6 && offerPin && temporaryPin ? <TemporaryPinStep key={temporaryPin} maintenanceType={work} pin={temporaryPin} change={setTemporaryPin}/> : scheduleStep === 3 && recipient ? (chooseStaff ? (
              <MaintenanceDropdown person label="Assign to" value={recipient.staffId}
                options={[{value:'',label:'Choose a team member'},...staff]}
                onChange={staffId=>{
                  if (recipient.staffId!==staffId) {
                    dirty.current=true;
                    setRecipient({staffId,email:'off',address:''});
                    setTemporaryPin('');
                  }
                  setError('');
                }}/>
            ) : <>
              <strong>Who will complete the work?</strong>
              <div className={styles.maintenanceChoiceGrid}>
                <button className={`${styles.maintenanceChoiceCard} ${tone.card}`} type="button" data-tone="green"
                  aria-pressed={!recipient.staffId} onClick={()=>{
                    if(recipient.staffId) {
                      dirty.current=true;
                      setRecipient({staffId:'',email:'dealer',address:''});
                      setTemporaryPin('');
                    }
                    setScheduleStep(4);
                  }}>
                  <span className={`${styles.maintenanceChoiceIcon} ${tone.icon}`}><ScheduleChoiceIcon kind="person"/></span>
                  <strong>My business</strong><small>Keep this job with my account.</small>
                </button>
                <button className={`${styles.maintenanceChoiceCard} ${tone.card}`} type="button" data-tone="blue"
                  disabled={!staff.length} aria-pressed={!!recipient.staffId} onClick={()=>setChooseStaff(true)}>
                  <span className={`${styles.maintenanceChoiceIcon} ${tone.icon}`}><ScheduleChoiceIcon kind="team"/></span>
                  <strong>A team member</strong><small>{staff.length ? 'Choose a technician.' : 'No team members available.'}</small>
                </button>
              </div>
            </>) : scheduleStep === 4 && recipient ? <>
              <MaintenanceDropdown label="Email reminders" mail value={recipient.email}
                options={[...(!recipient.staffId ? [{value:'dealer',label:'My business email'}] : []),
                  {value:'custom',label:'Enter email address'},{value:'off',label:'Off'}]}
                onChange={email=>{dirty.current=true;setRecipient({...recipient,email:email as DealerRecipient['email'],address:''})}}/>
              {recipient.email === 'custom' && <label className={styles.filterField}>
                <span>Send assignment and reminders to</span>
                <input type="email" required maxLength={254} value={recipient.address} placeholder="name@example.com"
                  onChange={e=>setRecipient({...recipient,address:e.target.value})}/>
              </label>}
            </> : (
              <ScheduleFields editing={!!initialRecord} step={scheduleStep === lastStep ? 4 : scheduleStep}
                draft={{ ...draft, usageMetric: asset.usageMetric }}
                current={asset.currentUsage} notesLimit={4000} update={updateDraft} />
            )}
            {scheduleStep===lastStep && recipient && <ReviewNote workshop title="Workshop instructions"
              value={instructions} limit={1000} onChange={setInstructions}/>}
          </div>
          {validation.feedback ?? (error ? <MaintenanceFeedback>{error}</MaintenanceFeedback> : null)}
        </div>
        <footer className={styles.modalFooter}>
          {scheduleStep > 0 || (!initialRecord && !initialProposal) ? <button className={styles.secondaryButton} type="button" onClick={goBack} disabled={saving}>Back</button> : null}
          {!(offerPin && scheduleStep === 5) && !(scheduleStep===3 && recipient && !chooseStaff) && <button className={maintenanceStyles.primaryAction} data-primary-action type="button" disabled={saving} onClick={(event) => {
            if (!validation.validate(event.currentTarget.closest('section'))) return;
            setError('');
            if(scheduleStep===3 && recipient && chooseStaff && !staff.some(person=>person.value===recipient.staffId)){
              setError('Choose a team member.');return;
            }
            if(scheduleStep===4 && recipient?.email==='custom' && !/^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(recipient.address.trim())){
              setError('Enter one valid reminder email address.');return;
            }
            if (scheduleStep < lastStep) setScheduleStep(current=>draft.problemRepair && current===1 ? 3 : current+1);
            else void submit();
          }}>{saving ? 'Saving…' : scheduleStep < lastStep ? 'Next' : initialRecord || initialProposal ? 'Save changes' : draft.problemRepair ? 'Schedule repair' : `Schedule ${draft.maintenanceType}`}</button>}
        </footer>
      </section>
    </div>
  );
}



