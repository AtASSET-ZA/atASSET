const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const client = fs.readFileSync('app/asset-register/asset-register-client.tsx', 'utf8');
function functionsBetween(start, end, names, context) {
  const i = client.indexOf(start);
  const j = client.indexOf(end, i);
  assert.ok(i >= 0 && j > i);
  const code = ts.transpile(client.slice(i,j), {target:ts.ScriptTarget.ES2022});
  return new Function(...Object.keys(context), code + '\nreturn {' + names.join(',') + '}')(...Object.values(context));
}

test('reports reject repeated clicks until completion and release after failures', () => {
  const states = [];
  const {beginReport,finishReport} = functionsBetween('function beginReport()', 'function openExportModal',
    ['beginReport','finishReport'], {reportPending:{current:false},setExportError(){},setIsExporting:v=>states.push(v)});
  assert.equal(beginReport(),true);
  assert.equal(beginReport(),false);
  finishReport();
  assert.equal(beginReport(),true);
  finishReport();
  assert.deepEqual(states,[true,false,true,false]);
});

test('PDF picker keeps the query and selected identifiers when returning to report choices', async () => {
  const steps = [], selections = [];
  const {openPdfAssetChooser,backToPdfReportChooser} = functionsBetween('async function openPdfAssetChooser()', 'function selectAllPdfAssets',
    ['openPdfAssetChooser','backToPdfReportChooser'], {
      isExporting:false, exportAudience:'Owner', setExportError(){},
      setExportStep:s=>steps.push(s), setPdfReportSelection:s=>selections.push(s),
      setPdfAssetSearchTerm:()=>assert.fail('lost search'),setSelectedPdfAssetIds:()=>assert.fail('lost rows'),
    });
  await openPdfAssetChooser();
  backToPdfReportChooser();
  await openPdfAssetChooser();
  assert.deepEqual(steps,['pdf-assets','pdf-report','pdf-assets']);
  assert.ok(selections.every(x=>x==='specific'));
});

test('South African dates use the same calendar day across time zones', () => {
  const {formatDate,formatDateTime} = functionsBetween('function formatDate(value', 'type RegisterAssetWithGps',
    ['formatDate','formatDateTime'], {});
  const time = '2026-12-23T23:45:00Z';
  assert.equal(formatDate(time), formatDate('2026-12-24'));
  assert.ok(formatDateTime(time).includes('24'));
  assert.equal(formatDate('invalid'),'—');
});

test('dirty drafts ask before exit and busy saves block dismissal', () => {
  for (const [dirty, busy, expected] of [[true,false,'confirm'], [false,false,'leave'],[true,true,'stay']]) {
    let state = 'stay';
    const {requestManualExit,requestDisposalExit} = functionsBetween('function requestManualExit(', 'const isShareModalFocusOpen',
      ['requestManualExit','requestDisposalExit'], {
        manualCreatePending:{current:busy},isSavingAsset:false,isUploadingPhotos:false,isUploadingDocuments:false,
        disposalSaving:{current:busy},busyDeleteId:null,disposalDirty:dirty,manualDirty:dirty,
        exitGuard:{confirm() { state = 'confirm'; }},assetDraft:{title:'tool'},disposalCandidateAsset:{title:'tool'},
        closeDisposalDraft:()=>{state='leave';},
      });
    requestManualExit(()=>{state='leave';});
    assert.equal(state,expected);
    state='stay';
    requestDisposalExit();
    assert.equal(state,expected);
  }
});

test('maintenance quick launches return to their submenu without leaking it into other launches', () => {
  const {ownerAssetPageHref} = functionsBetween('function buildAssetRegisterManageReturnPath(', 'function isValuationUpdateAvailable(', ['ownerAssetPageHref'], {});
  for (const register of ['/disposed-assets','/asset-register']) {
    for (const [route, options, expected] of [
      ['/maintenance',{maintenanceAction:'schedule',add:true},'maintenance'],
      ['/maintenance',{maintenanceAction:'record',add:true},'maintenance'],
      ['/maintenance',{checklists:true},'maintenance'],
      ['/fuel',{add:true},null], ['/my-invoices',{add:true},null], ['/budgets',{budgetAction:true},null]
    ]) {
      const base = 'https://example.test';
      const launch = new URL(ownerAssetPageHref(route, 'drill', options, register+'?registerId=qa&managePanel=maintenance'),base);
      const target = new URL(launch.searchParams.get('returnTo'), base);
      assert.equal(target.pathname,register);
      assert.equal(target.searchParams.get('registerId'),'qa');
      assert.equal(target.searchParams.get('assetId'),'drill');
      assert.equal(target.searchParams.get('mapAction'),'manage');
      assert.equal(target.searchParams.get('managePanel'),expected);
    }
  }
});

test('report cancellation walks back one level and skips unavailable formats', () => {
  for (const [assetReportStep,desktopAccess,expected] of [
    ['ownership-filter',null,'ownership-format'],['ownership-format',null,'ownership-categories'],
    ['ownership-filter',{},'ownership-categories'],['maintenance-filter',{},'options'],
    ['fuel-filter',{},'options'],['maintenance-filter',null,'maintenance-format'],
    ['fuel-filter',null,'fuel-format'],['depreciation-filter',null,'depreciation-format'],
    ['ownership-categories',null,'options'],['fuel-format',null,'options']
  ]) {
    let current = assetReportStep;
    const context = {assetReportStep,desktopAccess,setOpenAssetReportSelect(){},
      setAssetReportStep(value){current=typeof value==='function'?value(current):value;}};
    const {backToAssetReportFormatStep} = functionsBetween('function backToAssetReportFormatStep()', 'function toggleAssetReportSelect(', ['backToAssetReportFormatStep'], context);
    const {exitAssetReportStep} = functionsBetween('function exitAssetReportStep()', 'function closeAssetReportDialog()', ['exitAssetReportStep'], {
      ...context,backToAssetReportFormatStep,closeAssetReportDialog(){current='options';}
    });
    exitAssetReportStep();
    assert.equal(current,expected);
  }
});

test('opening a disposal child preserves Manage and the wizard retains its introduction', () => {
  const asset = {id:'test',disposal:{eventId:'sale'}};
  let child;
  const {selectDisposalAction} = functionsBetween('function selectDisposalAction(', 'function registerDataUrl(', ['selectDisposalAction'], {
    openDeleteConfirmDialog(item,saved){child={action:'edit',asset:item};assert.equal(saved,asset.disposal);},
    setDisposalAction(value){child=value;},closeActionDialog(){assert.fail('Manage dismissed');}
  });
  for (const action of ['edit','restore','delete']) {
    selectDisposalAction(action,asset);
    assert.equal(child.action,action);
    assert.equal(child.asset.id,asset.id);
  }
  assert.match(client,/const deleteCandidateAsset = disposalCandidateAsset \? null : disposalIntro/);
  assert.doesNotMatch(client.slice(client.indexOf('async function handleConfirmDeleteAsset('),client.indexOf('async function handleConfirmDisposal(')),/setDisposalIntro\(null\)/);
  assert.match(client,/const reportAsset = review \? null : sharedReportAsset \?\? activeAsset/);
  assert.doesNotMatch(client.slice(client.indexOf('if (!reportAsset.disposal) return;'),client.indexOf("setReview({mode:'cost',assetId:reportAsset.id")),/close(Action|AssetReport)Dialog/);
});
