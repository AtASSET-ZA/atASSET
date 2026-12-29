import { getDb } from './db';

export type FinanceLinkRole = 'directly_financed' | 'financed_acquisition' | 'collateral_only';
export type FinanceAgreementStatus = 'draft' | 'active' | 'settled' | 'refinanced' | 'cancelled';
export type FinanceAgreementScope = 'complete' | 'partial' | 'unknown';
type AgreementFrequency = CommitmentFrequency | 'weekly' | 'seasonal' | 'other';
export type CommitmentFrequency = 'monthly' | 'quarterly' | 'six_monthly' | 'annual';

export type FinanceAgreementAssetLink = {
  id: string;
  assetId: string;
  assetTitle: string;
  linkRole: FinanceLinkRole;
  originalAmountAllocation: number | null;
  settlementAllocation: number | null;
  allocationDate: string;
  allocationNote: string;
};

export type FinanceAgreementRecord = {
  id: string;
  agreementName: string;
  referenceNumber: string;
  financierName: string;
  agreementType: string;
  agreementStatus: FinanceAgreementStatus;
  agreementScope: FinanceAgreementScope;
  startDate: string;
  maturityDate: string;
  originalAmount: number | null;
  instalment: number | null;
  instalmentFrequency: AgreementFrequency | '';
  balloon: number | null;
  balloonDate: string;
  interestRate: number | null;
  outstandingBalance: number | null;
  latestBalanceDate: string;
  settlementAmount: number | null;
  settlementDate: string;
  sourceReference: string;
  securityDescription: string;
  financeNote: string;
  links: FinanceAgreementAssetLink[];
};

export type AccountingAttentionItem = {
  key: string;
  severity: 'information' | 'review' | 'attention';
  title: string;
  message: string;
  assetId?: string;
  assetTitle?: string;
  agreementId?: string;
};

export type AccountingReviewStatus = 'waiting_for_owner' | 'deferred' | 'reviewed' | 'resolved';

type AgreementRow = {
  id: string;
  agreement_name: string;
  agreement_reference: string | null;
  financier_name: string | null;
  agreement_type: string | null;
  agreement_status: FinanceAgreementStatus;
  agreement_scope: FinanceAgreementScope;
  start_date: string | null;
  maturity_date: string | null;
  original_amount: string | number | null;
  instalment_amount: string | number | null;
  instalment_frequency: AgreementFrequency | null;
  balloon_amount: string | number | null;
  balloon_date: string | null;
  interest_rate: string | number | null;
  source_reference: string | null;
  security_description: string | null;
  accountant_note: string | null;
  outstanding_balance: string | number | null;
  outstanding_balance_date: string | null;
  settlement_amount: string | number | null;
  settlement_valid_date: string | null;
};

type LinkRow = {
  id: string;
  finance_agreement_id: string;
  asset_register_item_id: string;
  asset_title: string;
  link_role: FinanceLinkRole;
  original_amount_allocation: string | number | null;
  settlement_allocation: string | number | null;
  allocation_date: string | null;
  allocation_note: string | null;
};

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function numberOrNull(value: unknown): number | null {
  if (value === null || typeof value === 'undefined' || text(value) === '') return null;
  const parsed = Number(String(value).replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
}

function dateText(value: unknown): string {
  return text(value).slice(0, 10);
}

export async function listFinanceAgreements(ownerUserId: string): Promise<FinanceAgreementRecord[]> {
  const [agreementResult, linkResult] = await Promise.all([
    getDb().query<AgreementRow>(
      `select a.id::text, a.agreement_name, a.agreement_reference, a.financier_name, a.agreement_type,
              a.agreement_status, a.agreement_scope, a.start_date::text, a.maturity_date::text,
              a.original_amount, a.instalment_amount, a.instalment_frequency, a.balloon_amount,
              a.balloon_date::text, a.interest_rate, a.source_reference, a.security_description,
              a.accountant_note, snapshot.outstanding_balance, snapshot.outstanding_balance_date::text,
              snapshot.settlement_amount, snapshot.settlement_valid_date::text
       from public.asset_finance_agreements a
       left join lateral (
         select s.outstanding_balance, s.outstanding_balance_date, s.settlement_amount, s.settlement_valid_date
         from public.asset_finance_agreement_snapshots s
         where s.owner_user_id = a.owner_user_id and s.finance_agreement_id = a.id
         order by s.created_at desc limit 1
       ) snapshot on true
       where a.owner_user_id = $1
       order by case a.agreement_status when 'active' then 0 when 'draft' then 1 else 2 end, a.updated_at desc`,
      [ownerUserId],
    ),
    getDb().query<LinkRow>(
      `select link.id::text, link.finance_agreement_id::text, link.asset_register_item_id::text,
              asset.title as asset_title, link.link_role, link.original_amount_allocation,
              link.settlement_allocation, link.allocation_date::text, link.allocation_note
       from public.asset_finance_agreement_assets link
       join public.asset_register_items asset on asset.id = link.asset_register_item_id and asset.user_id = link.owner_user_id
       where link.owner_user_id = $1
       order by asset.title asc`,
      [ownerUserId],
    ),
  ]);

  const links = new Map<string, FinanceAgreementAssetLink[]>();
  for (const row of linkResult.rows) {
    const list = links.get(row.finance_agreement_id) ?? [];
    list.push({
      id: row.id,
      assetId: row.asset_register_item_id,
      assetTitle: row.asset_title,
      linkRole: row.link_role,
      originalAmountAllocation: numberOrNull(row.original_amount_allocation),
      settlementAllocation: numberOrNull(row.settlement_allocation),
      allocationDate: dateText(row.allocation_date),
      allocationNote: text(row.allocation_note),
    });
    links.set(row.finance_agreement_id, list);
  }

  return agreementResult.rows.map((row) => ({
    id: row.id,
    agreementName: row.agreement_name,
    referenceNumber: text(row.agreement_reference),
    financierName: text(row.financier_name),
    agreementType: text(row.agreement_type),
    agreementStatus: row.agreement_status,
    agreementScope: row.agreement_scope,
    startDate: dateText(row.start_date),
    maturityDate: dateText(row.maturity_date),
    originalAmount: numberOrNull(row.original_amount),
    instalment: numberOrNull(row.instalment_amount),
    instalmentFrequency: row.instalment_frequency ?? '',
    balloon: numberOrNull(row.balloon_amount),
    balloonDate: dateText(row.balloon_date),
    interestRate: numberOrNull(row.interest_rate),
    outstandingBalance: numberOrNull(row.outstanding_balance),
    latestBalanceDate: dateText(row.outstanding_balance_date),
    settlementAmount: numberOrNull(row.settlement_amount),
    settlementDate: dateText(row.settlement_valid_date),
    sourceReference: text(row.source_reference),
    securityDescription: text(row.security_description),
    financeNote: text(row.accountant_note),
    links: links.get(row.id) ?? [],
  }));
}
