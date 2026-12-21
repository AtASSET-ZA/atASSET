const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {maintenanceClients, pickerResults} = load('lib/maintenance-client-picker.ts');
const viewer = {id:'dealer', email:'dealer@example.org'};
const context = source => ({source, viewer, inventory:true});

function fixture() {
  const grants = [];
  const writes = [];
  const registers = ['main','first','second'].map(id => ({id, isPrimary:id === 'main', businessName:'Farm'}));
  const api = load('lib/dealer-maintenance-sources.ts',{
    './asset-registers': {listAssetRegisters: async () => registers},
    './asset-register-db': {listAssetRegisterItemsForRegisters: async () =>
      registers.map(r => ({registerId:r.id, userId:viewer.id, title:'Hilux', id:r.id+'-asset'}))},
    './dealer-maintenance-tracker': {
      grantDealerMaintenanceTracking: async input => {writes.push(input);return {id:'local'};},
      getDealerTrackedAsset: async (id,accessId) => ({dealerUserId:id,accessId}),
      getLiveSharedTrackedAsset: async () => ({ownerUserId:'owner',dealerUserId:viewer.id}),
      dealerMaintenanceChoices: async () => grants.filter(g=>g.lead).map(g=>({
        assetId:g.asset_id, ownerUserId:g.owner_id, ownerName:'Farm', accessId:g.source,
        permissions:{canAddMaintenance:true},
      })),
    },
    './received-grants': {receivedGrants:async()=>grants, latestGrants:rows=>new Map(rows.map(g=>[g.asset_id,g]))},
    './external-lead-access': {externalLeadAccess:async()=>({access:'active',user:viewer}),leadAllows:lead=>lead.allowed},
    './guest-leads': {readLeadPage:async token=>{
      const g = grants.find(g=>g.source===token);
      return {ownerId:g.owner_id,allowed:g.allowed, details:g.settings,
        share:{senderName:'Farm',assets:[{assetId:g.asset_id,title:'Tractor'}]}};
    }},
  });
  function add(id,options={}) {
    const grant = {asset_id:id, owner_id:'owner', source:'private-token-'+id, enabled:true, allowed:true, ...options};
    grants.push(grant);
    return grant;
  }
  return {...api,writes,add};
}

test('Own goes directly to assets and never grants access to a different account or register', async()=>{
  const {listMaintenanceChoices,resolveMaintenanceChoice,writes} = fixture();
  const own = context('own');
  const clients = maintenanceClients(await listMaintenanceChoices(own));
  assert.deepEqual(pickerResults(clients,null,'','own').visibleAssets.map(a=>a.assetId),['main-asset']);
  assert.deepEqual(await listMaintenanceChoices({...own,inventory:false}),[]);
  assert.equal(await resolveMaintenanceChoice(own,'first-asset','first'),null);
  assert.equal(await resolveMaintenanceChoice(own,'main-asset','second'),null);
  assert.equal(await resolveMaintenanceChoice({...own,inventory:false},'main-asset','main'),null);
  assert.equal(writes.length,0);
  await resolveMaintenanceChoice(own,'main-asset','main');
  assert.equal(writes[0].ownerUserId,viewer.id);
  assert.equal(writes[0].dealerUserId,viewer.id);
});

test('Shared assets require a client even for one owner and check access again on selection', async()=>{
  const {add,listMaintenanceChoices,resolveMaintenanceChoice} = fixture();
  const live = add('single');
  add('revoked',{enabled:false});
  add('readonly',{allowed:false});
  add('legacy',{lead:true,settings:{maintenanceTrackingEnabled:false}});
  const shared = context('shared');
  const choices = await listMaintenanceChoices(shared);
  assert.deepEqual(choices.map(a=>a.assetId),['single']);
  assert.equal(pickerResults(maintenanceClients(choices),null,'','shared').client,undefined);
  assert.equal(await resolveMaintenanceChoice(shared,'single','another'),null);
  assert.equal((await resolveMaintenanceChoice(shared,'single','owner')).sharedLink.token,live.source);
  live.enabled=false;
  assert.equal(await resolveMaintenanceChoice(shared,'single','owner'),null);
});

test('Hosted and shared registers keep distinct IDs even for matching names, without revealing link tokens', async()=>{
  const {add,listMaintenanceChoices,resolveMaintenanceChoice} = fixture();
  for (const id of ['a','b']) add(id,{settings:{registerName:'Farm'}});
  add('legacy',{lead:true,settings:{registerShare:true}});
  add('individual');
  const registers=context('registers');
  const choices=await listMaintenanceChoices(registers);
  const clients=maintenanceClients(choices);
  assert.equal(clients.length,5);
  assert.equal(pickerResults(clients,null,'','registers').client,undefined);
  assert.deepEqual(pickerResults(clients,'first','','registers').visibleAssets.map(a=>a.assetId),['first-asset']);
  assert.ok(!JSON.stringify(choices).includes('private-token-a'));
  const id=choices.find(a=>a.assetId==='a').registerId;
  assert.equal(await resolveMaintenanceChoice(registers,'b',id),null);
  assert.equal((await resolveMaintenanceChoice(registers,'a',id)).sharedLink.assetId,'a');
  assert.deepEqual((await listMaintenanceChoices(context('shared'))).map(a=>a.assetId),['individual']);
});
