/* Real owner wizard in shared context, fixture APIs only. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),puppeteer=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),fixture=path.join(root,'app/business/shared-cost-validation');
async function main(){let server,browser;try{
 await fs.mkdir(fixture,{recursive:true});await fs.writeFile(path.join(fixture,'page.tsx'),`'use client';
import {useState} from 'react';
import SharedAssetContributionDialog from '../../../components/leads/SharedAssetContributionDialog';
export default function Page(){const [open,setOpen]=useState(true);const [files,setFiles]=useState(true);return <><button onClick={()=>{setFiles(false);setOpen(true)}}>Cost without files</button><button onClick={()=>setOpen(true)}>Open cost</button>{open&&<SharedAssetContributionDialog key={String(files)} canUploadDocuments={files} kind="costs" endpoint="/api/fixture-cost" assetTitle="2023 Toyota Hilux" onClose={()=>setOpen(false)}/>}</>}`);
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3038'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'fixture-only-shared-cost'},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));});
 browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});
 const page=await browser.newPage(),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
 const asset={id:'10000000-0000-4000-8000-000000000001',title:'2023 Toyota Hilux',kind:'vehicle',categoryLabel:'Vehicle',yearModel:2023,usageReading:42000,usageMetric:'km',condition:'good',value:350000,selectedMethod:'manual',serialNumber:'TEST-001',meta:'TEST-001'};
 page.on('request',r=>{const u=new URL(r.url());if(!u.pathname.startsWith('/api/'))return r.continue();if(r.method()==='POST')writes.push({path:u.pathname,body:r.postData()||''});let data={};if(u.pathname==='/api/fixture-cost')data=r.method()==='GET'?{ok:true,asset}:{ok:true};else if(u.pathname==='/api/fixture-cost/allowance')data={ok:true,blocked:false,used:0,bypass:false};else if(u.pathname==='/api/fixture-cost/capture')data={ok:true,request:{referenceCode:'A4P-INV-TEST123456'}};else if(u.pathname.includes('session'))data=null;return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});});
 async function click(text){await page.$$eval('button',(nodes,text)=>{const button=nodes.find(n=>n.textContent.trim()===text||n.querySelector('strong')?.textContent===text);if(!button)throw Error('Missing '+text);button.click();},text);}
 async function open(width,height){await page.setViewport({width,height});await page.goto('http://127.0.0.1:3038/business/shared-cost-validation',{waitUntil:'networkidle0',timeout:120000});await page.waitForSelector('[data-cost-choice-modal]');}
 await open(1440,900);await page.screenshot({path:'/tmp/shared-owner-cost-choice.png'});assert(await page.$eval('[data-cost-choice-modal]',e=>e.scrollHeight<=e.clientHeight+1));
 await click('Enter cost manually');await page.waitForSelector('#cost-category-title');
 const layout = await page.$eval('[aria-labelledby="cost-category-title"]', dialog => {
  const tiles = [...dialog.querySelectorAll('[data-category]')].map(el=>el.getBoundingClientRect());
  const labels = [...dialog.querySelectorAll('[data-category] strong')];
  const subtitles = [...dialog.querySelectorAll('[data-category] small')];
  const concise = labels.length === 16 && subtitles.length === 16
   && labels.every(el=>el.textContent.trim().split(/\s+/).length<=2)
   && subtitles.every(el=>el.textContent.trim().length>0 && el.textContent.trim().split(/\s+/).length<=3);
  const singleLine = concise && [...labels, ...subtitles].every(label => { const range=document.createRange();range.selectNodeContents(label);return range.getClientRects().length===1 && label.scrollWidth<=label.clientWidth+1; });
  const bounds = dialog.getBoundingClientRect();
  const close = dialog.querySelector('[data-modal-close]').getBoundingClientRect();
  return {count:tiles.length, singleLine, columns:new Set(tiles.map(tile=>tile.left)).size, rows:new Set(tiles.map(tile=>tile.top)).size,
   closeInside:close.left>=bounds.left && close.right<=bounds.right && close.top>=bounds.top && close.bottom<=bounds.bottom,
   fits:dialog.scrollWidth<=dialog.clientWidth+1 && dialog.scrollHeight<=dialog.clientHeight+1};
 });
 assert.deepEqual(layout,{count:16,singleLine:true,columns:4,rows:4,closeInside:true,fits:true});
 await page.type('input[aria-label="Search cost categories"]','GPS');
 assert.deepEqual(await page.$$eval('[data-category]',items=>items.map(item=>item.dataset.category)),['tracking']);
 await click('Clear');
 await click('Services');await page.waitForFunction(()=>document.body.textContent.includes('Add the invoice details'));
 assert.equal(await page.$('[aria-label="Usage metric"]'),null);
 await click('Next');
 await page.waitForSelector('input[aria-invalid="true"][placeholder="Supplier name"]');
 await page.type('input[placeholder="Supplier name"]','Fixture Supplier');
 await page.type('input[aria-label="Invoice date"]','14/12/2026');
 async function fillNumbers(values){
   const fields = await page.$$('form input:is([inputmode="decimal"],[inputmode="numeric"]):enabled');
   assert.equal(fields.length,values.length);
   for (const [index,field] of fields.entries()) {
     await field.click({clickCount:3});
     await field.type(values[index].replaceAll(' ',''));
     const metrics = await field.evaluate(el=>({value:el.value,scroll:el.scrollLeft,padding:parseFloat(getComputedStyle(el).paddingInlineStart)}));
     assert.equal(metrics.value,values[index]);
     assert.equal(metrics.scroll,0);
     assert(metrics.padding>=3);
   }
 }
 await fillNumbers(['10 000','1 500','11 500']);
 await page.screenshot({path:'/tmp/shared-owner-manual-cost.png'});
 await click('Next');
 await page.waitForSelector('form[data-recording-step="usage"]');
 await fillNumbers(['42 123']);
 await click('Next');await page.waitForFunction(()=>document.body.textContent.includes('Describe the work'));
 // Work and parts are side by side. Optional notes expand across both columns.
 const notesSelector = 'textarea[aria-label="Additional notes"]';
 await page.$eval(notesSelector, notes => {
   const details = notes.closest('details');
   if (!details || details.open) throw Error('Additional notes should start collapsed');
   details.querySelector('summary').click();
 });
 await page.waitForSelector(notesSelector, {visible:true});
 const workFields = await page.$eval(notesSelector, notes => {
  const grid = notes.closest('details').parentElement;
  // Each text control fills its grid cell, including the leading field icon.
  const cells = [...grid.querySelectorAll('textarea')].map(field => {
   const surface = field.parentElement.getBoundingClientRect();
   const label = field.closest('label');
   const cell = label.getBoundingClientRect();
   const style = getComputedStyle(label);
   // The optional notes panel has a padded label. Check the content box on both sides.
   const scale = cell.width / label.offsetWidth;
   const left = cell.left + scale * (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft));
   const right = cell.right - scale * (parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight));
   return {x:cell.left, y:cell.top, fits:field.clientWidth>0 && Math.abs(surface.left-left)<2 && Math.abs(surface.right-right)<2};
  });
  return {columns:new Set(cells.map(cell=>cell.x)).size, rows:new Set(cells.map(cell=>cell.y)).size,
    fields:[...grid.querySelectorAll('textarea')].map(field=>field.placeholder),
    fullWidth:Math.abs(notes.closest('label').getBoundingClientRect().width-grid.getBoundingClientRect().width)<2,
    fits:cells.map(cell=>cell.fits)};
 });
 assert.deepEqual(workFields, {columns:2, rows:2, fields:['Describe the work completed','List parts supplied','Additional notes'],
   fullWidth:true, fits:[true,true,true]});
 await click('Next');
 // Manual costs now offer an optional supporting document before review.
 await page.waitForSelector('form[data-recording-step="attachment"] input[type=file]');
 await click('Skip for now');
 await page.waitForSelector('[role="dialog"][data-recording-step="confirm"][aria-labelledby="cost-entry-title"]');
 assert.equal(await page.$eval('#cost-entry-title', el=>el.textContent.trim()), 'Review cost');
 await click('Save cost');await page.waitForFunction(()=>document.body.textContent.includes('Cost record saved to the asset.'));
 assert.equal(writes.filter(r=>r.path==='/api/fixture-cost').length,1);assert(!writes.some(r=>r.path.startsWith('/api/my-invoices')));
 // A business may record a cost without permission to add a file.
 await click('Cost without files');
 await page.waitForSelector('#cost-category-title');
 assert.equal(await page.$('[data-cost-choice-modal]'),null);
 await click('Services');await page.waitForFunction(()=>document.body.textContent.includes('Add the invoice details'));
 await page.type('input[placeholder="Supplier name"]','Fixture Supplier');
 await page.type('input[aria-label="Invoice date"]','14/12/2026');
 await fillNumbers(['10 000','1 500','11 500']);
 await click('Next');
 await page.waitForSelector('form[data-recording-step="usage"]');
 await fillNumbers(['42 123']);
 await click('Next');await page.waitForFunction(()=>document.body.textContent.includes('Describe the work'));
 await click('Next');await page.waitForSelector('[role="dialog"][data-recording-step="confirm"]');
 assert.equal(await page.$('form[data-recording-step="attachment"],form input[type=file]'),null);
 await click('Back');await page.waitForFunction(()=>document.body.textContent.includes('Describe the work'));
 await click('Next');await page.waitForSelector('[role="dialog"][data-recording-step="confirm"]');
 await click('Save cost');await page.waitForFunction(()=>document.body.textContent.includes('Cost record saved to the asset.'));
 assert.equal(writes.filter(r=>r.path==='/api/fixture-cost').length,2);
 assert.equal(writes.filter(r=>r.path==='/api/fixture-cost/capture').length,0);
 await open(1440,900);await click('Automatic upload');await page.waitForSelector('#cost-category-title');await click('Services');await page.waitForSelector('input[type=file]');await page.waitForFunction(()=>document.body.textContent.includes('0 of 10'));
 const pdf=await require('pdf-lib').PDFDocument.create();pdf.addPage();await fs.writeFile('/tmp/shared-owner-invoice.pdf',await pdf.save());await (await page.$('input[type=file]')).uploadFile('/tmp/shared-owner-invoice.pdf');await page.screenshot({path:'/tmp/shared-owner-capture.png'});
 await page.waitForSelector('[aria-label="Remove shared-owner-invoice.pdf"]');
 // Continue from file selection to the capture notes/review screen.
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Next'&&!b.disabled));
 await click('Next');
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Upload automatically'&&!b.disabled));
 await click('Upload automatically');await page.waitForFunction(()=>document.body.textContent.includes('A4P-INV-TEST123456 received'));
 assert.equal(writes.filter(r=>r.path==='/api/fixture-cost/capture').length,1);
 await open(1024,768);assert(await page.$eval('[data-cost-choice-modal]',e=>e.scrollHeight<=e.clientHeight+1));assert.deepEqual(errors,[]);console.log('PASS owner cost choice, complete manual wizard, assisted upload and scoped requests; desktop fit');
 }finally{if(browser)await browser.close();if(server){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/business/shared-cost-validation'),{recursive:true,force:true});}}
main().catch(e=>{console.error(e);process.exitCode=1;});
