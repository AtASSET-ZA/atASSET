import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../../lib/db';
import { getServerSession, isAdminSupportSession, isDealerAppSession } from '../../../../lib/auth-session';
import { isAim4priceAdminEmail } from '../../../../lib/account-constants';
import { dealerRoleCan } from '../../../../lib/dealer-app-access';
import { parseActivity, periods, summarise } from '../../../../lib/advert-analytics';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const today = "(now() at time zone 'Africa/Johannesburg')::date";
let ready: Promise<void> | undefined;

function ensureDailyTotals() {
  return ready ??= getDb().query(`
    create table if not exists public.advert_daily_totals (
      seller text not null references public."user"(id) on delete cascade,
      day date not null,
      reference text not null,
      source text not null check (source in ('marketplace','showroom')),
      views bigint not null default 0,
      shares bigint not null default 0,
      whatsapp bigint not null default 0,
      primary key (seller,day,reference,source)
    )
  `).then(() => undefined).catch(error => { ready = undefined; throw error; });
}

export async function GET(request: NextRequest) {
  const session = await getServerSession({ allowBusinessWorkspace: true, allowDealerApp: true });
  if (!session?.user?.id || (isDealerAppSession(session) && !dealerRoleCan(session.dealerApp.role, 'showroom'))) {
    return new NextResponse(null, { status: 403, headers });
  }
  const period = request.nextUrl.searchParams.get('period') ?? '30';
  if (!periods.some(option => option.value === period)) return new NextResponse(null, {status: 400, headers});
  await ensureDailyTotals();
  const { rows } = await getDb().query(`
    select reference, source, ($2::int is not null and day <= ${today} - $2::int) as previous,
      sum(views) as views, sum(shares) as shares, sum(whatsapp) as whatsapp
    from public.advert_daily_totals
    where seller = $1 and ($2::int is null or day > ${today} - 2 * $2::int)
    group by 1,2,3
  `, [session.user.id, period === 'all' ? null : Number(period)]);
  return NextResponse.json(summarise(rows), {headers});
}

// Only aggregate counters are persisted. Suppress rapid repeats within this server process.
const recent = new Map<string, number>();
export async function POST(request: NextRequest) {
  if ((request.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin'
    || request.headers.get('content-type')?.split(';')[0] !== 'application/json'
    || Number(request.headers.get('content-length')) > 1024) return new NextResponse(null, {status: 400});
  const activity = parseActivity(await request.json().catch(() => null));
  if (!activity) return new NextResponse(null, {status: 400});
  const { id, source, metric } = activity;
  const session = await getServerSession({allowAdmin:true, allowDealerApp:true, allowOwnerApp:true, requireActive:false});
  const accepted = () => new NextResponse(null, {status: 202, headers});
  if (session && (isAdminSupportSession(session) || isAim4priceAdminEmail(session.user.email))) return accepted();
  const visitor = request.headers.get('x-advert-visit')?.slice(0, 64);
  if (visitor) {
    const key = [visitor, id, source, metric].join(':');
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now) return accepted();
    if (recent.size >= 10000) recent.delete(recent.keys().next().value!);
    const duration = metric === 'views' ? 30000 : 2000;
    recent.set(key, now + duration);
    setTimeout(() => { if (recent.get(key) === now + duration) recent.delete(key); }, duration).unref();
  }
  await ensureDailyTotals();
  const asset = id.startsWith('asset-');
  const liveSeller = asset
    ? `select user_id from asset_register_items where id=$1::uuid and marketplace_status='live'
        and coalesce(lifecycle_state,'active')='active'`
    : `select user_id from marketplace_listings l where id=$1::uuid and asset_register_item_id is null
        and lower(status)='live' and (specs_json->>'studioSourceAsset' is null or exists (
          select 1 from asset_register_items a where a.id::text=l.specs_json->>'studioSourceAsset'
          and a.user_id=l.user_id and coalesce(a.lifecycle_state,'active')='active'))`;
  await getDb().query(`
    insert into public.advert_daily_totals as totals (seller,day,reference,source,views,shares,whatsapp)
    select user_id, ${today}, $2, $3, $4, $5, $6 from (${liveSeller}) live
    where user_id is distinct from $7::text
    on conflict (seller,day,reference,source) do update set
      views=totals.views+excluded.views, shares=totals.shares+excluded.shares, whatsapp=totals.whatsapp+excluded.whatsapp
  `, [id.replace(/^asset-/, ''), id, source, Number(metric === 'views'), Number(metric === 'shares'),
      Number(metric === 'whatsapp'), session?.user?.id ?? null]);
  return accepted();
}
