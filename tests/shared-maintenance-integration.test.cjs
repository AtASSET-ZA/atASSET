const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');

test('only the current authorised link adds a tracker card and permits reminders',async()=>{
  const viewer={id:'dealer',email:'dealer@example.test',emailVerified:true};
  const grant={source:'link',asset_id:'asset',owner_id:'owner',enabled:true,settings:{permissions:{maintenanceSchedules:true}}};
  let token='link';
  const db={query:async(sql,params)=>({rows:sql.includes('FROM "user"')?[viewer]:
    params[1].includes('asset')?[{asset_id:'asset',owner_id:'owner',share_token:token}]:[]})};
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
  // Owner-created open jobs have no dealer scheduler token.
  token=null;
  assert.equal((await cards())[0].sharedLink.token,'newer');
  grant.settings.permissionSelection={view:['fuel']};
  assert.deepEqual(await cards(),[]);
  grant.settings.permissionSelection={view:['maintenance']};
  grant.enabled=false;
  assert.deepEqual(await cards(),[]);
});

test('the first page includes live shared schedules and paginates overflow', async()=>{
  let links=[];
  const {listInitialDealerTrackedAssets}=load('lib/dealer-maintenance-initial-load.ts',{
    './dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:async()=>{}},
    './shared-maintenance-tracking':{includeSharedSchedules:async(viewer,tracked)=>{
      assert.equal(viewer.email,'dealer@example.test');
      return [...tracked,...links];
    }},
    './db':{getDb:()=>({query:async()=>({rows:[]})})}
  });
  const first=()=>listInitialDealerTrackedAssets({dealerUserId:'dealer',dealerEmail:'dealer@example.test',limit:1});
  assert.deepEqual(await first(),{assets:[],hasMore:false});
  links=[{id:'shared',status:'due'}];
  assert.deepEqual(await first(),{assets:links,hasMore:false});
  links.push({id:'urgent',status:'overdue'});
  assert.deepEqual(await first(),{assets:[links[1]],hasMore:true});
});
