const assertPulse = require('./assert-paperwork-pulse.cjs');
const setVat = require('../tests/helpers/vat-switch.cjs');
/* Real shared settings with fixture APIs; no production access or writes. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),puppeteer=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),fixture=path.join(root,'app/business/shared-settings-validation');
async function main(){let server,browser;try{
 await fs.mkdir(fixture);await fs.writeFile(path.join(fixture,'page.tsx'),`'use client';
import {useState} from 'react';
import Work from '../../../components/leads/SharedAssetWorkDialog';
import Location from '../../../components/leads/SharedAssetLocationDialog';
import RoleAssetActions from '../../../components/RoleAssetActions';
import PartnerFinance from '../../../components/RegisterPaperworkDialog';
import SharedPaperworkDialog from '../../../components/leads/SharedPaperworkDialog';
import SharedStatement from '../../../components/leads/SharedStatementDialog';
import OwnerPaperwork from '../../../components/AssetPaperworkFields';
function OwnerFinance(){
  const [saving,setSaving]=useState(false);
  return <OwnerPaperwork {...{assetStatusEditView:'finance',isSavingAssetStatus:saving,
    assetStatusDraft:{financeStatus:'paid',financeType:'asset_specific',financeNote:''},
    ownerPaperwork:{assetId:'owner-paid',assetSavePending:true,setSaving,
      onSaved:(_item:unknown,securityOnly:boolean)=>{if(!securityOnly)throw Error('Pledge replaced the asset draft');}}
  } as React.ComponentProps<typeof OwnerPaperwork>}/>;
}
export default function Page(){const [action,setAction]=useState('');return <><button onClick={()=>setAction('statement')}>Partner balance</button>
  <button onClick={()=>setAction('licence')}>Partner licence</button>
  <button onClick={()=>setAction('accounting')}>Partner accounting</button>
  {(action==='licence'||action==='accounting') && <SharedPaperworkDialog title="Sample tractor" assetId="sample"
    endpoint="/api/asset-share-links/example/assets/sample" canUploadDocuments={false} canDownload={false}
    {...(action==='licence' ? {initialLicenceTopic:'Licence details' as const} :
      {accounting:{action:'accountingPaperwork'},initialAccountingTopic:'Acquisition details' as const})}
    onClose={()=>setAction('')}/>}
  {action==='statement' && <SharedStatement vatIncluded title="Sample tractor" endpoint="/api/asset-share-links/example/assets/sample" onSaved={()=>{}} onClose={()=>setAction('')}/>}
  <button onClick={()=>setAction('release')}>Record security release</button>
  <button onClick={()=>setAction('finance-menu')}>Manage finance</button>
  <button onClick={()=>setAction('due')}>Next payment due</button>
  <button onClick={()=>setAction('linked')}>Linked agreement</button>
  <button onClick={()=>setAction('schedule')}>Payment frequency</button>
  {action==='schedule' && <RoleAssetActions audience="Financier" id="payments" title="Sample tractor" token="example" financeVatIncluded actions={['agreementTerms']}
    direct={{action:'agreementTerms',paperworkKey:'agreementPayments'}} onDirectClose={()=>setAction('')}/>}
  {(action==='due' || action==='linked') && <PartnerFinance section="finance" asset={{id:'payments',title:'Sample tractor'}}
    share={{token:'example',action:action==='due'?'agreementTerms':'agreementDetails',field:action==='due'?'nextPayment':'financeReferenceNumber'}}
    onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  {action==='finance-menu' && <RoleAssetActions audience="Financier" id="sample" title="Sample tractor" token="example" financeVatIncluded={false} actions={['statement','settlement','security','confirmStatus']}/>}
  <button onClick={()=>setAction('insurer')}>Partner insurance</button>
  <button onClick={()=>setAction('scheduledAmount')}>Partner sum insured</button>
  <button onClick={()=>setAction('assetGroupAmount')}>Partner allocation</button>
  {['scheduledAmount','assetGroupAmount'].includes(action) && <PartnerFinance section="insurance" asset={{id:'policy',title:'Test tractor'}} share={{token:'example',action:'cover',field:action}} onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  {action==='insurer' && <PartnerFinance section="insurance" asset={{id:'policy',title:'Test tractor'}} share={{token:'example',action:'cover'}} onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  <button onClick={()=>setAction('owner-finance')}>Owner finance</button>
  {action==='owner-finance' && <OwnerFinance/>}
  {action==='release' && <PartnerFinance section="finance" asset={{id:'sample',title:'Sample tractor'}} share={{token:'example',action}} onSaved={()=>setAction('')} onClose={()=>setAction('')}/>}
  <button onClick={()=>setAction('details')}>Details</button><button onClick={()=>setAction('location')}>Location</button>{action==='details'&&<Work endpoint="/api/fixture-settings" assetTitle="2023 Toyota Hilux" action="details" onClose={()=>setAction('')}/>} {action==='location'&&<Location endpoint="/api/fixture-settings" assetTitle="2023 Toyota Hilux" onClose={()=>setAction('')}/>}</>}`);
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3043'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'fixture-only-shared-cost'},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(timeout);reject(Error('Next exited '+code));});});
 browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});

 const page=await browser.newPage(),errors=[],writes=[];let canDetails=true;
 page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
 const draft=Object.fromEntries(['financeType','financeCurrentOutstandingExVat','financierName','financeNote','financeBoughtWhen','financeBoughtForExVat','financeOriginalAmountExVat','financeMonthlyPaymentExVat','financeInterestRatePercent','financeTermMonths','financeBalloonPaymentExVat','financeSettlementDate','financeReferenceNumber','insuredValueExVat','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate','insuranceNote','licenseRegistrationNumber','licenseRenewalDate','licenseNote'].map(k=>[k,'']));Object.assign(draft,{financeStatus:'unknown',insuranceStatus:'unknown',licenseStatus:'unknown'});
 const pledgeWrites=[],ownerAnswers={financeStatus:'Paid off'};
 const balanceAnswers={financeStatus:'Financed',sharedFacility:'No',pledged:'Yes'};
 let balanceVersion=0;
 let sharedSchedule=false,group=false;
 const paymentWrites=[],scheduleWrites=[];
 const policy={insuranceStatus:'Unknown'},policyWrites=[],policyRequests=[];
 let failPledgeOnce=true;
 page.on('request',r=>{const u=new URL(r.url());if(!u.pathname.startsWith('/api/'))return r.continue();
 if(u.pathname==='/api/asset-register/owner-paid/paperwork'){
   if(r.method()==='PUT'){
     const patch=JSON.parse(r.postData()).answers;
     if(failPledgeOnce){
       failPledgeOnce=false;
       return r.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Retry pledge save'})});
     }
     pledgeWrites.push(patch);
     Object.assign(ownerAnswers,patch);
   }
   return r.respond({contentType:'application/json',body:JSON.stringify({answers:ownerAnswers,version:String(pledgeWrites.length),item:{}})});
 }
 if(u.pathname.endsWith('/assets/policy/role-paperwork')){
   if (r.method()==='PUT') {
     const body=JSON.parse(r.postData());
     policyRequests.push(body);
     if(body.version!==String(policyWrites.length))return r.respond({status:409,contentType:'application/json',body:'{}'});
     const patch=body.answers;
     policyWrites.push(patch);Object.assign(policy,patch);
   }
   const allowedFields=policy.cover ? ['insuranceStatus','listing','insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate',
     'cover','agriculturalMotorLevel','scheduledAmount','assetGroupAmount','vatBasis'] : policy.insuranceStatus==='Insured' ? ['insuranceStatus','insuranceInsurerName'] : ['insuranceStatus'];
   return r.respond({contentType:'application/json',body:JSON.stringify({version:String(policyWrites.length),answers:{...policy},allowedFields})});
 }
 if(u.pathname.endsWith('/assets/payments/repayments')){
   if(r.method()==='PUT') scheduleWrites.push(JSON.parse(r.postData()));
   return r.respond({contentType:'application/json',body:'{"saved":true}'});
 }
 if(u.pathname.endsWith('/assets/payments/role-paperwork')){
   const terms=u.searchParams.get('action')==='agreementTerms';
   const allowedFields=terms ? ['nextPayment','paymentFrequency','agreementStart','agreementEnd'] : ['financierName','financeReferenceNumber','financeType'];
   const answers={financeStatus:'Financed',sharedFacility:group?'Yes':'No',...(group ? {financeType:'bulk_group'} : {nextPayment:'2026-01-01',paymentFrequency:'Monthly'})};
   const repayments=sharedSchedule && !group ? {
     version:'payments-v1',currentDue:'2027-02-01',shared:false,firstDueConfirmed:true,balanceAccess:'hidden',statement:{amount:'',day:''},
     plan:{revolving:false,frequency:'Monthly',due:'2026-01-01',instalment:'1000',original:'60000',rate:'0',term:'60',start:'2025-12-01',end:'2030-12-01',dated:[],balloon:'',balloonDate:'',description:''}
   } : undefined;
   if(r.method()==='PUT'){
     const body=JSON.parse(r.postData());
     paymentWrites.push(body);
     Object.assign(answers,body.answers);
   }
   return r.respond({contentType:'application/json',body:JSON.stringify({answers,version:'1',allowedFields,repayments})});
 }
 if(u.pathname.endsWith('/role-paperwork')){
   const action=u.searchParams.get('action');
   if(action==='licence'||action==='accountingPaperwork'){
     const licence=action==='licence';
     return r.respond({contentType:'application/json',body:JSON.stringify({version:'1',
       answers:licence ? {licenseStatus:'Licensed'} : {treatment:'Fixed asset'},
       allowedFields:licence ? ['licenseStatus','licenseRegistrationNumber','licenseRenewalDate','engineNumber','type','registeredOwner','titleholder'] :
         ['treatment','acquisitionDate','acquisitionCost','supplier','reference']})});
   }
   const allowedFields={
     confirmStatus:['financeStatus','financeUseReason'],security:['pledged','securityPurpose','securityAmountBasis','securityAmount'],
     statement:['financeCurrentOutstandingExVat','balanceDate'],settlement:['settled'],release:['released']
   }[u.searchParams.get('action')];
   if(!allowedFields) return r.respond({status:403,body:'{}'});
   if (r.method()==='PUT') {
     const body=JSON.parse(r.postData());
     if(Object.keys(body.answers).some(key=>!allowedFields.includes(key))) return r.respond({status:403,body:'{}'});
     if(body.version!==String(balanceVersion)) return r.respond({status:409,contentType:'application/json',body:'{}'});
     writes.push({body});
     Object.assign(balanceAnswers,body.answers);
     balanceVersion++;
   }
   const answers=u.searchParams.get('action')==='security'
     ? {financeStatus:'Financed',pledged:'Yes',securityPurpose:'An overdraft',securityAmountBasis:'Amount stated'}
     : balanceAnswers;
   return r.respond({contentType:'application/json',body:JSON.stringify({answers,version:String(balanceVersion),allowedFields})});
 }
 if(r.method()==='POST')writes.push({path:u.pathname,body:JSON.parse(r.postData()||'{}')});let data={ok:true};if(u.pathname.endsWith('/paperwork')&&r.method()==='GET')data={ok:true,draft,kind:'vehicle'};else if(u.pathname.endsWith('/location')&&r.method()==='GET')data={ok:true,location:{latitude:null,longitude:null,locationText:''}};else if(u.pathname.endsWith('/details'))data={asset:{id:'10000000-0000-4000-8000-000000000001',title:'2023 Toyota Hilux',kind:'vehicle',yearModel:2023,usageReading:100,usageMetric:'km',condition:'good'},permissions:{yearModel:true,usage:true,condition:true,updateDetails:canDetails}};return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});});
 await page.evaluateOnNewDocument(()=>{Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});localStorage.setItem('aim4price.website-canvas.v2.intro','seen');navigator.geolocation.getCurrentPosition=success=>success({coords:{latitude:-34,longitude:19,accuracy:5}});window.mapLayers=[];window.mapZoom=5;window.L={
 markerClusterGroup(){},divIcon(options){window.mapPin=options;return options;},
 map(){const handlers={};return {
  setView(center,zoom){window.mapZoom=zoom;return this;},
  on(type,cb){handlers[type]=cb;if(type==='click')window.mapClick=cb;return this;},
  getZoom(){return window.mapZoom;},
  zoomIn(){window.mapZoom++;handlers.zoomend?.();},
  zoomOut(){window.mapZoom--;handlers.zoomend?.();},
  hasLayer(layer){return window.mapLayers.includes(layer.url);},
  removeLayer(layer){window.mapLayers=window.mapLayers.filter(url=>url!==layer.url);},
  invalidateSize(){},remove(){window.mapLayers=[];delete window.mapClick;}
 };},
 tileLayer(url){return {url,addTo(){window.mapLayers.push(url);return this;}};},
 marker(point,options){window.mapMarkerOptions=options;return {addTo(){return this;},on(){return this;},setLatLng(){return this;}};}
};});
 async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(n=>n.textContent.trim()===text||n.querySelector('strong')?.textContent===text),{},text);await page.$$eval('button',(nodes,text)=>nodes.find(n=>n.textContent.trim()===text||n.querySelector('strong')?.textContent===text).click(),text)}
 async function saveSection() {
  await page.click('[data-paperwork-save]:enabled');
  await page.waitForSelector('[data-paperwork-save]',{hidden:true});
 }
 async function fill(label,value){
  const handle=await page.waitForFunction(text=>Array.from(document.querySelectorAll('label'))
    .find(node=>node.textContent.trim().startsWith(text) && node.control?.matches('input,textarea'))?.control,{},label);
  const input=handle.asElement();
  assert(input,'Missing input '+label);
  await input.click({clickCount:3});
  await input.type(value);
 }
 async function choose(label,option,confirm){
  const trigger='button[aria-haspopup="dialog"][aria-label^="'+label+' —"]:enabled';
  await page.waitForSelector(trigger,{visible:true});
  await page.click(trigger);
  const card='[role="group"][aria-label="'+label+'"] button[title="'+option+'"]';
  await page.waitForSelector(card,{visible:true});await page.click(card);
  assert.equal(await page.$eval(card,e=>e.getAttribute('aria-pressed')),'true');
  await click(confirm || (label==='Finance type'?'Save type':'Save status'));await page.waitForSelector(card,{hidden:true});
 }
 await page.setViewport({width:1440,height:900});await page.goto('http://127.0.0.1:3043/business/shared-settings-validation',{waitUntil:'networkidle0',timeout:120000});
 for(const section of ['licence','accounting']){
   await click('Partner '+section);
   await assertPulse(page,'shared-'+section);
   await page.reload({waitUntil:'networkidle0'});
 }
 await click('Details');
 await click('Paperwork');
 await click('Insurance');
 await choose('Insurance status','Insured');
 await setVat(page,'Insured amount VAT',true);
 await fill('Insured amount','402500');
 await fill('Insurer name','Example insurer');
 await fill('Policy number','P-123');
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[0].body.section,'insurance');
 assert.equal(writes[0].body.insuranceStatus,'yes');
 assert.equal(writes[0].body.insuredValueExVat,'350000');
 assert.equal(writes[0].body.insurancePolicyNumber,'P-123');

 await click('Finance');
 await choose('Finance status','Financed');
 await choose('What does this agreement cover?','This asset only','Save type');
 await fill('Financier','Example bank');
 const terms='[data-asset-paperwork] input[type="checkbox"]';
 await page.waitForSelector(terms);
 await page.$eval(terms,box=>box.closest('label').click());
 assert.equal(await page.$eval(terms,box=>box.checked),true);
 await page.waitForSelector('fieldset[aria-label="Agreement terms"]');
 await page.focus(terms);
 await page.keyboard.press('Space');
 assert.equal(await page.$eval(terms,box=>box.checked),false);
 await page.keyboard.press('Space');
 await fill('Interest rate','8.5');
 await fill('Finance term','48');
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[1].body.section,'finance');
 assert.equal(writes[1].body.financeInterestRatePercent,'8.5');
 assert.equal(writes[1].body.financeTermMonths,'48');

 await click('Licence');
 await page.click('button[aria-label^="Licence status —"]');
 const licenceCards = '[role="group"][aria-label="Licence status"] button';
 await page.waitForSelector(licenceCards);
 await page.evaluate(()=>document.fonts.ready);
 const originalViewport = page.viewport();
 for (const [width, deviceScaleFactor] of [[1920,1],[960,2],[390,1],[320,1]]) {
   await page.setViewport({width,height:900,deviceScaleFactor});
   // Allow the canvas scale and responsive columns to settle.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const pager = 'nav[aria-label="Choice pages"]';
   assert.equal(await page.$(pager),null);
   const captions = await page.$$eval(licenceCards, buttons => buttons.map(button => {
     const caption = button.querySelector('small');
     const text = document.createRange();
     text.selectNodeContents(caption);
     const bounds = button.getBoundingClientRect();
     const lines = [...text.getClientRects()];
     return {label:button.title, fits:lines.length === 1 && lines.every(line =>
       line.left >= bounds.left - 1 && line.right <= bounds.right + 1 &&
       line.top >= bounds.top - 1 && line.bottom <= bounds.bottom + 1)};
   }));
   for (const {label,fits} of captions) {
     assert.ok(fits,`${label} subtitle overflows its button at ${width}px`);
   }
   assert.deepEqual(captions.map(({label})=>label),
     ['Licensed','Expired','Unlicensed','Deregistered','Unknown','Not applicable'],
     'Available licence statuses at '+width+'px');
 }
 await page.setViewport(originalViewport);
 await page.click('button[aria-label="Close Licence status choices"]');
 await choose('Licence status','Licensed');
 await fill('Registration number','test123');
 await page.screenshot({path:'/tmp/shared-settings-license.png'});
 await saveSection();
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner'));
 assert.equal(writes[2].body.section,'license');
 assert.equal(writes[2].body.licenseRegistrationNumber,'TEST123');
 await page.click('[aria-label="Close action form"]');await click('Exit');await click('Location');await click('Enter coordinates');await fill('Latitude','-33.9');await fill('Longitude','18.4');await fill('Optional location note','Workshop');await page.screenshot({path:'/tmp/shared-settings-location.png'});await click('Save location');await page.waitForFunction(()=>document.body.textContent.includes('Location saved to the asset'));assert.equal(writes[3].body.latitude,-33.9);assert.equal(writes[3].body.locationText,'Workshop');
 await click('Use device location');await page.waitForFunction(()=>document.body.textContent.includes('-34, 19'));assert.equal(writes[4].body.source,'device');
 await click('Choose on map');await page.waitForFunction(()=>typeof window.mapClick==='function');assert.equal(await page.evaluate(()=>window.mapMarkerOptions.draggable),true);
 assert.ok(await page.evaluate(()=>window.mapPin.html.includes('<span')));
 await click('Satellite');await page.waitForFunction(()=>window.mapLayers.some(url=>url.includes('World_Imagery'))&&window.mapLayers.some(url=>url.includes('World_Boundaries_and_Places')));
 await page.click('[aria-label="Zoom in"]');await page.waitForFunction(()=>window.mapZoom===16);
 await page.click('[aria-label="Zoom out"]');await page.waitForFunction(()=>window.mapZoom===15);
 await click('Map');await page.waitForFunction(()=>window.mapLayers.length===1&&window.mapLayers[0].includes('openstreetmap'));
 await page.evaluate(()=>window.mapClick({latlng:{lat:-32,lng:20}}));
 // Leaflet callbacks update React asynchronously. Wait for the controlled fields
 // before saving, rather than racing the render with a synthetic button click.
 await page.waitForFunction(()=>{
  const fields=[...document.querySelectorAll('[data-location-view="map"] label')];
  const value=label=>fields.find(n=>n.querySelector('span')?.textContent===label)?.querySelector('input')?.value;
  return value('Latitude')==='-32.000000'&&value('Longitude')==='20.000000';
 });
 await click('Save location');
 await page.waitForFunction(()=>document.querySelector('[data-location-view="choice"]')?.textContent.includes('-32, 20'));
 assert.equal(writes.length,6,'Map save creates exactly one additional request');
 assert.equal(writes[5].body.latitude,-32);assert.equal(writes[5].body.longitude,20);assert.equal(writes[5].body.source,'manual');
 await page.click('[aria-label="Close action form"]');canDetails=false;await click('Details');await page.waitForSelector('[data-manage-action=details]');assert.equal(await page.$$eval('[data-manage-action=documents]',n=>n.length),0,'Legacy permission hides Paperwork');await page.click('[data-manage-action=details]');await page.waitForSelector('[data-asset-detail-edit-target=year]');assert.equal(await page.$$eval('[role=tab]',n=>n.length),0,'Legacy year/usage access does not expose paperwork');assert.deepEqual(errors,[]);
 await page.goto('http://127.0.0.1:3043/business/shared-settings-validation',{waitUntil:'networkidle0'});
 await page.setViewport({width:844,height:390});
 const dueField='[data-finance-slide] fieldset input[placeholder="DD/MM/YYYY"]';
 for(sharedSchedule of [false,true]){
   await click('Next payment due');
   await page.waitForSelector(dueField,{visible:true});
   assert.equal(await page.$eval(dueField,input=>input.value),sharedSchedule?'01/02/2027':'01/01/2026');
   await page.click(dueField,{clickCount:3});
   await page.keyboard.press('Backspace');
   await page.type(dueField,'15/02/2027');
   await saveSection();
   assert.deepEqual(paymentWrites.at(-1).answers,{nextPayment:'2027-02-15'});
   assert.deepEqual(paymentWrites.at(-1).expected,{nextPayment:'2026-01-01'});
 }
 await click('Payment frequency');
 const firstDate='input[aria-label="First payment date"]';
 await page.waitForSelector(firstDate,{visible:true});
 assert.equal(await page.$eval(firstDate,input=>input.value),'01/01/2026');
 assert.equal(await page.$('[data-statement-editor]'),null);
 await page.click(firstDate,{clickCount:3});
 await page.keyboard.press('Backspace');
 await page.type(firstDate,'18/01/2026');
 await saveSection();
 assert.deepEqual(scheduleWrites,[{version:'payments-v1',action:{kind:'editSchedule',edits:{due:'2026-01-18'}}}]);
 group=true;
 await click('Next payment due');
 await page.waitForFunction(()=>document.body.innerText.includes('This detail is no longer available to edit.'));
 assert.equal(await page.$('[data-paperwork-save]'),null);
 await click('Exit');
 await click('Linked agreement');
 await page.waitForFunction(()=>document.body.innerText.includes('apply to all linked assets'));
 await click('Exit');
 assert.equal(paymentWrites.length,2);
 console.log('PASS finance schedule and due-date shortcuts, stale details and linked agreement warning');
 await click('Partner balance');
 const statement='[role=dialog]:has([aria-label="Close statement balance"])';
 const balanceField=statement+' input[inputmode="decimal"]';
 const dayField=statement+' input[placeholder="DD/MM/YYYY"]';
 await page.waitForSelector(balanceField,{visible:true});
 assert.doesNotMatch(await page.$eval(statement,el=>el.innerText),/Settlement quote/);
 await assertPulse(page,'shared-balance');
 assert.equal(await page.$eval(statement+' [aria-label="Balance on statement VAT"]',el=>el.getAttribute('aria-checked')),'true');
 await page.type(balanceField,'14375');
 await page.type(dayField,'01/12/2026');
 await click('Save balance');
 await page.waitForSelector(statement,{hidden:true});
 assert.equal(writes.length,7);
 assert.deepEqual(writes[6].body.answers,{financeCurrentOutstandingExVat:'12500',balanceDate:'2026-12-01'});
 assert.deepEqual(writes[6].body.expected,{financeCurrentOutstandingExVat:'',balanceDate:''});
 await click('Partner balance');
 await page.waitForSelector(balanceField,{visible:true});
 assert.equal(await page.$eval(balanceField,el=>el.value),'14 375');
 await setVat(page,'Balance on statement VAT',false);
 assert.equal(await page.$eval(balanceField,el=>el.value),'12 500');
 assert.equal(await page.$eval(dayField,el=>el.value),'01/12/2026');
 await click('Cancel');
 await page.waitForSelector(statement,{hidden:true});
 await click('Manage finance');
 await click('Outstanding balance');
 await page.waitForSelector(balanceField,{visible:true});
 assert.equal(await page.$eval(statement+' [aria-label="Balance on statement VAT"]',el=>el.getAttribute('aria-checked')),'false');
 assert.equal(await page.$eval(balanceField,el=>el.value),'12 500','Editing from an excl. VAT card keeps the same amount and basis');
 await click('Cancel');
 await page.waitForSelector(statement,{hidden:true});
 assert.equal(writes.length,7,'Reviewing the saved statement does not create another write');
 for (const [choice,key,confirmation] of [['Record security release','released',null],['Record settlement','settled','Confirm paid off']]) {
   if (confirmation) {
     await click('Manage finance');
     await click('Finance status');
     const paid='[role="group"][aria-label="Finance status"] button[title="Finance paid off"]';
     await page.waitForSelector(paid,{visible:true});
     await page.click(paid);
     await click('Save status');
     await page.waitForFunction(()=>document.body.innerText.includes('Confirm paid off'));
     await click('Cancel');
     await page.waitForSelector(paid,{visible:true});
     assert.equal(writes.length,8,'Cancelling a status change preserves the active balance');
     await page.reload({waitUntil:'networkidle0'});
     await click('Manage finance');
   }
   await click(choice);
   const when='[data-finance-slide] fieldset input[placeholder="DD/MM/YYYY"]';
   await page.waitForSelector(when+'[data-guidance=pending]',{visible:true});
   assert.equal(await page.$$eval('[data-finance-slide] fieldset input[placeholder="DD/MM/YYYY"]',inputs=>inputs.length),1);
   const before=writes.length;
   if (confirmation) {
     await page.type(when,'02/12/2099');
     await page.click('[data-paperwork-save]');
     await page.waitForFunction(()=>document.body.innerText.includes('Settlement date cannot be in the future.'));
     assert.equal(writes.length,before,'A future date must leave the active balance untouched');
     assert.ok(!await page.evaluate(label=>document.body.innerText.includes(label),confirmation));
     await page.click(when,{clickCount:3});
     await page.keyboard.press('Backspace');
   }
   await page.type(when,'02/12/2026');
   await page.click('[data-paperwork-save]');
   if (confirmation) {
     const button=await page.waitForFunction(label=>[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent===label),{},confirmation);
     assert.equal(writes.length,before,'Settlement requires confirmation before saving');
     await button.asElement().click();
   }
   await page.waitForSelector('[data-paperwork-save]',{hidden:true});
   await page.waitForSelector('[aria-label="Update finance details"]',{hidden:true});
   assert.deepEqual(writes.at(-1).body.answers,{[key]:'2026-12-02'});
   assert.deepEqual(writes.at(-1).body.expected,{[key]:''});
 }
 await page.setViewport({width:1920,height:1080});
 await click('Security');
 const guided='[data-finance-slide] [data-guidance]';
 await page.waitForSelector('template[data-question="securityAmount"] + * input[data-guidance=pending]',{visible:true});
 assert.equal(await page.$$eval(guided,nodes=>nodes.length),1);
 await assertPulse(page,'shared-finance');
 assert.equal(await page.$('[data-question="released"]'),null);
 await saveSection();
 assert.equal(writes.length,9,'Reviewing incomplete security does not write any values');
 await click('Partner insurance');
 const insurerName='[data-finance-slide] fieldset label input';
 await page.waitForSelector('button[aria-label^="Insurance status"]');
 assert.equal(await page.$(insurerName),null);
 await choose('Insurance status','Insured','Save choice');
 await page.click('[data-paperwork-save]:enabled');
 await page.waitForSelector(insurerName,{visible:true});
 assert.deepEqual(policyWrites,[{insuranceStatus:'Insured'}]);
 await fill('Insurer name','Example insurer');
 await saveSection();
 assert.deepEqual(policyWrites.at(-1),{insuranceInsurerName:'Example insurer'});
 await click('Partner insurance');
 await page.waitForSelector(insurerName);
 assert.equal(await page.$eval(insurerName,el=>el.value),'Example insurer');
 await saveSection();
 assert.equal(policyWrites.length,2,'Reopening a saved section does not duplicate the write');
 await click('Partner insurance');
 await page.waitForSelector(insurerName);
 await fill('Insurer name','Changed before closing');
 await page.click('[role=dialog] [data-modal-close]');
 await click('Keep editing');
 assert.equal(await page.$eval(insurerName,el=>el.value),'Changed before closing');
 await page.keyboard.press('Escape');
 await click('Discard changes');
 await page.waitForSelector(insurerName,{hidden:true});
 assert.equal(policyWrites.length,2,'Closing and discarding must never save');
 assert.equal(policy.insuranceInsurerName,'Example insurer');
 Object.assign(policy,{listing:'Individually',cover:'Agricultural motor',coverProfile:'tractor',insurancePolicyNumber:'123',
   insuranceRenewalDate:'2099-01-01',scheduledAmount:'100000',vatBasis:'Including VAT'});
 await click('Partner insurance');
 await page.waitForSelector('[data-question="agriculturalMotorLevel"] + * button[data-guidance=pending]',{visible:true});
 await assertPulse(page,'shared-insurance');
 assert.equal(await page.$$eval(guided,nodes=>nodes.length),1);
 await saveSection();
 assert.equal(policyWrites.length,2);
 // Simulate another editor changing only the VAT basis while this editor changes the amount.
 for (const [open,key,choice] of [['Partner sum insured','scheduledAmount','Keep my edits'],['Partner allocation','assetGroupAmount','Use saved values']]) {
   Object.assign(policy,{listing:key==='scheduledAmount'?'Individually':'Under a group',[key]:'115000',vatBasis:'Including VAT'});
   await click(open);
   const amount='template[data-question="'+key+'"] + * input[inputmode="decimal"]';
   await page.waitForSelector(amount,{visible:true});
   await page.click(amount,{clickCount:3});
   await page.type(amount,'230000');
   policy.vatBasis='Excluding VAT';
   policyWrites.push({vatBasis:policy.vatBasis});
   const before=policyWrites.length;
   await page.click('[data-paperwork-save]:enabled');
   const review='[role="group"][aria-label="Review changes"]';
   await page.waitForSelector(review,{visible:true});
   assert.deepEqual(policyRequests.at(-1).expected,{[key]:'115000',vatBasis:'Including VAT'});
   assert.deepEqual(policyRequests.at(-1).answers,{[key]:'230000',vatBasis:'Including VAT'});
   assert.match(await page.$eval(review,el=>el.textContent),/Saved · R 115 000 excl\. VAT/);
   assert.match(await page.$eval(review,el=>el.textContent),/Yours · R 230 000 incl\. VAT/);
   assert.ok(await page.$eval('[data-paperwork-save]',button=>button.disabled));
   await click(choice);
   await page.waitForSelector(amount,{visible:true});
   await saveSection();
   if(choice==='Keep my edits'){
     assert.deepEqual(policyRequests.at(-1).expected,{[key]:'115000',vatBasis:'Excluding VAT'});
     assert.deepEqual(policyWrites.at(-1),{[key]:'230000',vatBasis:'Including VAT'});
   }else{
     assert.equal(policyWrites.length,before,'Using the saved pair must not send a mixed amount and VAT basis');
     assert.equal(policy[key],'115000');
     assert.equal(policy.vatBasis,'Excluding VAT');
   }
 }
 await click('Owner finance');
 const pledge='button[aria-label^="Pledged as security? —"]';
 const date='fieldset input[placeholder="DD/MM/YYYY"]';
 await page.waitForSelector(pledge,{visible:true});
 assert.equal(await page.$eval(date,input=>input.value),'');
 await choose('Pledged as security?','Yes','Save choice');
 await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent==='Retry pledge save');
 assert.deepEqual(pledgeWrites,[]);
 await choose('Pledged as security?','Yes','Save choice');
 await choose('What is this asset used as security for?','A bank overdraft','Save choice');

 await fill('Security holder','Example bank');
 await fill('Facility reference','OD-12');
 const holderSaved=page.waitForResponse(r=>r.url().includes('/owner-paid/paperwork') && r.request().method()==='PUT' && r.ok());
 await Promise.all([holderSaved,page.click('[data-paperwork-save]:enabled')]);
 await page.waitForSelector(date+':enabled',{visible:true});
 assert.deepEqual(pledgeWrites,[{pledged:'Yes'},{securityPurpose:'An overdraft'},{securityHolder:'Example bank',facility:'OD-12'}]);
 // A pledge choice must leave an outstanding settlement edit in the form.
 await page.type(date,'01/12');
 assert.equal(await page.$eval(date,input=>input.value),'01/12');
 await choose('Pledged as security?','Yes','Save choice');
 await page.waitForSelector(pledge+':enabled',{visible:true});
 assert.equal(await page.$eval(date,input=>input.value),'01/12');
 await page.type(date,'/2026');
 await choose('Pledged as security?','No','Save choice');
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Pledged as security? — No"]:enabled'));
 assert.equal(await page.$eval(date,input=>input.value),'01/12/2026');
 assert.deepEqual(pledgeWrites.at(-1),{pledged:'No'});
 await page.reload({waitUntil:'networkidle0'});
 await click('Owner finance');
 await page.waitForSelector(pledge,{visible:true});
 assert.equal(await page.$eval(pledge,button=>button.textContent.trim()),'No');
 assert.equal(await page.$eval(date,input=>input.value),'');
 assert.deepEqual(errors,[]);
 console.log('PASS paperwork sections, canonical dropdowns, scoped writes, manual/device/map location and legacy permission boundary');
 }finally{if(browser)await browser.close();if(server&&server.exitCode===null){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/business/shared-settings-validation'),{recursive:true,force:true});}}
main().catch(e=>{console.error(e);process.exitCode=1});
