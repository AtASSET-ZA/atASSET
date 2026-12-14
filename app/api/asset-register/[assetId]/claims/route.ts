import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, isOwnerAppSession } from '../../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../../lib/asset-register-account-access';
import { getAssetRegisterItemById } from '../../../../../lib/asset-register-db';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { getDb } from '../../../../../lib/db';
import {
  blankClaim,
  claimIssue,
  maxBytes,
  todayZA,
  type ClaimHistory,
  type ClaimDetails,
} from '../../../../../lib/insurance-claims';

export const dynamic = 'force-dynamic';
type Context = { params: { assetId: string } };
const headers = { 'Cache-Control': 'private, no-store' };
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers });
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function scope(context: Context) {
  const session = await getServerSession({ requireActive: true });
  const { assetId } = await context.params;
  if (!session || isOwnerAppSession(session) || !(await getAssetRegisterAccountAccess(session)))
    return error('Sign in to your register.', 403);
  if (!uuid.test(assetId) || !(await getAssetRegisterItemById(session.user.id, assetId)))
    return error('Asset unavailable.', 404);
  return [session.user.id, assetId];
}
const select =
  'SELECT revision, confirmed_on::text AS confirmed, claims FROM asset_claim_history WHERE owner_id=$1 AND asset_id=$2';
export async function GET(request: NextRequest, context: Context) {
  const keys = await scope(context);
  if (keys instanceof Response) return keys;
  const file = request.nextUrl.searchParams.get('file');
  if (file !== null) {
    if (!uuid.test(file)) return error('Invalid file.');
    const result = await getDb().query(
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
  const result = await getDb().query<ClaimHistory>(select, keys);
  return NextResponse.json(result.rows[0] ?? { revision: 0, confirmed: null, claims: [] }, { headers });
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
export async function PUT(request: NextRequest, context: Context) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin))
    return error('Invalid origin.', 403);
  const keys = await scope(context);
  if (keys instanceof Response) return keys;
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
  let committed = false;
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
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
      if (id && !existing) return error('Claim unavailable.', 404);
      const claimId = existing?.id ?? randomUUID();
      history.claims = history.claims.filter((c) => c.id !== claimId);
      const retained =
        action === 'save' ? (existing?.files.filter((f) => form.getAll('keep').includes(f.id)) ?? []) : [];
      if (action === 'save' && data) {
        const issue = claimIssue(data);
        if (issue) return error(issue);
        const files = [...retained, ...uploads.map(({ id, name }) => ({ id, name }))];
        if (files.length > 20) return error('Keep up to 20 files per claim.');
        history.claims.unshift({ ...data, id: claimId, files });
        history.claims.sort((a, b) => b.date.localeCompare(a.date));
        history.confirmed = null;
      } else if (action !== 'remove' || existing?.status !== 'Draft') return error('Invalid claim action.');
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
    return NextResponse.json(history, { headers });
  } catch {
    return error('Could not save the claim. Try again.', 500);
  } finally {
    if (!committed) await db.query('ROLLBACK').catch(() => {});
    db.release();
  }
}
