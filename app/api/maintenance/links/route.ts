import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getAccountProfile } from '../../../../lib/account-profile';
import { ensureAssetMaintenanceTables, isAssetMaintenanceRecordId } from '../../../../lib/asset-maintenance';
import { listIssueNotesForAssets } from '../../../../lib/asset-issue-notes';
import { ensureMyInvoiceTables } from '../../../../lib/my-invoices';
import { changeCostLink, readLinks } from '../../../../lib/maintenance-links';
import { getDb } from '../../../../lib/db';

export const dynamic = 'force-dynamic';

async function ownerId() {
  const session = await getServerSession({requireActive:true});
  if (!session?.user?.id) return;
  const {id,name,email} = session.user;
  if ((await getAccountProfile({id,name,email})).accountType !== 'owner') return;
  await ensureAssetMaintenanceTables();
  await ensureMyInvoiceTables();
  return id;
}

const fail = (error:string,status:number) => NextResponse.json({error},{status});

export async function GET(request: NextRequest) {
  const owner = await ownerId();
  if (!owner) return fail('Owner access required.',403);
  const record = request.nextUrl.searchParams.get('record') || '';
  if (!isAssetMaintenanceRecordId(record)) return fail('Invalid record.',400);
  const links = await readLinks(getDb(),owner,record,request.nextUrl.searchParams.get('choose')==='1');
  if (!links) return fail('Record unavailable.',404);
  const report = links.problem && (await listIssueNotesForAssets([links.asset],{includeNoted:true}))
    .find(item => item.id === links.problem);
  return NextResponse.json({linked:links.linked, costs:links.costs,
    problem:report ? {id:report.id,note:report.note,photoUrls:report.photoUrls,resolved:Boolean(report.notedAtIso)} : null});
}

export async function POST(request: NextRequest) {
  const owner = await ownerId();
  if (!owner) return fail('Owner access required.',403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return fail('Expected JSON.',415);
  const body = await request.json().catch(()=>null);
  if (!body || !isAssetMaintenanceRecordId(body.record) ||
      ![body.previous,body.invoice].every(id=>id===null || (typeof id==='string' && isAssetMaintenanceRecordId(id))))
    return fail('Invalid cost or maintenance record.',400);
  if (!await changeCostLink(getDb(),owner,body.record,body.previous,body.invoice))
    return fail('This record or cost has changed. Reopen details and try again.',409);
  return NextResponse.json({ok:true});
}
