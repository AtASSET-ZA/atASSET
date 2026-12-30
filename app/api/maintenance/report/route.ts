import {exactRecords,filterMaintenanceWork,selectionIds,filterRecordsByPeriod} from '../../../../lib/maintenance-export';
import { meteredReport } from '../../../../lib/business-report-response';
import { resolveOwnerWorkspaceContext } from '../../../../lib/owner-workspace-access';
import { filterTeamMaintenance } from '../../../../lib/team-maintenance';
import { NextRequest, NextResponse } from 'next/server';
import { getAccountProfile } from '../../../../lib/account-profile';
import { getServerSession } from '../../../../lib/auth-session';
import { getAssetRegisterReportLogoUrl } from '../../../../lib/asset-registers';
import {
  assetMaintenanceRecordProcedureKind as maintenanceRecordProcedureKind,
  calculateAssetMaintenanceSummary,
  listAssetMaintenanceData,
  type AssetMaintenanceAssetOption,
  type AssetMaintenanceProcedureKind,
  type AssetMaintenanceRecord,
  type AssetMaintenanceListFilters,
} from '../../../../lib/asset-maintenance';
import {
  buildAssetMaintenanceOwnerDetails,
  buildAssetMaintenanceReportHtml,
  buildAssetMaintenanceWorkbook,
} from '../../../../lib/asset-maintenance-report';
import { createXlsxWorkbook } from '../../../../lib/simple-xlsx';
import { resolveReportLogoUrlForHtml } from '../../../../lib/report-logo';
import { getAssetGroupById } from '../../../../lib/asset-groups';
import { renderReportHtmlToPdf } from '../../../../lib/report-pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReportFormat = 'pdf' | 'xlsx' | 'html';
type ReportScope = 'total' | 'asset' | 'upcoming' | 'done';

function parseFormat(value: string | null): ReportFormat {
  const format = String(value ?? '').trim().toLowerCase();
  if (format === 'xlsx' || format === 'html') return format;
  return 'pdf';
}

function parseScope(value: string | null): ReportScope {
  if (value === 'asset' || value === 'upcoming' || value === 'done') return value;
  return 'total';
}

function parseType(value: string | null): AssetMaintenanceListFilters['type'] {
  if (value === 'service' || value === 'checkup' || value === 'repair') return value;
  return null;
}

function parseProcedureKind(value: string | null): AssetMaintenanceProcedureKind | null {
  if (value === 'checked' || value === 'serviced' || value === 'repaired') return value;
  return null;
}

function procedureKindLabel(value: AssetMaintenanceProcedureKind | null): string {
  if (value === 'checked') return 'Checked only';
  if (value === 'serviced') return 'Services only';
  if (value === 'repaired') return 'Repairs only';
  return '';
}

function parseFilters(request: NextRequest, scope: ReportScope): AssetMaintenanceListFilters {
  const searchParams = request.nextUrl.searchParams;
  const assetId = searchParams.get('assetId');
  const assignedTo = searchParams.get('assignedTo');

  const reportStatus: AssetMaintenanceListFilters['status'] =
    scope === 'upcoming' ? 'upcoming' : scope === 'done' ? 'done' : 'all';

  return {
    assetId: assetId && assetId !== 'all' ? assetId : null,
    type: parseType(searchParams.get('type')),
    // "All" deliberately includes scheduled/open work and every persisted
    // completion, including stand-alone services, check-ups and repairs.
    status: reportStatus,
    includeCancelled: true,
    assignedTo: assignedTo && assignedTo !== 'all' ? assignedTo : null,
  };
}

function parseReportYear(value: string | null): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2200 ? parsed : null;
}

function parseReportMonth(value: string | null): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : null;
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

  return slug || 'asset-maintenance-report';
}

function buildFormatUrl(request: NextRequest, format: ReportFormat): string {
  const nextUrl = request.nextUrl.clone();
  nextUrl.searchParams.set('format', format);
  return `${nextUrl.pathname}${nextUrl.search}`;
}

function findSelectedAsset(
  assets: AssetMaintenanceAssetOption[],
  filters: AssetMaintenanceListFilters,
): AssetMaintenanceAssetOption | null {
  if (!filters.assetId) return null;
  return assets.find((asset) => asset.id === filters.assetId) ?? null;
}

function reportScopeLabel(scope: ReportScope, selectedAsset: AssetMaintenanceAssetOption | null): string {
  if (scope === 'asset') return selectedAsset ? `Specific asset maintenance report: ${selectedAsset.title}` : 'Specific asset maintenance report';
  if (scope === 'upcoming') return 'Upcoming maintenance report';
  if (scope === 'done') return 'Completed maintenance history report';
  return 'Total maintenance report';
}

export async function POST(request: NextRequest) {
  return report(request, true);
}

export async function GET(request: NextRequest) {
  return report(request, false);
}

async function report(request: NextRequest, filtered: boolean) {
  const resolved = await resolveOwnerWorkspaceContext(request);
  if (!resolved.ok) return resolved.response;
  const body = filtered ? await request.formData().catch(() => null) : null;
  const ids = selectionIds(body?.get('records') ?? null);
  if (filtered && !ids) return NextResponse.json({error:'Choose records to download.'},{status:400});
  const workspace = resolved.context;
  const userId = workspace.ownerUserId;
  const session = {user:{id:userId,name:workspace.team ? '' : workspace.actorName,email:workspace.team ? '' : workspace.actorEmail}};

  try {
    const scope = parseScope(request.nextUrl.searchParams.get('scope'));
    const filters = parseFilters(request, scope);
    if (filtered) filters.includeCancelled = false;
    const format = parseFormat(request.nextUrl.searchParams.get('format'));
    const groupId = String(request.nextUrl.searchParams.get('groupId') ?? '').trim();
    const procedureKind = parseProcedureKind(request.nextUrl.searchParams.get('procedureKind'));
    const reportYear = parseReportYear(request.nextUrl.searchParams.get('year'));
    const reportMonth = reportYear ? parseReportMonth(request.nextUrl.searchParams.get('month')) : null;
    const group = groupId ? await getAssetGroupById(userId, groupId) : null;

    if (groupId && !group) {
      return NextResponse.json({ ok: false, error: 'Asset group not found.' }, { status: 404 });
    }
    if (group && filters.assetId) {
      return NextResponse.json({ ok: false, error: 'Choose either an asset group or a single asset maintenance report.' }, { status: 400 });
    }

    const groupMemberAssetIds = group
      ? group.members.map((member) => member.assetId)
      : null;
    const [unfilteredData, profile, rawLogoUrl] = await Promise.all([
      listAssetMaintenanceData(
        userId,
        group ? { ...filters, assetId: null } : filters,
        {
          includeCompletedScanHistory: !filtered,
          ownerRouting: filtered,
          completedScanHistoryAssetIds: groupMemberAssetIds ?? undefined,
        },
      ),
      getAccountProfile({ id: userId, name: session.user.name, email: session.user.email }),
      getAssetRegisterReportLogoUrl(userId, group?.registerId, filters.assetId),
    ]);
    const data = await filterTeamMaintenance(workspace,unfilteredData);
    if (workspace.team && ((filters.assetId && !data.assets.some(asset=>asset.id===filters.assetId)) || (group && !group.members.some(member=>data.assets.some(asset=>asset.id===member.assetId))))) return NextResponse.json({error:'Report assets unavailable.'},{status:404});
    const logoUrl = await resolveReportLogoUrlForHtml(rawLogoUrl, request.url);
    const groupMemberIds = groupMemberAssetIds ? new Set(groupMemberAssetIds) : null;
    const scopedRecords = groupMemberIds
      ? data.records.filter((record) => groupMemberIds.has(record.assetId))
      : data.records;
    const procedureRecords = procedureKind
      ? scopedRecords.filter((record) => maintenanceRecordProcedureKind(record) === procedureKind)
      : scopedRecords;
    const period = filterRecordsByPeriod(procedureRecords, reportYear, reportMonth);
    const work=request.nextUrl.searchParams.get('work');
    const records=ids ? exactRecords(period,ids) : filterMaintenanceWork(period,work);
    if (!records) return NextResponse.json({error:'Refresh your maintenance records and retry.'},{status:409});
    const selectedAsset = group ? null : findSelectedAsset(data.assets, filters);
    if (!workspace.team && workspace.actorUserId===userId && profile.accountType==='owner') {
      const includeCosts = request.nextUrl.searchParams.get('includeCosts')==='1';
      const linkedIds = records.filter(r=>r.problemRepair || (includeCosts && r.status==='done'))
        .map(r=>r.id).filter(id=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id));
      if (linkedIds.length) {
        const {reportLinks} = await import('../../../../lib/maintenance-links');
        const {getDb} = await import('../../../../lib/db');
        if (includeCosts) await (await import('../../../../lib/my-invoices')).ensureMyInvoiceTables();
        const details = await reportLinks(getDb(),userId,linkedIds,includeCosts);
        for (const record of records) record.reportLinkDetails = details.get(record.id);
      }
    }
    const ownerDetails = buildAssetMaintenanceOwnerDetails(profile, session.user);
    const baseScopeLabel = ids ? 'Filtered maintenance records' : reportScopeLabel(scope, selectedAsset);
    const periodLabel = reportYear
      ? reportMonth
        ? new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' }).format(new Date(Date.UTC(reportYear, reportMonth - 1, 1)))
        : String(reportYear)
      : '';
    const scopeLabel = [baseScopeLabel, work && ['service','checkup','repair'].includes(work) ? work+'s' : '', procedureKindLabel(procedureKind), group ? `Asset group: ${group.name}` : '', periodLabel].filter(Boolean).join(' · ');
    const assetLabel = group?.name || selectedAsset?.title || 'All selected assets';
    const options = {
      title: 'Asset Maintenance Report',
      subtitle: 'atASSET asset register',
      generatedAt: formatGeneratedDate(),
      ownerEmail: ownerDetails.businessEmail || session.user.email || '',
      ownerDetails,
      logoUrl,
      reportScopeLabel: scopeLabel,
      assetLabel,
      selectedAsset,
      summary: calculateAssetMaintenanceSummary(records),
      records,
      xlsxUrl: workspace.team || ids ? '' : buildFormatUrl(request, 'xlsx'),
      hideValues: Boolean(workspace.team && !workspace.team.grant.permissions.viewValues),
    };

    const filename = `${slugify(`${scopeLabel}-${assetLabel}`)}.${format}`;

    if (format === 'xlsx') {
      const workbook = buildAssetMaintenanceWorkbook(options);
      const buffer = createXlsxWorkbook(workbook);

      return meteredReport(new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${formatForHeader(filename)}"`,
          'Cache-Control': 'no-store',
        },
      }), request, workspace.actorUserId, 'Downloaded a maintenance report');
    }

    const html = buildAssetMaintenanceReportHtml(options);

    if (format === 'html') {
      return meteredReport(new NextResponse(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `inline; filename="${formatForHeader(filename)}"`,
          'Cache-Control': 'no-store',
        },
      }), request, workspace.actorUserId, 'Downloaded a maintenance report');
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
    }), request, workspace.actorUserId, 'Downloaded a maintenance report');
  } catch (error) {
    console.error('atASSET Asset Maintenance report failed.', error);
    return NextResponse.json({ ok: false, error: 'The Asset Maintenance report could not be generated.' }, { status: 500 });
  }
}
