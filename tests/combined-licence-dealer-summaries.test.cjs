const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {summaryOptions} = load('lib/shared-summary-scope.ts');
const {combineAudienceReports} = load('lib/combine-audience-reports.ts');
const {rowTarget} = load('lib/summary-target.ts');
const {excludeDealerValue} = load('lib/dealer-summary.ts');
const date='2026-12-17';
const licence='Licence renewal partner';
const part=(audience,id,view,row)=>({
  ids:[id],selection:{view,update:[]},showIndividualFigures:true,extras:new Map(),
  report:{audience,date,rows:[{Asset:'Tractor',...row}],summary:[]},
});

test('the received-register picker keeps licence and dealer scopes separate after filtering',()=>{
  const source=(token,audience,canDownload)=>({token,audience,ids:[token],label:'Tractor',canDownload});
  const links=[source('a',licence,true),source('b','Dealer',true),source('c',licence,false),source('d','Dealer',false)];
  const all=summaryOptions(links,new Set(['b','d','a','c']));
  assert.deepEqual(all.map(r=>r.label),['Licence · All shared links','Licence · Link 1 · Tractor','Licence · Link 2 · Tractor',
    'Dealer or Supplier · All shared links','Dealer or Supplier · Link 1 · Tractor','Dealer or Supplier · Link 2 · Tractor']);
  assert.deepEqual(all[0].ids,['a','c']);
  assert.deepEqual(all[3].ids,['b','d']);
  assert.equal(all[0].canDownload,false);
  assert.equal(all[3].canDownload,false);
  const filtered=summaryOptions(links,new Set(['b']));
  assert.deepEqual(filtered.find(r=>r.ids.length).ids,['b']);
  assert.ok(filtered.find(r=>r.ids.length).canDownload);
  assert.ok(summaryOptions(links,new Set()).every(r=>!r.canDownload && r.ids.length===0));
});

test('a registration-only grant does not count as a renewal or an unknown licence',()=>{
  const registration=part(licence,'a',['registration'],{Registration:'ABC',Status:'Expired',Expiry:'2026-11-01'});
  const dates=part(licence,'b',['licence'],{Status:'Licensed',Expiry:'2027-01-21',Registration:'PRIVATE'});
  const {summary}=combineAudienceReports([registration,dates]);
  const status=Object.fromEntries(summary.filter(r=>r.Section==='Overview').map(r=>[r['Licence status'],r.Assets]));
  assert.equal(status['Total assets'],2);
  assert.equal(status['Status shared'],1);
  assert.equal(status.Licensed,1);
  assert.equal(status.Unknown,0);
  assert.equal(status.Expired,0);
  const renewals=summary.filter(r=>r.Section==='Renewals');
  assert.equal(renewals.length,1);
  assert.equal(rowTarget(renewals[0]).index,1);
  assert.equal(rowTarget(renewals[0]).field,'Expiry');
  assert.match(JSON.stringify(summary),/ABC/);
  assert.doesNotMatch(JSON.stringify(summary),/PRIVATE|Nov 2026/);
  assert.throws(()=>combineAudienceReports([registration,registration]),/Duplicate/);
});

test('dealer links count each permitted asset once, preserve exclusions and use source positions for identical names',()=>{
  const a=part('Dealer','a',['values'],{'Current value excl. VAT':15000,'Unresolved problems':9,'Serial / VIN':'HIDDEN'});
  const b=part('Dealer','b',['maintenance'],{'Current value excl. VAT':51000,'Unresolved problems':3,'Maintenance due':1});
  const c=part('Dealer','c',['values'],{'Current value excl. VAT':9000});
  excludeDealerValue(c.report.rows[0]);
  const {summary}=combineAudienceReports([a,b,c]);
  assert.equal(summary.filter(r=>r.Section==='Asset list').length,3);
  assert.equal(summary.find(r=>r.Metric==='Current value excl. VAT').Result.replace(/\s/g,''),'R15000');
  for (const section of ['Maintenance','Logged problems']) {
    const group=summary.filter(r=>r.Section===section);
    assert.equal(group.length,1);
    assert.equal(rowTarget(group[0]).index,1);
  }
  assert.doesNotMatch(JSON.stringify(summary),/HIDDEN/);
});

test('multi-link exports honour every grant, preserve destination IDs and reject changed access',async()=>{
  const base='../../../../../lib/';
  const link=(id,audience)=>({ownerId:'owner',details:{audience,permissionSelection:{view:['licence','maintenance'],update:[]},downloadReports:true},share:{assets:[{assetId:id}]}});
  const links={};
  let revoke=false;
  const {POST}=load('app/api/asset-share-links/[token]/audience-report/route.ts',{
    [base+'guest-leads']:{readLeadPage:async token=>structuredClone(links[token])},
    [base+'external-lead-access']:{externalLeadAccess:async()=>({user:{id:'partner'},access:'read-only'})},
    [base+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [base+'register-audience-data']:{buildAudienceReport:async(owner,ids,audience,date)=>{
      const rows=ids.map(id=>({Asset:id==='a'?'Zulu':'Alpha',Status:'Licensed',Expiry:'2026-12-30','Unresolved problems':1}));
      return {rows,audience,date,summary:[]};
    }},
    [base+'register-audience-export']:{audienceExport:async report=>{
      if (revoke) delete links.right;
      return Response.json(report.summary);
    }},
  });
  for (const audience of [licence,'Dealer']) {
    revoke=false;
    links.left=link('a',audience);
    links.right=link('b',audience);
    const sources=[{token:'left',ids:['a']},{token:'right',ids:['b']}];
    const call=(extra={})=>POST({headers:new Headers(),nextUrl:new URL('https://example.test'),
      json:async()=>({audience,date,ids:['b','a'],sources,...extra})},{params:{token:'left'}});
    const preview=await call();
    assert.equal(preview.status,200);
    const {summary,targets}=await preview.json();
    const i=summary.findIndex(row=>row.Section==='Asset list' && row.Asset==='Alpha');
    assert.equal(targets[i].assetId,'b');
    const file={format:'pdf',summary:true,expectedSummary:summary};
    assert.deepEqual(await (await call(file)).json(),summary);
    links.right.details.downloadReports=false;
    assert.equal((await call(file)).status,403);
    links.right.details.downloadReports=true;
    links.right.ownerId='unrelated';
    assert.equal((await call()).status,403);
    links.right.ownerId='owner';
    if(audience==='Dealer') {
      for(const legacy of ['Owner',undefined]) {
        links.right.details.audience=legacy;
        assert.equal((await call()).status,200);
        assert.equal((await call(file)).status,403);
      }
      links.right.details.audience=audience;
    }
    revoke=true;
    assert.equal((await call(file)).status,403);
  }
});

test('expiry lists include today through day 60 once and preserve original targets',()=>{
  const {statusSummary}=load('lib/status-summary.ts');
  const parts=[-1,0,30,31,60,61,17].map((day,i)=>part(licence,String(i),i===6?['registration']:['licence'],
    {Status:'Licensed',Expiry:new Date(Date.parse(date)+day*86400000).toISOString().slice(0,10)}));
  const {summary}=combineAudienceReports(parts);
  const windows=statusSummary(licence,summary).groups.filter(g=>g.section);
  assert.deepEqual(windows.map(g=>g.rows.map(r=>rowTarget(r).index)),[[1,2],[3,4]]);
});
