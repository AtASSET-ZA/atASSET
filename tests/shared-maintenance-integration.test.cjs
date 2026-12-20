const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');

test('only the current authorised link adds a tracker card and permits reminders',async()=>{
  const viewer={id:'dealer',email:'dealer@example.test',emailVerified:true};
  const grant={source:'link',asset_id:'asset',owner_id:'owner',enabled:true,settings:{permissions:{maintenanceSchedules:true}}};
  const db={query:async(sql,params)=>({rows:sql.includes('FROM "user"')?[viewer]:
    params[1].includes('asset')?[]:[{asset_id:'asset',owner_id:'owner',share_token:'link'}]})};
  const mocks={
    './db':{getDb:()=>db},'./account-profile':{getAccountProfile:async()=>({accountStatus:'active',accountType:'dealer'})},
    './business-accounts':{},'./maintenance-reminders':{ensureMaintenanceReminders:async()=>{}},
    './external-lead-access':{ExternalLeadAccessError:Error},
    './received-grants':{receivedGrants:async()=>[grant],latestGrants:rows=>new Map(rows.map(r=>[r.asset_id,r]))},
    './dealer-maintenance-tracker':{getLiveSharedTrackedAsset:async()=>({assetId:'asset',ownerUserId:'owner',dealerUserId:'dealer',maintenanceRecords:[{}]})}
  };
  const {includeSharedSchedules}=load('lib/shared-maintenance-tracking.ts',mocks);
  const {trackingEmailPermission}=load('lib/maintenance-email-access.ts',mocks);
  const allowed=()=>trackingEmailPermission('owner','asset','dealer','reminder',false,db,'link');
  const cards=()=>includeSharedSchedules(viewer,[]);
  assert.equal((await cards())[0].sharedLink.token,'link');
  assert.equal((await includeSharedSchedules(viewer,[{assetId:'asset'}])).length,1);
  assert.equal(await allowed(),true);
  grant.enabled=false;
  assert.deepEqual(await cards(),[]);
  assert.equal(await allowed(),false);
  grant.enabled=true;
  assert.equal((await cards()).length,1);
  assert.equal(await allowed(),true);
  grant.source='newer';
  assert.deepEqual(await cards(),[]);
  assert.equal(await allowed(),false);
});

test('a short first page only fetches more when there are link schedules', async()=>{
  let links=[];
  const {listInitialDealerTrackedAssets}=load('lib/dealer-maintenance-initial-load.ts',{
    './dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:async()=>{}},
    './maintenance-reminders':{ensureMaintenanceReminders:async()=>{}},
    './db':{getDb:()=>({query:async(sql,params)=>{
      assert.equal(params[0],'dealer');
      return {rows:sql.includes('maintenance_reminder_sources')?links:[]};
    }})}
  });
  const first=()=>listInitialDealerTrackedAssets({dealerUserId:'dealer'});
  assert.equal((await first()).hasMore,false);
  links=[{id:'shared'}];
  assert.equal((await first()).hasMore,true);
});
