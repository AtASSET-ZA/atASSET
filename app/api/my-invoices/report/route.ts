import { getDealerCostRequestContext } from '../../../../lib/dealer-cost-request';
import { listDealerCostsData } from '../../../../lib/dealer-costs';
import { categorySummary, costCategory } from '../../../../lib/cost-categories';
import { meteredReport } from '../../../../lib/business-report-response';
import { requireLiveSharedAsset } from '../../../../lib/live-shared-asset-access';
import { expandOwnershipBudgetHistory } from '../../../../lib/ownership-budget-tracker';
import { listCostBudgetHistory } from '../../../../lib/cost-budgets';
import { NextRequest, NextResponse } from 'next/server';
import { getAccountProfile } from '../../../../lib/account-profile';
import { getAssetRegisterReportLogoUrl } from '../../../../lib/asset-registers';
import { calculateMyInvoiceSummary, listMyInvoicesData, type MyInvoiceAssetOption, type MyInvoiceListFilters } from '../../../../lib/my-invoices';
import {
  buildMyInvoicesOwnerDetails,
  buildMyInvoicesReportHtml,
  buildMyInvoicesWorkbook,
} from '../../../../lib/my-invoices-report';
import { createXlsxWorkbook } from '../../../../lib/simple-xlsx';
import { resolveReportLogoUrlForHtml } from '../../../../lib/report-logo';
import { getDealerTrackedAsset } from '../../../../lib/dealer-maintenance-tracker';
import { getAssetGroupById } from '../../../../lib/asset-groups';
import { filterCostLedgerForWorkspace, resolveOwnerWorkspaceContext, type OwnerWorkspaceContext } from '../../../../lib/owner-workspace-access';
import { getOwnerAppAccess, ownerAppCanAccessAsset } from '../../../../lib/owner-app-access';
import { renderReportHtmlToPdf } from '../../../../lib/report-pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReportFormat = 'pdf' | 'xlsx' | 'html';

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT_NAME = 'Cost of Ownership Report';

function parseYear(value: string | null): number | null {
  if (!value || value === 'all') return null;
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= 2000 && year <= 2100 ? year : null;
}

function parseMonth(value: string | null): number | null {
  if (!value || value === 'all') return null;
  if (!/^\d{1,2}$/.test(value)) return null;
  const month = Number(value);
  return month >= 1 && month <= 12 ? month : null;
}

function parseFormat(value: string | null): ReportFormat {
  const format = String(value ?? '').toLowerCase();
  if (format === 'xlsx' || format === 'html') return format;
  return 'pdf';
}

function parseIncludeFuelSlipCosts(value: string | null): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized !== 'false' && normalized !== '0' && normalized !== 'no';
}

function parseFilters(request: NextRequest): MyInvoiceListFilters | null {
  const searchParams = request.nextUrl.searchParams;
  const assetId = searchParams.get('assetId');
  const selected = [...new Set(searchParams.getAll('category'))];
  if (selected.some(value => value !== 'all' && value !== 'fuel_slip' && !costCategory(value))) return null;

  return {
    assetId: assetId && assetId !== 'all' ? assetId : null,
    costCategories: selected.includes('all') ? [] : selected,
    year: parseYear(searchParams.get('year')),
    month: parseMonth(searchParams.get('month')),
    includeFuelSlipCosts: parseIncludeFuelSlipCosts(searchParams.get('includeFuelSlipCosts')),
  };
}

function dateRangeLabel(filters: MyInvoiceListFilters): string {
  if (filters.year && filters.month) {
    return `${MONTH_LABELS[filters.month - 1]} ${filters.year}`;
  }

  if (filters.year) return String(filters.year);
  if (filters.month) return MONTH_LABELS[filters.month - 1] + ' (all years)';
  return 'All available entries';
}

function formatGeneratedDate(value = new Date()): string {
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  }).format(value);
}

function formatForHeader(value: string): string {
  return value.replace(/[\r\n"]/g, ' ').slice(0, 160);
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'cost-of-ownership-report';
}

function buildFormatUrl(request: NextRequest, format: ReportFormat): string {
  const nextUrl = request.nextUrl.clone();
  nextUrl.searchParams.set('format', format);
  return `${nextUrl.pathname}${nextUrl.search}`;
}

function findSelectedAsset(assets: MyInvoiceAssetOption[], filters: MyInvoiceListFilters): MyInvoiceAssetOption | null {
  if (!filters.assetId) return null;
  return assets.find((asset) => asset.id === filters.assetId) ?? null;
}

type LedgerFilters = {
  category: string;
  supplier: boolean;
  source: 'all' | 'manual' | 'automatic' | 'fuel_slip';
  from: string;
  to: string;
  search: string;
  budget: boolean;
};

function readLedgerFilters(raw: FormDataEntryValue | null): LedgerFilters | undefined {
  if (raw === null) return undefined;
  if (typeof raw !== 'string') throw new Error();
  const f = JSON.parse(raw);
  const validDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && new Date(s).toISOString().slice(0,10) === s;
  if (!f || typeof f.category !== 'string' || (f.category !== 'all' && !costCategory(f.category))
      || !['all','manual','automatic','fuel_slip'].includes(f.source)
      || typeof f.supplier !== 'boolean' || typeof f.search !== 'string' || typeof f.budget !== 'boolean'
      || ((f.from !== '' || f.to !== '') && (!validDate(f.from) || !validDate(f.to) || f.from > f.to))) throw new Error();
  return f;
}

export async function GET(request: NextRequest) {
  return buildReport(request);
}

// Filtered reports can contain thousands of rows. Keep identifiers out of the URL
// and re-read every amount through the same workspace permissions as a custom report.
export async function POST(request: NextRequest) {
  const { isTrustedRequestOrigin } = await import('../../../../lib/trusted-request-origin');
  const params = request.nextUrl.searchParams;
  if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin) ||
      ['shareToken','source','groupId','accessId','invoiceId'].some(key => params.has(key))) {
    return NextResponse.json({error:'Choose one ledger workspace.'},{status:403});
  }
  let ledger: LedgerFilters | undefined;
  const results = new Map<string, string>();
  try {
    const form = await request.formData();
    if (params.get('ledger') === '1') ledger = readLedgerFilters(form.get('ledgerFilters'));
    const raw = form.get('results');
    if (typeof raw !== 'string') throw new Error();
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || !rows.length) throw new Error();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' ||
          !UUID_PATTERN.test(row[0]) || typeof row[1] !== 'string' || results.has(row[0])) throw new Error();
      results.set(row[0],row[1]);
    }
  } catch {
    return NextResponse.json({error:'Choose valid ledger results.'},{status:400});
  }
  return buildReport(request, results, ledger);
}

async function buildReport(request: NextRequest, results?: Map<string,string>, ledger?: LedgerFilters) {
  try {
    const params = request.nextUrl.searchParams;
    const invoiceId = params.get('invoiceId');
    if (invoiceId !== null && !UUID_PATTERN.test(invoiceId)) {
      return NextResponse.json({ error: 'Choose a valid cost record.' }, { status: 400 });
    }
    const dealerEntry = params.get('source') === 'dealer-cost';
    if (dealerEntry && (!invoiceId || !params.get('assetId') || ['groupId', 'accessId', 'shareToken', 'desktopMembershipId'].some(key => params.has(key)))) {
      return NextResponse.json({ error: 'Choose one dealer or supplier cost.' }, { status: 400 });
    }
    const dealer = dealerEntry ? await getDealerCostRequestContext() : null;
    if (dealerEntry && !dealer) return NextResponse.json({ error: 'Dealer or Supplier access required.' }, { status: 403 });
    const shareToken = request.nextUrl.searchParams.get('shareToken');
    let sharedScope: Awaited<ReturnType<typeof requireLiveSharedAsset>> | null = null;
    if (shareToken) {
      if (request.nextUrl.searchParams.get('groupId') || request.nextUrl.searchParams.get('accessId')) return NextResponse.json({error:'Shared reports support one asset.'},{status:403});
      try { sharedScope = await requireLiveSharedAsset(shareToken,request.nextUrl.searchParams.get('assetId') || '', 'costOfOwnership'); }
      catch { return NextResponse.json({error:'Shared report access is no longer available.'},{status:403}); }
    }
    const resolved = sharedScope || dealer ? null : await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
    if (resolved && !resolved.ok) return resolved.response;
    const workspace: OwnerWorkspaceContext | null = dealer ? {
      ownerUserId: dealer.actor.dealerUserId, actorUserId: dealer.actor.dealerUserId,
      actorName: dealer.actor.supplierName, actorEmail: '',
    } : sharedScope ? {ownerUserId:sharedScope.lead.ownerId,actorUserId:sharedScope.user.id,actorName:'',actorEmail:''} : resolved!.ok ? resolved!.context : null;
    if (!workspace) return NextResponse.json({error:'Access denied'},{status:403});

    const rawFormat = request.nextUrl.searchParams.get('format');
    if (rawFormat && !['pdf', 'xlsx', 'html'].includes(rawFormat.toLowerCase())) {
      return NextResponse.json({ ok: false, error: 'Unsupported report format. Choose PDF or XLSX.' }, { status: 400 });
    }
    const filters = parseFilters(request);
    if (!filters) return NextResponse.json({ error: 'Choose a valid cost category.' }, { status: 400 });
    if (invoiceId) filters.invoiceId = invoiceId;
    const groupId = String(request.nextUrl.searchParams.get('groupId') ?? '').trim();
    const dealerAccessId = String(request.nextUrl.searchParams.get('accessId') ?? '').trim();
    const ownerAppAccess = await getOwnerAppAccess();

    if (
      ownerAppAccess?.sessionKind === 'owner-app-user'
      && (!filters.assetId || Boolean(groupId) || !ownerAppCanAccessAsset(ownerAppAccess, filters.assetId))
    ) {
      return NextResponse.json(
        { ok: false, error: 'The requested asset report could not be found.' },
        { status: 404 },
      );
    }

    let reportOwnerUserId = workspace.ownerUserId;
    let ownerFallbackUser: { name?: unknown; email?: unknown } = { name: workspace.actorName, email: workspace.actorEmail };

    if (dealerAccessId) {
      if (groupId) {
        return NextResponse.json({ ok: false, error: 'Dealer or Supplier report access supports one asset at a time.' }, { status: 400 });
      }

      if (!UUID_PATTERN.test(dealerAccessId)) {
        return NextResponse.json({ ok: false, error: 'Cost of Ownership access is invalid.' }, { status: 400 });
      }

      const trackedAsset = await getDealerTrackedAsset(workspace.actorUserId, dealerAccessId);
      if (!trackedAsset || !trackedAsset.permissions.canViewCostOfOwnership) {
        return NextResponse.json({ ok: false, error: 'Cost of Ownership access is no longer active for this asset.' }, { status: 403 });
      }

      reportOwnerUserId = trackedAsset.ownerUserId;
      filters.assetId = trackedAsset.assetId;
      ownerFallbackUser = {
        name: trackedAsset.ownerName,
        email: trackedAsset.ownerEmail,
      };
    }

    const group = groupId ? await getAssetGroupById(reportOwnerUserId, groupId) : null;
    if (groupId && !group) {
      return NextResponse.json({ ok: false, error: 'Asset group not found.' }, { status: 404 });
    }

    if (group) filters.assetId = null;

    const ownerAppMode = request.nextUrl.searchParams.get('source') === 'owner-app';
    const requestedFormat = parseFormat(request.nextUrl.searchParams.get('format'));
    // Manager App users may open the canonical HTML print document or download
    // the workbook.
    const format = ownerAppMode && requestedFormat !== 'xlsx' && requestedFormat !== 'html'
      ? 'pdf'
      : requestedFormat;
    const [unfilteredData, profile, rawLogoUrl, budgets, budgetCostData] = await Promise.all([
      dealer ? listDealerCostsData(dealer.actor.dealerUserId, filters) : listMyInvoicesData(reportOwnerUserId, filters),
      getAccountProfile({
        id: reportOwnerUserId,
        name: String(ownerFallbackUser.name ?? ''),
        email: String(ownerFallbackUser.email ?? ''),
      }),
      getAssetRegisterReportLogoUrl(reportOwnerUserId, group?.registerId || '', dealer ? null : filters.assetId),
      invoiceId || results ? [] : listCostBudgetHistory(reportOwnerUserId),
      invoiceId || results ? null : listMyInvoicesData(reportOwnerUserId, { assetId: filters.assetId, includeFuelSlipCosts: true }),
    ]);
    const workspaceData = await filterCostLedgerForWorkspace(workspace, unfilteredData);
    if (workspace.team && ((filters.assetId && !workspaceData.assets.some(asset=>asset.id===filters.assetId)) || (group && !group.members.some(member=>workspaceData.assets.some(asset=>asset.id===member.assetId))))) return NextResponse.json({error:'Report assets unavailable.'},{status:404});
    const groupMemberIds = new Set(group?.members.map((member) => member.assetId) ?? []);
    const selection=sharedScope?.lead.details?.permissionSelection;
    const projection=selection ? await import('../../../../lib/shared-operational-fields') : undefined;
    const visibleInvoices=workspaceData.invoices.filter(invoice=>!sharedScope || invoice.assetId===sharedScope.assetId);
    const data = projection && sharedScope ? {
      assets:workspaceData.assets.filter(item=>item.id===sharedScope.assetId).map(item=>projection.scopedOperationalFields(item,selection)),
      invoices:visibleInvoices.map(invoice=>projection.scopedOperationalFields(invoice,selection)),
      summary:calculateMyInvoiceSummary(visibleInvoices),
    } : group
      ? {
          assets: workspaceData.assets.filter((asset) => groupMemberIds.has(asset.id)),
          invoices: workspaceData.invoices.filter((invoice) => groupMemberIds.has(invoice.assetId)),
          summary: calculateMyInvoiceSummary(
            workspaceData.invoices.filter((invoice) => groupMemberIds.has(invoice.assetId)),
          ),
        }
      : workspaceData;
    if (results) {
      const selected = data.invoices.filter(row => results.has(row.id) && results.get(row.id) === row.updatedAtIso);
      if (selected.length !== results.size) {
        return NextResponse.json({error:'Refresh the ledger and try again.'},{status:409});
      }
      data.invoices = selected;
      data.summary = calculateMyInvoiceSummary(selected);
    }
    const entry = invoiceId ? data.invoices.find(invoice => invoice.id === invoiceId) : null;
    if (invoiceId && !entry) return NextResponse.json({ error: 'Cost record unavailable.' }, { status: 404 });
    const reportLogoUrl = group ? String(profile.logoUrl ?? '').trim() || rawLogoUrl : rawLogoUrl;
    const logoUrl = await resolveReportLogoUrlForHtml(reportLogoUrl, request.url);

    const allowedBudgetData = budgetCostData ? await filterCostLedgerForWorkspace(workspace, budgetCostData) : null;
    const allowedAssetIds = new Set(data.assets.map(asset => asset.id));
    if (!workspace.team && !dealer && !sharedScope && !group && !ownerAppMode) {
      for (const invoice of allowedBudgetData?.invoices ?? []) allowedAssetIds.add(invoice.assetId);
    }
    const reportBudgets = (workspace.team && !workspace.team.grant.permissions.viewBudgets ? [] : budgets).filter(budget => budget.assetId && allowedAssetIds.has(budget.assetId)
      && (!filters.assetId || budget.assetId === filters.assetId));
    const budgetInvoices = (allowedBudgetData?.invoices ?? []).filter(invoice => allowedAssetIds.has(invoice.assetId)
      && (!filters.assetId || invoice.assetId === filters.assetId))
      .map(invoice=>projection ? projection.scopedOperationalFields(invoice,selection) : invoice);
    const selectedAsset = entry ? data.assets.find(asset => asset.id === entry.assetId) ?? null : group ? null : findSelectedAsset(data.assets, filters);
    const ownerDetails = buildMyInvoicesOwnerDetails(profile, ownerFallbackUser);
    const assetLabel = group?.name ?? selectedAsset?.title ?? 'All selected assets';
    const guided = params.get('ledger') === '1' && !entry && !sharedScope && !group && !dealer;
    const sourceLabels = { all: 'All sources', manual: 'Manual', automatic: 'Uploaded', fuel_slip: 'Fuel Slip costs' };
    const period = ledger?.from
      ? [ledger.from, ledger.to].map(day => day.split('-').reverse().join('/')).join(' – ')
      : dateRangeLabel(filters);
    const filterRows = guided ? [
      { label: 'Cost category', value: ledger && ledger.category !== 'all' ? costCategory(ledger.category)?.label || ledger.category : 'All categories' },
      { label: 'Supplier', value: ledger?.supplier ? data.invoices[0]?.supplierName?.trim() || 'Unspecified' : 'All suppliers' },
      { label: 'Source', value: sourceLabels[ledger?.source ?? 'all'] },
      ...(ledger?.search ? [{ label: 'Search', value: ledger.search }] : []),
      ...(ledger?.budget ? [{ label: 'Budget', value: 'Selected budget only' }] : []),
    ] : undefined;
    const options = {
      title: entry ? 'Cost record' : group ? `${group.name} - ${REPORT_NAME}` : REPORT_NAME,
      subtitle: entry ? 'atASSET Cost Ledger' : group ? 'atASSET asset group report' : 'atASSET asset register',
      generatedAt: formatGeneratedDate(),
      ownerEmail: ownerDetails.businessEmail || String(ownerFallbackUser.email ?? ''),
      ownerDetails,
      logoUrl,
      filterRows,
      dateRangeLabel: guided ? period : results ? `Filtered ledger · ${results.size} ${results.size === 1 ? 'cost' : 'costs'}` : entry ? [entry.supplierName, entry.invoiceNumber, entry.invoiceDate].filter(Boolean).join(' · ') : [dateRangeLabel(filters), categorySummary(filters.costCategories)].filter(Boolean).join(' · '),
      assetLabel,
      selectedAsset,
      summary: entry ? calculateMyInvoiceSummary([entry]) : data.summary,
      invoices: entry ? [entry] : data.invoices,
      budgets: expandOwnershipBudgetHistory(budgetInvoices, reportBudgets),
      budgetInvoices,
      includeFuelSlipCosts: entry ? entry.source === 'fuel_slip' : filters.includeFuelSlipCosts !== false
        && (!ledger || (['all','fuel_slip'].includes(ledger.source) && ['all','fuel'].includes(ledger.category))),
      xlsxUrl: buildFormatUrl(request, 'xlsx'),
      hideXlsx: Boolean(results) || ownerAppMode || Boolean(workspace.team),
      hideValues: Boolean((selection && !selection.view.includes('values')) || (workspace.team && !workspace.team.grant.permissions.viewValues)),
    };

    const extension = format;
    const filename = entry ? `cost-${slugify(entry.invoiceNumber || entry.supplierName).slice(0, 80)}-${entry.id}.${extension}` : group
      ? `${slugify(group.name)}-cost-of-ownership.${extension}`
      : ownerAppMode || selectedAsset
        ? `${slugify(options.assetLabel)}-cost-of-ownership.${extension}`
        : `${slugify(options.title)}.${extension}`;

    if (format === 'xlsx') {
      const workbook = buildMyInvoicesWorkbook(options);
      const buffer = createXlsxWorkbook(workbook);

      return meteredReport(new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${formatForHeader(filename)}"`,
          'Cache-Control': 'no-store',
        },
      }), request, workspace.actorUserId, 'Downloaded a cost of ownership report');
    }

    const html = buildMyInvoicesReportHtml(options);

    if (format === 'html') {
      return meteredReport(new NextResponse(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `inline; filename="${formatForHeader(filename)}"`,
          'Cache-Control': 'no-store',
        },
      }), request, workspace.actorUserId, 'Downloaded a cost of ownership report');
    }

    const pdf = await renderReportHtmlToPdf(html, {
      baseUrl: request.url,
      cookie: request.headers.get('cookie') ?? '',
    });

    return meteredReport(new NextResponse(pdf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(pdf.length),
        'Content-Disposition': `inline; filename="${formatForHeader(filename)}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }), request, workspace.actorUserId, 'Downloaded a cost of ownership report');
  } catch (error) {
    console.error('atASSET My Cost Ledger report failed.', error);
    return NextResponse.json({ ok: false, error: 'The Cost of Ownership report could not be generated.' }, { status: 500 });
  }
}
