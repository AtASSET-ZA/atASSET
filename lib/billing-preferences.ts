import type { PoolClient } from 'pg';
import { getDb } from './db';

let ready: Promise<void> | undefined;
export function ensureBillingPreferences(): Promise<void> {
  if (!ready) ready = (async () => {
    await getDb().query(`create table if not exists aim4price_billing_preferences (
      user_id text primary key references "user"(id) on delete cascade,
      receive_emails boolean not null default true,
      updated_at timestamptz not null default now()
    )`);
    await getDb().query(`alter table aim4price_billing_preferences add column if not exists use_business_email boolean not null default false`);
  })().catch(error => { ready = undefined; throw error; });
  return ready;
}
export async function getBillingEmailPreference(userId: string) {
  await ensureBillingPreferences();
  const result = await getDb().query(`select u.email as account_email, p.marketplace_email as business_email, b.use_business_email
    from "user" u left join account_profiles p on p.user_id=u.id
    left join aim4price_billing_preferences b on b.user_id=u.id where u.id=$1`, [userId]);
  const row = result.rows[0];
  const accountEmail = String(row?.account_email || '').trim();
  const businessEmail = String(row?.business_email || '').trim();
  const useBusinessEmail = row?.use_business_email === true;
  return { useBusinessEmail, accountEmail, businessEmail, billingEmail: useBusinessEmail && businessEmail ? businessEmail : accountEmail };
}
export async function saveBillingEmailPreference(userId: string, useBusinessEmail: boolean): Promise<void> {
  await ensureBillingPreferences();
  await writeBillingPreference(getDb(), userId, useBusinessEmail);
}

export async function writeBillingPreference(db: Pick<PoolClient, 'query'>, userId: string, useBusinessEmail: boolean) {
  await db.query(`insert into aim4price_billing_preferences(user_id,use_business_email) values($1,$2)
    on conflict(user_id) do update set use_business_email=$2,receive_emails=true,updated_at=now()`, [userId, useBusinessEmail]);
}

export function validBillingChoice(choice: unknown, email: unknown): choice is boolean {
  return choice === false || (choice === true && typeof email === 'string' && /^[^\s@]+@[^\s@]+$/.test(email.trim()));
}

export async function saveProfileWithBilling<T>(
  userId: string,
  useBusinessEmail: boolean,
  saveProfile: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await ensureBillingPreferences();
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    const result = await saveProfile(client);
    await writeBillingPreference(client, userId, useBusinessEmail);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
