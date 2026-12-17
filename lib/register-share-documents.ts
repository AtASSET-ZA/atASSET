import {createHash} from 'node:crypto';
import {getAssetRegisterItemsByRefs, type AssetRegisterItem} from './asset-register-db';
import {getDb} from './db';
import {ensureAccountDocumentTables} from './account-documents';
import {documentForAudience,type Audience} from './register-paperwork';

export async function embeddedShareDocuments(owner:string,ids:string[],audience:Audience,loadedAssets?:AssetRegisterItem[]) {
  const assets=loadedAssets ?? await getAssetRegisterItemsByRefs(ids.map(assetId=>({userId:owner,assetId})),'available');
  const candidates=assets.flatMap(asset=>asset.documents.flatMap(doc=>{
    const category=doc.category==='accounting'?'tax-accounting':doc.category==='licensing'?'licence':doc.category;
    const match=/^\/api\/asset-register\/uploads\/([A-Za-z0-9_-]+)$/.exec(doc.url);
    if(!match || !documentForAudience(audience,category,doc.documentType))return [];
    const uploadId=match[1];
    const hash=createHash('sha256').update(JSON.stringify([owner,asset.id,doc.id,uploadId])).digest('hex');
    const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
    return [{id,uploadId,category,fileName:doc.fileName,contentType:doc.contentType,byteSize:doc.byteSize,title:doc.fileName,documentType:doc.documentType,assetId:asset.id}];
  }));
  if(!candidates.length)return [];
  const db=getDb();
  const catalogs=await db.query("SELECT to_regclass('public.asset_register_uploads') IS NOT NULL AS legacy,to_regclass('public.asset_register_bucket_uploads') IS NOT NULL AS bucket");
  const owned=new Set<string>();
  const uploads=candidates.map(d=>d.uploadId);
  for(const [enabled,table] of [[catalogs.rows[0].legacy,'asset_register_uploads'],[catalogs.rows[0].bucket,'asset_register_bucket_uploads']] as const){
    if(enabled){
      const result=await db.query(`SELECT id::text FROM public.${table} WHERE user_id=$1 AND id::text=ANY($2::text[])`,[owner,uploads]);
      for(const row of result.rows)owned.add(row.id);
    }
  }
  return candidates.filter(d=>owned.has(d.uploadId));
}

export async function eligibleShareDocuments(owner:string,ids:string[],audience:Audience,asAt?:string,loadedAssets?:AssetRegisterItem[],preview=false) {
  await ensureAccountDocumentTables();
  const {rows}=await getDb().query(`SELECT d.id,d.title,d.file_name,d.category,d.document_type,l.asset_id FROM account_documents d
    JOIN account_document_asset_links l ON l.document_id=d.id JOIN asset_register_items a ON a.id::text=l.asset_id AND a.user_id=d.user_id
    WHERE d.user_id=$1 AND l.asset_id=ANY($2::text[]) AND d.deleted_at IS NULL
      ${asAt ? "AND greatest(d.updated_at,l.created_at) < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')" : ''}
      ORDER BY d.title,d.id`,asAt?[owner,ids,asAt]:[owner,ids]);
  const vault=rows.filter(row=>documentForAudience(audience,row.category,row.document_type))
    .map(row=>({id:String(row.id),title:String(row.title || row.file_name),category:row.category,documentType:row.document_type,assetId:String(row.asset_id),...(preview ? {preview:'/api/documents/'+encodeURIComponent(row.id)+'/download',fileName:row.file_name} : {})}));
  const embedded=asAt ? [] : await embeddedShareDocuments(owner,ids,audience,loadedAssets);
  return [...vault,...embedded.map(({id,title,assetId,category,documentType,uploadId,fileName})=>({
    id,title,assetId,category,documentType,...(preview ? {preview:'/api/asset-register/uploads/'+encodeURIComponent(uploadId),fileName} : {})
  }))];
}

export async function validateLicenceDocumentSelection(owner:string, assetIds:string[], documentIds:string[], loadedAssets?:AssetRegisterItem[], audience:Audience = 'Licence renewal partner') {
  if (!documentIds.length) return;
  const documents=await eligibleShareDocuments(owner,assetIds,audience,undefined,loadedAssets);
  const eligible=new Set(documents.map(doc=>doc.id));
  if (documentIds.some(id=>!eligible.has(id))) throw new Error(audience==='Owner' ? 'Choose files still linked to the selected assets.' : 'Choose current '+(audience==='Accountant' ? 'accounting' : audience==='Financier' ? 'finance' : audience==='Insurer' ? 'insurance' : 'licence')+' documents belonging to the shared assets.');
}

/** Claim evidence lives separately from the document vault. Never list draft files. */
export async function recordedClaimFiles(owner:string,ids:string[]) {
  const {rows}=await getDb().query<{id:string;assetId:string;title:string}>(`
    SELECT f.id, h.asset_id AS "assetId", attachment->>'name' AS title
    FROM asset_claim_history h
    CROSS JOIN LATERAL jsonb_array_elements(h.claims) c
    CROSS JOIN LATERAL jsonb_array_elements(c->'files') attachment
    JOIN asset_claim_files f ON f.id::text=attachment->>'id' AND f.claim_id::text=c->>'id'
      AND f.owner_id=h.owner_id AND f.asset_id=h.asset_id
    WHERE h.owner_id=$1 AND h.asset_id=ANY($2::uuid[]) AND c->>'status'<>'Draft'
    ORDER BY title, f.id`,[owner,ids]);
  return rows.map(row=>({...row,category:'claim-attachment'}));
}

export async function validateClaimFiles(owner:string,ids:string[],selected:string[]) {
  const available=new Set((await recordedClaimFiles(owner,ids)).map(file=>file.id));
  if(selected.some(id=>!available.has(id))) throw Error('Review your selection. A claim attachment is no longer available.');
}
