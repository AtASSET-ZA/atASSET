import { NextRequest, NextResponse } from 'next/server';
import { isAim4priceAdminEmail } from '../../../lib/account-constants';
import { getAnyServerSession } from '../../../lib/auth-session';
import { getDb } from '../../../lib/db';
import { parseDiscovery } from '../../../lib/discovery';
import { isTrustedRequestOrigin } from '../../../lib/trusted-request-origin';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
let ready: Promise<void> | undefined;

function ensureTotals() {
  return ready ??= getDb().query(`
    create table if not exists public.discovery_daily_totals (
      day date not null, source text not null, landing text not null, metric text not null,
      total bigint not null default 0, primary key (day, source, landing, metric)
    )
  `).then(() => undefined).catch(error => { ready = undefined; throw error; });
}

export async function POST(request: NextRequest) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin)
    || request.headers.get('sec-fetch-site') !== 'same-origin') return new Response(null, { status: 403 });
  const bytes = Number(request.headers.get('content-length'));
  if (!(bytes > 0 && bytes <= 512) || request.headers.get('content-type') !== 'application/json') {
    return new Response(null, { status: 400 });
  }
  const event = parseDiscovery(await request.json().catch(() => null));
  if (!event) return new Response(null, { status: 400 });
  await ensureTotals();
  await getDb().query(`
    insert into public.discovery_daily_totals (day, source, landing, metric, total)
    values ((now() at time zone 'Africa/Johannesburg')::date, $1, $2, $3, 1)
    on conflict (day, source, landing, metric) do update set total = discovery_daily_totals.total + 1
  `, [event.source, event.landing, event.metric]);
  return new Response(null, { status: 204, headers });
}

export async function GET() {
  const session = await getAnyServerSession();
  if (!session?.user?.id || !isAim4priceAdminEmail(session.user.email)) {
    return new Response(null, { status: 403, headers });
  }
  await ensureTotals();
  const { rows } = await getDb().query(`
    select day::text as date, source, landing, metric, total from public.discovery_daily_totals
    where day >= (now() at time zone 'Africa/Johannesburg')::date - 62
    order by day desc, source, landing, metric
  `);
  return NextResponse.json({ rows }, { headers });
}
