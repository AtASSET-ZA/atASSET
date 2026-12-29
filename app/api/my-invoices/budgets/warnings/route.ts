import { NextResponse } from 'next/server';
import { currentAccountingOwner } from '../../../../../lib/accounting-owner';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { warningPreferences } from '../../../../../lib/budget-alerts';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(){
  const owner=await currentAccountingOwner();
  if(!owner) return new NextResponse(null,{status:403});
  return NextResponse.json(await warningPreferences(owner),{headers});
}
export async function POST(request:Request){
  if(!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin)) return new NextResponse(null,{status:403});
  const owner=await currentAccountingOwner();
  if(!owner) return new NextResponse(null,{status:403});
  const data=await request.json().catch(()=>null);
  if(typeof data?.inbox!=='boolean'||typeof data?.email!=='boolean') return new NextResponse(null,{status:400});
  return NextResponse.json(await warningPreferences(owner,data),{headers});
}
