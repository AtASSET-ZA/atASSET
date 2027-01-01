import { ensureBillingSchema } from './billing';
import { getDb } from './db';
import { readEstimate } from './subscription-estimate';

// These choices belong to the verified account holder. Billing may be handled
// by somebody else. Never use the invoice recipient for service follow-up.
type RequestRow = {
  id: string;
  name: string;
  email: string;
  created_at: Date;
  code: string;
  plan_key: string;
  description: string;
};

type Audience = 'owner' | 'business';

export async function listSignupHelpRequests(audience: Audience) {
  await ensureBillingSchema();
  const { rows } = await getDb().query<RequestRow>(`
    SELECT u.id, u.name, u.email, j.created_at,
           j.quote->>$1::text AS code, j.quote->'plan'->>'key' AS plan_key,
           j.quote->'plan'->>'description' AS description
    FROM aim4price_billing_signup_jobs j JOIN "user" u ON u.id = j.user_id
    WHERE u."emailVerified" AND j.quote ? $1::text AND NOT (j.quote ? $2::text)
    ORDER BY j.created_at, j.user_id`, [audience + 'Estimate', audience + 'ContactedAt']);
  return rows.flatMap(row => {
    const estimate = readEstimate(row.code);
    if (estimate?.audience !== audience || estimate.offer !== row.plan_key || !estimate.services.length) return [];
    return [{ ...row, services: estimate.services }];
  });
}

// Record the follow-up without changing invoice status, a billing hold or the
// service choices. Repeated clicks cannot overwrite the original contact.
export async function markSignupContacted(audience: Audience, userId: string, adminId: string) {
  await ensureBillingSchema();
  await getDb().query(`
    UPDATE aim4price_billing_signup_jobs j
    SET quote = j.quote || jsonb_build_object($4::text, now(), $5::text, $2::text)
    FROM "user" u WHERE j.user_id = $1 AND u.id = j.user_id AND u."emailVerified"
      AND j.quote ? $3::text AND NOT (j.quote ? $4::text)`,
    [userId, adminId, audience + 'Estimate', audience + 'ContactedAt', audience + 'ContactedBy']);
}

export async function pendingOwnerInvoice(userId: string) {
  await ensureBillingSchema();
  const { rows } = await getDb().query<{
    pending_help: boolean;
    stage: 'issued' | 'review' | 'preparing';
  }>(`
    SELECT (j.quote ? 'ownerEstimate' AND NOT (j.quote ? 'ownerContactedAt')) AS pending_help,
      CASE WHEN i.status = 'issued' THEN 'issued'
           WHEN g.held OR c.held OR i.status = 'void'
                OR (j.processed_at IS NOT NULL AND i.id IS NULL) THEN 'review'
           ELSE 'preparing' END AS stage
    FROM aim4price_billing_signup_jobs j
    LEFT JOIN aim4price_billing_invoices i ON i.user_id = j.user_id AND i.generation_key = 'signup:' || j.user_id
    LEFT JOIN aim4price_billing_controls c ON c.user_id = j.user_id
    LEFT JOIN aim4price_global_billing g ON g.singleton
    WHERE j.user_id = $1 AND j.quote->>'manualInvoice' = 'true'`, [userId]);
  return rows.length ? { pendingHelp: rows[0].pending_help, stage: rows[0].stage } : null;
}
