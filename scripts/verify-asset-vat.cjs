/* Populated Asset Register browser checks; all account and asset responses are local fixtures.
 * Run separately from verify-website-canvas.cjs because both own the temporary fixture route.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const output = process.env.CANVAS_OUTPUT_DIR || path.join(root, '.next/canvas-validation');
const user = { id:'canvas-fixture', name:'Canvas Test Owner', email:'canvas@example.invalid', accountType:'owner', accountSubtype:null };
const profile = { userId:user.id,name:user.name,displayName:user.name,email:user.email,accountType:'owner',accountSubtype:'',logoUrl:'',extraPhotoUrls:[],businessName:'Test farm',phone:'',province:'Gauteng',townCity:'Test town',addressLine1:'',addressLine2:'',websiteUrl:'',vatNumber:'',notes:'',marketplaceSellerName:'',marketplacePhone:'',marketplaceEmail:'',marketplaceLocation:'',partnerServices:'',partnerBrandFocus:'',partnerDescription:'',partnerDirectoryStatus:'inactive',partnerLatitude:null,partnerLongitude:null,partnerServiceRadiusKm:null,discoveryParticipationEnabled:false,partnerDirectoryEnabled:false,createdAtIso:null,updatedAtIso:null };
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function check(browser, url) {
  const page=await browser.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const make=(id,title,value,extra={})=>({id,userId:user.id,registerId:'canvas-register',title,kind:'tractor',value,selectedValueExVat:value,aim4priceValueExVat:value,replacementPriceExVat:500000,selectedMethod:'aim4price',specsJson:{},brandName:'New Holland',modelName:'TT4.90',equipmentFamilyKey:'tractor',equipmentFamilyLabel:'Tractors',yearModel:2022,hours:1276,condition:'good',note:'',serialNumber:'',marketplaceStatus:'draft',photos:[],documents:[],createdAtIso:'2026-09-13T00:00:00Z',updatedAtIso:'2026-09-13T00:00:00Z',...extra});
  const assets=[make('member','2018 Massey Ferguson 4708',194438),make('member2','Farm trailer',15000,{specsJson:{assetFlagged:true}}),make('normal','2022 New Holland TT4.90 4WD Openstation',327133),make('live','Year Unknown Zimmatic 6-Tower + Overhang',459000,{marketplaceStatus:'live',isPublishedToMarketplace:true})];
  let groups=[{id:'umbrella',userId:user.id,registerId:'canvas-register',name:'Asset umbrella',valueMode:'separate',isFlagged:false,members:[{assetId:'member',role:'primary',relationship:'primary',countsTowardTotal:true,sortOrder:0},{assetId:'member2',role:'member',relationship:'works_with',countsTowardTotal:true,sortOrder:1}],createdAtIso:'2026-09-13T00:00:00Z',updatedAtIso:'2026-09-13T00:00:00Z'}];
  await page.evaluateOnNewDocument(()=>{Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth}); localStorage.setItem('aim4price.website-canvas.v2',JSON.stringify({mode:'auto'}));});
  const writes=[];
  await page.setRequestInterception(true);
  page.on('request',request=>{
    const target=new URL(request.url());
    if(target.pathname.startsWith('/api/')) {
      if(['POST','PATCH','PUT','DELETE'].includes(request.method()))writes.push({path:target.pathname,body:JSON.parse(request.postData()||'{}')});
      if(target.pathname==='/api/asset-register' && request.method()==='PUT') { const data=JSON.parse(request.postData());return request.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,item:{...assets.find(a=>a.id===data.assetId),...data,id:data.assetId}})}); }
      if(target.pathname==='/api/asset-groups' && request.method()==='PATCH') {const data=JSON.parse(request.postData());groups=groups.map(g=>({...g,isFlagged:data.isFlagged}));}
      const body=target.pathname==='/api/me'?{ok:true,signedIn:true,user}:target.pathname==='/api/account-profile'?{ok:true,profile}:{ok:true,register:{id:'canvas-register',name:'Test farm'},items:assets,assets,groups,registers:[{id:'canvas-register',name:'Test farm'}],notifications:[],listings:[],storages:[],recentEvents:[],recentFuelSlips:[],requests:[],budgets:[],scanPin:{enabled:false,hasPin:false},enabled:false,hasPin:false};
      return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    }
    if(request.resourceType()==='media')return request.abort();return request.continue();
  });
  for (const width of [1440,390]) {
    await page.setViewport({width,height:1000,deviceScaleFactor:1});
    await page.goto(url+'/canvas-validation',{waitUntil:'networkidle2',timeout:120000});
    const record=()=>page.$eval('[data-record]',node=>JSON.parse(node.textContent));
    await page.waitForSelector('[data-record]');
    const initial=await record();
    const bars=await page.$$eval('[data-details-section="values"] [class*=loanRow]',rows=>rows.map(row=>{
      const bounds=row.getBoundingClientRect();
      const toggle=row.querySelector('[role=switch]').getBoundingClientRect();
      return [bounds.width,bounds.height,bounds.right-toggle.right];
    }));
    assert.equal(bars.length,3);
    for(const bar of bars.slice(0,2)) assert.ok(bar.every((n,i)=>Math.abs(n-bars[2][i])<1),'Value bars match Insured value');
    for (const [label,net,gross] of [
      ['Current value','831600','956340'],['Replacement price','1400000','1610000'],
      ['Insured value','',''],['Sum insured','',''],['Acquisition cost','1200000','1380000'],['Residual value','100000','100000'],
    ]) {
      const control='button[role=switch][aria-label="'+label+' VAT"]';
      for (const key of ['Enter','Space','Space','Enter']) {
        await page.focus(control);
        await page.keyboard.press(key);
        const [included,shown,fits]=await page.$eval(control,button=>{
          const bar=button.closest('[class*=loanRow]');
          const input=bar.querySelector('input'), row=bar.getBoundingClientRect(), bounds=button.getBoundingClientRect();
          const inside=bounds.left>=row.left && bounds.right<=row.right+1 && bounds.top>=row.top && bounds.bottom<=row.bottom+1;
          return [button.getAttribute('aria-checked')==='true',input.value.replace(/\s/g,''),inside && !bar.querySelector('select') && bounds.right<=innerWidth+1];
        });
        assert.equal(shown,included ? gross : net,label);
        assert.ok(fits,label+' fits at '+width);
      }
    }
    assert.deepEqual(await record(),initial,'Display switches restore the original figures');
    for (const label of ['Carrying amount','Accumulated depreciation']) {
      const selectedSwitch='[role=switch][aria-label="'+label+' VAT"]';
      const choices='[role=group][aria-label="'+label+' VAT basis"]';
      assert.equal(await page.$eval(selectedSwitch,button=>button.textContent),'Excl. VAT');
      for(const basis of ['No VAT','Unknown','Including VAT']) {
        await page.focus(selectedSwitch);
        await page.keyboard.press('ArrowDown');
        await page.waitForSelector(choices,{visible:true,timeout:5000});
        await page.click(choices+' button[title="'+basis+'"]');
        assert.equal(await page.$eval(selectedSwitch,button=>button.textContent),
          {'No VAT':'No VAT',Unknown:'VAT to confirm','Including VAT':'Incl. VAT'}[basis]);
      }
      const id=await page.$eval(selectedSwitch,button=>button.closest('[class*=loanRow]').querySelector('input').id);
      const input='[id="'+id+'"]';
      await page.type(input,'12345.67');
      await page.click(selectedSwitch);
      assert.equal(await page.$eval(input,el=>el.value.replace(/\s/g,'')),'12345.67');
    }
    const sum='[role=switch][aria-label="Sum insured VAT"]';
    const insuredInput=await page.$eval(sum,button=>button.closest('[class*=loanRow]').querySelector('input').id);
    await page.type('[id="'+insuredInput+'"]','115000.25');
    await page.click(sum);
    assert.deepEqual(await page.$eval('[data-insurance]',el=>JSON.parse(el.textContent)),{scheduledAmount:'115000.25',vatBasis:'Including VAT'});
    const payment='button[role=switch][aria-label="Payment amount VAT"]';
    await page.click(payment);
    const paymentId=await page.$eval(payment,button=>button.parentElement.querySelector('input').id);
    await page.type('input[id="'+paymentId+'"]','115000.03');
    const stored=(await record()).payment;
    assert.equal(stored,'100000.03');
    await page.focus(payment);
    for(const amount of ['100000.03','115000.03','100000.03','115000.03']) {
      await page.keyboard.press('Space');
      assert.equal(await page.$eval('input[id="'+paymentId+'"]',input=>input.value.replace(/\s/g,'')),amount);
      assert.equal((await record()).payment,stored);
      assert.ok(await page.$eval(payment,button=>button===document.activeElement));
    }
    await page.select('[data-vat-field=all] select','Including VAT');
    await page.click('button[class*=vatMode]');
    await page.click('[data-vat-field=value] [role=switch]');
    assert.deepEqual(await page.$eval('[data-sheet]',el=>JSON.parse(el.textContent)),
      {value:'excluded',replacement:'included',insuredValue:'included'});
    await page.goto(url+'/canvas-validation?page=edit-values',{waitUntil:'networkidle2',timeout:120000});
    await page.waitForSelector('button[aria-label="Change current value"]');
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.appTheme = theme, theme);
      for (const label of ['Current value', 'Replacement price', 'Insured value', 'Sum insured', 'Acquisition cost', 'Residual value', 'Carrying amount', 'Accumulated depreciation', 'Payment amount']) {
        const selector = '[role=switch][aria-label="' + label + ' VAT"]';
        await page.$eval(selector, toggle => {
          const entry = toggle.parentElement.closest('[class*=loanRow], [class*=vatValueRow]').querySelector('input, button[aria-haspopup="dialog"]');
          for (const focused of [false, true]) {
            if (focused) entry.focus(); else entry.blur();
            const inner = getComputedStyle(entry), frame = getComputedStyle(entry.parentElement);
            const bar = entry.closest('[class*=loanRow]');
            const unified = bar && (bar.closest('[data-details-section="values"]') || bar.closest('[class*=sumInsured]'));
            if (unified) {
              const style = getComputedStyle(bar);
              if (style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.flexWrap !== 'nowrap' ||
                  frame.borderTopWidth !== '0px' || frame.backgroundColor !== 'rgba(0, 0, 0, 0)') {
                throw Error(toggle.getAttribute('aria-label') + ' should share one input bar with its amount');
              }
            }
            if (inner.backgroundColor !== 'rgba(0, 0, 0, 0)' || inner.backgroundImage !== 'none' ||
              (!unified && frame.backgroundColor === 'rgba(0, 0, 0, 0)')) {
              throw Error(toggle.getAttribute('aria-label') + ' has an inconsistent input background: ' + inner.backgroundColor + ' on ' + frame.backgroundColor);
            }
          }
        });
      }
    }
    await page.evaluate(() => document.documentElement.dataset.appTheme = 'light');
    await page.screenshot({path:path.join(output,'vat-fields-'+width+'.png')});
    await page.goto(url+'/canvas-validation?page=register',{waitUntil:'networkidle2',timeout:120000});
    const card='#asset-card-normal';
    const selector=card+' button[aria-pressed][aria-label="Include VAT in asset value"]';
    await page.waitForSelector(selector,{visible:true});
    const before=writes.length;
    const folded=()=>page.$eval(card,el=>!!el.querySelector('[aria-expanded="true"]'));
    assert.equal(await folded(),false);
    const arrow=()=>page.$eval(selector,button=>button.textContent.trim());
    assert.equal(await arrow(),'›');
    await page.focus(selector);
    await page.keyboard.press('Space');
    assert.equal(await page.$eval(selector,el=>el.getAttribute('aria-pressed')),'true');
    assert.equal(await folded(),false);
    assert.equal(await arrow(),'‹');
    await page.keyboard.press('Enter');
    assert.equal(await arrow(),'›');
    assert.equal(await folded(),false);
    await page.$$eval('[aria-label="VAT display for all asset values"]',nodes=>nodes[0].click());
    assert.equal(await page.$eval(selector,el=>el.getAttribute('aria-pressed')),'true');
    const replacement='button[aria-label="Replacement value VAT display"]';
    assert.equal(await page.$eval(replacement,el=>el.getAttribute('aria-checked')),'true');
    await page.$eval(replacement,el=>el.click());
    assert.equal(await arrow(),'›');
    assert.equal(await folded(),false);
    await delay(1000);
    assert.equal(writes.length,before,'VAT display changes never write to the register');
    console.log('PASS inline amount fields, mixed sheet VAT, keyboard and folded register card at '+width);
  }
  assert.deepEqual(errors,[]);await page.close();
}

async function main() {
  await fs.mkdir(output,{recursive:true});
  const external=process.env.CANVAS_TEST_URL;let server,browser;const fixture=path.join(root,'app/canvas-validation');
  try {
    if(!external) {
      await fs.mkdir(fixture);await fs.copyFile(path.join(root,'tests/fixtures/vat-switches-page.tsx'),path.join(fixture,'page.tsx'));
      server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3030'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'canvas_validation',PGPASSWORD:'local-validation-only',PGDATABASE:'canvas_validation',BETTER_AUTH_SECRET:'canvas-local-validation-secret-not-for-production'},stdio:['ignore','pipe','pipe']});
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',data=>{if(data.toString().includes('Ready')){clearTimeout(timer);resolve()}});server.stderr.on('data',data=>process.stderr.write(data));server.once('exit',code=>{clearTimeout(timer);reject(Error(`Next exited ${code}`))})});
    }
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
    await check(browser,external||'http://127.0.0.1:3030');
  } finally {
    if(browser) await browser.close();
    if(server) {
      // Remove only the files this runner owns, before stopping Next's worker.
      for(const file of [path.join(fixture,'page.tsx'),path.join(root,'.next/types/app/canvas-validation/page.ts')]) {
        await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error});
      }
      await fs.rmdir(fixture).catch(error=>{if(error.code!=='ENOENT')throw error});
      server.kill();
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});

