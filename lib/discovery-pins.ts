import { getDb } from "./db";

let ready: Promise<void> | undefined;

export function ensureDiscoveryPins() {
  return ready ??= getDb().query(`
    do $pins$
    begin
      perform pg_advisory_xact_lock(hashtext('public.discovery_pins'));
      create table if not exists public.discovery_pins (
        user_id text not null references public."user"(id) on delete cascade,
        actor text not null,
        tab text not null check (tab in ('assets', 'adverts')),
        target_key text not null,
        pinned_at timestamptz not null default clock_timestamp(),
        primary key (user_id, actor, tab, target_key)
      );
    end $pins$;
  `).then(() => {}).catch((error) => {
    ready = undefined;
    throw error;
  });
}

export type PinChange = {
  userId: string;
  actor: string;
  id: string;
  pinned: boolean;
};

// Callers supply only static SQL from their normal visibility queries.
// Resolve the public row ID to the stable key inside the write.
export async function changeDiscoveryPin(
  change: PinChange, tab: "assets" | "adverts", visibleTargetSql: string,
) {
  await ensureDiscoveryPins();
  const result = await getDb().query(`
    with target as (${visibleTargetSql}), applied as (
    ${change.pinned ? `
      insert into public.discovery_pins (user_id, actor, tab, target_key)
      select $1, $2, $3, target_key from target
      on conflict (user_id, actor, tab, target_key) do nothing
    ` : `
      delete from public.discovery_pins
      where user_id = $1 and actor = $2 and tab = $3
        and target_key in (select target_key from target)
    `}
    ) select 1 from target
  `, [change.userId, change.actor, tab, change.id]);
  return result.rows.length > 0;
}
