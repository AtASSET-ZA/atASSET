import { NextRequest, NextResponse } from 'next/server';
import { GET as getAuthorizedBudgets } from '../route';
import { budgetFilterLabel, filterTrackedBudgets, type TrackedBudget } from '../../../../../lib/budget-tracking';
import { buildBudgetReportHtml, buildBudgetWorkbook } from '../../../../../lib/budget-tracking-report';
import { createXlsxWorkbook } from '../../../../../lib/simple-xlsx';
import { renderReportHtmlToPdf } from '../../../../../lib/report-pdf';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  // Use the budget endpoint's owner, finance and asset-scope checks for every export.
  const response = await getAuthorizedBudgets(request);
  if (!response.ok) return response;
  const data = await response.json() as { budgets: TrackedBudget[]; assets?: Array<{id:string; title:string}> };
  const params = request.nextUrl.searchParams;
  const recurring = params.get('recurring');
  if (recurring !== null && recurring !== 'true' && recurring !== 'false') {
    return NextResponse.json({error:'Invalid recurring cost selection.'},{status:400});
  }
  const recurringOverride = recurring === null ? undefined : recurring === 'true';
  const format = params.get('format') || 'pdf';
  if (!['html','pdf','xlsx'].includes(format)) return NextResponse.json({ error: 'Unsupported report format.' }, { status: 400 });
  const budgetId = params.get('budgetId');
  const budgets = budgetId !== null
    ? data.budgets.filter(budget => budget.id === budgetId)
    : filterTrackedBudgets(data.budgets, params.get('q') || '', { asset: params.get('asset') || 'all', period: params.get('period') || 'all', status: params.get('status') || 'all' }, recurringOverride);
  const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
  if (!budgets.length) return NextResponse.json({ error: 'No matching budgets to export.' }, { status: 404, headers });
  const assetName = budgets.length === 1 ? budgets[0].assetTitle : '';
  const filename = assetName ? `${assetName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-budgets` : 'atASSET-budgets';
  const asset = params.get('asset') || 'all';
  const scope = asset === 'all' ? 'All assets' : data.assets?.find(a => a.id === asset)?.title || 'Selected asset';
  const selection = budgetId ? budgets[0].assetTitle + ' · ' + budgets[0].periodLabel
    : scope + ' · ' + budgetFilterLabel({asset, period: params.get('period') || 'all', status: params.get('status') || 'all',
        year: params.get('year') || undefined, month: params.get('month') || undefined}, params.get('q') || '');
  const filterLabel = selection + (recurringOverride === undefined ? '' : recurringOverride ? ' · Including reserves' : ' · Excluding reserves');
  const generated = new Date().toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
  try {
    if (params.get('format') === 'xlsx') {
      return new NextResponse(new Uint8Array(createXlsxWorkbook(buildBudgetWorkbook(budgets, generated, recurringOverride, filterLabel))), { headers: { ...headers, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${filename}.xlsx"` } });
    }
    const pdfParams = new URLSearchParams(params);
    pdfParams.set('format', 'pdf');
    const pdfUrl = format === 'html' ? `${request.nextUrl.pathname}?${pdfParams}` : undefined;
    const html = buildBudgetReportHtml(budgets, generated, recurringOverride, pdfUrl, filterLabel);
    if (format === 'html') return new NextResponse(html, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
    const pdf = await renderReportHtmlToPdf(html, { baseUrl: request.nextUrl.origin });
    return new NextResponse(new Uint8Array(pdf), { headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${filename}.pdf"` } });
  } catch {
    return NextResponse.json({ error: 'Unable to prepare the budget report.' }, { status: 500, headers });
  }
}
