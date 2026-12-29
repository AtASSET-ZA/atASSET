import { NextResponse } from 'next/server';
import { currentAccountingOwner } from '../../../../lib/accounting-owner';
import {sharedInbox, reviewSharedInvoice} from '../../../../lib/shared-invoice-review';
import {isTrustedRequestOrigin} from '../../../../lib/trusted-request-origin';
import { countAllocations, listAllocations } from '../../../../lib/accounting-allocations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const owner = await currentAccountingOwner();
  if (!owner) return NextResponse.json({ restricted: true }, { status: 403 });
  const countOnly = new URL(request.url).searchParams.get('count') === '1';
  try {
    const {count,files}=await sharedInbox(owner,countOnly);
    const data = countOnly ? { count: count+await countAllocations(owner) }
      : { rows: await listAllocations(owner), ...(files.length ? {files} : {}) };
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Cost approval lookup failed', error);
    return NextResponse.json({ error: 'Could not load imported costs.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if(!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin)) return new NextResponse(null,{status:403});
  const owner=await currentAccountingOwner();
  if(!owner) return new NextResponse(null,{status:403});
  const body=await request.json().catch(()=>null);
  if(typeof body?.reviewInvoice!=='string' || !await reviewSharedInvoice(owner,body.reviewInvoice))
    return NextResponse.json({error:'Refresh your invoice list.'},{status:409});
  return NextResponse.json({ok:true});
}
