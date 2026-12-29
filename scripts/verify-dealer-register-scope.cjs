/* Exercise the actual manager with synthetic register data. No external requests. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const fixture = require('./shared-card-fixture.cjs');

(async () => {
  const browser = await puppeteer.launch({executablePath:await require('@sparticuz/chromium').executablePath(), args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page = await fixture(browser,['app/asset-registers/asset-registers-client']);
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e=>{ errors.push(e.message); console.error(e.message); });
    await page.evaluate(()=>{
      const Manager = require('app/asset-registers/asset-registers-client').default;
      const row = (id,businessName,registerKind) => ({id,businessName,registerKind,isPrimary:id==='main',assetCount:0,logoUrls:[],email:'',phone:'',addressLine1:'',totalValue:0,totalReplacementPrice:0});
      const registers = [row('main','Main Shop'),row('farm','Client Farm'),row('branch','Branch Shop','business')];
      window.writes = [];
      window.exportsSeen = [];
      window.reports = [];
      window.fetch = async (url, options={})=>{
        if (url.startsWith('/api/asset-register/export?')) {
          window.exportsSeen.push(Object.fromEntries(new URL(url,'https://test.invalid').searchParams));
          return new Response('workbook');
        }
        if (url.startsWith('/api/asset-register?')) {
          const id = new URL(url,'https://test.invalid').searchParams.get('registerId');
          return Response.json({ok:true,items:[{id:id+'-asset',registerId:id,title:'Tractor',kind:'tractor'}]});
        }
        if (url === '/api/asset-register/audience-report') {
          const request = JSON.parse(options.body);
          window.reports.push(request);
          if (request.disposals) return Response.json({assets:[{id:'disposed'}]});
          return new Response('workbook',{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});
        }
        if (url !== '/api/asset-registers') throw Error(url);
        if (options.method === 'POST') {
          const data = JSON.parse(options.body);
          window.writes.push(data.registerKind);
          const register = row('added'+registers.length,data.businessName,data.registerKind);
          registers.push(register);
          return Response.json({ok:true,register,registers});
        }
        return Response.json({ok:true,registers});
      };
      window.renderManager = (dealer,initialRegisterKind)=>ReactDOM.flushSync(()=>fixtureRoot.render(React.createElement(Manager,{
        key:String(dealer)+String(initialRegisterKind),initialRegisterKind,showAppHeader:false,businessRegisters:dealer,disposedByKind:{client:3,business:4},showCombinedRegister:!dealer,
      })));
      window.renderManager(true);
    });
    const click = async name=>{
      await page.waitForFunction(name=>Array.from(document.querySelectorAll('button')).some(b=>!b.disabled && [b.textContent.trim(),b.getAttribute('aria-label'),b.querySelector('strong')?.textContent].includes(name)),{},name);
      await page.evaluate(name=>Array.from(document.querySelectorAll('button')).find(b=>!b.disabled && [b.textContent.trim(),b.getAttribute('aria-label'),b.querySelector('strong')?.textContent].includes(name)).click(),name);
    };
    await page.waitForSelector('[data-manage-kind]:enabled');
    const titles = ()=>page.$$eval('article h2',nodes=>nodes.map(n=>n.textContent));
    assert.deepEqual(await titles(),[]);
    assert.deepEqual(await page.$$eval('[data-manage-kind]',nodes=>nodes.map(n=>n.lastChild.textContent)),['2 registers','1 register']);

    assert.equal(await page.$$eval('[data-manage-kind] [data-contour-surface]',nodes=>nodes.length),2);
    for (const kind of ['business','client']) {
      await page.evaluate(k=>window.renderManager(true,k),kind);
      await page.waitForSelector('article h2');
      assert.equal(await page.$('[data-manage-kind]'),null);
      assert.deepEqual(await titles(),kind==='client' ? ['Client Farm','Disposed Asset Register'] : ['Main Shop','Branch Shop','Disposed Asset Register']);
    }
    await click('Switch registers');
    await click('Clients');

    assert.deepEqual(await titles(),['Client Farm','Disposed Asset Register']);
    assert.match(await page.$eval('article:last-child',el=>el.textContent),/Disposed assets3/);
    await click('Download');
    assert.equal(await page.$$eval('[role=dialog] button[data-tone]',buttons=>buttons.length),6);
    await click('Owner');
    await click('All client registers');
    await click('Excel workbook');
    await page.waitForFunction(()=>window.exportsSeen.length===1);
    const first = await page.evaluate(()=>window.exportsSeen[0]);
    assert.equal(first.scope,'single');
    assert.equal(first.registerIds,'farm');
    const add = async (kind, name)=>{
      await click('Add Register');
      assert.equal(await page.$eval('[role="dialog"] h2',el=>el.textContent),'Create '+kind+' register');
      await page.type('form input[required]',name);
      await click('Create register');
      await page.waitForFunction(name=>Array.from(document.querySelectorAll('article h2')).some(el=>el.textContent===name),{},name);
    };
    await add('client','New Farm');
    await click('Download');
    await click('Owner');
    await click('One client register');
    assert.deepEqual(await page.$$eval('[aria-label="Asset registers"] button',list=>list.map(b=>b.querySelector('strong').textContent)),['Client Farm','New Farm']);
    await click('New Farm');
    await click('Excel workbook');
    await page.waitForFunction(()=>window.exportsSeen.length===2);
    assert.equal(await page.evaluate(()=>window.exportsSeen[1].registerIds),'added3');
    await page.type('main input[placeholder^="Search by register"]','Farm');
    await click('Switch registers');
    await page.keyboard.press('Escape');
    assert.deepEqual(await titles(),['Client Farm','New Farm']);
    await click('Switch registers');
    await click('My Business');
    assert.deepEqual(await titles(),['Main Shop','Branch Shop','Disposed Asset Register']);
    await add('business','New Shop');
    assert.deepEqual(await page.evaluate(()=>window.writes),['client','business']);
    await click('Download');
    await click('Owner');
    await click('All business registers');
    await click('Excel workbook');
    await page.waitForFunction(()=>window.exportsSeen.length===3);
    const business = await page.evaluate(()=>window.exportsSeen[2]);
    assert.equal(business.scope,'combined');
    assert.equal(business.registerIds,'main,branch,added4');
    await click('Download');
    await click('Accountant');
    await click('All business registers');
    await click('Excel workbook');
    await page.waitForFunction(()=>window.reports.length===2);
    const [disposals,report] = await page.evaluate(()=>window.reports);
    assert.deepEqual(disposals.registerIds,['main','branch','added4']);
    assert.deepEqual(report.ids,['main-asset','branch-asset','added4-asset','disposed']);
    await page.evaluate(()=>window.renderManager(false));
    await page.waitForSelector('article h2');
    assert.equal(await page.$('[data-manage-kind]'),null);
    assert.ok((await titles()).includes('Client Farm') && (await titles()).includes('Main Shop'));
    assert.deepEqual(errors,[]);
    console.log('PASS dealer category selection, search, switching, creation, scoped downloads and owner isolation');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
