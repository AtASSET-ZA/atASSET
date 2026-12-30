'use client';
import focusStyles from '../../components/LedgerCardFocus.module.css';
import costCardStyles from '../my-invoices/cost-card.module.css';
import { ChevronDownIcon, IconBase, ManageCostIcon } from '../my-invoices/LedgerIcons';
import WholeRowGrid from '../../components/WholeRowGrid';
import { isScrollbarInteraction } from '../../lib/scrollbar-interaction';
import { categorySummary } from '../../lib/cost-categories';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import BudgetPills from './BudgetPills';
import BudgetFilterSteps from './BudgetFilters';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import reviewStyles from '../../components/BudgetReview.module.css';
import ReportDownloadFlow, { type ReportSelection } from '../../components/ReportDownloadFlow';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import budgetModalStyles from '../../components/BudgetModal.module.css';
import ListPagination, { type ListPageSize } from '../../components/ListPagination';
import downloadStyles from '../../components/ReportDownload.module.css';
import WorkspaceViewSwitch from '../../components/WorkspaceViewSwitch';
import BudgetCostDetails, { BudgetSummary, type BudgetSection } from './BudgetCostDetails';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { budgetAssetUnavailable, budgetFilterLabel, budgetPosition, budgetAmountLabel, filterTrackedBudgets, EMPTY_BUDGET_FILTERS, type TrackedBudget } from '../../lib/budget-tracking';
import { downloadCanonicalReportFile, openCanonicalReportUrl } from '../../lib/report-open';
import ledger from '../my-invoices/page.module.css';
import styles from './page.module.css';
import maintenanceStyles from '../maintenance/page.module.css';
import accountStyles from '../account/page.module.css';
function Icon({ kind }: { kind: string }) {
  if (kind === 'bell' || kind === 'email') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={kind === 'bell' ? 'M6 9a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8ZM10 20a2.3 2.3 0 0 0 4 0M12 2v1' : 'M3 5h18v14H3ZM3 6l9 7 9-7'} />
  </svg>;
  if (kind === 'calendar') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">

        <path d="M2.5 10a9.7 9.7 0 0 1 17.7-3M20.5 2.8V7h-4.2M21.5 14a9.7 9.7 0 0 1-17.7 3M3.5 21.2V17h4.2" />
        <path d="M9.6 16V8h2.9a2.25 2.25 0 0 1 0 4.5H9.6m2.8 0 2.5 3.5" />
        </svg>;
  if (kind === 'edit') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>;
  if (kind === 'delete') return <svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg>;
  if (kind === 'search') return <svg className={ledger.searchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>;
  return <svg className={kind === 'download' ? umbrellaStyles.manageMenuIconGlyph : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={kind === 'add' ? 'M12 5v14M5 12h14' : kind === 'download' ? 'M12 3v12m-5-5 5 5 5-5M5 20h14' : kind === 'filter' ? 'M4 6h16M7 12h10M10 18h4' : kind === 'manage' ? 'M4 7h16M4 17h16M8 4v6M16 14v6' : 'M5 3h14v18H5zM9 7h6M9 12h6M9 17h6'} /></svg>;
}
function Dialog({ title, onClose, children, report = false, subtitle, context }: { context?: string; subtitle?: string; report?: boolean; title: string; onClose: () => void; children: ReactNode }) {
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
    }}><header className={subtitle ? `${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}` : report ? undefined : budgetModalStyles.header} data-download-header="true"><div className={subtitle ? registerStyles.modalHeaderText : budgetModalStyles.headerText}><h2>{title}</h2>{(subtitle || context) && <p>{subtitle || context}</p>}</div><button type="button" className={subtitle ? `${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}` : report ? undefined : budgetModalStyles.close} onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} data-modal-close="true">{report || subtitle ? <span aria-hidden="true">×</span> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>}</button></header>{subtitle ? <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody} ${costCardStyles.manageBody}`}><div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>{children}</div></div> : children}</div>
  </div>;
}
function rowKey(budget: TrackedBudget) {
  return budget.closedPeriod ? budget.id + '-' + budget.periodKey : budget.id;
}

function useBudgetPeriods(year?: string, month = 'all', assetId = '') {
  const desktop = useDesktopControls();
  const request = useRef(desktop.request);
  request.current = desktop.request;
  const [retry, refresh] = useState(0);
  const [result, setResult] = useState<{key:string; rows:TrackedBudget[]; error?:string}>();
  const key = year ? new URLSearchParams({year, month, ...(assetId ? {disposedAssetId:assetId} : {})}).toString() : '';
  useEffect(() => {
    if (!key) { setResult(undefined); return; }
    const controller = new AbortController();
    setResult(undefined);
    async function load() {
      try {
        const response = await request.current('/api/my-invoices/budgets?' + key, {cache:'no-store', signal:controller.signal});
        if (!response.ok) throw new Error();
        const {budgets} = await response.json() as {budgets:TrackedBudget[]};
        if (!controller.signal.aborted) setResult({key, rows:budgets});
      } catch {
        if (!controller.signal.aborted) setResult({key, rows:[], error:'Could not load budget periods.'});
      }
    }
    void load();
    return () => controller.abort();
  }, [key, retry]);
  return {rows:result?.key === key ? result.rows : [], loading:!!key && result?.key !== key,
    error:result?.key === key ? result.error : undefined, retry:() => refresh(n => n + 1)};
}

export default function BudgetTracking({ budgets, loading, error, onRetry, onRefresh, onAdd, onEdit, onDelete, scopeAssetId = '', reportAssets = [] }: {
  onRefresh: () => Promise<void>;
  scopeAssetId?: string;
  reportAssets?: Array<{ id: string; title: string; budgetPhoto?: string; serialNumber?: string; meta?: string }>;
  budgets: TrackedBudget[]; loading: boolean; error: string; onRetry: () => void;
  onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
}) {
  const desktop = useDesktopControls();
  const exportAssets = scopeAssetId ? reportAssets.filter(asset => asset.id === scopeAssetId) : reportAssets;
  const [includeDetails,setIncludeDetails]=useState(false);
  const [warnings,setWarnings] = useState<'defaults' | TrackedBudget | null>(null);
  const linked = useRef('');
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
  const [manageId, setManageId] = useState<string | null>(null);
  const [download, setDownload] = useState<{ budget?: TrackedBudget } | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [preview, setPreview] = useState<ReportSelection>();
  const previewPeriods = useBudgetPeriods(showPreview && download && !download.budget ? preview?.year : undefined, preview?.month);
  const previewFilters = preview && {asset:preview.assetId, period:preview.fields.period, status:preview.fields.status};
  const previewMatching = previewFilters ? filterTrackedBudgets(previewPeriods.rows, '', previewFilters) : [];
  const canDownload = !!download?.budget || !!(previewFilters && previewMatching.length);
  function reportOptions(_: ReportSelection, currentOnly: boolean) {
    const toggle=desktop.workspace ? null : <label className={styles.includeDetails}><input type="checkbox" checked={includeDetails} onChange={e=>setIncludeDetails(e.target.checked)}/> Include recorded costs</label>;
    if (download?.budget || currentOnly) return toggle;
    if (previewPeriods.loading) return <p role="status">Checking budget periods…</p>;
    if (previewPeriods.error) return <p role="alert">{previewPeriods.error} <button onClick={previewPeriods.retry}>Retry</button></p>;
    return canDownload ? toggle : <p role="status">No matching budgets.</p>;
  }

  const history = useBudgetPeriods(filters.year, filters.month, scopeAssetId);
  const periods = filters.year ? history.rows.flatMap(row => {
    if (scopeAssetId && row.assetId !== scopeAssetId && !row.groupAssetIds?.includes(scopeAssetId)) return [];
    return row.closedPeriod ? [row] : budgets.filter(b => b.id === row.id && b.periodKey === row.periodKey);
  }) : budgets;
  const visible = filterTrackedBudgets(periods, query, filters);
  const pageLimit = pageSize === 'all' ? Math.max(1, visible.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageLimit));
  const safePage = Math.min(page, pageCount);
  const pagedBudgets = visible.slice((safePage - 1) * pageLimit, safePage * pageLimit);
  useEffect(() => { setPage(1); }, [query, filters]);
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('budgetId');
    if (!id || linked.current === id || loading) return;
    const index = visible.findIndex(b=>rowKey(b)===id);
    if (index < 0) return;
    linked.current = id;
    setPage(Math.floor(index/pageLimit)+1);
    setExpandedId(id);
    requestAnimationFrame(()=>document.getElementById('cost-budget-'+id)?.scrollIntoView({block:'center'}));
  }, [loading, visible, pageLimit]);
  const hasExpandedCard = pagedBudgets.some(budget => rowKey(budget) === expandedId);
  const count = Object.values(filters).filter(v => v && v !== 'all').length + (filters.year === 'all' ? 1 : 0);
  const resultLabel = visible.some(budget => budget.closedPeriod) ? 'budget period' : 'budget';
  const selected = budgets.find(b => b.id === manageId);
  const missingAsset = selected && budgetAssetUnavailable(selected, reportAssets);
  const ready = !loading && !error;
  const currentScope = scopeAssetId || filters.asset;
  function reportSummary(selection: ReportSelection) {
    const single = download?.budget;
    if (single) return [single.assetTitle, single.periodLabel, budgetPosition(single).label].join(' · ');
    return [
      selection.assetId === 'all' ? 'All assets' : exportAssets.find(a => a.id === selection.assetId)?.title || 'Selected asset',
      budgetFilterLabel({asset: selection.assetId, period: selection.fields.period, status: selection.fields.status,
        year: selection.year, month: selection.month}, '', true),
    ].join(' · ');
  }
  const describeResults = (explicit = false) => [
    visible.length + ' ' + resultLabel + (visible.length === 1 ? '' : 's'),
    currentScope === 'all' ? explicit && 'All assets' : (exportAssets.find(a => a.id === currentScope)?.title || 'Selected asset'),
    budgetFilterLabel(filters, query, explicit),
  ].filter(Boolean).join(' · ');
  async function exportBudget(params: URLSearchParams, format: 'pdf' | 'xlsx') {
    if (!desktop.allow('exportCosts')) return;
    if (scopeAssetId) params.set('disposedAssetId', scopeAssetId);
    if (includeDetails && !desktop.workspace) params.set('details','1');
    params.set('format', format === 'pdf' ? 'html' : 'xlsx');
    const url = desktop.url('/api/my-invoices/budgets/report?' + params);
    if (format === 'xlsx') await downloadCanonicalReportFile(url);
    else if (!openCanonicalReportUrl(url)) throw new Error('Allow pop-ups to open your report.');
  }

  const showWarnings = !desktop.workspace && !scopeAssetId;
  return <div className={styles.page} data-budget-tracking>
    <section className={ledger.pageTitleBlock}>
      <div className={styles.budgetHeader}>
        <PageHelpHeading topic="budgets"><h1>BUDGETS</h1></PageHelpHeading>
        <WorkspaceViewSwitch label="Switch to Cost Ledger" href="/my-invoices?view=costs" />
      </div>
    </section>
    <section className={`${ledger.costActionGrid} ${showWarnings ? '' : ledger.costActionGridCompact}`} aria-label="Budget actions">
      <button type="button" className={`${ledger.secondaryButton} ${ledger.costActionButton} ${ledger.costActionAdd}`}
        data-budget-trigger="add" onClick={onAdd} disabled={!ready}>
        <Icon kind="add" />Add Budget
      </button>
      {showWarnings && <button type="button" className={`${ledger.secondaryButton} ${ledger.costActionButton} ${ledger.costActionBudgets}`}
        aria-haspopup="dialog" onClick={() => setWarnings('defaults')}>
        <Icon kind="bell" />Budget warnings
      </button>}
      <button type="button" className={`${ledger.primaryButton} ${ledger.costActionButton} ${ledger.costActionDownload}`}
        onClick={() => {
          if (!desktop.allow('exportCosts')) return;
          setPreview(undefined);
          setShowPreview(false);
          setDownload({});
        }} disabled={!ready || history.loading || !!history.error} aria-busy={history.loading}>
        <Icon kind="download" />Download
      </button>
    </section>
    <div className={`${ledger.invoiceToolbar} ${ledger.ownerInvoiceToolbar}`}>
      <label className={ledger.searchWrap}><Icon kind="search" /><input className={ledger.searchInput} type="search" placeholder="Search by asset, budget name, period or status…" aria-label="Search budgets" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className={ledger.filterControls}>
        <button type="button" className={`${ledger.secondaryButton} ${ledger.toolbarButton} ${ledger.toolbarFilterButton} ${ledger.searchFilterButton}`}
          aria-haspopup="dialog" disabled={!ready} onClick={() => setDraftFilters(filters)}
        >
          <svg className={ledger.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 5h16M7 12h10M10 19h4" /><circle cx="15" cy="5" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="19" r="1.5" />
          </svg><span>Filter</span>{count > 0 && <strong>{count}</strong>}
        </button>
        {count > 0 && <button type="button" className={ledger.clearAppliedFilters} onClick={() => setFilters(EMPTY_BUDGET_FILTERS)}>Clear filters</button>}
      </div>
    </div>
    {(count || query) && !history.loading && ready ? <div className={styles.results}><span>{describeResults()}</span>{query && <button onClick={() => setQuery('')}>Clear search</button>}</div> : null}
    {history.error ? <p role="alert">{history.error} <button onClick={history.retry}>Retry</button></p> : loading || history.loading ? <p role="status">Loading budgets…</p> : error ? <div role="alert"><p>{error}</p><button onClick={onRetry}>Try again</button></div> : !visible.length ? <div className={ledger.emptyState}>{filters.year ? 'No matching budgets for this period.' : budgets.length ? 'No budgets match these filters.' : 'No budgets yet. Add a budget to start tracking spending.'}</div> : null}
    {ready ? pagedBudgets.map(budget => {
      const position = budgetPosition(budget);
      const folded = expandedId !== rowKey(budget);
      const assetCount = budget.groupAssetIds?.length ?? 0;
      const period = budget.period === 'annual' ? `Annual ${budget.periodLabel}` : budget.periodLabel;
      const subtitle = [
        !folded && assetCount ? `${assetCount} ${assetCount === 1 ? 'asset' : 'assets'}` : '',
        ...(folded ? [
          assetCount > 0 && categorySummary(budget.categories, ''),
          period,
          `${budgetAmountLabel(budget.amount)} budget`,
        ] : [
          budget.period === 'monthly' ? `Monthly · ${period}` : period,
          categorySummary(budget.categories, 'All categories'),
          !budget.includeFuelSlipCosts && (!budget.categories?.length || budget.categories.includes('fuel')) && 'Excl. fuel slips',
          budget.includeVat === false ? 'Excl. VAT' : 'Incl. VAT',
        ]),
        budget.closedPeriod && 'Closed period',
      ].filter(Boolean).join(' · ');
      return <LedgerDetailsCard showHint={false} expanded={expandedId === rowKey(budget)}
        onToggle={() => toggleBudget(rowKey(budget), true)} id={`cost-budget-${rowKey(budget)}`} key={rowKey(budget)}
        className={`${ledger.invoiceRow} ${styles.card} ${focusStyles.card} ${hasExpandedCard && expandedId !== rowKey(budget) ? focusStyles.muted : ''}`}
        data-status={position.status}>
        <div className={styles.cardHeading} data-folded={folded || undefined}>
          <div className={styles.identity}>
            <h2 className={ledger.invoiceTitle}>{budget.assetTitle}</h2>
            <div className={styles.metadata}>
              <p className={ledger.invoiceReference}>{subtitle}</p>
              {!budget.closedPeriod && budget.groupAssetIds?.some(id => !reportAssets.some(asset=>asset.id===id)) &&
                <button type="button" className={styles.overdueLink} onClick={() => onEdit(budget.id)}>Review unavailable assets</button>}
            </div>
          </div>
          {folded && <>
            <BudgetSummary budget={budget} folded />
            <BudgetPills assetCount={assetCount} categories={budget.categories} position={position} />
          </>}
          <div className={`${ledger.rowActions} ${styles.cardActions}`}>
            <button type="button" className={`${ledger.secondaryButtonSmall} ${ledger.invoiceEditButton}`} aria-expanded={expandedId === rowKey(budget)} aria-controls={`budget-details-${rowKey(budget)}`} onClick={() => toggleBudget(rowKey(budget))}>
              <ChevronDownIcon className={folded ? ledger.invoiceDetailsChevron : styles.chevron} />
              <span>{expandedId === rowKey(budget) ? 'Hide details' : 'View details'}</span>
            </button>
            {budget.closedPeriod ? <button className={ledger.secondaryButtonSmall} onClick={() => {
              if (desktop.allow('exportCosts')) { setDownload({budget}); }
            }}>Download</button> : <button className={`${ledger.secondaryButtonSmall} ${ledger.invoiceManageButton}`} aria-haspopup="dialog" data-budget-trigger={rowKey(budget)} onClick={() => setManageId(budget.id)}><ManageCostIcon className={ledger.buttonIcon} /><span>Manage</span></button>}
          </div>
        </div>
        {expandedId === rowKey(budget) && <BudgetSummary budget={budget} />}
        {expandedId === rowKey(budget) ? <section id={`budget-details-${rowKey(budget)}`} className={styles.details} onClick={event => event.stopPropagation()} aria-label={`Budget details for ${budget.assetTitle}`}>
          <BudgetCostDetails budget={budget} photos={new Map(reportAssets.map(asset=>[asset.id,asset.budgetPhoto]))} onRefresh={onRefresh} section={section} onSectionChange={setSection} />
        </section> : null}
      </LedgerDetailsCard>;
    }) : null}
    {ready && visible.length > 0 ? <ListPagination
      label="Budgets pagination" itemCount={visible.length} itemLabel={resultLabel}
      page={safePage}
      pageCount={pageCount}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={size => { setPageSize(size); setPage(1); }}
    /> : null}
    {selected ? (
      <Dialog title="Manage budget" subtitle={`${selected.assetTitle} · ${selected.periodLabel}`} onClose={() => setManageId(null)}>
        <WholeRowGrid className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid} ${umbrellaStyles.softActions} ${styles.budgetMenu}`}>
          <button type="button" data-action-tone="edit" disabled={missingAsset} className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => { setManageId(null); onEdit(selected.id); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><Icon kind="edit" /></i><span><strong>Edit budget</strong><small className={umbrellaStyles.menuOptionSubtitle}>{missingAsset ? 'This asset is unavailable for editing here.' : 'Change assets, costs or the spending limit.'}</small></span>
          </button>
          {!desktop.workspace && <button type="button" data-action-tone="warnings" aria-haspopup="dialog"
            className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction} ${umbrellaStyles.manageMenuReport}`}
            onClick={() => { setManageId(null); setWarnings(selected); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuReportIcon}`} aria-hidden="true"><Icon kind="bell" /></i>
            <span><strong>Budget warnings</strong><small className={umbrellaStyles.menuOptionSubtitle}>Choose alerts for this budget.</small></span>
          </button>}
          <button type="button" data-action-tone="download" className={`${registerStyles.optionActionButton} ${umbrellaStyles.manageMenuAction} ${umbrellaStyles.manageMenuReport}`} onClick={() => {
            if (!desktop.allow('exportCosts')) return;
            setManageId(null);
            setDownload({ budget: selected });
          }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuReportIcon}`} aria-hidden="true"><Icon kind="download" /></i>
            <span><strong>Download budget</strong><small className={umbrellaStyles.menuOptionSubtitle}>Export this period.</small></span>
          </button>
          <button type="button" data-action-tone="danger" className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} onClick={() => { setManageId(null); if (desktop.allow('manageBudgets')) onDelete(selected.id); }}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><Icon kind="delete" /></i><span><strong>Delete budget</strong><small className={umbrellaStyles.menuOptionSubtitle}>Remove this budget.</small></span>
          </button>
        </WholeRowGrid>
      </Dialog>
    ) : null}
    {warnings && <Dialog title="Budget warnings" context={warnings === 'defaults' ? undefined : warnings.assetTitle + ' · ' + warnings.periodLabel} onClose={()=>{
      if (warnings !== 'defaults') setManageId(warnings.id);
      setWarnings(null);
    }}>
      <WarningSettings budget={warnings === 'defaults' ? undefined : warnings} close={()=>setWarnings(null)} />
    </Dialog>}
    {draftFilters && <BudgetFilterSteps value={draftFilters} assets={exportAssets} change={setDraftFilters}
      close={() => setDraftFilters(null)} clear={() => setFilters(EMPTY_BUDGET_FILTERS)}
      apply={() => { setFilters({...draftFilters, year:draftFilters.year ?? 'all', month:draftFilters.month ?? 'all'}); setDraftFilters(null); }} />}
    {desktop.dialog}{download ? <ReportDownloadFlow pdfOnly={Boolean(desktop.workspace)} title={download.budget?.assetTitle ?? 'Budget reports'} scopeKind="budgets" allLabel={download.budget?.periodLabel ?? 'All budgets'} assets={exportAssets} lockedAssetId={download.budget ? 'all' : scopeAssetId || undefined} skipTimeline={Boolean(download.budget)} budgetPeriods backClassName={reviewStyles.back} describeReport={reportSummary} formatOptions={reportOptions}
      fields={[{key:'period',label:'Budget period',initial:filters.period,options:[]},{key:'status',label:'Budget status',initial:filters.status,options:[]}]}
      currentResults={!download.budget && !scopeAssetId ? {
        description: describeResults(true), empty: !visible.length || history.loading || !!history.error,
        download: format => {
          const params = new URLSearchParams({asset: currentScope, period: filters.period, status: filters.status, q: query.trim()});
          if (filters.year) { params.set('year', filters.year); params.set('month', filters.month || 'all'); }
          return exportBudget(params, format);
        }
      } : undefined}
      downloadDisabled={!canDownload} initialYear={filters.year} initialMonth={filters.month}
      renderTimeline={(selection, change, back, next, returning) => <BudgetFilterSteps
        value={{asset:selection.assetId, period:selection.fields.period, status:selection.fields.status, year:selection.year, month:selection.month}}
        change={value => {
          const updated = {...selection, fields:{period:value.period,status:value.status},year:value.year ?? 'all',month:value.month ?? 'all'};
          setShowPreview(false);
          change(updated);
          setPreview(updated);
        }}
        close={() => {setIncludeDetails(false); setDownload(null);}} clear={() => {}} back={back} returning={returning}
        apply={() => { setShowPreview(true); next(); }} />}
      onClose={()=>{setIncludeDetails(false);setDownload(null);}} onDownload={async selection=>{
        const params=new URLSearchParams({format:selection.format === 'pdf' ? 'html' : 'xlsx',asset:selection.assetId,period:selection.fields.period,status:selection.fields.status});
        if (download.budget) {
          params.set('budgetId', download.budget.id);
          params.set('period', download.budget.period);
          params.set('year', download.budget.periodKey.slice(0,4));
          params.set('month', download.budget.period === 'annual' ? 'all' : String(Number(download.budget.periodKey.slice(5))));
        } else {
          params.set('year',selection.year);
          params.set('month',selection.month);
        }
        await exportBudget(params, selection.format);
      }} /> : null}
  </div>;
}


function WarningSettings({budget,close}:{budget?:TrackedBudget;close:()=>void}) {
  const [settings,setSettings]=useState<{email:boolean;inbox:boolean;inherit?:boolean;defaultEmail?:boolean;defaultInbox?:boolean}>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const url='/api/my-invoices/budgets/warnings' + (budget ? '?budgetId='+encodeURIComponent(budget.id) : '');
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(url,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      if (response.status===403) {
        if (!controller.signal.aborted) setError('Only the owner can change warnings.');
        return;
      }
      if (!response.ok) throw new Error();
      setSettings(await response.json());
    }).catch(()=>{if(!controller.signal.aborted) setError('Could not load warnings. Close and reopen to retry.');});
    return ()=>controller.abort();
  },[url]);
  async function save(){
    if (!settings || busy) return;
    setBusy(true);
    setError('');
    try {
      const result=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({inbox:settings.inbox,email:settings.email,inherit:settings.inherit})});
      if (!result.ok) throw new Error();
      close();
    } catch { setError('Could not save warnings. Try again.'); setBusy(false); }
  }
  return <div className={styles.warnings}>
    {budget ? settings && <section className={styles.defaults}>
      <label>
        Use default warnings
        <input type="checkbox" role="switch" disabled={busy} checked={!!settings.inherit}
          onChange={e=>setSettings({...settings,inherit:e.target.checked})} />
      </label>
      <p>{settings.inherit ? 'Turn this off to choose how you’re notified for this budget.' : 'Changes apply only to this budget, including future periods.'}</p>
    </section> : <p>These defaults apply to all budgets unless you choose different warnings under Manage.</p>}
    <section>
      <h3>When you’ll be warned</h3>
      <ul className={styles.levels}>
        <li>80%</li><li>90%</li><li>100%</li><li>Over budget</li>
      </ul>
      <p>Warnings reset each period. Imports trigger only the highest warning.</p>
    </section>
    {settings ? <>
      <section>
        <h3>{settings.inherit ? 'Default notifications' : 'How would you like to be notified?'}</h3>
        <div className={styles.channels}>
          <label>
            <Icon kind="bell" />In-app notifications
            <input type="checkbox" role="switch" disabled={busy || settings.inherit} checked={settings.inherit ? !!settings.defaultInbox : settings.inbox} onChange={e=>setSettings({...settings,inbox:e.target.checked})} />
          </label>
          <label>
            <Icon kind="email" />Verified email
            <input type="checkbox" role="switch" disabled={busy || settings.inherit} checked={settings.inherit ? !!settings.defaultEmail : settings.email} onChange={e=>setSettings({...settings,email:e.target.checked})} />
          </label>
        </div>
      </section>
      <button type="button" disabled={busy} onClick={save}>{busy?'Saving…':'Save warnings'}</button>
    </> : !error && <p role="status">Loading preferences…</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
