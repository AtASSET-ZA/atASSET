import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getServerSession } from "../../../lib/auth-session";
import {
  businessBody,
  businessJson,
  requireBusinessOrigin,
} from "../../../lib/business-network-api";
import { getDb } from "../../../lib/db";
import {
  ensureAssetPins,
  ensureJobPins,
  setJobPin,
} from "../../../lib/scoped-pins";
import { hashScanPin } from "../../../lib/scan-pin";
import { ensureAssetMaintenanceTables } from "../../../lib/asset-maintenance";

export const dynamic = "force-dynamic";

async function handle(request: NextRequest) {
  const owner = (
    await getServerSession({ requireActive: true, allowBusiness: true })
  )?.user.id;
  if (!owner) return businessJson({ error: "Sign in first." }, 401);
  const id = request.nextUrl.searchParams.get("id");
  const kind = request.nextUrl.searchParams.get("kind");
  if (
    !id ||
    !/^[a-f0-9-]{36}$/i.test(id) ||
    !["job", "asset"].includes(kind || "")
  )
    return businessJson({ error: "Invalid selection." }, 400);
  const write = request.method === "POST";
  let client: import("pg").PoolClient | undefined;
  try {
    if (write) requireBusinessOrigin(request);
    const body = write ? await businessBody(request, 1024) : null;
    const share = kind === "job" && body?.action === "share";
    const pin = body ? body.pin : null;
    if (share && pin !== undefined)
      return businessJson({ error: "Share the PIN separately." }, 400);
    if (!share && pin !== null && (typeof pin !== "string" || !(kind === "job" ? /^\d{6}$/ : /^\d{4,8}$/).test(pin)))
      return businessJson({ error: kind === "job" ? "Enter 6 digits." : "Enter 4 to 8 digits." }, 400);
    if (kind === "job") {
      await ensureAssetMaintenanceTables();
      await ensureJobPins();
    } else await ensureAssetPins();
    client = await getDb().connect();
    await client.query("BEGIN");
    const result = await client.query(
      kind === "asset"
        ? `
      SELECT p.revision AS key FROM asset_register_items a LEFT JOIN asset_access_pins p
      ON p.asset_id=a.id AND p.owner_id=a.user_id WHERE a.id=$1 AND a.user_id=$2
      AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' FOR UPDATE OF a`
        : `
      SELECT p.link_key AS key, p.pin_hash IS NOT NULL AS active FROM asset_maintenance_records m
      LEFT JOIN maintenance_schedule_routes r ON r.record_id=m.id AND r.owner_id=m.user_id AND r.asset_id=m.asset_register_item_id
      LEFT JOIN maintenance_access_pins p ON p.record_id=r.record_id
      WHERE m.id=$1 AND m.user_id=$2 AND m.status='upcoming' AND m.maintenance_type IN ('service','checkup') FOR UPDATE OF m`,
      [id, owner],
    );
    if (!result.rows.length) {
      await client.query("ROLLBACK");
      return businessJson({ error: "This item is unavailable." }, 404);
    }
    let key = result.rows[0].key;
    let active = !!result.rows[0].active;
    if (write) {
      if (kind === "job") {
        // Older schedules can predate routing. Never opt them into email.
        if (share || pin !== null)
          await client.query(
            `INSERT INTO maintenance_schedule_routes(record_id,owner_id,asset_id,routing)
          SELECT id,user_id,asset_register_item_id,$3::jsonb FROM asset_maintenance_records
          WHERE id=$1 AND user_id=$2 AND status='upcoming' ON CONFLICT(record_id) DO NOTHING`,
            [
              id,
              owner,
              { manager: "team", dealerId: "", email: "off", address: "" },
            ],
          );
        if (share) {
          // Do not replace an existing PIN or invalidate earlier shares.
          await client.query(
            `INSERT INTO maintenance_access_pins(record_id,link_key)
             SELECT record_id,$3 FROM maintenance_schedule_routes
             WHERE record_id=$1 AND owner_id=$2
             ON CONFLICT(record_id) DO NOTHING`,
            [id, owner, randomUUID()],
          );
          const link = await client.query(
            `SELECT p.link_key, p.pin_hash IS NOT NULL AS active
             FROM maintenance_access_pins p JOIN maintenance_schedule_routes r USING(record_id)
             JOIN asset_maintenance_records m ON m.id=r.record_id AND m.asset_register_item_id=r.asset_id
             WHERE p.record_id=$1 AND r.owner_id=$2`, [id, owner],
          );
          if (!link.rows.length) throw Error("Schedule unavailable");
          key = link.rows[0].link_key;
          active = link.rows[0].active;
        } else {
          key = await setJobPin(client, owner, id, pin);
          active = !!key;
        }
      } else if (pin === null) {
        await client.query(
          "DELETE FROM asset_access_pins WHERE owner_id=$1 AND asset_id=$2",
          [owner, id],
        );
        key = null;
      } else {
        key = randomUUID();
        await client.query(
          `INSERT INTO asset_access_pins(owner_id,asset_id,pin_hash,revision) VALUES($1,$2,$3,$4)
          ON CONFLICT(owner_id,asset_id) DO UPDATE SET pin_hash=excluded.pin_hash,revision=excluded.revision`,
          [owner, id, await hashScanPin(pin), key],
        );
      }
    }
    await client.query("COMMIT");
    return businessJson({
      active: kind === "job" ? active : !!key,
      path: kind === "job" && key ? "/maintenance-reminder/job-" + key : null,
    });
  } catch {
    await client?.query("ROLLBACK");
    return businessJson({ error: "Could not access PIN settings." }, 400);
  } finally {
    client?.release();
  }
}
export const GET = handle;
export const POST = handle;
