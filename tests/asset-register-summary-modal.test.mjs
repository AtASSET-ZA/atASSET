import assert from 'node:assert/strict';
import { readFileSync } from './helpers/light-theme-source.mjs';
import test from 'node:test';

const client = readFileSync(
  new URL('../app/asset-register/asset-register-client.tsx', import.meta.url),
  'utf8',
);
const picker=readFileSync(new URL('../components/RegisterAudienceReport.tsx',import.meta.url),'utf8');
const table=readFileSync(new URL('../components/PartnerSummary.tsx',import.meta.url),'utf8');
const summaryHandlers=client.slice(client.indexOf('function openSummaryModal('),client.indexOf('function selectAssetFilter'));
const summaryModal=client.slice(client.indexOf('{ownerOverview &&'),client.indexOf('{isAddAssetDestinationModalOpen ? ('));
const summaryExportBuilder = client.slice(
  client.indexOf('function buildAssetRegisterSummaryExportUrl'),
  client.indexOf('function mergeProfileWithRegister'),
);

test('register headers omit Summary and keep the existing download action',()=>{
  const shared=readFileSync(new URL('../components/asset-register/SharedRegisterWorkspace.tsx',import.meta.url),'utf8');
  for(const source of [client,shared]){
    assert.doesNotMatch(source,/action="summary"/);
    assert.match(source,/action="filters"/);
  }
  assert.match(client,/action="download"[\s\S]*?desktopAccess \? openExportModal\(\) : setReportRequest\(\{mode:'download'\}\)/);
  assert.match(summaryHandlers,/downloadTriggerRef.current\?\.focus/);
});

test('the report picker keeps its existing categories and download handlers',()=>{
  assert.match(picker,/What would you like to summarise/);
  for(const title of ['Assets','Insurance','Finance','Accounting','Licensing','Asset information'])assert.ok(picker.includes("['"+title+"'"));
  assert.match(summaryModal,/openSummaryModal\(true\)/);
  assert.match(summaryModal,/openExportModal\(audience\)/);
  assert.doesNotMatch(summaryModal,/summarySectionTabs|needs attention|items to review/i);
});

test('accessible counts open title-only lists and preserve the return view',()=>{
  assert.match(table,/scope="row"/);
  assert.match(table,/scope="col"/);
  assert.match(table,/aria-label="Search assets"/);
  assert.match(table,/pageSize=6/);
  assert.match(table,/returning.current.*focus/);
  assert.match(summaryModal,/initialView=\{ownerList.current\}/);
  assert.match(summaryModal,/<SummaryDialog/);
  assert.doesNotMatch(table,/Serial|Reference|VIN/);
});

test('register summary opens the canonical browser PDF flow', () => {
  assert.match(summaryExportBuilder, /reportKind: 'summary'/);
  assert.match(summaryExportBuilder, /params\.set\('scope', registerIds\.length >= 2 \? 'combined' : 'all'\)/);
  assert.match(summaryExportBuilder, /params\.set\('registerId', cleanedRegisterId\)/);
  assert.match(summaryHandlers, /buildAssetRegisterSummaryExportUrl\(/);
  assert.match(summaryHandlers, /const didOpen = openCanonicalReportUrl\(url\);/);
  assert.doesNotMatch(summaryHandlers, /window\.open\(url/);
  assert.match(summaryHandlers, /The register summary PDF window was blocked\./);
  assert.match(summaryHandlers, /Register summary PDF opened\./);
  assert.match(summaryModal, /onClick=\{handleDownloadRegisterSummary\}/);
});
