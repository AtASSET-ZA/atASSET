import { randomUUID } from 'node:crypto';
import { getDb } from './db';
import { ensureSharedAssetActivity, recordSharedAssetActivity } from './shared-asset-activity';
import { createAccountDocument, ensureAccountDocumentTables, removeUnusedAccountDocumentUpload } from './account-documents';
import { createAssetRegisterUpload } from './asset-register-uploads';
import { validatePublicInvoiceFiles } from './public-invoice-drop-security';
import { ensureSharingFoundation, recordSharingUsage } from './sharing-foundation';
import { contributionScope, type ContributionTarget } from './shared-asset-contributions';
import { ensureMyInvoiceTables } from './my-invoices';

export type SharedInvoice = {id:string; documentId:string; title:string; sender:string; asset:string; date:string; possibleMatch:boolean};

export async function uploadSharedInvoice(target:ContributionTarget, form:FormData) {
  const scope=await contributionScope(target,'addCosts','upload');
  const key=String(form.get('requestId') || '');
  const reference=String(form.get('reference') || '').trim();
  const file=form.get('file');
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key) || reference.length>120 ||
    !file || typeof file==='string' || form.has('draft')) throw Error('Choose one invoice photo or PDF.');
  const [validated]=await validatePublicInvoiceFiles([file]);
  await Promise.all([ensureSharingFoundation(),ensureSharedAssetActivity()]);
  const upload=await createAssetRegisterUpload({userId:scope.ownerId,file,category:'account-document'});
  try {
    const sender=scope.user.name || scope.user.email;
    const title=reference ? 'Invoice '+reference : validated.fileName;
    await createAccountDocument(scope.ownerId,{
      requestKey:'shared-invoice:'+scope.user.id+':'+key,assetIds:[scope.assetId],documentType:'invoice-proof-of-purchase',
      title,notes:'Uploaded by '+sender,uploadId:upload.id,fileName:validated.fileName,
      contentType:validated.contentType,byteSize:validated.byteSize,
    },{
      before:async client=>{await scope.lock(client);},
      after:async(client,documentId)=>{
        await recordSharedAssetActivity(client,{id:randomUUID(),ownerId:scope.ownerId,assetId:scope.assetId,
          actorId:scope.user.id,actorName:sender,action:'Invoice uploaded',after:{documentId,reference}});
        const base={accountId:scope.user.id,actorId:scope.user.id,assetId:scope.assetId,token:scope.token};
        await recordSharingUsage({...base,metric:'upload',eventKey:upload.id,bytes:upload.byteSize},client);
        await recordSharingUsage({...base,metric:'contribution',eventKey:'invoice:'+documentId},client);
      }
    });
  } catch(error) {
    await removeUnusedAccountDocumentUpload(scope.ownerId,upload.id).catch(()=>{});
    throw error;
  }
}

const pending = `from shared_asset_activity s
  join account_documents d on d.user_id=s.owner_id and d.id::text=s.after_data->>'documentId' and d.deleted_at is null
  join account_document_asset_links l on l.document_id=d.id and l.asset_id=s.asset_id
  join asset_register_items a on a.id=s.asset_id and a.user_id=s.owner_id
  where s.owner_id=$1 and s.action='Invoice uploaded' and not exists (
    select 1 from shared_asset_activity r where r.owner_id=s.owner_id and r.asset_id=s.asset_id
      and r.action='Invoice reviewed' and r.after_data->>'submission'=s.id::text)`;

export async function sharedInbox(owner:string, countOnly:boolean) {
  await Promise.all([ensureSharedAssetActivity(),ensureAccountDocumentTables()]);
  if(countOnly) return {count:Number((await getDb().query('select count(*) '+pending,[owner])).rows[0].count),files:[]};
  await ensureMyInvoiceTables();
  const {rows}=await getDb().query<SharedInvoice>(`select s.id,d.id as "documentId",d.title,s.actor_name as sender,
    a.title as asset,to_char(s.created_at at time zone 'Africa/Johannesburg','YYYY-MM-DD') as date,
    exists(select 1 from asset_invoices i where i.user_id=s.owner_id and i.asset_register_item_id=s.asset_id
      and (i.created_by_dealer_user_id is null or i.owner_storage_status in ('owner','approved'))
      and lower(trim(i.invoice_number))=nullif(lower(s.after_data->>'reference'),'')) as "possibleMatch"
    ${pending} order by s.created_at desc`,[owner]);
  return {count:rows.length,files:rows};
}

// A review archives only the inbox row. The original invoice stays in Documents.
export async function reviewSharedInvoice(owner:string,id:string) {
  if(!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const result=await getDb().query(`insert into shared_asset_activity
    (id,owner_id,asset_id,actor_id,actor_name,action,after_data)
    select gen_random_uuid(),s.owner_id,s.asset_id,s.owner_id,'Owner','Invoice reviewed',jsonb_build_object('submission',s.id)
    ${pending} and s.id::text=$2 returning id`,[owner,id]);
  return !!result.rows.length;
}
