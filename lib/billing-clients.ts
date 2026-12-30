import { isAim4priceAdminEmail } from "./account-constants";
import { ensureAccountProfileColumns } from "./account-profile";
import { getDb } from "./db";
export type BillingClient = {
  userId: string;
  name: string;
  email: string;
  accountType: string;
};

type DbBillingClient = {
  user_id: string;
  auth_name: string | null;
  email: string | null;
  display_name: string | null;
  account_type: string | null;
};

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function mapClient(row: DbBillingClient): BillingClient {
  const email = cleanText(row.email, 320);
  return {
    userId: cleanText(row.user_id, 200),
    name:
      cleanText(row.display_name, 240) ||
      cleanText(row.auth_name, 240) ||
      email ||
      "Unnamed account",
    email,
    accountType: cleanText(row.account_type, 80) || "owner",
  };
}

export async function listBillingClients(): Promise<BillingClient[]> {
  await ensureAccountProfileColumns();
  const db = getDb();
  const result = await db.query<DbBillingClient>(`
    select
      u.id as user_id,
      u.name as auth_name,
      u.email,
      ap.display_name,
      CASE WHEN ap.account_subtype IN ('equipment-middleman','middleman','machinery-middleman') THEN 'middleman' ELSE ap.account_type END AS account_type
    from "user" u
    left join public.account_profiles ap on ap.user_id = u.id
    order by lower(coalesce(ap.display_name, u.name, u.email, '')) asc
  `);

  return result.rows
    .filter((row) => !isAim4priceAdminEmail(row.email))
    .map(mapClient)
    .filter((client) => Boolean(client.userId));
}
