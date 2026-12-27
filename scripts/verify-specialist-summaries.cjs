/* Verify the real shared register without adding synthetic report controls. */
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium');
const sharedCardFixture=require('./shared-card-fixture.cjs');

async function mount(page,audience) {
  await page.evaluate(audience=>{
    const Workspace=require('components/asset-register/SharedRegisterWorkspace').default;
    const Member=require('components/asset-register/ReceivedRegisterMember').default;
    const Register=require('components/SharedAudienceRegister').default;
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
    window.fetch=async(url,{method}={})=>{
      if(method==='HEAD' && url.includes('/activity?'))return new Response(null,{status:204});
      if(method!=='POST' || !url.endsWith('/audience-report'))throw Error('Unexpected request '+url);
      window.requests.push(url);
      return new Response(null,{status:400});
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
const search='input[aria-label="Search shared assets"]';
async function verify(page){
  for(const audience of ['Financier','Accountant','Insurer']) {
    await mount(page,audience);
    await click(page,'Filters');
    await page.waitForSelector('[role="dialog"] [role="combobox"]');
    await page.click('[role="dialog"] [role="combobox"]');
    await click(page,'2022');
    await click(page,'Show matching assets');
    await page.waitForSelector('#asset-other',{hidden:true});
    await page.waitForSelector('[aria-label="Remove filter: 2022"]');
    await page.type(search,'second');
    await page.waitForSelector('#asset-first',{hidden:true});
    await page.waitForSelector('#asset-second',{visible:true});
    const actions=await page.$$eval('button,a,[role="button"]',items=>items.map(el=>[el.textContent,el.title,el.getAttribute('aria-label')].join(' ')));
    for(const label of actions) assert.doesNotMatch(label,/\bsummar(?:y|ies)\b/i);
    assert.deepEqual(await page.evaluate(()=>window.requests),[]);
    await page.type(search,'-absent');
    await page.waitForSelector('#asset-second',{hidden:true});
  }
}

(async()=>{
  const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage'],headless:true});
  try{
    const page=await sharedCardFixture(browser,['components/SharedAudienceRegister']);
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    try{
      await verify(page);
    }
    catch(error){
      console.error(await page.evaluate(()=>document.body.innerText.slice(-850)),errors);
      throw error;
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
