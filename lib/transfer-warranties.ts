import type { PoolClient } from 'pg';
import { createAssetRegisterUpload, resolveAssetRegisterUploadBytes } from './asset-register-uploads';

// Vault files may belong to several assets. Give the recipient an independent
// file, with no seller notes, disposal links or links to unrelated equipment.
export async function stageWarranties(client: PoolClient, seller: string, buyer: string, asset: string, staged: string[], destination=asset) {
  const {rows} = await client.query<{
    upload_id:string; file_name:string; expiry_date:string|null;
  }>(`SELECT d.upload_id, d.file_name, d.expiry_date::text
      FROM public.account_documents d
      JOIN public.account_document_asset_links l ON l.document_id=d.id
      WHERE d.user_id=$1 AND l.asset_id=$2 AND d.deleted_at IS NULL
        AND d.category='warranty' AND (d.document_type='warranty-certificate' OR d.document_type IS NULL)
        AND d.disposal_event_id IS NULL AND d.disposal_reason IS NULL
      ORDER BY d.id FOR SHARE OF d,l`, [seller,asset]);
  for (const doc of rows) {
    const file = await resolveAssetRegisterUploadBytes(doc.upload_id);
    if (file.status !== 'ready') throw new Error('TRANSFER_WARRANTY_UNAVAILABLE');
    // Stage under the sender. Ownership moves in the claim transaction.
    const copy = await createAssetRegisterUpload({
      userId:seller, category:'account-document',
      file:new File([new Uint8Array(file.upload.data)], doc.file_name, {type:file.upload.mimeType}),
    });
    staged.push(copy.id);
    await client.query(`WITH created AS (
      INSERT INTO public.account_documents
        (id,user_id,upload_id,title,category,document_type,expiry_date,file_name,content_type,byte_size)
      VALUES (gen_random_uuid(),$1,$2,'Warranty certificate','warranty','warranty-certificate',$3::date,$4,$5,$6)
      RETURNING id)
      INSERT INTO public.account_document_asset_links(document_id,asset_id)
        SELECT id,$7 FROM created`, [buyer,copy.id,doc.expiry_date,copy.fileName,copy.contentType,copy.byteSize,destination]);
  }
}

export async function cleanStagedWarranties(seller:string, staged:string[]) {
  if (!staged.length) return;
  const {removeUnusedAccountDocumentUpload} = await import('./account-documents');
  await Promise.all(staged.map(id=>removeUnusedAccountDocumentUpload(seller,id)));
}
