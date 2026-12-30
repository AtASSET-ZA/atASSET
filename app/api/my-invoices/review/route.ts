import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../../lib/db';
import { checkReviewPair, StaleReview } from '../../../../lib/ledger-page';
import { deleteMyInvoice, ensureMyInvoiceTables } from '../../../../lib/my-invoices';
import { resolveOwnerWorkspaceContext } from '../../../../lib/owner-workspace-access';
import { teamWriteGuard } from '../../../../lib/team-write-guard';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
  if (!resolved.ok) return resolved.response;
  const { context } = resolved;
  const error = (message: string, status: number) => NextResponse.json({ok:false,error:message},{status});
  if (context.team) return error('Only the owner can review pairs.',403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return error('Expected a JSON review.',400);
  const {ids, versions, action, removeId} = (await request.json().catch(() => null)) ?? {};
  if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1] ||
      !ids.every(id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id)) ||
      !Array.isArray(versions) || versions.length !== 2 ||
      !versions.every(v => typeof v === 'string' && Number.isFinite(Date.parse(v))) ||
      !(action === 'keep' || (action === 'remove' && ids.includes(removeId)))) {
    return error('Choose a valid pair and action.',400);
  }
  const owner = context.ownerUserId;
  try {
    await ensureMyInvoiceTables();
    if (action === 'remove') {
      const guard = teamWriteGuard(context,'deleteCosts',{invoiceId:removeId});
      const deleted = await deleteMyInvoice(owner,removeId,{
        ...guard, before:async client => {
          await guard.before?.(client);
          await checkReviewPair(client,owner,{ids,versions},false);
        },
      });
      if (!deleted) throw new StaleReview();
    } else {
      const client = await getDb().connect();
      try {
        await client.query('BEGIN');
        await checkReviewPair(client,owner,{ids,versions},true);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally { client.release(); }
    }
    return NextResponse.json({ok:true});
  } catch (e) {
    if (e instanceof StaleReview) return error('These costs have changed. Refresh the ledger before reviewing them again.',409);
    console.error('Cost pair review failed',e);
    return error('Unable to complete this review. Refresh and try again.',500);
  }
}
