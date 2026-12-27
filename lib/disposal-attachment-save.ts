import {createHash, randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {getDb} from './db';
import {disposalDocumentLabels} from './disposal-document-options';
import {getAccountDocumentType} from './account-document-taxonomy';
import {ensureAccountDocumentTables, insertAccountDocument, removeUnusedAccountDocumentUpload, type CreateAccountDocumentInput} from './account-documents';
import {createAssetRegisterUpload, isAllowedAssetRegisterDocument, MAX_DOCUMENT_VAULT_UPLOAD_BYTES} from './asset-register-uploads';
import {seal, unseal} from './sealed-value';
import type {AssetTransferReceipt} from './asset-transfers';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class DisposalAttachmentError extends Error {}

type Attachment = {file: File; fields: CreateAccountDocumentFields};
type CreateAccountDocumentFields = Pick<CreateAccountDocumentInput, 'title' | 'documentType' | 'notes' | 'expiryDate'>;
type Submission = {body: Record<string, unknown>; attachments?: Attachment[]; requestId?: string};
type SaveResult = {ok: true; eventId?: string; mode?: 'disposed' | 'deleted' | 'transfer_pending'; transfer?: AssetTransferReceipt; token?: string};
export type SaveDisposalDocuments = (client: PoolClient, eventId: string, assetId: string, result: SaveResult, claimed?: boolean) => Promise<void>;

export async function readDisposalSubmission(request: Request): Promise<Submission> {
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    return {body: await request.json().catch(() => null) ?? {}};
  }
  const form = await request.formData();
  let body, entries;
  try {
    body = JSON.parse(String(form.get('details')));
    entries = JSON.parse(String(form.get('documents')));
  } catch { throw new DisposalAttachmentError('Invalid disposal documents.'); }
  const requestId = String(form.get('requestId'));
  const files = form.getAll('file');
  if (!body || typeof body !== 'object' || !uuid.test(requestId) || !Array.isArray(entries) ||
      !files.length || entries.length !== files.length || files.length > 20 ||
      ['mistake_duplicate','created_in_error','import_error','test_record'].includes(body.reason) ||
      typeof body.reason !== 'string' || (body.action !== undefined && ((body.action !== 'edit' && body.action !== 'attach') || typeof body.version !== 'string'))) {
    throw new DisposalAttachmentError('Check the selected disposal documents.');
  }
  const labels = disposalDocumentLabels(body.reason);
  let total = 0;
  const attachments = files.map((file, index) => {
    const entry = entries[index];
    const type = getAccountDocumentType(entry?.documentType);
    if (!type || !Object.hasOwn(labels, type.value) || typeof file === 'string' ||
        !isAllowedAssetRegisterDocument(file) || !file.size || file.size > MAX_DOCUMENT_VAULT_UPLOAD_BYTES) {
      throw new DisposalAttachmentError('Choose a supported file and document type for this disposal.');
    }
    total += file.size;
    if (type.value === 'other' && !String(entry.notes ?? '').trim()) throw new DisposalAttachmentError('Describe the supporting document in Notes.');
    return {file, fields: {documentType: type.value, title: entry.title, notes: entry.notes, expiryDate: entry.expiryDate}};
  });
  if (total > 250 * 1024 * 1024) throw new DisposalAttachmentError('Choose up to 250 MB of documents.');
  return {body, attachments, requestId};
}

type DisposalTarget = {kind: 'asset' | 'event'; id: string};

export async function withDisposalDocuments(submission: Submission, owner: string, target: DisposalTarget, metered: boolean,
  perform: (saveDocuments?: SaveDisposalDocuments) => Promise<SaveResult>): Promise<SaveResult> {
  if (!submission.attachments || !submission.requestId) return perform();
  const purpose = JSON.stringify([owner, target.kind, target.id, submission.requestId]);
  const receiptId = createHash('sha256').update('receipt:' + purpose).digest('hex');
  // A transfer receipt contains a one-time claim code. Only the original request can reopen it.
  const key = createHash('sha256').update('response:' + purpose).digest();
  async function readReceipt(): Promise<SaveResult | null> {
    const result = await getDb().query('SELECT response FROM disposal_document_saves WHERE id=$1 AND owner_user_id=$2', [receiptId, owner]);
    return result.rows.length ? JSON.parse(unseal(result.rows[0].response, receiptId, key)) : null;
  }
  const previous = await readReceipt();
  if (previous) return previous;
  // Authorize storage before accepting file bytes. The mutation rechecks ownership under lock.
  const owned = await getDb().query(target.kind === 'asset'
    ? 'SELECT 1 FROM asset_register_items WHERE id=$1 AND user_id=$2'
    : "SELECT 1 FROM asset_lifecycle_events WHERE id=$1 AND owner_user_id=$2 AND event_type='disposed'",
    [target.id, owner]);
  if (!owned.rows.length) throw new DisposalAttachmentError('This asset is no longer available in your register.');
  await ensureAccountDocumentTables();
  const inputs: CreateAccountDocumentInput[] = [];
  try {
    for (const {file, fields} of submission.attachments) {
      const upload = await createAssetRegisterUpload({userId: owner, file, category: 'account-document'});
      inputs.push({...fields, uploadId: upload.id, fileName: upload.fileName, byteSize: upload.byteSize,
        contentType: upload.contentType, disposalReason: String(submission.body.reason)});
    }
    return await perform(async (client, eventId, assetId, result, claimed) => {
      // This receipt, every vault row, and the disposal are committed by the same transaction.
      await client.query('INSERT INTO disposal_document_saves(id,owner_user_id,response) VALUES ($1,$2,$3)',
        [receiptId, owner, seal(JSON.stringify(result), receiptId, key)]);
      let invoiceId: string | undefined;
      for (const input of inputs) {
        const id = randomUUID();
        await insertAccountDocument(client, owner, id, {...input, assetIds: [assetId], disposalEventId: claimed ? eventId : undefined}, eventId);
        if (input.documentType === 'sales-invoice') invoiceId ??= id;
        if (metered) {
          const {spendBusinessCredit} = await import('./business-credits');
          await spendBusinessCredit(client, owner, 'Uploaded a document', 'vault-upload:' + id);
        }
      }
      if (invoiceId) await client.query(`UPDATE asset_lifecycle_events SET source_document_reference=$1
        WHERE id=$2 AND owner_user_id=$3 AND (NOT $4::boolean OR nullif(source_document_reference,'') IS NULL)`,
        [invoiceId, eventId, owner, submission.body.action==='attach']);
    });
  } catch (error) {
    for (const input of inputs) {
      await removeUnusedAccountDocumentUpload(owner, input.uploadId).catch(cleanupError => console.error('Disposal upload cleanup failed', cleanupError));
    }
    const replay = await readReceipt();
    if (replay) return replay;
    throw error;
  }
}
