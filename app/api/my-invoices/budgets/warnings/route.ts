import { NextResponse } from 'next/server';
import { currentAccountingOwner } from '../../../../../lib/accounting-owner';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { budgetWarningPreferences, warningPreferences } from '../../../../../lib/budget-alerts';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function preferences(request:Request, write:boolean) {
  const owner=await currentAccountingOwner();
  if(!owner) return new NextResponse(null,{status:403});
  const ids=new URL(request.url).searchParams.getAll('budgetId');
  if(ids.length>1 || (ids.length===1 && !uuid.test(ids[0]))) return new NextResponse(null,{status:400});
  let settings: {inbox:boolean;email:boolean} | undefined;
  let inherit=false;
  if(write) {
    const data=await request.json().catch(()=>null);
    if(typeof data?.inbox!=='boolean' || typeof data?.email!=='boolean' ||
       (ids.length ? typeof data.inherit!=='boolean' : data.inherit!==undefined)) {
      return new NextResponse(null,{status:400});
    }
    settings={inbox:data.inbox,email:data.email};
    inherit=data.inherit===true;
  }
  const result=ids.length
    ? await budgetWarningPreferences(owner,ids[0],inherit ? null : settings)
    : await warningPreferences(owner,settings);
  return result ? NextResponse.json(result,{headers}) : new NextResponse(null,{status:404,headers});
}

export function GET(request:Request) {
  return preferences(request,false);
}
export function POST(request:Request) {
  if(!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin)) return new NextResponse(null,{status:403});
  return preferences(request,true);
}
