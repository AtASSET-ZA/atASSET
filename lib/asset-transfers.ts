import {stageWarranties, cleanStagedWarranties} from './transfer-warranties';
import {disposalHistory} from './disposal-history';
import {resolveAssetUsage} from './asset-usage';
import { withdrawAssetAdverts } from './marketplace-withdrawal';
import type {SaveDisposalDocuments} from './disposal-attachment-save';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getAccountProfile } from './account-profile';
import { isAssetRegisterAccountType } from './asset-register-account-access';
import { createAssetRegisterUpload, resolveAssetRegisterUploadBytes, listInternalAssetRegisterUploadIds } from './asset-register-uploads';
import {
  ensureAssetRegisterTables,
  getOrCreatePrimaryAssetRegister,
  getSelectedAssetRegister,
} from './asset-registers';
import { getAssetRegisterItemById, type AssetRegisterDocument, type AssetRegisterItem } from './asset-register-db';
import { isDatabaseSchemaReady } from './database-schema-readiness';
import { getDb } from './db';
import { ensurePartnerAccessTables } from './partner-access';

export type Aim4priceOutcomeInfluence = 'yes' | 'no' | 'unsure';
export type Aim4priceSaleInfluence = Aim4priceOutcomeInfluence;
export type AssetTransferStatus = 'pending' | 'claimed' | 'cancelled' | 'expired';
export type AssetTransferReason = 'sold' | 'traded_in';
export type AssetTransferRecipient = 'owner_or_dealer' | 'dealer';
export type AdminDisposedOutcome = AssetTransferReason | 'scrapped';

export type AssetTransferReceipt = {
  id: string;
  assetId: string;
  assetTitle: string;
  assetIdentifier: string;
  assetIdentifierLabel: 'Serial / VIN' | 'Asset ID';
  transferCode: string;
  expiresAtIso: string;
  transferReason: AssetTransferReason;
  recipientAccountType: AssetTransferRecipient;
};

export type OutgoingAssetTransfer = {
  registerName: string | null;
  id: string;
  assetId: string;
  assetTitle: string;
  assetIdentifier: string;
  assetIdentifierLabel: 'Serial / VIN' | 'Asset ID';
  codeHint: string;
  status: AssetTransferStatus;
  expiresAtIso: string;
  createdAtIso: string;
  claimedAtIso: string | null;
  transferReason: AssetTransferReason;
  recipientAccountType: AssetTransferRecipient;
};

export type ClaimedAssetTransfer = {
  assetId: string;
  assetTitle: string;
  registerId: string;
  registerName: string;
  registerIsPrimary: boolean;
};

export type AdminAssetAllocationResult = {
  assetId: string;
  assetTitle: string;
  buyerUserId: string;
  buyerRegisterId: string;
  outcome: AdminDisposedOutcome;
  restored: boolean;
};

type TransferOfferRow = {
  id: string;
  asset_register_item_id: string;
  seller_user_id: string;
  buyer_user_id: string | null;
  sale_event_id: string | null;
  asset_title: string;
  asset_identifier: string;
  asset_identifier_label: string;
  asset_identifier_normalized: string;
  code_hash: string;
  register_name?: string | null;
  code_hint: string;
  transfer_reason: string;
  recipient_account_type: string;
  transferable_upload_ids: unknown;
  status: string;
  expires_at: string;
  created_at: string;
  claimed_at: string | null;
};

type LockedAssetRow = {
  id: string;
  user_id: string;
  register_id: string | null;
  valuation_run_id: string | number | null;
  lifecycle_state: string | null;
  photos: unknown;
  documents: unknown;
  specs_json: unknown;
};

type ClaimRegisterRow = {
  id: string;
  business_name: string;
  is_primary: boolean;
};

const TRANSFER_VALID_DAYS = 30;
const MAX_FAILED_CLAIM_ATTEMPTS = 10;
const CLAIM_ATTEMPT_WINDOW_MINUTES = 15;
const DATABASE_RETRY_ATTEMPTS = 3;
const TRANSIENT_DATABASE_ERROR_CODES = new Set(['40P01', '40001']);
const SELLER_PRIVATE_ASSET_SPEC_KEYS = [
  'isFinanced', 'is_financed', 'financed',
  'financeStatus', 'finance_status', 'financedStatus', 'financed_status',
  'financeType', 'finance_type',
  'financeCurrentOutstandingExVat', 'finance_current_outstanding_ex_vat',
  'financierName', 'financier_name',
  'financeNote', 'finance_note',
  'financeBoughtWhen', 'finance_bought_when',
  'financeBoughtForExVat', 'finance_bought_for_ex_vat',
  'financeOriginalAmountExVat', 'finance_original_amount_ex_vat',
  'financeMonthlyPaymentExVat', 'finance_monthly_payment_ex_vat',
  'financeInterestRatePercent', 'finance_interest_rate_percent',
  'financeTermMonths', 'finance_term_months',
  'financeBalloonPaymentExVat', 'finance_balloon_payment_ex_vat',
  'financeSettlementDate', 'finance_settlement_date',
  'financeReferenceNumber', 'finance_reference_number',
  'isInsured', 'is_insured', 'insured',
  'insuranceStatus', 'insurance_status', 'insuredStatus', 'insured_status',
  'insuredValueExVat', 'insured_value_ex_vat',
  'insuranceValueExVat', 'insurance_value_ex_vat',
  'insuredValue', 'insured_value', 'insuranceValue', 'insurance_value',
  'insuranceInsurerName', 'insurance_insurer_name',
  'insurancePolicyNumber', 'insurance_policy_number',
  'insuranceRenewalDate', 'insurance_renewal_date',
  'insuranceNote', 'insurance_note', 'insuredNote', 'insured_note',
] as const;

let transferSchemaPromise: Promise<void> | null = null;

function postgresErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  return String((error as { code?: unknown }).code ?? '');
}

function isTransientDatabaseError(error: unknown): boolean {
  return TRANSIENT_DATABASE_ERROR_CODES.has(postgresErrorCode(error));
}

async function waitBeforeDatabaseRetry(attempt: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
}

function cleanText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeIdentifier(value: unknown): string {
  return cleanText(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizeTransferCode(value: unknown): string {
  return cleanText(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateTransferCode(): string {
  const compact = randomBytes(8).toString('hex').toUpperCase();
  return `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}`;
}

function hashTransferCode(offerId: string, code: string): string {
  return createHash('sha256')
    .update(`${offerId}:${normalizeTransferCode(code)}`, 'utf8')
    .digest('hex');
}

function transferCodeMatches(offerId: string, candidate: unknown, expectedHash: string): boolean {
  const candidateHash = Buffer.from(hashTransferCode(offerId, cleanText(candidate)), 'hex');
  const savedHash = Buffer.from(cleanText(expectedHash), 'hex');
  return candidateHash.length === savedHash.length && timingSafeEqual(candidateHash, savedHash);
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(cleanText).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function portableDocuments(value: unknown): AssetRegisterDocument[] {
  const source = (() => {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  return source.filter((entry): entry is AssetRegisterDocument => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const doc = entry as Record<string, unknown>;
    const category = cleanText(doc.category ?? doc.documentCategory).toLowerCase();
    const type = cleanText(doc.documentType ?? doc.type).toLowerCase().replaceAll('_','-');
    if (!cleanText(doc.url)) return false;
    if (category === 'warranty' && !type) return true;
    return ['warranty', 'other', ''].includes(category) && ['warranty-certificate','warranty'].includes(type);
  });
}

function portableAssetSpecs(value: unknown): Record<string, unknown> {
  const source = (() => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    if (typeof value !== 'string' || !value.trim()) return {};
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  })();
  const portable = { ...source };
  for (const key of SELLER_PRIVATE_ASSET_SPEC_KEYS) delete portable[key];
  for (const key of Object.keys(portable)) {
    if (/licen[cs]|insurance|finance|location|tracking|storage|gps|address|invoice|supplier|owner|purchase|document|attachment|budget|cost|private|note/i.test(key)) delete portable[key];
  }
  return portable;
}

function statusFromRow(row: TransferOfferRow): AssetTransferStatus {
  const saved = cleanText(row.status).toLowerCase();
  if (saved === 'claimed' || saved === 'cancelled') return saved;
  return new Date(row.expires_at).getTime() <= Date.now() ? 'expired' : 'pending';
}

function transferReasonFromRow(row: Pick<TransferOfferRow, 'transfer_reason'>): AssetTransferReason {
  return cleanText(row.transfer_reason).toLowerCase() === 'traded_in' ? 'traded_in' : 'sold';
}

function recipientFromRow(row: Pick<TransferOfferRow, 'recipient_account_type'>): AssetTransferRecipient {
  return cleanText(row.recipient_account_type).toLowerCase() === 'dealer' ? 'dealer' : 'owner_or_dealer';
}

function snapshotForTransfer(asset: AssetRegisterItem): Record<string, unknown> {
  return {
    id: asset.id,
    title: asset.title,
    kind: asset.kind,
    family: asset.equipmentFamilyLabel || asset.specsJson?.customAssetType || undefined,
    meter: resolveAssetUsage(asset),
    registerId: asset.registerId,
    value: asset.value,
    idealValueExVat: asset.aim4priceValueExVat,
    replacementPriceExVat: asset.replacementPriceExVat,
    brandName: asset.brandName,
    modelName: asset.modelName,
    yearModel: asset.yearModel,
    serialNumber: asset.serialNumber,
    isFinanced: asset.isFinanced,
    documents: portableDocuments(asset.documents),
    createdAtIso: asset.createdAtIso,
    updatedAtIso: asset.updatedAtIso,
  };
}

function chooseAssetIdentifier(asset: AssetRegisterItem) {
  const serialNumber = cleanText(asset.serialNumber);
  const publicAssetCode = cleanText(asset.publicAssetCode);
  const assetIdentifier = serialNumber || publicAssetCode;
  if (!assetIdentifier) throw new Error('ASSET_TRANSFER_IDENTIFIER_REQUIRED');
  return {
    assetIdentifier,
    assetIdentifierLabel: serialNumber ? 'Serial / VIN' as const : 'Asset ID' as const,
    assetIdentifierNormalized: normalizeIdentifier(assetIdentifier),
  };
}

async function ensureAssetTransferSchemaOnce(): Promise<void> {
  await ensureAssetRegisterTables();
  await ensurePartnerAccessTables();
  const db = getDb();
  const schemaReady = await isDatabaseSchemaReady(() => db.query(`
    with offer_schema as (
      select id, asset_register_item_id, seller_user_id, buyer_user_id,
             sale_event_id, asset_title, asset_identifier,
             asset_identifier_label, asset_identifier_normalized, code_hash,
             code_hint, transfer_reason, recipient_account_type,
             transferable_upload_ids, status, expires_at, created_at,
             updated_at, claimed_at, cancelled_at
      from public.asset_transfer_offers
      where false
    ), attempt_schema as (
      select id, claimant_user_id, identifier_fingerprint, was_successful,
             attempted_at
      from public.asset_transfer_claim_attempts
      where false
    ), lifecycle_schema as (
      select aim4price_sale_influence, aim4price_outcome_influence,
             original_owner_user_id, transfer_status, transfer_offer_id,
             transferred_to_user_id
      from public.asset_lifecycle_events
      where false
    )
    select 1
    from offer_schema
    cross join attempt_schema
    cross join lifecycle_schema
  `));
  if (schemaReady) return;

  await db.query(`create extension if not exists pgcrypto`);
  await db.query(`
    create table if not exists public.asset_transfer_offers (
      id uuid primary key,
      asset_register_item_id uuid not null references public.asset_register_items(id) on delete cascade,
      seller_user_id text not null,
      buyer_user_id text,
      sale_event_id uuid,
      asset_title text not null,
      asset_identifier text not null,
      asset_identifier_label text not null,
      asset_identifier_normalized text not null,
      code_hash text not null,
      code_hint text not null,
      transfer_reason text not null default 'sold',
      recipient_account_type text not null default 'owner_or_dealer',
      transferable_upload_ids jsonb not null default '[]'::jsonb,
      status text not null default 'pending',
      expires_at timestamptz not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      claimed_at timestamptz,
      cancelled_at timestamptz,
      check (status in ('pending', 'claimed', 'cancelled'))
    )
  `);
  await db.query(`
    alter table public.asset_transfer_offers
      add column if not exists transfer_reason text not null default 'sold',
      add column if not exists recipient_account_type text not null default 'owner_or_dealer'
  `);
  await db.query(`
    create unique index if not exists idx_asset_transfer_one_pending_per_asset
      on public.asset_transfer_offers(asset_register_item_id)
      where status = 'pending'
  `);
  await db.query(`create index if not exists idx_asset_transfer_seller_status on public.asset_transfer_offers(seller_user_id, status, created_at desc)`);
  await db.query(`create index if not exists idx_asset_transfer_identifier on public.asset_transfer_offers(asset_identifier_normalized, status, expires_at desc)`);
  await db.query(`
    create table if not exists public.asset_transfer_claim_attempts (
      id uuid primary key default gen_random_uuid(),
      claimant_user_id text not null,
      identifier_fingerprint text not null,
      was_successful boolean not null default false,
      attempted_at timestamptz not null default now()
    )
  `);
  await db.query(`create index if not exists idx_asset_transfer_claim_attempts_user_time on public.asset_transfer_claim_attempts(claimant_user_id, attempted_at desc)`);
  await db.query(`
    alter table public.asset_lifecycle_events
      add column if not exists aim4price_sale_influence text,
      add column if not exists aim4price_outcome_influence text,
      add column if not exists original_owner_user_id text,
      add column if not exists transfer_status text,
      add column if not exists transfer_offer_id uuid,
      add column if not exists transferred_to_user_id text
  `);
}

export async function ensureAssetTransferSchema(): Promise<void> {
  let lastError: unknown = new Error('ASSET_TRANSFER_SCHEMA_UNAVAILABLE');

  for (let attempt = 0; attempt < DATABASE_RETRY_ATTEMPTS; attempt += 1) {
    if (!transferSchemaPromise) {
      transferSchemaPromise = ensureAssetTransferSchemaOnce().catch((error) => {
        transferSchemaPromise = null;
        throw error;
      });
    }

    try {
      return await transferSchemaPromise;
    } catch (error) {
      lastError = error;
      if (!isTransientDatabaseError(error) || attempt === DATABASE_RETRY_ATTEMPTS - 1) {
        throw error;
      }
      await waitBeforeDatabaseRetry(attempt);
    }
  }

  throw lastError;
}

async function prepareTransfer(client: PoolClient, input: {
  asset: AssetRegisterItem;
  sellerUserId: string;
  actorUserId: string;
  transferReason: AssetTransferReason;
  aim4priceSaleInfluence: Aim4priceSaleInfluence | null;
}): Promise<AssetTransferReceipt> {
  const identifier = chooseAssetIdentifier(input.asset);
  const offerId = randomUUID();
  const transferCode = generateTransferCode();
  const codeHash = hashTransferCode(offerId, transferCode);
  const codeHint = normalizeTransferCode(transferCode).slice(-4);
  const uploadIds = listInternalAssetRegisterUploadIds([
    ...input.asset.photos,
    ...portableDocuments(input.asset.documents).map((document) => document.url),
  ]);
  const recipientAccountType: AssetTransferRecipient = input.transferReason === 'traded_in'
    ? 'dealer'
    : 'owner_or_dealer';
  const existing = await client.query(
    `select id from public.asset_transfer_offers
     where asset_register_item_id = $1::uuid and status = 'pending' for update`,
    [input.asset.id],
  );
  if (existing.rows[0]) throw new Error('ASSET_TRANSFER_ALREADY_PENDING');
  const offer = await client.query<{ expires_at: string }>(
    `insert into public.asset_transfer_offers
       (id, asset_register_item_id, seller_user_id, asset_title, asset_identifier,
        asset_identifier_label, asset_identifier_normalized, code_hash, code_hint,
        transfer_reason, recipient_account_type, transferable_upload_ids, status, expires_at, created_at, updated_at)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb,
             'pending', now() + ($13::text || ' days')::interval, now(), now())
     returning expires_at::text`,
    [offerId, input.asset.id, input.sellerUserId, input.asset.title, identifier.assetIdentifier,
      identifier.assetIdentifierLabel, identifier.assetIdentifierNormalized, codeHash, codeHint,
      input.transferReason, recipientAccountType, JSON.stringify(uploadIds), String(TRANSFER_VALID_DAYS)],
  );
  await client.query(
    `insert into public.access_audit_events
       (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
     values ($1, $2, 'asset_transfer_prepared', 'asset_register_item', $3, $4::jsonb, now())`,
    [input.sellerUserId, input.actorUserId, input.asset.id, JSON.stringify({
      transferOfferId: offerId,
      assetTitle: input.asset.title,
      aim4priceSaleInfluence: input.aim4priceSaleInfluence,
      transferReason: input.transferReason,
      recipientAccountType,
      expiresAtIso: offer.rows[0]?.expires_at,
    })],
  );
  const transfer: AssetTransferReceipt = {
    id: offerId,
    assetId: input.asset.id,
    assetTitle: input.asset.title,
    assetIdentifier: identifier.assetIdentifier,
    assetIdentifierLabel: identifier.assetIdentifierLabel,
    transferCode,
    expiresAtIso: offer.rows[0]?.expires_at || new Date(Date.now() + TRANSFER_VALID_DAYS * 86_400_000).toISOString(),
    transferReason: input.transferReason,
    recipientAccountType,
  };
  return transfer;
}

// A late transfer must attach to the current disposal. Never create a second sale.
export async function sendDisposedAsset(sellerUserId: string, eventId: string, version: string, actorUserId = sellerUserId) {
  await ensureAssetTransferSchema();
  const client = await getDb().connect();
  try {
    await client.query('begin');
    const {rows} = await client.query<{
      asset_id: string; reason: AssetTransferReason; influence: Aim4priceSaleInfluence | null;
    }>(`SELECT a.id AS asset_id, e.reason, coalesce(e.aim4price_outcome_influence,e.aim4price_sale_influence) AS influence
       FROM asset_lifecycle_events e JOIN asset_register_items a
         ON a.id=e.asset_register_item_id AND a.user_id=e.owner_user_id
       WHERE e.owner_user_id=$1 AND e.id=$2::uuid AND e.xmin::text=$3
         AND a.lifecycle_state='disposed' AND e.event_type='disposed'
         AND e.reason IN ('sold','traded_in') AND (e.transfer_status IS NULL OR e.transfer_status='cancelled')
         AND e.id=(SELECT id FROM asset_lifecycle_events WHERE owner_user_id=$1
           AND asset_register_item_id=a.id AND event_type='disposed' ORDER BY created_at DESC,id DESC LIMIT 1)
       FOR UPDATE OF e,a`, [sellerUserId,eventId,version]);
    const event = rows[0];
    if (!event) throw new Error('STALE_DISPOSAL');
    const asset = await getAssetRegisterItemById(sellerUserId,event.asset_id,client);
    if (!asset) throw new Error('STALE_DISPOSAL');
    const transfer = await prepareTransfer(client, {
      asset, sellerUserId, actorUserId, transferReason:event.reason, aim4priceSaleInfluence:event.influence,
    });
    await client.query(`UPDATE asset_lifecycle_events SET transfer_status='pending', transfer_offer_id=$2::uuid,
      original_owner_user_id=owner_user_id WHERE id=$1::uuid AND owner_user_id=$3`, [eventId,transfer.id,sellerUserId]);
    await client.query('UPDATE asset_transfer_offers SET sale_event_id=$2::uuid WHERE id=$1::uuid',[transfer.id,eventId]);
    await client.query('commit');
    return transfer;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function createAssetTransferOffer(input: {
  saveDocuments?: SaveDisposalDocuments;
  documentId?: string;
  sellerUserId: string;
  asset: AssetRegisterItem;
  disposalDate: string;
  disposalAmountExVat: number | null;
  note: string;
  aim4priceSaleInfluence: Aim4priceSaleInfluence | null;
  transferReason: AssetTransferReason;
  actorUserId: string;
  actorName: string;
  actorOrganisation: string;
}): Promise<AssetTransferReceipt> {
  await ensureAssetTransferSchema();
  const client = await getDb().connect();

  try {
    await client.query('begin');
    const transfer = await prepareTransfer(client, input);
    const offerId = transfer.id;
    const lifecycle = await client.query<{ id: string }>(
      `insert into public.asset_lifecycle_events
         (owner_user_id, register_id, asset_register_item_id, event_type, reason, effective_date,
          amount_ex_vat, note, actor_user_id, actor_name, actor_organisation, asset_snapshot_json,
          aim4price_sale_influence, aim4price_outcome_influence, original_owner_user_id,
          transfer_status, transfer_offer_id, source_document_reference, created_at)
       values ($1, $2::uuid, $3::uuid, 'disposed', $4, $5::date, $6, $7, $8, $9, $10,
               $11::jsonb, $12, $12, $1, 'pending', $13::uuid, $14, now())
       returning id::text`,
      [input.sellerUserId, input.asset.registerId, input.asset.id, input.transferReason, input.disposalDate,
        input.disposalAmountExVat, input.note || null, input.actorUserId, input.actorName,
        input.actorOrganisation, JSON.stringify({...snapshotForTransfer(input.asset),
          history:await disposalHistory(client,input.sellerUserId,input.asset,input.disposalDate)}),
        input.aim4priceSaleInfluence, offerId, input.documentId || null],
    );

    await client.query(
      `update public.asset_transfer_offers set sale_event_id = $2::uuid, updated_at = now() where id = $1::uuid`,
      [offerId, lifecycle.rows[0]?.id],
    );
    const assetUpdate = await client.query<{ id: string }>(
      `update public.asset_register_items
       set lifecycle_state = 'disposed', updated_at = now(),
           marketplace_status = case when marketplace_status is null then null else 'withdrawn' end
       where id = $1::uuid and user_id = $2 and coalesce(lifecycle_state, 'active') = 'active'
       returning id::text`,
      [input.asset.id, input.sellerUserId],
    );
    if (!assetUpdate.rows[0]) throw new Error('ASSET_NOT_FOUND');
    await client.query(`INSERT INTO access_audit_events(owner_user_id,actor_user_id,event_type,entity_type,entity_id,metadata_json,created_at)
      VALUES ($1,$2,'asset_disposed','asset_register_item',$3,$4::jsonb,now())`,
      [input.sellerUserId,input.actorUserId,input.asset.id,JSON.stringify({reason:input.transferReason,
        disposalDate:input.disposalDate,disposalAmountExVat:input.disposalAmountExVat,eventId:lifecycle.rows[0].id})]);
    await withdrawAssetAdverts(client, input.sellerUserId, input.asset.id);
    if (input.asset.registerId) {
      await client.query(`update public.asset_registers set updated_at = now() where id = $1::uuid and user_id = $2`, [input.asset.registerId, input.sellerUserId]);
    }
    await input.saveDocuments?.(client, lifecycle.rows[0].id, input.asset.id, {ok:true, mode:'transfer_pending', transfer});
    await client.query('commit');
    return transfer;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function mapOutgoingTransfer(row: TransferOfferRow): OutgoingAssetTransfer {
  return {
    id: row.id,
    assetId: row.asset_register_item_id,
    assetTitle: cleanText(row.asset_title) || 'Asset',
    assetIdentifier: cleanText(row.asset_identifier),
    assetIdentifierLabel: row.asset_identifier_label === 'Serial / VIN' ? 'Serial / VIN' : 'Asset ID',
    registerName: cleanText(row.register_name) || null,
    codeHint: cleanText(row.code_hint),
    status: statusFromRow(row),
    expiresAtIso: row.expires_at,
    createdAtIso: row.created_at,
    claimedAtIso: row.claimed_at,
    transferReason: transferReasonFromRow(row),
    recipientAccountType: recipientFromRow(row),
  };
}

export async function listOutgoingAssetTransfers(sellerUserId: string): Promise<OutgoingAssetTransfer[]> {
  await ensureAssetTransferSchema();
  const result = await getDb().query<TransferOfferRow>(
    `select o.id::text, o.asset_register_item_id::text, o.asset_title, o.asset_identifier, o.asset_identifier_label,
            o.code_hint, o.transfer_reason, o.recipient_account_type, o.status, o.expires_at::text,
            o.created_at::text, o.claimed_at::text, r.business_name as register_name
     from public.asset_transfer_offers o
     left join public.asset_register_items a on a.id = o.asset_register_item_id and a.user_id = o.seller_user_id
     left join public.asset_registers r on r.id = a.register_id and r.user_id = o.seller_user_id
     where o.seller_user_id = $1 and o.status = 'pending'
     order by o.created_at desc, o.id`,
    [sellerUserId],
  );
  return result.rows.map(mapOutgoingTransfer);
}

async function recordClaimAttempt(userId: string, identifier: string, wasSuccessful: boolean) {
  await getDb().query(
    `insert into public.asset_transfer_claim_attempts
       (claimant_user_id, identifier_fingerprint, was_successful, attempted_at)
     values ($1, $2, $3, now())`,
    [userId, createHash('sha256').update(normalizeIdentifier(identifier), 'utf8').digest('hex'), wasSuccessful],
  ).catch(() => undefined);
}

async function enforceClaimRateLimit(userId: string) {
  const result = await getDb().query<{ failed_count: string | number }>(
    `select count(*)::integer as failed_count
     from public.asset_transfer_claim_attempts
     where claimant_user_id = $1 and was_successful = false
       and attempted_at > now() - ($2::text || ' minutes')::interval`,
    [userId, String(CLAIM_ATTEMPT_WINDOW_MINUTES)],
  );
  if (Number(result.rows[0]?.failed_count || 0) >= MAX_FAILED_CLAIM_ATTEMPTS) {
    throw new Error('ASSET_TRANSFER_RATE_LIMITED');
  }
}

async function tableExists(client: PoolClient, tableName: string): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>(`select to_regclass($1) is not null as exists`, [`public.${tableName}`]);
  return result.rows[0]?.exists === true;
}

async function transferPortableHistory(input: {
  client: PoolClient;
  sellerUserId: string;
  buyerUserId: string;
  buyerRegisterId: string;
  assetId: string;
  asset: LockedAssetRow;
  staged: string[];
}) {
  const { client, sellerUserId, buyerUserId, buyerRegisterId, assetId, asset, staged } = input;
  // Keep the original ID and every private relationship with the seller.
  // Insert only portable fields, so future columns cannot silently leak to a buyer.
  const buyerAssetId = randomUUID();
  const photos = stringArray(asset.photos);
  const documents = portableDocuments(asset.documents);
  const copies = new Map<string, {id:string;url:string}>();
  async function copyUpload(url:string, category:string) {
    const [id] = listInternalAssetRegisterUploadIds([url]);
    if (!id) return {url};
    const existing = copies.get(id);
    if (existing) return existing;
    let owned = false;
    for (const catalog of ['asset_register_uploads','asset_register_bucket_uploads']) {
      if (await tableExists(client,catalog) && (await client.query(
        `SELECT 1 FROM public.${catalog} WHERE id::text=$1 AND user_id=$2 FOR SHARE`, [id,sellerUserId])).rows.length) {
        owned = true;
        break;
      }
    }
    if (!owned) throw Error('TRANSFER_FILE_UNAVAILABLE');
    const file = await resolveAssetRegisterUploadBytes(id);
    if (file.status !== 'ready') throw Error('TRANSFER_FILE_UNAVAILABLE');
    const copy = await createAssetRegisterUpload({userId:sellerUserId,category,
      file:new File([new Uint8Array(file.upload.data)],file.upload.fileName,{type:file.upload.mimeType})});
    staged.push(copy.id);
    copies.set(id,copy);
    return copy;
  }
  const images:string[]=[];
  for (const photo of photos) images.push((await copyUpload(photo,'photo')).url);
  const warranties=[];
  for (const doc of documents) {
    const copy=await copyUpload(doc.url,'document');
    warranties.push({id:'id' in copy ? copy.id : randomUUID(),url:copy.url,category:doc.category,
      documentType:doc.documentType,fileName:doc.fileName,contentType:doc.contentType,byteSize:doc.byteSize,uploadedAtIso:doc.uploadedAtIso});
  }
  const allowed = ['kind','title','brand_name','model_name','serial_number','year_model','hours','condition',
    'equipment_family_id','equipment_model_id','sector_id','drive_type','tractor_type','cab_type','power_kw',
    'value','selected_method','selected_value_ex_vat','replacement_price_ex_vat','aim4price_value_ex_vat',
    'replacement_price_used_ex_vat','user_replacement_price_ex_vat','replacement_price_basis',
    'typed_model_name','normalized_typed_model_name','source_type','usage_metric','usage_value','mileage','life_worked_percent','life_remaining_percent'];
  const available = new Set((await client.query(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='asset_register_items' AND is_generated='NEVER'`)).rows.map(r=>r.column_name));
  const fields=allowed.filter(key=>available.has(key));
  const photoColumn=['photos','photo_urls','image_urls','images'].find(key=>available.has(key));
  const payload={id:buyerAssetId,user_id:buyerUserId,register_id:buyerRegisterId,lifecycle_state:'active',
    created_at:new Date(),updated_at:new Date(),qr_status:'transferred',is_financed:false,finance_note:'',is_insured:false,seller_phone:'',
    marketplace_seller_name:'',marketplace_seller_company:'',marketplace_seller_email:'',
    documents:warranties,specs_json:portableAssetSpecs(asset.specs_json),...(photoColumn?{[photoColumn]:images}:{})};
  const columns=Object.keys(payload).filter(key=>available.has(key));
  const inserted=await client.query(`INSERT INTO public.asset_register_items (${[...columns,...fields].join(',')})
    SELECT ${[...columns.map(key=>'b.'+key),...fields.map(key=>'a.'+key)].join(',')}
    FROM public.asset_register_items a CROSS JOIN jsonb_populate_record(null::public.asset_register_items,$1::jsonb) b
    WHERE a.id=$2 AND a.user_id=$3 AND a.lifecycle_state IN ('disposed','transfer_pending') RETURNING id`,
    [JSON.stringify(payload),assetId,sellerUserId]);
  if (!inserted.rows.length) throw Error('ASSET_TRANSFER_INVALID_CREDENTIALS');
  if (await tableExists(client,'account_documents') && await tableExists(client,'account_document_asset_links')) {
    await stageWarranties(client, sellerUserId, buyerUserId, assetId, staged, buyerAssetId);
  }
  if (await tableExists(client, 'asset_maintenance_records')) {
    await client.query(
      `insert into public.asset_maintenance_records
        (user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,usage_metric,completed_at,completed_usage,maintenance_work)
       select $1,$4::uuid,maintenance_type,trigger_type,status,title,usage_metric,completed_at,completed_usage,
           (select jsonb_agg(jsonb_build_object(
             'version', w->'version', 'family', w->'family', 'profileKey', w->'profileKey', 'mode', w->'mode',
             'items', coalesce((select jsonb_agg(jsonb_build_object(
               'id', i->'id', 'label', i->'label', 'action', i->'action', 'result', i->'result',
               'parts', i->'parts', 'problem', i->'problem'))
               from jsonb_array_elements(case when jsonb_typeof(w->'items')='array' then w->'items' else '[]' end) i), '[]'::jsonb)))
             from jsonb_array_elements(case when jsonb_typeof(maintenance_work)='array' then maintenance_work else '[]' end) w)
       from public.asset_maintenance_records
       where user_id=$2 and asset_register_item_id=$3::uuid and status in ('done','completed')`,
      [buyerUserId,sellerUserId,assetId,buyerAssetId]);
  }
  const uploadIds = staged;
  if (uploadIds.length && await tableExists(client, 'asset_register_uploads')) {
    await client.query(`update public.asset_register_uploads set user_id = $1 where user_id = $2 and id::text = any($3::text[])`, [buyerUserId, sellerUserId, uploadIds]);
  }
  if (uploadIds.length && await tableExists(client, 'asset_register_bucket_uploads')) {
    await client.query(`update public.asset_register_bucket_uploads set user_id = $1 where user_id = $2 and id::text = any($3::text[])`, [buyerUserId, sellerUserId, uploadIds]);
  }
  return buyerAssetId;
}

async function clearSellerOnlyRelationships(client: PoolClient, sellerUserId: string, assetId: string) {
  // These records are seller-private and use the asset/owner pair as a foreign key.
  // Detach capture history and invalidate contribution codes before ownership changes.
  if (await tableExists(client, 'document_capture_requests')) {
    await client.query(
      `update public.document_capture_requests
       set asset_register_item_id = null, updated_at = now()
       where owner_user_id = $1 and asset_register_item_id = $2::uuid`,
      [sellerUserId, assetId],
    );
  }
  if (await tableExists(client, 'asset_invoice_drop_codes')) {
    await client.query(
      `delete from public.asset_invoice_drop_codes
       where owner_user_id = $1 and asset_register_item_id = $2::uuid`,
      [sellerUserId, assetId],
    );
  }
  if (await tableExists(client, 'asset_group_members')) {
    await client.query(`delete from public.asset_group_members where asset_id = $1::uuid`, [assetId]);
  }
  if (await tableExists(client, 'dealer_maintenance_access')) {
    await client.query(`delete from public.dealer_maintenance_access where owner_user_id = $1 and asset_register_item_id = $2::uuid`, [sellerUserId, assetId]);
  }
  if (await tableExists(client, 'marketplace_listings')) {
    await client.query(
      `update public.marketplace_listings set status = 'withdrawn', updated_at = now()
       where asset_register_item_id = $1::uuid`,
      [assetId],
    );
  }
}

export async function adminAllocateDisposedAsset(input: {
  lifecycleEventId: string;
  assetId: string;
  sellerUserId: string;
  buyerUserId: string;
  adminUserId: string;
  adminName: string;
}): Promise<AdminAssetAllocationResult> {
  await ensureAssetTransferSchema();
  const assetRecord = await getAssetRegisterItemById(input.sellerUserId, input.assetId);
  const buyerProfile = await getAccountProfile({ id: input.buyerUserId });
  if (!assetRecord) throw new Error('ADMIN_ASSET_ALLOCATION_NOT_FOUND');
  if (!isAssetRegisterAccountType(buyerProfile.accountType) || buyerProfile.accountStatus !== 'active') {
    throw new Error('ADMIN_ASSET_ALLOCATION_ACCOUNT_REQUIRED');
  }
  const buyerRegister = await getSelectedAssetRegister(input.buyerUserId);
  let lastError: unknown = new Error('ADMIN_ASSET_ALLOCATION_FAILED');

  for (let attempt = 0; attempt < DATABASE_RETRY_ATTEMPTS; attempt += 1) {
    const client = await getDb().connect();
    const staged: string[] = [];

    try {
      await client.query('begin');
      const lifecycle = await client.query<{ id: string; transfer_offer_id: string | null; reason: AdminDisposedOutcome }>(
        `select id::text, transfer_offer_id::text, reason
         from public.asset_lifecycle_events
         where id = $1::uuid and asset_register_item_id = $2::uuid
           and transfer_status is distinct from 'claimed' and event_type = 'disposed' and reason in ('sold', 'traded_in', 'scrapped')
           and coalesce(original_owner_user_id, owner_user_id) = $3
         for update`,
        [input.lifecycleEventId, input.assetId, input.sellerUserId],
      );
      if (!lifecycle.rows[0]) throw new Error('ADMIN_ASSET_ALLOCATION_NOT_FOUND');

      const assetResult = await client.query<LockedAssetRow>(
        `select id::text, user_id, register_id::text, valuation_run_id, lifecycle_state, documents, specs_json,
                coalesce(to_jsonb(asset_register_items)->'photos',to_jsonb(asset_register_items)->'photo_urls',
                         to_jsonb(asset_register_items)->'image_urls',to_jsonb(asset_register_items)->'images') as photos
         from public.asset_register_items where id = $1::uuid for update`,
        [input.assetId],
      );
      const asset = assetResult.rows[0];
      if (!asset || asset.user_id !== input.sellerUserId || !['disposed', 'transfer_pending'].includes(cleanText(asset.lifecycle_state))) {
        throw new Error('ADMIN_ASSET_ALLOCATION_NOT_AVAILABLE');
      }
      const disposedOutcome = lifecycle.rows[0].reason;

      if (input.sellerUserId === input.buyerUserId) {
        await client.query(
          `update public.asset_transfer_offers
           set status = 'cancelled', cancelled_at = now(), updated_at = now()
           where asset_register_item_id = $1::uuid and status = 'pending'`,
          [input.assetId],
        );
        await client.query(
          `update public.asset_lifecycle_events
           set event_type = 'deleted_duplicate',
               reason = $2,
               original_owner_user_id = coalesce(original_owner_user_id, owner_user_id),
               transfer_status = case when transfer_status is null then null else 'cancelled' end,
               transferred_to_user_id = null
           where id = $1::uuid`,
          [input.lifecycleEventId, `admin_reversed_${disposedOutcome}`],
        );
        await client.query(
          `update public.asset_register_items
           set register_id = coalesce(register_id, $2::uuid), lifecycle_state = 'active',
               marketplace_status = 'withdrawn', qr_status = 'active', updated_at = now()
           where id = $1::uuid and user_id = $3`,
          [input.assetId, buyerRegister.id, input.sellerUserId],
        );
        await withdrawAssetAdverts(client, input.sellerUserId, input.assetId);
        await client.query(
          `insert into public.access_audit_events
             (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
           values ($1, $2, 'asset_admin_outcome_restored', 'asset_register_item', $3, $4::jsonb, now())`,
          [input.sellerUserId, input.adminUserId, input.assetId, JSON.stringify({
            lifecycleEventId: input.lifecycleEventId,
            outcome: disposedOutcome,
            adminName: input.adminName,
          })],
        );
        const restoredRegisterId = asset.register_id || buyerRegister.id;
        await client.query(
          `update public.asset_registers set updated_at = now()
           where id = $1::uuid and user_id = $2`,
          [restoredRegisterId, input.sellerUserId],
        );
        await client.query('commit');
        return {
          assetId: input.assetId,
          assetTitle: assetRecord.title,
          buyerUserId: input.buyerUserId,
          buyerRegisterId: restoredRegisterId,
          outcome: disposedOutcome,
          restored: true,
        };
      }

      await client.query(
        `update public.asset_lifecycle_events
         set original_owner_user_id = owner_user_id
         where owner_user_id = $1 and asset_register_item_id = $2::uuid
           and original_owner_user_id is null`,
        [input.sellerUserId, input.assetId],
      );
      const buyerAssetId = await transferPortableHistory({
        client,
        sellerUserId: input.sellerUserId,
        buyerUserId: input.buyerUserId,
        buyerRegisterId: buyerRegister.id,
        assetId: input.assetId,
        asset, staged,
      });
      await clearSellerOnlyRelationships(client, input.sellerUserId, input.assetId);
      if (lifecycle.rows[0].transfer_offer_id) {
        await client.query(
          `update public.asset_transfer_offers
           set status = 'claimed', buyer_user_id = $2, claimed_at = now(), cancelled_at = null, updated_at = now()
           where id = $1::uuid`,
          [lifecycle.rows[0].transfer_offer_id, input.buyerUserId],
        );
      }
      await client.query(
        `update public.asset_lifecycle_events
         set transfer_status = 'claimed', transferred_to_user_id = $2,
             asset_snapshot_json = coalesce(asset_snapshot_json,'{}'::jsonb) || '{"sellerCopy":true}'::jsonb
         where id = $1::uuid`,
        [input.lifecycleEventId, input.buyerUserId],
      );
      await client.query(
        `insert into public.access_audit_events
           (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
         values
           ($1, $3, 'asset_admin_allocated_out', 'asset_register_item', $4, $5::jsonb, now()),
           ($2, $3, 'asset_admin_allocated_in', 'asset_register_item', $7, $6::jsonb, now())`,
        [input.sellerUserId, input.buyerUserId, input.adminUserId, input.assetId,
          JSON.stringify({ lifecycleEventId: input.lifecycleEventId, buyerUserId: input.buyerUserId, outcome: disposedOutcome, adminName: input.adminName }),
          JSON.stringify({ lifecycleEventId: input.lifecycleEventId, sellerUserId: input.sellerUserId, outcome: disposedOutcome, adminName: input.adminName }),buyerAssetId],
      );
      if (asset.register_id) {
        await client.query(`update public.asset_registers set updated_at = now() where id = $1::uuid and user_id = $2`, [asset.register_id, input.sellerUserId]);
      }
      await client.query(`update public.asset_registers set updated_at = now() where id = $1::uuid and user_id = $2`, [buyerRegister.id, input.buyerUserId]);
      await client.query('commit');
      return {
        assetId: buyerAssetId,
        assetTitle: assetRecord.title,
        buyerUserId: input.buyerUserId,
        buyerRegisterId: buyerRegister.id,
        outcome: disposedOutcome,
        restored: false,
      };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      await cleanStagedWarranties(input.sellerUserId,staged).catch(() => console.warn('Warranty cleanup failed'));
      lastError = error;
      if (!isTransientDatabaseError(error) || attempt === DATABASE_RETRY_ATTEMPTS - 1) {
        throw error;
      }
    } finally {
      client.release();
    }

    await waitBeforeDatabaseRetry(attempt);
  }

  throw lastError;
}

export async function claimAssetTransfer(input: {
  actorUserId?: string;
  personalSession?:NonNullable<Awaited<ReturnType<typeof import('./auth-session').getServerSession>>>;
  buyerUserId: string;
  buyerName?: string | null;
  buyerEmail?: string | null;
  assetIdentifier: unknown;
  transferCode: unknown;
  targetRegisterId?: unknown;
}): Promise<ClaimedAssetTransfer> {
  await ensureAssetTransferSchema();
  await enforceClaimRateLimit(input.buyerUserId);
  const normalizedIdentifier = normalizeIdentifier(input.assetIdentifier);
  const normalizedCode = normalizeTransferCode(input.transferCode);
  if (!normalizedIdentifier || normalizedCode.length !== 16) {
    await recordClaimAttempt(input.buyerUserId, normalizedIdentifier, false);
    throw new Error('ASSET_TRANSFER_INVALID_CREDENTIALS');
  }

  const buyerProfile = await getAccountProfile({ id: input.buyerUserId, name: input.buyerName, email: input.buyerEmail },{businessToolsFor:input.personalSession});
  if (!isAssetRegisterAccountType(buyerProfile.accountType) || buyerProfile.accountStatus !== 'active') {
    throw new Error('ASSET_TRANSFER_ACCOUNT_REQUIRED');
  }
  const requestedRegisterId = cleanText(input.targetRegisterId);
  const defaultBuyerRegister = requestedRegisterId
    ? null
    : buyerProfile.accountType === 'dealer'
      ? await getOrCreatePrimaryAssetRegister(input.buyerUserId)
      : await getSelectedAssetRegister(input.buyerUserId);
  const targetBuyerRegisterId = requestedRegisterId || defaultBuyerRegister?.id || '';
  let lastError: unknown = new Error('ASSET_TRANSFER_CLAIM_FAILED');

  for (let attempt = 0; attempt < DATABASE_RETRY_ATTEMPTS; attempt += 1) {
    const client = await getDb().connect();
    const staged: string[] = [];
    let stagedOwner = '';

    try {
      await client.query('begin');
      const offers = await client.query<TransferOfferRow>(
        `select id::text, asset_register_item_id::text, seller_user_id, buyer_user_id,
                sale_event_id::text, asset_title, asset_identifier, asset_identifier_label,
                asset_identifier_normalized, code_hash, code_hint, transfer_reason, recipient_account_type, transferable_upload_ids,
                status, expires_at::text, created_at::text, claimed_at::text
         from public.asset_transfer_offers
         where asset_identifier_normalized = $1 and status = 'pending'
         order by created_at desc limit 20 for update`,
        [normalizedIdentifier],
      );
      const offer = offers.rows.find((row) => transferCodeMatches(row.id, normalizedCode, row.code_hash));
      if (!offer || new Date(offer.expires_at).getTime() <= Date.now()) throw new Error('ASSET_TRANSFER_INVALID_CREDENTIALS');
      if (offer.seller_user_id === input.buyerUserId) throw new Error('ASSET_TRANSFER_SELF_CLAIM');
      if (recipientFromRow(offer) === 'dealer' && buyerProfile.accountType !== 'dealer') {
        throw new Error('ASSET_TRANSFER_DEALER_ACCOUNT_REQUIRED');
      }

      const buyerRegisterResult = await client.query<ClaimRegisterRow>(
        `select id::text, business_name, is_primary
         from public.asset_registers
         where user_id = $1 and id::text = $2
         for share`,
        [input.buyerUserId, targetBuyerRegisterId],
      );
      const buyerRegisterRow = buyerRegisterResult.rows[0];
      if (!buyerRegisterRow) throw new Error('ASSET_TRANSFER_REGISTER_NOT_FOUND');
      const buyerRegister = {
        id: buyerRegisterRow.id,
        businessName: cleanText(buyerRegisterRow.business_name) || 'Asset Register',
        isPrimary: Boolean(buyerRegisterRow.is_primary),
      };

      const assetResult = await client.query<LockedAssetRow>(
        `select id::text, user_id, register_id::text, valuation_run_id, lifecycle_state, documents, specs_json,
                coalesce(to_jsonb(asset_register_items)->'photos',to_jsonb(asset_register_items)->'photo_urls',
                         to_jsonb(asset_register_items)->'image_urls',to_jsonb(asset_register_items)->'images') as photos
         from public.asset_register_items where id = $1::uuid for update`,
        [offer.asset_register_item_id],
      );
      const asset = assetResult.rows[0];
      if (!asset || asset.user_id !== offer.seller_user_id
          || !['disposed', 'transfer_pending'].includes(cleanText(asset.lifecycle_state))) {
        throw new Error('ASSET_TRANSFER_INVALID_CREDENTIALS');
      }

      stagedOwner = offer.seller_user_id;
      await client.query(
        `update public.asset_lifecycle_events
         set original_owner_user_id = owner_user_id
         where owner_user_id = $1 and asset_register_item_id = $2::uuid
           and original_owner_user_id is null`,
        [offer.seller_user_id, asset.id],
      );
      const buyerAssetId = await transferPortableHistory({
        client,
        sellerUserId: offer.seller_user_id,
        buyerUserId: input.buyerUserId,
        buyerRegisterId: buyerRegister.id,
        assetId: asset.id,
        asset, staged,
      });
      await clearSellerOnlyRelationships(client, offer.seller_user_id, asset.id);
      const offerUpdate = await client.query(
        `update public.asset_transfer_offers
         set status = 'claimed', buyer_user_id = $2, claimed_at = now(), updated_at = now()
         where id = $1::uuid and status = 'pending'`,
        [offer.id, input.buyerUserId],
      );
      if (offerUpdate.rowCount !== 1) throw new Error('ASSET_TRANSFER_INVALID_CREDENTIALS');

      await client.query(
        `update public.asset_lifecycle_events
         set transfer_status = 'claimed', transferred_to_user_id = $2,
             asset_snapshot_json = coalesce(asset_snapshot_json,'{}'::jsonb) || '{"sellerCopy":true}'::jsonb
         where transfer_offer_id = $1::uuid`,
        [offer.id, input.buyerUserId],
      );
      await client.query(
        `insert into public.access_audit_events
           (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
         values
           ($1, $6, 'asset_transferred_out', 'asset_register_item', $3, $4::jsonb, now()),
           ($2, $6, 'asset_transferred_in', 'asset_register_item', $7, $5::jsonb, now())`,
        [offer.seller_user_id, input.buyerUserId, asset.id,
          JSON.stringify({ transferOfferId: offer.id, assetTitle: offer.asset_title, buyerUserId: input.buyerUserId, buyerRegisterId: buyerRegister.id }),
          JSON.stringify({ transferOfferId: offer.id, assetTitle: offer.asset_title, sellerUserId: offer.seller_user_id, registerId: buyerRegister.id }),
          input.actorUserId ?? input.buyerUserId,buyerAssetId],
      );
      if (asset.register_id) {
        await client.query(`update public.asset_registers set updated_at = now() where id = $1::uuid and user_id = $2`, [asset.register_id, offer.seller_user_id]);
      }
      await client.query(`update public.asset_registers set updated_at = now() where id = $1::uuid and user_id = $2`, [buyerRegister.id, input.buyerUserId]);
      if (input.personalSession) await (await import('./business-credits')).spendBusinessCredit(client,input.buyerUserId,'Claimed an asset','claim:'+offer.id);
      await client.query('commit');
      await recordClaimAttempt(input.buyerUserId, normalizedIdentifier, true);

      return {
        assetId: buyerAssetId,
        assetTitle: cleanText(offer.asset_title) || 'Asset',
        registerId: buyerRegister.id,
        registerName: buyerRegister.businessName,
        registerIsPrimary: buyerRegister.isPrimary,
      };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      await cleanStagedWarranties(stagedOwner,staged).catch(() => console.warn('Warranty cleanup failed'));
      lastError = error;
      if (!isTransientDatabaseError(error) || attempt === DATABASE_RETRY_ATTEMPTS - 1) {
        await recordClaimAttempt(input.buyerUserId, normalizedIdentifier, false);
        throw error;
      }
    } finally {
      client.release();
    }

    await waitBeforeDatabaseRetry(attempt);
  }

  throw lastError;
}

export async function regenerateAssetTransferCode(input: { sellerUserId: string; transferId: string; actorUserId?: string }): Promise<AssetTransferReceipt> {
  await ensureAssetTransferSchema();
  const transferCode = generateTransferCode();
  const codeHint = normalizeTransferCode(transferCode).slice(-4);
  const codeHash = hashTransferCode(input.transferId, transferCode);
  const result = await getDb().query<TransferOfferRow>(
    `with changed as (update public.asset_transfer_offers
     set code_hash = $3, code_hint = $4, status = 'pending',
         expires_at = now() + ($5::text || ' days')::interval, updated_at = now()
     where id = $1::uuid and seller_user_id = $2 and status = 'pending'
     returning id::text, asset_register_item_id::text, seller_user_id, buyer_user_id,
               sale_event_id::text, asset_title, asset_identifier, asset_identifier_label,
               asset_identifier_normalized, code_hash, code_hint, transfer_reason, recipient_account_type, transferable_upload_ids,
               status, expires_at::text, created_at::text, claimed_at::text),
     logged as (
       insert into public.access_audit_events
         (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
       select seller_user_id, $6, 'asset_transfer_code_replaced', 'asset_register_item',
              asset_register_item_id::uuid, jsonb_build_object('transferOfferId', id), now() from changed
     ) select * from changed`,
    [input.transferId, input.sellerUserId, codeHash, codeHint, String(TRANSFER_VALID_DAYS), input.actorUserId ?? input.sellerUserId],
  );
  const row = result.rows[0];
  if (!row) throw new Error('ASSET_TRANSFER_NOT_FOUND');
  return {
    id: row.id,
    assetId: row.asset_register_item_id,
    assetTitle: row.asset_title,
    assetIdentifier: row.asset_identifier,
    assetIdentifierLabel: row.asset_identifier_label === 'Serial / VIN' ? 'Serial / VIN' : 'Asset ID',
    transferCode,
    expiresAtIso: row.expires_at,
    transferReason: transferReasonFromRow(row),
    recipientAccountType: recipientFromRow(row),
  };
}

export async function cancelAssetTransfer(input: { sellerUserId: string; transferId: string; actorUserId?: string }): Promise<void> {
  await ensureAssetTransferSchema();
  const client = await getDb().connect();
  try {
    await client.query('begin');
    const result = await client.query<{ asset_register_item_id: string; sale_event_id: string | null }>(
      `update public.asset_transfer_offers
       set status = 'cancelled', cancelled_at = now(), updated_at = now()
       where id = $1::uuid and seller_user_id = $2 and status = 'pending'
       returning asset_register_item_id::text, sale_event_id::text`,
      [input.transferId, input.sellerUserId],
    );
    const row = result.rows[0];
    if (!row) throw new Error('ASSET_TRANSFER_NOT_FOUND');
    await client.query(
      `update public.asset_register_items set lifecycle_state = 'disposed', updated_at = now()
       where id = $1::uuid and user_id = $2 and lifecycle_state = 'transfer_pending'`,
      [row.asset_register_item_id, input.sellerUserId],
    );
    if (row.sale_event_id) {
      await client.query(`update public.asset_lifecycle_events set transfer_status = 'cancelled' where id = $1::uuid`, [row.sale_event_id]);
    }
    await client.query(
      `insert into public.access_audit_events
         (owner_user_id, actor_user_id, event_type, entity_type, entity_id, metadata_json, created_at)
       values ($1, $2, 'asset_transfer_cancelled', 'asset_register_item', $3, $4::jsonb, now())`,
      [input.sellerUserId, input.actorUserId ?? input.sellerUserId, row.asset_register_item_id,
        JSON.stringify({transferOfferId:input.transferId})],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
