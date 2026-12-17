import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { ExternalLeadAccessError } from './external-lead-access';
import { isTrustedRequestOrigin } from './trusted-request-origin';
import { getDb } from './db';
import { ensureAssetHistorySchema } from './asset-history-schema';
import {
  blankClaim,
  claimIssue,
  maxBytes,
  todayZA,
  type ClaimHistory,
  type Claim,
  type ClaimDetails,
} from './insurance-claims';

const headers = { 'Cache-Control': 'private, no-store' };
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers });
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const select =
  'SELECT revision, confirmed_on::text AS confirmed, claims FROM asset_claim_history WHERE owner_id=$1 AND asset_id=$2';

type ClaimScope = {
  keys: string[];
  actor: { id: string; name?: string | null };
  lock?: (db: PoolClient) => Promise<void>;
  canEdit?: boolean;
  claimFileIds?: string[];
};
// Draft authorship is internal. A recipient can resume their own unfinished
// work, never the owner's or another business's draft (including its files).
type StoredClaim = Claim & { draftActor?: string };
function visibleClaim(claim: StoredClaim, scope: ClaimScope) {
  return !scope.lock || claim.status !== 'Draft' || (scope.canEdit && claim.draftActor === scope.actor.id);
}
function projectHistory(history: ClaimHistory, scope: ClaimScope) {
  const allowed = scope.claimFileIds && new Set(scope.claimFileIds);
  const claims = history.claims.filter(c => visibleClaim(c, scope))
    .map(({ draftActor: _private, ...claim }: StoredClaim) =>
      allowed && claim.status !== 'Draft' ? {...claim,files:claim.files.filter(file=>allowed.has(file.id))} : claim);
  return { ...history, claims, canEdit: scope.canEdit };
}

export async function claimRequest(request: NextRequest, resolve: () => Promise<ClaimScope | Response>) {
  const write = request.method === 'PUT';
  if (write && !isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin))
    return error('Invalid origin.', 403);
  try {
    const scope = await resolve();
    if (scope instanceof Response) return scope;
    if (write)
      return scope.canEdit === false ? error('This share is view only.', 403) : await save(request, scope);
    if (!scope.lock) return await read(request, scope, getDb());
    // Hold the live recipient, link and asset checks through the history or attachment read.
    const db = await getDb().connect();
    try {
      await db.query('BEGIN');
      await scope.lock(db);
      return await read(request, scope, db);
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      db.release();
    }
  } catch (e) {
    if (e instanceof ExternalLeadAccessError) return error(e.message, e.status);
    throw e;
  }
}

async function read(request: NextRequest, scope: ClaimScope, db: Pick<PoolClient, 'query'>) {
  const { keys } = scope;
  const file = request.nextUrl.searchParams.get('file');
  const result = await db.query<ClaimHistory>(select, keys);
  const history = projectHistory(result.rows[0] ?? { revision: 0, confirmed: null, claims: [] }, scope);
  if (file !== null) {
    if (!uuid.test(file)) return error('Invalid file.');
    if (!history.claims.some(claim => claim.files.some(f => f.id === file))) return error('File unavailable.', 404);
    const result = await db.query(
      'SELECT content FROM asset_claim_files WHERE owner_id=$1 AND asset_id=$2 AND id=$3',
      [...keys, file],
    );
    if (!result.rowCount) return error('File unavailable.', 404);
    return new Response(result.rows[0].content, {
      headers: {
        ...headers,
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return NextResponse.json(history, { headers });
}

function details(form: FormData) {
  const data = { ...blankClaim };
  for (const key of Object.keys(data) as (keyof ClaimDetails)[]) {
    const value = form.get(key);
    if (
      typeof value !== 'string' ||
      value.includes('\0') ||
      value.length > (['notes', 'description'].includes(key) ? 2000 : 150)
    )
      return null;
    Object.assign(data, { [key]: value.trim() });
  }
  return data;
}
async function save(request: NextRequest, scope: ClaimScope) {
  const { keys, actor, lock } = scope;
  if (Number(request.headers.get('content-length')) > maxBytes + 128 * 1024)
    return error('Upload up to 10 MB at once.', 413);
  const form = await request.formData().catch(() => null);
  if (!form) return error('Invalid claim.');
  const action = form.get('action');
  const data = details(form);
  const uploads = [];
  let size = 0;
  for (const file of form.getAll('upload')) {
    if (
      typeof file === 'string' ||
      !file.size ||
      !file.name ||
      file.name.length > 200 ||
      (size += file.size) > maxBytes ||
      uploads.length >= 10
    )
      return error('Choose up to 10 files totalling 10 MB.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const suffix =
      bytes.subarray(0, 5).toString() === '%PDF-'
        ? 'pdf'
        : bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
          ? 'jpg'
          : bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
            ? 'png'
            : '';
    if (!suffix) return error('Choose PDF, JPEG or PNG files.');
    uploads.push({
      id: randomUUID(),
      name: file.name.replace(/\.[^.]+$/, '').replace(/[^\w .()-]/g, '_') + '.' + suffix,
      bytes,
    });
  }
  if (action === 'save' && data && data.status !== 'Draft') await ensureAssetHistorySchema();
  let committed = false;
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    await lock?.(db);
    await db.query(
      'INSERT INTO asset_claim_history(owner_id,asset_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      keys,
    );
    const history = (await db.query<ClaimHistory>(select + ' FOR UPDATE', keys)).rows[0];
    if (String(history.revision) !== form.get('revision'))
      return error('History changed elsewhere. Reopen Claims history before editing.', 409);
    if (action === 'confirm' || action === 'clear') {
      if (history.claims.length) return error('Claims are already recorded.');
      history.confirmed = action === 'confirm' ? todayZA() : null;
    } else {
      const id = form.get('id');
      const existing = history.claims.find((c) => c.id === id);
      if (id && (!existing || !visibleClaim(existing, scope))) return error('Claim unavailable.', 404);
      const claimId = existing?.id ?? randomUUID();
      history.claims = history.claims.filter((c) => c.id !== claimId);
      const recorded = existing && existing.status !== 'Draft' ? existing : undefined;
      // Only drafts can discard previously saved files. A partial edit must never erase evidence.
      const retained = recorded?.files ??
        (action === 'save' ? (existing?.files.filter((f) => form.getAll('keep').includes(f.id)) ?? []) : []);
      if (action === 'save' && data) {
        const issue = claimIssue(data, existing?.status);
        if (issue) return error(issue);
        const files = [...retained, ...uploads.map(({ id, name }) => ({ id, name }))];
        if (files.length > 20) return error('Keep up to 20 files per claim.');
        const claim: StoredClaim = { ...data, id: claimId, files };
        if (claim.status === 'Draft' && lock) claim.draftActor = actor.id;
        if (claim.status !== 'Draft') {
          // Record the single affected claim in the owner's existing append-only history.
          // Snapshots reference attachments by ID and name. The bytes stay in asset_claim_files.
          await db.query(
            `INSERT INTO asset_history_events
              (owner_id,asset_id,category,record_table,record_id,operation,actor_id,actor_name,source,before_data,after_data)
             SELECT $1,$2,'details','asset_claim_history',$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb
             WHERE $8::jsonb IS DISTINCT FROM $9::jsonb`,
            [
              ...keys, claimId, recorded ? 'UPDATE' : 'INSERT', actor.id, actor.name || null,
              lock ? 'Shared insurance' : 'Insurance paperwork',
              JSON.stringify({ claim: recorded }), JSON.stringify({ claim }),
            ],
          );
        }
        history.claims.unshift(claim);
        history.claims.sort((a, b) => b.date.localeCompare(a.date));
        history.confirmed = null;
      } else if (action !== 'remove' || existing?.status !== 'Draft') return error('Invalid claim action.');
      if (existing?.status === 'Draft')
        await db.query(
          'DELETE FROM asset_claim_files WHERE owner_id=$1 AND asset_id=$2 AND claim_id=$3 AND NOT(id=ANY($4::uuid[]))',
          [...keys, claimId, retained.map((f) => f.id)],
        );
      if (action === 'save')
        for (const file of uploads)
          await db.query(
            'INSERT INTO asset_claim_files(owner_id,asset_id,claim_id,id,content) VALUES($1,$2,$3,$4,$5)',
            [...keys, claimId, file.id, file.bytes],
          );
    }
    history.revision++;
    await db.query(
      'UPDATE asset_claim_history SET revision=$3, confirmed_on=$4,claims=$5 WHERE owner_id=$1 AND asset_id=$2',
      [...keys, history.revision, history.confirmed, JSON.stringify(history.claims)],
    );
    await db.query('COMMIT');
    committed = true;
    return NextResponse.json(projectHistory(history, scope), { headers });
  } catch (e) {
    if (e instanceof ExternalLeadAccessError) throw e;
    return error('Could not save the claim. Try again.', 500);
  } finally {
    if (!committed) await db.query('ROLLBACK').catch(() => {});
    db.release();
  }
}
