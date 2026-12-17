const test=require('node:test');
const assert=require('node:assert/strict');
const {shareHistoryPermissions}=require('./helpers/load-ts.cjs')('components/asset-register/shareHistoryPermissions.ts');

test('history opens the exact saved selection, including an intentionally empty one',()=>{
 const selection={view:[],update:[]};
 assert.deepEqual(shareHistoryPermissions({audience:'Insurer',permission_selection:selection,include_photos:true,role_actions:['cover']}),{initialSelection:selection});
});

test('legacy history respects hidden finance figures, partial collateral, photos and files',()=>{
 const settings=shareHistoryPermissions({audience:'Financier',access_mode:'view-only',include_photos:false,
   role_actions:['showInsuranceStatus','showLicenceStatus','agreementDetails'],include_finance_figures:false,
   document_ids:[],permissions:null});
 assert.equal(settings.legacyAccess,'view-only');
 assert.deepEqual(settings.initialSelection,{view:['identity'],update:[]});
});

test('legacy links retain existing editing mode and available files',()=>{
 const settings=shareHistoryPermissions({audience:'Accountant',role_actions:['books','upload'],
   document_ids:['schedule'],include_photos:false,permissions:null});
 assert.equal(settings.legacyAccess,'allow-updating');
 assert.deepEqual(settings.initialSelection.update,['books','documents']);
 assert.ok(!settings.initialSelection.view.includes('photos'));
 assert.ok(!settings.initialSelection.view.includes('location'));
 assert.ok(settings.initialSelection.view.includes('documents'));
});

test('legacy cover links require an explicit selection before sharing claims',()=>{
 const settings=shareHistoryPermissions({audience:'Insurer',role_actions:['cover'],include_photos:false});
 assert.equal(settings.legacyAccess,'allow-updating');
 assert.ok(settings.initialSelection.update.includes('policy'));
 assert.ok(!settings.initialSelection.view.includes('claims'));
 assert.ok(!settings.initialSelection.update.includes('claims'));
});
