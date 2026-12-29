import { NextResponse } from 'next/server';
import { isTrustedRequestOrigin } from '../../../../lib/trusted-request-origin';
import { getDb } from '../../../../lib/db';
import { getOwnerAppAccess, ownerAppCan, ownerAppCanAccessAsset } from '../../../../lib/owner-app-access';
import { getDesktopScope } from '../../../../lib/desktop-workspace';
import { auditTeam, lockTeamPermission, requireTeamAsset } from '../../../../lib/team-access';
import { TeamAccessError } from '../../../../lib/team-access-policy';

export const runtime = 'nodejs';
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });

type Context = { params: { commitmentId: string } };

export function PATCH(request: Request, context: Context) {
  return changeSchedule(request, context, false);
}

export function DELETE(request: Request, context: Context) {
  return changeSchedule(request, context, true);
}

async function changeSchedule(request: Request, { params }: Context, remove: boolean) {
  const url = new URL(request.url);
  if (!isTrustedRequestOrigin(request.headers.get('origin'), url.origin)) return error('Reload the page before saving.', 403);
  const team = await getDesktopScope(url.searchParams.get('desktopMembershipId') || undefined);
  const access = team ? null : await getOwnerAppAccess();
  if (!team && (!access || !ownerAppCan(access, 'manage_finance'))) return error('Finance access is required.', 403);
  const ownerId = team?.grant.ownerId ?? access!.ownerUserId;
  const actorId = team?.actor.id ?? access?.ownerAppUserId ?? ownerId;
  const body = await request.json().catch(() => null);
  if (!body || !Number.isFinite(body.previousAmount) || typeof body.previousPaused !== 'boolean') {
    return error('Reopen the recurring cost and try again.', 400);
  }
  const payment = !remove && body.payment;
  if (payment && (typeof payment.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payment.date) ||
    !Number.isFinite(Date.parse(payment.date)) || new Date(payment.date).toISOString().slice(0,10) !== payment.date ||
    !['recorded','skipped','reserved','open'].includes(payment.state) || !['recorded','skipped','reserved','open'].includes(payment.previous))) {
    return error('Choose a valid scheduled payment.', 400);
  }
  if (!remove && !payment && (!Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 999999999999.99
    || Math.abs(body.amount * 100 - Math.round(body.amount * 100)) > 0.01
    || typeof body.paused !== 'boolean')) {
    return error('Enter a positive amount with up to two decimal places.', 400);
  }

  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    const permission = remove ? 'deleteCosts' : 'editCosts';
    const grant = team ? await lockTeamPermission(client, team, permission) : null;
    const args = [ownerId, params.commitmentId];
    const {rows: [current]} = await client.query(
      "select id, amount, status from public.asset_recurring_commitments where owner_user_id=$1 and id::text=$2 and status in ('active','paused') for update", args);
    if (!current) throw new TeamAccessError('Recurring cost unavailable.', 404);
    const {rows: links} = await client.query(
      'select asset_register_item_id::text as id from public.asset_recurring_commitment_assets where owner_user_id=$1 and recurring_commitment_id::text=$2 for update', args);
    if (!links.length) throw new TeamAccessError('Recurring cost unavailable.', 404);
    for (const link of links) {
      if (team && grant) await requireTeamAsset({...team, grant}, link.id, client);
      else if (!access || !ownerAppCanAccessAsset(access, link.id)) throw new TeamAccessError('Recurring cost unavailable.', 404);
    }
    if (Number(current.amount) !== body.previousAmount || (current.status === 'paused') !== body.previousPaused) {
      throw new TeamAccessError('This cost changed. Reopen it to see the latest amount.', 409);
    }
    if (payment) {
      // Only release the reservation. Never create, change or delete ledger entries.
      const result = await client.query(`
        update public.asset_recurring_commitments set budget_payment_states =
          case when $4::text = 'open' then budget_payment_states - $3::text
          else jsonb_set(budget_payment_states, array[$3::text], jsonb_build_object('state',$4::text,'clearedOn',(now() at time zone 'Africa/Johannesburg')::date)) end,
          updated_at=now(), updated_by_user_id=$5
        where owner_user_id=$1 and id::text=$2 and status='active'
          and coalesce(budget_payment_states -> $3::text ->> 'state','open')=$6
          and $3::text::date >= greatest(start_date,budget_tracking_from)
          and $3::text::date <= coalesce(end_date,'infinity'::date)
          and $3::text::date < date_trunc('year',now() at time zone 'Africa/Johannesburg') + interval '1 year'
          and not exists (select 1 from jsonb_array_elements(budget_pause_windows) w
            where $3::text >= w->>'start' and $3::text < w->>'end')
          and extract(day from $3::text::date) = least(extract(day from start_date),
            extract(day from date_trunc('month',$3::text::date) + interval '1 month - 1 day'))
          and mod((extract(year from $3::text::date)-extract(year from start_date))*12
            + extract(month from $3::text::date)-extract(month from start_date),
            case frequency when 'monthly' then 1 when 'quarterly' then 3 when 'six_monthly' then 6 else 12 end)=0
        returning id`, [...args,payment.date,payment.state,actorId,payment.previous]);
      if (!result.rows.length) throw new TeamAccessError('Payment changed. Check the updated schedule.', 409);
    } else if (remove && body.deleteSaved === true) {
      await client.query('delete from public.asset_recurring_commitment_assets where owner_user_id=$1 and recurring_commitment_id::text=$2', args);
      await client.query('delete from public.asset_recurring_commitments where owner_user_id=$1 and id::text=$2', args);
    } else {
      const status = remove ? 'cancelled' : body.paused ? 'paused' : 'active';
      if (current.status === 'paused' && status === 'active') {
        await client.query(`update public.asset_recurring_commitments set budget_pause_windows =
          budget_pause_windows || jsonb_build_object('start',coalesce(budget_paused_since,budget_tracking_from),
            'end',(now() at time zone 'Africa/Johannesburg')::date)
          where owner_user_id=$1 and id::text=$2`, args);
      }
      await client.query(`update public.asset_recurring_commitments set amount=$3, status=$4, updated_at=now(), updated_by_user_id=$5,
        budget_paused_since=case when $4='paused' then
          case when status='paused' then coalesce(budget_paused_since,budget_tracking_from)
          else (now() at time zone 'Africa/Johannesburg')::date end end
        where owner_user_id=$1 and id::text=$2`, [...args,remove ? current.amount : body.amount,status,actorId]);
      if (!remove && body.amount !== Number(current.amount) && Number(current.amount) > 0) {
        await client.query(`update public.asset_recurring_commitment_assets set annual_allocation=round(annual_allocation*$3::numeric/$4::numeric,2)
          where owner_user_id=$1 and recurring_commitment_id::text=$2 and annual_allocation is not null`, [...args,body.amount,current.amount]);
      }
    }
    if (team && grant) await auditTeam(client,team.actor,grant,permission,links.length === 1 ? links[0].id : null,{commitmentId:current.id});
    await client.query('COMMIT');
    return NextResponse.json({ok:true});
  } catch (cause) {
    await client.query('ROLLBACK');
    if (cause instanceof TeamAccessError) return error(cause.message, cause.status);
    return error('The recurring cost could not be saved.', 500);
  } finally { client.release(); }
}
