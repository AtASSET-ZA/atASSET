const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');

function load(path, mocks) {
  const code = ts.transpileModule(readFileSync(path,'utf8'), {
    fileName:path, compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const exports = {};
  new Function('require','exports',code)(name => mocks[name] ?? (name.endsWith('.css') ? {default:{}} : require(name)),exports);
  return exports;
}

test('approval endpoint restricts support and never reads costs for the count badge', async () => {
  let owner = null;
  const calls = [];
  const {GET} = load('app/api/my-invoices/approvals/route.ts',{
    '../../../../lib/shared-invoice-review':{sharedInbox:async()=>({count:0,files:[]})},
    '../../../../lib/trusted-request-origin':{},
    '../../../../lib/accounting-owner':{currentAccountingOwner:async()=>owner},
    '../../../../lib/accounting-allocations':{
      countAllocations:async id=>{calls.push(['count',id]);return 2;},
      listAllocations:async id=>{calls.push(['list',id]);return [{id:'pending'}];},
    },
  });
  const request = new Request('https://example.org/api/my-invoices/approvals?owner=other');
  assert.equal((await GET(request)).status,403);
  assert.deepEqual(calls,[]);
  owner='me';
  const badge=await GET(new Request(request.url+'&count=1'));
  assert.deepEqual(await badge.json(),{count:2});
  assert.match(badge.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await (await GET(request)).json(),{rows:[{id:'pending'}]});
  assert.deepEqual(calls,[['count','me'],['list','me']]);
});

test('approval cards show the appropriate next step and distinguish empty, failed and restricted lists', () => {
  const icon = ()=>null;
  const {default:Cards} = load('app/my-invoices/allocations/AllocationCards.tsx',{
    '../../../components/AdminSelect': require('./helpers/load-admin-select.cjs')(load),
    '../../../components/WholeRowGrid':{}, '../../../components/DateInput':{},
    '../../../lib/cost-categories':{categorySummary:()=> 'Services'},
    '../../../components/LedgerDetailsCard':{default:({children})=>children},
    '../../../components/CostDetailIcon':{default:icon},
    '../LedgerIcons':{LinkedAssetIcon:icon,ReportFileIcon:icon,ChevronDownIcon:icon},
    '../../../lib/use-ledger-card-focus':{useLedgerCardFocus:()=>[null,()=>{}]},
    './actions':{},
  });
  const render = props=>renderToStaticMarkup(React.createElement(Cards,{
    assets:[{id:'a',title:'Tractor'}],rows:[],money:String,dateLabel:String,status:'',...props,
  }));
  const card = props=>render({rows:[{id:'1',supplier:'Workshop',suggestedAsset:'a',total:115,...props}]});
  assert.match(card({}),/>Approve</);
  assert.match(card({suggestedAsset:'unavailable'}),/>Select asset</);
  assert.match(card({needsCategory:true}),/>Select category</);
  assert.match(card({matches:[{assetId:'a'}]}),/>Compare costs</);
  assert.doesNotMatch(card({matches:[{assetId:'b'}]}),/Possible duplicate/);
  assert.match(render({}),/No costs need approval/);
  assert.match(render({status:'Failed',retry:()=>{}}),/Try again/);
  assert.doesNotMatch(render({status:'Owner only'}),/Try again|No costs need approval/);
});
