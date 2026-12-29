import { NextResponse } from 'next/server';
import { currentAccountingOwner } from '../../../../lib/accounting-owner';
import { countAllocations } from '../../../../lib/accounting-allocations';
import { current } from '../../../../lib/accounting-connection';
import { cloudConfig, names, type Provider } from '../../../../lib/accounting-cloud';
import { connection } from '../../../../lib/sage-za-connection';
import { sageConfig } from '../../../../lib/sage-za-api';

export const dynamic = 'force-dynamic';
export async function GET() {
  const owner = await currentAccountingOwner();
  if (!owner) return new NextResponse(null,{status:403});
  const reply = (title:string) => NextResponse.json({title},{headers:{'Cache-Control':'private, no-store'}});
  if (await countAllocations(owner)) return reply('Review imported costs');
  const sage = sageConfig() ? await connection(owner) : null;
  let connected = !!sage;
  let reconnect = !!sage?.needs_reconnect;
  for (const provider of Object.keys(names) as Provider[]) {
    const config = cloudConfig(provider);
    if (!config) continue;
    const row = await current({owner,config});
    if (row) connected = true;
    if (row?.needs_reconnect) reconnect = true;
  }
  return reply(reconnect ? 'Reconnect accounting' : connected ? 'Import accounting costs' : 'Connect accounting');
}
