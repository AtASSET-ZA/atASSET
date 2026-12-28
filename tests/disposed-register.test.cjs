const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {randomUUID} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');

test('disposed ideal values use the saved snapshot, with an owner-scoped fallback for older disposals', async () => {
  const pg = new PGlite();
  const register = randomUUID();
  const {disposalRegisterSummaries, disposedRegisterOptions, listDisposedRegister, transferredDisposals, countDisposedRegisterEntries} = load('lib/disposed-register.ts', {
    './asset-transfers': {ensureAssetTransferSchema:async()=>{}},
    './asset-registers': {listAssetRegisters:async owner=>(await pg.query('SELECT id FROM asset_registers WHERE user_id=$1 ORDER BY is_primary DESC',[owner])).rows},
    './db': {getDb: () => pg}, './asset-lifecycle': {ensureAssetLifecycleSchema: async () => {}},
    './asset-register-db': {getAssetRegisterItemsByRefs: async refs => refs.map(({userId, assetId}) => {
      assert.equal(userId, 'seller');
      return {id:assetId, aim4priceValueExVat:65000};
    })},
  });
  try {
    await pg.exec(`CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,register_id uuid,lifecycle_state text);
      CREATE TABLE asset_transfer_offers(id uuid,seller_user_id text,status text,expires_at timestamptz);
      CREATE TABLE asset_lifecycle_events(id uuid,transfer_offer_id uuid,asset_register_item_id uuid,owner_user_id text,register_id uuid,event_type text,
        reason text,effective_date date,created_at timestamptz,transfer_status text,asset_snapshot_json jsonb,amount_ex_vat numeric,
        disposal_group_name text,disposal_group_details jsonb,aim4price_outcome_influence text,aim4price_sale_influence text,note text,source_document_reference text);`);
    const client = randomUUID();
    await pg.exec('CREATE TABLE asset_registers(id uuid PRIMARY KEY,user_id text,business_name text,is_primary boolean,register_kind text)');
    await pg.query("INSERT INTO asset_registers VALUES ($1,'seller','Main',true,null), ($2,'seller','Client',false,null), (gen_random_uuid(),'buyer','Private',true,null), (gen_random_uuid(),'seller','Branch',false,'business')",[register,client]);
    const cases = [
      [{idealValueExVat:42000,value:43000,meter:{metric:'hours',value:2200}}, false, 42000], [{}, false, 65000],
      [{idealValueExVat:0}, false, 0], [{idealValueExVat:null}, false, null],
      [{idealValueExVat:28000}, true, 28000], [{value:99000}, true, null],
    ];
    const expected = new Map();
    for (const [snapshot, transferred, amount] of cases) {
      const id = randomUUID();
      expected.set(id, amount);
      await pg.query('INSERT INTO asset_register_items VALUES($1,$2,$3,$4)',
        [id, transferred ? 'buyer' : 'seller', register, transferred ? 'active' : 'disposed']);
      await pg.query(`INSERT INTO asset_lifecycle_events(id,asset_register_item_id,owner_user_id,register_id,event_type,reason,
        effective_date,created_at,transfer_status,asset_snapshot_json,amount_ex_vat)
        VALUES($1,$2,'seller',$3,'disposed','sold',current_date,now(),$4,$5,1700)`,
        [randomUUID(), id, register, transferred ? 'claimed' : null, snapshot]);
    }
    const held = await listDisposedRegister('seller', register);
    const receipts = await transferredDisposals('seller', register);
    assert.equal(held.length, 4);
    const frozen=held.find(item=>item.disposal.savedValue===43000);
    assert.deepEqual(frozen.disposal.savedUsage,{metric:'hours',value:2200});
    assert.equal(receipts.length, 2);
    for (const disposal of [...held.map(item => item.disposal), ...receipts]) {
      assert.equal(disposal.idealValueExVat, expected.get(disposal.assetId));
      assert.equal(disposal.amount, 1700);
    }
    const first = held[0].id;
    await pg.query("INSERT INTO asset_lifecycle_events(id,asset_register_item_id,owner_user_id,event_type) VALUES ($1,$2,'seller','disposed')", [randomUUID(),first]);
    await pg.query("UPDATE asset_register_items SET lifecycle_state='transfer_pending', register_id=$2 WHERE id=$1", [first, client]);
    assert.deepEqual((await disposedRegisterOptions('seller')).map(r=>[r.name,r.kind,r.count]),
      [['Main','business',5],['Branch','business',0],['Client','client',1]]);
    const summaries = await disposalRegisterSummaries('seller');
    assert.deepEqual(summaries.map(r=>[r.id,r.assetCount,r.totalValue]), [[register,5,8500],[client,1,0]]);
    assert.deepEqual(await disposalRegisterSummaries('buyer'), []);
    assert.equal(await countDisposedRegisterEntries('seller'), held.length + receipts.length);
    await pg.query("UPDATE asset_register_items SET lifecycle_state='active' WHERE id=$1", [first]);
    assert.equal(await countDisposedRegisterEntries('seller'), held.length + receipts.length - 1);
    assert.deepEqual((await disposalRegisterSummaries('seller')).map(r=>r.id), [register]);
    assert.equal(await countDisposedRegisterEntries('buyer'), 0);
  } finally { await pg.close(); }
});

test('disposed card headings identify the outcome and only show VAT beside a displayed amount', () => {
  const { disposalValue, disposalShowsAmount, outcomeLabel } = load('lib/disposal-summary.ts');
  assert.equal(outcomeLabel('transferred'),'Transferred ownership');
  for (const [reason, amount, label, showsAmount] of [
    ['sold', 45000, 'Sold for R 45 000', true],
    ['traded_in', 45000, 'Traded In for R 45 000', true],
    ['scrapped', 2570, 'Scrapped for R 2 570', true],
    ['written_off', 45000, 'Recovered R 45 000', true],
    ['written_off', 0, 'No recovery', false],
    ['written_off', null, 'Written off', false],
    ['scrapped', 0, 'Scrapped for R 0', true],
    ['other', 12.34, 'Proceeds R 12.34', true],
  ]) {
    assert.equal(disposalValue({reason, amount}), label);
    assert.equal(disposalShowsAmount({reason, amount}), showsAmount);
  }
});

test('VAT is calculated from the saved cents on every toggle', () => {
  const {disposalValue} = load('lib/disposal-summary.ts');
  for (const [amount,gross] of [[1739.13,'2 000'], [100.10,'115.12'],[0.10,'0.12']]) {
    const record = {reason:'sold', amount};
    const original = disposalValue(record);
    for (let i=0; i<5; i++) {
      assert.equal(disposalValue(record,true), 'Sold for R '+gross);
      assert.equal(disposalValue(record,false), original);
    }
    assert.equal(record.amount,amount);
  }
});

test('disposal is owner scoped, sharing is recipient scoped, and restore cancels the transfer and link together', async()=>{
  const pg=new PGlite();
  const query=async(sql,params)=>{
    const result = await pg.query(sql,params);
    return {...result, rowCount:result.affectedRows};
  };
  const db={query,connect:async()=>({query,release(){}})};
  let actor={id:'owner',email:'owner@example.test',emailVerified:true};
  const session={getServerSession:async()=>({user:actor}),isAdminSupportSession:()=>false};
  const {ensureFinancialHistory,checkCostDate}=load('lib/financial-asset-history.ts',{'./db':{getDb:()=>db}});
  const overrides={
    './account-documents':{},
    '../../../../lib/fuel-ledger':{ensureFuelLedgerTables:async()=>{}},
    '../../../../lib/cost-budgets':{ensureCostBudgetTables:async()=>{}},
    '../../../../lib/auth-session':session,'./auth-session':session,
    '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
    '../../../../lib/account-documents':{},'../../../../lib/db':{getDb:()=>db},'./db':{getDb:()=>db},
    '../../../../lib/asset-lifecycle':{ensureAssetLifecycleSchema:async()=>{}},
  };
  const {POST}=load('app/api/disposed-assets/[eventId]/route.ts',overrides);
  const {sharedDisposal}=load('lib/shared-disposal.ts',overrides);
  const id=randomUUID(),event=randomUUID(),offer=randomUUID();
  const mutate=(body)=>POST({headers:new Headers({origin:'https://www.atasset.co.za'}),nextUrl:new URL('https://www.atasset.co.za'),json:async()=>body},{params:{eventId:event}});
  try {
    await pg.exec(`CREATE TABLE asset_register_items(id uuid primary key,user_id text,lifecycle_state text,updated_at timestamptz,marketplace_status text default 'live');
      CREATE TABLE asset_lifecycle_events(id uuid primary key,owner_user_id text,asset_register_item_id uuid,event_type text,reason text,effective_date date,
        aim4price_sale_influence text,aim4price_outcome_influence text,amount_ex_vat numeric,note text,source_document_reference text,transfer_status text,transfer_offer_id uuid,created_at timestamptz default now(),asset_snapshot_json jsonb);
      CREATE TABLE asset_transfer_offers(id uuid,seller_user_id text,status text,cancelled_at timestamptz,updated_at timestamptz);
      CREATE TABLE access_audit_events(owner_user_id text,actor_user_id text,event_type text,entity_type text,entity_id uuid,metadata_json jsonb,created_at timestamptz);`);
    await pg.exec(readFileSync('database/migrations/183-disposal-register.sql','utf8'));
    await query("INSERT INTO asset_register_items VALUES($1,'owner','disposed',now())",[id]);
    await query("INSERT INTO asset_lifecycle_events(id,owner_user_id,asset_register_item_id,event_type,reason,effective_date,amount_ex_vat,transfer_status,transfer_offer_id,asset_snapshot_json) VALUES($1,'owner',$2,'disposed','sold','2026-11-18',185000,'pending',$3,$4)",[event,id,offer,{title:'2018 Massey Ferguson 4708'}]);
    const attachmentVersion=(await query("SELECT xmin::text AS version FROM asset_lifecycle_events WHERE id=$1",[event])).rows[0].version;
    const saved=[];
    const upload=load('app/api/disposed-assets/[eventId]/route.ts',{...overrides,
      '../../../../lib/disposal-attachment-save':{
        readDisposalSubmission:async req=>({body:await req.json(),attachments:[{}]}),
        withDisposalDocuments:async (_input,_owner,_target,_metered,perform)=>perform(async (_client,eventId,assetId)=>saved.push([eventId,assetId])),
        DisposalAttachmentError:class extends Error {},
      }}).POST;
    const attach=(version,reason)=>upload({headers:new Headers({origin:'https://www.atasset.co.za'}),nextUrl:new URL('https://www.atasset.co.za'),
      json:async()=>({action:'attach',version,reason})},{params:{eventId:event}});
    assert.equal((await attach('stale','sold')).status,409);
    assert.equal((await attach(attachmentVersion,'other')).status,409);
    assert.equal((await attach(attachmentVersion,'sold')).status,200);
    assert.deepEqual(saved,[[event,id]]);
    assert.equal(Number((await query("SELECT amount_ex_vat FROM asset_lifecycle_events WHERE id=$1",[event])).rows[0].amount_ex_vat),185000);

    await query("INSERT INTO asset_transfer_offers VALUES($1,'owner','pending',NULL,now())",[offer]);
    actor.id='other';
    assert.equal((await mutate({action:'restore',typedConfirmation:'RESTORE'})).status,409);
    actor.id='owner';
    assert.equal((await mutate({action:'edit',day:'2999-12-31',amount:130000})).status,409);
    assert.equal((await mutate({action:'edit',day:'2026-02-30',amount:130000})).status,409);
    assert.equal((await mutate({action:'edit',day:'2026-11-18',amount:0})).status,200);
    const correction=(await query("SELECT metadata_json FROM access_audit_events WHERE event_type='asset_disposal_edit'")).rows[0].metadata_json;
    assert.equal(correction.disposalAmountExVat,0);
    assert.ok(Number(correction.previousAmount)>0);
    assert.equal((await mutate({action:'edit',day:'2026-11-20',amount:200,reason:'other'})).status,409);
    assert.equal((await mutate({action:'edit',day:'2026-11-20',amount:200,reason:'sold',influence:'no',version:'stale'})).status,409);
    assert.equal((await mutate({action:'edit',day:'2026-11-18',amount:0,reason:'sold',influence:'no',note:'Updated receipt'})).status,200);
    assert.deepEqual((await query('SELECT reason,aim4price_outcome_influence,note FROM asset_lifecycle_events')).rows,
      [{reason:'sold',aim4price_outcome_influence:'no',note:'Updated receipt'}]);
    const {token}=await (await mutate({action:'share',email:'ACCOUNTANT@example.test'})).json();
    assert.ok(token);
    assert.equal(await sharedDisposal(token),null);
    actor.email='accountant@example.test';
    assert.equal((await sharedDisposal(token)).amount,0);
    for (const typedConfirmation of [undefined, 'DELETE', 'restore', 'RESTORE ']) {
      assert.equal((await mutate({action:'restore',typedConfirmation})).status,409);
    }
    // A legacy disposal can still have both a register advert and an Ad Studio copy.
    await pg.exec(`CREATE TABLE marketplace_listings(user_id text,asset_register_item_id uuid,specs_json jsonb,status text,withdrawn_at timestamptz,updated_at timestamptz);`);
    await query(`INSERT INTO marketplace_listings(user_id,asset_register_item_id,specs_json,status) VALUES
      ('owner',$1::uuid,'{}','live'), ('owner',null,$2,'live'), ('owner',null,'{}','live'), ('other',null,$2,'live')`,
      [id,{studioSourceAsset:id}]);
    assert.equal((await mutate({action:'restore',typedConfirmation:'RESTORE'})).status,200);
    assert.equal((await query('SELECT marketplace_status FROM asset_register_items')).rows[0].marketplace_status,'withdrawn');
    const adverts = (await query('SELECT * FROM marketplace_listings')).rows;
    assert.equal(adverts.length,4);
    for (const advert of adverts) {
      const linked = advert.user_id === 'owner' && (advert.asset_register_item_id === id || advert.specs_json.studioSourceAsset === id);
      assert.equal(advert.status,linked ? 'withdrawn' : 'live');
      assert.equal(Boolean(advert.withdrawn_at),linked);
    }
    assert.equal(await sharedDisposal(token),null);
    assert.equal((await query('SELECT lifecycle_state FROM asset_register_items')).rows[0].lifecycle_state,'active');
    assert.equal((await query('SELECT status FROM asset_transfer_offers')).rows[0].status,'cancelled');
    assert.equal((await mutate({action:'restore',typedConfirmation:'RESTORE'})).status,409);
    await query("UPDATE asset_register_items SET user_id='buyer'");
    await query("UPDATE asset_lifecycle_events SET event_type='disposed',transfer_status='claimed'");
    assert.equal((await mutate({action:'restore',typedConfirmation:'RESTORE'})).status,409);
    assert.equal((await mutate({action:'delete-preview'})).status,409);
    assert.equal((await mutate({action:'delete',confirmation:'previous'})).status,409);
    assert.equal((await mutate({action:'edit',amount:185000,day:'2026-11-19'})).status,200);
    assert.equal((await query('SELECT user_id FROM asset_register_items')).rows[0].user_id,'buyer');
    await query("UPDATE asset_register_items SET user_id='owner', lifecycle_state='disposed'");
    await query("UPDATE asset_lifecycle_events SET transfer_status=NULL,transfer_offer_id=NULL");
    const version=(await query('SELECT xmin::text AS version FROM asset_lifecycle_events')).rows[0].version;
    assert.equal((await mutate({action:'edit',version,reason:'scrapped',influence:'unsure',day:'2026-11-22',amount:0,note:'Scrap receipt'})).status,200);
    assert.deepEqual((await query('SELECT id,reason,aim4price_sale_influence,aim4price_outcome_influence FROM asset_lifecycle_events')).rows,
      [{id:event,reason:'scrapped',aim4price_sale_influence:null,aim4price_outcome_influence:'unsure'}]);
    assert.equal((await mutate({action:'edit',version,reason:'other',day:'2026-11-23',amount:null})).status,409);
    // Exercise the real preview and deletion queries using two assets and two shared files.
    await pg.exec(`ALTER TABLE asset_register_items ADD photos jsonb, ADD documents jsonb, ADD title text, ADD serial_number text, ADD register_id uuid;
      CREATE TABLE asset_invoices(id uuid PRIMARY KEY,user_id text,asset_register_item_id uuid REFERENCES asset_register_items ON DELETE CASCADE);
      CREATE TABLE asset_maintenance_records(user_id text,asset_register_item_id uuid REFERENCES asset_register_items ON DELETE CASCADE);
      CREATE TABLE asset_invoice_documents(user_id text,asset_register_item_id uuid,upload_id text,upload_url text,id uuid default gen_random_uuid());
      CREATE TABLE asset_accountant_documents(owner_user_id text,asset_register_item_id uuid,upload_id text,upload_url text);
      CREATE TABLE asset_scan_events(asset_id uuid,photo_urls jsonb);
      CREATE TABLE asset_leads(owner_user_id text,asset_register_item_id uuid);
      CREATE TABLE asset_accounting_review_items(owner_user_id text,asset_register_item_id uuid);
      CREATE TABLE asset_finance_agreement_assets(owner_user_id text,asset_register_item_id uuid REFERENCES asset_register_items ON DELETE RESTRICT);
      CREATE TABLE asset_recurring_commitment_assets(LIKE asset_finance_agreement_assets);
      CREATE TABLE asset_accounting_value_snapshots(LIKE asset_finance_agreement_assets);
      CREATE TABLE account_documents(id uuid PRIMARY KEY,user_id text,upload_id text);
      CREATE TABLE account_document_asset_links(document_id uuid,asset_id text);
      CREATE TABLE fuel_storage_events(user_id text,asset_register_item_id text,id uuid default gen_random_uuid());
      CREATE TABLE fuel_slips(upload_id text,user_id text,asset_register_item_id uuid REFERENCES asset_register_items ON DELETE SET NULL,id uuid default gen_random_uuid());
      CREATE TABLE asset_cost_budgets(user_id text,asset_register_item_id uuid REFERENCES asset_register_items ON DELETE CASCADE,id uuid default gen_random_uuid());
      CREATE TABLE document_capture_requests(final_invoice_id uuid,owner_user_id text,status text,completed_at timestamptz,resolved_at timestamptz,updated_at timestamptz,asset_register_item_id uuid);
      CREATE TABLE document_capture_files(promoted_upload_id text);
      CREATE TABLE asset_register_uploads(id text PRIMARY KEY,user_id text,file_name text);
      ALTER TABLE asset_lifecycle_events ADD disposal_group_name text;
      ALTER TABLE disposal_record_shares ADD FOREIGN KEY(event_id) REFERENCES asset_lifecycle_events ON DELETE CASCADE;`);
    await pg.exec(readFileSync('database/migrations/131-unified-asset-history.sql','utf8'));
    const tables = ['asset_invoices','asset_invoice_documents','asset_cost_budgets','fuel_slips','fuel_storage_events'];
    await query("UPDATE asset_register_items SET title='Tractor',serial_number='SN1' WHERE id=$1",[id]);
    await query("INSERT INTO asset_invoices VALUES(gen_random_uuid(),'owner',$1)",[id]);
    await query("INSERT INTO asset_invoice_documents VALUES('owner',$1,'bill',null)",[id]);
    await query("INSERT INTO asset_register_uploads VALUES('bill','owner','Cost.pdf')");
    await query("INSERT INTO asset_cost_budgets VALUES('owner',$1)",[id]);
    await query("INSERT INTO fuel_slips VALUES(null,'owner',$1)",[id]);
    await query("INSERT INTO fuel_storage_events VALUES('owner',$1)",[id]);
    await ensureFinancialHistory(tables);
    await checkCostDate(db,'owner',id,'2026-11-22');
    await assert.rejects(checkCostDate(db,'owner',id,'2026-11-23'), /before disposal/);
    const other=randomUUID(), sharedDoc=randomUUID();
    const prefix='/api/asset-register/uploads/';
    await query("INSERT INTO asset_register_items(id,user_id,lifecycle_state,photos) VALUES($1,'owner','disposed',$2)",[other,JSON.stringify([prefix+'photo-shared'])]);
    await query("UPDATE asset_register_items SET photos=$1 WHERE id=$2",[JSON.stringify(['photo-private','photo-shared','vault'].map(x=>prefix+x)),id]);
    await query("INSERT INTO asset_register_uploads VALUES('photo-private','owner','Front.jpg'),('photo-shared','owner','Shared.jpg'),('vault','owner','Invoice.pdf')");
    await query("INSERT INTO account_documents VALUES($1,'owner','vault')",[sharedDoc]);
    await query("INSERT INTO account_document_asset_links VALUES($1,$2),($1,$3)",[sharedDoc,id,other]);
    await query("INSERT INTO asset_finance_agreement_assets VALUES('owner',$1)",[id]);
    await query("INSERT INTO asset_leads VALUES('owner',$1)",[id]);
    await query("UPDATE asset_lifecycle_events SET disposal_group_name='Equipment',transfer_status='claimed',asset_snapshot_json=asset_snapshot_json || jsonb_build_object('sellerCopy',true) WHERE id=$1",[event]);
    await query("INSERT INTO asset_lifecycle_events(id,owner_user_id,asset_register_item_id,event_type,amount_ex_vat,disposal_group_name) VALUES($1,'owner',$2,'disposed',125,'Equipment')",[randomUUID(),other]);
    const fresh=(await query('SELECT xmin::text AS v FROM asset_lifecycle_events WHERE id=$1',[event])).rows[0].v;
    assert.equal((await mutate({action:'restore',typedConfirmation:'RESTORE'})).status,409);
    const share=await (await mutate({action:'share',email:actor.email})).json();
    const request={action:'delete-preview',version:fresh};
    actor.id='outsider';
    assert.equal((await mutate(request)).status,409);
    actor.id='owner';
    const {preview}=await (await mutate(request)).json();
    assert.deepEqual(preview.files,['Front.jpg']);
    assert.equal(preview.vault,1);
    // The production register need not have columns named "photos" or "documents".
    // A file can also survive through a different attachment column on another asset.
    await pg.exec('ALTER TABLE asset_register_items RENAME photos TO photo_urls; ALTER TABLE asset_register_items RENAME documents TO attachments;');
    await query('UPDATE asset_register_items SET photo_urls=NULL, attachments=$1 WHERE id=$2',
      [JSON.stringify([{url:prefix+'photo-shared'}]),other]);
    const legacyPreview=await mutate(request);
    assert.equal(legacyPreview.status,200);
    assert.deepEqual((await legacyPreview.json()).preview,preview);
    assert.equal((await mutate({action:'delete',version:fresh,confirmation:'stale',typedConfirmation:'DELETE'})).status,409);
    assert.equal((await query('SELECT count(*)::int AS n FROM asset_register_items')).rows[0].n,2);
    const confirmation={action:'delete',version:fresh,confirmation:preview.confirmation,typedConfirmation:'DELETE'};
    for (const typedConfirmation of [undefined, '', 'DEL', 'delete', 'DELETE ', true]) {
      const rejected = await mutate({...confirmation, typedConfirmation});
      assert.equal(rejected.status,409);
      assert.equal((await rejected.json()).error,'Type DELETE to confirm deletion.');
    }
    assert.equal((await query('SELECT id FROM asset_register_items WHERE id=$1',[id])).rows.length,1);
    actor.id='outsider';
    assert.equal((await mutate(confirmation)).status,409);
    actor.id='owner';
    await query("UPDATE asset_register_items SET user_id='buyer' WHERE id=$1",[id]);
    assert.equal((await mutate(confirmation)).status,409);
    assert.deepEqual((await query('SELECT user_id FROM asset_register_items WHERE id=$1',[id])).rows,[{user_id:'buyer'}]);
    await query("UPDATE asset_register_items SET user_id='owner' WHERE id=$1",[id]);
    const historyBefore = (await query('SELECT id FROM asset_history_events WHERE asset_id=$1',[id])).rows;
    assert.ok(historyBefore.length > 0);
    await assert.rejects(query('DELETE FROM asset_history_events WHERE asset_id=$1',[id]), /append-only/);
    assert.equal((await mutate(confirmation)).status,200);
    assert.equal((await mutate(confirmation)).status,409);
    const retained = await query('SELECT id FROM asset_history_events WHERE id=ANY($1::uuid[])',
      [historyBefore.map(row => row.id)]);
    assert.equal(retained.rows.length, historyBefore.length);
    const deletions = await query("SELECT owner_id,asset_id FROM asset_history_events WHERE record_table='asset_register_items' AND operation='DELETE'");
    assert.deepEqual(deletions.rows,[{owner_id:'owner',asset_id:id}]);
    const audit = await query("SELECT actor_user_id,entity_id FROM access_audit_events WHERE event_type='asset_disposal_delete'");
    assert.deepEqual(audit.rows,[{actor_user_id:'owner',entity_id:id}]);
    assert.equal(await sharedDisposal(share.token),null);
    assert.deepEqual((await query('SELECT id FROM asset_register_items')).rows,[{id:other}]);
    assert.deepEqual((await query("SELECT count(*)::int AS n,sum(amount_ex_vat)::int AS total FROM asset_lifecycle_events WHERE disposal_group_name='Equipment'")).rows,[{n:1,total:125}]);
    assert.deepEqual((await query('SELECT asset_id FROM account_document_asset_links')).rows,[{asset_id:other}]);
    assert.deepEqual((await query('SELECT id FROM asset_register_uploads ORDER BY id')).rows,[{id:'bill'},{id:'photo-shared'},{id:'vault'}]);
    for (const table of tables) {
      const retained = await query(`SELECT user_id,asset_register_item_id,historical_asset_id FROM ${table}`);
      assert.deepEqual(retained.rows,[{user_id:'owner',asset_register_item_id:null,historical_asset_id:id}]);
    }
    assert.deepEqual((await query('SELECT user_id,id,title,serial_number FROM financial_asset_history')).rows,
      [{user_id:'owner',id,title:'Tractor',serial_number:'SN1'}]);
    await assert.rejects(checkCostDate(db,'owner',id,'2026-11-21'),/ASSET_NOT_FOUND/);
    assert.equal((await query('SELECT * FROM asset_leads')).rows.length,0);
  } finally {await pg.close();}
});

test('disposed groups preserve the wizard choices on held assets and seller receipts, and reject stale or partial edits', async () => {
  const pg = new PGlite();
  const query = (sql, params) => pg.query(sql, params);
  const { writeDisposalGroup } = load('lib/disposal-group-store.ts', {
    './db': { getDb: () => ({ query: async (...args) => {
      const result = await query(...args);
      return { ...result, rowCount: result.affectedRows };
    } }) },
    './asset-lifecycle': { ensureAssetLifecycleSchema: async () => {} },
  });
  const { disposalGroupChange, disposalGroups } = load('lib/disposal-groups.ts');
  const register = randomUUID();
  const [held, receipt, restored] = [randomUUID(), randomUUID(), randomUUID()];
  const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
  async function state() {
    const {rows} = await query(`SELECT id AS "eventId", xmin::text AS version, disposal_group_name AS "groupName",
      disposal_group_details AS "groupDetails", '2026-12-09' AS day,
      CASE WHEN transfer_status='claimed' THEN id ELSE asset_register_item_id END AS id FROM asset_lifecycle_events`);
    const records = new Map(rows.map(r => [r.id, r]));
    return { records, groups: disposalGroups('seller', rows.map(disposal => ({id: disposal.id, disposal}))) };
  }
  try {
    await pg.exec(`CREATE TABLE asset_register_items(id uuid primary key, user_id text, register_id uuid, lifecycle_state text);
      CREATE TABLE asset_lifecycle_events(id uuid primary key, owner_user_id text, register_id uuid,
        asset_register_item_id uuid, event_type text, transfer_status text, created_at timestamptz default now(), disposal_group_name text);`);
    await pg.exec(readFileSync('database/migrations/187-disposal-group-details.sql', 'utf8'));
    await query("INSERT INTO asset_register_items VALUES ($1,'seller',$4,'disposed'),($2,'buyer',$4,'active'),($3,'seller',$4,'active')", [held,receipt,restored,register]);
    await query(`INSERT INTO asset_lifecycle_events(id,owner_user_id,register_id,asset_register_item_id,event_type,transfer_status,disposal_group_name)
      VALUES ($1,'seller',$7,$4,'disposed',NULL,'Old group'),($2,'seller',$7,$5,'disposed','claimed',NULL),($3,'seller',$7,$6,'disposed',NULL,NULL)`,
      [first,second,third,held,receipt,restored,register]);
    let { records, groups } = await state();
    assert.equal(groups[0].name, 'Old group');
    const input = {name:'Fleet', memberIds:[held,second], primaryAssetId:held, countsTowardTotalByAssetId:{[held]:true,[second]:false}};
    const edit = disposalGroupChange(records, groups[0], input, null);
    assert.equal((await writeDisposalGroup('buyer', edit)).status, 409);
    assert.equal((await writeDisposalGroup('seller', {...edit,registerId:randomUUID()})).status, 409);
    const bad = disposalGroupChange(records, null, {...input, memberIds:[held,restored]}, null);
    assert.equal((await writeDisposalGroup('seller', bad)).status, 409);
    assert.equal((await state()).groups[0].name, 'Old group');
    assert.equal((await writeDisposalGroup('seller', edit)).status, 200);
    assert.equal((await writeDisposalGroup('seller', edit)).status, 409);
    ({records, groups} = await state());
    assert.equal(groups.length, 1);
    assert.equal(groups[0].valueMode, 'included_in_primary');
    assert.deepEqual(groups[0].members.map(m => [m.assetId,m.role,m.countsTowardTotal]), [[held,'primary',true],[second,'linked',false]]);
    const partial = disposalGroupChange(records, {...groups[0],members:groups[0].members.slice(0,1)}, null, null);
    assert.equal((await writeDisposalGroup('seller', partial)).status,409);
    const split = disposalGroupChange(records, null, {...input, name:'Receipts', memberIds:[second], primaryAssetId:null}, null);
    assert.equal((await writeDisposalGroup('seller', split)).status,200);
    ({records, groups} = await state());
    assert.equal(groups.length,2);
    const ungroup = disposalGroupChange(records, groups.find(g => g.name === 'Fleet'), null, null);
    assert.equal((await writeDisposalGroup('seller',ungroup)).status,200);
    assert.deepEqual((await state()).groups.map(g=>g.name), ['Receipts']);
    assert.deepEqual((await query('SELECT user_id,lifecycle_state FROM asset_register_items WHERE id=$1',[receipt])).rows,
      [{user_id:'buyer',lifecycle_state:'active'}]);
  } finally { await pg.close(); }
});

test('send later reuses the sale, respects ownership and rejects stale, duplicate or claimed transfers', async () => {
  const pg = new PGlite();
  const asset = randomUUID(), event = randomUUID();
  const query = pg.query.bind(pg);
  const db = {query,connect:async()=>({query,release(){}})};
  const overrides = {
    './db':{getDb:()=>db}, './asset-lifecycle':{ensureAssetLifecycleSchema:async()=>{}},
    './asset-registers':{ensureAssetRegisterTables:async()=>{}}, './partner-access':{ensurePartnerAccessTables:async()=>{}},
    './database-schema-readiness':{isDatabaseSchemaReady:async()=>true},
    './asset-register-db':{getAssetRegisterItemById:async()=>({id:asset,title:'QA',serialNumber:'TEST01',documents:[],photos:[]})},
    './asset-register-uploads':{
      listInternalAssetRegisterUploadIds:urls=>urls,
      resolveAssetRegisterUploadBytes:async id=>{
        assert.ok(['cover','photo','warranty'].includes(id));
        return {status:'ready',upload:{data:new Uint8Array([1]),fileName:id,mimeType:'application/pdf'}};
      },
      createAssetRegisterUpload:async ({userId,file})=>{
        const id = 'copy-'+file.name;
        await query("INSERT INTO asset_register_uploads VALUES ($2,$1)",[userId,id]);
        return {id,url:id,fileName:file.name,contentType:file.type,byteSize:file.size};
      },
    },
    './disposal-history':{}, './asset-usage':{}, './marketplace-withdrawal':{},
    './account-profile':{getAccountProfile:async()=>({accountType:'owner',accountStatus:'active'})},
    './asset-register-account-access':{isAssetRegisterAccountType:()=>true},
  };
  const transfers = load('lib/asset-transfers.ts',overrides);
  const {transferChoices} = load('lib/disposed-register.ts',{...overrides,'./asset-transfers':transfers});
  try {
    await pg.exec(`
      CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,register_id uuid,lifecycle_state text,updated_at timestamptz);
      CREATE TABLE asset_registers(id uuid,user_id text,business_name text);
      CREATE TABLE asset_lifecycle_events(id uuid PRIMARY KEY,owner_user_id text,asset_register_item_id uuid,event_type text,
        reason text,created_at timestamptz DEFAULT now(),effective_date date,transfer_status text,transfer_offer_id uuid,
        asset_snapshot_json jsonb,aim4price_outcome_influence text,aim4price_sale_influence text,original_owner_user_id text,amount_ex_vat numeric);
      CREATE TABLE asset_transfer_offers(id uuid PRIMARY KEY, asset_register_item_id uuid, seller_user_id text, asset_title text,
        asset_identifier text,asset_identifier_label text,asset_identifier_normalized text,code_hash text,code_hint text,
        transfer_reason text,recipient_account_type text,transferable_upload_ids jsonb,status text,expires_at timestamptz,
        created_at timestamptz,updated_at timestamptz,sale_event_id uuid,cancelled_at timestamptz,claimed_at timestamptz,buyer_user_id text);
      CREATE TABLE access_audit_events(owner_user_id text,actor_user_id text,event_type text,entity_type text,entity_id uuid,metadata_json jsonb,created_at timestamptz);`);
    await query("INSERT INTO asset_register_items VALUES($1,'seller',NULL,'disposed')",[asset]);
    await query(`INSERT INTO asset_lifecycle_events(id,owner_user_id,asset_register_item_id,event_type,reason,effective_date,amount_ex_vat,asset_snapshot_json)
      VALUES($1,'seller',$2,'disposed','sold','2026-01-01',123,'{"title":"QA"}')`,[event,asset]);
    const choices = (id=null)=>transferChoices('seller',id);
    const [sale] = await choices();
    assert.equal(sale.title,'QA');
    assert.deepEqual(await transferChoices('other',event),[]);
    const send = (version,owner='seller')=>transfers.sendDisposedAsset(owner,event,version,'support');
    await assert.rejects(send(sale.version,'other'),/STALE_DISPOSAL/);
    await assert.rejects(send('0'),/STALE_DISPOSAL/);
    const first = await send(sale.version);
    assert.equal(first.recipientAccountType,'owner_or_dealer');
    assert.deepEqual(await choices(),[]);
    const [pending] = await choices(event);
    assert.equal(pending.offerId,first.id);
    await query("UPDATE asset_register_items SET register_id=$1 WHERE id=$2",[event,asset]);
    await query("INSERT INTO asset_registers VALUES ($1,'seller','Test register'),($1,'other','Other register')",[event]);
    const outgoing = await transfers.listOutgoingAssetTransfers('seller');
    assert.deepEqual(outgoing.map(item=>item.registerName),['Test register']);
    assert.deepEqual(await transfers.listOutgoingAssetTransfers('other'),[]);
    assert.equal(pending.codeHint,first.transferCode.slice(-4));
    assert.ok(Number.isFinite(Date.parse(pending.transferCreated)));
    await assert.rejects(send(pending.version),/STALE_DISPOSAL/);
    await query("UPDATE asset_transfer_offers SET expires_at=now()-interval '1 day'");
    assert.equal((await choices())[0].offerId,first.id);
    const replacement = await transfers.regenerateAssetTransferCode({sellerUserId:'seller',transferId:first.id,actorUserId:'support'});
    assert.notEqual(replacement.transferCode,first.transferCode);
    await transfers.cancelAssetTransfer({sellerUserId:'seller',transferId:first.id,actorUserId:'support'});
    const [cancelled] = await choices();
    const next = await send(cancelled.version);
    assert.notEqual(next.id,first.id);
    const events = await query('SELECT amount_ex_vat::int AS amount,transfer_offer_id AS offer FROM asset_lifecycle_events');
    assert.deepEqual(events.rows,[{amount:123,offer:next.id}]);
    for (const change of ["transfer_status='claimed'","transfer_status=NULL, reason='stolen'","reason='sold',event_type='disposal_reversed'"]) {
      const updated = await query('UPDATE asset_lifecycle_events SET '+change+' RETURNING xmin::text AS version');
      assert.deepEqual(await choices(event),[]);
      await assert.rejects(send(updated.rows[0].version),/STALE_DISPOSAL/);
    }
    await pg.exec(`
      ALTER TABLE asset_registers ADD COLUMN is_primary boolean, ADD COLUMN updated_at timestamptz;
      ALTER TABLE asset_lifecycle_events ADD COLUMN register_id uuid, ADD COLUMN transferred_to_user_id text;
      ALTER TABLE asset_register_items ADD COLUMN valuation_run_id int, ADD COLUMN documents jsonb, ADD COLUMN specs_json jsonb,
        ADD COLUMN photos jsonb, ADD COLUMN qr_status text, ADD COLUMN is_financed boolean, ADD COLUMN finance_note text,
        ADD COLUMN is_insured boolean, ADD COLUMN seller_phone text, ADD COLUMN marketplace_status text,
        ADD COLUMN marketplace_seller_name text, ADD COLUMN marketplace_seller_company text, ADD COLUMN marketplace_seller_email text;
      CREATE TABLE asset_transfer_claim_attempts(claimant_user_id text, identifier_fingerprint text, was_successful boolean, attempted_at timestamptz);
      CREATE TABLE asset_register_uploads(id text,user_id text);
      CREATE TABLE asset_maintenance_records(user_id text,asset_register_item_id uuid,assigned_field_manager_id uuid,assigned_name text,
        completed_by text,notes text,completed_notes text,source_scan_event_id uuid,maintenance_work jsonb,updated_at timestamptz,
        maintenance_type text,trigger_type text,status text default 'done',title text,usage_metric text,completed_at timestamptz,completed_usage numeric);
      INSERT INTO asset_maintenance_records(user_id,asset_register_item_id,maintenance_work)
        SELECT user_id,id,'[{"items":[{"label":"Oil","photos":["invoice"]}]}]' FROM asset_register_items;
      CREATE TABLE account_documents(id uuid PRIMARY KEY, user_id text, upload_id text, title text, category text, document_type text,
        expiry_date date,file_name text,content_type text,byte_size bigint,deleted_at timestamptz,disposal_event_id uuid,disposal_reason text);
      CREATE TABLE account_document_asset_links(document_id uuid,asset_id text);
      INSERT INTO account_documents(id,user_id,upload_id,category,document_type,file_name) VALUES
        (gen_random_uuid(),'seller','cover','warranty','warranty-certificate','cover.pdf'),
        (gen_random_uuid(),'seller','licence','licensing',null,'licence.pdf'),
        (gen_random_uuid(),'other','foreign','warranty',null,'foreign.pdf');
      INSERT INTO asset_register_uploads VALUES ('photo','seller'),('cover','seller'),('licence','seller'),('invoice','seller'),('warranty','seller');
      UPDATE asset_register_items SET photos='["photo"]', documents='[{"url":"licence","category":"licensing"},
        {"url":"warranty","category":"warranty"},{"url":"invoice","category":"other"}]';
      UPDATE asset_transfer_offers SET transferable_upload_ids='["licence","invoice"]';
    `);
    await query('INSERT INTO account_document_asset_links SELECT id,$1 FROM account_documents',[asset]);
    const destination = randomUUID();
    await query("INSERT INTO asset_registers VALUES ($1,'buyer','Second',false)",[destination]);
    const {listTransferNotifications} = load('lib/transfer-notifications.ts',overrides);
    const bell = () => listTransferNotifications('seller');
    assert.deepEqual(await bell(),[]);
    await query("UPDATE asset_transfer_offers SET expires_at=now()+interval '71 hours' WHERE status='pending'");
    assert.equal((await bell())[0].href,'/account/asset-transfers?transferId='+next.id);
    assert.deepEqual(await listTransferNotifications('other'),[]);
    const claim = targetRegisterId => transfers.claimAssetTransfer({
      actorUserId:'support', buyerUserId:'buyer', assetIdentifier:next.assetIdentifier, transferCode:next.transferCode, targetRegisterId,
    });
    await assert.rejects(claim(event),/ASSET_TRANSFER_REGISTER_NOT_FOUND/);
    const received=await claim(destination);
    assert.equal(received.registerId,destination);
    assert.notEqual(received.assetId,asset);
    const original=(await query("SELECT * FROM asset_register_items WHERE user_id='seller'")).rows[0];
    assert.equal(original.lifecycle_state,'disposed');
    assert.equal(original.documents.length,3);
    assert.equal((await query("SELECT maintenance_work FROM asset_maintenance_records WHERE user_id='seller'")).rows[0].maintenance_work[0].items[0].photos[0],'invoice');
    assert.equal((await query("SELECT asset_snapshot_json FROM asset_lifecycle_events")).rows[0].asset_snapshot_json.sellerCopy,true);
    const work = (await query("SELECT maintenance_work FROM asset_maintenance_records WHERE user_id='buyer'")).rows[0].maintenance_work;
    assert.equal(work[0].items[0].label,"Oil");
    assert.equal(work[0].items[0].photos,undefined);
    assert.deepEqual((await query("SELECT documents FROM asset_register_items WHERE user_id='buyer'")).rows[0].documents,[{url:'copy-warranty',id:'copy-warranty',category:'warranty'}]);
    assert.deepEqual((await query("SELECT id FROM asset_register_uploads WHERE user_id='buyer' ORDER BY id")).rows.map(r=>r.id),['copy-cover.pdf','copy-photo','copy-warranty']);
    assert.deepEqual((await query("SELECT upload_id FROM account_documents WHERE user_id='buyer'")).rows,[{upload_id:'copy-cover.pdf'}]);
    const log = (await query('SELECT actor_user_id,event_type,metadata_json FROM access_audit_events')).rows;
    assert.deepEqual(log.map(r=>r.event_type).sort(),[
      'asset_transfer_prepared','asset_transfer_code_replaced','asset_transfer_cancelled',
      'asset_transfer_prepared','asset_transferred_out','asset_transferred_in',
    ].sort());
    assert.ok(log.every(r=>r.actor_user_id==='support'));
    for (const code of [first.transferCode,replacement.transferCode,next.transferCode]) assert.ok(!JSON.stringify(log).includes(code));
    const completed = await bell();
    assert.equal(completed.length,1);
    assert.equal(completed[0].title,'Transfer completed');
    assert.ok(completed[0].href.includes('receiptId='+event));
    assert.deepEqual(await listTransferNotifications('buyer'),[]);
    await assert.rejects(claim(destination),/ASSET_TRANSFER_INVALID_CREDENTIALS/);
  } finally {await pg.close();}
});

test('receipt history requires a claimed seller receipt and exposes only disposal entries',async()=>{
  const pg=new PGlite();
  const event=randomUUID(),asset=randomUUID();
  let owner='buyer';
  try {
    await pg.exec(`CREATE TABLE asset_lifecycle_events(id uuid,asset_register_item_id uuid,owner_user_id text,event_type text,transfer_status text,asset_snapshot_json jsonb);
      INSERT INTO asset_lifecycle_events VALUES('${event}','${asset}','seller','disposed','claimed','{}')`);
    const {GET}=load('app/api/disposed-assets/[eventId]/history/route.ts',{
      '../../../../../lib/db':{getDb:()=>pg},
      '../../../../../lib/auth-session':{getServerSession:async()=>({user:{id:owner}})},
      '../../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
      '../../../../../lib/asset-history':{listUnifiedAssetHistory:async(id,key,options)=>[id,key,options.receiptOnly,options.recordCorrections]},
    });
    const read=()=>GET({nextUrl:new URL('https://www.atasset.co.za/')},{params:{eventId:event}});
    assert.equal((await read()).status,404);
    owner='seller';
    assert.deepEqual(await (await read()).json(),[owner,asset,true,false]);
    await pg.exec("UPDATE asset_lifecycle_events SET transfer_status='pending'");
    assert.equal((await read()).status,404);
  } finally {await pg.close();}
});
