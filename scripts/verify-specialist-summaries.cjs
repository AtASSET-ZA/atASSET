/* Exercise recipient summaries with synthetic assets. The fixture makes no network requests. */
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium');
const sharedCardFixture=require('./shared-card-fixture.cjs');

async function mount(page,audience) {
  await page.evaluate(audience=>{
    const Workspace=require('components/asset-register/SharedRegisterWorkspace').default;
    const Member=require('components/asset-register/ReceivedRegisterMember').default;
    const Register=require('components/SharedAudienceRegister').default;
    const {combineAudienceReports}=require('lib/combine-audience-reports');
    const {rowTarget}=require('lib/summary-target');
    const h=React.createElement;
    const date=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
    const reports=[
      {token:'north',ids:['first','other'],audience,canDownload:true,label:'North'},
      {token:'south',ids:['second'],audience,canDownload:false,label:'South'},
    ];
    const grant={view:{Insurer:['policy','insured'],Financier:['agreement','balance'],Accountant:['books']}[audience],update:[]};
    const row=id=>{
      const Asset=id==='other' ? 'Excluded trailer' : 'Tractor';
      const amount={first:11000,second:12000,other:900000}[id];
      if(audience==='Financier')return {Asset,Status:'Financed','Outstanding balance excl. VAT':amount,'Balance as at':date,Financier:'Bank',Agreement:id};
      if(audience==='Accountant')return {Asset,'Carrying amount':amount,'Carrying amount VAT basis':'No VAT','Book figure date':date};
      return {Asset,Status:'Insured',Insurer:'Example insurer',Policy:id,Renewal:id==='second' ? date : '2099-02-01',
        'How is it listed?':'Individually','Confirmed cover type':'Theft','Individual sum insured excl. VAT':amount,
        'Sum insured as recorded':amount,'Scheduled amount VAT basis':'Excluding VAT'};
    };
    const report=ids=>({audience,date,summary:[],rows:ids.map(row)});
    window.requests=[];
    window.fetch=async(url,{method,body})=>{
      if(method==='HEAD' && url.includes('/activity?'))return new Response(null,{status:204});
      if(method!=='POST' || !url.endsWith('/audience-report'))throw Error('Unexpected request '+url);
      const input=JSON.parse(body);
      window.requests.push({url,...input});
      if(input.format) return new Response(null,{status:409});
      const sources=input.sources ?? [{ids:input.ids}];
      const ids=sources.flatMap(s=>s.ids);
      const {summary}=combineAudienceReports(sources.map(({ids})=>({
        ids,report:report(ids),selection:grant,showIndividualFigures:true,extras:new Map(),
      })));
      const targets=summary.map(r=>{
        const target=rowTarget(r);
        return target ? {assetId:ids[target.index],field:target.field,metric:target.metric} : null;
      });
      return Response.json({audience,date,summary,targets});
    };
    const assets=reports.flatMap(({token,ids})=>ids.map(id=>({
      id,title:row(id).Asset,year:id==='other' ? '2019' : '2022',search:id,
      card:h(Member,{id},h(Register,{token,ids,report:report(ids),readOnly:true,permissionSelection:grant,
        photos:ids.map(()=>[]),canDownload:false,showFiles:false,actions:[]})),
    })));
    ReactDOM.flushSync(()=>window.fixtureRoot.render(h(Workspace,{key:audience,businessName:'Test farm',reports,assets})));
  },audience);
}

async function click(page,label,index=0){
  const handle=await page.waitForFunction(({label,index})=>Array.from(document.querySelectorAll('button'))
    .filter(b=>!b.disabled && (b.textContent.trim()===label || b.title===label || b.getAttribute('aria-label')?.startsWith(label+',')))[index],{},{label,index});
  await handle.asElement().click();
  await handle.dispose();
}
const dialog='[role="dialog"]';
const search='input[aria-label="Search shared assets"]';
async function close(page){
  await page.click(dialog+' [data-modal-close]');
  await page.waitForSelector('[aria-label="Close audience selection"]');
  assert.equal((await page.$$('[role="dialog"] button strong')).length,6);
  const available=await page.$$eval('[role="dialog"] button:enabled strong',items=>items.map(item=>item.textContent));
  assert.equal(available.length,2,'Only the shared specialist and the asset list should be available');
  assert.equal(available[0],'Assets');
  await page.click('[aria-label="Close audience selection"]');
  await page.waitForSelector(dialog,{hidden:true});
}
async function summary(page,title){
  await page.evaluate(()=>window.openFixtureReport());
  await page.waitForSelector(dialog+' tbody tr');
  assert.equal(await page.$eval(dialog+' h2',el=>el.textContent),title+' summary');
}

async function verify(page){
  for(const [audience,title] of [['Financier','Finance'],['Accountant','Accounting'],['Insurer','Insurance']]){
    await mount(page,audience);
    await click(page,'Filters');
    await page.waitForSelector('[role="combobox"]');
    await page.click('[role="combobox"]');
    await click(page,'2022');
    await click(page,'Show matching assets');
    await page.waitForSelector('#asset-other',{hidden:true});
    await summary(page,title);
    const request=await page.evaluate(()=>window.requests.at(-1));
    assert.equal(request.audience,audience);
    assert.deepEqual(request.sources.map(({token,ids})=>[token,ids]),[['north',['first']],['south',['second']]]);
    const text=await page.$eval(dialog,el=>el.innerText);
    assert.match(text,/2 of 3/);
    assert.match(text.replace(/\s/g,''),/23,?000/);
    assert.doesNotMatch(text,/Download PDF|Excluded trailer/);
    if(audience==='Accountant') {
      await page.select(dialog+' select','north');
      await click(page,'Download PDF');
      await page.waitForSelector(dialog+' [role="alert"]');
      const download=await page.evaluate(()=>window.requests.at(-1));
      assert.equal(download.format,'pdf');
      assert.equal(download.url,'/api/asset-share-links/north/audience-report');
      assert.deepEqual(download.ids,['first']);
      assert.equal(download.expectedSummary.filter(r=>r.Section==='Asset list').length,1);
      assert.match(await page.$eval(dialog+' [role="alert"]',el=>el.textContent),/refresh/i);
      await click(page,'Retry');
      await page.waitForSelector(dialog+' tbody tr');
      assert.equal(await page.$(dialog+' [role="alert"]'),null);
    }
    if(audience!=='Insurer') await close(page);
  }
  // Identical titles must still lead to distinct assets.
  assert.doesNotMatch(await page.$eval(dialog,el=>el.innerText),/review|renewal|attention/i);
  await click(page,'Insured');
  await page.waitForSelector('input[aria-label="Search assets"]');
  const backButton='[role="dialog"] footer [aria-label="Back to summary"]';
  assert.equal(await page.$eval(backButton,b=>b.textContent),'Back');
  assert.equal(await page.$('header [aria-label="Back to summary"]'),null);
  await page.click(backButton);
  await page.waitForSelector(dialog+' tbody tr');
  await click(page,'Insured');
  await page.waitForSelector('header input[aria-label="Search assets"]');
  await page.type('header input[aria-label="Search assets"]','Tract');
  await page.waitForSelector('button[title="Tractor"]');
  await click(page,'Tractor',1);
  await page.waitForSelector('#asset-second button[aria-expanded="true"]');
  assert.equal(await page.$('#asset-first button[aria-expanded="true"]'),null);
  assert.equal(await page.$(dialog),null,'View-only jumps open the card without an editor');
  await click(page,'Back to summary');
  await page.waitForSelector('[role="dialog"] button[title="Tractor"]');
  await page.waitForSelector('input[aria-label="Search assets"]');
  assert.equal(await page.$eval('header input[aria-label="Search assets"]',input=>input.value),'Tract');
  assert.equal(await page.$$('button[title="Tractor"]').then(rows=>rows.length),2);
  assert.ok(await page.$('[aria-label="Remove filter: 2022"]'));
  await page.click('[role="dialog"] [data-modal-close]');
  await page.waitForSelector('[role="dialog"] tbody tr');
  assert.equal(await page.$('input[aria-label="Search assets"]'),null);
  await close(page);

  await page.type(search,'second');
  await summary(page,'Insurance');
  const filtered=await page.evaluate(()=>window.requests.at(-1));
  assert.equal(filtered.url,'/api/asset-share-links/south/audience-report');
  assert.deepEqual(filtered.ids,['second']);
  await close(page);
  const before=await page.evaluate(()=>window.requests.length);
  await page.type(search,'-absent');
  await page.waitForSelector('#asset-second',{hidden:true});
  await page.evaluate(()=>window.openFixtureReport());
  await page.waitForFunction(()=>document.querySelector('[role="dialog"] [role="status"]')?.textContent.includes('No shared assets'));
  assert.equal(await page.$(dialog+' table'),null);
  assert.equal(await page.evaluate(()=>window.requests.length),before,'No matches must not request the full register');
  await close(page);
  console.log('PASS combined specialist totals, recipient filters, scoped PDF conflict, view-only navigation and return, empty selection');
}

(async()=>{
  const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
  try{
    const page=await sharedCardFixture(browser,['components/SharedAudienceRegister','lib/combine-audience-reports'],{mountReportDialog:true});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    try{
      await verify(page);
      await require('./verify-summary-edit.cjs')(page,click);
      await require('./verify-licence-dealer-summaries.cjs')(page,click);
    }
    catch(error){
      console.error(await page.evaluate(()=>document.body.innerText.slice(-850)),errors);
      throw error;
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
