import { NextResponse } from 'next/server';
import { currentAccountingOwner } from '../../../../lib/accounting-owner';
import { countAllocations, listAllocations } from '../../../../lib/accounting-allocations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const owner = await currentAccountingOwner();
  if (!owner) return NextResponse.json({ restricted: true }, { status: 403 });
  const countOnly = new URL(request.url).searchParams.get('count') === '1';
  try {
    const data = countOnly ? { count: await countAllocations(owner) } : { rows: await listAllocations(owner) };
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Cost approval lookup failed', error);
    return NextResponse.json({ error: 'Could not load imported costs.' }, { status: 500 });
  }
}
