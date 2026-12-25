import {countEvidence} from '../../../lib/disposal-report-db';
import { attachOpenAssetAlerts } from '../../../lib/asset-register-alerts';
import { disposalGroups } from '../../../lib/disposal-groups';
import { writeDisposalGroup } from '../../../lib/disposal-group-store';
import { getDb } from '../../../lib/db';
import { ensureAssetLifecycleSchema } from '../../../lib/asset-lifecycle';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../lib/asset-register-account-access';
import { disposalRegisterSummaries, disposedRegisterOptions, listDisposedRegister, transferredDisposals } from '../../../lib/disposed-register';
import { getOrCreatePrimaryAssetRegister } from '../../../lib/asset-registers';

export const dynamic = 'force-dynamic';
export async function GET(request:NextRequest) {
  const session = await getServerSession({allowBusinessWorkspace:true,requireActive:true});
  const access = session && await getAssetRegisterAccountAccess(session);
  if (!session || !access) return new Response(null,{status:403});
  if (request.nextUrl.searchParams.get('view') === 'registers') {
    if (access.accountType !== 'dealer') return new Response(null,{status:403});
    await getOrCreatePrimaryAssetRegister(session.user.id);
    return NextResponse.json({registers:(await disposedRegisterOptions(session.user.id)).filter(row=>row.count>0)}, {
      headers:{'Cache-Control':'private, no-store'},
    });
  }
  const registers = await disposalRegisterSummaries(session.user.id);
  const registerId = request.nextUrl.searchParams.get('registerId');
  const register = registerId ? registers.find(r=>r.id===registerId) : null;
  if (registerId && !register) {
    const owned = (await disposedRegisterOptions(session.user.id)).some(r=>r.id===registerId);
    if (!owned) return new Response(null,{status:404});
    return NextResponse.json({ok:true,items:[],transferred:[],groups:[],registers,register:null,emptyRegister:true});
  }
  const items = await attachOpenAssetAlerts(session.user.id, await listDisposedRegister(session.user.id,registerId));
  const transferred = await transferredDisposals(session.user.id, registerId);
  await countEvidence(session.user.id,[...items.map(item=>item.disposal),...transferred]);
  const groups = disposalGroups(session.user.id, [
    ...items.map(item => ({ id: item.id, disposal: item.disposal })),
    ...transferred.map(disposal => ({ id: disposal.eventId, disposal })),
  ]);
  return NextResponse.json({ok:true,items,transferred,groups,registers,register});
}

export async function PATCH(request: NextRequest) {
  const session = await getServerSession({ allowBusinessWorkspace: true, requireActive: true });
  if (!session || !await getAssetRegisterAccountAccess(session)) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.name !== 'string' || body.name.trim().length > 80 || !Array.isArray(body.members) || !body.members.length) {
    return NextResponse.json({ error: 'Choose assets and a group name of up to 80 characters.' }, { status: 400 });
  }
  const members = body.members;
  if (!members.every((entry: { id?: unknown; version?: unknown } | null) =>
    typeof entry?.id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(entry.id)
    && typeof entry.version === 'string' && /^\d+$/.test(entry.version))) {
    return NextResponse.json({ error: 'Invalid disposal selection.' }, { status: 400 });
  }
  await ensureAssetLifecycleSchema();
  const result = await getDb().query(`
    WITH requested AS (
      SELECT * FROM jsonb_to_recordset($2::jsonb) AS r(id uuid, version text)
    ), eligible AS MATERIALIZED (
      SELECT e.id FROM asset_lifecycle_events e JOIN requested r ON r.id=e.id
      WHERE e.owner_user_id=$1 AND e.event_type='disposed' AND e.xmin::text=r.version
        AND (e.transfer_status='claimed' OR EXISTS (
          SELECT 1 FROM asset_register_items a WHERE a.id=e.asset_register_item_id AND a.user_id=$1
            AND a.lifecycle_state IN ('disposed','transfer_pending')
            AND e.id=(SELECT latest.id FROM asset_lifecycle_events latest
              WHERE latest.owner_user_id=$1 AND latest.asset_register_item_id=a.id AND latest.event_type='disposed'
              ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1)
        ))
      ORDER BY e.id FOR UPDATE OF e
    )
    UPDATE asset_lifecycle_events e SET disposal_group_name=$3, disposal_group_details=NULL
    FROM eligible WHERE e.id=eligible.id AND (SELECT count(DISTINCT id) FROM eligible)=$4
  `, [session.user.id, JSON.stringify(members), body.name.trim() || null, members.length]);
  if (result.rowCount !== members.length) {
    return NextResponse.json({ error: 'The selection has changed. Refresh the register and try again.' }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

export async function PUT(request: NextRequest) {
  const session = await getServerSession({ allowBusinessWorkspace: true, requireActive: true });
  if (!session || !await getAssetRegisterAccountAccess(session)) return new Response(null, { status: 403 });
  const result = await writeDisposalGroup(session.user.id, await request.json().catch(() => null));
  return NextResponse.json(result.body, { status: result.status });
}
