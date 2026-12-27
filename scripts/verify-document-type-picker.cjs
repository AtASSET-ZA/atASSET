/* Local document fixtures only; exercise draft preservation and chooser focus. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/document-type-validation');
async function main() {
 let server, browser;
 try {
  await fs.mkdir(fixture, {recursive:true});
  await fs.writeFile(path.join(fixture,'page.tsx'), "import DocumentsClient from '../documents/documents-client';\nexport default function Page({searchParams}:{searchParams?:{business?:string;disposed?:string}}){return <DocumentsClient disposedRegisterId={searchParams?.disposed} businessVault={searchParams?.business === '1'} />;}\n");
  await fs.mkdir(path.join(fixture, 'asset'), {recursive:true});
  await fs.writeFile(path.join(fixture, 'asset/page.tsx'), `'use client';
import {useState} from 'react';
import {AssetDocumentUploadFlow} from '../../documents/documents-client';
export default function Page({searchParams}:{searchParams:{reason?:string}}){
 const [open,setOpen]=useState(true),[saved,setSaved]=useState(0),[files,setFiles]=useState<File[]>([]);
 const [staging,setStaging]=useState(false),[staged,setStaged]=useState('');
 return <>
  <button onClick={()=>{setFiles([]);setOpen(true);}}>Add document</button>
  {!open&&<input aria-label="Attach policy" type="file" onChange={e=>{setFiles(Array.from(e.currentTarget.files||[]));setOpen(true);}}/>}
  {!open&&<input type="file" aria-label="Attach to new asset" onChange={e=>{setStaging(true);setFiles(Array.from(e.currentTarget.files||[]));setOpen(true);}}/>}
  <output data-staged>{staged}</output>
  <p data-saved>{saved} saved</p>
  {open&&<AssetDocumentUploadFlow assetId={staging?'':'asset-fixture'} assetTitle="2022 New Holland TT4.90" disposalReason={searchParams.reason} initialFiles={files.length?files:undefined}
   onClose={()=>setOpen(false)} onStage={staging || searchParams.reason ? entries=>{setStaged(JSON.stringify(entries.map(entry=>({name:entry.file.name,title:entry.title,type:entry.documentType}))));setOpen(false);} : undefined}
   onUploaded={(_,outcome)=>{setSaved(outcome.totalUploaded);if(outcome.complete)setOpen(false);}}/>}
 </>;
}`);
  await fs.mkdir(path.join(fixture,'shared'),{recursive:true});
  await fs.writeFile(path.join(fixture,'shared/page.tsx'), `import SharedAssetDocuments from '../../../components/leads/SharedAssetDocuments';
export default function Page({searchParams}:{searchParams?:{readOnly?:string}}){return <SharedAssetDocuments title="Shared tractor" assetId="fixture-tractor" endpoint="/api/asset-share-links/fixture/assets/fixture-tractor/documents" audience="Insurer" canAdd={!searchParams?.readOnly} canView/>;}`);
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3049'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGUSER:'fixture',PGPASSWORD:'fixture',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'document-picker-fixture-only'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timer);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));});
  browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-gpu'],pipe:true,headless:true});
  const page=await browser.newPage(), errors=[], uploads=[];
  let failNextUpload=false;
  let sharedPreviews=0;
  const edits=[];
  let legacyDocument=false;
  const assets=Array.from({length:23},(_,i)=>({
    id:'tractor-'+(i+1), title:i===12 ? '2022 New Holland TT4.90 4WD Openstation with front loader and pallet forks' : 'Tractor '+(i+1), serialNumber:'SN-'+(i+1),
    meta:'Year Model: 2022 · Usage: 3 200 hours · Condition: Good',
    categoryLabel:'Agricultural',methodLabel:'Basic valuation'
  }));
  assets[3].title = assets[2].title;
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1440,height:900});
  await page.evaluateOnNewDocument(()=>{
    Object.defineProperty(window, 'outerWidth', {configurable:true, get:()=>innerWidth});
    localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
  });
  await page.setRequestInterception(true);
  page.on('request',async r=>{
   const u=new URL(r.url());if(!u.pathname.startsWith('/api/'))return r.continue();
   const user={id:'fixture',name:'Test Owner',email:'test@example.invalid',accountType:'owner'};
   const doc={id:'fixture',title:'Saved title',category:'insurance',documentType:legacyDocument ? null : 'insurance-policy',notes:'Keep these notes',expiryDate:'2027-01-30',fileName:'policy.pdf',contentType:'application/pdf',byteSize:100,assetLinks:[assets[0]],createdAtIso:'2026-10-01',updatedAtIso:'2026-10-01',deletedAtIso:null};
   if(u.pathname==='/api/documents' && u.searchParams.get('scope')==='disposed'){
    assert.equal(u.searchParams.get('registerId'),'farm');
    const inBin=u.searchParams.get('view')==='recycle-bin';
    return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,documents:inBin?[]:[doc],assets:[assets[0]],summary:{totalDocuments:1,linkedDocuments:1,storageBytes:100,expiringSoon:0}})});
   }
   if(u.pathname==='/api/documents/standalone/share' && r.method()==='POST')
    return r.respond({contentType:'application/json',body:JSON.stringify({path:'/document-share/standalone-fixture'})});
   if(u.pathname==='/api/documents/client-assets'){
     const managed = u.searchParams.get('source') === 'registers';
     const option = managed ? {id:'client-register',client:'Managed Farm',title:'Tractor Y'} :
       {id:'client-tractor',client:'Client Farm',title:'Tractor X',endpoint:'/api/asset-leads/fixture/documents'};
     return r.respond({contentType:'application/json',body:JSON.stringify({assets:[{...option,serialNumber:'SN-007',detail:'Usage: 100 hours'}]})});
   }
   if(u.pathname==='/api/asset-share-links/fixture/assets/fixture-tractor/documents'){
    if(r.method()==='GET'&&u.searchParams.get('id')==='new'){
      sharedPreviews++;
      return r.respond({contentType:'text/plain',headers:{'content-disposition':'inline; filename="policy.txt"'},body:'Confirmed shared policy'});
    }
    if(r.method()==='POST'){
      const data=await r.fetchPostData();
      assert.match(data,/insurance-policy/);assert.match(data,/fixture-tractor/);
      uploads.push(data);
      return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,document:{id:'new'}})});
    }
    return r.respond({contentType:'application/json',body:JSON.stringify({documents:uploads.length?[{id:'new',title:'Policy',fileName:'policy.txt',documentType:'insurance-policy'}]:[]})});
   }
   if(u.pathname==='/api/asset-leads/fixture/documents'){
    assert.equal(r.method(),'POST');
    assert.match(await r.fetchPostData(),/client-tractor/);
    return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   if(u.pathname==='/api/documents'&&r.method()==='POST') {
    uploads.push(await r.fetchPostData());
    if(failNextUpload){failNextUpload=false;return r.respond({status:500,contentType:'application/json',body:JSON.stringify({ok:false,error:'Fixture upload failure'})});}
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   if(u.pathname==='/api/documents/fixture' && r.method()==='PATCH') {
    edits.push(JSON.parse(r.postData()));
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,document:doc})});
   }
   const data=u.pathname==='/api/me'?{ok:true,signedIn:true,user}:u.pathname==='/api/documents'?{ok:true,documents:[doc,{...doc,id:"second",title:"Second policy",expiryDate:null,assetLinks:assets},{...doc,id:"standalone",category:"other",documentType:"other",title:"Standalone",assetLinks:[],expiryDate:new Date().toISOString().slice(0,10)}],assets,summary:{totalDocuments:3,expiringSoon:1,linkedDocuments:2,storageBytes:300}}:{ok:true,items:[],notifications:[],profile:{...user,userId:user.id,displayName:user.name,extraPhotoUrls:[]}};
   r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  async function click(text){await page.$$eval('button',(buttons,text)=>{const b=buttons.find(b=>b.textContent.trim()===text || (b.closest('[data-document-types]') && b.querySelector('strong')?.textContent===text) || b.getAttribute("aria-label")===text);if(!b)throw Error('Missing '+text);b.click();},text);}
  await page.goto('http://127.0.0.1:3049/document-type-validation',{waitUntil:'networkidle0',timeout:120000});
  const row = '[data-asset-choice-row]';
  const search = '[aria-label="Search assets"]';
  async function openPolicyGroup() {
    const group=await page.waitForSelector('details:has([aria-label="View details for Saved title"]) > summary');
    await group.click();
    await click('View details for Saved title');
  }
  const single = await page.waitForSelector('[aria-label="View details for Standalone"]');
  assert.equal(await single.evaluate(el=>el.closest('details')===null),true);
  assert.equal(await single.evaluate(button=>{
    const icon=button.firstElementChild;
    return icon?.tagName==='svg' && getComputedStyle(icon).borderTopStyle==='solid'
      && getComputedStyle(icon).borderRadius!=='0px' && button.lastChild.textContent.trim()==='View details';
  }), true, 'Vault cards use the standard leading circled chevron');
  assert.doesNotMatch(await single.evaluate(button=>button.closest('article').innerText), /expiry|expires|expired/i);
  assert.doesNotMatch(await page.$eval('[aria-label="View details for Second policy"]',button=>button.closest('article').innerText), /expiry|expires|expired/i);
  const attentionCard='article[data-expiry-attention]';
  const attentionColor=await single.evaluate(button=>getComputedStyle(button.closest('article')).backgroundColor);
  assert.equal(attentionColor,'rgb(255, 240, 238)');
  assert.equal(await page.$eval('#document-vault-summary '+attentionCard,card=>getComputedStyle(card).backgroundColor),attentionColor);
  assert.equal(await page.$eval('[aria-label="View details for Second policy"]',button=>button.closest('article').hasAttribute('data-expiry-attention')),false);
  // Click the padding, outside the document heading and the visible View details button.
  await page.mouse.move(1,1);
  await page.waitForSelector('html[data-hover-labels="true"]');
  const cardEdge = await single.evaluate(async button=>{
    const card=button.closest('article');
    card.scrollIntoView({behavior:'instant',block:'center'});
    // HoverLabels dismisses on scroll. Wait for the scroll event before moving the pointer.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const rect=card.getBoundingClientRect();
    return {x:rect.left+8,y:rect.top+rect.height/2,shadow:getComputedStyle(card).boxShadow};
  });
  async function expectHint(label) {
    await page.waitForFunction(value=>Array.from(document.querySelectorAll('[role=tooltip]'))
      .some(el=>el.textContent===value && getComputedStyle(el).visibility==='visible'),{timeout:5000},label).catch(async error=>{
      console.error(label, await page.evaluate(()=>({
        hovered:Array.from(document.querySelectorAll(':hover'),e=>e.tagName+'.'+e.className),
        labels:Array.from(document.querySelectorAll('[role=tooltip]'),el=>el.outerHTML),
        hint:document.querySelector('article:hover > [data-tooltip]')?.outerHTML
      })));
      throw error;
    });
  }
  await page.mouse.move(cardEdge.x,cardEdge.y);
  await expectHint('Open card');
  await page.waitForFunction((x,y,shadow)=>{
    const hit=document.elementFromPoint(x,y);
    return hit?.matches('article') && !hit.querySelector('button:hover') &&
      getComputedStyle(hit).cursor==='pointer' &&
      getComputedStyle(hit.closest('article')).boxShadow!==shadow;
  },{},cardEdge.x,cardEdge.y,cardEdge.shadow);
  await page.hover('[aria-label="View details for Standalone"]');
  await page.waitForFunction(()=>!document.querySelector('[role=tooltip]'));
  await page.mouse.move(cardEdge.x,cardEdge.y,{steps:12});
  await expectHint('Open card');
  assert.equal(await single.evaluate(button=>button.closest('article').getBoundingClientRect().left+8),cardEdge.x);
  await page.mouse.click(cardEdge.x,cardEdge.y);
  await page.waitForSelector('[aria-label="Close Standalone"]');
  assert.match(await page.$eval('#document-details-standalone',el=>el.innerText),/Expires today/);
  const standaloneShare = await page.$('[aria-label="Share Standalone"]');
  assert.equal(await standaloneShare.evaluate(button => button.previousElementSibling.textContent.trim()), 'Download');
  await standaloneShare.click();
  const shareReady = () => page.waitForSelector('dialog[open] [aria-label="Copy document link"]');
  await shareReady();
  assert.equal(await page.$('dialog[open] :is(input,textarea)'), null);
  const link = 'http://127.0.0.1:3049/document-share/standalone-fixture';
  assert.equal(await page.$eval('dialog[open] h2', el => el.textContent), 'Share document');
  for (const viewport of [{width:390,height:844}, {width:1920,height:870}, {width:1366,height:650}, {width:1440,height:900}]) {
    await page.setViewport(viewport);
    await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog[open]');
      const bounds = dialog.getBoundingClientRect();
      const [copy, whatsApp, email] = [...dialog.querySelectorAll('[role="group"] > :is(button,a)')].map(link => link.getBoundingClientRect());
      const standardWidth = 50 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      return Math.abs(dialog.offsetWidth - standardWidth) <= 4 && bounds.left >= 0 && bounds.right <= innerWidth + 1
        && bounds.top >= 0 && bounds.bottom <= innerHeight + 1 && email.bottom <= bounds.bottom
        && dialog.scrollWidth <= dialog.clientWidth + 1 && dialog.scrollHeight <= dialog.clientHeight + 1
        && Math.abs(copy.top - email.top) < 1 && Math.abs(copy.width - email.width) < 1
        && Math.abs(whatsApp.top - email.top) < 1 && Math.abs(whatsApp.width - email.width) < 1;
    });
  }
  async function verifyDraft(body) {
    for (const [selector, field] of [['a[href^="https://wa.me/"]','text'], ['a[href^="mailto:"]','body']]) {
      const href = await page.$eval('dialog[open] ' + selector, el => el.href);
      assert.equal(new URL(href).searchParams.get(field), body);
    }
  }
  const standard = 'I’ve shared “Standalone” with you on atASSET. You can preview or download it using the link below.';
  await verifyDraft(standard + '\n\n' + link);
  const message = 'Hi Kylie,\nPlease check pages 2 & 3.';
  async function editMessage() {
    await click('Edit message');
    await page.waitForSelector('dialog[open] textarea');
  }
  await editMessage();
  await page.type('dialog[open] textarea', message);
  await click('Save message');
  await shareReady();
  await verifyDraft(message + '\n\n' + standard + '\n\n' + link);
  await editMessage();
  assert.equal(await page.$eval('dialog[open] textarea', el => el.value), message);
  const standardSwitch = await page.$('dialog[open] input[role="switch"]');
  await standardSwitch.focus();
  await page.keyboard.press('Space');
  assert.equal(await standardSwitch.evaluate(input => input.checked), false);
  await click('Save message');
  await shareReady();
  await verifyDraft(message + '\n\nStandalone\n\n' + link);
  await browser.defaultBrowserContext().overridePermissions('http://127.0.0.1:3049', ['clipboard-read','clipboard-write','clipboard-sanitized-write']);
  await page.bringToFront();
  await page.click('dialog[open] [aria-label="Copy document link"]');
  await page.waitForFunction(() => document.querySelector('dialog[open] [role="status"]')?.textContent.includes('Copied'));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
  await page.click('dialog[open] button[aria-label="Close"]');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await standaloneShare.click();
  await shareReady();
  await editMessage();
  assert.equal(await page.$eval('dialog[open] textarea', el => el.value), '');
  await page.type('dialog[open] textarea', 'Discard this note');
  await page.keyboard.press('Escape');
  await shareReady();
  await verifyDraft(standard + '\n\n' + link);
  await page.click('dialog[open] button[aria-label="Close"]');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await click('Delete Standalone');
  await page.waitForSelector('[data-move-to-bin]');
  assert.match(await page.$eval('[data-move-to-bin]', el=>el.innerText), /Account-level document/);
  await click('Keep document');
  await click('Close Standalone');
  await click('Filter');await click('General document');await click('Other');
  assert.ok(await page.$('[data-document-types] [aria-pressed="true"]'));await click('Apply filters');
  await page.waitForSelector('[aria-label="View details for Standalone"]');
  assert.equal(await page.$('[aria-label="View details for Saved title"]'),null);
  await page.click('button[aria-haspopup="dialog"][data-tooltip^="Filter by"]');
  await click('Clear filters');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.ok(await page.$('[aria-label="View details for Saved title"]'));
  assert.ok(await page.$('[aria-label="View details for Standalone"]'));
  await click('Filter');await click('Related to an asset');await page.waitForSelector(row);
  await checkDocumentNavigation('[data-asset-choice-modal]', true);
  assert.equal(await page.$eval('[data-asset-choice-action="primary"]', button => button.disabled), true);
  assert.deepEqual(await page.$$eval(row+' [data-asset-choice-secondary] > span', lines =>
    [...new Set(lines.map(line => getComputedStyle(line).fontWeight))]
  ), ['400']);
  await page.type(search,'SN-23');
  await click('Select all shown (1)');
  assert.equal(await page.$eval(row+' [data-asset-choice-value]', el=>el.textContent.trim()),'✓Selected');
  await click('Unselect shown (1)');
  await click('Clear');
  assert.equal(await page.$$eval(row, els=>els.length),assets.length);
  await page.click(row);await click('Next');await click('Insurance');await click('Policy');await click('Apply filters');
  await page.waitForSelector('[aria-label="View details for Saved title"]');
  assert.equal(await page.$('[aria-label="View details for Standalone"]'),null);
  await click('Clear filter');
  await openPolicyGroup();
  await page.waitForSelector('[data-document-backdrop]');
  assert.match(await page.$eval('[data-document-backdrop]',el=>getComputedStyle(el).backdropFilter),/blur/);
  const activeCard='article[data-document-open]';
  const actions=activeCard+' [aria-label="Share Saved title"]';
  await page.waitForSelector(actions,{visible:true});
  const sizes=await page.$eval(actions,button=>Array.from(button.parentElement.children,el=>{
    const rect=el.getBoundingClientRect();
    return [el.textContent.trim(),rect.width,rect.height,rect.top,el.scrollWidth-el.clientWidth];
  }));
  assert.deepEqual(sizes.map(s=>s[0]),['Preview','Download','Share','Edit','Delete']);
  assert(sizes.every(s=>s[4]<=1 && [1,2,3].every(i=>Math.abs(s[i]-sizes[0][i])<=1)),JSON.stringify(sizes));
  await page.$eval(actions,el=>el.scrollIntoView({behavior:'instant',block:'center'}));
  await page.hover(actions);
  const hover=await page.$eval(actions,el=>{
    const r=el.getBoundingClientRect();
    return {target:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,160),
      hover:el.matches(':hover'),filter:getComputedStyle(el).filter,shadow:getComputedStyle(el).boxShadow};
  });
  assert(hover.hover && hover.filter.includes('saturate'),JSON.stringify(hover));
  // Traverse the open card from Share back to its filename without scrolling it.
  const fileRect=await page.$eval('#document-details-fixture strong',el=>el.getBoundingClientRect().toJSON());
  await page.mouse.move(fileRect.left+12,fileRect.top+fileRect.height/2,{steps:10});
  await expectHint('Close card');
  await page.mouse.click(fileRect.left+12,fileRect.top+fileRect.height/2);
  await page.waitForSelector('[data-document-backdrop]',{hidden:true});
  await click('View details for Saved title');
  assert(await page.$(activeCard));
  await page.mouse.click(10,200);
  await page.waitForSelector('[data-document-backdrop]',{hidden:true});
  assert(await page.$('[aria-label="View details for Saved title"]'));
  assert.equal(await page.$eval('article:has([aria-label="View details for Saved title"]) strong small',el=>el.textContent),'Serial / VIN: SN-1');
  const cardTrigger = 'article:has([aria-label="View details for Second policy"]) [data-linked-assets-trigger]';
  assert.equal(await page.$eval(cardTrigger,button=>button.textContent.trim()),'23 linked assets');
  await page.hover(cardTrigger);
  await page.waitForFunction(()=>!document.querySelector('[role=tooltip]'));
  await page.click(cardTrigger);
  const cardReview = 'article [role=group][aria-label="Linked assets"]';
  await page.waitForSelector(cardReview,{visible:true});
  assert.equal(await page.$$eval(cardReview+' [role=listitem]',items=>items.length),23);
  assert.deepEqual(await page.$$eval(cardReview+' [role=listitem] small', rows=>rows.map(r=>r.textContent)),
    ['Serial / VIN: SN-3','Serial / VIN: SN-4']);
  async function dropdownAppearance(selector) {
    await page.waitForSelector(selector,{visible:true});
    return page.$eval(selector,panel=>{
      const heading=panel.firstElementChild, list=panel.querySelector('[role=list]');
      const row=list.firstElementChild, close=heading.querySelector('button'), edit=panel.lastElementChild;
      const typography=el=>{
        const css=getComputedStyle(el);
        return [css.fontFamily,css.fontWeight,css.fontSize,css.letterSpacing,css.textTransform,css.color,css.display];
      };
      return {
        typography:[heading,row,edit].map(typography),
        closeInset:heading.offsetWidth-close.offsetWidth-close.offsetLeft+heading.offsetLeft,
        buttonWidth:edit.offsetWidth,
        rowHeight:row.offsetHeight,
        scrollable:list.scrollHeight>list.clientHeight,
        scrollbar:getComputedStyle(list,'::-webkit-scrollbar').width,
      };
    });
  }
  const vaultAppearance=await dropdownAppearance(cardReview);
  assert.equal(await page.$(activeCard),null,'Reviewing linked assets must leave the card closed');
  await page.click(cardReview+' [role=listitem]');
  assert.equal(await page.$(activeCard),null,'Review list clicks must not toggle the card');
  assert(vaultAppearance.scrollable);
  await page.click(cardReview+' > button');
  await page.waitForSelector(row);
  assert.deepEqual(await page.$$eval(row,rows=>rows.slice(0,3).map(r=>r.querySelector('strong').textContent)),
    [assets[0].title,assets[1].title,assets[2].title]);
  await click('Back');await page.waitForSelector(row,{hidden:true});
  for(const slide of ['scope','details']) {
    await page.waitForSelector('[data-upload-slide="'+slide+'"]');
    await page.click('[role=dialog] [data-linked-assets-trigger]');
    const dropdown='[role=dialog] [role=group][aria-label="Linked assets"]';
    assert.deepEqual(await dropdownAppearance(dropdown),vaultAppearance,slide+' should match the Vault dropdown');
    await page.click(dropdown+' [aria-label="Close linked assets"]');
    if(slide==='scope') await click('Skip');
  }
  await click('Close dialog');await page.waitForSelector('[data-upload-slide]',{hidden:true});
  await click('View details for Saved title');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-document-backdrop]',{hidden:true});
  await click('View details for Saved title');
  await page.click('[aria-label="Delete Saved title"]');
  const moveDialog = await page.waitForSelector('[data-move-to-bin]');
  assert.equal(await moveDialog.$eval('h2', el=>el.textContent), 'Move to Recycle Bin?');
  assert.equal(await moveDialog.$eval('[aria-label="Linked assets"] li', el=>el.textContent), 'Tractor 1');
  assert.match(await moveDialog.$eval('#document-restore-window', el=>el.textContent), /90 days/);
  for (const width of [1440,390]) {
    await page.setViewport({width,height:900});
    await page.waitForFunction(() => {
      const dialog = document.querySelector('[data-move-to-bin]');
      const rect = dialog.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width >= innerWidth * .72;
    });
    assert.equal(await moveDialog.evaluate(el=>el.scrollWidth <= el.clientWidth + 1), true);
  }
  await page.setViewport({width:1440,height:900});
  await click('Keep document');
  assert.equal(await page.$('[data-move-to-bin]'), null);
  const groupHeader = await page.$('details > summary');
  await click('Close Saved title');
  await groupHeader.focus();
  await page.keyboard.press('Enter');
  assert.equal(await groupHeader.evaluate(el=>el.parentElement.open),false);
  await page.keyboard.press('Enter');
  assert.equal(await groupHeader.evaluate(el=>el.parentElement.open),true);
  await click('View details for Saved title');
  const facts = await page.$eval('#document-details-fixture',panel=>panel.innerText);
  assert.match(facts,/Date added[\s\S]*Expiry date[\s\S]*2027/);
  await click('Close Saved title');
  assert.equal(await page.$eval('#document-details-fixture',el=>el.hidden),true);
  await click('View details for Saved title');
  await click('Edit');await click('Skip');await page.waitForSelector('textarea');
  assert.match(await page.$eval('[role=dialog] header',el=>el.textContent),/Tractor 1/);
  await click('Change document type, currently Insurance policy');await click('Back');await page.waitForSelector('textarea');
  await click('Back');await click('Change assets');await page.waitForSelector(row);
  assert.equal(await page.$eval(row+' input',el=>el.checked),true);
  for(const [width,height] of [[1440,900],[1920,870],[1366,650],[390,844]]) {
    await page.setViewport({width,height});
    await checkDocumentNavigation('[data-asset-choice-modal]');
    assert.equal(await page.$$eval(row,els=>els.length),assets.length);
    assert.equal(await page.$('[aria-label="Asset pages"]'),null);
    assert(await page.$eval('[data-asset-choice-list]',el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0;}));
  }
  await page.setViewport({width:1440,height:900});
  await page.type(search,'SN-23');await page.click(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  assert.equal(await page.$$eval('[role=dialog]',nodes=>nodes.length),1);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Search document types"]')===document.activeElement);
  async function checkTypeLabelFit() {
   assert(await page.$$eval('[data-document-types] button',buttons=>buttons.every(button=>button.querySelector('small')?.textContent.trim())));
   const clipped=await page.$$eval('[data-document-types] strong, [data-document-types] small',labels=>labels.filter(label=>
    label.scrollWidth > label.clientWidth+1 || label.offsetHeight > parseFloat(getComputedStyle(label).lineHeight)+1
   ).map(label=>label.textContent));
   assert.deepEqual(clipped,[]);
  }
  assert.equal(await page.$$eval('[data-download-footer] button',bs=>bs.map(b=>b.textContent).join()),'Back');
  await checkTypeLabelFit();
  await click('Licensing');
  assert.deepEqual(await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent)),
   ['Licence disc','NaTIS registration','Deregistration','Licence renewal','Roadworthy / CoF','Operating permit']);
  for (const width of [1440,1920,390]) {
   await page.setViewport({width,height:900});
   await checkTypeLabelFit();
  }
  await page.setViewport({width:1440,height:900});
  await click('Back');
  await click('Insurance');
  assert.deepEqual(await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent)),['Policy','Schedule','Claim']);
  await click('Back');
  assert.equal(await page.$$eval('[data-document-types] strong',ls=>ls.some(l=>l.textContent==='Company registration')),false);
  await page.keyboard.press('Escape');await page.waitForSelector(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  await page.type('[aria-label="Search document types"]','licence');await click('Licence disc');
  await page.waitForSelector('[data-upload-slide="details"]');
  assert.equal(await page.$('input[type=file]'),null);
  await page.waitForSelector('textarea');
  assert.equal(await page.$eval('textarea',el=>el.value),'Keep these notes');
  assert.equal(await page.$eval('input[maxlength="180"]',el=>el.value),'Saved title');
  assert(await page.$('#document-expiry-date'));
  const reviewButton = '[role=dialog] [data-linked-assets-trigger]';
  const review = '[role=group][aria-label="Linked assets"]';
  await page.click(reviewButton);
  await page.waitForSelector(review,{visible:true});
  assert.deepEqual(await page.$$eval(review+' [role=listitem]', items=>items.map(item=>item.textContent.slice(1))),['Tractor 1','Tractor 23']);
  await click('Edit selection');await page.waitForSelector(row);
  assert.deepEqual(await page.$$eval(row,rows=>rows.slice(0,2).map(r=>r.querySelector('strong').textContent)),['Tractor 1','Tractor 23']);
  await page.click(row);await click('Back');await page.waitForSelector('textarea');
  assert.equal(await page.$eval('textarea',el=>el.value),'Keep these notes');
  await page.click(reviewButton);await page.waitForSelector(review,{visible:true});
  await page.keyboard.press('Escape');await page.waitForSelector(review,{hidden:true});
  assert(await page.$('#document-expiry-date'));
  for(const [width,height] of [[1440,900],[1920,870],[1366,650],[390,844]]) {
    await page.setViewport({width,height});
    await fits('[data-upload-slide="details"] [class*="modalScroll"]');
  }
  await page.setViewport({width:1440,height:900});
  await click('Back');await click('Skip');
  assert.equal(edits.length,0);
  await click('Save changes');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.deepEqual(edits[0].assetIds.sort(),['tractor-1','tractor-23']);
  assert.equal(edits[0].documentType,'licence-disc');
  assert.equal(edits[0].expiryDate,'2027-01-30');
  await click('Edit');await click('Change to general document');await click('Company registration');
  await click('Save changes');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.deepEqual(edits[1].assetIds,[]);
  legacyDocument=true;
  await page.reload({waitUntil:'networkidle0'});
  await openPolicyGroup();
  await click('Edit');await click('Change to general document');await click('Keep unclassified');
  await click('Save changes');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(edits[2].documentType,'');
  legacyDocument=false;
  async function fits(selector) {
    // Let the responsive canvas and container queries settle after a viewport change.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const geometry=await page.$eval(selector,el=>[el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth]);
    assert(geometry.every(delta=>delta<=1),selector+' overflows: '+geometry);
  }
  async function checkTypeBackSize() {
   const dimensions=await page.$eval('[data-download-footer] button', back=>{
    return {width:back.offsetWidth,height:back.offsetHeight,footerWidth:back.parentElement.offsetWidth};
   });
   assert(dimensions.width >= 64 && dimensions.width <= 210 && dimensions.width < dimensions.footerWidth * 0.75,
    'Back has the standard action width: '+JSON.stringify(dimensions));
   assert(dimensions.height >= 36 && dimensions.height <= 80, 'Back fits one row: '+JSON.stringify(dimensions));
  }
  async function checkDocumentNavigation(selector, filtering = false) {
   const controls = await page.$$eval(selector + ' footer button', buttons => buttons.map(button => {
     const css = getComputedStyle(button);
     return { label:button.textContent.trim(), hasIcon:!!button.querySelector('svg'),
       width:button.offsetWidth, height:button.offsetHeight,
       padding:[css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft] };
   }));
   assert.equal(controls.length, filtering ? 3 : 2);
   if (filtering) assert.equal(controls.shift().label, 'Clear filters');
   const [back,next] = controls;
   assert.match(back.label, /^(Back|Cancel)$/);
   assert.equal(next.label, 'Next');
   assert(!back.hasIcon && !next.hasIcon, 'Navigation uses text only');
   assert.deepEqual([back.width,back.height,back.padding], [next.width,next.height,next.padding]);
   assert(back.width >= 64 && back.width <= 112 && back.height >= 44 && back.height <= 48,
     'Compact navigation: '+JSON.stringify(controls));
  }
  async function chooseInsurance() {
   await page.waitForSelector('#document-type-title');
   await page.type('[aria-label="Search document types"]','insurance');
   await click('Insurance policy');
   await page.waitForSelector('input[type=file]');
  }
  await page.setViewport({width:1920,height:870});
  // The first click outside dismisses the document without activating the header.
  assert(await page.$(activeCard));
  await page.click('[aria-label="Zoom in"]');
  await page.waitForSelector('[data-document-backdrop]',{hidden:true});
  assert.equal(await page.$('#website-zoom-slider'),null);
  await page.click('[aria-label="Zoom in"]');
  await page.waitForSelector('#website-zoom-slider');
  await page.$eval('#website-zoom-slider',el=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'106');
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]').dataset.websiteScale)===1.06);
  await page.click('[aria-label="Close page size"]');
  await click('Upload documents');
  await page.waitForSelector('[data-upload-slide="scope"] [data-scope-choice]');
  assert.deepEqual(await page.$$eval('[data-upload-slide="scope"] [data-scope-choice]', cards =>
    cards.map(card => [card.dataset.tone, card.querySelector('strong').innerText, card.querySelector('small').innerText])),
    [['green','Related to an asset','Link this document to a specific asset.'],['blue','General document','Save without linking to an asset.']]);
  await click('Cancel');
  await page.waitForSelector('[data-upload-slide="scope"]', {hidden:true});
  await click('Upload documents');await click('Related to an asset');await page.waitForSelector(search);
  for (const width of [390, 1920]) {
   await page.setViewport({width, height:870});
   await checkDocumentNavigation('[data-asset-choice-modal]');
  }
  await page.type(search,'SN-23');await page.click(row);
  await click('Clear');await page.type(search,'SN-22');await page.click(row);
  await page.click('[data-asset-choice-action="primary"]');await page.waitForSelector('#document-type-title');
  const salesInvoiceTile = '[data-document-types] button[title="Sales invoice"]';
  assert.equal(await page.$(salesInvoiceTile), null);
  const typeSearch = '[aria-label="Search document types"]';
  await page.type(typeSearch, 'invoice');
  assert.equal(await page.$(salesInvoiceTile), null);
  assert.ok(await page.$('[data-document-types] button[title="Invoice / proof of purchase"]'));
  await page.click(typeSearch, {clickCount:3});await page.keyboard.press('Backspace');
  const headerAsset = () => page.$eval('[role=dialog] header p', el => el.textContent);
  assert.match(await headerAsset(),/^Tractor 23\+1 more/);
  await fits('[data-download-dialog]');await checkTypeLabelFit();await click('Insurance');await click('Policy');await page.waitForSelector('input[type=file]');
  await fs.writeFile('/tmp/document-picker-fixture.txt','Local test document');
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await page.waitForSelector('[data-upload-slide="details"]');
  assert.match(await headerAsset(),/^Tractor 23\+1 more/);
  await page.click(reviewButton);await page.waitForSelector(review,{visible:true});
  await click('Edit selection');await page.waitForSelector(row);
  await page.click(row);await click('Apply selection');await page.waitForSelector('[data-upload-slide="details"]');
  assert.equal(await headerAsset(),'Tractor 23');
  async function checkExpiryAlignment() {
    const boxes = await page.$eval('[data-upload-slide="details"]', form => {
      const title = form.querySelector('input[maxlength="180"]').getBoundingClientRect();
      const toggle = form.querySelector('input[type="checkbox"]').closest('label').getBoundingClientRect();
      return ['width','height','top'].map(key => Math.abs(title[key] - toggle[key]));
    });
    assert(boxes.every(delta => delta <= 1), 'Title and expiry alignment: '+boxes);
  }
  await checkExpiryAlignment();
  await page.click('[aria-controls="document-expiry-date"]');
  await page.waitForSelector('#document-expiry-date');
  await checkExpiryAlignment();
  await fits('[data-upload-slide="details"] [class*="modalScroll"]');
  await fits('[data-upload-slide="details"] textarea');
  await click('Upload document');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(uploads.length,1);assert.match(uploads[0],/tractor-23/);
  await click('Upload documents');await click('Related to an asset');await page.waitForSelector(row);
  await page.click(row);await click('Back');await click('General document');
  await page.waitForSelector('#document-type-title');
  assert.equal(await page.$('[data-download-header] p'),null);
  const generalTypes=await page.$$eval('[data-document-types] strong',ls=>ls.map(l=>l.textContent));
  await fits('[data-download-dialog]');await checkTypeLabelFit();
  assert.equal(generalTypes.length,12);
  assert(generalTypes.includes('Operating permit') && generalTypes.includes('Company registration') && !generalTypes.includes('Licence disc'));
  await click('Back');await click('General document');
  await chooseInsurance();
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await click('Upload document');
  await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
  assert.equal(uploads.length,2);assert.match(uploads[1],/name="assetIds"\r\n\r\n\[\]/);
  // Asset cards use this same wizard, with a fixed link and no vault page underneath.
  for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
   uploads.length=0;failNextUpload=true;
   await page.setViewport(viewport);
   await page.goto('http://127.0.0.1:3049/document-type-validation/asset',{waitUntil:'networkidle0',timeout:120000});
   await page.waitForSelector('#linked-asset-heading');
   assert.match(await page.$eval('#linked-asset-heading',e=>e.textContent),/2022 New Holland/);
   await click('Next');await chooseInsurance();
   const fileStep = '[data-upload-slide="files"]';
   const pickerAnimation = () => page.$eval('input[type=file]', input => getComputedStyle(input.parentElement).animationName);
   assert.equal(await page.$(fileStep+' button[type=submit]'), null);
   assert.notEqual(await pickerAnimation(), 'none');
   await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
   await page.waitForSelector(fileStep+' button[type=submit]');
   assert.equal(await pickerAnimation(), 'none');
   await click('Clear all');
   await page.waitForSelector(fileStep+' button[type=submit]', {hidden:true});
   assert.notEqual(await pickerAnimation(), 'none');
   await fs.writeFile('/tmp/document-picker-second.txt','Second local document');
   await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt','/tmp/document-picker-second.txt');
   await page.waitForSelector(fileStep+' button[type=submit]');
   await checkDocumentNavigation(fileStep);
   const checkFileControls = async () => {
     const buttons = await page.$$eval('[data-upload-slide] :is(button[aria-label^="Preview "], nav button)', controls =>
       controls.map(button => {
         const style = getComputedStyle(button);
         return [style.fontFamily,style.fontSize,style.fontWeight,getComputedStyle(button,'::before').content,getComputedStyle(button,'::after').content];
       }));
     assert.equal(buttons.length, 3);
     for (const [family,size,weight,before,after] of buttons) {
       assert.deepEqual([family,size,weight],buttons[0].slice(0,3));
       assert.doesNotMatch(before+after, /[←→]/);
     }
   };
   await checkFileControls();
   await click('Next file');await click('Previous file');
   await click('Next');await page.waitForSelector('[data-upload-slide="details"]');
   const review = await page.waitForSelector('nav[aria-label="Review files"]');
   await checkFileControls();
   assert.deepEqual(await review.$$eval('button', buttons=>buttons.map(b=>[b.textContent.trim(),!!b.querySelector('svg')])),
     [['Previous file',false],['Next file',false]]);
   await click('Next file');
   assert.match(await page.$eval('[data-upload-slide="details"]', el=>el.innerText), /document-picker-second.txt/);
   await click('Previous file');
   await click('Back');await page.waitForSelector('input[type=file]');
   await click('Next');await click('Upload 2 documents');
   await page.waitForFunction(()=>document.body.textContent.includes('1 file remains'));
   assert.equal(uploads.length,2);assert.equal(await page.$eval('[data-saved]',e=>e.textContent),'1 saved');
   await click('Upload document');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   assert.equal(await page.$eval('[data-saved]',e=>e.textContent),'2 saved');assert.equal(uploads.length,3);
   for(const body of uploads){assert.match(body,/asset-fixture/);assert.match(body,/name="assetIds"/);assert.match(body,/insurance-policy/);}
   // Only the failed file is retried, and its request ID remains stable.
   assert.match(uploads[2],/filename="document-picker-fixture.txt"/);
   const requestId=body=>body.match(/name="requestId"\r\n\r\n([^\r]+)/)?.[1];
   assert(requestId(uploads[0]));assert.equal(requestId(uploads[0]),requestId(uploads[2]));
   await click('Add document');await page.waitForSelector('#linked-asset-heading');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));

   // A file selected in an asset editor starts at classification. The picker must
   // preserve the original file and fixed asset without writing until confirmation.
   const seededFile='/tmp/document-picker-fixture.txt';
   const openSeeded=async()=>{
    await (await page.waitForSelector('input[aria-label="Attach policy"]')).uploadFile(seededFile);
    await page.waitForSelector('#document-type-title');
    await checkTypeBackSize();
    assert.equal(uploads.length,3);
   };
   await openSeeded();
   await page.click('[aria-label="Preview document-picker-fixture.txt"]');
   await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='Local test document');
   await page.keyboard.press('Escape');
   await page.waitForSelector('#document-type-title',{visible:true});
   await click('Back');
   await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   await openSeeded();
   await click('Insurance');await click('Policy');
   await page.waitForSelector('[data-upload-slide="details"]');
   const previewButton='button[aria-label="Preview document-picker-fixture.txt"]';
   await page.waitForSelector(previewButton);
   const reviewGap = await page.$eval(previewButton, button => {
    const file = button.parentElement;
    const title = file.nextElementSibling.querySelector('label');
    const scale = file.getBoundingClientRect().width / file.offsetWidth;
    return (title.getBoundingClientRect().top - file.getBoundingClientRect().bottom) / scale;
   });
   assert.ok(reviewGap >= 12, 'Leave space between the file preview and its details');
   await page.click('[data-upload-slide="details"] input[type="checkbox"]');
   await page.waitForSelector('#document-expiry-date');
   await fits('[role="dialog"][aria-labelledby="document-modal-title"]');
   await page.click(previewButton);
   await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='Local test document');
   await fits('dialog[open]');
   await page.keyboard.press('Escape');
   await page.waitForSelector(previewButton,{visible:true});
   await fits('[data-upload-slide="details"] [class*="modalScroll"]');
   await click('Back');await page.waitForSelector('#document-type-title');
   await page.type('[aria-label="Search document types"]','licence');await click('Licence disc');
   await page.waitForSelector('[data-upload-slide="details"]');
   assert.equal(uploads.length,3);
   await click('Upload document');
   await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   assert.equal(uploads.length,4);
   assert.match(uploads[3],/name="assetIds"\r\n\r\n\["asset-fixture"\]/);
   assert.match(uploads[3],/name="documentType"\r\n\r\nlicence-disc/);
   assert.match(uploads[3],/filename="document-picker-fixture.txt"/);
   await (await page.waitForSelector('input[aria-label="Attach to new asset"]')).uploadFile(seededFile);
   await page.waitForSelector('#document-type-title');
   await click('Insurance');await click('Policy');
   await page.waitForSelector('[data-upload-slide="details"]');
   await page.$eval('[data-upload-slide="details"] button[type="submit"]',button=>button.click());
   await page.waitForFunction(()=>document.querySelector('[data-staged]').textContent.includes('insurance-policy'));
   const staged=await page.$eval('[data-staged]',el=>JSON.parse(el.textContent));
   assert.equal(staged[0].name,'document-picker-fixture.txt');
   assert.equal(staged[0].type,'insurance-policy');
   assert.equal(uploads.length,4, 'New asset retains its classified file until it has an asset ID');
  }
  for (const [reason, longestLabel] of [['sold', 'Sales invoice'], ['traded_in', 'Dealer invoice or credit note'], ['scrapped', 'Deregistration confirmation']]) {
   await page.goto('http://127.0.0.1:3049/document-type-validation/asset?reason='+reason);
   await page.waitForSelector('[data-disposal-types]');
   for (const width of [1440, 390]) {
    await page.setViewport({width, height:900});
    const overflowing = await page.$$eval('[data-disposal-types] strong', labels => labels.filter(label => {
     const range = document.createRange(); range.selectNodeContents(label);
     const box = label.closest('button').getBoundingClientRect();
     return Array.from(range.getClientRects()).some(rect => rect.right > box.right - 1 || rect.left < box.left);
    }).map(label => label.textContent));
    assert.deepEqual(overflowing, []);
   }
   await click(longestLabel);
   await page.waitForSelector('[data-upload-slide="files"] input[type=file]');
   assert.doesNotMatch(await page.$eval('[data-upload-slide="files"]', el=>el.innerText), /Change type/);
   const navigation = await page.$$eval('[data-upload-slide="files"] footer button', buttons =>
    buttons.map(button => [button.textContent.trim(), button.querySelector('svg') !== null]));
   assert.deepEqual(navigation, [['Back', false]]);
   await click('Back');
   await page.waitForSelector('[data-disposal-types]');
   await click('Back');
   await (await page.waitForSelector('input[aria-label="Attach policy"]')).uploadFile('/tmp/document-picker-fixture.txt');
   await page.waitForSelector('[data-disposal-types]');
   await click(longestLabel);
   await page.waitForSelector('[data-upload-slide="details"]');
   const before = uploads.length;
   const confirm = await page.$('[data-upload-slide="details"] button[type="submit"]');
   assert.equal(await confirm.evaluate(button=>button.textContent.trim()), 'Add document');
   await confirm.click();
   await page.waitForFunction(()=>!document.querySelector('[role=dialog]'));
   const staged = await page.$eval('[data-staged]', el=>JSON.parse(el.textContent));
   assert.equal(staged[0].name, 'document-picker-fixture.txt');
   assert.equal(staged[0].type, {sold: 'sales-invoice', traded_in: 'accounting-record', scrapped: 'deregistration-certificate'}[reason]);
   assert.equal(uploads.length, before, 'Classification must not publish a disposal file');

  }
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   uploads.length=0;
   await page.setViewport(viewport);
   await page.goto('http://127.0.0.1:3049/document-type-validation/shared',{waitUntil:'networkidle0'});
   const rowButton='[data-asset-return-action="add-document"]';
   await page.waitForSelector(rowButton);await page.click(rowButton);
   await page.waitForSelector('#linked-asset-heading');
   assert.match(await page.$eval('#linked-asset-heading',e=>e.textContent),/Shared tractor/);
   await click('Next');await page.waitForSelector('#document-type-title');
   assert.doesNotMatch(await page.$eval('[data-document-types]',e=>e.innerText),/Finance agreement|Accounting|Licence disc/);
   await chooseInsurance();
   await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
   await click('Next');await click('Upload document');
   await page.waitForFunction(()=>document.querySelector('[data-tooltip="View documents"]')?.textContent.includes('1'));
   assert.equal(uploads.length,1);
   await page.click('[data-tooltip="View documents"]');
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="dialog"] strong')).some(el=>el.textContent==='Policy'));
   assert.equal(await page.$('[role="dialog"] :is(a[href],button[aria-label^="Preview"])'),null);
   assert.equal(sharedPreviews,0,'Viewing the list never fetches a shared document');
   await page.click('[aria-label="Close Documents"]');
  }
  await page.goto('http://127.0.0.1:3049/document-type-validation/shared?readOnly=1',{waitUntil:'networkidle0'});
  assert.equal(await page.$('[data-asset-return-action="add-document"]'),null);
  assert.deepEqual(errors,[]);
  await page.goto('http://127.0.0.1:3049/document-type-validation',{waitUntil:'networkidle0'});
  await click('Upload documents');await click('General document');await click('Other');
  await (await page.waitForSelector('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await page.waitForSelector('textarea');await click('Upload document');
  const notesAlert = '[data-upload-slide="details"] [role=alert]';
  await page.waitForSelector(notesAlert);
  await page.type('textarea','  ');
  assert.match(await page.$eval(notesAlert,el=>el.innerText),/Describe the document in Notes/);
  await page.type('textarea','Checklist');
  await page.waitForSelector(notesAlert,{hidden:true});
  await page.goto('http://127.0.0.1:3049/document-type-validation?business=1',{waitUntil:'networkidle0'});
  await click('Upload documents');
  const destination = '[data-upload-slide="destination"]';
  await page.waitForSelector(destination+' [data-scope-choice]');
  assert.deepEqual(await page.$$eval(destination+' [data-scope-choice]', cards =>
    cards.map(card => [card.dataset.tone, card.querySelector('strong').innerText, !!card.querySelector('small').innerText])),
    [['blue','My business',true],['green','Client asset',true]]);
  assert.deepEqual(await page.$$eval(destination+' footer button', buttons=>buttons.map(b=>b.innerText)),['Cancel']);
  await click('Cancel');
  await page.waitForSelector(destination,{hidden:true});
  await click('Upload documents');await click('My business');await page.waitForSelector('[data-upload-slide="scope"]');
  await click('Back');await click('Client asset');
  const sources = '[data-upload-slide="client-source"] [data-scope-choice]';
  await page.waitForSelector(sources);
  assert.deepEqual(await page.$$eval(sources,items=>items.map(i=>i.getAttribute('aria-label'))),['Shared assets','Client registers']);
  await click('Client registers');await page.waitForSelector(row);
  assert.match(await page.$eval(row,r=>r.innerText),/Managed Farm/);
  await click('Back');await page.waitForSelector(sources);
  await click('Shared assets');await page.waitForSelector(row);
  assert.match(await page.$eval(row,r=>r.innerText),/Client Farm/);
  assert.equal(await page.$eval('[data-document-next]',b=>b.disabled),true);
  await page.type(search,'SN-007');
  await page.click(row);
  await page.waitForSelector('[data-asset-choice-selected="true"]');
  await click('Next');
  await page.waitForSelector('#document-type-title');
  assert.match(await page.$eval('[role=dialog] header',el=>el.innerText),/Client Farm · Tractor X/);
  await click('Insurance');await click('Policy');await page.waitForSelector('input[type=file]');
  await (await page.$('input[type=file]')).uploadFile('/tmp/document-picker-fixture.txt');
  await click('Next');await page.waitForSelector('textarea');
  await click('Upload document');await page.waitForFunction(()=>document.body.textContent.includes('Saved to Client Farm · Tractor X.'));
  await page.goto('http://127.0.0.1:3049/document-type-validation?disposed=farm',{waitUntil:'networkidle0'});
  assert.equal(await page.$eval('#document-vault-title',el=>el.textContent),'Disposed asset documents');
  await click('Upload documents');await page.waitForSelector(row);
  assert.deepEqual(await page.$$eval(row+' [data-asset-choice-copy] > strong',els=>els.map(el=>el.textContent)),['Tractor 1']);
  await page.click(row);await click('Next');await page.waitForSelector('#document-type-title');
  await click('Insurance');await click('Policy');await page.waitForSelector('input[type=file]');
  await page.keyboard.press('Escape');
  await page.goto('http://127.0.0.1:3049/document-type-validation?disposed=farm',{waitUntil:'networkidle0'});
  await click('Recycle Bin');
  await page.waitForFunction(()=>document.body.innerText.includes('Your Recycle Bin is empty'));
  console.log('PASS scrollable document asset list, search, bulk selection, edit and upload, fixed links, partial retry, and desktop/mobile fit');
 } finally {if(browser)await browser.close();if(server&&server.exitCode===null&&server.signalCode===null){const exited=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await exited;}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/document-type-validation'),{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
