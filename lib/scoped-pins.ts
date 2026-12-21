import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getDb } from "./db";
import { hashScanPin } from "./scan-pin";

// Keep credentials out of asset snapshots, history, routing and reminder payloads.
let assets: Promise<void> | undefined, jobs: Promise<void> | undefined;
export function ensureAssetPins() {
  return (assets ??= getDb()
    .query(
      `
    CREATE TABLE IF NOT EXISTS asset_access_pins (
      owner_id text NOT NULL, asset_id uuid NOT NULL REFERENCES asset_register_items(id) ON DELETE CASCADE,
      pin_hash text NOT NULL, revision uuid NOT NULL, PRIMARY KEY(owner_id,asset_id)
    );
    CREATE TABLE IF NOT EXISTS asset_pin_attempts (
      asset_id uuid PRIMARY KEY REFERENCES asset_register_items(id) ON DELETE CASCADE,
      started timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 1
    )`,
    )
    .then(() => {})
    .catch((e) => {
      assets = undefined;
      throw e;
    }));
}

export async function allowAssetAttempt(id: string) {
  const result = await getDb().query(
    `INSERT INTO asset_pin_attempts AS a(asset_id) VALUES($1)
    ON CONFLICT(asset_id) DO UPDATE SET
      attempts=CASE WHEN a.started<now()-interval '10 minutes' THEN 1 ELSE a.attempts+1 END,
      started=CASE WHEN a.started<now()-interval '10 minutes' THEN now() ELSE a.started END
    RETURNING attempts`,
    [id],
  );
  return result.rows[0].attempts <= 10;
}
export async function clearAssetAttempts(id: string) {
  await getDb().query("DELETE FROM asset_pin_attempts WHERE asset_id=$1", [id]);
}

// The route FK also removes the PIN on share revocation. A restored route
// or a new recurrence must never revive the old credential.
export function ensureJobPins() {
  return (jobs ??= getDb()
    .query(
      `
    CREATE TABLE IF NOT EXISTS maintenance_access_pins (
      record_id uuid PRIMARY KEY REFERENCES maintenance_schedule_routes(record_id) ON DELETE CASCADE,
      pin_hash text, link_key uuid UNIQUE NOT NULL
    );
    ALTER TABLE maintenance_access_pins ADD COLUMN IF NOT EXISTS email_pin text;
    -- A shared job can also use existing asset/general PINs or authorised login.
    ALTER TABLE maintenance_access_pins ALTER COLUMN pin_hash DROP NOT NULL;
    CREATE TABLE IF NOT EXISTS maintenance_pin_limits(owner_id text PRIMARY KEY,window_start timestamptz DEFAULT now(),attempts int DEFAULT 1);
    CREATE OR REPLACE FUNCTION expire_job_pin() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        DELETE FROM maintenance_access_pins WHERE record_id=OLD.id;
        RETURN NEW;
      END $$;
    CREATE OR REPLACE TRIGGER expire_job_pin AFTER UPDATE ON asset_maintenance_records
      FOR EACH ROW WHEN (NEW.status <> 'upcoming' OR NEW.asset_register_item_id IS DISTINCT FROM OLD.asset_register_item_id
        OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.maintenance_type IS DISTINCT FROM OLD.maintenance_type)
      EXECUTE FUNCTION expire_job_pin();
    CREATE OR REPLACE FUNCTION expire_routed_pin() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        DELETE FROM maintenance_access_pins WHERE record_id=OLD.record_id;
        RETURN NEW;
      END $$;
    CREATE OR REPLACE TRIGGER expire_routed_pin AFTER UPDATE ON maintenance_schedule_routes
      FOR EACH ROW WHEN (NEW.routing IS DISTINCT FROM OLD.routing OR NEW.member_id IS DISTINCT FROM OLD.member_id
        OR NEW.asset_id IS DISTINCT FROM OLD.asset_id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id)
      EXECUTE FUNCTION expire_routed_pin()
  `,
    )
    .then(() => {})
    .catch((e) => {
      jobs = undefined;
      throw e;
    }));
}

// The hash remains the only login verifier. Only new temporary PINs can be
// included in mail. Bind the encrypted copy to one version of one job.
function mailKey() {
  const secret = process.env.SCAN_COOKIE_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) throw Error("Missing PIN encryption configuration");
  return createHmac("sha256", secret).update("atasset/maintenance/email-pin/v1").digest();
}

function sealPin(id: string, key: string, pin: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", mailKey(), iv);
  cipher.setAAD(Buffer.from(id.toLowerCase() + ":" + key));
  return Buffer.concat([iv, cipher.update(pin), cipher.final(), cipher.getAuthTag()]).toString("base64");
}

export function openEmailPin(id: string, key: string, sealed: string) {
  const bytes = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv("aes-256-gcm", mailKey(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(id.toLowerCase() + ":" + key));
  cipher.setAuthTag(bytes.subarray(-16));
  const pin = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString();
  if (!/^\d{6}$/.test(pin)) throw Error("Invalid temporary PIN");
  return pin;
}

export async function setJobPin(
  db: PoolClient,
  owner: string,
  id: string,
  pin: unknown,
) {
  const result = await db.query(
    `SELECT m.id FROM asset_maintenance_records m
    JOIN maintenance_schedule_routes r ON r.record_id=m.id AND r.owner_id=m.user_id AND r.asset_id=m.asset_register_item_id
    WHERE m.id=$1 AND m.user_id=$2 AND m.status='upcoming' AND m.maintenance_type IN ('service','checkup')
    FOR UPDATE OF m,r`,
    [id, owner],
  );
  if (!result.rows.length) throw Error("This schedule is unavailable.");
  if (pin === null) {
    await db.query("DELETE FROM maintenance_access_pins WHERE record_id=$1", [
      id,
    ]);
    return null;
  }
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw Error("Use a six-digit temporary PIN.");
  const key = randomUUID();
  await db.query(
    `INSERT INTO maintenance_access_pins(record_id,pin_hash,link_key,email_pin) VALUES($1,$2,$3,$4)
    ON CONFLICT(record_id) DO UPDATE SET pin_hash=excluded.pin_hash,link_key=excluded.link_key,email_pin=excluded.email_pin`,
    [id, await hashScanPin(pin), key, sealPin(id, key, pin)],
  );
  return key;
}
