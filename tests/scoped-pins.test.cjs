const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const ts=require('typescript');
const fs=require('node:fs');

function load(file,mocks={}){
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  new Function('require','exports',code)(n=>mocks[n.split('/').at(-1)]||require(n),exports);
  return exports;
}

test('owner-only settings, hash storage, legacy schedule, independent PIN removal and revocation',async()=>{
  process.env.SCAN_COOKIE_SECRET='isolated-unit-test';
  const pg=new PGlite();
  try{
    const asset='20000000-0000-4000-8000-000000000001';
    const job='10000000-0000-4000-8000-000000000001';
    await pg.exec(`
      CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text);
      INSERT INTO asset_register_items VALUES('${asset}','owner');
      CREATE TABLE asset_maintenance_records(id uuid PRIMARY KEY,user_id text,asset_register_item_id uuid,status text,maintenance_type text);
      INSERT INTO asset_maintenance_records VALUES('${job}','owner','${asset}','upcoming','service');
      CREATE TABLE maintenance_schedule_routes(record_id uuid PRIMARY KEY,owner_id text,asset_id uuid,routing jsonb,member_id uuid);
    `);
    const db={getDb:()=>({
      connect:async()=>({query:pg.query.bind(pg),release(){}}),
      query:(sql,values)=>values?pg.query(sql,values):pg.exec(sql)
    })};
    const hashing=load('lib/scan-pin.ts');
    const pins=load('lib/scoped-pins.ts',{db,'scan-pin':hashing});
    let id='other';
    const api=load('app/api/access-pins/route.ts',{
      db,'scan-pin':hashing,'scoped-pins':pins,
      'auth-session':{getServerSession:async()=>({user:{id}})},
      'asset-maintenance':{ensureAssetMaintenanceTables:async()=>{}},
      'business-network-api':{requireBusinessOrigin(){},businessBody:async r=>r.body,businessJson:(data,status=200)=>({status,data})}
    });
    const call=(kind,pin)=>api.POST({method:pin===undefined?'GET':'POST',body:{pin},nextUrl:new URL('https://example.org/?kind='+kind+'&id='+(kind==='job'?job:asset))});
    assert.equal((await call('asset','0045')).status,404);
    assert.equal((await call('job','123456')).status,404);
    const share=()=>api.POST({method:'POST',body:{action:'share'},nextUrl:new URL('https://example.org/?kind=job&id='+job)});
    assert.equal((await share()).status,404);
    id='owner';
    assert.equal((await call('asset','001')).status,400);
    assert.deepEqual((await call('asset','0045')).data,{active:true,path:null});
    const hash=(await pg.query('SELECT pin_hash FROM asset_access_pins')).rows[0].pin_hash;
    assert.equal(await hashing.verifyScanPin('0045',hash),true);
    assert.equal((await call('job')).data.active,false);
    const shared=(await share()).data;
    assert.equal(shared.active,false);
    assert.match(shared.path,/^\/maintenance-reminder\/job-[a-f0-9-]{36}$/);
    assert.deepEqual((await share()).data,shared);
    assert.equal((await call('job',null)).data.path,null);
    assert.notEqual((await share()).data.path,shared.path);
    const created=await call('job','123456');
    assert.deepEqual((await share()).data,created.data);
    const row=(await pg.query('SELECT link_key,email_pin FROM maintenance_access_pins')).rows[0];
    assert.notEqual(row.email_pin,'123456');
    assert.equal(pins.openEmailPin(job,row.link_key,row.email_pin),'123456');
    assert.throws(()=>pins.openEmailPin(asset,row.link_key,row.email_pin));
    assert.throws(()=>pins.openEmailPin(job,asset,row.email_pin));
    assert.equal(JSON.stringify(created.data).includes('123456'),false);
    assert.match(created.data.path,/^\/maintenance-reminder\/job-[a-f0-9-]{36}$/);
    assert.equal((await pg.query("SELECT routing->>'email' AS email FROM maintenance_schedule_routes")).rows[0].email,'off');
    assert.equal((await call('asset',null)).data.active,false);
    assert.equal((await call('job')).data.active,true);
    await pg.exec("UPDATE maintenance_schedule_routes SET member_id=gen_random_uuid()");
    assert.equal((await call('job')).data.active,false);
    assert.equal((await call('job','112233')).data.active,true);
    await pg.exec("UPDATE asset_maintenance_records SET maintenance_type='checkup'");
    assert.equal((await call('job')).data.path,null);
    assert.ok((await share()).data.path);
    await pg.exec("UPDATE asset_maintenance_records SET status='done'");
    assert.equal((await share()).status,404);
    await pg.exec("UPDATE asset_maintenance_records SET status='upcoming'");
    assert.equal((await call('job')).data.path,null);
    await share();
    await pg.exec('DELETE FROM maintenance_schedule_routes');
    assert.equal((await pg.query('SELECT * FROM maintenance_access_pins')).rows.length,0);
  }finally{await pg.close()}
});

test('new delegated jobs offer a PIN without requiring a PIN choice screen',()=>{
  function ui(path){
    const exports={};
    const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{
      module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022
    }}).outputText;
    new Function('require','exports',code)(n=>n.includes('WholeRowGrid')?{default:'div'}:n.startsWith('.')?{default:{}}:require(n),exports);
    return exports;
  }
  const {scheduleSlides,canOfferJobPin}=ui('app/maintenance/schedule-steps.ts');
  for(const route of [{manager:'dealer',email:'dealer'}, {manager:'workshop',email:'custom'}, {manager:'team',email:'custom'}]){
    assert.equal(canOfferJobPin(true,route),true);
    assert.equal(canOfferJobPin(false,route),false);
    assert.deepEqual(scheduleSlides(false,route,true).slice(-2),['Email reminder','Notes']);
    assert.deepEqual(scheduleSlides(false,route,true,true).slice(-2),['Your temporary PIN','Notes']);
    assert.ok(!scheduleSlides(false,route,false,true).includes('Your temporary PIN'));
    assert.ok(!scheduleSlides(true,route,true,true).includes('Your temporary PIN'));
  }
  assert.equal(canOfferJobPin(true,{manager:'team',email:'owner'}),false);
  assert.equal(canOfferJobPin(true,{manager:'team',email:'off'}),false);
  const {TemporaryPinOption,TemporaryPinStep}=ui('components/ScopedPin.tsx');
  const render=(component,props)=>require('react-dom/server').renderToStaticMarkup(require('react').createElement(component,props));
  for(const maintenanceType of ['service','checkup','repair']){
    const choice=render(TemporaryPinOption,{maintenanceType,emailEnabled:true});
    assert.match(choice,/Allow completion with a temporary PIN/);
    assert.match(choice,/role="switch"/);
    assert.doesNotMatch(choice,/checked=|<output/);
    assert.match(render(TemporaryPinOption,{maintenanceType,pin:'012345',emailEnabled:true}),/checked=/);
    const manual=render(TemporaryPinStep,{maintenanceType,pin:'012345',emailEnabled:false});
    assert.match(manual,/Email reminders are off/);
    assert.doesNotMatch(manual,/will be included in maintenance emails/);
    const result=render(TemporaryPinStep,{maintenanceType,pin:'012345',emailEnabled:true});
    assert.match(result,/will be included in maintenance emails/);
    assert.match(result,/Copy PIN/);
    assert.match(result,/Generate new PIN/);
    assert.ok(result.includes('only for this '+maintenanceType));
    assert.match(result.replace(/<[^>]*>/g,''),/012345/);
  }
});

test('sign-in returns to the precise job without accepting external destinations or PIN parameters',()=>{
  const {sharedEnquiryReturnTo}=load('lib/external-share-permissions.ts');
  const path='/maintenance-reminder/job-10000000-0000-4000-8000-000000000001';
  assert.equal(sharedEnquiryReturnTo(path),path);
  assert.equal(sharedEnquiryReturnTo(path+'?pin=123456'),null);
  assert.equal(sharedEnquiryReturnTo('https://example.test'+path),null);
});
