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
