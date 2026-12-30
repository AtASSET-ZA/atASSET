'use client';

import { useEffect, useRef, useState } from 'react';
import { addDateInterval, maintenanceUnit } from '../../lib/maintenance-units';
import CostDetailIcon from '../../components/CostDetailIcon';
import styles from './page.module.css';
import review from '../../components/MaintenanceReview.module.css';
import { usagePreview } from './usage-preview';
import { dateOnly, formatUsage, numberText, typeLabel } from './schedule-format';
import ScheduleDatePicker from './ScheduleDatePicker';

export type MaintenanceType = 'service' | 'checkup';
export type TriggerType = 'date' | 'usage';
export type UsageMetric = 'hours' | 'km' | 'percentage';
export type DateIntervalUnit = 'days' | 'weeks' | 'months';
export type UsageIntervalUnit = 'hours' | 'km' | 'percentage';
export type IntervalUnit = DateIntervalUnit | UsageIntervalUnit;

export type DropdownOption = {
  value: string;
  label: string;
};

export type ScheduleDraft = {
  problemRepair?: boolean;
  combined?: boolean;
  calendarDays?: string;
  calendarMonths?: string;
  maintenanceType: MaintenanceType;
  triggerType: TriggerType;
  notes: string;
  dueDate: string;
  dueUsage: string;
  usageMetric: UsageMetric;
  alertBeforeValue: string;
  alertBeforeUnit: IntervalUnit;
  recurringEnabled: boolean;
  recurringIntervalValue: string;
  recurringIntervalUnit: IntervalUnit;
};

export function calendarPayload(draft: Omit<ScheduleDraft,'usageMetric'>) {
  return draft.triggerType==='usage' && draft.combined ? {
    alertDays:Number(draft.calendarDays ?? 7),
    months:draft.recurringEnabled ? Number(draft.calendarMonths ?? 12) : null,
  } : null;
}

export function CheckIcon() {
  return (
    <svg className={styles.buttonIcon} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M9.2 16.6 4.9 12.3a1 1 0 1 1 1.4-1.4l2.9 2.9 8.5-8.5a1 1 0 0 1 1.4 1.4l-9.2 9.9a1 1 0 0 1-1.4 0Z" />
    </svg>
  );
}

export function ChevronDownIcon({ className }: { className?: string } = {}) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path fill="currentColor" d="M5.2 7.5 10 12.3l4.8-4.8 1.1 1.1-5.3 5.3a.9.9 0 0 1-1.2 0L4.1 8.6l1.1-1.1Z" />
    </svg>
  );
}

const DATE_UNIT_OPTIONS: DropdownOption[] = [
  { value: 'days', label: 'days' },
  { value: 'weeks', label: 'weeks' },
  { value: 'months', label: 'months' },
];

type MaintenanceDropdownProps = {
  person?: boolean;
  mail?: boolean;
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  hideLabel?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  noMatchesLabel?: string;
};

export function MaintenanceDropdown({
  person = false,
  mail = false,
  label,
  value,
  options,
  onChange,
  className = '',
  disabled = false,
  hideLabel = false,
  searchable = false,
  searchPlaceholder = 'Search options',
  noMatchesLabel = 'No options found',
}: MaintenanceDropdownProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const selectedOption = options.find((option) => option.value === value) ?? options[0];
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleOptions = searchable && normalizedQuery
    ? options.filter((option) => option.label.toLowerCase().includes(normalizedQuery))
    : options;

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target;
      if (rootRef.current && target instanceof Node && !rootRef.current.contains(target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) setSearchQuery('');
  }, [isOpen]);

  const fieldClassName = hideLabel ? styles.dropdownOnlyField : styles.filterField;

  return (
    <div className={`${fieldClassName} ${className}`.trim()}>
      {hideLabel ? null : <span>{label}</span>}
      <div
        ref={rootRef}
        className={`${styles.customFilterSelect} ${isOpen ? styles.customFilterSelectOpen : ''} ${disabled ? styles.customFilterSelectDisabled : ''}`}
      >
        <button
          type="button"
          className={`${styles.customFilterSelectButton} ${isOpen ? styles.customFilterSelectButtonOpen : ''}`}
          onClick={() => setIsOpen((open) => !open)}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label={label}
        >
          {person && <CostDetailIcon kind="person" />}
          {mail && <svg width="1.2em" height="1.2em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></svg>}
          <span className={styles.customFilterSelectButtonText}>{selectedOption?.label ?? 'Choose option'}</span>
          <ChevronDownIcon className={styles.customFilterSelectChevron} />
        </button>

        {isOpen ? (
          <div className={`${styles.customFilterSelectMenu} ${styles.scheduleDropdownMenu}`} data-inline-listbox="maintenance-schedule" role="listbox" aria-label={label} onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="option"]'));
            if (!items.length) return;
            event.preventDefault();
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
            items[next]?.focus();
          }}>
            {searchable ? (
              <div className={styles.customFilterSearchRow}>
                <input
                  type="search"
                  className={styles.customFilterSearchInput}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  autoComplete="off"
                />
              </div>
            ) : null}

            {visibleOptions.length ? (
              visibleOptions.map((option) => {
                const isSelected = option.value === value;
                return (
                  <button
                    key={`${label}-${option.value}`}
                    type="button"
                    className={`${styles.customFilterSelectOption} ${isSelected ? styles.customFilterSelectOptionActive : ''}`}
                    onClick={() => {
                      onChange(option.value);
                      setIsOpen(false);
                      rootRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
                    }}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <span className={styles.customFilterSelectOptionLabel}>{option.label}</span>
                    {isSelected ? <CheckIcon /> : null}
                  </button>
                );
              })
            ) : (
              <div className={`${styles.customFilterSelectOption} ${styles.customFilterSelectEmptyOption}`} role="option" aria-disabled="true">
                <span className={styles.customFilterSelectOptionLabel}>{noMatchesLabel}</span>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ScheduleSummary({ draft, assigned, email, pinEnabled }: {
  draft: ScheduleDraft; assigned?: string; email?: string; pinEnabled?: boolean;
}) {
  const usage = draft.triggerType === 'usage';
  const combined = usage && draft.combined;
  const interval = (amount: string, unit: IntervalUnit) => {
    if (usage) return formatUsage(Number(amount), draft.usageMetric);
    return amount + ' ' + (Number(amount) === 1 ? unit.replace(/s$/, '') : unit);
  };
  const due = usage ? formatUsage(Number(draft.dueUsage), draft.usageMetric) : dateOnly(draft.dueDate);
  const repeat = interval(draft.recurringIntervalValue, draft.recurringIntervalUnit);
  const reminder = interval(draft.alertBeforeValue, draft.alertBeforeUnit);
  const months = Number(draft.calendarMonths ?? 12);
  const days = Number(draft.calendarDays ?? 7);
  const recipient = email === 'My account' || email === 'My business email' ? 'me'
    : email === 'Owner' ? 'the owner' : email === 'Dealer account' ? 'the dealer' : email;
  const reminderLabel = !email || email === 'Off' ? 'Reminder' : 'Email ' + recipient;
  return <div className={review.summary} aria-label="Schedule summary">
    <div><CostDetailIcon kind={usage ? 'usage' : 'calendar'}/>
      <span>{usage ? 'Due at ' : 'Due on '}<strong>{due}</strong>
        {combined && <> or <strong>{dateOnly(draft.dueDate)}</strong>, whichever comes first</>}
        {draft.recurringEnabled ? <>, then every <strong>{repeat}{combined && ' or ' + months + (months === 1 ? ' month' : ' months')}</strong></> : ' · Once only'}
      </span>
    </div>
    <div><CostDetailIcon kind={email && email !== 'Off' ? 'mail' : 'clock'}/>
      <span>{reminderLabel} {Number(draft.alertBeforeValue)
        ? <><strong>{reminder}</strong> before {draft.recurringEnabled ? 'each' : 'the'} {draft.problemRepair?'repair':draft.maintenanceType}</>
        : 'when due'}
        {combined && (days ? ' or ' + days + (days === 1 ? ' day' : ' days') + ' before the due date' : ' or on the due date')}
        {email === 'Off' && ' · Email off'}
      </span>
    </div>
    {(assigned || pinEnabled) && <div><CostDetailIcon kind="person"/>
      <span>{assigned === 'Unassigned' ? 'Unassigned' : assigned && <>Assigned to <strong>{assigned === 'Myself' ? 'me' : assigned}</strong></>}
        {pinEnabled && <>{assigned && ' · '}Temporary PIN enabled</>}
      </span>
    </div>}
  </div>;
}

export function ReviewNote({ title, value, limit, workshop = false, onChange, children, sharing }: {
  title: string; value: string; limit?: number; workshop?: boolean; onChange: (text: string) => void;
  children?: React.ReactNode; sharing?: boolean;
}) {
  return <details className={review.row} data-workshop={workshop || undefined}>
    <summary>
      <CostDetailIcon kind={workshop ? 'maintenance' : 'document'} />
      <span>{workshop && children ? 'Workshop options' : title}
        {workshop && children && <small>{sharing ? 'Checklist shared' : 'Instructions, checklist and saved parts'}</small>}
      </span>
      {value.trim() && <b>✓ {workshop && children ? 'Instructions added' : 'Added'}</b>}
      <ChevronDownIcon />
    </summary>
    <div className={review.content}>
      <label className={styles.scheduleField}>
        {workshop && children && <strong>{title}</strong>}
        <small>{workshop ? 'Visible to the person doing this job, including anyone with job PIN access.'
          : 'Visible to the owner and anyone with access to this maintenance record.'}</small>
        <textarea maxLength={limit} aria-label={workshop ? title : 'Notes'} value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={workshop ? 'What should the workshop do?' : 'Add background information for the maintenance record'} />
      </label>
      {children}
    </div>
  </details>;
}

export function ScheduleFields({ step, draft, current, notesLimit, update, editing }: {
  editing?: boolean;
  step: number;
  notesLimit?: number;
  draft: ScheduleDraft;
  current: number | null;
  update: (change: Partial<ScheduleDraft>) => void;
}) {
  const byDate = draft.triggerType === 'date';
  const metric = draft.usageMetric;
  const work = draft.maintenanceType;
  const target = draft.dueUsage === '' ? null : Number(draft.dueUsage);
  const reading = (value: number | null) => formatUsage(value, metric).replace(/,(?=\d{3}\b)/g, ' ');
  const due = byDate ? dateOnly(draft.dueDate) : reading(target);
  const calendarDue = !byDate && draft.combined && draft.dueDate ? dateOnly(draft.dueDate) : '';
  const today = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  const leadTime = byDate ? draft.alertBeforeValue : draft.calendarDays ?? '7';
  const reminderDate = step === 1 && (byDate || calendarDue) && draft.dueDate && leadTime.trim()
    && Number.isInteger(Number(leadTime)) && Number(leadTime) >= 0 && Number(leadTime) <= 36500
    ? addDateInterval(draft.dueDate, -Number(leadTime), byDate ? draft.alertBeforeUnit : 'days') : '';
  const reminderHint = reminderDate && <div role="status" className={styles.scheduleHint} data-warning={reminderDate < today}>
    <CostDetailIcon kind="calendar" />
    {reminderDate < today ? 'Reminder date has passed. Choose a shorter interval.'
      : reminderDate === today ? 'Reminder due today' : 'Reminder on ' + dateOnly(reminderDate)}
  </div>;
  const calendarStatus = !calendarDue ? '' : draft.dueDate === today ? 'Due today'
    : draft.dueDate < today ? 'Calendar date overdue' : 'Due by ' + calendarDue;
  const preview = byDate || (metric === 'percentage' && target != null && target > 100) ? null : usagePreview(target, current, draft.alertBeforeValue);
  const remaining = preview?.remaining;
  const reminder = preview?.reminder;
  const passed = reminder != null && (reminder < 0 || (current != null && reminder < current));
  const remainingText = remaining == null ? '' : remaining === 0 ? 'Due now'
    : `${reading(Math.abs(remaining))} ${remaining < 0 ? 'overdue' : 'remaining'}`;

  if (step === 4) return <ReviewNote title={(draft.problemRepair ? 'Repair' : typeLabel(work)) + ' notes'} value={draft.notes}
    limit={notesLimit} onChange={notes => update({ notes })} />;

  if (step === 0 && byDate) return <ScheduleDatePicker value={draft.dueDate} onChange={dueDate => update({ dueDate })} />;

  const editLimits = step === 0 && editing && !byDate;
  const repeat = step === 2;
  const amount = repeat ? draft.recurringIntervalValue : draft.alertBeforeValue;
  const inputLabel = step === 0 ? 'Due usage' : repeat ? 'Repeat interval' : 'Reminder amount';
  const value = step === 0 ? draft.dueUsage : amount;
  const formatted = numberText(value).replace(/,(?=\d{3}\b)/g, ' ');
  const input = <input aria-label={inputLabel} required type="number" inputMode={byDate ? 'numeric' : 'decimal'}
    max={byDate ? (repeat && draft.recurringIntervalUnit === 'months' ? 1200 : 36500) : metric==='percentage' ? 100 : undefined} min={repeat ? (byDate ? 1 : 0.01) : 0} step={byDate ? 1 : 0.01}
    value={value} aria-describedby={byDate ? undefined : "schedule-unit"}
    onChange={({ target: { value } }) => update(step === 0 ? { dueUsage: value }
      : repeat ? { recurringIntervalValue: value } : { alertBeforeValue: value })} />;

  return (
    <div className={styles.schedulePair} data-combined={draft.combined || undefined} data-edit-limits={editLimits || undefined}>
      {repeat ? (
        <label className={styles.scheduleField}>
          <span>Repeat {work}</span>
          <span className={styles.scheduleSwitch}>
            <input type="checkbox" role="switch" aria-label={`Repeat ${work}`} checked={draft.recurringEnabled}
              onChange={event => update({ recurringEnabled: event.target.checked })} />
            {draft.recurringEnabled ? 'On' : 'Off'}
          </span>
          <small>{draft.recurringEnabled ? `Turn off for a one-off ${work}.` : `One-off ${work}.`}</small>
        </label>
      ) : (
        <div className={styles.scheduleField}>
          <span>{step === 0 ? 'Current reading' : `${draft.problemRepair ? 'Repair' : typeLabel(work)} due ${byDate ? 'on' : 'at'}`}</span>
          <strong>{step === 0 ? (current == null ? 'Not recorded' : reading(current)) : due}</strong>
          {step === 1 && calendarDue && <strong>or {calendarDue}</strong>}
          {step === 1 && remainingText && <small>{remainingText}</small>}
          {calendarDue && (step === 0 || draft.dueDate <= today) && <small>{calendarStatus}</small>}
        </div>
      )}
      {!editLimits && !byDate && draft.combined && (!repeat || draft.recurringEnabled) && (
        step===0 ? <ScheduleDatePicker value={draft.dueDate} onChange={dueDate=>update({dueDate})} /> :
        <label className={styles.scheduleField}>
          <span>{repeat ? 'Repeat every' : 'Remind me'}</span>
            <span data-maintenance-box className={styles.scheduleAmount}>
              <input type="number" inputMode="numeric" aria-label={repeat?'Calendar repeat months':'Calendar reminder days'}
                min={repeat?1:0} max={repeat?1200:36500} step={1} required
                value={repeat ? draft.calendarMonths ?? '12' : draft.calendarDays ?? '7'}
                onChange={e=>update(repeat?{calendarMonths:e.target.value}:{calendarDays:e.target.value})}/>
              <span>{repeat?'months':'days before'}</span>
            </span>
          {reminderHint || <small>Whichever comes first.</small>}
        </label>
      )}
      {(!repeat || draft.recurringEnabled) && (
        <div className={styles.scheduleField}>
          <span>{step === 0 ? `${typeLabel(work)} due at` : repeat ? 'Repeat every' : byDate ? 'Remind me before' : 'Remind me'}</span>
          {byDate ? (
            <div className={styles.maintenanceInlineFields}>
              {input}
              <MaintenanceDropdown label={repeat ? 'Repeat unit' : 'Reminder unit'} hideLabel
                value={repeat ? draft.recurringIntervalUnit : draft.alertBeforeUnit} options={DATE_UNIT_OPTIONS}
                onChange={value => update(repeat ? { recurringIntervalUnit: value as DateIntervalUnit } : { alertBeforeUnit: value as DateIntervalUnit })} />
            </div>
          ) : (
            <label data-maintenance-box className={styles.scheduleAmount}>
              {input}
              {Number(value) >= 1000 && <b aria-hidden="true">{formatted}</b>}
              <span id="schedule-unit">{maintenanceUnit(metric, Number(value))}{step === 1 ? ' before' : ''}</span>
            </label>
          )}
          {byDate && reminderHint}
          <div role="status" className={styles.scheduleHint} data-warning={step === 0 ? remaining != null && remaining < 0 : passed && !repeat}>
            {step === 0 && remainingText && <><CostDetailIcon kind="usage" />{remainingText}</>}
            {step === 1 && reminder != null && <><CostDetailIcon kind="usage" />
              {reminder < 0 ? 'Choose a shorter reminder interval.' : passed ? `Already passed · ${reading(reminder)}`
                : reminder === current ? 'Reminder due now' : `Reminder at ${reading(reminder)}`}
            </>}
            {repeat && <><CostDetailIcon kind={byDate ? "calendar" : "usage"} />First {work} {byDate ? 'on' : 'at'} {due}{calendarDue && ' or '+calendarDue}</>}
          </div>
        </div>
      )}
      {editLimits && <>
        <label className={styles.dueToggle}>
          <CostDetailIcon kind="calendar" />
          <span>
            <strong>Include a due date</strong>
          </span>
          <span className={styles.scheduleSwitch}>
            <input type="checkbox" role="switch" aria-label="Include a due date" checked={!!draft.combined}
              onChange={e=>update({combined:e.target.checked,dueDate:''})}/>
          </span>
        </label>
        {draft.combined && <div className={styles.editDate}>
          <ScheduleDatePicker value={draft.dueDate} onChange={dueDate=>update({dueDate})} />
        </div>}
      </>}
    </div>
  );
}
