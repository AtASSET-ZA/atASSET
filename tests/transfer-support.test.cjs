const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {supportTransferHeaders,matchesTransferContext} = load('lib/support-transfer.ts');

test('transfer confirmations are specific to the action and supported account',()=>{
  for(const action of ['send','claim','regenerate','cancel','dispose']){
    const headers = new Headers(supportTransferHeaders({id:'selected'},action));
    assert.ok(matchesTransferContext(headers,'selected',action));
    assert.ok(!matchesTransferContext(headers,'other',action));
    assert.ok(!matchesTransferContext(headers,undefined,action));
    assert.ok(!matchesTransferContext(headers,'selected',action==='send'?'claim':'send'));
    assert.ok(!matchesTransferContext(new Headers(),'selected',action));
    assert.ok(matchesTransferContext(new Headers(),undefined,action));
  }
});

test('support transfers use only the authorized session actor and selected account',async()=>{
  const target = {id:'selected'};
  let session = {user:target,adminSupport:{targetUserId:target.id,adminUserId:'admin'}};
  let active = true;
  const calls = [];
  const route = load('app/api/asset-transfers/route.ts',{
    '../../../lib/auth-session':{getServerSession:async()=>session,isAdminSupportSession:s=>!!s.adminSupport,isDealerAppSession:()=>false},
    '../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>active?{accountType:'dealer'}:null},
    '../../../lib/disposed-register':{transferChoices:async user=>[user]},
    '../../../lib/asset-transfers':{
      sendDisposedAsset:async(...args)=>calls.push(args),
      listOutgoingAssetTransfers:async user=>[user],
      cancelAssetTransfer:async input=>calls.push(input),
      regenerateAssetTransferCode:async input=>calls.push(input),
      claimAssetTransfer:async input=>{calls.push(input);return {assetId:'a',registerId:'r'}},
    },
  });
  const origin='https://www.atasset.co.za';
  const url=origin+'/api/asset-transfers';
  const eventId='00cda3f9-bf7f-4553-bd82-114fe1346120';
  const post=(action,confirmation,source=origin)=>route.POST(new (require('next/server').NextRequest)(url,{method:'POST',
    headers:{origin:source,...supportTransferHeaders(confirmation,action)},
    body:JSON.stringify({action,actorUserId:'fake',buyerUserId:'fake',sellerUserId:'fake',eventId,version:'2',targetRegisterId:'r',transferId:'o'})}));
  assert.deepEqual((await (await route.GET({nextUrl:new URL(url)})).json()).outgoing,['selected']);
  active=false;
  assert.equal((await post('send',target)).status,403);
  active=true;
  for(const action of ['send','claim','regenerate','cancel']){
    assert.equal((await post(action)).status,403);
    assert.equal((await post(action,{id:'other'})).status,403);
    assert.equal((await post(action,target,'https://example.org')).status,403);
    assert.equal((await post(action,target)).status,200);
  }
  assert.equal(calls.length,4);
  assert.deepEqual(calls[0],['selected',eventId,'2','admin']);
  assert.equal(calls[1].buyerUserId,'selected');
  for(const call of calls.slice(1))assert.equal(call.actorUserId,'admin');
  for(const call of calls.slice(2))assert.equal(call.sellerUserId,'selected');
  session=null;
  assert.equal((await post('regenerate',target)).status,401);
  assert.equal(calls.length,4);
  session={user:target};
  assert.equal((await post('send',target)).status,403);
  assert.equal((await post('send')).status,200);
  assert.equal(calls.at(-1)[3],'selected');
});

test('expired support stays on the transfer while normal logins keep their existing handling',()=>{
  const {checkTransferSession}=load('lib/support-transfer.ts');
  const target={id:'dealer'};
  assert.throws(()=>checkTransferSession(401,target),/Reopen this account from Admin/);
  assert.doesNotThrow(()=>checkTransferSession(401));
  for(const status of [200,400,403,409,500]) assert.doesNotThrow(()=>checkTransferSession(status,target));
});
