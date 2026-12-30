'use client';
import SuggestionInput from './SuggestionInput';
import { StepFeedback } from './asset-register/useAssetFlowTransition';
import AssetChooseIcon from './AssetChooseIcon';

import { createContext, useContext, Children, isValidElement, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import styles from './FilterFlow.module.css';
import DropdownOverlay from './DropdownOverlay';
import picker from './AssetPicker.module.css';
import AssetPickerDetail from './AssetPickerDetail';
import AssetSerialNumber from './AssetSerialNumber';

type FilterAssetPicker = { title: string; assets: Array<{ id: string; title: string; meta?: string; serialNumber?: string; selectedMethod?: string; categoryLabel?: string }> };

const ChoiceStep = createContext<{ advance: () => void; setManual: (manual:boolean) => void } | null>(null);
const SetInvalid = createContext<(invalid: boolean) => void>(() => {});

export function FilterProgress({ step, total }: { step: number; total: number }) {
  return <div className={styles.steps} role="status">
    Step {step} of {total}
    <span aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} data-filled={i < step} />)}</span>
  </div>;
}

/** Shared filter dialog: keep choices in the caller so Back never loses an answer. */
export default function FilterFlow({ backClassName, headerProgress, stepFeedback, onBack, initialStep = 0, resetOnClear = false, dimOnOpen = false, activeCount, footerStart, title, children, onClose, onExit, nextClassName, onClear, onApply, dialogRef, grouped = false, advanceOnLastChoice = false, applyLabel = 'Apply filters' }: {
  backClassName?: string;
  onBack?: () => void;
  headerProgress?: (index: number, count: number) => ReactNode;
  stepFeedback?: boolean;
  initialStep?: number;
  resetOnClear?: boolean;
  dimOnOpen?: boolean;
  activeCount?: number;
  footerStart?: ReactNode;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onExit?: () => void;
  nextClassName?: string;
  onClear: () => void;
  onApply: () => void;
  dialogRef?: Ref<HTMLDivElement>;
  grouped?: boolean;
  applyLabel?: string;
  advanceOnLastChoice?: boolean;
}) {
  const titleId = useId();
  const steps = Children.toArray(children);
  const [step, setStep] = useState(initialStep);
  const [invalid, setInvalid] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [manual, setManual] = useState(false);
  function moveTo(index: number) {
    setShowDetails(false);
    setManual(false);
    setInvalid(false);
    setStep(index);
  }
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const currentStep = Math.min(step, steps.length - 1);
  const finalStep = currentStep === steps.length - 1;
  const question = steps[currentStep];
  const field = isValidElement<{label?: string; assetPicker?: FilterAssetPicker; disabled?: boolean; presentation?: string; dialogClassName?: string; overview?: ChoiceOverview; onChange: (value: string) => void}>(question)
    && question.type === FilterQuestion ? question.props : undefined;
  const overview = !showDetails && !field?.disabled ? field?.overview : undefined;
  const assetPicker = !field?.disabled ? field?.assetPicker : undefined;
  const heading = <h2 id={titleId}>{assetPicker?.title || title}</h2>;
  const singleChoice = !grouped && !field?.disabled && (assetPicker || field?.presentation ||
    (isValidElement(question) && question.type === FilterThresholdQuestion));
  // Only navigation steps advance. Applying the last filter remains explicit.
  const direct = singleChoice && (!finalStep || advanceOnLastChoice);
  const advance = () => {
    const invalidField = bodyRef.current?.querySelector<HTMLInputElement>('input:invalid');
    if (invalidField) { invalidField.reportValidity(); return; }
    if (finalStep) onApply();
    else moveTo(currentStep + 1);
  };

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { if (overflow !== 'hidden') document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);

  useEffect(() => { bodyRef.current?.focus(); }, [currentStep, showDetails]);

  return (
    <div className={styles.overlay} data-website-overlay onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div style={stepFeedback ? {position:'relative'} : undefined} className={assetPicker ? `${styles.dialog} ${picker.modal}` : `${styles.dialog} ${grouped ? styles.overviewDialog : styles.staged} ${overview ? '' : field?.dialogClassName ?? ''}`} data-dim-on-open={dimOnOpen || undefined} data-register-filters={activeCount !== undefined || undefined} data-asset-choice-modal={assetPicker ? "true" : undefined} ref={(node) => {
        rootRef.current = node;
        if (typeof dialogRef === 'function') dialogRef(node);
        else if (dialogRef) (dialogRef as { current: HTMLDivElement | null }).current = node;
      }} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
        if (event.key !== 'Tab') return;
        event.stopPropagation();
        const controls = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? []);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === bodyRef.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
        {stepFeedback && <StepFeedback key={currentStep} label={field?.label || title} />}
        <header className={styles.header} data-asset-choice-header={assetPicker ? "true" : undefined}>
          <div className={headerProgress ? styles.headingWidth : undefined}>
            {headerProgress ? (
              <div className={styles.splitHeading}>{heading}{headerProgress(currentStep, steps.length)}</div>
            ) : (
              <>{heading}<FilterProgress step={currentStep + 1} total={steps.length} /></>
            )}
            {activeCount ? <span className={styles.filterCount}>{activeCount} active</span> : null}
          </div>
          <button className={styles.close} type="button" onClick={onExit ?? onClose} aria-label="Close filters" data-modal-close="true">×</button>
        </header>
        <div className={assetPicker ? picker.contents : styles.body} ref={bodyRef} tabIndex={-1} key={currentStep}>
          <SetInvalid.Provider value={setInvalid}>
            <ChoiceStep.Provider value={direct ? {advance, setManual} : null}>
              {overview && field ? overview(value => {
                field.onChange(value);
                if (direct) advance();
              }, () => setShowDetails(true)) : question}
            </ChoiceStep.Provider>
          </SetInvalid.Provider>
        </div>
        <footer className={styles.footer} data-asset-choice-footer={assetPicker ? "true" : undefined}>
          {footerStart}
          <button type="button" className={styles.clear} onClick={() => { onClear(); if (resetOnClear) moveTo(0); else if (!grouped) onClose(); }}>{onBack ? 'Cancel' : 'Clear filters'}</button>
          {(showDetails || currentStep > 0 || onBack) && <button type="button" className={`${styles.back} ${backClassName ?? ''}`} onClick={() => showDetails ? setShowDetails(false) : currentStep ? moveTo(currentStep - 1) : onBack?.()}>Back</button>}
          {(!direct || manual) && <button
            key={finalStep ? 'apply' : 'next'}
            type="button"
            data-asset-choice-action={assetPicker ? 'primary' : undefined}
            className={`${styles.primary} ${nextClassName ?? ''}`}
            disabled={invalid}
            aria-live={finalStep && activeCount !== undefined ? 'polite' : undefined}
            onClick={advance}
          >
            {finalStep ? applyLabel : 'Next'}
          </button>}
        </footer>
      </div>
    </div>
  );
}

type ChoiceOverview = (choose: (value: string) => void, openDetails: () => void) => ReactNode;

export function FilterQuestion({ renderChoices, presentation, year, yearRange, clearable, label, value, options, onChange, disabled = false, searchable = false, searchPlaceholder = 'Search options', noMatchesLabel = 'No matches found', menuClassName = '', disabledHint = 'Choose a specific option in the previous question to narrow this further, or continue with all.', assetPicker }: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  dialogClassName?: string;
  overview?: ChoiceOverview;
  renderChoices?: (choose: (value: string) => void) => ReactNode;
  presentation?: 'cards' | 'year' | 'month' | 'list';
  year?: string;
  yearRange?: [number, number];
  clearable?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  noMatchesLabel?: string;
  menuClassName?: string;
  disabledHint?: string;
  assetPicker?: FilterAssetPicker;
}) {
  const id = useId();
  const navigation = useContext(ChoiceStep);
  function chooseRow(next:string) {
    onChange(next);
    navigation?.advance();
  }
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef({ text: '', time: 0 });
  const menuId = `${id}-options`;
  const matches = options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  // Keep the current selection and the unrestricted option available while searching.
  const visible = presentation === 'list' && options[0]?.value !== 'all' ? matches
    : options.filter((option, index) => index === 0 || option.value === value || matches.includes(option));
  const activeIndex = Math.min(active, visible.length - 1);
  const selected = options.find((option) => option.value === value) ?? options[0];
  function openMenu() {
    setActive(Math.max(0, visible.findIndex((option) => option.value === value)));
    setOpen(true);
  }
  function choose(next: string) {
    onChange(next);
    setOpen(false);
    triggerRef.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!questionRef.current?.contains(target) && !document.getElementById(menuId)?.contains(target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open, menuId]);
  useEffect(() => {
    if (open) document.getElementById(`${menuId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, menuId]);
  if (renderChoices && !disabled) return <div role="group" aria-label={label}>{renderChoices(chooseRow)}</div>;
  if (presentation === 'list') return <div className={styles.question} role="group" aria-labelledby={id}>
    <label id={id} htmlFor={menuId}>{label}</label>
    <input id={menuId} type="search" placeholder={searchPlaceholder} value={query} onChange={event => setQuery(event.target.value)} />
    <div className={styles.results}>
      {visible.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => chooseRow(option.value)}>
        {option.label}{value === option.value && <span aria-hidden="true">✓</span>}
      </button>)}
      {!matches.length && <small role="status">{noMatchesLabel}</small>}
    </div>
  </div>;
  if (presentation) return <ChoiceGrid kind={presentation} label={label} year={year} yearRange={yearRange}
    options={options} value={value} disabled={disabled} onChange={onChange} />;
  if (assetPicker && disabled) return <p className={styles.hint}>Go back to choose an owner, or continue with all assets.</p>;
  if (assetPicker) return <>
    <div data-asset-choice-toolbar="true"><input aria-label="Search saved assets" placeholder="Search assets..." value={query} onChange={event=>setQuery(event.target.value)} /><button type="button" onClick={()=>setQuery('')}>Clear</button></div>
    <div data-asset-choice-list="true">{options.filter((option,index)=>index === 0 || `${option.label} ${assetPicker.assets.find(asset=>asset.id === option.value)?.serialNumber || ''}`.toLowerCase().includes(query.trim().toLowerCase())).map(option=>{
      const asset=assetPicker.assets.find(asset=>asset.id === option.value);
      return <button key={option.value} type="button" data-asset-choice-row="true" data-asset-choice-selected={value === option.value} aria-pressed={value === option.value} onClick={()=>chooseRow(option.value)}>
        <span data-asset-choice-copy="true"><strong>{option.label}</strong>{asset?.meta ? <small data-asset-choice-meta="true">{asset.meta}</small> : null}{asset?.selectedMethod ? <AssetPickerDetail>{[asset.categoryLabel, asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'].filter(Boolean).join(' · ')}</AssetPickerDetail> : null}{asset ? <AssetSerialNumber value={asset.serialNumber} /> : null}</span>
        <span data-asset-choice-value="true"><AssetChooseIcon selected={value === option.value} /></span>
      </button>;
    })}</div>
  </>;
  return <div className={styles.question} data-filter-active={value !== options[0]?.value} ref={questionRef}>
    <label id={`${id}-label`} htmlFor={id}>{label}</label>
    {searchable && !disabled ? <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} placeholder={searchPlaceholder} aria-label={searchPlaceholder} /> : null}
    <button id={id} ref={triggerRef} type="button" className={styles.selectTrigger} disabled={disabled}
      role="combobox" aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open ? menuId : undefined} aria-activedescendant={open && activeIndex >= 0 ? `${menuId}-${activeIndex}` : undefined}
      onClick={() => open ? setOpen(false) : openMenu()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
        if (event.key === 'Tab') { setOpen(false); return; }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (!open) { openMenu(); return; }
          setActive(event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : Math.max(0, Math.min(visible.length - 1, activeIndex + (event.key === 'ArrowDown' ? 1 : -1))));
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (open && visible[activeIndex]) choose(visible[activeIndex].value); else openMenu();
        } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          const now = Date.now();
          const text = (now - typeaheadRef.current.time < 600 ? typeaheadRef.current.text : '') + event.key.toLowerCase();
          typeaheadRef.current = { text, time: now };
          const index = visible.findIndex((option) => option.label.toLowerCase().startsWith(text));
          if (index >= 0) { setActive(index); setOpen(true); }
        }
      }}>
      <span className={styles.selectedLabel}>{selected?.label ?? 'Choose an option'}</span>
      <span className={styles.chevronSlot} aria-hidden="true"><svg viewBox="0 0 24 24" className={open ? styles.chevronOpen : undefined}><path d="m6 9 6 6 6-6" /></svg></span>
    </button>
    {clearable && value && !disabled ? <button className={styles.resetField} type="button" aria-label={`Clear ${label}`} onClick={() => choose('')}>×</button> : null}
    {open && !disabled ? <DropdownOverlay id={menuId} anchorRef={triggerRef} className={`${styles.selectMenu} ${menuClassName}`} role="listbox" aria-labelledby={`${id}-label`} maxHeight={280}>
      {visible.map((option, index) => <button key={option.value} id={`${menuId}-${index}`} type="button" role="option" aria-selected={option.value === value} tabIndex={-1}
        className={`${styles.selectOption} ${index === activeIndex ? styles.optionFocused : ''}`}
        onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option.value)}>
        <span>{option.label}</span><span className={styles.optionCheck} aria-hidden="true">{option.value === value ? '✓' : ''}</span>
      </button>)}
    </DropdownOverlay> : null}
    {query.trim() && !matches.length ? <small role="status">{noMatchesLabel}</small> : null}
    {disabled ? <small>{disabledHint}</small> : null}
  </div>;
}

/** Presets keep the flow simple while retaining arbitrary maintenance thresholds. */
export function FilterThresholdQuestion({ label, unit, value, presets, onChange }: {
  label: string;
  unit: string;
  value: string;
  presets: number[];
  onChange: (value: string) => void;
}) {
  const setInvalid = useContext(SetInvalid);
  const [custom, setCustom] = useState(Boolean(value) && !presets.some((preset) => String(preset) === value));
  return <div className={styles.question}>
    <FilterQuestion presentation="cards" label={label} value={custom ? 'custom' : value} options={[
      { value: '', label: 'Any time' },
      ...presets.map((preset) => ({ value: String(preset), label: `Within ${preset.toLocaleString('en-ZA')} ${unit}` })),
      { value: 'custom', label: 'Enter a limit' },
    ]} onChange={(next) => { setCustom(next === 'custom'); setInvalid(next === 'custom'); onChange(next === 'custom' ? '' : next); }} />
    {custom ? <label>Maximum {unit}<input autoFocus type="number" min="0" step="1" value={value} onChange={event => {
      const next = event.target.value;
      if (!next || /^\d+$/.test(next)) {
        setInvalid(!next);
        onChange(next);
      }
    }} /></label> : null}
    <small>Overdue maintenance stays included. If you set several limits, any matching limit is enough.</small>
  </div>;
}

const localYear = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Africa/Johannesburg' });
const symbols: Record<string, string> = {
  asset_issue: 'M2 21h12M4 21V4h9v17M4 10h9M13 13h2q2 0 2 2v2a2 2 0 0 0 4 0v-4M16 7h6m-3-3 3 3-3 3',
  stock_in: 'M2 16V6h12v10M2 16h2m4 0h8m4 0h2v-5l-3-3h-5M6 18a2 2 0 1 0 0-4 2 2 0 1 0 0 4M18 18a2 2 0 1 0 0-4 2 2 0 1 0 0 4',
  stock_readings: 'M3 18a10 10 0 1 1 18 0H3ZM12 15l5-6M6 12h1m5-6v1m5 5h1',
  attention: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6m0 3v.1',
  shortfall: 'M3 5l7 7 4-4 7 10m-7 0h7v-7',
  manual: 'M4 20l4-1L21 6l-3-3L5 16zM15 6l3 3',
  automatic: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  needs_review: 'M12 8v5m0 3v.1M12 2 1 21h22z',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  done: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  upcoming: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  repair: 'M21 6a6 6 0 0 1-7 8l-7 7-4-4 7-7a6 6 0 0 1 8-7l-4 4 3 3z',
  viewed: 'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  new: 'M4 12h16M12 4v16',
  all_storage_units: 'M3 20V7a4 4 0 0 1 8 0v13H3ZM13 20V7a4 4 0 0 1 8 0v13h-8ZM3 10h8m2 0h8',
  single_unit: 'M6 21V8a6 6 0 0 1 12 0v13H6ZM6 10h12m-9 4h3m-3 3h3',
  fuel_slip: 'M3 21h12M5 21V3h9v18M5 10h9m0 3h3v4a2 2 0 0 0 4 0V8l-4-4',
  all: 'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4',
};
const iconKeys: Record<string, string> = {
  custom: 'manual', attention: 'attention', overdue: 'calendar', warning: 'needs_review', over_budget: 'shortfall',
  completed: 'done', on_track: 'done', checkup: 'done', service: 'repair', tracking: 'viewed',
  monthly: 'calendar', annual: 'calendar', recurring: 'calendar', open: 'upcoming',
};

function ChoiceGrid({ kind, label, year, yearRange = [1000, 9999], options, value, disabled, onChange }: {
  kind: 'cards' | 'year' | 'month';
  label: string;
  year?: string;
  yearRange?: [number, number];
  options: readonly { value: string; label: string }[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const setInvalid = useContext(SetInvalid);
  const id = useId();
  const navigation = useContext(ChoiceStep);
  const current = localYear.format(new Date());
  const recent = [current, String(Number(current) - 1)];
  const all = options[0]?.value ?? 'all';
  const [custom, setCustom] = useState(kind === 'year' && Boolean(value) && value !== all && !recent.includes(value));
  const [input, setInput] = useState(custom ? value : '');
  const setManual = navigation?.setManual;
  useEffect(() => {
    setManual?.(custom || value === 'custom');
  }, [custom, value, setManual]);
  const valid = (text: string) => /^[1-9]\d{3}$/.test(text) && Number(text) >= yearRange[0] && Number(text) <= yearRange[1];
  const choices = kind === 'year' ? [
    { value: all, label: 'All years' },
    ...recent.map(value => ({ value, label: value })),
    { value: 'custom', label: 'Custom year' },
  ] : kind === 'month' ? options.slice(1) : options;
  const month = kind === 'month';
  const heading = month && year && year !== 'all' ? `Which month in ${year}?` : label;
  return <div className={styles.choices} role="group" aria-labelledby={id}>
    <div className={styles.prompt}>
      <h3 id={id}>{heading}</h3>
      {month && <button type="button" disabled={disabled} aria-pressed={value === all} onClick={() => { onChange(all); navigation?.advance(); }}>All months</button>}
    </div>
    {disabled && <p className={styles.hint}>Choose a year to filter by month, or apply filters for all months.</p>}
    <div className={styles.grid} data-months={month} data-count={choices.length}>
      {choices.map(option => {
        const selected = custom ? option.value === 'custom' : value === option.value;
        const icon = kind === 'year' && option.value !== 'custom' ? 'calendar' : iconKeys[option.value] ?? option.value;
        return <button type="button" data-choice={option.value} key={option.value} aria-pressed={selected} disabled={disabled} onClick={() => {
          const manual = kind === 'year' && option.value === 'custom';
          setCustom(manual);
          setInvalid(manual && !valid(input));
          if (!manual) onChange(option.value);
          else if (valid(input)) onChange(input);
          if (option.value !== 'custom') navigation?.advance();
        }}>
          {!month && <span aria-hidden="true"><svg viewBox="0 0 24 24"><path d={symbols[icon] ?? symbols.all} /></svg></span>}
          {option.label}
          {selected && <i aria-hidden="true">✓</i>}
        </button>;
      })}
    </div>
    {custom && <label className={styles.manualYear}>
      Enter year
      <SuggestionInput autoFocus inputMode="numeric" placeholder="YYYY" maxLength={4} value={input} suggestions={options.slice(1).filter(o => !recent.includes(o.value)).map(o => o.value)}
        aria-invalid={!!input && !valid(input)} aria-describedby={id + '-hint'} onChange={event => {
          const next = event.target.value.replace(/\D/g, '');
          setInput(next);
          setInvalid(!valid(next));
          if (valid(next)) onChange(next);
        }} />
      <small id={id + '-hint'}>{yearRange[0] === 1000 ? 'Enter a four-digit year.' : `Enter a year from ${yearRange[0]} to ${yearRange[1]}.`}</small>
    </label>}
  </div>;
}
