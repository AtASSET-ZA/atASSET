const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
const hostingPricing=require('./helpers/load-ts.cjs')('lib/hosting-pricing.ts');
function load(file,mocks){const exports={};mocks={
  '../../lib/hosting-pricing':hostingPricing,
  '../../lib/billing':{getOwnerBillingSummary:async()=>({interval:null,manualInvoice:false}),isAccountBillingHeld:async()=>true,listBillingPlans:async()=>[]},
  '../../components/BusinessCredits':{default:'BusinessCredits',getBusinessCredits:async()=>({workspace:{role:'owner',paid_since:null,upgrade_requested_at:null},balance:{limit:500,used:82,held:1}})}, '../../components/AccountDirectoryListing':{default:'DirectoryListing'}, '../business/business-client':{default:'BusinessDetails'}, '../../lib/business-accounts':{readBusinessAccount:async()=>({review:{website:'',evidence:''}})}, '../business/page.module.css':{default:{}}, ...mocks};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(id=>id in mocks?mocks[id]:require(id),exports);return exports;}
const token='a'.repeat(43);
const lead={share:{senderName:'Private sender',assets:[{title:'Private tractor',serialNumber:'PRIVATE-SERIAL'}]},details:{recipientEmail:'private@example.test',request:'Private request'},reports:[{id:'report',label:'Private report'}]};
const mocks={
 '../../../components/SharedAssetUnavailable':{default:'Unavailable'},
 '../../../lib/asset-permissions':require('./helpers/load-ts.cjs')('lib/asset-permissions.ts'),
 '../../../lib/asset-display-details':require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
 '../../../lib/register-paperwork':require('./helpers/load-ts.cjs')('lib/register-paperwork.ts'),
 '../../../lib/received-register':{receivedRegisters:async()=>[]},
 '../../../components/SharedAudienceRegister':{default:'AudienceRegister',SharedReportDownload:'AudienceReportButtons'},
 '../../../lib/register-audience-data':{},
 '../../../lib/dealer-maintenance-tracker':{listActiveDealerMaintenanceLeadAccess:async()=>[]},
 '../../../components/SharedEnquiryLive':{default:'Live'},
 '../../../components/SharedEnquiryLanding':{default:'Landing'},
 '../../../components/AppHeader':{default:'Header'},
 '../../../components/SharedAssetPasswordGate':{default:'PasswordGate'},
 '../../../components/asset-register/SharedEnquiryRequest':{default:'Request'},
 '../../../components/asset-register/SharedAssetCards':{default:'AssetCards'},
 '../../../lib/external-lead-access':{externalLeadAccess:async()=>({access:'sign-in'}),leadAllows:()=>true},
 '../../../lib/guest-leads':{readLeadPage:async()=>lead},
 '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>({exists:false,protected:false,unlocked:true})},
 './page.module.css':{},
};
test('shared links show the sender introduction for authorized users and keep protected data behind access checks',async()=>{
 for(const access of ['sign-in','owner-account','wrong-recipient','verify-email','request-access','suspended','approval-required']){
  const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,'../../../lib/external-lead-access':{externalLeadAccess:async()=>({access}),leadAllows:()=>true}});
  const output=await page.default({params:{token}});
  assert.equal(output.props.children[1].type,'Landing');
  assert.deepEqual(output.props.children[1].props,{returnTo:'/asset-share/'+token+'?open=1',access,summary:{senderName:'Private sender',assetCount:1}});
  const opened=await page.default({params:{token},searchParams:{open:'1'}});
  assert.equal(opened.props.children[1].type,'Landing');
  assert.equal(opened.props.children[1].props.children,undefined);
  for(const secret of ['Private tractor','PRIVATE-SERIAL','private@example.test','Private request','Private report']) assert.ok(!JSON.stringify(opened).includes(secret));
 }
 for(const access of ['read-only','active','owner']){
  const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,'../../../lib/external-lead-access':{externalLeadAccess:async()=>({access}),leadAllows:()=>true}});
  const landing=await page.default({params:{token}});
  assert.equal(landing.props.children[1].type,'Landing');
  assert.equal(landing.props.children[1].props.children[1].props.share,lead.share);
  const output=await page.default({params:{token},searchParams:{open:'1'}});
  assert.equal(output.props.children[1].props.children[1].props.share,lead.share);
  assert.equal(output.props.children[1].props.children[1].props.request,undefined);
 }
});
test('a signed-in licensing recipient opens an old dealer link in the scoped register',async()=>{
 const id='bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
 const viewer={id:'recipient',email:'recipient@example.test'};
 const sharing={...lead,ownerId:'sender',originalIds:[id],details:{...lead.details,audience:'Dealer'},
   share:{...lead.share,assets:[{assetId:id,title:'Tractor',valueExVat:220400}]}};
 let accountSubtype='licensing-services';
 const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
   '../../leads/ReceivedRegisterView':{default:'Register'},
   '../../../lib/guest-leads':{readLeadPage:async()=>sharing},
   '../../../lib/external-lead-access':{externalLeadAccess:async()=>({access:'active',user:viewer,recipientProfile:{accountType:'dealer',accountSubtype}}),leadAllows:()=>true},
   '../../../lib/register-audience-data':{buildAudienceReport:async()=>({rows:[{}]})},
   '../../../lib/dealer-asset-details':{dealerDetailLabels:[]},
 });
 const output=await page.default({params:{token}});
 assert.equal(output.props.children[1].type,'Register');
 assert.deepEqual(output.props.children[1].props,{viewer,owner:'sender',ids:[id],presented:token});
 assert.doesNotMatch(JSON.stringify(output),/220400/);
 accountSubtype='maintenance-services';
 const dealer=await page.default({params:{token}});
 assert.equal(dealer.props.children[1].props.children[1].type,'AssetCards');
 assert.equal(dealer.props.children[1].props.children[1].props.share.assets[0].valueExVat,220400);
});

test('old invitation URLs redirect enquiries before serializing asset names',async()=>{
 const page=load('app/business-network/accept/page.tsx',{...mocks,'../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>({exists:true})},'next/navigation':{redirect:path=>{throw Error(path);}}});
 await assert.rejects(page.default({searchParams:{share:token}}),{message:'/asset-share/'+token});
});

test('umbrella welcome contains only the sender and count',async()=>{
 const grouped={...lead,share:{...lead.share,umbrellaName:'Vehicles'}};
 const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,'../../../lib/guest-leads':{readLeadPage:async()=>grouped},'../../../lib/external-lead-access':{externalLeadAccess:async()=>({access:'sign-in'}),leadAllows:()=>true}});
 const output=await page.default({params:{token}});
 assert.deepEqual(output.props.children[1].props.summary,{senderName:'Private sender',assetCount:1});
 assert.ok(!JSON.stringify(output).includes('PRIVATE-SERIAL'));
});

test('protected shares check the account before offering the password prompt',async()=>{
 const ownerId='sender';
 for (const access of ['sign-in','owner-account','owner','read-only']) {
  const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
   '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>({exists:true,ownerId,protected:true,unlocked:false,assetCount:2})},
   '../../../lib/guest-leads':{readProtectedShareSenderName:async()=>'Sender',readLeadPage:()=>assert.fail('locked share content read')},
   '../../../lib/external-lead-access':{externalLeadAccess:async lead=>{assert.equal(lead.ownerId,ownerId);return {access};}},
  });
  const landing=(await page.default({params:{token}})).props.children[1].props;
  const allowed=access==='owner' || access==='read-only';
  assert.equal(landing.access,allowed?'locked':access);
  assert.equal(landing.passwordToken,allowed?token:undefined);
  assert.equal(landing.children,undefined);
 }
});

test('malformed asset share tokens stop before password or database checks',async()=>{
 let passwordChecks=0,leadReads=0;
 const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
  '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>{passwordChecks++;return{exists:false,protected:false,unlocked:true};}},
  '../../../lib/guest-leads':{readLeadPage:async()=>{leadReads++;return null;}},
 });
 const output=await page.default({params:{token:'invalid'}});
 assert.equal(output.props.children[1].type,'Unavailable');
 assert.equal(output.props.children[1].props.maintenance,false);
 assert.equal(passwordChecks,0);
 assert.equal(leadReads,0);
});

test('an Owner opening the shared inbox goes to Workspace before any inbox data loads', async () => {
  let accountType = 'owner';
  const shareId='a'.repeat(64);
  const page = load('app/shared-enquiries/page.tsx', {
    'next/navigation': {redirect(path) { throw Error(path); }},
    '../../lib/shared-asset-notifications': {resolveNotificationShare:async(viewer,id)=>{
      assert.equal(viewer.id,'current');
      return id===shareId ? 'authorized-link' : null;
    }},
    '../../lib/auth-session': {getServerSession: async () => ({user: {id: 'current'}})},
    '../../lib/account-profile': {getAccountProfile: async () => ({accountType, accountStatus: 'active'})},
    '../../lib/sharing-foundation': {sharingPlan: () => assert.fail('unexpected plan lookup')},
    '../../lib/guest-leads': {listReceivedSharedEnquiries: () => assert.fail('unexpected inbox read')},
    '../../components/AppHeader': {}, '../../components/SharedAccountHero': {},
    '../../components/leads/ReceivedShareMenu': {}, '../../components/asset-register/ReceivedShareCard': {},
    '../leads/shared-assets.module.css': {},
  });
  await assert.rejects(page.default(), {message: '/workspace'});
  await assert.rejects(page.default({searchParams:{shareId}}), {message:'/workspace'});
  await assert.rejects(page.default({searchParams:{shareId:'invalid'}}), {message:'/workspace'});
  accountType = 'business';
  await assert.rejects(page.default(), {message: '/business'});
});

test('signed-in free Dealers return to their enquiry or hub instead of the unpaid-account screen',async()=>{
 let status='pending_payment';
 const page=load('app/auth/page.tsx',{
  '../../lib/signup-introducer':{signupIntroducer:async()=>null},
  '../../lib/sharing-foundation':{sharingPlan:async()=> 'free'},
  '../../lib/external-share-permissions':load('lib/external-share-permissions.ts',{}),
  '../../components/AppHeader':{default:'Header'},'../../components/SwitchAccountButton':{default:'Switch'},'./page.module.css':{default:{}},
  'next/navigation':{redirect:path=>{throw Error(path);}},
  '../../lib/account-access':{getAccountAccess:async()=>({isActive:false})},
  '../../lib/account-profile':{getAccountProfile:async()=>({accountType:'dealer',accountStatus:status})},
  '../../lib/auth-session':{getAnyServerSession:async()=>({user:{id:'free',email:'free@example.test'}})},
  '../../lib/middleman-account':{},'./auth-client':{default:'Auth'},
 });
 await assert.rejects(page.default({searchParams:{returnTo:'/asset-share/'+token+'?open=1'}}),{message:'/asset-share/'+token+'?open=1'});
 await assert.rejects(page.default({}),{message:'/shared-enquiries'});
 assert.ok(await page.default({searchParams:{switchAccount:'1'}}));
 status='suspended';assert.ok(await page.default({}));
});

test('resend verification uses the signed-in email and a safe return destination',async()=>{
 let session=null,sent=null,limited=0;
 const route=load('app/api/shared-account/verification/route.ts',{
  '../../../../lib/auth-session':{getAnyServerSession:async()=>session},
  '../../../../lib/auth':{auth:{api:{sendVerificationEmail:async value=>{sent=value.body;}}}},
  '../../../../lib/external-share-permissions':load('lib/external-share-permissions.ts',{}),
  '../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:(a,b)=>a===b},
  '../../../../lib/business-network':{limitBusinessAction:async()=>{limited++;}},
 });
 const request=(body={},origin='https://aim4price.test')=>new Request('https://aim4price.test/api/shared-account/verification',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await route.POST(request())).status,401);
 session={user:{id:'free',email:'real@example.test'}};
 assert.equal((await route.POST(request({},'https://evil.test'))).status,403);
 assert.equal((await route.POST(request({email:'forged@example.test',returnTo:'https://evil.test'}))).status,200);
 assert.deepEqual(sent,{email:'real@example.test',callbackURL:'/shared-enquiries'});
 const returnTo='/asset-share/'+token+'?open=1';
 assert.equal((await route.POST(request({returnTo}))).status,200);
 assert.equal(sent.callbackURL,returnTo);assert.equal(limited,2);
});

test('account storage matches Admin, counts ready files once and isolates the signed-in account', async () => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  const {getAccountStorageUsage, buildLogicalClientStorageSelect} = require('./helpers/load-ts.cjs')(
    'lib/admin-storage-usage.ts', {'./db': {getDb: () => db}},
  );
  try {
    await db.exec(`
      create table asset_register_uploads (user_id text, byte_size int, content_type text, created_at timestamptz);
      create table asset_register_bucket_uploads (like asset_register_uploads, storage_state text);
      insert into asset_register_uploads values ('owner', 840000000, 'image/jpeg'), ('other', 1234, 'application/pdf');
      insert into asset_register_bucket_uploads values
        ('owner', 320000000, 'application/pdf', now(), 'ready'),
        ('owner', 80000000, 'application/octet-stream', now(), 'ready'),
        ('owner', 20000000, 'image/png', now(), 'failed'),
        ('owner', 10000000, 'image/png', now(), 'pending'),
        ('other', 900000000, 'image/jpeg', now(), 'ready');
    `);
    assert.deepEqual(await getAccountStorageUsage('new'), {photos:'0 B', documents:'0 B', other:'0 B', total:'0 B'});
    assert.deepEqual(await getAccountStorageUsage('owner'), {
      photos:'840.00 MB', documents:'320.00 MB', other:'80.00 MB', total:'1.24 GB',
    });
    await db.exec(`
      create table account_profiles (user_id text, logo_url text, extra_photo_urls jsonb);
      insert into account_profiles values
        ('client', 'data:image/png;base64,AQID', '["data:image/png;base64,AQ==", "/api/uploads/photo"]'),
        ('other', 'data:image/png;base64,AQID', '[]');
      create table account_user_messages (sender_user_id text, image_size_bytes int, document_bytes bytea, document_size_bytes int);
      insert into account_user_messages values ('client', 5, decode('aabb', 'hex'), 2), ('other', 9999, null, 0);
      create table asset_partner_notes (partner_user_id text, attachment_content_type text, attachment_byte_size int);
      insert into asset_partner_notes values ('client', 'text/csv', 10);
      create table fuel_late_entry_evidence (user_id text, byte_size int);
      insert into fuel_late_entry_evidence values ('client', 6);
    `);
    assert.deepEqual(await getAccountStorageUsage('client'), {
      photos:'9 B', documents:'12 B', other:'6 B', total:'27 B',
    });
    const admin = await db.query(`select user_id, sum(byte_size)::text as bytes
      from (${await buildLogicalClientStorageSelect()}) uploads group by user_id`);
    assert.deepEqual(Object.fromEntries(admin.rows.map(row => [row.user_id, row.bytes])), {
      owner:'1240000000', client:'27', other:'900011236',
    });
  } finally {
    await db.close();
  }
});

test('a storage failure leaves usage unavailable rather than showing zero bytes', async t => {
  const error = new Error('Storage unavailable');
  const log = t.mock.method(console, 'error', () => {});
  const {getAccountStorageUsage} = require('./helpers/load-ts.cjs')('lib/admin-storage-usage.ts', {
    './db': {getDb: () => ({query: async () => {throw error;}})},
  });
  assert.equal(await getAccountStorageUsage('owner'), null);
  assert.equal(log.mock.calls[0].arguments[1], error);
});

test('account overview counts active items only in the current user’s own registers', async t => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  const {countActiveRegisterAssets} = require('./helpers/load-ts.cjs')(
    'lib/asset-registers.ts', {'./db': {getDb: () => db}},
  );
  try {
    await db.exec(`
      create table asset_registers (id int primary key, user_id text);
      create table asset_register_items (user_id text, register_id int, lifecycle_state text);
      insert into asset_registers values (1,'owner'), (2,'owner'), (3,'other');
      insert into asset_register_items values
        ('owner',1,'active'), ('owner',2,'active'), ('owner',2,null),
        ('owner',1,'disposed'), ('owner',2,'transfer_pending'),
        ('other',3,'active'), ('other',1,'active'), ('owner',3,'active');
    `);
    assert.equal(await countActiveRegisterAssets('owner'), 3);
    assert.equal(await countActiveRegisterAssets('other'), 1);
    assert.equal(await countActiveRegisterAssets('new'), 0);
    await db.exec('drop table asset_register_items');
    t.mock.method(console, 'error', () => {});
    assert.equal(await countActiveRegisterAssets('owner'), null);
  } finally {
    await db.close();
  }
});

test('free Business and Business account pages open the real account with invoices without Desktop access',async()=>{
 for(const role of ['business','dealer']) {
  const profile={accountType:role,accountStatus:'active',userId:'shared-user'};
  const page=load('app/account/page.tsx',{
   '../../lib/admin-storage-usage':{getAccountStorageUsage:async id=>{assert.equal(id,'shared-user');return {total:'8 B'};}},
   '../../lib/asset-registers':{countActiveRegisterAssets:async id=>{assert.equal(id,'shared-user');return 6;}},
  '../../lib/middleman-account':load('lib/middleman-account.ts',{}),
   '../../lib/team-login':{getManagedTeamActor:async()=>null},
   '../../lib/team-access':{canManageTeamAccess:async()=>false},
   '../../lib/auth-session':{getAnyServerSession:async()=>({user:{id:'shared-user'}})},
   '../../lib/account-profile':{getAccountProfile:async()=>profile,getAccountScanPinStatus:async()=>{throw Error('Shared account must not load paid QR controls');}},
   '../../lib/sharing-foundation':{sharingPlan:async()=> 'free'},
   '../../lib/account-access':{requireActivePageAccess:async()=>{throw Error('Shared account must not require Desktop');}},
   'next/navigation':{redirect:path=>{throw Error('redirect:'+path);}},
   './account-client':{default:'AccountClient'},
  });
  const result=await page.default();assert.equal(result.type,'AccountClient');assert.equal(result.props.initialProfile,profile);assert.equal(result.props.sharedAccount,true);assert.equal(result.props.canManageDesktopUsers,false);assert.equal(result.props.sharedSettings,undefined);if(role==='business')assert.equal(result.props.subscription.remaining,417);
  assert.equal(result.props.storageUsage.total,'8 B');
  assert.equal(result.props.assetCount,6);
 }
});
test('suspended free accounts still follow the account access block',async()=>{
 const page=load('app/account/page.tsx',{
  '../../lib/admin-storage-usage':{getAccountStorageUsage:async()=>assert.fail('Suspended accounts must not read storage')},
  '../../lib/asset-registers':{countActiveRegisterAssets:async()=>assert.fail('Suspended accounts must not read asset counts')},
  '../../lib/middleman-account':load('lib/middleman-account.ts',{}),
   '../../lib/team-login':{getManagedTeamActor:async()=>null},
   '../../lib/team-access':{canManageTeamAccess:async()=>false},
  '../../lib/auth-session':{getAnyServerSession:async()=>({user:{id:'shared-user'}})},
  '../../lib/account-profile':{getAccountProfile:async()=>({accountType:'business',accountStatus:'suspended'})},
  '../../lib/sharing-foundation':{sharingPlan:async()=> 'free'},
  '../../lib/account-access':{},'next/navigation':{redirect:path=>{throw Error('redirect:'+path);}},'./account-client':{default:'AccountClient'},
 });
 await assert.rejects(page.default(),/redirect:\/pending-payment/);
});

test('free Business login defaults to Shared enquiries while preserving explicit asset links',async()=>{
 const page=load('app/auth/page.tsx',{
  '../../lib/signup-introducer':{signupIntroducer:async()=>null},
  '../../lib/sharing-foundation':{sharingPlan:async()=> 'free'},
  '../../lib/external-share-permissions':load('lib/external-share-permissions.ts',{}),
  '../../components/AppHeader':{default:'Header'},'../../components/SwitchAccountButton':{default:'Switch'},'./page.module.css':{default:{}},
  'next/navigation':{redirect:path=>{throw Error(path);}},
  '../../lib/account-access':{getAccountAccess:async()=>({isActive:true})},
  '../../lib/account-profile':{getAccountProfile:async()=>({accountType:'business',accountStatus:'active'})},
  '../../lib/auth-session':{getAnyServerSession:async()=>({user:{id:'free',email:'free@example.test'}})},
  '../../lib/middleman-account':{},'./auth-client':{default:'Auth'},
 });
 await assert.rejects(page.default({}),{message:'/business'});
 await assert.rejects(page.default({searchParams:{returnTo:'/asset-share/'+token+'?open=1'}}),{message:'/asset-share/'+token+'?open=1'});
});

test('standard, legacy and addressed links require sign-in before showing any assets', async()=>{
 for(const details of [null,{accessMode:'signed-in',permissions:{}},{accessMode:'owner-approval'},
   {accessMode:'signed-in',recipientUserId:'invited'},{recipientWhatsApp:'+27111111111'},{recipientEmail:'invited@example.test'}]) {
  const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,'../../../lib/guest-leads':{readLeadPage:async()=>({...lead,details})}});
  for (const searchParams of [{},{open:'1'}]) {
   const result=await page.default({params:{token},searchParams});
   assert.equal(result.props.children[1].props.access,'sign-in');
   assert.equal(result.props.children[1].props.children,undefined);
   assert.doesNotMatch(JSON.stringify(result),/PRIVATE-SERIAL|Private tractor/);
  }
 }
});

test('Business opens its inbox directly and only reads shares for active verified recipients',async()=>{
 let verified=true, paused=false, reads=0, empty=false;
 const shared={token,sender:'Sender',title:'Vehicles',assets:[{id:'one',title:'Tractor'},{id:'two',title:'Truck'}]};
 const link='/asset-share/'+token+'?open=1';
 const page=load('app/business/page.tsx',{
  '../../components/SharedAssetUnavailable':{default:'Unavailable'},
  '../../components/SharedEnquiryLanding':{default:'Landing'},
  '../asset-share/[token]/AssetShareView':{default:'AssetShareView'},
  '../../components/AppHeader':{default:'Header'},
  './BusinessSharedAssets':{default:'Inbox'},
  '../asset-register/page.module.css':{default:{}},
  '../../lib/received-register':{registerInbox:async()=>{reads++;return {shares:empty ? [] : [shared]};}},
  '../leads/ReceivedRegisterView':{default:'Register'},
  '../../lib/received-grants':{receivedGrants:async()=>shared.assets.map(a=>({source:token,asset_id:a.id,enabled:true}))},
  '../../lib/auth-session':{getServerSession:async()=>({user:{id:'business',email:'free@example.test',emailVerified:verified}})},
  '../../lib/business-accounts':{readBusinessAccount:async()=>({profile:{accountType:'business',accountStatus:'active',businessName:'Smith & Co'}})},
  '../../lib/business-workspaces':{businessWorkspaceSummary:async()=>({suspended:paused})},
  '../../lib/external-share-permissions':{sharedEnquiryReturnTo:value=>value===link?link:null},
  'next/navigation':{redirect:path=>{throw Error(path);}}
 });
 const inbox=async()=> (await page.default({})).props.children[1].props;
 assert.deepEqual(await inbox(),{shares:[shared],notice:''});
 await assert.rejects(page.default({searchParams:{returnTo:link}}),{message:link});
 verified=false;assert.deepEqual((await inbox()).shares,[]);assert.equal((await inbox()).requestFor,undefined);
 paused=true;verified=true;assert.match((await inbox()).notice,/paused/);
 assert.equal(reads,1);
 paused=false;empty=true;
 assert.deepEqual((await inbox()).requestFor,{email:'free@example.test',businessName:'Smith & Co'});
 for(const [selection,component] of [[{group:token},'AssetShareView'],[{share:token,asset:'one'},'AssetShareView']]){
   const legacy=await page.default({searchParams:{...selection,welcome:'1'}});
   const direct=await page.default({searchParams:selection});
   assert.equal(legacy.props.children[1].type,component);
   assert.deepEqual(legacy.props.children[1].props,direct.props.children[1].props);
 }
});

test('Admin opening a Free Business account sees that user’s subscription and credits', async () => {
  const profile = {accountType:'business', accountStatus:'active'};
  const page = load('app/account/page.tsx', {
    '../../lib/admin-storage-usage':{getAccountStorageUsage:async id=>{assert.equal(id,'client');return {total:'25 B'};}},
    '../../lib/asset-registers':{countActiveRegisterAssets:async id=>{assert.equal(id,'client');return 12;}},
    '../../lib/auth-session':{getAnyServerSession:async()=>({user:{id:'admin'}})},
    '../../lib/account-access':{requireActivePageAccess:async()=>({session:{user:{id:'client'}}})},
    '../../lib/account-profile':{getAccountProfile:async user=>user.id==='client'?profile:{accountType:'owner'}},
    '../../lib/team-login':{getManagedTeamActor:async()=>null},
    '../../lib/team-access':{canManageTeamAccess:async()=>true},
    '../../lib/sharing-foundation':{sharingPlan:async()=> 'desktop'},
    '../../lib/middleman-account':load('lib/middleman-account.ts',{}),
    '../../components/BusinessCredits':{default:'Credits',getBusinessCredits:async id=>{
      assert.equal(id,'client');
      return {workspace:{role:'owner'},balance:{limit:500,used:3,held:2}};
    }},
    'next/navigation':{redirect:path=>assert.fail(path)},
    './account-client':{default:'AccountClient'},
  });
  const {props} = await page.default();
  assert.equal(props.initialProfile,profile);
  assert.equal(props.sharedAccount,true);
  assert.equal(props.canManageDesktopUsers,false);
  assert.equal(props.subscription.fullAccess,false);
  assert.equal(props.subscription.remaining,495);
  assert.equal(props.storageUsage.total,'25 B');
  assert.equal(props.assetCount,12);
});

test('opening an inbox member inline keeps the selected asset and applies the share access checks',async()=>{
 const id='bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
 const grouped={...lead,ownerId:'owner',share:{...lead.share,assets:[{assetId:id,title:'Tractor'}]}};
 for(const access of ['active','read-only','wrong-recipient']){
  const view=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
   '../../../lib/dealer-maintenance-tracker':{listActiveDealerMaintenanceLeadAccess:async input=>{
    assert.deepEqual(input,{dealerUserId:'receiver',leads:[{ownerUserId:'owner',assetId:id}]});
    return [{accessId:'tracking',hasMaintenanceRecords:access==='active'}];
   }},
   '../../../lib/guest-leads':{readLeadPage:async()=>grouped},
   '../../../lib/external-lead-access':{externalLeadAccess:async()=>({access,user:{id:'receiver'}}),leadAllows:()=>false}});
  const result=await view.default({inline:true,backHref:'/business',params:{token},searchParams:{open:'1',asset:id}});
  assert.equal(result.props.children[0],null);
  if(access==='wrong-recipient') assert.equal(result.props.children[1].type,'Landing');
  else {
   assert.equal(result.props.children[1].type,'Landing');
   const card=result.props.children[1].props.children[1];
   assert.equal(card.type,'AssetCards');assert.equal(card.props.initialAssetId,id);
   assert.equal(card.props.canRemove,undefined);
   assert.equal(card.props.trackingAccessId,undefined);
   assert.equal(card.props.backHref,undefined);assert.equal(card.props.enquiry.access,access);
  }
 }
});

test('active Owners can open accounting from Account using their own desktop login', async () => {
  const owner = {user: {id: 'ordinary-owner', email: 'farm@example.test'}};
  let desktop = owner;
  let accountType = 'owner';
  let accountSubtype = '';
  const auth = {
    getAnyServerSession: async () => owner,
    getServerSession: async () => desktop,
    isAdminSupportSession: session => Boolean(session?.adminSupport),
  };
  const profile = {
    getAccountProfile: async () => ({accountType, accountSubtype, accountStatus: 'active'}),
    getAccountScanPinStatus: async () => null,
  };
  const access = {requireActivePageAccess: async () => ({session: desktop?.adminSupport ? desktop : owner})};
  const navigation = {notFound: () => { throw Error('Not found'); }};
  const page = load('app/account/page.tsx', {
    '../../lib/admin-storage-usage':{getAccountStorageUsage:async id=>{assert.equal(id,owner.user.id);return null;}},
    '../../lib/asset-registers':{countActiveRegisterAssets:async id=>{
      assert.equal(id,owner.user.id);
      assert.notEqual(accountSubtype,'middleman');
      return 0;
    }},
    '../../lib/auth-session': auth,
    '../../lib/account-profile': profile,
    '../../lib/account-access': access,
    '../../lib/team-login': {getManagedTeamActor: async () => null},
    '../../lib/team-access': {canManageTeamAccess: async () => true},
    '../../lib/sharing-foundation': {sharingPlan: async () => 'desktop'},
    '../../lib/middleman-account': load('lib/middleman-account.ts', {}),
    'next/navigation': navigation,
    './account-client': {default: 'AccountClient'},
  });
  const {accountingOwner} = load('lib/accounting-owner.ts', {
    './auth-session': auth, './account-profile': profile, './account-access': access,
    'next/navigation': navigation,
  });

  const overview = await page.default();
  assert.equal(overview.props.showAccounting, true);
  assert.equal(overview.props.assetCount, 0);
  assert.equal(await accountingOwner(), owner.user.id);
  for (const role of ['dealer', 'business']) {
    accountType = role;
    const overview = await page.default();
    assert.ok(!overview.props.showAccounting);
    assert.equal(overview.props.assetCount, 0);
    await assert.rejects(accountingOwner(), /Not found/);
  }

  accountType = 'dealer';
  accountSubtype = 'middleman';
  assert.equal((await page.default()).props.assetCount, undefined);
  accountSubtype = '';
  accountType = 'owner';
  desktop = {...owner, adminSupport: {adminUserId: 'admin', targetUserId: owner.user.id}};
  assert.equal((await page.default()).props.showAccounting, false);
  await assert.rejects(accountingOwner(), /Not found/);
  for (desktop of [null, {user: {id: 'different-owner'}}]) {
    await assert.rejects(accountingOwner(), /Not found/);
  }
});

test('individual and grouped Shared Assets pages load only their recipient-scoped records', async () => {
 const id='bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
 let account='business';
 let grants=[{source:id,asset_id:id,owner_id:'sender',lead:true,enabled:true},{source:token,asset_id:id,owner_id:'sender',enabled:true}];
 const viewer={id:'recipient',email:'paid@example.test'};
 let tracking={assetId:id,ownerUserId:'sender',assetTitle:'Private tractor',photoUrls:['secret-photo']};
 const page=load('app/leads/page.tsx',{
  '../../components/SharedAssetUnavailable':{default:'Unavailable'},
  '../../lib/dealer-maintenance-tracker':{getDealerTrackedAsset:async(user,access)=>{assert.equal(user,viewer.id);assert.equal(access,id);return tracking;}},
  '../asset-share/[token]/AssetShareView':{default:'AssetShareView'},'../../components/AppHeader':{default:'Header'},
  './ReceivedRegisterView':{default:'Register'},'../business/BusinessSharedAssets':{default:'Inbox'},
  '../../lib/received-register':{registerInbox:async user=>{assert.deepEqual(user,viewer);return {shares:[]};}},
  '../../lib/received-grants':{receivedGrants:async user=>{assert.deepEqual(user,viewer);return grants;}},
  'next/navigation':{notFound(){throw Error('404')},redirect(path){throw Error(path)}},
  '../../lib/account-profile':{getAccountProfile:async()=>({accountType:account,businessName:'Karoo Equipment',billingEmail:'accounts@example.test'})},
  '../../lib/account-access':{requireActivePageAccess:async()=>({session:{user:viewer}})},
  '../../lib/middleman-account':{isMiddlemanAccountSubtype:()=>false},
 });
 for(const key of ['asset','group']){
   const view=(await page.default({searchParams:{[key]:id}})).props.children[1];
   assert.equal(view.type,'Register');assert.deepEqual(view.props,{viewer,owner:'sender',ids:[id]});
 }
 assert.equal((await page.default({})).props.children[1].type,'Inbox');
 account='dealer';
 assert.deepEqual((await page.default({})).props.children[1].props.requestFor,{email:'paid@example.test',businessName:'Karoo Equipment'});
 account='business';
 const view=(await page.default({searchParams:{share:token}})).props.children[1];
 assert.equal(view.type,'AssetShareView');assert.deepEqual(view.props,{inline:true,params:{token},visibleIds:[id]});
 await assert.rejects(page.default({searchParams:{share:token,group:id}}),/404/);
 await assert.rejects(page.default({searchParams:{share:'invalid'}}),/404/);
 const tracked=async access=>(await page.default({searchParams:{tracked:access}})).props.children[1];
 const direct=await tracked(id);
 assert.equal(direct.type,'Register');
 assert.deepEqual(direct.props,{viewer,owner:'sender',ids:[id],maintenance:true});
 assert.doesNotMatch(JSON.stringify(direct),/Private tractor|secret-photo/);
 tracking=null;
 for(const access of [id,'invalid','']){
   const missing=await tracked(access);
   assert.equal(missing.type,'Unavailable');
   assert.equal(missing.props.maintenance,true);
 }
 grants=[];
 for(const selection of [{share:token},{asset:id},{group:id}]){
   assert.equal((await page.default({searchParams:selection})).props.children[1].type,'Unavailable');
 }
 account='owner';
 await assert.rejects(page.default({searchParams:{asset:id}}),/account/);
});

test('registers in the shared enquiries inbox pass their asset count to the shared card and open their share',()=>{
 const card=load('components/asset-register/ReceivedShareCard.tsx',{
  'next/link':{default:'Link'},'../leads/SharedInboxRow':{default:'InboxRow'},
  '../leads/ReceivedShareMenu':{default:'Menu'},'../leads/RecipientAssetSummary':{default:'Summary'},'../../app/leads/shared-assets.module.css':{default:{}}
 }).default;
 const share={register:true,token,title:'Fleet Register',assetCount:2,sender:'Test Farm',created_at:'2026-12-02'};
 const row=card({share}).props.children;
 assert.equal(row.type,'InboxRow');
 assert.equal(row.props.fullRegister,true);
 assert.equal(row.props.href,'/asset-share/'+token);
 assert.equal(row.props.assetCount,2);
 assert.deepEqual(row.props.removal,{id:token});
 const group=card({share:{...share,register:false}}).props.children;
 assert.equal(group.type,'Summary');
 assert.equal(group.props.assetCount,2);
});

test('combined register search indexes registration only from an accessible licensing report',async()=>{
 const assetId='bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
 const props={embedded:true,inline:true,params:{token},visibleIds:[assetId]};
 const sharing={...lead,ownerId:'owner',details:{audience:'Licence renewal partner'},
   share:{assets:[{assetId,title:'Tractor',photoUrls:[]}]}};
 let locked=false, access='active', reports=0;
 const view=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
   '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>({ownerId:'owner',protected:true,unlocked:!locked})},
   '../../../lib/guest-leads':{readLeadPage:async()=>sharing},
   '../../../lib/external-lead-access':{externalLeadAccess:async()=>({access,user:{id:'recipient'},recipientProfile:{accountType:'business',accountSubtype:'licensing-services'}})},
   '../../../lib/register-audience-data':{buildAudienceReport:async(_owner,ids)=>{
     reports++;
     assert.deepEqual(ids,[assetId]);
     return {rows:[{Asset:'Tractor',Registration:'CAW 001 001'}]};
   }},
 });
 assert.deepEqual([...(await view.prepareAssetShare(props)).registrations],[[assetId,'CAW 001 001']]);
 sharing.details.permissionSelection={view:['licence'],update:[]};
 assert.equal((await view.prepareAssetShare(props)).registrations,undefined);
 sharing.details.permissionSelection.view.push('registration');
 assert.deepEqual([...(await view.prepareAssetShare(props)).registrations],[[assetId,'CAW 001 001']]);
 locked=true;
 assert.deepEqual(await view.prepareAssetShare(props),{content:null});
 locked=false;access='wrong-recipient';
 assert.deepEqual(await view.prepareAssetShare(props),{content:null});
 assert.equal(reports,3);
});

test('maintenance opens only the tracked asset and respects locked and revoked shares',async()=>{
 const id='bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
 const props={maintenance:true,inline:true,params:{token},visibleIds:[id]};
 let available=true, locked=false;
 const page=load('app/asset-share/[token]/AssetShareView.tsx',{...mocks,
   '../../../lib/guest-leads':{readProtectedShareSenderName:async()=>'Sender',readLeadPage:async()=>available?{...lead,share:{assets:[{assetId:id,title:'Tractor'},{assetId:'other',title:'Other asset'}]}}:null},
   '../../../lib/external-lead-access':{externalLeadAccess:async()=>({access:'active'}),leadAllows:()=>false},
   '../../../lib/asset-share-links':{getAssetSharePasswordState:async()=>({ownerId:'owner',protected:locked,unlocked:!locked})},
 });
 const view=async input=>(await page.default(input)).props.children[1];
 const direct=await view(props);
 assert.equal(direct.props.direct,true);
 const card=direct.props.children[1];
 assert.equal(card.props.initialAssetId,id);
 assert.equal(card.props.expandOnOpen,true);
 assert.deepEqual(card.props.share.assets.map(item=>item.assetId),[id]);
 assert.equal((await view({...props,visibleIds:['deleted']})).type,'Unavailable');
 locked=true;
 const gate=await view(props);
 assert.equal(gate.props.access,'locked');
 assert.equal(gate.props.direct,true);
 assert.equal(gate.props.children,undefined);
 locked=false;
 available=false;
 for(const maintenance of [true,false]){
   const missing=await view({...props,maintenance});
   assert.equal(missing.type,'Unavailable');
   assert.equal(missing.props.maintenance,maintenance);
 }
 assert.equal((await page.prepareAssetShare({...props,embedded:true})).content,null);
});

test('unavailable shared assets offer only the return destination for their entry point',()=>{
 const Missing=load('components/SharedAssetUnavailable.tsx',{'../app/business-network/accept/page.module.css':{default:{}}}).default;
 const {renderToStaticMarkup}=require('react-dom/server');
 for(const maintenance of [true,false]){
   const markup=renderToStaticMarkup(Missing({maintenance}));
   assert.match(markup,/Oops!/);
   assert.match(markup,maintenance ? /stopped sharing/ : /revoked this link/);
   assert.match(markup,maintenance ? /href="\/tracking"/ : /href="\/"/);
   assert.equal(markup.match(/href=/g).length,1);
 }
});
