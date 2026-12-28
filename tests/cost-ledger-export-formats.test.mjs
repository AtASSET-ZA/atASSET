import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../app/api/my-invoices/report/route.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadRoute(resolveWorkspace, dependencies = {}, method = 'GET') {
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: module.exports,
    require(name) {
      if (name === 'next/server') return { NextResponse: Response };
      if (name.endsWith('trusted-request-origin')) return { isTrustedRequestOrigin: (origin, expected) => origin === expected };
      if (name.endsWith('owner-workspace-access')) return { resolveOwnerWorkspaceContext: resolveWorkspace, ...dependencies['owner-workspace-access'] };
      return dependencies[name.split('/').pop()] ?? {};
    },
    console,
  });
  return module.exports[method];
}

test('retired accounting CSV requests are rejected before loading report data', async () => {
  const get = loadRoute(async () => ({ ok: true, context: { ownerUserId: 'owner' } }));
  for (const format of ['csv', 'CSV']) {
    const response = await get({ nextUrl: new URL(`https://example.test/api/my-invoices/report?format=${format}`) });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Choose PDF or XLSX/);
  }
});

test('workspace authorization still precedes format validation', async () => {
  const denied = new Response('Unauthorized', { status: 401 });
  const get = loadRoute(async () => ({ ok: false, response: denied }));
  assert.equal(await get({ nextUrl: new URL('https://example.test/api/my-invoices/report?format=csv') }), denied);
});

test('accounting settings endpoint and CSV implementation have been removed', () => {
  assert.equal(existsSync(new URL('../app/api/my-invoices/accounting-settings/route.ts', import.meta.url)), false);
  assert.equal(existsSync(new URL('../lib/my-invoices-accounting.ts', import.meta.url)), false);
});


test('a single cost export uses only the selected visible invoice for its rows and totals', async () => {
  const id = '12345678-1234-4567-8901-123456789abc';
  const row = { id, assetId: 'asset', supplierName: 'Supplier', invoiceNumber: 'INV-1' };
  let visible = true;
  let report;
  const get = loadRoute(async () => ({ ok: true, context: { ownerUserId: 'owner' } }), {
    'owner-app-access': { getOwnerAppAccess: async () => null },
    'my-invoices': {
      listMyInvoicesData: async (owner, filters) => {
        assert.equal(owner, 'owner');
        assert.equal(filters.invoiceId, id);
        return { assets: [{ id: 'asset', title: 'Tractor' }], invoices: [row, { ...row, id: 'other' }] };
      },
      calculateMyInvoiceSummary: invoices => ({ invoiceCount: invoices.length }),
    },
    'owner-workspace-access': { filterCostLedgerForWorkspace: (_, data) => visible ? data : { ...data, invoices: [] } },
    'account-profile': { getAccountProfile: () => ({}) },
    'asset-registers': { getAssetRegisterReportLogoUrl: () => '' },
    'report-logo': { resolveReportLogoUrlForHtml: () => '' },
    'ownership-budget-tracker': { expandOwnershipBudgetHistory: () => [] },
    'my-invoices-report': {
      buildMyInvoicesOwnerDetails: () => ({}),
      buildMyInvoicesReportHtml: options => { report = options; return 'Cost record'; },
      buildMyInvoicesWorkbook: options => { report = options; return []; },
    },
    'simple-xlsx': { createXlsxWorkbook: () => new Uint8Array() },
    'business-report-response': { meteredReport: response => response },
  });
  for (const format of ['html', 'xlsx']) {
    const nextUrl = new URL('https://example.test/api/my-invoices/report?invoiceId=' + id + '&format=' + format);
    nextUrl.clone = () => new URL(nextUrl);
    const request = { nextUrl, url: nextUrl.href };
    visible = true;
    assert.equal((await get(request)).status, 200);
    assert.deepEqual(Array.from(report.invoices), [row]);
    assert.equal(report.summary.invoiceCount, 1);
    assert.equal(report.budgetInvoices.length, 0);
    assert.match(report.xlsxUrl, new RegExp(id));
    visible = false;
    assert.equal((await get(request)).status, 404);
  }
});

test('current results only export authorised unchanged costs across pages and never fall back to all rows',async()=>{
  const rows=Array.from({length:12},(_,i)=>({id:'12345678-1234-4567-8901-'+String(i).padStart(12,'0'),
    updatedAtIso:'2026-12-19T10:00:00Z',totalIncVat:i+1,assetId:'tractor',supplierName:'Workshop',source:'automatic',costCategory:'repair'}));
  let report;
  const post=loadRoute(async()=>({ok:true,context:{ownerUserId:'owner'}}),{
    'owner-app-access':{getOwnerAppAccess:()=>null},
    'cost-categories':{costCategory:key=>key==='repair'?{label:'Repairs'}:null},
    'my-invoices':{listMyInvoicesData:()=>({assets:[],invoices:rows}),
      calculateMyInvoiceSummary:items=>({totalSpent:items.reduce((sum,r)=>sum+r.totalIncVat,0)})},
    'owner-workspace-access':{filterCostLedgerForWorkspace:(_,data)=>({...data,invoices:data.invoices.slice(1)})},
    'account-profile':{getAccountProfile:()=>({})},'asset-registers':{getAssetRegisterReportLogoUrl:()=>''},
    'report-logo':{resolveReportLogoUrlForHtml:()=>''},'ownership-budget-tracker':{expandOwnershipBudgetHistory:()=>[]},
    'my-invoices-report':{buildMyInvoicesOwnerDetails:()=>({}),buildMyInvoicesReportHtml:o=>{report=o;return 'OK';},
      buildMyInvoicesWorkbook:o=>{report=o;return [];}},
    'simple-xlsx':{createXlsxWorkbook:()=>new Uint8Array()},'business-report-response':{meteredReport:r=>r},
  },'POST');
  const selection=rows.slice(2).map(r=>[r.id,r.updatedAtIso]);
  const run=(list,format='html',origin='https://example.test',filters)=>{
    const nextUrl=new URL('https://example.test/api/my-invoices/report?format='+format);
    if(filters) nextUrl.search += '&ledger=1&year=2026&month=8';
    nextUrl.clone=()=>new URL(nextUrl);
    return post({nextUrl,url:nextUrl.href,headers:{get:()=>origin},formData:async()=>({get:key=>JSON.stringify(key==='results'?list:filters)})});
  };
  for(const format of ['html','xlsx']){
    assert.equal((await run(selection,format)).status,200);
    assert.deepEqual(report.invoices,rows.slice(2));
    assert.equal(report.summary.totalSpent,75);
    assert.equal(report.hideXlsx,true);
    const filters={category:'repair',supplier:true,source:'automatic',from:'',to:'',search:'',budget:false};
    assert.equal((await run(selection,format,undefined,filters)).status,200);
    assert.equal(report.dateRangeLabel,'August 2026');
    assert.equal(report.includeFuelSlipCosts,false);
    assert.deepEqual(Object.fromEntries(report.filterRows.map(r=>[r.label,r.value])),
      {'Cost category':'Repairs',Supplier:'Workshop',Source:'Uploaded'});
    assert.equal((await run(selection,format,undefined,{...filters,category:'all',source:'all',from:'2026-08-01',to:'2026-08-31'})).status,200);
    assert.equal(report.dateRangeLabel,'01/08/2026 – 31/08/2026');
    assert.equal(report.includeFuelSlipCosts,true);
  }
  assert.equal((await run([])).status,400);
  assert.equal((await run([...selection,selection[0]])).status,400);
  assert.equal((await run([[rows[0].id,rows[0].updatedAtIso]])).status,409);
  assert.equal((await run([[rows[2].id,'stale']])).status,409);
  assert.equal((await run(selection,'html','https://other.test')).status,403);
});
