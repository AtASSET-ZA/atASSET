'use client';
import { StepFeedback } from './asset-register/useAssetFlowTransition';
import FuelReportOptions from './FuelReportOptions';
import ExportFormatCards from './ExportFormatCards';
import ScopeChoice from './ScopeChoice';
import WholeRowGrid from './WholeRowGrid';
import AssetChooseIcon from './AssetChooseIcon';
import AssetPickerDetail from './AssetPickerDetail';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { FilterQuestion } from './FilterFlow';
import report from './ReportDownload.module.css';
import styles from './ReportDownloadFlow.module.css';
import picker from './AssetPicker.module.css';
import AssetSerialNumber from './AssetSerialNumber';

export type ReportSelection = { assetId: string; year: string; month: string; format: 'pdf' | 'xlsx'; fields: Record<string, string> };
type Choice = { value: string; label: string };
const scopeCopy = {
  fuelSlips: {
    heading: 'Download fuel slip report',
    question: 'Which slips should the report include?',
    all: 'All slips for the selected period.',
    asset: 'Only slips linked to one asset.',
  },
  maintenance: {
    heading: 'Download maintenance report',
    question: 'Which records should the report include?',
    all: 'All records for the selected period.',
    asset: 'Records for one asset.',
  },
  fuelStorage: {
    heading: 'Download fuel storage report',
    question: 'Which storage records should the report include?',
    all: 'All storage records for the selected period.',
    asset: 'Storage records for one asset.',
  },
  budgets: {
    heading: 'Download budget report',
    question: 'Which budgets should the report include?',
    all: 'All budgets for the selected period.',
    asset: 'Budgets linked to one asset.',
  },
  costLedger: {
    heading: 'Download Cost Ledger',
    question: 'Which assets should the ledger include?',
    all: 'All costs for the selected period.',
    asset: 'Costs linked to one asset.',
  },
};

type Props = {
  title: string; allLabel: string;
  scopeKind?: keyof typeof scopeCopy;
  assets: Array<{ id: string; title: string; serialNumber?: string; meta?: string; selectedMethod?: string; categoryLabel?: string }>;
  onFormatBack?: () => void;
  downloadDisabled?: boolean;
  currentResults?: { description: string; empty?: boolean; download: (format: 'pdf' | 'xlsx') => Promise<void> };
  initialYear?: string; initialMonth?: string;
  renderTimeline?: (selection: ReportSelection, change: (selection: ReportSelection) => void, back: () => void, next: () => void, returning: boolean) => ReactNode;
  backClassName?: string;
  describeReport?: (selection: ReportSelection) => string;
  formatOptions?: (selection: ReportSelection, currentOnly: boolean) => ReactNode;
  costStep?: { className: string; content: ReactNode; canContinue: boolean };
  pdfOnly?: boolean; instantDownload?: boolean; compactTimeline?: boolean; skipTimeline?: boolean; years?: string[]; budgetPeriods?: boolean; lockedAssetId?: string;
  fields?: Array<{ key: string; label: string; initial: string; options: Choice[]; allAssetsOnly?: boolean }>;
  scopes?: Array<{ label: string; description: string; field: string; value: string }>;
  onExit?: () => void;
  nextClassName?: string;
  onClose: () => void; onDownload: (selection: ReportSelection) => void | Promise<void>;
};

function ScopeIcon({ kind = 'all' }: { kind?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    {kind === 'asset' ? <><circle cx="12" cy="7" r="4" fill="currentColor" stroke="none" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" fill="currentColor" stroke="none" /></>
      : kind === 'upcoming' ? <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 2v6M17 2v6M3 10h18M12 13v4l3 2" /></>
      : kind === 'done' ? <><circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" /><path d="m7 12 3 3 7-7" stroke="white" strokeWidth="2.2" /></>
      : <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V3H3v13h5M12 13h5M12 17h5" /></>}
  </svg>;
}

function ReportOption({ kind, label, description, coloured, pressed, onClick }: {
  kind: string; label: string; description: string; coloured: boolean; pressed?: boolean; onClick: () => void;
}) {
  if (!coloured) {
    return <button type="button" data-download-option="true" onClick={onClick}>
      <span data-download-icon="true"><ScopeIcon kind={kind} /></span>
      <span data-download-copy="true"><strong>{label}</strong><small>{description}</small></span>
    </button>;
  }
  const colour = kind === 'asset' ? 'blue' : kind === 'upcoming' ? 'amber' : kind === 'done' ? 'purple' : 'green';
  const icon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'asset' ? <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10" />
      : kind === 'upcoming' ? <><path d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M7 2v4m8-4v4M3 9h16" /><circle cx="17" cy="17" r="5" /><path d="M17 14v3l2 1" /></>
      : kind === 'done' ? <><rect x="9" y="2" width="6" height="4" rx="1" /><path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M8 13l3 3 5-6" /></>
      : kind === 'all' ? <><rect x="8" y="8" width="13" height="14" rx="1.5" /><path d="M16 8V2H3v14h5M12 12h5m-5 3h5m-5 3h5" /></>
      : <path d="M8 17H3V2l2 1 2-1 2 1 2-1 2 1 2-1v5M8 7h13v15l-2-1-2 1-2-1-2 1-2-1-3 1zM12 11h5m-5 4h5" />}
  </svg>;
  return <ScopeChoice pressed={pressed} colour={colour} label={label} description={description} icon={icon} onClick={onClick} />;
}

export default function ReportDownloadFlow({ backClassName, describeReport, currentResults: initialResults, onFormatBack, downloadDisabled, initialYear = 'all', initialMonth = 'all', renderTimeline, pdfOnly = false, costStep, formatOptions, title, allLabel, scopeKind, assets, years = [], budgetPeriods = false, lockedAssetId, compactTimeline = false, skipTimeline = false, fields = [], scopes = [], onClose, onExit, nextClassName, onDownload }: Props) {
  // Keep the displayed count and submitted rows together while the ledger refreshes.
  const [currentResults] = useState(initialResults);
  const fuelReport = scopeKind === 'fuelSlips' || scopeKind === 'fuelStorage';
  const preferCurrent = fuelReport || scopeKind==='maintenance' || scopeKind === 'costLedger' || scopeKind === 'budgets';
  const [currentOnly, setCurrentOnly] = useState(Boolean(preferCurrent && currentResults));
  const [step, setStep] = useState<'results' | 'scope' | 'asset' | 'costs' | 'timeline' | 'format'>(lockedAssetId ? (costStep ? 'costs' : skipTimeline ? 'format' : 'timeline') : currentOnly ? 'format' : currentResults ? 'results' : 'scope');
  const [selection, setSelection] = useState<ReportSelection>({ assetId: lockedAssetId || 'all', year: initialYear, month: initialMonth, format: 'pdf', fields: Object.fromEntries(fields.map(field => [field.key, field.initial])) });
  const [returning, setReturning] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const copy = scopeKind ? scopeCopy[scopeKind] : {
    question: 'Choose the records to include.',
    all: 'All records in your chosen period.',
    asset: 'One asset’s records.',
  };
  const closing = useRef(onClose); closing.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    if (compactTimeline) document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    heading.current?.focus();
    return () => { document.body.style.overflow = overflow; if (compactTimeline) document.documentElement.style.overflow = rootOverflow; previous?.focus(); };
  }, []);
  useEffect(() => { heading.current?.focus(); setError(''); }, [step]);
  const currentYear = new Date().getFullYear();
  const availableYears = [...new Set([...years, ...Array.from({ length: currentYear - 2000 + 3 }, (_, index) => String(2000 + index))])].filter(value => /^\d{4}$/.test(value)).sort((a,b) => Number(b)-Number(a));
  const selectedAsset = assets.find(asset => asset.id === selection.assetId);
  const maintenanceTimeline = scopeKind === 'maintenance' && step === 'timeline';
  const statusField = scopeKind === 'maintenance' ? fields.find(field => field.key === 'status') : undefined;
  const maintenanceContext = selectedAsset?.title ||
    statusField?.options.find(option => option.value === selection.fields.status)?.label || allLabel;
  const formatHeading = scopeKind ? scopeCopy[scopeKind].heading : title;
  const formatContext = statusField ? maintenanceContext : selectedAsset?.title === title
    ? selectedAsset.meta || allLabel
    : selectedAsset?.title || (budgetPeriods && lockedAssetId ? title : allLabel);
  const periodLabel = budgetPeriods ? 'Current budget periods' : selection.year === 'all' ? 'All dates' : `${selection.month === 'all' ? '' : new Date(2000, Number(selection.month)-1).toLocaleString('en-ZA',{month:'long'})+' '}${selection.year}`;
  const formatDescription = currentOnly && currentResults ? (currentResults.empty ? 'No matching records. Change your filters or choose a custom download.' : currentResults.description) : describeReport ? describeReport(selection) : fuelReport
    ? [formatContext, periodLabel].join(' · ')
    : scopeKind==='maintenance' && renderTimeline
      ? [selectedAsset?.title, ...fields.map(field=>field.options.find(o=>o.value===selection.fields[field.key])?.label),
          periodLabel, selection.fields.costs==='yes' ? 'Includes linked costs' : ''].filter(Boolean).join(' · ')
      : formatContext;
  async function submit(format: 'pdf' | 'xlsx') {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (currentOnly && currentResults) await currentResults.download(format);
      else await onDownload({ ...selection, format });
      closing.current();
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to download this report. Please try again.'); }
    finally { setBusy(false); }
  }
  function back() {
    if (busy) return;
    if (step === 'format' && onFormatBack) return onFormatBack();
    if (currentResults && (currentOnly || step === 'scope')) {
      setError('');
      setCurrentOnly(preferCurrent && !currentOnly);
      setStep(preferCurrent ? (currentOnly ? 'scope' : 'format') : 'results');
    }
    else if (costStep && step === 'timeline') setStep('format');
    else if (costStep && step === 'format') setStep('costs');
    else if (step === 'costs') {
      if (lockedAssetId) onClose();
      else setStep(selection.assetId === 'all' ? 'scope' : 'asset');
    }
    else if (step === 'format' && !skipTimeline) { setReturning(true); setStep('timeline'); }
    else if ((step === 'timeline' || step === 'format') && !lockedAssetId) setStep(selection.assetId === 'all' ? 'scope' : 'asset');
    else if (step === 'asset') setStep('scope');
    else onClose();
  }

  if (step === 'timeline' && renderTimeline) {
    return renderTimeline(selection, setSelection, () => { setReturning(false); back(); }, () => setStep('format'), returning);
  }
  if (step === 'timeline' && (scopeKind === 'fuelSlips' || scopeKind === 'fuelStorage')) {
    const slips = scopeKind === 'fuelSlips';
    return <FuelReportOptions slips={slips} options={fields.find(f => f.key === 'source')?.options ?? []}
      selection={selection} change={setSelection} years={years} returning={returning}
      back={() => { setReturning(false); back(); }} close={onClose} exit={onExit} next={() => setStep('format')} />;
  }
  return <div className={`${styles.overlay} ${report.backdrop}`} data-website-overlay onClick={event => { if (event.target === event.currentTarget) back(); }}>
    <div ref={dialog} style={scopeKind === 'fuelStorage' ? {position:'relative'} : undefined} className={`${styles.surface} ${step === 'asset' ? picker.modal : report.dialog} ${step === 'costs' ? costStep?.className : ''}`} data-maintenance-timeline={maintenanceTimeline || undefined} data-scope-kind={step === 'scope' ? scopeKind : undefined} data-cost-picker={step === 'costs' || undefined} data-compact-download={compactTimeline && step === 'timeline' ? "true" : undefined} data-download-dialog={step !== 'asset' ? 'true' : undefined} data-asset-choice-modal={step === 'asset' ? 'true' : undefined} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={busy} onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!busy) back(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]') || []).filter(item => item.getClientRects().length);
      const first=items[0], last=items[items.length-1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
      {scopeKind === 'fuelStorage' && <StepFeedback key={step} label={step === 'asset' ? 'Choose an asset' : step === 'format' ? formatHeading : title} />}
      <header data-download-header="true" data-asset-choice-header={step === 'asset' ? 'true' : undefined}><div><h2 id={titleId} ref={heading} tabIndex={-1}>{step === 'scope' ? title : step === 'asset' ? `Choose asset for ${title.replace(/ reports$/i, '').toLowerCase()}` : maintenanceTimeline ? 'Maintenance report' : step === 'timeline' ? budgetPeriods ? 'Budget report options' : 'Choose report timeline' : step === 'format' ? formatHeading : selectedAsset?.title || title}</h2><p>{step === 'results' ? scopeKind === 'budgets' ? copy.question : 'Which costs should the report include?' : step === 'scope' ? copy.question : step === 'asset' ? 'Choose a saved asset.' : step === 'format' ? formatDescription : maintenanceTimeline ? maintenanceContext : `${selectedAsset?.title || allLabel} · ${periodLabel}`}</p></div><button type="button" disabled={busy} onClick={onExit ?? (costStep || step === 'format' ? onClose : back)} aria-label="Close download" data-modal-close="true"><span aria-hidden="true">×</span></button></header>
      <div className={step === 'asset' ? picker.contents : styles.body} data-download-body={step !== 'asset' ? 'true' : undefined}>
        {step === 'results' && currentResults ? <WholeRowGrid data-download-grid="true">
          <ReportOption kind="all" coloured label="Download current results" description={currentResults.description}
            onClick={() => { setCurrentOnly(true); setStep('format'); }} />
          <ReportOption kind="asset" coloured label="Custom download" description={scopeKind === 'budgets' ? 'Choose assets, budget periods, statuses and dates.' : 'Choose assets, categories and dates.'}
            onClick={() => { setCurrentOnly(false); setStep('scope'); }} />
        </WholeRowGrid> : step === 'scope' ? <WholeRowGrid className={busy ? undefined : nextClassName} data-download-grid="true">
          <ReportOption kind={scopeKind === 'fuelSlips' || scopeKind === 'maintenance' ? 'receipts' : 'all'} coloured={!!scopeKind} label={allLabel}
            description={copy.all}
            onClick={() => {
              setSelection(s => ({ ...s, assetId: 'all', ...(renderTimeline || scopeKind === 'fuelSlips' || scopeKind === 'fuelStorage' ? {} : {fields: Object.fromEntries(fields.map(field => [field.key, field.initial]))}) }));
              setStep(costStep ? 'costs' : 'timeline');
            }} />
          <ReportOption kind="asset" coloured={!!scopeKind} label="Specific asset"
            description={copy.asset}
            onClick={() => {
              if (statusField && !renderTimeline) setSelection(s => ({ ...s, fields: { ...s.fields, status: statusField.initial } }));
              setStep('asset');
            }} />
          {scopes.map(scope => <ReportOption key={scope.value} kind={scope.value} coloured={!!scopeKind}
            label={scope.label} description={scope.description} onClick={() => {
              setSelection(s => ({ ...s, assetId: 'all', fields: { ...s.fields, [scope.field]: scope.value } }));
              setStep('timeline');
            }} />)}
        </WholeRowGrid> : step === 'asset' ? <>
          <div data-asset-choice-toolbar="true">
            <input aria-label="Search saved assets" placeholder="Search assets..." value={search} onChange={event=>setSearch(event.target.value)} />
            <button type="button" className={picker.secondary} onClick={()=>setSearch('')}>Clear</button>
          </div>
          <div data-asset-choice-list="true" className={nextClassName}>{assets.filter(asset=>`${asset.title} ${asset.serialNumber || ''} ${scopeKind==='maintenance' ? asset.meta || '' : ''}`.toLowerCase().includes(search.trim().toLowerCase())).map(asset=><button type="button" key={asset.id} data-asset-choice-row="true"
            data-asset-choice-selected={scopeKind === 'budgets' ? selection.assetId === asset.id : undefined}
            aria-pressed={scopeKind === 'budgets' ? selection.assetId === asset.id : undefined} onClick={()=>{setSelection(s=>({...s,assetId:asset.id}));setStep(costStep ? 'costs' : 'timeline');}}>
            <span data-asset-choice-copy="true"><strong>{asset.title}</strong>{asset.meta ? <small data-asset-choice-meta="true">{asset.meta}</small> : null}{asset.selectedMethod ? <AssetPickerDetail>{asset.selectedMethod === 'manual' ? 'Manual' : 'atASSET'}</AssetPickerDetail> : null}<AssetSerialNumber value={asset.serialNumber} /></span>
            <span data-asset-choice-value="true"><AssetChooseIcon selected={scopeKind === 'budgets' && selection.assetId === asset.id} /></span>
          </button>)}{!assets.some(asset=>`${asset.title} ${asset.serialNumber || ''} ${scopeKind==='maintenance' ? asset.meta || '' : ''}`.toLowerCase().includes(search.trim().toLowerCase())) ? <div className={picker.empty}>No saved assets found.</div> : null}</div>
        </> : step === 'costs' ? costStep?.content : step === 'timeline' ? <div className={`${styles.fields} ${maintenanceTimeline ? styles.maintenanceFields : ''} ${budgetPeriods ? styles.budgetFields : ''} ${compactTimeline || costStep ? styles.compactFields : ''}`}>
          {budgetPeriods ? null : <>
            <FilterQuestion menuClassName={styles.timelineMenu} label="Year" value={selection.year} options={[{value:'all',label:'All years'},...availableYears.map(year=>({value:year,label:year}))]} onChange={year=>setSelection(s=>({...s,year,month:'all'}))} />
            <FilterQuestion menuClassName={styles.timelineMenu} label="Month" disabledHint="Choose a year to select a month." value={selection.month} disabled={selection.year === 'all'} options={[{value:'all',label:'All months'},...Array.from({length:12},(_,i)=>({value:String(i+1),label:new Date(2000,i).toLocaleString('en-ZA',{month:'long'})}))]} onChange={month=>setSelection(s=>({...s,month}))} />
          </>}
          {statusField && selection.assetId !== 'all' && (
            <div className={styles.statusGroup} role="group" aria-label={statusField.label}>
              <span>{statusField.label}</span>
              <div className={styles.statusOptions}>
                {statusField.options.map(option => (
                  <ReportOption key={option.value} kind={option.value} coloured
                    label={option.value === 'all' ? option.label : option.label.replace(/ maintenance$/, '')}
                    description={scopes.find(scope => scope.value === option.value)?.description ?? copy.all}
                    pressed={selection.fields.status === option.value}
                    onClick={() => setSelection(s => ({ ...s, fields: { ...s.fields, status: option.value } }))}
                  />
                ))}
              </div>
            </div>
          )}
          {fields.filter(field=>field !== statusField && (!field.allAssetsOnly || selection.assetId === 'all')).map(field=><FilterQuestion menuClassName={budgetPeriods ? `${styles.timelineMenu} ${styles.budgetMenu}` : styles.timelineMenu} key={field.key} label={field.label} value={selection.fields[field.key]} options={field.options} onChange={value=>setSelection(s=>({...s,fields:{...s.fields,[field.key]:value}}))} />)}
        </div> : <>
          {formatOptions?.(selection, currentOnly)}
          <ExportFormatCards className={busy ? undefined : nextClassName} pdfOnly={pdfOnly}
            disabled={busy || (downloadDisabled && !currentOnly) || (currentOnly && currentResults?.empty)}
            onChoose={format => {
              if (currentOnly || !costStep) return void submit(format);
              setSelection(s => ({...s, format}));
              setStep('timeline');
            }} />
        </>}
        {busy ? <p role="status">Preparing report…</p> : null}{error ? <p role="alert" className={styles.error}>{error}</p> : null}
      </div>
      {(scopeKind !== 'maintenance' || step !== 'scope' || currentResults) && <footer data-download-footer="true" data-asset-choice-footer={step === 'asset' ? 'true' : undefined}>
        {step !== 'results' && (step !== 'scope' || currentResults) && !(lockedAssetId && !onFormatBack && (costStep ? step === 'costs' : step === 'timeline' || skipTimeline)) &&
          <button type="button" disabled={busy} className={preferCurrent && currentOnly ? undefined : backClassName} data-export-back onClick={back}>{preferCurrent && currentOnly ? 'Custom download' : 'Back'}</button>}
        {scopeKind !== 'maintenance' && <button type="button" disabled={busy} onClick={costStep || fuelReport || step === 'format' ? onClose : back}>Cancel</button>}
        {step === 'costs' && <button type="button" data-download-primary="true" disabled={!costStep?.canContinue}
          onClick={() => setStep('format')}>Next</button>}
        {step === 'timeline' && <button type="button" className={nextClassName} disabled={busy} data-download-primary="true"
          onClick={() => costStep ? void submit(selection.format) : setStep('format')}>
          {busy ? 'Preparing…' : !costStep ? 'Next' : selection.format === 'pdf' ? 'Open PDF report' : 'Download Excel'}
        </button>}
      </footer>}
    </div>
  </div>;
}
