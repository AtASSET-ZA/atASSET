import {financierActions} from '../../../../lib/financier-permissions';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { ensureGuestLeadSchema } from '../../../../lib/guest-lead-schema';
import { getDb } from '../../../../lib/db';
import { parseShareAssetIds } from '../../../../lib/asset-share-snapshot';
import { requireBusinessOrigin, businessBody } from '../../../../lib/business-network-api';
import { normalizeExternalPermissions } from '../../../../lib/external-share-permissions';
import { audiences, specialistActions, licenceShareActions, parseLicenceDocumentIds } from '../../../../lib/register-paperwork';
import { hashAssetSharePassword, liveShareOwnershipSql, originalReportAssetsLiveSql } from '../../../../lib/asset-share-links';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
    const session = await getServerSession({ allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        const ids = parseShareAssetIds(request.nextUrl.searchParams.getAll('assetId'));
        const umbrella = request.nextUrl.searchParams.get('umbrellaId') || null;
        if (umbrella && !/^[0-9a-f-]{36}$/i.test(umbrella))
            throw Error('Invalid asset group.');
        const filter = request.nextUrl.searchParams.get('filter') || 'all';
        const after = request.nextUrl.searchParams.get('after');
        const through = request.nextUrl.searchParams.get('through');
        const start = Number(request.nextUrl.searchParams.get('start') ?? '1');
        if (!['all','active','revoked'].includes(filter) || !Number.isSafeInteger(start) || start < 1 ||
            [after,through].some(token=>token!==null && !/^[A-Za-z0-9_-]{43}$/.test(token)))
            return NextResponse.json({error:'Invalid history page.'},{status:400});
        return await historyPage(session.user.id, ids, umbrella, filter, after, through, start);
    } catch {
        return NextResponse.json({ error: 'Select saved assets to view sharing history.' }, { status: 400 });
    }
}

async function historyPage(owner:string, ids:string[], umbrella:string|null, filter:string, after:string|null, through:string|null, start:number) {
    try {
        await ensureGuestLeadSchema();
        // A numbered jump stays in the same list even if newer links are created.
        // Retain the existing cursor for clients walking the history sequentially.
        const result = await getDb().query(`WITH matching AS (
          SELECT token,created_at,revoked_at FROM asset_share_links
          WHERE user_id=$1 AND history_deleted_at IS NULL
            AND (asset_ids && $2::uuid[] OR ($3::uuid IS NOT NULL AND umbrella_id=$3::uuid))
            AND ($6::text IS NULL OR (created_at,token) <=
              (SELECT created_at,token FROM asset_share_links WHERE token=$6 AND user_id=$1))
        ), totals AS (
          SELECT count(*)::int AS total, (count(*) FILTER (WHERE revoked_at IS NULL))::int AS active,
            (SELECT token FROM matching ORDER BY created_at DESC,token DESC LIMIT 1) AS newest
          FROM matching
        ), ranked AS (
          SELECT token, created_at, row_number() OVER (ORDER BY created_at DESC,token DESC)::int AS position
          FROM matching WHERE $4='all' OR ($4='active')=(revoked_at IS NULL)
        ), batch AS (
          SELECT * FROM ranked WHERE position >= $7::bigint AND ($5::text IS NULL OR (created_at,token) <
            (SELECT created_at,token FROM asset_share_links WHERE token=$5 AND user_id=$1))
          ORDER BY created_at DESC,token DESC LIMIT 5
        )
        SELECT totals.*, b.position, s.token,s.asset_ids,
    EXISTS(SELECT 1 FROM share_tracking_restores t WHERE t.token=s.token AND t.revoked_at=s.revoked_at) AS restore_tracking,
    s.lead_details->>'assetLinkAccess' AS access_mode,s.lead_details->'permissionSelection' AS permission_selection,lead_details->'includeInsuranceAssetValue' AS show_valuation,lead_details->'documentIds' AS document_ids,lead_details->'claimFileIds' AS claim_file_ids,s.created_at,revoked_at,umbrella_name,(password_hash IS NOT NULL) AS protected,
    coalesce(include_photos,EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(snapshot)='array' THEN snapshot ELSE '[]'::jsonb END) item
      WHERE jsonb_typeof(item->'photoUrls')='array' AND item->'photoUrls'<>'[]'::jsonb)) AS include_photos,
    (lead_details->'financeSharingVersion') AS finance_sharing_version,(lead_details->'includeFinanceFigures') AS include_finance_figures, (lead_details->'includeGroupFigures') AS include_group_figures,
    lead_details->>'audience' AS audience,lead_details->'roleActions' AS role_actions,
    lead_details->'downloadReports' AS download_reports,lead_details->'permissions' AS permissions,lead_details->>'recipientName' AS recipient_name,lead_details->>'recipientEmail' AS recipient_email
    FROM totals LEFT JOIN batch b ON true LEFT JOIN asset_share_links s ON s.token=b.token
    ORDER BY b.position`, [owner, ids, umbrella, filter, after, through, start]);
        const {total,active,newest} = result.rows[0];
        const counts = {all:total,active,revoked:total-active};
        const rows = result.rows.filter(r=>r.token).map(({total,active,newest,...row})=>row);
        const size = filter==='all' ? total : filter==='active' ? active : total-active;
        return NextResponse.json({ counts, newest, shares: rows.map(row=>row.audience==='Financier' ? {...row,role_actions:financierActions({roleActions:row.role_actions,documentIds:row.document_ids,includeFinanceFigures:row.include_finance_figures,financeSharingVersion:row.finance_sharing_version})} : row), hasMore: (rows.at(-1)?.position ?? 0) < size }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    catch {
        return NextResponse.json({ error: 'Unable to load sharing history. Please try again.' }, { status: 500 });
    }
}

// Restore only the revocation the owner saw. Keep the token, password and recipient exclusions.
export async function POST(request: NextRequest) {
    const session = await getServerSession({ requireActive: true, allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        requireBusinessOrigin(request);
        const { token, revokedAt } = await businessBody(request);
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
            typeof revokedAt !== 'string' || !Number.isFinite(Date.parse(revokedAt)))
            return NextResponse.json({ error: 'Choose a revoked link.' }, { status: 400 });
        await ensureGuestLeadSchema();
        const {restoreWithTracking}=await import('../../../../lib/received-grants');
        const restored=await restoreWithTracking(session.user.id,token,async client=>{
          const result = await client.query(`UPDATE asset_share_links AS s SET revoked_at=NULL
            WHERE s.token=$1 AND s.user_id=$2 AND s.history_deleted_at IS NULL
              AND s.revoked_at IS NOT NULL AND date_trunc('milliseconds',s.revoked_at)=$3::timestamptz
              AND NOT EXISTS (SELECT 1 FROM business_network_requests r
                  WHERE r.live_share_token=s.token AND r.revoked_at IS NOT NULL)
              AND ${liveShareOwnershipSql()} AND ${originalReportAssetsLiveSql()}
            RETURNING token`, [token, session.user.id, new Date(revokedAt)]);
          return result.rows.length>0;
        });
        if (!restored)
            return NextResponse.json({ error: 'This link or its assets have changed. Reopen sharing history to check access.' }, { status: 409 });
        return NextResponse.json({ ok: true });
    } catch (err) {
        if ((err as {code?:string})?.code === '23505')
            return NextResponse.json({ error: 'A replacement link is already active. Use that link instead.' }, { status: 409 });
        return NextResponse.json({ error: 'Unable to restore this link.' }, { status: 400 });
    }
}

/** Remove a revoked link from its owner's History, retaining its denial and audit records. */
export async function DELETE(request: NextRequest) {
    const session = await getServerSession({ allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        requireBusinessOrigin(request);
        const { token } = await businessBody(request);
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
            return NextResponse.json({ error: 'Choose a valid shared link.' }, { status: 400 });
        await ensureGuestLeadSchema();
        const result = await getDb().query(`WITH removed AS (UPDATE asset_share_links
            SET history_deleted_at=coalesce(history_deleted_at,now())
            WHERE token=$1 AND user_id=$2 AND revoked_at IS NOT NULL RETURNING token
          ), cleared AS (
            DELETE FROM share_tracking_restores WHERE token IN (SELECT token FROM removed)
          ) SELECT token FROM removed`, [token, session.user.id]);
        if (!result.rows.length)
            return NextResponse.json({ error: 'Only your revoked links can be deleted from History.' }, { status: 409 });
        return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Unable to delete this link from History.' }, { status: 400 });
    }
}

/** Update permissions on an existing owner-controlled link without replacing its token. */
export async function PATCH(request: NextRequest) {
    const session = await getServerSession({ requireActive: true, allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        requireBusinessOrigin(request);
        const body = await businessBody(request);
        const { token, permissions } = body;
        if (body.assetLinkAccess !== undefined) {
            const {assetLinkGrant,selectedAssetLinkGrant,isAssetLinkAccess} = await import('../../../../lib/asset-link-access');
            if (!isAssetLinkAccess(body.assetLinkAccess) || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
                return NextResponse.json({error:'Choose a valid asset link and access option.'},{status:400});
            const changesPassword = Object.hasOwn(body,'password');
            if (changesPassword && body.password !== '' && (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128))
                return NextResponse.json({error:'Use a password with 8–128 characters.'},{status:400});
            const passwordHash = changesPassword ? await hashAssetSharePassword(body.password) : null;
            await ensureGuestLeadSchema();
            const db = await getDb().connect();
            try {
                await db.query('BEGIN');
                const result = await db.query(`SELECT lead_details->>'audience' AS audience,lead_details,asset_ids FROM asset_share_links
                    WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL AND history_deleted_at IS NULL FOR UPDATE`,[token,session.user.id]);
                if (!result.rows.length) {
                    await db.query('ROLLBACK');
                    return NextResponse.json({error:'This link is unavailable or has been revoked.'},{status:409});
                }
                const storedAudience = result.rows[0].audience;
                const audience = audiences.find(value=>value===storedAudience);
                if (storedAudience && !audience) throw Error('Invalid asset audience.');
                const previous=result.rows[0].lead_details;
                if (previous?.permissionSelection && body.permissionSelection===undefined)
                    throw Error('Reopen this link to review its permissions.');
                // Changing a password on an older link must not replace its bespoke grant.
                if (body.preserveAccess === true) {
                    if (previous?.permissionSelection || body.permissionSelection !== undefined ||
                        previous?.assetLinkAccess && previous.assetLinkAccess !== body.assetLinkAccess)
                        throw Error('Reopen this link to review its permissions.');
                    const updated = await db.query(`UPDATE asset_share_links
                        SET password_hash=CASE WHEN $3 THEN $4 ELSE password_hash END
                        WHERE token=$1 AND user_id=$2 RETURNING password_hash IS NOT NULL AS protected`,
                        [token,session.user.id,changesPassword,passwordHash]);
                    if (changesPassword) await db.query('DELETE FROM asset_share_sessions WHERE share_token=$1',[token]);
                    await db.query('COMMIT');
                    return NextResponse.json({permissions:previous?.permissions,protected:updated.rows[0].protected},
                        {headers:{'Cache-Control':'private, no-store'}});
                }
                const selected=body.permissionSelection===undefined ? undefined
                    : selectedAssetLinkGrant(audience,body.assetLinkAccess,body.permissionSelection);
                const shareFiles=selected?.permissionSelection.view.includes('documents') && audience && (audience==='Dealer' || specialistActions[audience]);
                const documentIds=shareFiles ? parseLicenceDocumentIds(body.documentIds ?? previous?.documentIds ?? [],audience==='Insurer') : [];
                const linkedDocuments=Boolean(documentIds.length && (body.linkedDocuments===true || previous?.linkedDocuments===true));
                if(documentIds.length) {
                    const {validateLicenceDocumentSelection}=await import('../../../../lib/register-share-documents');
                    await validateLicenceDocumentSelection(session.user.id,result.rows[0].asset_ids,documentIds,undefined,linkedDocuments ? 'Owner' : audience);
                }
                const evidence = selected && audience==='Insurer' && (body.claimFileIds!==undefined ||
                    previous?.claimFileIds!==undefined || !previous?.permissionSelection?.view?.includes('claims') ||
                    !selected.permissionSelection.view.includes('claims'))
                  ? {claimFileIds:shareFiles && selected.permissionSelection.view.includes('claims')
                    ? parseLicenceDocumentIds(body.claimFileIds ?? previous?.claimFileIds ?? [],true) : []} : {};
                if(evidence.claimFileIds?.length) {
                    const {validateClaimFiles}=await import('../../../../lib/register-share-documents');
                    await validateClaimFiles(session.user.id,result.rows[0].asset_ids,evidence.claimFileIds);
                }
                const grant = selected ? {...selected,...evidence,documentIds,linkedDocuments,
                    accountingFileAccess:audience==='Accountant' && documentIds.length>0,
                    insuranceFileAccess:audience==='Insurer' && documentIds.length>0,
                    includeInsuranceAssetValue:audience==='Insurer' && selected.permissionSelection.view.includes('valuation'),
                } : assetLinkGrant(audience,body.assetLinkAccess);
                const updated = await db.query(`UPDATE asset_share_links SET
                    lead_details=coalesce(lead_details,'{"accessMode":"signed-in"}'::jsonb) || $3::jsonb,
                    include_photos=$6, password_hash=CASE WHEN $4 THEN $5 ELSE password_hash END
                    WHERE token=$1 AND user_id=$2 RETURNING password_hash IS NOT NULL AS protected`,
                    [token,session.user.id,JSON.stringify(grant),changesPassword,passwordHash,selected?.permissionSelection.view.includes('photos') ?? true]);
                if (changesPassword) await db.query('DELETE FROM asset_share_sessions WHERE share_token=$1',[token]);
                await db.query('COMMIT');
                return NextResponse.json({permissions:grant.permissions,permissionSelection:selected?.permissionSelection,protected:updated.rows[0].protected},{headers:{'Cache-Control':'private, no-store'}});
            } catch (error) {
                await db.query('ROLLBACK');
                throw error;
            } finally { db.release(); }
        }
        const editsSpecialist = Object.hasOwn(body, 'roleActions') || Object.hasOwn(body, 'downloadReports') || Object.hasOwn(body,'includePhotos');
        const finance=body.audience==='Financier';
        const audience = finance ? 'Financier' : body.audience==='Accountant' ? 'Accountant' : 'Licence renewal partner';
        const roleActions = audience!=='Licence renewal partner' ? Object.keys(specialistActions[audience]!).filter(key=>Array.isArray(body.roleActions) && body.roleActions.includes(key)) : licenceShareActions(body.roleActions);
        if (finance && (typeof body.includeFinanceFigures!=='boolean' || typeof body.includeGroupFigures!=='boolean' || (roleActions.includes('statement') && !body.includeFinanceFigures)))
            return NextResponse.json({error:'Choose valid finance permissions.'},{status:400});
        const documentIds = body.documentIds===undefined ? undefined : parseLicenceDocumentIds(body.documentIds);
        if (documentIds && !editsSpecialist) return NextResponse.json({error:'Choose a specialist share.'},{status:400});
        const validSelection = Array.isArray(body.roleActions)
            && new Set(body.roleActions).size === body.roleActions.length
            && body.roleActions.every(action => action==='history' || (audience==='Licence renewal partner' && action==='updateAsset') || roleActions.includes(action));
        if (editsSpecialist && (permissions || (Object.hasOwn(body,'includePhotos') && typeof body.includePhotos!=='boolean') || !validSelection || typeof body.downloadReports !== 'boolean'))
            return NextResponse.json({ error: 'Choose valid share permissions.' }, { status: 400 });
        const changesPassword = Object.prototype.hasOwnProperty.call(body, 'password');
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || (!permissions && !changesPassword && !editsSpecialist) || permissions && (typeof permissions !== 'object' || Array.isArray(permissions)))
            return NextResponse.json({ error: 'Choose a valid shared link and permissions.' }, { status: 400 });
        if (changesPassword && body.password !== '' && (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128))
            return NextResponse.json({ error: 'Use a password with 8–128 characters, or leave it blank to remove protection.' }, { status: 400 });
        const passwordHash = changesPassword ? await hashAssetSharePassword(body.password) : undefined;
        const normalized = permissions ? normalizeExternalPermissions(permissions) : null;
        // Only the capabilities exposed by the settings picker can change. Preserve
        // report delivery, recipient identity, approval mode and direct-update policy.
        const { reports, documents, allReports, directUpdates, ...editable } = normalized || {};
        await ensureGuestLeadSchema();
        if (documentIds?.length) {
            const share = await getDb().query("SELECT asset_ids FROM asset_share_links WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL AND lead_details->>'audience'=$3",[token,session.user.id,audience]);
            if (!share.rows.length) return NextResponse.json({error:'This specialist share is unavailable.'},{status:409});
            const {validateLicenceDocumentSelection}=await import('../../../../lib/register-share-documents');
            await validateLicenceDocumentSelection(session.user.id,share.rows[0].asset_ids,documentIds,undefined,audience);
        }
        const result = await getDb().query(`UPDATE asset_share_links
            SET lead_details=CASE WHEN $7::boolean THEN lead_details || $8::jsonb
                WHEN $3::boolean AND coalesce(lead_details->>'audience','Dealer') IN ('Owner','Dealer') THEN jsonb_set(
                coalesce(lead_details, '{"accessMode":"owner-approval"}'::jsonb),
                '{permissions}', coalesce(lead_details->'permissions','{}'::jsonb) || $4::jsonb) ELSE lead_details END,
                include_photos=coalesce($9::boolean,include_photos),
                password_hash=CASE WHEN $5::boolean THEN $6 ELSE password_hash END
            WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL AND history_deleted_at IS NULL
              AND (NOT ($3::boolean OR $7::boolean) OR lead_details->>'assetLinkAccess' IS NULL)
              AND (NOT $7::boolean OR lead_details->>'audience'=$10)
              AND (NOT $11::boolean OR (lead_details->'roleActions' ? 'viewDocuments' AND NOT (lead_details ? 'documentIds')))
              AND (NOT $3::boolean OR coalesce(lead_details->>'audience','Dealer') NOT IN ('Licence renewal partner','Financier','Accountant'))
            RETURNING lead_details->'roleActions' AS role_actions,lead_details->'downloadReports' AS download_reports,lead_details->'permissions' AS permissions,(password_hash IS NOT NULL) AS protected`, [token, session.user.id, !!normalized, JSON.stringify(editable), changesPassword, passwordHash||null, editsSpecialist, JSON.stringify({roleActions,downloadReports:body.downloadReports,...(documentIds ? {documentIds} : {}),...(finance ? {financeSharingVersion:2,includeFinanceFigures:body.includeFinanceFigures,includeGroupFigures:body.includeGroupFigures} : {})}),editsSpecialist ? body.includePhotos ?? null : null,audience,finance && roleActions.includes('viewDocuments')]);
        if (!result.rows.length)
            return NextResponse.json({ error: 'This link is unavailable or its access has been revoked.' }, { status: 409 });
        if(changesPassword)await getDb().query('DELETE FROM asset_share_sessions WHERE share_token=$1',[token]);
        return NextResponse.json({ permissions: normalizeExternalPermissions(result.rows[0].permissions), roleActions: audience!=='Licence renewal partner' ? roleActions : licenceShareActions(result.rows[0].role_actions), downloadReports: result.rows[0].download_reports === true, protected:result.rows[0].protected }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Unable to update link settings. Please try again.' }, { status: 400 });
    }
}
