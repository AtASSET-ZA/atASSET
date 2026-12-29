const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname,'..');
const fixture = path.join(root,'app/budget-validation');
const base={id:'budget-one',assetId:'tractor',assetTitle:'New Holland TT4.90',period:'monthly',periodLabel:'September 2026',periodKey:'2026-09',periodStart:'2026-09-01',periodEnd:'2026-10-01',amount:50000,spent:0,remaining:50000,overBy:0,percentUsed:0,includeFuelSlipCosts:false,status:'on_track',revision:1};
let budgets=[{...base,expected:4000},{...base,id:'budget-two',expected:125.50,categories:['insurance','repair'],assetId:'truck',assetTitle:'Toyota Hilux',spent:45000,remaining:5000,percentUsed:90,status:'on_track'},{...base,id:'budget-three',assetId:null,assetTitle:'All saved assets',period:'annual',periodLabel:'2026',periodKey:'2026',spent:60000,remaining:0,overBy:10000,percentUsed:120,status:'over_budget'}];
const assets=[{id:'tractor',title:'New Holland TT4.90',kind:'tractor',categoryLabel:'Tractor',yearModel:2022,usageReading:1276,usageMetric:'hours',condition:'Good',value:200000,serialNumber:'TEST-001',meta:''},{id:'truck',title:'Toyota Hilux',kind:'vehicle',categoryLabel:'Vehicle',yearModel:2020,usageReading:100000,usageMetric:'km',condition:'Good',value:200000,serialNumber:'TEST-002',meta:''}];
async function main(){let server,browser;const created=[];try{
 await fs.mkdir(fixture);created.push(fixture);
 await fs.writeFile(path.join(fixture,'page.tsx'),`'use client';\nimport {useSearchParams} from 'next/navigation';\nimport MyInvoicesClient from '../my-invoices/my-invoices-client';\nexport default function Page(){const params=useSearchParams();return <MyInvoicesClient budgetsPage={params.get('page')!=='cost'} showAppHeader={false}/>;}`);
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3031'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGUSER:'budget_fixture',PGPASSWORD:'local-fixture-only',PGDATABASE:'budget_fixture',BETTER_AUTH_SECRET:'local-budget-fixture-secret'},stdio:['ignore','pipe','pipe']});
 const logs=[];server.stdout.on('data',d=>logs.push(String(d)));server.stderr.on('data',d=>logs.push(String(d)));
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server timeout')),60000);server.stdout.on('data',d=>{if(String(d).includes('Ready')){clearTimeout(timer);resolve();}});server.once('exit',()=>reject(Error(logs.join(''))));});
 browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await require('@sparticuz/chromium').executablePath(),headless:true,ignoreDefaultArgs:['--hide-scrollbars'],pipe:true,args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
 const page=await browser.newPage(),errors=[],requests=[],savedCosts=[];const pdfBytes=await page.pdf({format:'A4'});page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});localStorage.setItem('aim4price.website-canvas.v2.intro','seen');});
 await page.setRequestInterception(true);page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/')){
 requests.push(u.pathname+u.search);
 if(u.pathname==='/api/my-invoices/budgets/report')return r.respond({status:200,contentType:'application/pdf',body:pdfBytes});
 const user={id:'fixture',name:'Test Owner',email:'fixture@example.invalid',accountType:'owner'};
 let body={ok:true,assets,items:[],invoices:[],requests:[],notifications:[],groups:[],registers:[],budgets};
 if(u.pathname==='/api/my-invoices/budgets' && r.method()==='POST'){const input=JSON.parse(r.postData());budgets.push({...base,...input,amount:Number(input.amount.replaceAll(' ','').replace(',','.')),id:'new-budget',assetTitle:input.groupName || 'New budget',members:input.groupAssetIds?.map(id=>({id,title:assets.find(asset=>asset.id===id).title,spent:id==='truck'?5:0}))});body={ok:true,budgets,assets};}
 if(u.pathname.startsWith('/api/my-invoices/budgets/') && r.method()==='DELETE'){budgets=budgets.filter(b=>b.id!==u.pathname.split('/').pop());body={ok:true};}
 if(u.pathname==='/api/my-invoices/budgets/budget-two' && r.method()==='PATCH'){
   budgets.find(b=>b.id==='budget-two').includeRecurringCosts=JSON.parse(r.postData()).includeRecurringCosts;
 }
 if(u.pathname==='/api/recurring-commitments/test-cost' && r.method()==='DELETE'){
   assert.equal(JSON.parse(r.postData()).deleteSaved,true);
   const budget=budgets.find(b=>b.id==='budget-two');budget.recurringCosts=[];budget.expected=0;
 }
 if(u.pathname==='/api/recurring-commitments' && r.method()==='POST'){
   const input=JSON.parse(r.postData());savedCosts.push(input);
   const budget=budgets.find(b=>b.assetId===input.assetIds[0]);
   budget.expected=Number(input.amount);
   budget.recurringCosts=[{...input,id:'test-cost',count:1,expected:budget.expected,editableAmount:budget.expected,instalment:budget.expected}];
   body={ok:true};
 }
 if(u.pathname==='/api/me')body={ok:true,signedIn:true,user};
 if(u.pathname==='/api/account-profile')body={ok:true,profile:{...user,userId:user.id,displayName:user.name,extraPhotoUrls:[]}};
 if(u.pathname==='/api/my-invoices') body={ok:true,assets,invoices:[{id:'invoice-one',assetId:'tractor',invoiceNumber:'INV-001',supplierName:'Workshop',invoiceDate:'2026-09-10',totalIncVat:10000,source:'manual',assetTitle:'New Holland TT4.90',blocks:[]},{id:'invoice-fuel',assetId:'tractor',invoiceNumber:'FUEL-001',supplierName:'Fuel depot',invoiceDate:'2026-09-11',totalIncVat:500,source:'fuel_slip',blocks:[]}]};
 return r.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
 }if(r.resourceType()==='media')return r.abort();r.continue();});
 const click=async text=>{assert.ok(await page.evaluate(t=>{const b=[...document.querySelectorAll('button')].find(x=>!x.disabled && x.getClientRects().length && (x.textContent.trim()===t || x.querySelector('strong')?.textContent.trim()===t));if(!b)return false;b.click();return true;},text),`Button ${text}`);};
 await page.setViewport({width:1440,height:1000});await page.goto('http://localhost:3031/budget-validation',{waitUntil:'networkidle0',timeout:120000});await page.waitForSelector('article[data-status]');
 assert.equal(await page.$$eval('article[data-status]',e=>e.length),3);
 const checkBudgetLayout = async () => {
   const layout = await page.$eval('[data-budget-tracking]', root => {
     const box = element => element.getBoundingClientRect();
     const actions = [...root.querySelectorAll('[aria-label="Budget actions"] button')];
     const [add, download] = actions.map(box);
     const card = root.querySelector('#cost-budget-budget-one');
     const meter = box(card.querySelector('[role="progressbar"]'));
     const details = box(card.querySelector('button[aria-controls="budget-details-budget-one"]'));
     return {
       labels: actions.map(button => button.textContent.trim()),
       dedicatedRow: box(root.querySelector('h1')).bottom < add.top && add.bottom < box(root.querySelector('input[type="search"]')).top,
       paired: add.right < download.left && Math.abs(add.width - download.width) < 1 && Math.abs(add.top - download.top) < 1,
       amountsFirst: [...card.querySelectorAll('dt')].every(term => box(term.nextElementSibling).right < box(term).left),
       meterBesideActions: meter.right < details.left && meter.top >= details.top && meter.top < details.bottom,
     };
   });
   assert.deepEqual(layout, {
     labels:['Add Budget','Download'], dedicatedRow:true, paired:true, amountsFirst:true, meterBesideActions:true,
   });
 };
 await checkBudgetLayout();
 // Compare the two owner pages at the same zoom. Their action counts differ.
 const measureLedgerLayout = () => page.evaluate(async () => {
   await document.fonts.ready;
   const actions = document.querySelector('[aria-label="Budget actions"], [aria-label="Cost Ledger actions"]');
   const search = document.querySelector('main input[type="search"]');
   const filter = search.closest('label').nextElementSibling.querySelector('button');
   const card = document.querySelector('article[data-status], article[data-ledger-card]');
   const font = element => getComputedStyle(element).fontSize;
   const control = element => [element.offsetHeight, font(element)];
   return {
     width: actions.offsetWidth,
     header: actions.previousElementSibling.offsetHeight,
     add: control(actions.querySelector('button')),
     download: control(actions.querySelector('button:last-child')),
     search: control(search),
     filter: [filter.offsetWidth, ...control(filter)],
     cardWidth: card.offsetWidth,
     title: font(card.querySelector('h2')),
     metadata: font(card.querySelector('p')),
     balance: font(card.querySelector('strong')),
     details: control(card.querySelector('button[aria-expanded]')),
     cardHeight: card.offsetHeight,
   };
 });
 const budgetLayout = await measureLedgerLayout();
 await page.screenshot({path:'/tmp/budget-desktop.png',fullPage:true});
 await click('Filter');
 await click('Toyota Hilux');
 await page.click('[data-choice="monthly"]');
 await page.click('[data-choice="on_track"]');
 await page.click('[data-choice="all"]');
 await click('Apply filters');
 await page.waitForSelector('article[data-status]');
 assert.equal(await page.$$eval('article[data-status]',cards=>cards.length),1);
 assert.match(await page.$eval('article[data-status]',e=>e.innerText),/Toyota Hilux/);
 const filterButton='[data-budget-tracking] button[aria-haspopup="dialog"]:has(strong):not([data-budget-trigger])';
 assert.equal(await page.$eval(filterButton+' strong',e=>e.textContent),'4');
 await page.click(filterButton);await click('All assets');await page.keyboard.press('Escape');
 assert.equal(await page.$eval(filterButton+' strong',e=>e.textContent),'4');
 await page.click(filterButton);await page.click('[role=dialog] footer button:first-child');
 assert.equal(await page.$$eval('article[data-status]',cards=>cards.length),3);
 assert.doesNotMatch(await page.$eval('main',e=>e.innerText),/Alerts|Alert at|Approaching limit/);
 await page.type('input[aria-label="Search budgets"]','Toyota');await page.waitForFunction(()=>document.querySelectorAll('article[data-status]').length===1);await click('Clear search');
 await page.click('[data-budget-trigger="budget-one"]');
 await click('Edit budget');
 const rows = '[data-asset-choice-row]';
 await page.waitForSelector(rows);
 assert.deepEqual(await page.$$eval(rows, items => items.map(item => item.dataset.assetChoiceSelected)), ['true']);
 await click('More assets');
 assert.equal(await page.$$eval(rows, items => items.length), 2);
 await page.click(rows + ':nth-child(2)');
 await click('Next');
 await click('Back');
 assert.equal(await page.$$eval(rows + '[data-asset-choice-selected="true"]', items => items.length), 2);
 await page.keyboard.press('Escape');
 await page.waitForSelector('dialog[open]');await click('Discard');
 await click('Manage');await page.waitForSelector('[role=dialog]');await click('Delete budget');await page.waitForSelector('[role=alertdialog]');await page.keyboard.press('Escape');assert.equal(await page.$('[role=alertdialog]'),null);
 await click('Add Budget');await page.waitForSelector('[role=dialog]');await page.keyboard.press('Escape');
 await click('Add Budget');
 await page.waitForSelector('[data-asset-choice-list]');
 const budgetScreen = () => page.$eval('[role=dialog]', e => e.innerText);
 assert.match(await budgetScreen(), /Choose assets/);
 assert.doesNotMatch(await budgetScreen(), /Step \d|Separate limits|Shared limit/);
 assert.equal(await page.$eval('[data-asset-choice-action="primary"]', e => e.disabled),true);
 await page.click(rows);
 await click('Next');
 assert.match(await budgetScreen(), /Step 1 of 4/);
 assert.match(await budgetScreen(), /Which costs should count\?/);
 assert.doesNotMatch(await budgetScreen(), /Separate limits|Shared limit/);
 await click('Back');
 await click('Clear selection');
 await click('Select all shown (2)');await click('Next');
 assert.match(await budgetScreen(), /Step 1 of 5/);
 const selectedChoice = '[role="dialog"] button[aria-pressed="true"] strong';
 assert.equal(await page.$eval(selectedChoice, e=>e.textContent), 'Separate limits');
 await page.screenshot({path:'/tmp/budget-limits.png'});
 await click('Back');
 assert.equal(await page.$$eval(rows + '[data-asset-choice-selected="true"]', items => items.length), 2);
 await click('Next');await click('Shared limit');
 assert.match(await budgetScreen(), /Step 2 of 5/);
 await click('Back');
 assert.equal(await page.$eval(selectedChoice, e=>e.textContent), 'Shared limit');
 await click('Shared limit');await click('Next');
 assert.match(await budgetScreen(), /Step 3 of 5/);
 assert.match(await page.$eval('[role=dialog]', e=>e.textContent), /Shared limit · 2 assets/);
 await page.screenshot({path:'/tmp/budget-period.png'});
 await click('Annual');await click('Back');
 assert.equal(await page.$eval(selectedChoice, e=>e.textContent), 'Annual');
 await click('Monthly');await click('Back');
 assert.equal(await page.$eval(selectedChoice, e=>e.textContent), 'Monthly');
 await click('Monthly');
 await page.type('#budget-limit-amount','50000');
 assert.equal(await page.$eval('#budget-limit-amount',e=>e.value),'50 000');
 await click('Review budget');
 assert.match(await page.$eval('[role=dialog]',e=>e.textContent),/Enter a group name/);
 await page.type('input[placeholder="e.g. Delivery fleet"]','Delivery fleet');await click('Review budget');
 assert.match(await page.$eval('[role=dialog]', e=>e.textContent), /Shared limit/);
 const assetSummary='[role=dialog] details summary';
 assert.equal(await page.$eval(assetSummary,e=>e.textContent),'2 assets');
 assert.equal(await page.$eval('[role=dialog] details',e=>e.open),true);
 assert.equal(await page.$$eval('[role=dialog] details li',items=>items.length),2);
 await page.click(assetSummary);
 assert.equal(await page.$eval('[role=dialog] details',e=>e.open),false);
 await page.click(assetSummary);
 await click('Save budget');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
 const group=budgets.find(b=>b.groupName==='Delivery fleet');
 assert.deepEqual(group.groupAssetIds,['tractor','truck']);assert.equal(group.assetId,null);
 assert.equal(budgets.length,4);
 await page.click('button[aria-controls="budget-details-new-budget"]');
 assert.equal(group.amount,50000);
 assert.doesNotMatch(await page.$eval('#cost-budget-new-budget',e=>e.innerText),/NaN/);
 const breakdown='#budget-details-new-budget';
 const disclosure=breakdown+' button[aria-expanded]';
 await page.waitForSelector(disclosure);
 assert.match(await page.$eval(disclosure,e=>e.innerText),/Spending by asset/);
 assert.doesNotMatch(await page.$eval(breakdown,e=>e.innerText),/Toyota Hilux|New Holland/);
 await page.click(disclosure);
 assert.match(await page.$eval(breakdown,e=>e.innerText),/Toyota Hilux[\s\S]*New Holland/);
 await page.click(disclosure);
 assert.doesNotMatch(await page.$eval(breakdown,e=>e.innerText),/Toyota Hilux|New Holland/);
 await page.click('button[aria-controls="budget-details-new-budget"]');
 await click('Download');await click('Custom download');await click('All budgets');
 for(const value of ['all','all','all','9']) await page.click('[data-choice="'+value+'"]');
 await page.waitForSelector('[data-export-formats] button:not(:disabled)');
 assert.match(await page.$eval('[role=dialog]',e=>e.textContent),/PDF report.*Excel workbook/);
 await click('PDF report');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
 assert.ok(requests.some(u=>u.includes('/budgets/report?')&&u.includes('format=html')));

 const openPayments = async id => {
   await page.click('[data-budget-trigger="' + id + '"]');
   await click('Recurring costs');
   await page.waitForSelector('[role="dialog"] [role="switch"]');
 };
 const checkDetails = async id => {
   const card = '#cost-budget-' + id;
   const trigger = 'button[aria-controls="budget-details-' + id + '"]';
   const start = requests.length;
   assert.deepEqual(await page.$$eval(card+' dt',els=>els.map(item=>item.textContent)), ['Budget','Spent','Reserved']);
   await page.click(trigger);
   await page.waitForSelector('#budget-details-' + id);
   const panel = await page.$eval(card,e=>e.innerText);
   assert.match(panel, /Recorded costs/);
   assert.doesNotMatch(panel, /Workshop|Fuel depot/);
   assert.ok(!requests.slice(start).some(u=>u.split('?')[0]==='/api/my-invoices'), 'Expanding a budget should not fetch ledger rows');
   await page.click(trigger);
   await openPayments(id);
   const expectedTotal = id === 'budget-one' ? 'R 4 000' : 'R 125,50';
   const controls = await page.$eval('[role="dialog"]',e=>e.innerText);
   assert.ok(controls.includes(expectedTotal));
   assert.match(controls, /Add recurring cost/);
   await click('Back');await page.keyboard.press('Escape');
   await page.waitForSelector('[role=dialog]',{hidden:true});
 };
 await checkDetails('budget-one');
 await checkDetails('budget-two');
 // Start from the second card to catch accidental selection of the first saved asset.
 await openPayments('budget-two');
 await click('+ Add recurring cost');
 assert.deepEqual(await page.$$eval('[data-category]', buttons => buttons.map(b=>b.dataset.category)), ['repair','insurance']);
 await page.click('[data-category="insurance"]');
 await page.waitForSelector('#recurring-modal-title');
 assert.match(await page.$eval('[role="dialog"]', e=>e.textContent), /Recurring cost details.*Toyota Hilux/);
 await page.type('input[placeholder="Monthly insurance premium"]','Fleet cover');
 await page.type('input[inputmode="decimal"]','1800');
 await click('Back');
 await page.click('[data-category="repair"]');
 assert.equal(await page.$eval('input[placeholder="Monthly insurance premium"]', e=>e.value), 'Fleet cover');
 await click('Next');await click('Monthly');await click('Next');
 assert.match(await page.$eval('[role="dialog"] dl',e=>e.textContent), /AssetsToyota Hilux/);
 await click('Save recurring cost');
 const recurring='[role=dialog]';
 await page.waitForSelector('[aria-label="Manage Fleet cover"]');
 assert.equal(savedCosts.length,1);
 assert.deepEqual(savedCosts[0].assetIds,['truck']);
 assert.equal(savedCosts[0].category,'repair');
 const toggle=recurring+' [role="switch"]';
 await page.click(toggle);
 await page.waitForSelector(toggle+'[aria-checked="false"]');
 assert.match(await page.$eval(recurring,e=>e.innerText),/ignores scheduled payments/);
 await page.click(toggle);
 await page.waitForSelector(toggle+'[aria-checked="true"]');
 await page.click('[aria-label="Manage Fleet cover"]');
 await click('Delete');await click('Cancel');
 assert.match(await page.$eval(recurring,e=>e.innerText),/Fleet cover/);
 await click('Delete');
 const options='[role="dialog"] [role="radiogroup"] input';
 assert.deepEqual(await page.$$eval(options,inputs=>inputs.map(input=>input.checked)),[true,false]);
 await page.click('[role="dialog"] label:nth-child(2) input');
 await click('Delete permanently');
 await page.waitForFunction(selector=>!document.querySelector(selector).textContent.includes('Fleet cover'),{},recurring);
 await click('+ Add recurring cost');await click('Cancel');
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));

 // Budgets spanning more than one asset still need the coverage picker.
 await openPayments('budget-three');
 await click('+ Add recurring cost');
 await click('Choose assets');
 assert.equal(await page.$$eval('[data-asset-choice-row]',rows=>rows.length),2);
 await click('Cancel');await page.click('[aria-label="Close recurring cost"]');
 await page.goto('http://localhost:3031/budget-validation?page=cost&view=costs',{waitUntil:'networkidle0'});
 await page.waitForSelector('article[data-ledger-card]');
 const ledgerLayout = await measureLedgerLayout();
 const {cardHeight: budgetHeight, ...budgetSizes} = budgetLayout;
 const {cardHeight: ledgerHeight, ...ledgerSizes} = ledgerLayout;
 assert.deepEqual(budgetSizes, ledgerSizes, 'Budgets should use the same sizing as Cost Ledger');
 assert.ok(Math.abs(budgetHeight - ledgerHeight) <= 2, 'Single-line budget and cost cards should match in height');
 const ledgerSearch='input[aria-label="Search saved cost records"]';
 await page.type(ledgerSearch,'Workshop');
 await click('Filter');await click('New Holland TT4.90');
 await page.click('[role=dialog] button[aria-pressed=true]');
 await page.click('[role=dialog] button[aria-pressed=true]');
 await page.click('[data-choice]');await page.click('[data-choice]');await click('Apply filters');
 const ledgerFilter='button[data-tooltip^="Filter cost records"]';
 assert.equal(await page.$eval(ledgerFilter+' strong',badge=>badge.textContent),'1');
 await page.click(ledgerFilter);
 await click('All saved assets');await page.keyboard.press('Escape');
 assert.equal(await page.$eval(ledgerSearch,input=>input.value),'Workshop');
 await click('Clear filters');
 assert.equal(await page.$eval(ledgerSearch,input=>input.value),'');
 assert.equal(await page.$(ledgerFilter+' strong'),null);
 await click('+Add Cost');await click('Add recurring cost');
 await click('Choose assets');await click('Select all shown (2)');await click('Done');
 await page.click('[data-category="insurance"]');
 assert.match(await page.$eval('#recurring-modal-title',e=>e.textContent),/Recurring cost details/);
 await page.click('[aria-label="Close recurring cost"]');
 await click('Discard changes');
 await page.waitForSelector('#recurring-modal-title',{hidden:true});
 assert.equal(savedCosts.length,1,'Cancelling a draft should not create another cost');
 await page.setViewport({width:430,height:932});
 await page.goto('http://localhost:3031/budget-validation',{waitUntil:'domcontentloaded',timeout:120000});
 await page.waitForSelector('article[data-status]');await page.screenshot({path:'/tmp/budget-mobile.png',fullPage:true});
 await checkBudgetLayout();
 await checkDetails('budget-one');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No mobile horizontal overflow');
 // Exercise the painted picker scrollbar with a long list and a small, nonzero budget usage.
 assets.push(...Array.from({length:20}, (_, i) => ({...assets[1], id:'extra-'+i, title:'Vehicle '+i})));
 Object.assign(budgets.find(b=>b.id==='budget-one'),{spent:5, expected:0, remaining:49995, percentUsed:0.01});
 await page.setViewport({width:1440,height:900});
 await page.goto('http://localhost:3031/budget-validation',{waitUntil:'domcontentloaded',timeout:120000});
 const bar='#cost-budget-budget-one [role=progressbar]';
 await page.waitForSelector(bar);
 assert.equal(await page.$eval(bar, e=>Number(e.getAttribute('aria-valuenow')).toFixed(2)), '99.99');
 assert.match(await page.$eval(bar, e=>e.getAttribute('aria-valuetext')), />99% remaining/);
 assert.ok(await page.$eval(bar+' span', e=>e.getBoundingClientRect().width > 0));
 await page.click('[data-budget-trigger="budget-one"]');
 await click('Edit budget');
 await click('More assets');
 const list='[data-asset-choice-list]';
 const thumb=await page.$eval(list,e=>{
   const r=e.getBoundingClientRect();
   if(e.scrollHeight<=e.clientHeight || e.offsetWidth<=e.clientWidth) throw Error('Expected a scrollable asset list');
   return {x:r.right-5, y:r.top+15, end:r.bottom-20};
 });
 await page.mouse.move(thumb.x,thumb.y);
 await page.mouse.down();
 await page.mouse.move(thumb.x,thumb.end,{steps:16});
 await page.mouse.up();
 await page.waitForFunction(sel=>document.querySelector(sel)?.scrollTop>0,{},list);
 await page.focus(list);await page.keyboard.press('Home');
 await page.waitForFunction(sel=>document.querySelector(sel)?.scrollTop===0,{},list);
 assert.equal(await page.$$eval(rows+'[data-asset-choice-selected="true"]',items=>items.length),1);
 assert.deepEqual(errors,[]);
 console.log('PASS: desktop/mobile cards, filters, single and multiple assets, export, details and recurring costs');
 }finally{for(const dir of created){await fs.rm(dir,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types',path.relative(root,dir)),{recursive:true,force:true});}if(browser)await browser.close();if(server)server.kill();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
