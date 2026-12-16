const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
const {licenceRenewalConflict,licenceShareMissingDetails} = load('lib/licence-share-readiness.ts');
const {licenceTile} = load('components/licence-paperwork-overview.ts');
const {draftGuidance} = load('components/paperworkDraftGuidance.ts');
const {paperworkProgress} = load('lib/paperwork-progress.ts');
const {licenceReportRow} = load('lib/licence-report.ts');
const {licenceSummaryRows} = load('lib/licence-summary.ts');
const {sharedStatusInput} = load('lib/shared-asset-status-input.ts');

const id = '10000000-0000-4000-8000-000000000001';
const nextDate = '2099-12-31';

test('an explicitly expired disc needs review through its last valid day, without changing its status', () => {
  const day = '2028-02-29';
  for (const [expiry, conflict] of [['2028-02-28',false],[day,true],['2028-03-01',true],['2028-02-30',false],['',false]]) {
    assert.equal(licenceRenewalConflict('expired',expiry,day),conflict);
    assert.equal(licenceRenewalConflict('yes',expiry,day),false);
  }
  const asset = {kind:'tractor',specsJson:{licenseStatus:'expired',licenseRenewalDate:day}};
  assert.match(licenceShareMissingDetails(asset,day)[0],/status matching/);
  assert.deepEqual(licenceShareMissingDetails(asset,'2028-03-01'),[]);
  const details = {licenseRegistrationNumber:'CA 123',licenseRenewalDate:nextDate, type:'Tractor',titleholder:'Farm'};
  const score = status => paperworkProgress(['Licence status','Licence details'].map(topic=>
    licenceTile(topic,status,true,details,{draft:false,documents:0,queuedDocuments:0})));
  assert.equal(score('expired').percent,50);
  assert.equal(score('expired').review.field,'licenseRenewalDate');
  assert.equal(score('yes').percent,100);
  assert.equal(draftGuidance('license',{...details,licenseStatus:'expired'}).state,'partial');
  assert.equal(draftGuidance('license',{...details,licenseStatus:'yes'}).state,'complete');
});

test('basic shared paperwork requires a current disc to be confirmed', () => {
  const asset = {id, kind:'tractor', isLicensed:false};
  const draft = {section:'license',licenseStatus:'expired',licenseRenewalDate:nextDate};
  assert.throws(()=>sharedStatusInput(asset,draft),/Mark the disc as Licensed/);
  assert.equal(sharedStatusInput(asset,{...draft,licenseStatus:'yes'}).isLicensed,true);
  assert.equal(sharedStatusInput(asset,{...draft,licenseRenewalDate:'2000-01-01'}).isLicensed,false);
});

test('owner and specialist saves require confirmation and write the licence status and expiry together', async () => {
  const db = new PGlite();
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active','tractor')",[id]);
    const client = {query:async(sql,args)=>{const r=await db.query(sql,args);return {...r,rowCount:r.rows.length};},release(){}};
    let asset = {id, title:'Landini', kind:'tractor', isLicensed:false, licenseRegistrationNumber:'CA 123',
      specsJson:{licenseStatus:'expired',licenseRenewalDate:'2000-01-01'}};
    const store = load('lib/register-paperwork-db.ts',{
      './db':{getDb:()=>({...client,connect:async()=>client})},
      './asset-history-schema':{setAssetHistoryActor:async()=>{}},
      './asset-register-db':{
        getAssetRegisterItemById:async()=>asset,
        updateAssetRegisterItemStatusDetails:async(_owner,patch)=>{
          asset={...asset,...patch,specsJson:{...asset.specsJson,...patch.specsJson}};
        },
      },
    });
    const read=()=>store.readPaperwork('owner',id,'license',client);
    const save=(changes,version,actor)=>store.savePaperwork('owner',id,actor,'license',changes,version,undefined,
      actor==='partner' ? 'licence' : undefined);
    for (const actor of ['owner','partner']) {
      const before = await read();
      await assert.rejects(save({licenseRenewalDate:nextDate},before.version,actor),/Mark the disc as Licensed/);
      assert.deepEqual(await read(),before);
      const version = await save({licenseRenewalDate:nextDate,licenseStatus:'Licensed'},before.version,actor);
      assert.equal(asset.isLicensed,true);
      const current = await read();
      assert.equal(current.answers.licenseStatus,'Licensed');
      assert.equal(current.answers.licenseRenewalDate,nextDate);
      assert.deepEqual(licenceShareMissingDetails(asset),[]);
      const row = licenceReportRow(asset,current.answers,'2026-12-16');
      assert.equal(row.Status,'Licensed');
      assert.ok(!licenceSummaryRows([row],'2026-12-16').some(r=>r.Section==='Renewals'));
      await assert.rejects(save({licenseStatus:'Expired'},before.version,actor),/Another user/);
      await save({licenseStatus:'Expired',licenseRenewalDate:'2000-01-01'},version,'owner');
    }
  } finally {await db.close();}
});
