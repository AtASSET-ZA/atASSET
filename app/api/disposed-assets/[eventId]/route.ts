import { disposalDateError } from '../../../../lib/disposal-rules';
import { withdrawAssetAdverts } from '../../../../lib/marketplace-withdrawal';
import { ensureFuelLedgerTables } from '../../../../lib/fuel-ledger';
import { ensureCostBudgetTables } from '../../../../lib/cost-budgets';
import { disposedAssetDeletion } from '../../../../lib/disposed-asset-deletion';
import {readDisposalSubmission, withDisposalDocuments, DisposalAttachmentError} from '../../../../lib/disposal-attachment-save';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, isAdminSupportSession } from '../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { getDb } from '../../../../lib/db';
import { isTrustedRequestOrigin } from '../../../../lib/trusted-request-origin';
import { getAccountDocument } from '../../../../lib/account-documents';
import { ensureAssetLifecycleSchema } from '../../../../lib/asset-lifecycle';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
class ValidationError extends Error {}
export async function POST(request:NextRequest,{params}:{params:{eventId:string}}) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return new Response(null,{status:403});
  const session = await getServerSession({requireActive:true,allowBusinessWorkspace:true});
  const access = await getAssetRegisterAccountAccess(session);
  if (!session || !access) return new Response(null,{status:403});
  let submission;
  try { submission = await readDisposalSubmission(request); }
  catch (error) {return NextResponse.json({ok:false,error:error instanceof DisposalAttachmentError ? error.message : 'Invalid disposal submission.'},{status:400});}
  const body = submission.body;
  if (submission.attachments && body.action !== 'edit' && body.action !== 'attach') return new Response(null,{status:400});
  if (!body || !uuid.test(params.eventId)) return new Response(null,{status:400});
  const owner = session.user.id;
  await ensureAssetLifecycleSchema();
  if (body.action === 'delete-preview' || body.action === 'delete') {
    await ensureCostBudgetTables();
    await ensureFuelLedgerTables();
  }
  try {
    const result = await withDisposalDocuments(submission, owner, {kind:'event', id:params.eventId}, Boolean(access.profile?.meteredBusiness), async saveDocuments => {
      const client = await getDb().connect();
      try {
        await client.query('BEGIN');
        // A claimed record belongs to the seller as a historical receipt. Never lock or edit the buyer's asset.
        const receipt = await client.query("SELECT *,xmin::text AS version,asset_register_item_id AS asset_id FROM asset_lifecycle_events WHERE id=$1 AND owner_user_id=$2 AND event_type='disposed' AND transfer_status='claimed' AND asset_snapshot_json->>'sellerCopy' IS DISTINCT FROM 'true' FOR UPDATE",[params.eventId,owner]);
        const result = receipt.rows.length ? receipt : await client.query(`SELECT e.*, e.xmin::text AS version, a.id AS asset_id FROM asset_lifecycle_events e
          JOIN asset_register_items a ON a.id=e.asset_register_item_id AND a.user_id=e.owner_user_id
          WHERE e.id=$1 AND e.owner_user_id=$2 AND e.event_type='disposed' AND a.lifecycle_state IN ('disposed','transfer_pending')
          AND e.id=(SELECT id FROM asset_lifecycle_events WHERE owner_user_id=$2 AND asset_register_item_id=a.id
            AND event_type='disposed' ORDER BY created_at DESC,id DESC LIMIT 1) FOR UPDATE OF e,a`,[params.eventId,owner]);
        const event = result.rows[0];
        if (!event) throw new ValidationError('This asset is no longer in your disposed register.');
        let token: string | undefined;
        if (body.action==='delete-preview' || body.action==='delete') {
          if (receipt.rows.length) throw new ValidationError('Open your historical copy before deleting it.');
          if (body.version !== event.version) throw new ValidationError('This disposal changed. Reopen Manage to review it.');
          const deleting = body.action==='delete';
          if (deleting && body.typedConfirmation !== 'DELETE') throw new ValidationError('Type DELETE to confirm deletion.');
          if (deleting && typeof body.confirmation !== 'string') throw new ValidationError('Review the deletion details first.');
          const result = await disposedAssetDeletion(client,{owner,asset:event.asset_id,version:event.version},deleting && typeof body.confirmation === 'string' ? body.confirmation : undefined);
          if (!deleting) {
            await client.query('COMMIT');
            return {ok:true as const, preview:result.preview};
          }
          if (!result.deleted) throw new ValidationError('The records or files changed. Reopen the confirmation.');
        } else if (body.action==='retain') {
          if (!receipt.rows.length || event.version!==body.version) throw new ValidationError('Refresh the register and open this asset again.');
          const {retainSellerSnapshot}=await import('../../../../lib/retained-disposal');
          event.asset_id=await retainSellerSnapshot(client,owner,event);
        } else if (body.action==='restore') {
          if (body.typedConfirmation !== 'RESTORE') throw new ValidationError('Type RESTORE to confirm restoration.');
          if (event.transfer_status==='claimed') throw new ValidationError('The asset has been transferred to another account.');
          if (event.transfer_offer_id) {
            await client.query("UPDATE asset_transfer_offers SET status='cancelled',cancelled_at=now(),updated_at=now() WHERE id=$1 AND seller_user_id=$2 AND status='pending'",[event.transfer_offer_id,owner]);
          }
          await client.query("UPDATE asset_lifecycle_events SET event_type='disposal_reversed',transfer_status=CASE WHEN transfer_status='pending' THEN 'cancelled' ELSE transfer_status END WHERE id=$1",[event.id]);
          await client.query("UPDATE asset_register_items SET lifecycle_state='active',marketplace_status='withdrawn',updated_at=now() WHERE user_id=$1 AND id=$2",[owner,event.asset_id]);
          await withdrawAssetAdverts(client, owner, event.asset_id);
          await client.query('DELETE FROM disposal_record_shares WHERE event_id=$1',[event.id]);
        } else if (body.action==='attach') {
          if (!saveDocuments || body.version !== event.version || body.reason !== event.reason) {
            throw new ValidationError('This disposal changed. Reopen its documents and try again.');
          }
        } else if (body.action==='edit') {
          if (body.version !== undefined && body.version !== event.version) throw new ValidationError('This disposal changed. Reopen its details before saving.');
          const reason=body.reason ?? event.reason;
          if (reason!==event.reason && (!['sold','traded_in','scrapped','written_off','stolen','donated','transferred','other'].includes(reason) || event.transfer_offer_id || ['pending','claimed'].includes(event.transfer_status))) {
            throw new ValidationError('This outcome cannot be changed for this disposal.');
          }
          const previousInfluence=event.aim4price_outcome_influence ?? event.aim4price_sale_influence ?? null;
          const impactRequired=['sold','traded_in','scrapped'].includes(reason);
          const influence=impactRequired ? (body.influence===undefined ? previousInfluence : body.influence) : null;
          if (impactRequired && influence !== null && !['yes','no','unsure'].includes(influence)) {
            throw new ValidationError('Choose whether atASSET helped with this outcome.');
          }
          const day=String(body.day ?? '');
          const dateError = disposalDateError(day);
          if (dateError) throw new ValidationError(dateError);
          const amount=body.amount;
          if (amount!==null && (typeof amount!=='number'||!Number.isFinite(amount)||amount<0||amount>=1e12)) throw new ValidationError('Enter a valid disposal amount.');
          const doc=String(body.documentId||'');
          if (doc && doc!==event.source_document_reference && (!uuid.test(doc) || !(await getAccountDocument(owner,doc))?.assetLinks.some(a=>a.id===event.asset_id))) throw new ValidationError('Select an invoice linked to this asset.');
          await client.query('UPDATE asset_lifecycle_events SET effective_date=$2,amount_ex_vat=$3,note=$4,source_document_reference=$5,reason=$6,aim4price_outcome_influence=$7,aim4price_sale_influence=$8 WHERE id=$1',[event.id,day,amount,String(body.note||'').slice(0,4000),doc||null,reason,influence,reason==='sold' ? influence : null]);
        } else if (body.action==='share' || body.action==='revoke') {
          const email=String(body.email||'').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) throw new ValidationError('Enter the recipient’s atASSET email address.');
          if (body.action==='revoke') await client.query('DELETE FROM disposal_record_shares WHERE event_id=$1 AND recipient_email=$2',[event.id,email]);
          else {
            const share=await client.query(`INSERT INTO disposal_record_shares(event_id,recipient_email,document_id) VALUES($1,$2,$3)
              ON CONFLICT(event_id,recipient_email) DO UPDATE SET document_id=excluded.document_id RETURNING token`,[event.id,email,body.includeInvoice && uuid.test(event.source_document_reference||'') ? event.source_document_reference : null]);
            token=share.rows[0].token;
          }
        } else throw new ValidationError('Unknown disposal action.');
        await client.query(`INSERT INTO access_audit_events(owner_user_id,actor_user_id,event_type,entity_type,entity_id,metadata_json,created_at)
          VALUES ($1,$5,$2,'asset_register_item',$3,$4::jsonb,now())`,[owner,'asset_disposal_'+body.action,event.asset_id,JSON.stringify({
            eventId:event.id,previousReason:event.reason,previousDate:event.effective_date,previousAmount:event.amount_ex_vat,
            ...(body.action==='edit' ? {
              reason:body.reason ?? event.reason,disposalDate:body.day,disposalAmountExVat:body.amount,
              noteChanged:(event.note || '')!==String(body.note||'').slice(0,4000),
              feedbackChanged:body.influence!==undefined && body.influence!==(event.aim4price_outcome_influence ?? event.aim4price_sale_influence ?? null),
              documentChanged:Boolean(saveDocuments) || (body.documentId || '')!==(event.source_document_reference || ''),
            } : {}),
          }),isAdminSupportSession(session) ? session.adminSupport.adminUserId : owner]);
        const response = {ok:true as const,token};
        await saveDocuments?.(client, event.id, event.asset_id, response, event.transfer_status === 'claimed');
        await client.query('COMMIT');
        return response;
      } catch(error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {client.release();}
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof DisposalAttachmentError) return NextResponse.json({ok:false,error:error.message},{status:409});
    if (error instanceof Error && error.message === 'Your monthly Business credits have been used.') return NextResponse.json({ok:false,error:error.message},{status:402});
    if (error instanceof ValidationError) return NextResponse.json({error:error.message},{status:409});
    if (body.action === 'delete-preview' || body.action === 'delete') {
      console.error('Disposed asset deletion request failed', body.action, error);
      return NextResponse.json({ok:false,error:body.action === 'delete-preview'
        ? 'Couldn’t load the list of records and files.' : 'Couldn’t complete the deletion.'},{status:500});
    }
    throw error;
  }
}
