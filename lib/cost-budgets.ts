import { budgetPosition } from './budget-tracking';
import { financialAssets, ensureFinancialHistory } from './financial-asset-history';
import { costCategory } from './cost-categories';
import type { WorkspaceWriteGuard } from './team-write-guard';
import {installAssetHistoryTriggers} from './asset-history-schema';
import { ensureCostBudgetHistory, readCostBudgetHistory } from './cost-budget-history';
import { getAssetRegisterItemById } from './asset-register-db';
import { getDb } from './db';
import { ensureMyInvoiceTables } from './my-invoices';

export type CostBudgetPeriod = 'monthly' | 'annual';
export type CostBudgetStatusName = 'on_track' | 'approaching' | 'reached' | 'over_budget';

export type CostBudgetProgress = {
  closedPeriod?: boolean;
  entries?: BudgetCostEntry[];
  byCategory?: CostBudgetProgress['members'];
  groupAssetIds?: string[];
  members?: {id: string; title: string; spent: number; hasEntries?: boolean}[];
  id: string;
  userId: string;
  assetId: string | null;
  assetTitle: string;
  period: CostBudgetPeriod;
  amount: number;
  registerId?: string | null;
  categories?: string[];
  includeVat: boolean;
  includeFuelSlipCosts: boolean;
  revision: number;
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  spent: number;
  remaining: number;
  overBy: number;
  percentUsed: number;
  status: CostBudgetStatusName;
  lastCostAtIso: string | null;
  createdAtIso: string;
  updatedAtIso: string;
};

export type CostBudgetInput = {
  groupAssetIds?: unknown;
  groupName?: unknown;
  assetId?: unknown;
  period?: unknown;
  amount?: unknown;
  registerId?: unknown;
  categories?: unknown;
  includeVat?: unknown;
  includeFuelSlipCosts?: unknown;
};

type CostBudgetRow = {
  window_start?: string;
  group_asset_ids: string[];
  group_name: string | null;
  members: CostBudgetProgress['members'];
  entries?: BudgetCostEntry[];
  category_totals: Record<string, number> | null;
  id: string;
  user_id: string;
  asset_register_item_id: string | null;
  asset_title: string | null;
  period: string;
  amount: string | number;
  register_id: string | null;
  register_name: string | null;
  categories: string[];
  include_vat: boolean;
  include_fuel_slip_costs: boolean;
  revision: string | number;
  spent: string | number | null;
  last_cost_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
};

type PeriodWindow = {
  key: string;
  label: string;
  start: string;
  end: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BUDGET_AMOUNT = 999_999_999_999.99;

let ensureCostBudgetTablesPromise: Promise<void> | null = null;

function asText(value: unknown): string {
  return String(value ?? '').trim();
}

function toIsoString(value: string | Date | null): string | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function asMoney(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value * 100) / 100;
  }

  let normalized = asText(value)
    .replace(/zar/gi, '')
    .replace(/rand/gi, '')
    .replace(/^r\s*/i, '')
    .replace(/\s+/g, '');
  if (!normalized) return null;

  const comma = normalized.lastIndexOf(',');
  const dot = normalized.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    normalized = comma > dot
      ? normalized.replace(/\./g, '').replace(',', '.')
      : normalized.replace(/,/g, '');
  } else if (comma >= 0) {
    const decimals = normalized.length - comma - 1;
    normalized = decimals > 0 && decimals <= 2
      ? normalized.replace(',', '.')
      : normalized.replace(/,/g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  const normalized = asText(value).toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function normalizePeriod(value: unknown): CostBudgetPeriod {
  const normalized = asText(value).toLowerCase();
  if (normalized === 'monthly' || normalized === 'annual') return normalized;
  throw new Error('COST_BUDGET_PERIOD_INVALID');
}

function normalizeBudgetId(value: unknown): string {
  const id = asText(value);
  if (!UUID_PATTERN.test(id)) throw new Error('COST_BUDGET_ID_INVALID');
  return id;
}

function normalizeCategories(input: CostBudgetInput) {
  const raw = input.categories ?? [];
  if (!Array.isArray(raw) || raw.some(value => !costCategory(value))) throw new Error('COST_BUDGET_CATEGORY_INVALID');
  const categories = Array.from(new Set<string>(raw)).sort();
  return categories;
}

function normalizeInput(input: CostBudgetInput) {
  const categories = normalizeCategories(input);
  const assetIdText = asText(input.assetId);
  const assetId = !assetIdText || assetIdText === 'all' ? null : assetIdText;
  if (assetId && !UUID_PATTERN.test(assetId)) throw new Error('COST_BUDGET_ASSET_INVALID');

  const registerId = asText(input.registerId) || null;
  if (registerId && (assetId || !UUID_PATTERN.test(registerId))) throw new Error('COST_BUDGET_ASSET_INVALID');
  const groupAssetIds = input.groupAssetIds ?? [];
  if (!Array.isArray(groupAssetIds) || !groupAssetIds.every(id => typeof id === 'string' && UUID_PATTERN.test(id))) throw new Error('COST_BUDGET_ASSET_INVALID');
  const members = [...new Set<string>(groupAssetIds.map(id => id.toLowerCase()))].sort();
  const groupName = asText(input.groupName);
  if (members.length && (members.length < 2 || assetId || registerId || !groupName || groupName.length > 100)) throw new Error('COST_BUDGET_ASSET_INVALID');
  const amount = asMoney(input.amount);
  if (amount === null || amount < 1 || amount > MAX_BUDGET_AMOUNT) {
    throw new Error('COST_BUDGET_AMOUNT_INVALID');
  }

  return {
    assetId,
    groupAssetIds: members, groupName: members.length ? groupName : null,
    categories, registerId,
    period: normalizePeriod(input.period),
    amount,
    includeVat: asBoolean(input.includeVat, true),
    includeFuelSlipCosts: asBoolean(input.includeFuelSlipCosts, true),
  };
}

function johannesburgDateParts(value = new Date()): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(value);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  return { year, month };
}

function dateOnly(year: number, month: number, day = 1): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function currentCostBudgetPeriodWindow(period: CostBudgetPeriod, value = new Date()): PeriodWindow {
  const { year, month } = johannesburgDateParts(value);

  if (period === 'annual') {
    return {
      key: String(year),
      label: String(year),
      start: dateOnly(year, 1),
      end: dateOnly(year + 1, 1),
    };
  }

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const label = new Intl.DateTimeFormat('en-ZA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date(`${dateOnly(year, month)}T12:00:00+02:00`));

  return {
    key: `${year}-${String(month).padStart(2, '0')}`,
    label,
    start: dateOnly(year, month),
    end: dateOnly(nextYear, nextMonth),
  };
}

async function ensureCostBudgetTablesOnce(): Promise<void> {
  await ensureMyInvoiceTables();
  const db = getDb();
  await db.query(`
    create table if not exists public.asset_cost_budgets (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      asset_register_item_id uuid references public.asset_register_items(id) on delete cascade,
      period text not null,
      amount numeric(14,2) not null,
      warning_percent smallint not null default 80,
      include_fuel_slip_costs boolean not null default true,
      revision integer not null default 1,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      constraint asset_cost_budgets_id_user_unique unique (id, user_id),
      constraint asset_cost_budgets_period_check check (period in ('monthly', 'annual')),
      constraint asset_cost_budgets_amount_check check (amount > 0),
      constraint asset_cost_budgets_warning_check check (warning_percent between 1 and 99),
      constraint asset_cost_budgets_revision_check check (revision > 0)
    )
  `);
  await ensureFinancialHistory(['asset_cost_budgets']);
  await db.query(`
    alter table public.asset_cost_budgets add column if not exists register_id uuid references public.asset_registers(id) on delete cascade;
    alter table public.asset_cost_budgets add column if not exists include_vat boolean not null default true;
    alter table public.asset_cost_budgets add column if not exists categories text[] not null default '{}';
    alter table public.asset_cost_budgets add column if not exists group_asset_ids uuid[] not null default '{}';
    alter table public.asset_cost_budgets add column if not exists group_name text;
    create unique index if not exists asset_cost_budgets_live_scopes_uidx on public.asset_cost_budgets
      (user_id, period, categories, coalesce(lower(group_name), '')) where asset_register_item_id is null and register_id is null and historical_asset_id is null;
    drop index if exists public.asset_cost_budgets_scoped_categories_uidx;
    drop index if exists public.asset_cost_budgets_all_categories_uidx;
    create unique index if not exists asset_cost_budgets_register_categories_uidx on public.asset_cost_budgets
      (user_id, register_id, period, categories) where register_id is not null;
    create unique index if not exists asset_cost_budgets_asset_categories_uidx on public.asset_cost_budgets
      (user_id, asset_register_item_id, period, categories) where asset_register_item_id is not null;
    drop index if exists public.asset_cost_budgets_all_assets_period_uidx;
    drop index if exists public.asset_cost_budgets_asset_period_uidx;
  `);
  await db.query(`
    create index if not exists asset_cost_budgets_user_idx
      on public.asset_cost_budgets (user_id, updated_at desc)
  `);
  await db.query(`
    create index if not exists asset_invoices_budget_lookup_idx
      on public.asset_invoices (user_id, asset_register_item_id, invoice_date)
  `);
  await ensureCostBudgetHistory();
}

export async function ensureCostBudgetTables(): Promise<void> {
  if (!ensureCostBudgetTablesPromise) {
    ensureCostBudgetTablesPromise = ensureCostBudgetTablesOnce().then(installAssetHistoryTriggers).catch((error) => {
      ensureCostBudgetTablesPromise = null;
      throw error;
    });
  }
  await ensureCostBudgetTablesPromise;
}

async function verifyBudgetAsset(userId: string, assetId: string | null, registerId: string | null): Promise<void> {
  if (registerId) {
    const register = await getDb().query('select 1 from public.asset_registers where id = $1 and user_id = $2', [registerId, userId]);
    if (!register.rowCount) throw new Error('COST_BUDGET_ASSET_NOT_FOUND');
  }
  if (!assetId) return;
  const asset = await getAssetRegisterItemById(userId, assetId);
  if (!asset) throw new Error('COST_BUDGET_ASSET_NOT_FOUND');
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '23505');
}

// One definition for both the group total and its individual entries.
// $2/$3 and $4/$5 are the monthly and annual date windows (end exclusive).
const BUDGET_INVOICE_AMOUNT = `case when budget.include_vat then invoice.total_inc_vat
  else coalesce(invoice.subtotal_ex_vat, invoice.total_inc_vat - coalesce(invoice.vat_amount, 0))
end`;
const invoiceCategory = `case when invoice.source = 'fuel_slip' then 'fuel' else coalesce(invoice.cost_category,'other') end`;
const invoiceWindow = `invoice.invoice_date >= case when budget.period = 'monthly' then $2::date else $4::date end
  and invoice.invoice_date < case when budget.period = 'monthly' then $3::date else $5::date end`;
function invoiceMatch(window: string) {
  return `invoice.user_id = budget.user_id
  and (coalesce(cardinality(budget.group_asset_ids), 0) = 0 or coalesce(invoice.asset_register_item_id,invoice.historical_asset_id) = any(budget.group_asset_ids))
  and (budget.register_id is null or exists (
    select 1 from ${financialAssets} member where member.id = coalesce(invoice.asset_register_item_id,invoice.historical_asset_id)
      and member.user_id = budget.user_id and member.register_id = budget.register_id
  ))
  and (cardinality(budget.categories) = 0 or
    (case when invoice.source = 'fuel_slip' then 'fuel' else coalesce(invoice.cost_category,'other') end) = any(budget.categories))
  and invoice.invoice_date is not null
  and (
    coalesce(budget.asset_register_item_id,budget.historical_asset_id) is null
    or coalesce(invoice.asset_register_item_id,invoice.historical_asset_id) = coalesce(budget.asset_register_item_id,budget.historical_asset_id)
  )
  and ${window}
  and (
    budget.include_fuel_slip_costs
    or coalesce(invoice.source, 'manual') <> 'fuel_slip'
  )
  and (
    invoice.created_by_dealer_user_id is null
    or invoice.owner_storage_status in ('owner', 'approved')
  )`;
}
const BUDGET_INVOICE_MATCH = invoiceMatch(invoiceWindow);

export type BudgetSuggestion = {
  assetId: string | null;
  amount: number;
  months: number;
  projected: boolean;
  history: { assetId: string; total: number; months: number }[];
};

// Use completed local calendar months. Quiet months count, but time before
// the first eligible cost does not. No recurring reserves enter this query.
export async function suggestCostBudgets(
  owner: string, ids: string[], shared: boolean, input: CostBudgetInput, now = new Date(),
): Promise<BudgetSuggestion[]> {
  if (!ids.length || ids.some(id => !UUID_PATTERN.test(id)) || ids.length !== new Set(ids).size) {
    throw new Error('COST_BUDGET_ASSET_INVALID');
  }
  const categories = normalizeCategories(input);
  const annual = normalizePeriod(input.period) === 'annual';
  const end = currentCostBudgetPeriodWindow('monthly', now).start;
  await ensureCostBudgetTables();
  await verifyGroupMembers(owner, ids);
  const { rows } = await getDb().query<{asset: string; months: number; total: number}>(`
    with budget as (
      select $1::text as user_id, $2::uuid[] as group_asset_ids, $3::text[] as categories,
        $4::boolean as include_vat, $5::boolean as include_fuel_slip_costs,
        null::uuid as register_id, null::uuid as asset_register_item_id, null::uuid as historical_asset_id
    )
    select coalesce(invoice.asset_register_item_id, invoice.historical_asset_id)::text as asset,
      least(12, (extract(year from $6::date) - extract(year from min(invoice.invoice_date))) * 12
        + extract(month from $6::date) - extract(month from min(invoice.invoice_date)))::int as months,
      coalesce(sum(${BUDGET_INVOICE_AMOUNT}) filter (
        where invoice.invoice_date >= $6::date - interval '12 months'), 0)::float8 as total
    from public.asset_invoices invoice cross join budget
    where ${invoiceMatch('invoice.invoice_date < $6::date')}
    group by 1`, [owner, ids, categories, input.includeVat !== false, input.includeFuelSlipCosts !== false, end]);

  const minimum = annual ? 3 : 1;
  const samples = rows.filter(row => row.months >= minimum && row.total > 0);
  // A fleet estimate must cover every member. A missing history is not zero spend.
  if (shared && samples.length !== ids.length) return [];
  const factor = annual ? 12 : 1;
  const estimates = samples.map(row => ({
    assetId: row.asset, months: row.months, cents: Math.round(row.total * 100) * factor / row.months,
    history: [{ assetId: row.asset, total: row.total, months: row.months }],
  }));
  const results = shared ? [{
    assetId: null,
    months: Math.min(...estimates.map(item => item.months)),
    cents: estimates.reduce((total, item) => total + item.cents, 0),
    history: estimates.flatMap(item => item.history),
  }] : estimates;
  return results.map(({ assetId, months, cents, history }) => ({
    assetId, months, history, amount: Math.round(cents) / 100, projected: annual && months < 12,
  })).filter(item => item.amount >= 1 && item.amount <= MAX_BUDGET_AMOUNT);
}

// Apply the same VAT, source, storage and category filters as the live budget.
// Removed members leave this period's scope, including their expenditure to date.
export async function membershipEstimate(owner:string, budget:CostBudgetProgress, selected:string[], now=new Date()) {
  const original = new Set(budget.groupAssetIds?.length ? budget.groupAssetIds : budget.assetId ? [budget.assetId] : []);
  const next = new Set(selected);
  const changed = [...new Set([...original,...next])].filter(id=>next.has(id)!==original.has(id));
  if (!original.size || !changed.length || !next.size || changed.some(id=>!UUID_PATTERN.test(id))) return null;
  const current = currentCostBudgetPeriodWindow(budget.period,now);
  const previous = currentCostBudgetPeriodWindow(budget.period,new Date(Date.parse(current.start)-86400000));
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const fraction = (Date.parse(current.end)-Date.parse(today)-86400000)/(Date.parse(current.end)-Date.parse(current.start));
  const {rows} = await getDb().query<{asset:string; past:number; spent:number}>(`
    with budget as (select b.user_id,b.categories,b.include_vat,b.include_fuel_slip_costs,
      null::uuid as asset_register_item_id,null::uuid as historical_asset_id,null::uuid as register_id,
      $3::uuid[] as group_asset_ids from public.asset_cost_budgets b where b.user_id=$1 and b.id=$2 and b.revision=$7)
    select coalesce(invoice.asset_register_item_id,invoice.historical_asset_id)::text as asset,
      sum(${BUDGET_INVOICE_AMOUNT}) filter(where invoice.invoice_date < $5::date)::float8 as past,
      coalesce(sum(${BUDGET_INVOICE_AMOUNT}) filter(where invoice.invoice_date >= $5::date),0)::float8 as spent
    from public.asset_invoices invoice cross join budget
    where ${invoiceMatch('invoice.invoice_date >= $4::date and invoice.invoice_date <= $6::date')}
    group by 1`,[owner,budget.id,changed,previous.start,current.start,today,budget.revision]);
  if (rows.length!==changed.length || rows.some(row=>!(row.past>0))) return null;
  const delta = rows.reduce((sum,row)=>sum+(next.has(row.asset)?1:-1)*(row.spent+row.past*fraction),0);
  const amount = Math.round((budget.amount+delta)*100)/100;
  return amount>=1 && amount<=999999999999.99 ? amount : null;
}

export type BudgetCostEntry = {
  id: string;
  date: string;
  category: string;
  supplier: string;
  invoiceNumber: string;
  asset: string; source: string; description: string;
  amount: number;
};

const ENTRY_PAGE_SIZE = 25;

export async function listBudgetCostEntries(
  userId: string, budgetId: string, assetId: string, page: number, allowedAssetIds: readonly string[] | null, category = '',
) {
  if (!UUID_PATTERN.test(budgetId) || (assetId !== 'all' && !UUID_PATTERN.test(assetId))) return null;
  await ensureCostBudgetTables();
  const now = new Date();
  const monthly = currentCostBudgetPeriodWindow('monthly', now);
  const annual = currentCostBudgetPeriodWindow('annual', now);
  // Check the whole saved group in this query, even when only one member is requested.
  // A left join preserves the distinction between a hidden budget and an empty page.
  const result = await getDb().query<{
    period: CostBudgetPeriod; revision: number; id: string | null; date: string; category: string | null;
    supplier: string | null; invoice_number: string | null; amount: string; entry_count: number | null; asset: string; source: string; description: string;
  }>(`
    select budget.period, budget.revision, entry.*
    from public.asset_cost_budgets budget
    left join lateral (
      select count(*) over()::int as entry_count, invoice.id::text, to_char(invoice.invoice_date, 'YYYY-MM-DD') as date,
        case when invoice.source = 'fuel_slip' then 'fuel_slip' else invoice.cost_category end as category,
        asset.title as asset, invoice.notes as description, invoice.source, invoice.supplier_name as supplier, invoice.invoice_number, ${BUDGET_INVOICE_AMOUNT} as amount
      from public.asset_invoices invoice
      left join ${financialAssets} asset on asset.user_id = invoice.user_id
        and asset.id = coalesce(invoice.asset_register_item_id,invoice.historical_asset_id)
      where ${BUDGET_INVOICE_MATCH}
        and ($7::uuid is null or asset.id = $7::uuid)
        and ($11::text = '' or ${invoiceCategory} = $11)
      order by invoice.invoice_date desc, invoice.created_at desc, invoice.id desc
      limit $9 offset $10
    ) entry on true
    where budget.user_id = $1 and budget.id = $6::uuid
      and ($7::uuid is null or $7::uuid = any(budget.group_asset_ids)
        or $7::uuid = coalesce(budget.asset_register_item_id,budget.historical_asset_id))
      and ($8::uuid[] is null or case when cardinality(budget.group_asset_ids)>0
        then budget.group_asset_ids <@ $8::uuid[]
        else coalesce(budget.asset_register_item_id,budget.historical_asset_id) = any($8::uuid[]) end)
  `, [userId, monthly.start, monthly.end, annual.start, annual.end, budgetId, assetId === 'all' ? null : assetId,
    allowedAssetIds, ENTRY_PAGE_SIZE + 1, (page - 1) * ENTRY_PAGE_SIZE, category]);
  const first = result.rows[0];
  if (!first) return null;
  const entries: BudgetCostEntry[] = first.id ? result.rows.slice(0, ENTRY_PAGE_SIZE).map(row => ({
    id: row.id!,
    date: row.date,
    asset: asText(row.asset), source: asText(row.source), description: asText(row.description),
    category: row.category === 'fuel_slip' ? 'Fuel slips' : costCategory(row.category)?.label ?? 'Other',
    supplier: asText(row.supplier),
    invoiceNumber: asText(row.invoice_number),
    amount: Number(row.amount),
  })) : [];
  return {
    entries, total: first.entry_count ?? 0, pageSize: ENTRY_PAGE_SIZE, hasMore: result.rows.length > ENTRY_PAGE_SIZE,
    periodKey: first.period === 'annual' ? annual.key : monthly.key,
    revision: first.revision,
  };
}

export type BudgetDates = { year: number | null; month: number | null };

// Each period uses the last applicable revision. Never treat an unknown old group as an account budget.
const budgetWindows = `
  with versions as (
    select h.*, null::uuid as historical_asset_id, h.budget_id as id, h.valid_from as created_at, h.valid_from as updated_at,
      case when period = 'annual' then 'year' else 'month' end as unit
    from public.asset_cost_budget_history h
    where h.user_id = $1 and (h.valid_to is null or h.valid_to > h.valid_from)
      and ($3::int is null or h.period = 'monthly')
  ), windows as (
    select distinct on (v.id, v.period, d.start_at) v.*,
      d.start_at::date as window_start,
      (d.start_at + ('1 ' || v.unit)::interval)::date as window_end
    from versions v
    cross join lateral generate_series(
      date_trunc(v.unit, v.valid_from at time zone 'Africa/Johannesburg'),
      date_trunc(v.unit, least(v.valid_to - interval '1 microsecond', now()) at time zone 'Africa/Johannesburg'),
      ('1 ' || v.unit)::interval
    ) d(start_at)
    where ($2::int is null or extract(year from d.start_at) = $2)
      and ($3::int is null or extract(month from d.start_at) = $3)
      and (v.valid_to is null or d.start_at < date_trunc(v.unit, now() at time zone 'Africa/Johannesburg'))
    order by v.id, v.period, d.start_at, v.revision desc
  )`;

export async function listCostBudgetsWithProgress(userId: string, options: { dates?: BudgetDates; details?: boolean } = {}): Promise<CostBudgetProgress[]> {
  await ensureCostBudgetTables();
  const now = new Date();
  const monthly = currentCostBudgetPeriodWindow('monthly', now);
  const annual = currentCostBudgetPeriodWindow('annual', now);
  const dates = options.dates;
  const result = await getDb().query<CostBudgetRow>(
    `
      ${dates ? budgetWindows : ''}
      select
        ${dates ? 'budget.window_start::text,' : ''}
        budget.id::text,
        budget.user_id,
        coalesce(budget.asset_register_item_id,budget.historical_asset_id)::text as asset_register_item_id,
        coalesce(nullif(trim(asset.title), ''), 'Saved asset') as asset_title,
        budget.period,
        budget.amount,
        budget.group_name, budget.group_asset_ids,
        (select jsonb_agg(jsonb_build_object('id', member.id, 'title', member.title,
            'hasEntries', coalesce(spend.by_asset ? member.id::text, false),
            'spent', coalesce((spend.by_asset ->> member.id::text)::numeric, 0)) order by member.title, member.id)
          from ${financialAssets} member where member.user_id = budget.user_id and member.id = any(budget.group_asset_ids)) as members,
        budget.include_vat, budget.include_fuel_slip_costs, budget.categories, budget.register_id, register.business_name as register_name,
        budget.revision,
        ${options.details ? 'spend.entries,' : ''}
        spend.category_totals, coalesce(spend.spent, 0) as spent,
        spend.last_cost_at,
        budget.created_at,
        budget.updated_at
      from ${dates ? 'windows' : 'public.asset_cost_budgets'} budget
      left join public.asset_registers register on register.id = budget.register_id and register.user_id = budget.user_id
      left join ${financialAssets} asset
        on asset.id = coalesce(budget.asset_register_item_id,budget.historical_asset_id)
       and asset.user_id = budget.user_id
      left join lateral (
        with entries as (
          select coalesce(invoice.asset_register_item_id,invoice.historical_asset_id) as asset_id,
            ${options.details ? `invoice.id,invoice.invoice_date,invoice.invoice_number,invoice.supplier_name,
              invoice.source,invoice.notes,` : ''}
            ${invoiceCategory} as category, ${BUDGET_INVOICE_AMOUNT} as amount,
            coalesce(invoice.updated_at,invoice.created_at) as changed
          from public.asset_invoices invoice
          where ${dates ? invoiceMatch('invoice.invoice_date >= budget.window_start and invoice.invoice_date < budget.window_end') : BUDGET_INVOICE_MATCH}
        )
        select sum(amount) as spent, max(changed) as last_cost_at,
          ${options.details ? `(select jsonb_agg(jsonb_build_object(
            'id',e.id,'asset',coalesce(a.title,''),'date',to_char(e.invoice_date,'YYYY-MM-DD'),
            'invoiceNumber',coalesce(e.invoice_number,''),'supplier',coalesce(e.supplier_name,''),
            'source',coalesce(e.source,'manual'),'description',coalesce(e.notes,''),
            'category',e.category,'amount',e.amount) order by e.invoice_date desc,e.id)
            from entries e left join ${financialAssets} a on a.user_id=budget.user_id and a.id=e.asset_id) as entries,` : ''}
          (select jsonb_object_agg(lines.asset_id, lines.spent)
            from (select asset_id,sum(amount) as spent from entries where asset_id is not null group by asset_id) lines) as by_asset,
          (select jsonb_object_agg(category,total)
            from (select category,sum(amount) as total from entries group by category) totals) as category_totals
        from entries
      ) spend on true
      where budget.user_id = $1
        ${dates ? 'and (budget.group_asset_ids is not null or coalesce(budget.asset_register_item_id,budget.historical_asset_id) is not null or budget.register_id is not null)' : ''}
      order by
        ${dates ? 'budget.window_start desc,' : ''}
        case when coalesce(budget.asset_register_item_id,budget.historical_asset_id) is null then 0 else 1 end,
        lower(coalesce(asset.title, '')),
        budget.period,
        budget.created_at
    `,
    dates ? [userId, dates.year, dates.month] : [userId, monthly.start, monthly.end, annual.start, annual.end],
  );

  const budgets = result.rows.map((row) => {
    const period: CostBudgetPeriod = row.period === 'annual' ? 'annual' : 'monthly';
    const current = period === 'annual' ? annual : monthly;
    const window = row.window_start ? currentCostBudgetPeriodWindow(period, new Date(row.window_start + 'T12:00:00Z')) : current;
    const amount = Math.max(0, Number(row.amount) || 0);
    const spent = Math.round((Number(row.spent) || 0) * 100) / 100;
    const remaining = Math.max(0, Math.round((amount - spent) * 100) / 100);
    const overBy = Math.max(0, Math.round((spent - amount) * 100) / 100);
    const percentUsed = amount > 0 ? spent * 100 / amount : 0;
    const status: CostBudgetStatusName = budgetPosition({amount, spent}).status;

    return {
      id: row.id,
      userId: row.user_id,
      assetId: row.asset_register_item_id,
      assetTitle: row.group_name || (row.asset_register_item_id ? asText(row.asset_title) || 'Saved asset' : row.register_name || 'All saved assets'),
      groupAssetIds: row.group_asset_ids, members: row.members ?? [],
      entries: row.entries?.map(e=>({...e,category:costCategory(e.category)?.label ?? 'Other'})),
      byCategory: Object.entries(row.category_totals ?? {}).map(([id, spent]) => ({
        id, title: costCategory(id)?.label ?? 'Other', spent, hasEntries:true,
      })).sort((a,b) => b.spent - a.spent || a.title.localeCompare(b.title)),
      period,
      amount,
      registerId: row.register_id, categories: row.categories,
      includeVat: row.include_vat,
      includeFuelSlipCosts: Boolean(row.include_fuel_slip_costs),
      revision: Math.max(1, Number(row.revision) || 1),
      closedPeriod: window.key !== current.key,
      periodKey: window.key,
      periodLabel: window.label,
      periodStart: window.start,
      periodEnd: window.end,
      spent,
      remaining,
      overBy,
      percentUsed,
      status,
      lastCostAtIso: toIsoString(row.last_cost_at),
      createdAtIso: toIsoString(row.created_at) || new Date(0).toISOString(),
      updatedAtIso: toIsoString(row.updated_at) || new Date(0).toISOString(),
    } satisfies CostBudgetProgress;
  });

  return budgets;
}

async function budgetWrite(sql: string, values: unknown[], guard?: WorkspaceWriteGuard, actorId?: string) {
  if (actorId && !guard) {
    const {saveBusinessResult} = await import('./business-credits');
    return saveBusinessResult(actorId, 'Saved a cost budget', writer => writer.query<{id:string}>(sql,values),
      saved => saved.rows.length ? 'budget:' + crypto.randomUUID() : null);
  }
  if (!guard?.before && !guard?.after) return getDb().query<{id:string}>(sql, values);
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    await guard.before?.(client);
    const result = await client.query<{id:string}>(sql, values);
    if (!result.rows[0]?.id) throw new Error('COST_BUDGET_NOT_FOUND');
    await guard.after?.(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function verifyGroupMembers(userId: string, ids: string[]) {
  if (!ids.length) return;
  const members = await getDb().query('select id from public.asset_register_items where user_id = $1 and id = any($2::uuid[])', [userId, ids]);
  if (members.rowCount !== ids.length) throw new Error('COST_BUDGET_ASSET_NOT_FOUND');
}

export async function createCostBudget(userId: string, input: CostBudgetInput, guard?: WorkspaceWriteGuard): Promise<CostBudgetProgress> {
  const budget = normalizeInput(input);
  if (!budget.assetId && !budget.groupAssetIds.length) throw new Error('COST_BUDGET_ASSET_INVALID');
  await ensureCostBudgetTables();
  await verifyBudgetAsset(userId, budget.assetId, budget.registerId);
  await verifyGroupMembers(userId, budget.groupAssetIds);

  try {
    const result = await budgetWrite(
      `
        insert into public.asset_cost_budgets (
          user_id,
          asset_register_item_id,
          period,
          amount,
          include_fuel_slip_costs, categories, register_id, include_vat, group_asset_ids, group_name,
          revision,
          created_at,
          updated_at
        ) values ($1, $2::uuid, $3, $4, $5, $6::text[], $7::uuid, $8, $9::uuid[], $10, 1, now(), now())
        returning id::text
      `,
      [userId, budget.assetId, budget.period, budget.amount, budget.includeFuelSlipCosts, budget.categories, budget.registerId, budget.includeVat, budget.groupAssetIds, budget.groupName],
      guard, userId,
    );
    const id = result.rows[0]?.id;
    const created = (await listCostBudgetsWithProgress(userId)).find((entry) => entry.id === id);
    if (!created) throw new Error('COST_BUDGET_CREATE_FAILED');
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error('COST_BUDGET_DUPLICATE');
    throw error;
  }
}

export async function updateCostBudget(
  userId: string,
  budgetIdInput: unknown,
  input: CostBudgetInput,
  guard?: WorkspaceWriteGuard,
): Promise<CostBudgetProgress> {
  await ensureCostBudgetTables();
  const budgetId = normalizeBudgetId(budgetIdInput);
  const budget = normalizeInput(input);
  await verifyBudgetAsset(userId, budget.assetId, budget.registerId);
  await verifyGroupMembers(userId, budget.groupAssetIds);

  try {
    const result = await budgetWrite(
      `
        update public.asset_cost_budgets
        set
          asset_register_item_id = $3::uuid,
          period = $4,
          amount = $5,
          include_fuel_slip_costs = $6, categories = $7::text[], register_id = $8::uuid,
          group_asset_ids = $10::uuid[], group_name = $11,
          include_vat = coalesce($9::boolean, include_vat),
          revision = revision + 1,
          updated_at = now()
        where id = $1::uuid
          and user_id = $2
          and historical_asset_id is null
          and (cardinality($10::uuid[]) > 0 or $3::uuid=any(group_asset_ids) or (cardinality(group_asset_ids) = 0 and ($3::uuid is not null or
               (asset_register_item_id is null and register_id is not distinct from $8::uuid))))
        returning id::text
      `,
      [
        budgetId,
        userId,
        budget.assetId,
        budget.period,
        budget.amount,
        budget.includeFuelSlipCosts, budget.categories, budget.registerId,
        input.includeVat === undefined ? null : budget.includeVat, budget.groupAssetIds, budget.groupName,
      ],
      guard, userId,
    );
    if (!result.rows[0]?.id) throw new Error('COST_BUDGET_NOT_FOUND');
    const updated = (await listCostBudgetsWithProgress(userId)).find((entry) => entry.id === budgetId);
    if (!updated) throw new Error('COST_BUDGET_NOT_FOUND');
    return updated;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error('COST_BUDGET_DUPLICATE');
    throw error;
  }
}

export async function deleteCostBudget(userId: string, budgetIdInput: unknown, guard?: WorkspaceWriteGuard): Promise<boolean> {
  await ensureCostBudgetTables();
  const budgetId = normalizeBudgetId(budgetIdInput);
  const result = await budgetWrite(
    `
      delete from public.asset_cost_budgets
      where id = $1::uuid
        and user_id = $2
      returning id::text
    `,
    [budgetId, userId],
    guard,
  );
  return Boolean(result.rows[0]?.id);
}

export async function listCostBudgetHistory(userId: string) {
  await ensureCostBudgetTables();
  return readCostBudgetHistory(userId);
}
