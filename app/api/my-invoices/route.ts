import { ownerLedgerPage } from '../../../lib/ledger-page';
import { checkCosts, columns, maxCosts, type Row } from '../../../lib/cost-sheet';
import { teamWriteGuard } from '../../../lib/team-write-guard';
import { projectTeamCostRecord } from '../../../lib/team-workspace-policy';
import { NextRequest, NextResponse } from 'next/server';
import {
  createMyInvoice, saveCostSheet,
  listMyInvoicesData,
  type MyInvoiceDraftInput,
  type MyInvoiceListFilters,
} from '../../../lib/my-invoices';
import {
  assertWorkspaceAssetAccess,
  filterCostLedgerForWorkspace,
  resolveOwnerWorkspaceContext,
} from '../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ErrorWithMessage = {
  message?: string;
};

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

function parseFilters(request: NextRequest): MyInvoiceListFilters {
  const searchParams = request.nextUrl.searchParams;
  const assetId = searchParams.get('assetId');

  return {
    assetId: assetId && assetId !== 'all' ? assetId : null,
    year: parseYear(searchParams.get('year')),
    month: parseMonth(searchParams.get('month')),
  };
}

function errorMessage(error: unknown): string {
  const message = typeof error === 'object' && error !== null ? (error as ErrorWithMessage).message : '';

  if (message === 'ASSET_NOT_FOUND') return 'The selected asset could not be found for this account.';
  if (message === 'INVOICE_DOCUMENT_NOT_FOUND') return 'The selected invoice/photo document could not be found for this asset.';
  if (message === 'INVOICE_CREATE_FAILED') return 'The cost record could not be saved. Please try again.';
  if (typeof message === 'string' && message.trim()) return message;

  return 'The My Cost Ledger request could not be completed.';
}

export async function GET(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
  if (!resolved.ok) return resolved.response;
  const { context } = resolved;

  try {
    if (!context.team && request.nextUrl.searchParams.has('page')) {
      const result = await ownerLedgerPage(context.ownerUserId,parseFilters(request),request.nextUrl.searchParams);
      return NextResponse.json({ok:true,canAttachCosts:true,...result});
    }
    const data = await filterCostLedgerForWorkspace(
      context,
      await listMyInvoicesData(context.ownerUserId, parseFilters(request), context.team ? null : request.nextUrl.searchParams.get('disposedAssetId')),
    );
    return NextResponse.json({ ok: true, canAttachCosts: !context.team, ...data });
  } catch (error) {
    console.error('atASSET My Cost Ledger GET failed.', error);
    return NextResponse.json({ ok: false, error: errorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
  if (!resolved.ok) return resolved.response;
  const { context } = resolved;

  let body: MyInvoiceDraftInput;

  try {
    body = (await request.json()) as MyInvoiceDraftInput;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid cost record payload.' }, { status: 400 });
  }

  try {
    if (body && typeof body === 'object' && 'bulk' in body) {
      const { bulk, requestId, confirmed } = body as { bulk: unknown; requestId?: string; confirmed?: boolean };
      const invalid = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });
      if (
        typeof requestId !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId) ||
        !Array.isArray(bulk) ||
        !bulk.length ||
        bulk.length > maxCosts
      )
        return invalid('Check the import size and try again.');
      if (
        bulk.some(
          (row) =>
            !row ||
            typeof row.assetId !== 'string' ||
            !row.assetId ||
            (row.invoiceDocumentId != null && (context.team || typeof row.invoiceDocumentId !== 'string')) ||
            columns.some((key) => row[key] != null && typeof row[key] !== 'string'),
        )
      )
        return invalid('Check the asset and fields on each row.');
      const data = await filterCostLedgerForWorkspace(context, await listMyInvoicesData(context.ownerUserId, {}));
      const checked = checkCosts(
        bulk.map((row: Row) => ({ ...row, excluded: false })),
        data.assets,
        data.invoices,
        new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' }),
      );
      if (checked.some((r) => Object.keys(r.errors).length || r.data.assetId !== bulk[r.i].assetId || r.data.usageMetric !== bulk[r.i].usageMetric))
        return invalid('An asset or cost changed. Reopen the sheet and check each row.');
      await saveCostSheet(
        context.ownerUserId,
        requestId,
        checked.map((r) => ({...r.data,invoiceDocumentId:bulk[r.i].invoiceDocumentId})),
        (assetId) => teamWriteGuard(context, 'addCosts', { assetId }),
        context.team ? context.actorName : null,
        confirmed !== true && checked.some((r) => r.warnings.length),
      );
      return NextResponse.json({ ok: true, count: checked.length });
    }
    if (context.team && (body.source === 'fuel_slip' || body.invoiceDocumentId)) return NextResponse.json({ok:false,error:'Create a manual cost record. Fuel entries and original documents use their own permissions.'},{status:403});
    await assertWorkspaceAssetAccess(context, body.assetId);
    const guard = teamWriteGuard(context,'addCosts',{assetId:String(body.assetId || '')});
    const result = await createMyInvoice(context.ownerUserId, body, {
      displayName: context.team ? context.actorName : null,
    }, {before:async client=>{await guard.before?.(client);},after:async client=>{await guard.after?.(client);}});
    const data = await filterCostLedgerForWorkspace(
      context,
      await listMyInvoicesData(context.ownerUserId, {}),
    );

    return NextResponse.json({
      ok: true,
      invoice: context.team && result.invoice ? projectTeamCostRecord(result.invoice, context.team.grant.permissions) : result.invoice,
      duplicateWarnings: context.team ? [] : result.duplicateWarnings,
      ...data,
    });
  } catch (error) {
    console.error('atASSET My Cost Ledger POST failed.', error);
    const message = errorMessage(error);
    const status = message.includes('asset') || message.includes('document') ? 404 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
