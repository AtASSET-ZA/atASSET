const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {PGlite} = require('@electric-sql/pglite');
function load(file,mocks={}) { const exports={}; const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText; new Function('require','exports',code)(name=>name in mocks?mocks[name]:require(name),exports); return exports; }
const validation=load('lib/asset-parts.ts');
const sheet=load('lib/asset-part-sheet.ts',{
 './asset-parts':validation,'./parts-network-csv':load('lib/parts-network-csv.ts'),
 './parts-network-excel':load('lib/parts-network-excel.ts')
});
const excel=load('lib/asset-parts-excel.ts',{'./asset-part-sheet':sheet});
test('Excel part numbers and notes survive download and spreadsheet import',async()=>{
 const file=await excel.partsWorkbook({title:'Test tractor',serialNumber:'000912'},[
   {name:'Oil filter',partNumber:'0007',brand:'=example',notes:'Front mount',itemLabel:'Filters'}
 ]);
 const book=new (require('exceljs').Workbook)();
 await book.xlsx.load(file);
 const tab=book.worksheets[0];
 assert.equal(tab.getCell('B2').numFmt,'@');
 assert.equal(tab.getCell('C2').type,require('exceljs').ValueType.String);
 assert.equal(tab.getCell('F2').value,'Test tractor');
 assert.equal(tab.getCell('G2').value,'000912');
 const cells=await sheet.readFileRows({name:'parts.xlsx',size:file.length,arrayBuffer:async()=>file.buffer});
 const imported=sheet.placeCells([],cells,sheet.keys,0);
 assert.deepEqual(imported.map(row=>sheet.keys.map(key=>row[key])),[['Oil filter','0007','=example','Filters','Front mount']]);
});
const permissions=load('lib/external-share-permissions.ts');
const asset='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222', maintenance='33333333-3333-4333-8333-333333333333';
const draft={requestId:'44444444-4444-4444-8444-444444444444',itemKey:'oil_filter',name:'Oil filter',partNumber:'ABC-001',brand:'Example'};
class AccessError extends Error {constructor(message,status){super(message);this.status=status;}}
test('parts permissions are explicit and read-only links never acquire add access',()=>{
 assert.equal(permissions.normalizeExternalPermissions({maintenanceReports:true}).viewParts,false);
 assert.equal(permissions.normalizeExternalPermissions({viewParts:'true'}).viewParts,false);
 const read=permissions.readOnlyAssetLinkPermissions({viewParts:true,addParts:true});
 assert.equal(read.viewParts,true);assert.equal(read.addParts,false);
});
test('parts input preserves leading zeros and rejects malformed/oversized values',()=>{
 assert.equal(validation.validateAssetPart({...draft,partNumber:' 001-ABC '}).partNumber,'001-ABC');
 for(const patch of [{name:''},{partNumber:123},{notes:'x'.repeat(2001)},{requestId:'bad'},{maintenanceId:'bad'}]) assert.throws(()=>validation.validateAssetPart({...draft,...patch}));
});
test('parts persist against the live asset; permissions, ownership, record links and retries are enforced',async()=>{
 const db=new PGlite();
 await db.exec(`CREATE TABLE account_profiles(user_id text PRIMARY KEY,account_type text);
 INSERT INTO account_profiles VALUES ('recipient','dealer');
 CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text); CREATE TABLE asset_maintenance_records(id uuid PRIMARY KEY,user_id text,asset_register_item_id uuid,title text,maintenance_type text,status text,created_at timestamptz DEFAULT now()); INSERT INTO asset_register_items VALUES ('${asset}','owner'),('${other}','other'); INSERT INTO asset_maintenance_records(id,user_id,asset_register_item_id,title,maintenance_type,status) VALUES ('${maintenance}','other','${other}','Other private service','service','completed');`);
 const client={query:async(sql,args)=>sql.includes('CREATE TABLE IF NOT EXISTS public.asset_parts')?db.exec(sql):sql.includes('pg_advisory_xact_lock')?{rows:[]}:db.query(sql,args),release(){}};
 const pool={...client,connect:async()=>client};
 let user={id:'owner',email:'owner@example.com'}, allowed=new Set(),revoked=false;
 const events=[],usage=[],debits=[];
 let blockDebit=false;
 const seed=require('../lib/maintenance-catalogue-seed.ts');
 const catalogue=load('lib/maintenance-catalogue.ts',{'./maintenance-catalogue-seed':seed});
 const api=load('lib/asset-parts-api.ts',{
 './business-credits':{spendBusinessCredit:async(writer,actor,label,key)=>{assert.equal(writer,client);if(blockDebit)throw Error('Monthly credits used');debits.push({actor,key});}},
 './asset-parts-excel':excel,
 './asset-parts-pdf':{assetPartsPdfResponse:async(request,ownerId,asset,parts,maintenance)=>({status:200,data:{pdf:true,parts,maintenance}})},
 './db':{getDb:()=>pool},'./auth-session':{getServerSession:async()=>user?{user}:null},
 './asset-register-db':{getAssetRegisterItemById:async(owner,id)=>{const result=await db.query('SELECT * FROM asset_register_items WHERE id=$1 AND user_id=$2',[id,owner]);return result.rows.length?{id,maintenanceIdentity:{source:'advanced',familyId:38,sector:'agricultural'}}:null;}},
 './shared-asset-contributions':{contributionScope:async(target,permission)=>{if(!allowed.has(permission))throw new AccessError('Denied',403);return {ownerId:'owner',assetId:asset,user:{id:'recipient',email:'recipient@example.com'},lock:async()=>{if(revoked)throw new AccessError('Revoked',403);}};}},
 './external-lead-access':{ExternalLeadAccessError:AccessError},
 './business-network-api':{businessJson:(data,status=200)=>({data,status}),businessError:e=>({status:400,data:{error:e.message}}),businessBody:async r=>r.body,requireBusinessOrigin:r=>{if(r.origin!=='trusted')throw new AccessError('Origin',403);}},
 './business-network':{limitBusinessAction:async()=>{}},'./maintenance-catalogue-db':{getMaintenanceCatalogue:async()=>seed.maintenanceCatalogueSeed},'./maintenance-catalogue':catalogue,
 './asset-checklist-db':{listAssetChecklistItems:async()=>[]},'./asset-maintenance':{ensureAssetMaintenanceTables:async()=>{}},
 './shared-asset-activity':{ensureSharedAssetActivity:async()=>{},recordSharedAssetActivity:async(c,e)=>events.push(e)},'./sharing-foundation':{ensureSharingFoundation:async()=>{},recordSharingUsage:async e=>usage.push(e)},'./asset-parts':validation
 });
 const call=(method,body=draft,target={ownerAssetId:asset},origin='trusted')=>api.assetPartsRequest({method,body,origin},target);
 try {
  assert.equal((await call('POST')).status,200);
  assert.equal((await call('POST')).status,200);
  assert.equal((await db.query('SELECT * FROM asset_parts')).rows.length,1);
  assert.equal(events.length,1);
  assert.deepEqual(debits,[{actor:'owner',key:'part:'+draft.requestId}]);
  const reuse = {...draft,requestId:other,reuseExisting:true,partNumber:' AbC- 001 ',name:'Alternative label',brand:' example '};
  assert.equal((await call('POST',reuse)).status,200);
  assert.equal((await call('POST',{...reuse,brand:''})).status,200);
  assert.equal((await db.query('SELECT * FROM asset_parts')).rows.length,1);
  assert.equal(debits.length,1);
  assert.equal(events.length,1);
  assert.ok(!validation.sameAssetPart(draft,{...reuse,brand:'Different'}));
  blockDebit=true;
  const blocked={...draft,requestId:'22222222-3333-4444-8555-666666666666'};
  assert.equal((await call('POST',blocked)).status,400);
  assert.equal((await db.query('SELECT * FROM asset_parts WHERE id=$1',[blocked.requestId])).rows.length,0);
  blockDebit=false;
  let read=await call('GET');assert.equal(read.data.parts[0].partNumber,'ABC-001');assert.ok(read.data.suggestions.some(s=>s.id==='oil_filter'));assert.equal(read.data.maintenance.length,0);
  const linked={...draft,requestId:'55555555-5555-4555-8555-555555555555',maintenanceId:maintenance};
  assert.equal((await call('POST',linked)).status,400);
  await db.query('UPDATE asset_maintenance_records SET user_id=$1,asset_register_item_id=$2 WHERE id=$3',['owner',asset,maintenance]);
  assert.equal((await call('POST',linked)).status,200);
  const exportExcel=(target,partIds)=>api.assetPartsRequest({method:'POST',nextUrl:new URL('https://example.test/parts?format=xlsx'),origin:'trusted',body:{partIds}},target);
  const xlsx=await exportExcel({ownerAssetId:asset},[draft.requestId]);
  assert.equal(xlsx.status,200);
  assert.match(xlsx.headers.get('Content-Disposition'),/asset-parts.xlsx/);
  const exported=await sheet.readFileRows({name:'parts.xlsx',arrayBuffer:()=>xlsx.arrayBuffer()});
  assert.equal(exported.length,2);
  assert.equal(exported[1][1],draft.partNumber);
  assert.equal((await exportExcel({ownerAssetId:asset},[other])).status,400);
  const exportPdf=(target,partIds,origin='trusted')=>api.assetPartsRequest({method:'POST',nextUrl:new URL('https://example.test/parts?format=pdf'),origin,body:{partIds}},target);
  assert.equal((await exportPdf({ownerAssetId:asset},[draft.requestId])).data.parts.length,1);
  assert.equal((await exportPdf({ownerAssetId:asset},[other])).status,400);
  assert.equal((await exportPdf({ownerAssetId:asset},[])).status,400);
  assert.equal((await exportPdf({ownerAssetId:asset},[draft.requestId],'foreign')).status,403);
  const edit={action:'edit',partId:draft.requestId,revision:0,name:'Updated filter',partNumber:'00012',brand:'New brand',notes:'Fitting note'};
  assert.equal((await call('POST',edit)).status,200);
  read=await call('GET');assert.equal(read.data.parts.find(p=>p.id===draft.requestId).name,'Updated filter');assert.equal(read.data.parts.find(p=>p.id===draft.requestId).revision,1);
  assert.equal(read.data.parts.find(p=>p.id===draft.requestId).canEdit,true);
  assert.equal((await call('POST',edit)).status,409);
  assert.equal((await call('POST',{...edit,partId:other})).status,404);
  assert.equal((await call('POST',{...edit,name:''})).status,400);
  assert.equal((await call('POST',{action:'renameChoice',itemKey:'oil_filter',name:'Primary oil filter'})).status,200);
  read=await call('GET');assert.equal(read.data.suggestions.find(i=>i.id==='oil_filter').label,'Primary oil filter');
  assert.equal((await call('POST',{action:'deleteChoice',itemKey:'oil_filter'})).status,200);
  read=await call('GET');assert.ok(!read.data.suggestions.some(i=>i.id==='oil_filter'));assert.equal(read.data.parts.length,2);
  assert.equal((await call('POST',{action:'renameChoice',itemKey:'oil_filter',name:'Oil filter'})).status,200);
  const lead={leadId:'lead'};
  assert.equal((await call('GET',draft,lead)).status,403);
  allowed=new Set(['viewParts']);assert.equal((await exportExcel(lead,[draft.requestId])).status,200);assert.equal((await exportPdf(lead,[draft.requestId])).data.pdf,true);read=await call('GET',draft,lead);assert.equal(read.data.parts.length,2);assert.equal(read.data.canAdd,false);assert.equal(read.data.canManageChoices,false);assert.ok(read.data.parts.every(part=>!part.canEdit));assert.equal(read.data.maintenance.length,0);
  assert.equal((await call('POST',draft,lead)).status,403);
  allowed=new Set(['addParts']);assert.equal((await exportExcel(lead,[draft.requestId])).status,403);assert.equal((await exportPdf(lead,[draft.requestId])).status,403);read=await call('GET',draft,lead);assert.deepEqual(read.data.parts,[]);assert.equal(read.data.canAdd,true);
  const added={...draft,requestId:'66666666-6666-4666-8666-666666666666'};
  assert.equal((await call('POST',added,lead,'foreign')).status,403);
  assert.equal((await call('POST',added,lead)).status,200);assert.equal(usage.length,1);
  assert.equal((await call('POST',draft,lead)).status,400); // another actor's request ID
  allowed.add('viewParts');
  assert.equal((await call('POST',{...edit,partId:added.requestId,revision:0},lead)).status,200);
  const token={token:'shared-link',assetId:asset};
  for(const shared of [lead,token]){
    read=await call('GET',draft,shared);
    assert.equal(read.data.canManageChoices,false);
    const own=read.data.parts.find(part=>part.id===added.requestId);
    assert.equal(own.addedByRole,'Dealer or supplier');
    assert.equal(own.canEdit,true);
    assert.ok(read.data.parts.filter(part=>part.id!==added.requestId).every(part=>part.addedByRole==='Owner'&&!part.canEdit));
    assert.ok(read.data.parts.every(part=>!('actorId' in part)));
    assert.equal((await call('POST',{...edit,revision:1},shared)).status,403);
    assert.equal((await call('POST',{action:'delete',partId:linked.requestId,revision:0},shared)).status,403);
    assert.equal((await call('POST',{action:'renameChoice',itemKey:'oil_filter',name:'Shared filter'},shared)).status,403);
    assert.equal((await call('POST',{action:'deleteChoice',itemKey:'oil_filter'},shared)).status,403);
  }
  const sharedRow={...draft,requestId:crypto.randomUUID(),partNumber:'QA-007',category:'Bearings'};
  assert.deepEqual((await call('POST',{action:'bulkAdd',rows:[sharedRow]},token)).data,{ok:true,saved:1,skipped:0});
  read=await call('GET');
  assert.equal(read.data.canManageChoices,true);
  assert.ok(read.data.suggestions.some(item=>item.id==='oil_filter'));
  assert.ok(read.data.parts.every(part=>part.canEdit));
  assert.equal(read.data.parts.find(part=>part.id===sharedRow.requestId).addedByRole,'Dealer or supplier');
  assert.equal((await call('POST',{action:'delete',partId:sharedRow.requestId,revision:0},token)).status,200);
  assert.equal((await call('POST',{...edit,revision:1})).status,200);
  allowed.delete('viewParts');assert.equal((await call('POST',{action:'renameChoice',itemKey:'oil_filter',name:'Denied'},lead)).status,403);allowed.add('viewParts');
  allowed.delete('addParts');assert.equal((await call('POST',{...edit,partId:added.requestId,revision:1},lead)).status,403);allowed.add('addParts');
  revoked=true;allowed.add('viewParts');assert.equal((await exportExcel(lead,[draft.requestId])).status,403);assert.equal((await exportPdf(lead,[draft.requestId])).status,403);assert.equal((await call('POST',{...added,requestId:'77777777-7777-4777-8777-777777777777'},lead)).status,403);
  assert.equal((await call('GET',draft,lead)).status,403);
  user={id:'other',email:'other@example.com'};assert.equal((await call('GET')).status,404);
  user=null;assert.equal((await call('GET')).status,401);
  let appCanAdd=true, appRevoked=false;
  const appTarget={appScope:async()=>({scope:{ownerId:'owner',assetId:asset,user:{id:'field-manager:manager',name:'Field operator',email:''},lock:async()=>{if(appRevoked)throw new AccessError('Revoked',403);}},canView:true,canAdd:appCanAdd,canReadMaintenance:true})};
  const appDraft={...draft,maintenanceId:maintenance,requestId:'88888888-8888-4888-8888-888888888888'};
  assert.equal((await call('POST',appDraft,appTarget)).status,200);
  assert.equal((await call('POST',appDraft,appTarget)).status,200);
  const stored=(await db.query('SELECT actor_id,added_by FROM asset_parts WHERE id=$1',[appDraft.requestId])).rows[0];
  assert.equal(stored.actor_id,'field-manager:manager');assert.equal(stored.added_by,'Field operator');
  const appRead=(await call('GET',draft,appTarget)).data;
  assert.equal(appRead.parts.find(part=>part.id===appDraft.requestId).addedByRole,'Owner team');
  assert.equal((await call('POST',{action:'delete',partId:added.requestId,revision:1},appTarget)).status,403);
  appCanAdd=false;assert.equal((await call('POST',appDraft,appTarget)).status,403);
  assert.equal((await call('GET',draft,appTarget)).data.canAdd,false);
  appRevoked=true;assert.equal((await call('GET',draft,appTarget)).status,403);
  user={id:'owner',email:'owner@example.com'};
  assert.equal((await call('POST',{...edit,partId:added.requestId,revision:1})).status,200);
  assert.equal((await call('POST',{action:'delete',partId:draft.requestId,revision:0})).status,409);
  assert.equal((await call('POST',{action:'delete',partId:draft.requestId,revision:2},undefined,'foreign')).status,403);
  assert.equal((await call('POST',{action:'delete',partId:draft.requestId,revision:2})).status,200);
  assert.equal((await db.query('SELECT * FROM asset_parts WHERE id=$1',[draft.requestId])).rows.length,0);
  assert.ok(events.some(e=>e.action==='Part deleted'&&e.before.partNumber==='00012'));
  const row={...draft,requestId:crypto.randomUUID(),partNumber:'0007',category:'Oil filter'};
  const batch={action:'bulkAdd',rows:[row,{...row,requestId:crypto.randomUUID(),partNumber:'00 07'},
    {...row,requestId:crypto.randomUUID(),category:'Bearings',partNumber:'B-03'}]};
  const before=debits.length;
  assert.equal((await call('POST',batch,appTarget)).status,403);
  assert.equal((await call('POST',{...batch,rows:[row,{...row,requestId:crypto.randomUUID(),name:''}]})).status,400);
  blockDebit=true;
  assert.equal((await call('POST',batch)).status,400);
  assert.equal((await db.query('SELECT id FROM asset_parts WHERE id=$1',[row.requestId])).rows.length,0);
  blockDebit=false;
  assert.deepEqual((await call('POST',batch)).data,{ok:true,saved:2,skipped:1});
  assert.deepEqual((await call('POST',batch)).data,{ok:true,saved:0,skipped:3});
  assert.equal(debits.length,before+2);
  const saved=(await call('GET')).data.parts;
  assert.equal(saved.find(p=>p.partNumber==='0007').itemKey,'oil_filter');
  assert.equal(saved.find(p=>p.partNumber==='B-03').itemLabel,'Bearings');


 } finally {await db.close();}
});

test('native app parts respect assigned assets, view-only roles, revoked rights and actor identity', async()=>{
 let owner={ownerUserId:'owner',ownerAppUserId:'operator',displayName:'Owner operator',permissions:['viewMaintenance','recordMaintenance'],assetScope:'selected',accessibleAssetIds:[asset]};
 let fieldOK=true,assigned=true,recordWork=true, dealerRole=true;
 let tracked={ownerUserId:'owner',assetId:asset,permissions:{canViewParts:true,canAddParts:true,canViewMaintenanceReports:true}};
 const api=load('lib/asset-parts-app-access.ts',{
  './asset-parts':validation,
  './owner-app-access':{getOwnerAppAccess:async()=>owner,ownerAppCan:(a,p)=>a.permissions.includes(p),ownerAppCanAccessAsset:(a,id)=>a.accessibleAssetIds.includes(id)},
  './auth-session':{getServerSession:async()=>({user:{id:'dealer',email:'dealer@example.test'},dealerApp:{role:'staff'}}),isDealerAppSession:()=>true},
  './dealer-app-access':{dealerRoleCan:()=>dealerRole},
  './account-profile':{getAccountProfile:async()=>({accountType:'dealer',accountStatus:'active'})},
  './dealer-maintenance-tracker':{getDealerTrackedAsset:async()=>tracked},
  './external-lead-access':{ExternalLeadAccessError:AccessError},
 });
 const read=(app,id=asset,method='GET')=>api.resolveAppPartsAccess({method},app,id);
 const client={query:async()=>({rows:[{id:asset}]})};
 let result=await read('owner');assert.equal(result.scope.user.id,'owner-app:operator');assert.equal(result.scope.canManageAllParts,true);assert.equal(result.canAdd,true);
 await assert.rejects(()=>read('owner',other),e=>e.status===403);
 owner.permissions=['viewMaintenance'];result=await read('owner');assert.equal(result.canAdd,false);assert.equal(result.canView,true);
 owner.permissions=['viewMaintenance','recordMaintenance'];result=await read('owner',asset,'POST');owner.permissions=['viewMaintenance'];await assert.rejects(()=>result.scope.lock(client),e=>e.status===403);
 tracked.permissions.canAddParts=false;
 const viewOnly=await api.resolveAppPartsAccess({method:'POST',nextUrl:new URL('https://example.test/parts?format=xlsx')},'dealer',asset);
 await viewOnly.scope.lock(client);
 tracked.permissions.canAddParts=true;
 result=await read('dealer');assert.equal(result.scope.canManageAllParts,false);assert.equal(result.canReadMaintenance,true);tracked.permissions.canViewParts=false;await assert.rejects(()=>result.scope.lock(client),e=>e.status===403);
 result=await read('dealer');assert.equal(result.scope.canManageAllParts,false);assert.equal(result.canView,false);assert.equal(result.canAdd,true);
 dealerRole=false;await assert.rejects(()=>read('dealer'),e=>e.status===403);
});
