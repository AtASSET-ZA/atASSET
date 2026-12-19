const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../app/api/scan/assets/[publicAssetCode]/files/route.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
const photo = new Blob([Buffer.from('ffd8ff', 'hex')], { type: 'image/jpeg' });

function setup(access = {}, mode = '') {
  const api = {}, uploads = [], documents = [], cleaned = [], locks = [], events = [];
  const dependencies = {
    NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) },
    requireBusinessOrigin() {}, limitBusinessAction() {}, MAX_DOCUMENT_VAULT_UPLOAD_BYTES: 25 * 1024 * 1024,
    authorizePublicQrScanAccess: () => ({ ok: true, asset: { id: 'tractor' }, ownerUserId: 'owner', accessMode: 'scan_pin', ...access }),
    getDesktopScope: () => ({ grant: { ownerId: 'owner' } }),
    lockTeamScope: (_, team, asset, key) => locks.push([asset, key]), auditTeam() {},
    ensureAccountDocumentTables() {},
    createAssetRegisterUpload: ({userId, file, category}) => {
      uploads.push([userId, category]);
      return {id: file.name, url: '/private/' + file.name, fileName: file.name, byteSize: file.size, contentType: file.type};
    },
    insertAccountDocument: (_, owner, id, input) => documents.push({owner, input}),
    saveScanAssetEvent: async (input, guard) => {
      await guard.before({});
      if (mode === 'retry') return;
      if (mode === 'full') throw new Error('SCAN_PHOTO_CAPACITY');
      events.push(input);
      await guard.after({});
    },
    removeUnusedAccountDocumentUpload: (_, id) => cleaned.push(id),
    deleteUnreferencedAssetRegisterUploads: ({uploadIds}) => cleaned.push(...uploadIds),
  };
  new Function('exports', 'require', code)(api, name => name === 'node:crypto' ? require(name) : dependencies);
  async function send(files, problem) {
    const form = new FormData();
    if (problem !== undefined) form.set("problem", problem);
    for (const [key, value] of Object.entries({latitude:'-33',longitude:'22',operatorName:'Scanner',
      requestId:'1234567890abcdef',assetId:'foreign',uploadId:'previous',userId:'other'})) form.set(key, value);
    for (const f of files) form.append('files', f, f.type === 'application/pdf' ? 'test.pdf' : 'test.jpg');
    return api.POST({ headers: new Headers(), formData: () => Promise.resolve(form) }, {params:{publicAssetCode:'ABC'}});
  }
  return {send, uploads, documents, cleaned, locks, events, api};
}

test('QR is write-only and binds mixed files to the authorized owner and asset', async () => {
  const x = setup();
  assert.deepEqual(Object.keys(x.api).sort(), ['POST', 'runtime']);
  assert.deepEqual((await x.send([photo,pdf])).body, {ok:true});
  assert.deepEqual(x.uploads, [['owner','scan-photo'],['owner','account-document']]);
  assert.deepEqual(x.events[0].photoUrls, ['/private/test.jpg']);
  assert.equal(x.events[0].assetId, 'tractor');
  assert.deepEqual(x.documents[0].input.assetIds, ['tractor']);
  assert.equal(x.documents[0].input.uploadId, 'test.pdf');
  assert.equal(x.cleaned.length, 0);
});

test('invalid and unauthorized batches fail before writing any files', async () => {
  for (const [access, files] of [
    [{ok:false,status:403},[photo]], [{permissions:{updateLocation:true,uploadPhotos:true}},[photo,pdf]],
    [{permissions:{updateLocation:true,uploadDocuments:true}},[photo]], [{permissions:{uploadPhotos:true}},[photo]],
    [{},[]], [{},Array(13).fill(pdf)], [{},[photo,new Blob(['invalid'],{type:'application/pdf'})]],
  ]) {
    const x = setup(access);
    assert.ok((await x.send(files)).status >= 400);
    assert.equal(x.uploads.length, 0);
  }
});

test('team document rights are checked again inside the asset transaction', async () => {
  const x = setup({accessMode:'website_account',accountName:'Team',permissions:{updateLocation:true,uploadDocuments:true}});
  assert.equal((await x.send([pdf])).status,200);
  assert.deepEqual(x.locks,[['tractor','uploadDocuments'],['tractor','updateLocation']]);
  assert.equal(x.events[0].operatorName,'Team');
});

test('replays and full galleries clean up unused uploads without duplicating documents', async () => {
  for (const mode of ['retry','full']) {
    const x = setup({}, mode);
    assert.equal((await x.send([pdf,photo])).status,mode === 'retry' ? 200 : 400);
    assert.equal(x.documents.length,0);
    assert.deepEqual(x.cleaned,['test.pdf','/private/test.jpg']);
  }
});

test('a problem and its photos are saved together with reporting and upload rights', async () => {
  const permissions = { updateLocation: true, recordMaintenance: true, uploadPhotos: true };
  const x = setup({ accessMode: 'website_account', permissions });
  assert.deepEqual((await x.send([photo], '  Leaking hose  ')).body, { ok: true });
  assert.equal(x.events.length, 1);
  assert.equal(x.events[0].note, 'Notes/Problems: Leaking hose');
  assert.deepEqual(x.events[0].photoUrls, ['/private/test.jpg']);
  assert.deepEqual(x.locks, [['tractor','uploadPhotos'],['tractor','updateLocation'],['tractor','recordMaintenance']]);
  for (const key of Object.keys(permissions)) {
    const denied = setup({ permissions: { ...permissions, [key]: false } });
    assert.equal((await denied.send([photo], 'Leak')).status, 403);
    assert.equal(denied.uploads.length, 0);
  }
});

test('photo reports reject blank or oversized descriptions and non-photo attachments', async () => {
  for (const [files, text] of [[[pdf], 'Leak'], [[photo], '  '], [[photo], 'a'.repeat(1601)]]) {
    const x = setup();
    assert.equal((await x.send(files, text)).status, 400);
    assert.equal(x.uploads.length, 0);
  }
});
