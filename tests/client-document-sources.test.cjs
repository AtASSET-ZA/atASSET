const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');

test('document sources separate managed and shared registers from individual shares and exclude primary inventory', async () => {
  const lib = '../../../../lib/';
  const {GET} = load('app/api/documents/client-assets/route.ts', {
    [lib+'auth-session']: {getServerSession: async()=>({user:{id:'business'}})},
    [lib+'account-profile']: {getAccountProfile: async()=>({})},
    [lib+'asset-register-account-access']: {getAssetRegisterAccountAccess: async()=>true},
    [lib+'workspace-navigation']: {workspaceRole: ()=>'business'},
    [lib+'guest-leads']: {listReceivedSharedEnquiries: async options=>{
      assert.deepEqual(options,{documentUploadsOnly:true});
      return [false,true].map(register=>({register, title:'Client', sender:'Farm', token:'fixture',
        assets:[{id:register?'registerLink':'singleLink',title:'Tractor',serial:'serial'}]}));
    }},
    [lib+'partner-access']: {ensurePartnerAccessTables: async()=>{}},
    [lib+'dealer-maintenance-tracker']: {ensureDealerMaintenanceTrackerTables: async()=>{}},
    [lib+'db']: {getDb:()=>({query:async()=>({rows:[false,true].map(is_register=>({
      is_register,asset_id:is_register?'registerLead':'singleLead',id:'lead',title:'Truck',client:'Farm',
    }))})})},
    [lib+'asset-registers']: {listAssetRegisters:async()=>['primary','managed'].map(id=>({id,isPrimary:id==='primary',userId:'business'}))},
    [lib+'asset-register-db']: {listAssetRegisterItemsForRegisters:async(userId,ids)=>{
      assert.deepEqual(ids,['managed']);
      return ['primary','managed'].map(id=>({id,registerId:id,userId,title:'Baler'}));
    }},
    [lib+'asset-display-details']: {registerAssetDetailLine:()=> 'Year: 2022',assetDetailLine:()=>'',assetDisplayFacts:()=>[]},
  });
  const list = async source => (await (await GET(new Request('https://example.org/?source='+source))).json()).assets;
  const shared = await list('shared');
  assert.deepEqual(shared.map(a=>a.id).sort(),['singleLead','singleLink']);
  const registers = await list('registers');
  assert.deepEqual(registers.map(a=>a.id).sort(),['managed','registerLead','registerLink']);
  assert.equal(registers.find(a=>a.id==='managed').endpoint,undefined);
  assert.equal(registers.find(a=>a.id==='registerLink').endpoint,'/api/asset-share-links/fixture/assets/registerLink/documents');
});
