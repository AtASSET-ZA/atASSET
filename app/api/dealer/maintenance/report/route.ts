import {dealerRoleCan} from '../../../../../lib/dealer-app-access';
import {calculateAssetMaintenanceSummary} from '../../../../../lib/asset-maintenance';
import {workshopExport} from '../../../../../lib/workshop-maintenance-export';
import {meteredReport} from '../../../../../lib/business-report-response';
import {selectionIds,exactRecords,filterMaintenanceWork,filterRecordsByPeriod} from '../../../../../lib/maintenance-export';
import { NextRequest, NextResponse } from 'next/server';
import { getAccountProfile } from '../../../../../lib/account-profile';
import { getServerSession,isDealerAppSession } from '../../../../../lib/auth-session';
import { getAssetRegisterReportLogoUrl } from '../../../../../lib/asset-registers';
import {
  listDealerMaintenanceReportData,
} from '../../../../../lib/dealer-maintenance-tracker';
import type {
  AssetMaintenanceAssetOption,
  AssetMaintenanceListFilters,
  AssetMaintenanceType,
} from '../../../../../lib/asset-maintenance';
import {
  buildAssetMaintenanceOwnerDetails,
  buildAssetMaintenanceReportHtml,
  buildAssetMaintenanceWorkbook,
} from '../../../../../lib/asset-maintenance-report';
import { resolveReportLogoUrlForHtml } from '../../../../../lib/report-logo';
import { createXlsxWorkbook } from '../../../../../lib/simple-xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReportFormat = 'pdf' | 'xlsx';
type ReportScope = 'total' | 'asset' | 'upcoming' | 'done';

function parseFormat(value: string | null): ReportFormat {
  return String(value ?? '').toLowerCase() === 'xlsx' ? 'xlsx' : 'pdf';
}

function parseScope(value: string | null): ReportScope {
  if (value === 'asset' || value === 'upcoming' || value === 'done') return value;
  return 'total';
}

function parseType(value: string | null): AssetMaintenanceType | 'all' | null {
  if (value === 'service' || value === 'checkup') return value;
  return null;
}

function parseStatus(value: string | null): 'upcoming' | 'done' | 'all' | null {
  if (value === 'upcoming' || value === 'done') return value;
  return null;
}

function parseFilters(request: NextRequest, scope: ReportScope): AssetMaintenanceListFilters {
  const searchParams = request.nextUrl.searchParams;
  const assetId = searchParams.get('assetId');
  const assignedTo = searchParams.get('assignedTo');
  return {
    assetId: assetId && assetId !== 'all' ? assetId : null,
    type: parseType(searchParams.get('type')),
    status: scope === 'upcoming' ? 'upcoming' : scope === 'done' ? 'done' : parseStatus(searchParams.get('status')),
    assignedTo: assignedTo && assignedTo !== 'all' ? assignedTo : null,
  };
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
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'asset-maintenance-report';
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
  if (scope === 'done') return 'Done maintenance report';
  return 'Total maintenance report';
}

export async function GET(request: NextRequest) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier sign-in is required.' }, { status: 401 });
  }

  const dealerProfile = await getAccountProfile(session.user,{businessToolsFor:session});
  if (dealerProfile.accountType !== 'dealer' || dealerProfile.accountStatus !== 'active') {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier access is required.' }, { status: 403 });
  }

  const accessId = String(request.nextUrl.searchParams.get('accessId') ?? '').trim();
  if (!accessId) {
    return NextResponse.json({ ok: false, error: 'A tracked asset is required.' }, { status: 400 });
  }

  try {
    const scope = parseScope(request.nextUrl.searchParams.get('scope'));
    const filters = parseFilters(request, scope);
    if (scope === 'asset' && !filters.assetId) {
      return NextResponse.json({ ok: false, error: 'Choose an authorised asset for this report.' }, { status: 400 });
    }
    const format = parseFormat(request.nextUrl.searchParams.get('format'));
    const { ownerUserId, data } = await listDealerMaintenanceReportData({
      dealerUserId: session.user.id,
      accessId,
      filters,
    });
    const [ownerProfile, rawLogoUrl] = await Promise.all([
      getAccountProfile({ id: ownerUserId }),
      getAssetRegisterReportLogoUrl(ownerUserId, undefined, filters.assetId),
    ]);
    const logoUrl = await resolveReportLogoUrlForHtml(rawLogoUrl, request.url);
    const selectedAsset = findSelectedAsset(data.assets, filters);
    if (filters.assetId && !selectedAsset) {
      return NextResponse.json({ ok: false, error: 'This asset is not authorised for dealer or supplier reports.' }, { status: 403 });
    }

    const ownerDetails = buildAssetMaintenanceOwnerDetails(ownerProfile, {
      name: ownerProfile.businessName || ownerProfile.displayName || ownerProfile.name,
      email: ownerProfile.email,
    });
    const scopeLabel = reportScopeLabel(scope, selectedAsset);
    const assetLabel = selectedAsset ? selectedAsset.title : 'All authorised assets';
    const options = {
      title: 'Asset Maintenance Report',
      subtitle: 'atASSET asset register',
      generatedAt: formatGeneratedDate(),
      ownerEmail: ownerDetails.businessEmail,
      ownerDetails,
      logoUrl,
      reportScopeLabel: scopeLabel,
      assetLabel,
      selectedAsset,
      summary: data.summary,
      records: data.records,
      xlsxUrl: buildFormatUrl(request, 'xlsx'),
    };
    const filename = `${slugify(`${scopeLabel}-${assetLabel}`)}.${format === 'xlsx' ? 'xlsx' : 'html'}`;

    const countReport = async () => {
      if (request.method === 'HEAD') return;
      const {recordBusinessReport} = await import('../../../../../lib/business-credits');
      await recordBusinessReport(session.user.id,'Generated a maintenance report');
    };

    if (format === 'xlsx') {
      const buffer = createXlsxWorkbook(buildAssetMaintenanceWorkbook(options));
      await countReport();
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${formatForHeader(filename)}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const html = buildAssetMaintenanceReportHtml(options);
    await countReport();
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `inline; filename="${formatForHeader(filename)}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Your monthly Business credits have been used.') return NextResponse.json({error:error.message,code:'BUSINESS_CREDIT_LIMIT'},{status:402});
    if (error instanceof Error && error.message === 'MAINTENANCE_REPORT_FORBIDDEN') {
      return NextResponse.json({ ok: false, error: 'Maintenance Reports permission is required for every included asset.' }, { status: 403 });
    }
    console.error('Dealer Asset Maintenance report failed.', error);
    return NextResponse.json({ ok: false, error: 'The Asset Maintenance report could not be generated.' }, { status: 500 });
  }
}

// Tracker exports may span customers. Use the viewer's business as the issuer,
// and recheck permission for every selected asset, including filtered downloads.
export async function POST(request:NextRequest) {
  const session=await getServerSession({allowBusinessWorkspace:true,allowDealerApp:true});
  if(!session?.user?.id) return NextResponse.json({error:'Sign in to download maintenance.'},{status:401});
  const profile=await getAccountProfile(session.user,{businessToolsFor:session});
  if(profile.accountType!=='dealer' || profile.accountStatus!=='active' ||
    (isDealerAppSession(session) && !dealerRoleCan(session.dealerApp.role,'maintenance')))
    return NextResponse.json({error:'Maintenance access is required.'},{status:403});
  const form=await request.formData().catch(()=>null);
  const assets=selectionIds(form?.get('assets')??null);
  const ids=selectionIds(form?.get('records')??null);
  const params=request.nextUrl.searchParams;
  const assetId=params.get('assetId');
  if(!assets || (form?.has('records') && !ids) || (assetId && (assets.size!==1 || !assets.has(assetId))))
    return NextResponse.json({error:'Choose the report assets again.'},{status:400});
  const year=Number(params.get('year'))||null;
  const month=Number(params.get('month'))||null;
  if ((year && (!Number.isInteger(year)||year<2000||year>2200)) ||
    (month && (!year || !Number.isInteger(month)||month<1||month>12)))
    return NextResponse.json({error:'Choose a valid period.'},{status:400});
  try {
    const status=parseStatus(params.get('scope')) || 'all';
    const data=await workshopExport(session.user,assets,status);
    if(!data) return NextResponse.json({error:'Report access changed. Refresh Maintenance.'},{status:403});
    const work=params.get('work');
    const filtered=filterMaintenanceWork(filterRecordsByPeriod(data.records,year,month),work);
    const records=ids ? exactRecords(filtered,ids) : filtered;
    if(!records) return NextResponse.json({error:'Refresh your maintenance records and retry.'},{status:409});
    const ownerDetails=buildAssetMaintenanceOwnerDetails(profile,session.user);
    const label=[ids?'Filtered results':status==='done'?'Completed maintenance':status==='upcoming'?'Upcoming maintenance':'All maintenance',
      work && ['service','repair','checkup'].includes(work) ? work+'s' : '',
      year && (month ? new Date(Date.UTC(year,month-1)).toLocaleString('en-ZA',{month:'long',year:'numeric',timeZone:'UTC'}) : String(year))
    ].filter(Boolean).join(' · ');
    const options={
      title:'Asset Maintenance Report',subtitle:'atASSET maintenance tracking',
      generatedAt:formatGeneratedDate(),ownerEmail:ownerDetails.businessEmail,ownerDetails,
      logoUrl:'',reportScopeLabel:label,assetLabel:data.assetLabel,selectedAsset:null,
      summary:calculateAssetMaintenanceSummary(records),records,xlsxUrl:'',hideValues:true,
    };
    const workbook=params.get('format')==='xlsx';
    const response=new NextResponse(workbook ? createXlsxWorkbook(buildAssetMaintenanceWorkbook(options))
      : buildAssetMaintenanceReportHtml(options),{headers:{
        'Content-Type':workbook?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/html; charset=utf-8',
        'Content-Disposition':workbook?'attachment; filename="maintenance.xlsx"':'inline; filename="maintenance.html"',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      }});
    return meteredReport(response,request,session.user.id,'Downloaded a maintenance report');
  } catch(error) {
    console.error('Workshop maintenance export failed',error);
    return NextResponse.json({error:'Unable to generate the report.'},{status:500});
  }
}
