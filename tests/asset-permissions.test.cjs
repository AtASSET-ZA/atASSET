const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {permissionRows,defaultSelection,parsePermissionSelection,togglePermission,canView,canUpdate}=load('lib/asset-permissions.ts');
const {selectedAssetLinkGrant}=load('lib/asset-link-access.ts');
for(const audience of ['Insurer','Financier','Accountant','Licence renewal partner','Dealer']) {
  test(audience+' has independent view and update controls with safe defaults',()=>{
    const rows=permissionRows(audience);
    const basic=defaultSelection(audience);
    assert.equal(basic.update.length,0);
    assert.equal(canView(basic,'claims')||canView(basic,'costs'),false);
    const all=togglePermission(basic,audience,'view','all');
    const empty=all.view.length ? togglePermission(all,audience,'view','all') : all;
    assert.deepEqual(empty,{view:[],update:[]});
    const scoped=selectedAssetLinkGrant(audience,'allow-updating',empty);
    assert.equal(Object.values(scoped.permissions).some(Boolean),false);
    assert.deepEqual(scoped.roleActions,[]);
    const max=togglePermission(empty,audience,'update','all');
    assert.deepEqual(max.update,rows.filter(r=>!r.readOnly).map(r=>r.key));
    assert.deepEqual(max.view,max.update);
    assert.deepEqual(togglePermission(max,audience,'update','all').view,max.view);
    for(const row of rows) {
      const chosen=togglePermission(empty,audience,'update',row.key);
      if(row.readOnly) { assert.deepEqual(chosen,empty); continue; }
      assert.ok(canView(chosen,row.key) && canUpdate(chosen,row.key));
      assert.deepEqual(togglePermission(chosen,audience,'view',row.key),empty);
      assert.throws(()=>parsePermissionSelection(chosen,audience,false));
      assert.throws(()=>parsePermissionSelection({...chosen,view:[]},audience,true));
      assert.deepEqual(parsePermissionSelection(chosen,audience,true),chosen);
    }
    assert.throws(()=>parsePermissionSelection({view:['unrelated'],update:[]},audience,true));
  });
}
test('link grants isolate shared data and operations',()=>{
  const select=(role,view,update=[])=>selectedAssetLinkGrant(role,'allow-updating',{view,update});
  assert.deepEqual(select('Insurer',['claims'],['claims']).roleActions,['claims']);
  assert.deepEqual(select('Insurer',['policy'],['policy']).roleActions,['cover']);
  assert.equal(select('Insurer',['policy']).includeGroupFigures,false);
  assert.deepEqual(select('Accountant',['books'],['books']).roleActions,['depreciation','bookFigures']);
  assert.deepEqual(select('Financier',['balance'],['balance']).roleActions,['statement','settlement']);
  assert.throws(()=>select('Financier',['collateral'],['collateral']));
  const grant=select('Dealer',['usage','maintenance','parts'],['usage']);
  assert.ok(grant.permissions.usage && grant.permissions.condition && grant.permissions.viewParts && grant.permissions.maintenanceReports);
  assert.ok(!grant.permissions.addParts && !grant.permissions.addMaintenance && !grant.permissions.costOfOwnership);
  assert.ok(!grant.permissions.updateDetails && !grant.permissions.allReports);
});

test('invoice-only mode survives unrelated edits and never enables cost access by itself',()=>{
  const selection={view:['costs'],update:['costs'],invoiceOnly:true};
  const edited=togglePermission(selection,'Dealer','view','usage');
  assert.equal(selectedAssetLinkGrant('Dealer','allow-updating',edited).permissionSelection.invoiceOnly,true);
  const removed=togglePermission(edited,'Dealer','view','costs');
  const safe=selectedAssetLinkGrant('Dealer','allow-updating',{...removed,invoiceOnly:false});
  assert.equal(safe.permissionSelection.invoiceOnly,undefined);
  assert.equal(safe.permissions.addCosts,false);
});
