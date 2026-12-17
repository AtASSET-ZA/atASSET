const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {PGlite}=require('@electric-sql/pglite');

test('Dealer view grants show problem counts, preserve group exclusions and produce a matching PDF',async()=>{
  const db=new PGlite();
  const ids=[1,2,3].map(n=>'10000000-0000-4000-8000-00000000000'+n);
  const data=ids.map((id,i)=>({id,registerId:i===2?'00000000-0000-4000-8000-000000000002':'00000000-0000-4000-8000-000000000001',title:'Tractor',serialNumber:'PRIVATE',
    specsJson:{},value:[500000,50000,17000][i],replacementPriceExVat:null,photos:[],yearModel:2022,condition:'Good'}));
  try{
    await db.exec(`CREATE TABLE asset_registers(id uuid,user_id text,business_name text,financial_year_end text,include_in_combined_totals boolean);
      CREATE TABLE asset_register_items(id uuid,user_id text,register_id uuid);
      CREATE TABLE asset_groups(id text,user_id text);
      CREATE TABLE asset_group_members(group_id text,asset_id uuid,counts_toward_total boolean);
      INSERT INTO asset_registers VALUES ('00000000-0000-4000-8000-000000000001','owner','Farm','12-end',true),('00000000-0000-4000-8000-000000000002','owner','Other','12-end',false);
      INSERT INTO asset_groups VALUES ('machinery','owner');`);
    for (const asset of data) await db.query("INSERT INTO asset_register_items VALUES($1,'owner',$2)",[asset.id,asset.registerId]);
    await db.query("INSERT INTO asset_group_members VALUES ('machinery',$1,true), ('machinery',$2,false)",ids.slice(0,2));
    const {buildAudienceReport}=load('lib/register-audience-data.ts',{
      './db':{getDb:()=>db},'./asset-registers':{ensureAssetRegisterTables:async()=>{}},
      './asset-register-db':{getAssetRegisterItemsByRefs:async refs=>refs.map(r=>data.find(a=>a.id===r.assetId))},
      './asset-maintenance':{
        dealerServiceFacts:async()=>new Map(),
        attachUpcomingMaintenanceAlertsToAssets:async(_,assets)=>assets.map(asset=>({...asset,
          maintenanceAlerts:asset.id===ids[0]?[{heading:'Fuel filter',computedStatus:'overdue'},{heading:'Oil change',computedStatus:'due_soon'}]:[]})),
      },
      './asset-issue-notes':{attachOpenIssueNoteStatusToAssets:async assets=>assets.map(asset=>({...asset,
        issueNoteStatuses:asset.id===ids[1]?[{summary:'Private log'},{summary:'Other note'}]:[]}))},
    });
    const date='2026-12-17';
    const {combineAudienceReports}=load('lib/combine-audience-reports.ts');
    const grant=async(ids,view)=>{
      const selection={view,update:[]};
      const report=await buildAudienceReport('owner',ids,'Dealer',date,{
        token:'test',actorId:'r',permissionSelection:selection,permissions:{maintenanceReports:view.includes('maintenance'),loggedProblems:false},
        sharedValues:data.map(a=>({assetId:a.id,valueExVat:a.value})),
      });
      return {ids,selection,report,extras:new Map()};
    };
    const first=await grant(ids.slice(0,2),['values','maintenance']);
    const second=await grant(ids.slice(2),['values']);
    const hidden=await grant(ids.slice(0,2),['values']);
    assert.doesNotMatch(JSON.stringify(hidden.report.summary),/Fuel filter|open problems|maintenance due|PRIVATE/i);
    const total=summary=>summary.find(r=>r.Metric==='Current value excl. VAT').Result.replace(/\s/g,'');
    assert.equal(total(first.report.summary),'R500000');
    assert.equal(total(second.report.summary),'R17000');
    const together=combineAudienceReports([first,second]);
    assert.equal(total(together.summary),'R500000');
    assert.equal(together.summary.find(r=>r.Section==='Logged problems')['Open problems'],2);
    assert.doesNotMatch(JSON.stringify(together),/PRIVATE|Private log|Other note/);
    const {audienceExport}=load('lib/register-audience-export.ts',{
      './report-logo':{getFallbackReportLogoUrl:async()=>''},
      './report-pdf':{renderReportHtmlToPdf:async html=>Buffer.from(html)},
    });
    const html=await (await audienceExport(together,'pdf',true)).text();
    for(const label of ['1 of 3 assets included','Overdue · 1','Upcoming · 1','Logged problems','Fuel filter'])assert.ok(html.includes(label),label);
    assert.doesNotMatch(html,/PRIVATE|Private log|Other note/);
  } finally {await db.close();}
});
