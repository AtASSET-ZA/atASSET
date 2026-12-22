const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const id='10000000-0000-4000-8000-000000000005';
const prefix='../../../../../lib/';
test('only an active asset owner can confirm the meter of a matching open schedule',async()=>{
 let user='owner',saved=[],queries=[];
 const db={release(){},async query(sql,args){
   queries.push(sql);
   if(!sql.startsWith('SELECT'))return;
   assert.match(sql,/m.user_id=\$2.*m.status='upcoming'/);
   assert.match(sql,/a.user_id=m.user_id/);
   assert.match(sql,/FOR UPDATE OF m,a/);
   return {rows:args[1]==='owner'?[{id:'asset',hours:120,kind:'tractor',specs_json:{},usage_metric:'hours'}]:[]};
 }};
 const {POST}=load('app/api/maintenance/[maintenanceId]/reading/route.ts',{
   [prefix+'auth-session']:{getServerSession:async()=>user?{user:{id:user}}:null},
   [prefix+'asset-register-account-access']:{getAssetRegisterAccountAccess:async()=>({})},
   [prefix+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
   [prefix+'asset-tracking-api']:{smallTrackingBody:async r=>r.data,trackingJson:(data,status=200)=>({status,data})},
   [prefix+'asset-maintenance']:{ensureAssetMaintenanceTables:async()=>{}},
   [prefix+'asset-history-schema']:{setAssetHistoryActor:async()=>{}},
   [prefix+'asset-register-db']:{updateSharedAssetDetails:async(client,owner,asset,{usage})=>{
     if(usage<120)throw Error('Usage cannot decrease.');
     saved.push([owner,asset,usage]);
   }},
   [prefix+'db']:{getDb:()=>({connect:async()=>db})}
 });
 const save=async data=>(await POST({headers:new Headers(),nextUrl:{},data:{reading:120,metric:'hours',assetId:'asset',...data}},{params:{maintenanceId:id}})).status;
 assert.equal(await save({reading:-1}),400);
 assert.equal(await save({reading:119}),400);
 assert.equal(queries.at(-1),'ROLLBACK');
 assert.equal(await save({assetId:'other'}),409);
 assert.equal(await save({metric:'km'}),409);
 user=null;assert.equal(await save(),403);
 user='dealer';assert.equal(await save(),409);
 user='owner';assert.equal(await save(),200);
 assert.deepEqual(saved,[['owner','asset',120]]);
 assert.equal(queries.at(-1),'COMMIT');
});
