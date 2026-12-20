'use client';
import focusStyles from '../../components/LedgerCardFocus.module.css';
import costCardStyles from '../my-invoices/cost-card.module.css';
import { ChevronDownIcon, ManageCostIcon } from '../my-invoices/LedgerIcons';
import WholeRowGrid from '../../components/WholeRowGrid';
import { isScrollbarInteraction } from '../../lib/scrollbar-interaction';
import { categorySummary } from '../../lib/cost-categories';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import FilterFlow, { FilterQuestion } from '../../components/FilterFlow';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import RecurringCostsSwitch from '../../components/RecurringCostsSwitch';
import ReportDownloadFlow, { type ReportSelection } from '../../components/ReportDownloadFlow';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import budgetModalStyles from '../../components/BudgetModal.module.css';
import ListPagination, { type ListPageSize } from '../../components/ListPagination';
import downloadStyles from '../../components/ReportDownload.module.css';
import WorkspaceViewSwitch from '../../components/WorkspaceViewSwitch';
import BudgetCostDetails, { BudgetPaymentSettings, BudgetSummary, type BudgetSection } from './BudgetCostDetails';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { budgetPosition, budgetAmountLabel, filterTrackedBudgets, EMPTY_BUDGET_FILTERS, type TrackedBudget } from '../../lib/budget-tracking';
import { downloadCanonicalReportFile, openCanonicalReportUrl } from '../../lib/report-open';
import ledger from '../my-invoices/page.module.css';
import styles from './page.module.css';
import maintenanceStyles from '../maintenance/page.module.css';
import accountStyles from '../account/page.module.css';
function Icon({ kind }: { kind: string }) {
  if (kind === 'calendar') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18M8 14h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1" />
  </svg>;
  if (kind === 'edit') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>;
  if (kind === 'delete') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg>;
  if (kind === 'search') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>;
  return <svg className={kind === 'download' ? umbrellaStyles.manageMenuIconGlyph : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={kind === 'add' ? 'M12 5v14M5 12h14' : kind === 'download' ? 'M12 3v12m-5-5 5 5 5-5M5 20h14' : kind === 'filter' ? 'M4 6h16M7 12h10M10 18h4' : kind === 'alerts' ? 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4' : kind === 'manage' ? 'M4 7h16M4 17h16M8 4v6M16 14v6' : 'M5 3h14v18H5zM9 7h6M9 12h6M9 17h6'} /></svg>;
}
function Dialog({ title, onClose, children, report = false, subtitle }: { subtitle?: string; report?: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return <div className={subtitle ? `${maintenanceStyles.modalBackdrop} ${maintenanceStyles.ledgerManageBackdrop}` : `${styles.overlay} ${report ? downloadStyles.backdrop : ''}`} data-website-overlay onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={ref} tabIndex={-1} className={subtitle ? `${umbrellaStyles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${umbrellaStyles.manageModal} ${umbrellaStyles.manageTypography}` : `${styles.dialog} ${report ? downloadStyles.dialog : budgetModalStyles.surface}`} data-download-dialog={report ? 'true' : undefined} role="dialog" aria-modal="true" aria-label={title} onKeyDown={e => {
      if (e.target instanceof Element && e.target.closest('[role="dialog"]') !== e.currentTarget) return;
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab') {
        const controls = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], summary, select:not(:disabled), input:not(:disabled)') || [])
          .filter(control => control.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    }}><header className={subtitle ? `${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}` : report ? undefined : budgetModalStyles.header} data-download-header="true"><div className={subtitle ? registerStyles.modalHeaderText : budgetModalStyles.headerText}><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div><button type="button" className={subtitle ? `${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}` : report ? undefined : budgetModalStyles.close} onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} data-modal-close="true">{report || subtitle ? <span aria-hidden="true">×</span> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>}</button></header>{subtitle ? <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody} ${costCardStyles.manageBody}`}><div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>{children}</div></div> : children}</div>
  </div>;
}
export default function BudgetTracking({ budgets, loading, error, onRetry, onRefresh, onAddRecurring, onAdd, onEdit, onDelete, scopeAssetId = '', reportAssets = [] }: {
  onRefresh: () => Promise<void>; onAddRecurring: (budget: TrackedBudget, onSaved: () => void) => void;
  scopeAssetId?: string;
  reportAssets?: Array<{ id: string; title: string; serialNumber?: string; meta?: string }>;
  budgets: TrackedBudget[]; loading: boolean; error: string; onRetry: () => void;
  onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
}) {
  const desktop = useDesktopControls();
  const budgetAssetIds = new Set(budgets.flatMap(budget => budget.assetId ? [budget.assetId] : budget.groupAssetIds ?? []));
  const exportAssets = reportAssets.filter(asset => budgetAssetIds.has(asset.id));
  const [pageSize, setPageSize] = useState<ListPageSize>(6);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [section, setSection] = useState<BudgetSection | null>(null);
  function toggleBudget(id: string, fromCard = false) {
    setSection(null);
    if (fromCard && expandedId === id && section) return;
    setExpandedId(current => current === id ? null : id);
  }
  useEffect(() => {
    if (!expandedId) return;
    function closeOutside(event: MouseEvent) {
      const card = document.getElementById(`cost-budget-${expandedId}`);
      const target = event.target;
      if (!(target instanceof Element) || card?.contains(target) || isScrollbarInteraction(event)) return;
      if (target.closest('[role="dialog"], [role="alertdialog"], dialog, [data-website-overlay]')) return;
      setSection(null);
      setExpandedId(null);
    }
    document.addEventListener('click', closeOutside, true);
    return () => document.removeEventListener('click', closeOutside, true);
  }, [expandedId]);
  const [filters, setFilters] = useState(EMPTY_BUDGET_FILTERS);
  const [draftFilters, setDraftFilters] = useState<typeof filters | null>(null);
  const [paymentsId, setPaymentsId] = useState<string | null>(null);
  const [manageId, setManageId] = useState<string | null>(null);
  const [download, setDownload] = useState<{ budget?: TrackedBudget } | null>(null);

  const [downloadChoice, setDownloadChoice] = useState<{scope: string; included: boolean} | null>(null);
  const reportScope = (selection: ReportSelection) => [selection.assetId, selection.fields.period, selection.fields.status].join('/');
  function recurringReportOption(selection: ReportSelection) {
    const matching = download?.budget ? [download.budget] : filterTrackedBudgets(budgets, '', {asset:selection.assetId, period:selection.fields.period, status:selection.fields.status});
    const count = matching.filter(budget => budget.includeRecurringCosts !== false).length;
    const saved = count === 0 ? false : count === matching.length ? true : 'mixed';
    const scope = reportScope(selection);
    const override = downloadChoice?.scope === scope ? downloadChoice.included : null;
    return <div className={styles.reportSwitch}>
      <RecurringCostsSwitch checked={override ?? saved} disabled={!matching.length}
        hint={override !== null ? 'For this download only.' : saved === 'mixed' ? `Using saved settings · ${count} of ${matching.length} budgets include recurring costs.` : 'Starts with your saved budget setting.'}
        onChange={included => setDownloadChoice({scope, included})} />
      {override !== null && <button type="button" className={styles.resetChoice} onClick={() => setDownloadChoice(null)}>Use saved settings</button>}
    </div>;
  }

  const visible = filterTrackedBudgets(budgets, query, filters);
  const pageLimit = pageSize === 'all' ? Math.max(1, visible.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageLimit));
  const safePage = Math.min(page, pageCount);
  const pagedBudgets = visible.slice((safePage - 1) * pageLimit, safePage * pageLimit);
  useEffect(() => { setPage(1); }, [query, filters]);
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);
  const hasExpandedCard = pagedBudgets.some(budget => budget.id === expandedId);
  const attention = filterTrackedBudgets(budgets, query, {...filters, status:'attention'}).length;
  const count = Object.values(filters).filter(v => v !== 'all').length;
  const payments = budgets.find(b => b.id === paymentsId);
  const selected = budgets.find(b => b.id === manageId);
  const ready = !loading && !error;

  return <div className={styles.page}>
    <section className={ledger.pageTitleBlock}><div><PageHelpHeading topic="budgets"><h1>BUDGET TRACKING SYSTEM</h1></PageHelpHeading><WorkspaceViewSwitch label="Switch to Cost Ledger" href="/my-invoices?view=costs" /></div></section>
    <section className={ledger.costActionGrid} aria-label="Budget actions">
      <button className={`${ledger.secondaryButton} ${ledger.costActionButton} ${ledger.costActionAdd}`} data-budget-trigger="add" onClick={onAdd} disabled={!ready}><Icon kind="add" />Add Budget</button>
      <button className={`${ledger.secondaryButton} ${ledger.costActionButton} ${ledger.toolbarFilterButton} ${styles.alertButton}`} onClick={() => setFilters({ ...filters, status: filters.status === 'attention' ? 'all' : 'attention' })} aria-pressed={filters.status === 'attention'} disabled={!ready} data-tooltip={filters.status === 'attention' ? 'Show all budgets again.' : 'Show budgets that need attention.'} data-tooltip-style="description"><Icon kind="alerts" />Alerts {attention ? `(${attention})` : ''}</button>
      <button className={`${ledger.primaryButton} ${ledger.costActionButton} ${ledger.costActionDownload}`} onClick={() => {if(desktop.allow('exportCosts')) { setDownloadChoice(null); setDownload({}); }}} disabled={!ready || !budgets.length} data-tooltip="Download your budget reports." data-tooltip-style="description"><Icon kind="download" />Download</button>
    </section>
    <div className={`${ledger.invoiceToolbar} ${ledger.ownerInvoiceToolbar} ${styles.searchToolbar}`}>
      <label className={ledger.searchWrap}><Icon kind="search" /><input className={ledger.searchInput} type="search" placeholder="Search budgets by asset or period..." aria-label="Search budgets" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className={ledger.filterControls}>
        <button type="button" className={`${ledger.secondaryButton} ${ledger.toolbarButton} ${ledger.toolbarFilterButton} ${ledger.searchFilterButton}`}
          aria-haspopup="dialog" disabled={!ready} onClick={() => setDraftFilters(filters)}
          data-tooltip="Filter budgets to narrow your search." data-tooltip-style="description">
          <svg className={ledger.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 5h16M7 12h10M10 19h4" /><circle cx="15" cy="5" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="19" r="1.5" />
          </svg><span>Filter</span>{count > 0 && <strong>{count}</strong>}
        </button>
        {count > 0 && <button type="button" className={ledger.clearAppliedFilters} onClick={() => setFilters(EMPTY_BUDGET_FILTERS)}>Clear filters</button>}
      </div>
    </div>
    {count || query ? <div className={styles.results}><span>{visible.length} matching budgets{filters.status === 'attention' ? ' · Alerts' : ''}</span>{query && <button onClick={() => setQuery('')}>Clear search</button>}</div> : null}
    {loading ? <p role="status">Loading budgets…</p> : error ? <div role="alert"><p>{error}</p><button onClick={onRetry}>Try again</button></div> : !visible.length ? <div className={ledger.emptyState}>{budgets.length ? filters.status === 'attention' ? 'No alerts for these budgets.' : 'No budgets match these filters.' : 'No budgets yet. Add a budget to start tracking spending.'}</div> : null}
    {ready ? pagedBudgets.map(budget => <LedgerDetailsCard expanded={expandedId === budget.id} onToggle={() => toggleBudget(budget.id, true)} id={`cost-budget-${budget.id}`} key={budget.id} className={`${ledger.invoiceRow} ${styles.card} ${focusStyles.card} ${hasExpandedCard && expandedId !== budget.id ? focusStyles.muted : ''}`} data-status={budgetPosition(budget).status}>
      <div className={styles.cardHeading} data-folded={expandedId !== budget.id || undefined}>
        <div className={styles.identity}>
          <h2 className={ledger.invoiceTitle}>{budget.assetTitle}</h2>
          <p className={ledger.invoiceReference}>
            {budget.groupAssetIds?.length ? `${budget.groupAssetIds.length} ${budget.groupAssetIds.length === 1 ? 'asset' : 'assets'} · ` : ''}
            {budget.period === 'monthly' ? 'Monthly · ' : 'Annual '}{budget.periodLabel} · {categorySummary(budget.categories)}{!budget.includeFuelSlipCosts && (!budget.categories?.length || budget.categories.includes('fuel')) ? ' · Excl. fuel slips' : ''}{expandedId === budget.id && (budget.includeVat === false ? ' · Excl. VAT' : ' · Incl. VAT')}
          </p>
        </div>
        {expandedId !== budget.id && <>
          <div className={styles.spentBlock}>
            <strong className={`${ledger.invoiceTitle} ${costCardStyles.amount}`}>{budgetAmountLabel(budget.spent)}</strong>
            <span className={ledger.invoiceVatLabel}>Spent {budget.includeVat === false ? 'excl.' : 'incl.'} VAT</span>
          </div>
          <div className={styles.foldedProgress}><BudgetSummary budget={budget} folded /></div>
        </>}
        <div className={styles.cardActions}>
          <button type="button" className={`${ledger.secondaryButtonSmall} ${ledger.invoiceEditButton}`} aria-expanded={expandedId === budget.id} aria-controls={`budget-details-${budget.id}`} onClick={() => toggleBudget(budget.id)}>
            <ChevronDownIcon className={ledger.invoiceDetailsChevron} />
            <span>{expandedId === budget.id ? 'Hide details' : 'View details'}</span>
          </button>
          <button className={`${ledger.secondaryButtonSmall} ${ledger.invoiceManageButton}`} aria-haspopup="dialog" data-budget-trigger={budget.id} onClick={() => setManageId(budget.id)}><ManageCostIcon className={ledger.buttonIcon} /><span>Manage</span></button>
        </div>
      </div>
      {expandedId === budget.id && <BudgetSummary budget={budget} />}
      {expandedId === budget.id ? <section id={`budget-details-${budget.id}`} className={styles.details} onClick={event => event.stopPropagation()} aria-label={`Budget details for ${budget.assetTitle}`}>
        <BudgetCostDetails budget={budget} onRefresh={onRefresh} section={section} onSectionChange={setSection} onPayments={() => { setSection(null); setPaymentsId(budget.id); }} />
      </section> : null}
    </LedgerDetailsCard>) : null}
    {ready && visible.length > 0 ? <ListPagination
      label="Budgets pagination"
      page={safePage}
      pageCount={pageCount}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={size => { setPageSize(size); setPage(1); }}
    /> : null}
    {selected ? (
      <Dialog title="Manage budget" subtitle={`${selected.assetTitle} · ${selected.periodLabel}`} onClose={() => setManageId(null)}>
        <WholeRowGrid className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid} ${styles.budgetMenu}`}>
          <button type="button" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => { setManageId(null); onEdit(selected.id); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><Icon kind="edit" /></i><span><strong>Edit budget &amp; alerts</strong><small className={umbrellaStyles.menuOptionSubtitle}>Set limits and alerts.</small></span>
          </button>
          <button type="button" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`}
            onClick={() => { setManageId(null); setPaymentsId(selected.id); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><Icon kind="calendar" /></i>
            <span><strong>Recurring costs</strong><small className={umbrellaStyles.menuOptionSubtitle}>Manage scheduled payments.</small></span>
          </button>
          <button type="button" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction} ${umbrellaStyles.manageMenuReport}`} onClick={() => {
            if (!desktop.allow('exportCosts')) return;
            setManageId(null);
            setDownloadChoice(null);
            setDownload({ budget: selected });
          }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuReportIcon}`} aria-hidden="true"><Icon kind="download" /></i>
            <span><strong>Download budget</strong><small className={umbrellaStyles.menuOptionSubtitle}>Export this period.</small></span>
          </button>
          <button type="button" className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => { setManageId(null); if (desktop.allow('manageBudgets')) onDelete(selected.id); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><Icon kind="delete" /></i><span><strong>Delete budget</strong><small className={umbrellaStyles.menuOptionSubtitle}>Remove this budget.</small></span>
          </button>
        </WholeRowGrid>
      </Dialog>
    ) : null}
    {payments ? (
      <Dialog title="Recurring costs" subtitle={`${payments.assetTitle} · ${payments.periodLabel}`} onClose={() => setPaymentsId(null)}>
        <BudgetPaymentSettings key={payments.id} budget={payments} onRefresh={onRefresh}
          onBack={() => { setPaymentsId(null); setManageId(payments.id); }}
          onAddRecurring={() => {
            setPaymentsId(null);
            onAddRecurring(payments, () => setPaymentsId(payments.id));
          }} />
      </Dialog>
    ) : null}
    {draftFilters && <FilterFlow title="Filter budgets"
      onClose={() => setDraftFilters(null)}
      onClear={() => { setFilters(EMPTY_BUDGET_FILTERS); setDraftFilters(null); }}
      onApply={() => { setFilters(draftFilters); setDraftFilters(null); }}>
      <FilterQuestion label="Which asset?" value={draftFilters.asset}
        assetPicker={{title: 'Choose asset for budget filters', assets: exportAssets}}
        options={[{value:'all', label:'All assets'}, ...exportAssets.map(asset => ({value:asset.id, label:asset.title}))]}
        onChange={asset => setDraftFilters({...draftFilters, asset})} />
      <FilterQuestion label="Which budget period?" presentation="cards" value={draftFilters.period}
        options={[{value:'all',label:'All periods'}, {value:'monthly',label:'Monthly'}, {value:'annual',label:'Annual'}]}
        onChange={period => setDraftFilters({...draftFilters, period})} />
      <FilterQuestion label="Which budget status?" presentation="cards" value={draftFilters.status}
        options={[{value:'all',label:'All statuses'}, {value:'on_track',label:'Within budget'}, {value:'attention',label:'Needs attention'}, {value:'warning',label:'Warnings and overdue payments'}, {value:'over_budget',label:'At limit or shortfall'}]}
        onChange={status => setDraftFilters({...draftFilters, status})} />
    </FilterFlow>}
    {desktop.dialog}{download ? <ReportDownloadFlow pdfOnly={Boolean(desktop.workspace)} title={download.budget?.assetTitle ?? 'Budget reports'} scopeKind="budgets" allLabel={download.budget?.periodLabel ?? 'All budgets'} assets={exportAssets} lockedAssetId={download.budget ? 'all' : scopeAssetId || undefined} skipTimeline={Boolean(download.budget)} budgetPeriods formatOptions={recurringReportOption}
      fields={[{key:'period',label:'Budget period',initial:'all',options:[{value:'all',label:'Current month and year'},{value:'monthly',label:'Current monthly budgets'},{value:'annual',label:'Current annual budgets'}]},{key:'status',label:'Budget status',initial:'all',options:[{value:'all',label:'All statuses'},{value:'attention',label:'Needs attention'},{value:'on_track',label:'Within budget'}]}]}
      onClose={()=>setDownload(null)} onDownload={async selection=>{
        const params=new URLSearchParams({format:selection.format === 'pdf' ? 'html' : 'xlsx',asset:selection.assetId,period:selection.fields.period,status:selection.fields.status});
        if (download.budget) params.set('budgetId', download.budget.id);
        if (downloadChoice?.scope === reportScope(selection)) params.set('recurring', String(downloadChoice.included));
        if (!desktop.allow('exportCosts')) return;
        const url=desktop.url('/api/my-invoices/budgets/report?'+params);
        if(selection.format === 'xlsx') await downloadCanonicalReportFile(url);
        else if(!openCanonicalReportUrl(url)) throw new Error('Allow pop-ups to open your report.');
      }} /> : null}
  </div>;
}

