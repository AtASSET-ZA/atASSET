import {matchesMovement, names} from '../../../../lib/fuel-history-filters';
import { meteredReport } from '../../../../lib/business-report-response';
import { teamFuelEventVisible, projectTeamFuelEvent } from '../../../../lib/team-workspace-policy';
import { NextRequest, NextResponse } from 'next/server';
import { getAccountProfile } from '../../../../lib/account-profile';
import { getAssetRegisterReportLogoUrl } from '../../../../lib/asset-registers';
import { getFuelStorageById, listFuelEventsForReport, listFuelLedger } from '../../../../lib/fuel-ledger';
import { createXlsxWorkbook } from '../../../../lib/simple-xlsx';
import { resolveReportLogoUrlForHtml } from '../../../../lib/report-logo';
import {
  filterFuelLedgerForWorkspace,
  getWorkspaceAssetIds,
  resolveOwnerWorkspaceContext,
} from '../../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { asText, parseReportYear, parseReportMonth, parseReportFormat, buildReportDateRange, buildOwnerReportDetails, buildFormatUrl, slugifyFileSegment, buildReportHtml, buildFuelWorkbook, type FuelReportOptions } from '../../../../lib/fuel-report';

export async function GET(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;
  const workspace = resolved.context;

  const params = request.nextUrl.searchParams;
  const storageId = asText(params.get('storageId'));
  const assetId = asText(params.get('assetId'));
  const year = parseReportYear(asText(params.get('year')));
  const month = year ? parseReportMonth(asText(params.get('month'))) : null;
  const format = parseReportFormat(asText(params.get('format')));
  // Only the separate Asset Register fuel report opts into combined consumption.
  const includeFuelSlips = Boolean(assetId) && !storageId && params.get('includeFuelSlips') === 'true';
  const history = params.get('history') === '1';
  const kind = params.get('kind') || 'all';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const term = (params.get('q') || '').trim().toLowerCase();
  const historyMonth = parseReportMonth(asText(params.get('month')));
  if (history && (!storageId || !['all','stock_readings','asset_issue','stock_in'].includes(kind)
    || (params.has('year') && !year) || (params.has('month') && !historyMonth)
    || [from,to].some(date => date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) || (from && to && from > to))) {
    return NextResponse.json({ok:false,error:'Invalid fuel history filters.'},{status:400});
  }
  const dateRange = buildReportDateRange(year, month);
  const movement = kind === 'stock_readings' ? 'Stock & readings' : kind === 'asset_issue' || kind === 'stock_in' ? names[kind] : '';
  const period = history ? [dateRange.label, !year && historyMonth && 'Month '+historyMonth,
    from && 'From '+from, to && 'To '+to, movement, term && 'Search results'].filter(Boolean).join(' · ') : dateRange.label;

  try {
    const [unfilteredLedger, unfilteredEvents, storage, workspaceAssetIds] = await Promise.all([
      listFuelLedger(workspace.ownerUserId),
      listFuelEventsForReport(workspace.ownerUserId, {
        storageId: storageId || undefined,
        fromIso: history ? undefined : dateRange.fromIso,
        toIso: history ? undefined : dateRange.toIso,
        includeFuelSlips,
      }),
      storageId ? getFuelStorageById(workspace.ownerUserId, storageId) : Promise.resolve(null),
      getWorkspaceAssetIds(workspace),
    ]);
    const ledger = await filterFuelLedgerForWorkspace(workspace, unfilteredLedger);
    const accessibleEvents = workspaceAssetIds
      ? unfilteredEvents.filter(event => (!workspace.team!.grant.fuelStorageIds || !event.storageId || workspace.team!.grant.fuelStorageIds.includes(event.storageId)) && teamFuelEventVisible(event, workspaceAssetIds, workspace.team!.grant.permissions)).map(event => projectTeamFuelEvent(event, workspace.team!.grant.permissions, workspace.team!.grant.id))
      : unfilteredEvents;

    const selectedAsset = assetId ? ledger.assets.find(asset=>asset.id === assetId) : null;
    if (assetId && !selectedAsset) return NextResponse.json({ ok: false, error: 'Asset not found.' }, { status: 404 });
    const filters = {asset:assetId || 'all',kind,year:String(year || 'all'),month:String(historyMonth || 'all'),from,to};
    const assetNames = new Map(ledger.assets.map(asset=>[asset.id,asset.title] as const));
    const events = history ? accessibleEvents.filter(event=>event.storageId === storageId
      && event.adjustmentKind !== 'late_entry_balance_correction' && matchesMovement(event,filters,term,assetNames))
      : assetId ? accessibleEvents.filter(event=>event.assetId === assetId) : accessibleEvents;

    if (storageId && (!storage || (workspace.team && !workspace.team.grant.permissions.viewFuelStorage))) {
      return NextResponse.json({ ok: false, error: 'Fuel storage not found.' }, { status: 404 });
    }

    const totalIssued = events
      .filter((event) => event.eventType === 'asset_issue')
      .reduce((sum, event) => sum + event.litres, 0);
    const totalWorkUseIssued = events
      .filter((event) => event.eventType === 'asset_issue' && !event.workUseExcluded)
      .reduce((sum, event) => sum + event.litres, 0);
    const totalExcludedIssued = events
      .filter((event) => event.eventType === 'asset_issue' && event.workUseExcluded)
      .reduce((sum, event) => sum + event.litres, 0);
    const totalStockIn = events
      .filter((event) => event.eventType === 'stock_in' || event.eventType === 'opening_balance')
      .reduce((sum, event) => sum + event.litres, 0);
    const ownerProfile = await getAccountProfile({
      id: workspace.ownerUserId,
      name: workspace.actorName,
      email: workspace.actorEmail,
    });
    const ownerDetails = buildOwnerReportDetails(ownerProfile, {
      name: workspace.actorName,
      email: workspace.actorEmail,
    });
    const ownerEmail = ownerDetails.businessEmail;
    const generatedAt = new Intl.DateTimeFormat('en-ZA', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Johannesburg',
    }).format(new Date());
    const storageName = storage ? storage.name : includeFuelSlips ? 'All storage units + slips' : 'All storage units';
    const storageFuelType = storage ? storage.fuelType.toUpperCase() : 'All fuel types';
    const storageCode = storage ? (workspace.team ? '' : storage.publicFuelStorageCode) : includeFuelSlips ? 'All storage QR codes + slips' : 'All storage QR codes';
    const title = selectedAsset ? `${selectedAsset.title} Fuel Report` : storage ? `${storage.name} Fuel Report` : 'Fuel Storage Report';
    const subtitle = selectedAsset ? `${selectedAsset.title} · ${period}. Fuel issued to this asset; storage balances do not apply.` : storage
      ? `${storage.fuelType.toUpperCase()} storage report for ${period}.`
      : `All fuel storage transactions for ${period}.`;
    const rawLogoUrl = await getAssetRegisterReportLogoUrl(workspace.ownerUserId, '', assetId).catch(() => '');
    const logoUrl = await resolveReportLogoUrlForHtml(rawLogoUrl, request.url);
    const reportOptions: FuelReportOptions = {
      baseUrl: request.url,
      assetTitle: selectedAsset?.title,
      storageOnly: !includeFuelSlips,
      title,
      subtitle,
      generatedAt,
      ownerEmail,
      ownerDetails,
      logoUrl,
      dateRangeLabel: period,
      storageName,
      storageCode,
      storageFuelType,
      totalIssued,
      totalWorkUseIssued,
      totalExcludedIssued,
      totalStockIn,
      currentLitres: storage ? storage.currentLitres : ledger.summary.currentLitres,
      storageCount: storage ? 1 : ledger.summary.totalStorageUnits,
      eventCount: events.length,
      events,
      xlsxUrl: workspace.team ? '' : buildFormatUrl(request, 'xlsx'),
    };
    const filenameDate = new Date().toISOString().slice(0, 10);
    const baseFileName = `${slugifyFileSegment(title)}-${filenameDate}`;

    if (format === 'xlsx') {
      const workbook = createXlsxWorkbook(buildFuelWorkbook(reportOptions));

      return meteredReport(new NextResponse(workbook, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseFileName}.xlsx"`,
          'Content-Length': String(workbook.length),
          'Cache-Control': 'no-store',
        },
      }), request, workspace.actorUserId, 'Downloaded a fuel report');
    }

    const html = buildReportHtml(reportOptions);

    return meteredReport(new NextResponse(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-disposition': `inline; filename="${baseFileName}.html"`,
      },
    }), request, workspace.actorUserId, 'Downloaded a fuel report');
  } catch (error) {
    console.error('fuel report failed', error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Failed to build fuel report.' },
      { status: 500 },
    );
  }
}
