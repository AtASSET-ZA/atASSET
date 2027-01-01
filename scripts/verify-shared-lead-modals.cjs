const checkPhotoRail=require('./assert-shared-photo-rail.cjs');
/* Shared-link/Leads dialog checks with synthetic data; no real writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/DateInput':'module.exports=()=>null;', 'components/AppHeader':'module.exports=()=>null;'};
function cssModule(file){
 const prefix='c'+cssIndex+++'_',map={},sheet=postcss.parse(fs.readFileSync(path.join(root,file),'utf8'));
 sheet.walkRules(rule=>{
  const globals=[];let selector=rule.selector;
  while(selector.includes(':global(')){
   const start=selector.indexOf(':global(');let end=start+8,depth=1;
   for(;depth&&end<selector.length;end++){if(selector[end]==='(')depth++;else if(selector[end]===')')depth--;}
   const token='GLOBALTOKEN'+globals.length;
   globals.push(selector.slice(start+8,end-1));selector=selector.slice(0,start)+token+selector.slice(end);
  }
  selector=selector.replace(/\.([a-zA-Z_][\w-]*)/g,(_,name)=>{map[name]=prefix+name;return '.'+prefix+name;});
  globals.forEach((value,index)=>{selector=selector.replace('GLOBALTOKEN'+index,value);});
  rule.selector=selector;
 });
 sheets.push(sheet.toString());modules[file]='module.exports='+JSON.stringify(map);
}
function add(file){
 if(Object.hasOwn(modules,file))return;
 if(file.endsWith('.css')){cssModule(file);return;}
 if(stubs[file]){modules[file]=stubs[file];return;}
 const filename=['.tsx','.ts','.json',''].map(ext=>path.join(root,file+ext)).find(fs.existsSync);
 if(!filename)throw Error('Missing module '+file);
 if(filename.endsWith('.json')){modules[file]='module.exports='+fs.readFileSync(filename,'utf8');return;}
 modules[file]='';
 const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 modules[file]=code.replace(/require\(["']([^"']+)["']\)/g,(match,name)=>{
  if(!name.startsWith('.'))return match;
  const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),name));add(resolved);
  return 'require('+JSON.stringify(resolved)+')';
 });
}


add('components/AssetConditionPicker');
add('components/leads/LeadActionDialog');
add('components/asset-register/ExternalLeadActions');
add('components/leads/LeadManageDialog');
add('components/business-network/BusinessListingInvite');
add('components/SharedEnquiryLanding');
add('components/asset-register/ShareLinkSettings');
add('app/account/page.module.css');
add('components/asset-register/SharedAssetCards');
add('app/business/join/business-signup');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/image")return "img";if(name==="next/dynamic")return load=>{if(!String(load).includes("documents-client"))return ()=>null;const Component=React.lazy(()=>load().then(value=>({default:value})));return props=>React.createElement(React.Suspense,{fallback:null},React.createElement(Component,props));};if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';


(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});
 try {
 const page=await browser.newPage(); await page.setViewport({width:1440,height:1000});
 page.on('pageerror',error=>{throw error;});
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;background:#dce7e0;font-family:Arial;--modal-backdrop-color:rgba(12,24,35,.42);--modal-backdrop-filter:blur(12px)}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.evaluate(()=>{if(!crypto.randomUUID)crypto.randomUUID=()=> '10000000-0000-4000-8000-000000000002';window.requests=[];window.fetch=async(url,opts)=>{window.requests.push({url,body:opts?.body});if(String(url).endsWith('/details'))return {ok:true,json:async()=>({asset:{id:'10000000-0000-4000-8000-000000000001',title:'John Deere 6155M',serialNumber:'OLD-123',replacementPriceExVat:900000,kind:'tractor'},permissions:{serialNumber:true,replacementPrice:true}})};return {ok:true,json:async()=>({correction:{id:'correction',status:'pending',serialNumberChanged:true,proposedSerialNumber:'NEW-456'}})}}});
 // Both lead layouts must close from the visible outside layer, never from card content.
 for (const ownerLayout of [false,true]) {
  if (!ownerLayout) await page.addScriptTag({content:runtime+'window.fixtureRoot??=ReactDOM.createRoot(document.getElementById("app"));'});
  await page.evaluate(ownerLayout=>{window.outsideCloseCount=0;window.fixtureRoot.render(React.createElement(require('components/leads/LeadManageDialog').default,{title:'Outside click check',description:'Asset',ownerLayout,onClose:()=>window.outsideCloseCount++},React.createElement('button',null,'Inside card')))},ownerLayout);
  await page.waitForSelector('[role="dialog"]');
  await page.click('[role="dialog"] button');assert.equal(await page.evaluate(()=>window.outsideCloseCount),1,'Close button closes');
  await page.click('[role="dialog"] h3');assert.equal(await page.evaluate(()=>window.outsideCloseCount),1,'Card content stays open');
  await page.$eval('[role="dialog"]',node=>node.parentElement.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.equal(await page.evaluate(()=>window.outsideCloseCount),2,'Overlay closes');
  await page.mouse.click(3,3);assert.equal(await page.evaluate(()=>window.outsideCloseCount),3,'Visible outside area closes once');
 }
 const props={token:'a'.repeat(43),assetId:'10000000-0000-4000-8000-000000000001',assetIndex:0,assetTitle:'John Deere 6155M',serialNumber:'OLD-123',replacementPrice:900000,permissions:{serialNumber:true,replacementPrice:true,documents:true,reports:true},access:'active',reports:[{id:'report-1',label:'Asset valuation'}]};
 await page.addScriptTag({content:'window.renderFixture=(props)=>{window.fixtureRoot??=ReactDOM.createRoot(document.getElementById("app"));window.fixtureRoot.render(React.createElement(require("components/leads/LeadManageDialog").default,{title:props.assetTitle,description:"Year Model: 2022 • Usage: 1 300 hours • Condition: Good",onClose:()=>{}},React.createElement(require("components/asset-register/ExternalLeadActions").default,{...props,key:props.access+JSON.stringify(props.permissions)})));};window.renderFixture('+JSON.stringify(props)+');'});
 async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(node=>(text==='Details'?node.querySelector('strong')?.textContent==='Details':node.textContent.includes(text))),{},text);await page.evaluate(text=>{const button=[...document.querySelectorAll('button')].find(node=>(text==='Details'?node.querySelector('strong')?.textContent==='Details':node.textContent.includes(text)));if(!button)throw Error('Missing button '+text);button.click();},text);}
 await page.waitForFunction(()=>document.body.textContent.includes('Update asset details'));
 await click('Update asset details');await click('Details');await page.waitForSelector('input');
 assert.equal(await page.$$eval('[role="dialog"]',nodes=>nodes.length),2);
 await page.screenshot({path:'/tmp/shared-correction-modal.png'});
 await page.keyboard.press('Escape');await click('Exit');await page.waitForFunction(()=>document.querySelectorAll('[role="dialog"]').length===1);
 await click('Update asset details');await click('Details');await page.waitForSelector('input[aria-label="Change replacement price"]');await page.click('input[aria-label="Change replacement price"]');await page.waitForFunction(()=>document.body.textContent.includes('Suggest replacement price'));await page.keyboard.press('Escape');await page.waitForSelector('input[aria-label="Change replacement price"]');await click('Done');await click('Exit');
 await click('Reports');await page.waitForSelector('[data-download-dialog]');assert.equal(await page.$eval('[data-download-option]',a=>a.getAttribute('href')),'/api/asset-share-links/'+props.token+'/reports/report-1');await page.screenshot({path:'/tmp/shared-reports-modal.png'});await page.keyboard.press('Escape');
 await click('Invoices');await page.waitForSelector('input[type=file]');await page.screenshot({path:'/tmp/shared-documents-modal.png'});await page.keyboard.press('Escape');
 await click('Update asset details');await click('Details');await page.waitForSelector('input');await page.$eval('[data-asset-detail-edit-target=serial] input',node=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(node,'NEW-456');node.dispatchEvent(new Event('input',{bubbles:true}));});await click('Save serial number');
 await page.waitForFunction(()=>document.body.textContent.includes('Sent to the owner for approval.'));
 const requests=await page.evaluate(()=>window.requests.filter(r=>r.url.endsWith('/corrections')));assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/asset-share-links/'+props.token+'/corrections');assert.equal(JSON.parse(requests[0].body).assetId,props.assetId);
 await page.evaluate(p=>window.renderFixture({...p,access:'read-only'}),props);await page.waitForFunction(()=>!document.body.textContent.includes('Sent to the owner for approval.'));await click('Update asset details');await page.waitForFunction(()=>document.body.textContent.includes('Verify business'));assert.equal(await page.$$eval('input',nodes=>nodes.length),0);await page.keyboard.press('Escape');
 await page.evaluate(p=>window.renderFixture({...p,permissions:{reports:true,documents:false,serialNumber:false,replacementPrice:false}}),props);await page.waitForFunction(()=>!document.body.textContent.includes('Update asset details'));assert(!await page.evaluate(()=>document.body.textContent.includes('Invoices & quotes')));
 // New links reuse the live Leads tools and save directly.
 await page.evaluate(p=>window.renderFixture({...p,permissions:{history:true,serialNumber:false,replacementPrice:false,updateDetails:true,addPhotos:true,location:true,addMaintenance:true,maintenanceSchedules:true,loggedProblems:true,addCosts:true,suggestValue:true,reports:true}}),props);
 await page.waitForSelector('[data-manage-action="details"]');
 assert.deepEqual(await page.$$eval('[data-manage-actions] > button',nodes=>nodes.map(n=>n.dataset.manageAction)),['details','reports','addPhotos','location','maintenance','loggedProblems','addCosts']);
 assert.notEqual(await page.$eval('[data-manage-action="details"]',n=>getComputedStyle(n).backgroundImage),await page.$eval('[data-manage-action="addCosts"]',n=>getComputedStyle(n).backgroundImage),'Action groups have distinct subtle colours');
 await page.screenshot({path:'/tmp/shared-manage-colours.png'});
 const live={accessId:props.assetId,assetId:props.assetId,assetTitle:props.assetTitle,assetKind:'tractor',currentUsage:100,usageMetric:'hours',maintenanceRecords:[],openMaintenanceRecords:[],completedMaintenanceRecords:[],scheduleProposals:[],loggedProblems:[],permissions:{canCreateMaintenanceSchedules:true,canViewMaintenanceReports:true}};
 await page.evaluate(({p,live})=>{window.fetch=async(url,options)=>{window.requests.push({url,body:options?.body});return{ok:true,json:async()=>options?.method==='POST'?{ok:true,correction:{id:'saved',status:'accepted',serialNumberChanged:true,proposedSerialNumber:'LIVE-SERIAL'}}:{ok:true,asset:{...live,id:live.assetId,title:live.assetTitle,serialNumber:'OLD-123',replacementPriceExVat:900000},assets:[live],permissions:{serialNumber:true,replacementPrice:true}}}};window.renderFixture({...p,permissions:{...p.permissions,directUpdates:true,documents:false,maintenanceReports:true,costOfOwnership:true,maintenanceSchedules:true,loggedProblems:true}});},{p:props,live});
 await page.waitForFunction(()=>document.body.textContent.includes('Maintenance Reports'));
 await click('Update asset details');await click('Details');await page.waitForSelector('input');
 assert(await page.evaluate(()=>document.querySelector('[data-asset-detail-edit-target=serial] input')!==null));
 await page.$eval('[data-asset-detail-edit-target=serial] input',node=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,'LIVE-SERIAL');node.dispatchEvent(new Event('input',{bubbles:true}));});await click('Save serial number');
 await page.waitForFunction(()=>document.body.textContent.includes('Saved to the owner’s asset.'));await page.keyboard.press('Escape');await click('Exit');
 await page.waitForFunction(()=>document.querySelectorAll('[role="dialog"]').length===1);
 assert(!await page.evaluate(()=>document.body.textContent.includes('waiting for owner approval')));
 await click('Maintenance Reports');await page.waitForFunction(()=>document.body.textContent.includes('PDF') && !document.body.textContent.includes('Checking current maintenance'));
 await page.screenshot({path:'/tmp/shared-live-maintenance-report.png'});await page.keyboard.press('Escape');
 await click('Cost of Ownership');await page.waitForFunction(()=>document.body.textContent.includes('PDF'));await page.keyboard.press('Escape');
 await page.click('[data-manage-action=maintenance]');await click('Schedule maintenance');await page.waitForFunction(()=>document.body.textContent.includes('Select maintenance type'));assert(await page.$eval('[role=dialog] h2',node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+5,r.y+5));}),'Schedule must be above Manage');await page.screenshot({path:'/tmp/shared-live-schedule.png'});await page.keyboard.press('Escape');await page.waitForSelector('[data-manage-action=maintenanceSchedules]');await page.keyboard.press('Escape');
 await click('Log problems');await click('Logged problems');await page.waitForFunction(()=>document.body.textContent.includes('No problems logged'));await page.keyboard.press('Escape');
 await page.evaluate(p=>window.renderFixture({...p,permissions:{reports:true,allReports:true,maintenanceReports:true,costOfOwnership:true,serialNumber:false,replacementPrice:false,documents:false}}),props);
 await page.waitForFunction(()=>!document.body.textContent.includes('Update asset details'));await click('Reports');
 await page.waitForFunction(()=>document.body.textContent.includes('Shared reports · latest asset information'));
 for(const label of ['Asset valuation','Maintenance report','Fuel report','Depreciation log','Cost of ownership','Asset map'])assert(await page.evaluate(t=>document.querySelector('[data-download-dialog]').textContent.includes(t),label));
 await click('Asset valuation');await page.waitForSelector('[data-export-formats] [aria-label="Excel workbook"]');
 assert(!await page.evaluate(()=>document.body.textContent.includes('Choose report timeline')));await page.keyboard.press('Escape');
 await page.setViewport({width:1440,height:900});
 await page.addScriptTag({content:'window.fixtureRoot.render(React.createElement(require("components/business-network/BusinessListingInvite").default,{sendLink:true,assetIds:["10000000-0000-4000-8000-000000000001"],reportAssets:[{id:"10000000-0000-4000-8000-000000000001",title:"2023 Toyota Hilux"}]}));'});
 await page.waitForSelector('button[data-tone="insurance"]');
 await page.click('button[data-tone="insurance"]');
 await page.waitForSelector('button[aria-label="View only"]');
 assert.match(await page.$eval('[data-asset-link-dialog]',el=>el.textContent),/2023 Toyota Hilux/);
 await page.click('button[aria-label="View only"]');
 const matrix='[data-share-permissions]';
 await page.waitForSelector('[data-share-permissions="view-only"]');
 assert.equal(await page.$$eval(matrix+' tbody input',nodes=>nodes.length),9);
 assert.equal(await page.$(matrix+' [data-column=update]'),null);
 const checked=column=>page.$$eval(matrix+' tbody [data-column='+column+'] input:checked',nodes=>nodes.map(node=>node.closest('tr').dataset.permission));
 assert.equal((await checked('view')).length,7);
 await page.click('[data-permission="premiums"] input');
 await page.screenshot({path:'/tmp/asset-link-insurance-view.png'});
 await click('Continue');
 await page.waitForSelector('[data-share-documents]',{visible:true}); await click('Continue');
 await page.waitForSelector('[data-link-password-choices]');
 await click('Back');
 await page.waitForSelector('[data-share-documents]',{visible:true}); await click('Back');
 await page.waitForSelector(matrix);
 assert.equal((await checked('view')).includes('premiums'),false,'Back retains the owner’s selection');
 await click('Back');
 await page.waitForSelector('button[aria-label="Allow updating"]');
 await page.click('button[aria-label="Allow updating"]');
 await page.waitForSelector('[data-share-permissions="allow-updating"]');
 assert.equal(await page.$$eval(matrix+' tbody input',nodes=>nodes.length),17);
 assert.deepEqual(await checked('update'),[]);
 await page.click('[data-permission="claims"] [data-column=update] input');
 assert.ok((await checked('view')).includes('claims'),'Updating also grants view access');
 await page.click('[data-permission="claims"] [data-column=view] input');
 assert.deepEqual(await checked('update'),[],'Removing view access removes update access');
 await page.click('[aria-label="Select all update permissions"]');
 assert.equal((await checked('view')).length,8);
 assert.equal((await checked('update')).length,8);
 await page.click('[aria-label="Select all view permissions"]');
 await page.click('[aria-label="Clear all view permissions"]');
 assert.deepEqual(await checked('view'),[]);
 assert.deepEqual(await checked('update'),[]);
 await page.click('[aria-label="Select all view permissions"]');
 await page.click('[data-permission="claims"] [data-column=view] input');
 for(const key of ['policy','insured','premiums','documents']){
  await page.click('[data-permission="'+key+'"] [data-column=update] input');
 }
 await page.screenshot({path:'/tmp/asset-link-insurance-update.png'});
 await page.setViewport({width:390,height:740});
 assert.ok(await page.$eval(matrix,el=>el.scrollWidth<=el.clientWidth+1),'Permission columns fit a phone');
 assert.ok(await page.$eval('[data-access-actions] button:last-child',el=>el.getBoundingClientRect().bottom<=innerHeight),'Continue stays within reach');
 await page.screenshot({path:'/tmp/asset-link-insurance-mobile.png'});
 await page.setViewport({width:1440,height:900});
 await click('Continue');
 await page.waitForSelector('[data-share-documents]',{visible:true}); await click('Continue');
 await page.waitForSelector('[data-link-password-choices]');
 await click('No password');
 await page.waitForSelector('dialog textarea');
 await click('Continue');
 await page.waitForSelector('dialog[open] [data-share-consent]');
 assert.equal(await page.evaluate(()=>window.requests.filter(request=>String(request.url).includes('/api/asset-share-links/leads')).length),0,'No link before consent');
 assert.match(await page.$eval('dialog[open]',el=>el.textContent),/Before you share/);
 await page.screenshot({path:'/tmp/asset-link-access-review.png'});
 // Exercise the fixed Select all row in both modes using the real link editor.
 const master=column=>matrix+' tfoot [data-column='+column+'] input[type=checkbox]';
 const state=column=>page.$eval(master(column),input=>input.indeterminate?'mixed':input.checked?'all':'none');
 for(const audience of ['Insurer','Financier','Accountant','Licence renewal partner','Dealer']){
  await page.evaluate(audience=>window.fixtureRoot.render(React.createElement(require('components/asset-register/ShareLinkSettings').default,{
   key:audience,audience,subject:'Test tractor',token:'a'.repeat(43),initialSelection:{view:['identity'],update:[]},onClose:()=>{},onSaved:()=>{}
  })),audience);
  await page.waitForSelector('button[aria-label="View only"]');
  await page.click('button[aria-label="View only"]');
  await page.waitForSelector(master('view'));
  assert.equal(await page.$(master('update')),null);
  assert.equal(await state('view'),'mixed');
  const keys=await page.$$eval(matrix+' tbody tr',rows=>rows.map(row=>row.dataset.permission));
  await page.focus(master('view'));
  await page.keyboard.press('Space');
  assert.equal(await state('view'),'all');
  assert.deepEqual(await checked('view'),keys);
  await page.click(master('view'));
  assert.equal(await state('view'),'none');
  assert.deepEqual(await checked('view'),[]);
  await click('Back');
  await page.waitForSelector('button[aria-label="Allow updating"]');
  await page.click('button[aria-label="Allow updating"]');
  await page.waitForSelector(master('update'));
  assert.equal(await state('update'),'none');
  await page.click(matrix+' tbody [data-column=update] input');
  assert.equal(await state('update'),'mixed');
  await page.click(master('update'));
  const editable=keys.filter(key=>key!=='collateral' && key!=='valuation');
  assert.equal(await state('update'),'all',audience+' counts only editable rows');
  assert.deepEqual(await checked('update'),editable);
  assert.deepEqual(await checked('view'),editable);
  if(audience==='Financier')assert.equal(await state('view'),'mixed','Insurance and licence status stays view-only');
  await page.click(master('update'));
  assert.equal(await state('update'),'none');
  assert.deepEqual(await checked('update'),[]);
  assert.deepEqual(await checked('view'),editable,'Clearing updates preserves view access');
 }
 // Exercise the two current access modes and explicit password choices.
 await page.evaluate(()=>{
  window.previousFetch=window.fetch;
  window.fetch=async(url,options)=>{
   const body=JSON.parse(options.body);
   if(url==='/api/asset-share-links/licence-documents') return Response.json({documents:[
     {id:'policy-file',assetId:'tractor',assetTitle:'Tractor',title:'Current schedule',documentType:'finance-statement',category:'finance'}
   ]});
   window.savedLink={url,method:options.method,body};
   return Response.json({permissions:{suggestValue:body.assetLinkAccess==='allow-updating'},protected:body.password!==''});
  };
  window.renderLinkSettings=key=>window.fixtureRoot.render(React.createElement(require('components/asset-register/ShareLinkSettings').default,{
    key,token:'a'.repeat(43),audience:'Insurer',assetIds:['tractor'],
    legacyAccess:key.startsWith('legacy') ? 'allow-updating' : undefined,initialDocuments:[key==='legacy' ? 'old-file' : 'policy-file'],
    initialSelection:{view:['policy','insured','documents',...(key==='legacyClaims'?['claims']:[])],update:['policy']},subject:'2022 New Holland TT4.90 4WD Openstation',initialProtected:true,
    onClose:()=>{},onSaved:(permissions,protectedLink)=>{window.savedPermissions={...permissions,protectedLink};}
  }));
 });
 for (const [access,label,password] of [['allow-updating','Allow updating','Keep current password'],['view-only','View only','Remove password']]) {
  await page.evaluate(key=>{window.savedPermissions=null;window.renderLinkSettings(key);},access);
  const button='button[aria-label="'+label+'"]';
  await page.waitForSelector(button);
  await page.click(button);
  await page.waitForSelector(matrix);
  assert.deepEqual(await checked('view'),['policy','insured','documents']);
  const selectedFile='[data-share-documents] input[type=checkbox]';
  await click('Continue');
  await page.waitForSelector('[data-share-documents] [data-category=finance]');
  await page.click('[data-share-documents] [data-category=finance]');
  await page.waitForSelector(selectedFile);
  assert.ok(await page.$eval(selectedFile,input=>input.checked),'Existing files stay selected');
  await page.click('[data-access-actions] button:first-of-type');
  await page.waitForSelector(matrix);
  const documentsView='[data-permission="documents"] [data-column=view] input';
  await page.$eval(documentsView,node=>node.scrollIntoView({block:'center',behavior:'instant'}));
  await page.click(documentsView);
  assert.equal(await page.$eval(documentsView,node=>node.checked),false,'Document permission is off');
  if(access==='allow-updating'){
   await page.click(documentsView);
   await click('Continue');
   await page.waitForSelector('[data-share-documents] [data-category=finance]');
   await page.click('[data-share-documents] [data-category=finance]');
   await page.waitForSelector(selectedFile);
   assert.equal(await page.$eval(selectedFile,input=>input.checked),false,'Removing access clears file selections');
   await page.click(selectedFile);
  }
  await click('Continue');
  await page.waitForSelector('[data-link-password-choices]');
  await page.setViewport({width:1440,height:650});
  const box=await page.$eval('[data-asset-link-dialog]',el=>el.getBoundingClientRect().toJSON());
  assert(box.top>=-1 && box.bottom<=651,'Link settings fit a short desktop');
  assert(await page.$eval('[data-access-actions] button:last-child',el=>el.disabled),'Require a password choice before saving');
  await click(password);
  await click('Save changes');
  await page.waitForFunction(()=>window.savedPermissions);
  const [request,result]=await page.evaluate(()=>[window.savedLink,window.savedPermissions]);
  const keep=password==='Keep current password';
  assert.deepEqual(request,{url:'/api/asset-share-links/history',method:'PATCH',body:{
   token:'a'.repeat(43),assetLinkAccess:access,linkedDocuments:true,documentIds:keep?['policy-file']:[],
   permissionSelection:{view:keep?['policy','insured','documents']:['policy','insured'],update:keep?['policy']:[]},
   ...(keep?{}:{password:''})
  }});
  assert.deepEqual(result,{suggestValue:access==='allow-updating',protectedLink:keep});
 }
 // A password-only change keeps legacy access even if a previously shared file has since disappeared.
 await page.evaluate(()=>{window.savedPermissions=null;window.renderLinkSettings('legacy');});
 await page.waitForSelector('button[aria-label="Allow updating"]');
 await page.click('button[aria-label="Allow updating"]');
 await page.waitForSelector(matrix);
 await click('Continue');
 await page.waitForSelector('[data-share-documents] input');
 assert.match(await page.$eval('[data-share-documents]',el=>el.textContent),/previously selected file is unavailable/);
 await click('Continue');
 await click('Remove password');
 await click('Save changes');
 await page.waitForFunction(()=>window.savedPermissions);
 assert.deepEqual(await page.evaluate(()=>window.savedLink.body),{token:'a'.repeat(43),assetLinkAccess:'allow-updating',preserveAccess:true,password:''});
 await page.setViewport({width:1440,height:900});
 // Explicitly choosing zero claim files must replace the legacy all-files grant.
 await page.evaluate(()=>{window.savedPermissions=null;window.renderLinkSettings('legacyClaims');});
 await page.waitForSelector('button[aria-label="Allow updating"]');
 await page.click('button[aria-label="Allow updating"]');
 await page.waitForSelector(matrix);
 await click('Continue');
 await page.waitForSelector('[data-share-documents] input');
 await click('Choose individual attachments');
 await click('Continue');
 await click('Keep current password');
 await click('Save changes');
 await page.waitForFunction(()=>window.savedPermissions);
 assert.deepEqual(await page.evaluate(()=>window.savedLink.body.claimFileIds),[]);
 await page.evaluate(()=>{window.fetch=window.previousFetch;});
 // Owner map uses the same editor, with its real owner wrapper classes.
 await page.evaluate(()=>{
  const s=require('app/asset-register/page.module.css'),a=require('app/account/page.module.css');
  window.renderOwnerLocation=(location)=>window.fixtureRoot.render(React.createElement('div',{className:s.modalOverlay},React.createElement('section',{role:'dialog',className:[s.modalCard,s.assetSettingsModal,s.managementAccountModal,s.assetSettingsSubModal,s.assetSettingsLocationModal,s.assetSettingsMapEntryModal,a.modalTheme].join(' ')},React.createElement('header',{className:s.modalHeader+' '+s.assetSettingsHeader},React.createElement('div',{className:s.modalHeaderText},React.createElement('h3',null,'Map asset'),React.createElement('p',null,'2022 Test tractor')),React.createElement('button',{className:a.modalCloseButton+' '+a.passwordModalCloseButton,'aria-label':'Close map asset'},'×')),React.createElement('div',{className:s.modalScrollBody+' '+s.assetSettingsBody},React.createElement(require('components/AssetLocationEditor').default,{key:JSON.stringify(location),location,viewMapHref:'/asset-map?assetId=test',onSave:async value=>{window.ownerLocationSaved=value;}})))));
  window.renderOwnerLocation({latitude:null,longitude:null,locationText:''});
 });
 await page.waitForFunction(()=>document.querySelector('[role="dialog"]')?.textContent.includes('No location saved yet.'));
 const ownerMap=await page.$eval('[role="dialog"]',n=>{const buttons=[...n.querySelectorAll('button')].filter(b=>!b.getAttribute('aria-label')),r=n.getBoundingClientRect();return {width:r.width,scroll:n.scrollHeight>n.clientHeight+1,tops:buttons.map(b=>b.getBoundingClientRect().top)};});
 assert.equal(Math.round(ownerMap.width),1152);assert.equal(ownerMap.scroll,false);assert(ownerMap.tops.every(top=>Math.abs(top-ownerMap.tops[0])<1),'Owner location choices share one row');
 await page.screenshot({path:'/tmp/owner-location-choices.png'});
 await click('Enter coordinates');await page.waitForSelector('input[placeholder$="-33.924869"]');
 await page.type('input[placeholder$="-33.924869"]','-34');await page.type('input[placeholder$="18.424055"]','22');await click('Save location');await page.waitForFunction(()=>window.ownerLocationSaved?.latitude===-34);
 await page.waitForSelector('a[href="/asset-map?assetId=test"]');
 assert.equal(await page.$eval('a[href="/asset-map?assetId=test"]',n=>n.textContent),'View on asset map');
 await page.evaluate(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{share:{createdAt:'2026-10-04',assets:[{assetId:'10000000-0000-4000-8000-000000000001',title:'Test tractor',yearModel:2022,usage:'1 300 hours',condition:'Good',serialNumber:'SERIAL-1',photoUrls:[],valueExVat:200000,replacementPriceExVat:400000}]}})));
 await page.waitForSelector('[data-shared-register-card]');await page.click('[aria-label="Manage Test tractor"]');
 assert.equal(await page.$eval('[aria-label="Close lead management"]',n=>n.closest('[role="dialog"]').querySelector('header p').textContent),'Year Model: 2022 • Usage: 1 300 hours • Condition: Good');
 await page.evaluate(()=>window.fixtureRoot.render(React.createElement(require('components/SharedEnquiryLanding').default,{returnTo:'/asset-share/'+ 'a'.repeat(43)+'?open=1',access:'verify-email',prompt:true,summary:{senderName:'Example farm',assetCount:1}})));
 await page.waitForFunction(()=>document.querySelector('dialog[open]')?.textContent.includes('Verify your email'));
 const gate=await page.$eval('dialog[open]',node=>({scroll:node.scrollHeight,height:node.clientHeight,width:node.getBoundingClientRect().width,heading:node.querySelector('h2').getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(node.querySelector('h2')).lineHeight)}));
 assert(gate.scroll<=gate.height+1);assert(gate.width>=700);assert(gate.heading<=gate.lineHeight+1,'Heading fits on one line');
 await click('Resend verification email');await page.waitForFunction(()=>document.body.textContent.includes('Verification email sent'));
 assert(await page.evaluate(()=>window.requests.some(request=>request.url==='/api/shared-account/verification')));
 await page.screenshot({path:'/tmp/shared-email-verification.png'});
 await page.evaluate(()=>window.fixtureRoot.render(React.createElement(require('components/SharedEnquiryLanding').default,{returnTo:'/asset-share/'+ 'a'.repeat(43)+'?open=1',access:'sign-in',prompt:true,summary:{senderName:'Example farm',assetCount:1}})));
 await page.waitForFunction(()=>document.querySelector('dialog[open]')?.textContent.includes('Oops, we need you to sign in'));
 const signInGate=await page.$eval('dialog[open]',node=>({width:node.getBoundingClientRect().width,scroll:node.scrollHeight>node.clientHeight+1}));
 assert(signInGate.width>=1000,'Sign-in dialog has the wider layout');assert.equal(signInGate.scroll,false);
 await page.screenshot({path:'/tmp/shared-sign-in.png'});
 await page.evaluate(()=>{
   const previousFetch=window.fetch;
   window.fetch=async(url,options)=>url==='/api/billing/plans'
     ? {ok:true,json:async()=>({plans:[],terms:{version:7,monthly_credits:500,trial_days:30}})}
     : previousFetch(url,options);
   window.fixtureRoot.render(React.createElement(require('app/business/join/business-signup').default,{
     returnTo:'/asset-share/'+'a'.repeat(43)+'?open=1',initialBusinessType:'insurance-services'
   }));
 });
 await page.waitForSelector('[data-invite-signup] button[type="submit"]:enabled');
 assert.equal(await page.$eval('#business-heading',node=>node.textContent),'Your business');
 assert.equal(await page.$eval('[data-business-signup-summary] h2',node=>node.textContent),'Free Business');
 assert.equal(await page.$('input[name=password]'),null);
 for(const [name,value] of Object.entries({businessName:'Example Workshop',name:'Example User',phone:'0123456789'})){
   await page.type('input[name='+name+']',value);
 }
 await page.click('[data-invite-signup] button[type="submit"]');
 await page.waitForSelector('input[name=password]');
 assert.equal(await page.$eval('#business-heading',node=>node.textContent),'Create your account');
 assert.equal(await page.$('input[name=billingAccepted],input[name=billingAddress]'),null);
 await page.screenshot({path:'/tmp/shared-account-signup.png'});
 await page.evaluate(()=>{
   function Fixture(){const [value,setValue]=React.useState('good');return React.createElement(require('components/leads/LeadActionDialog').default,{title:'Update asset',assetTitle:'2023 Toyota Hilux',onClose:()=>{window.dropdownDialogClosed=true;}},React.createElement(require('components/AssetConditionPicker').default,{value,onChange:setValue}));}
   window.fixtureRoot.render(React.createElement(Fixture));
 });
 await page.waitForSelector('[aria-label="Condition"][aria-haspopup="listbox"]');
 await page.click('[aria-label="Condition"][aria-haspopup="listbox"]');
 await page.waitForSelector('[role="listbox"]');
 assert.equal(await page.$$eval('select',nodes=>nodes.length),0,'Condition uses a styled picker');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert(await page.$eval('[aria-label="Condition"][aria-haspopup="listbox"]',node=>node.textContent.includes('Fair')));
 await page.click('[aria-label="Condition"][aria-haspopup="listbox"]');await page.waitForSelector('[role="listbox"]');await page.keyboard.press('Escape');
 assert(!await page.evaluate(()=>window.dropdownDialogClosed),'Escape closes only the condition list');
 await page.evaluate(()=>{
  window.problemItems=[];window.problemWrites=[];
  window.fetch=async(url,options)=>{
    if(options?.method==='POST'){
      const body=JSON.parse(options.body);window.problemWrites.push(body);
      if(body.action==='log')window.problemItems=[{id:'10000000-0000-4000-8000-000000000003',assetRegisterItemId:'asset',note:body.note,summary:'Hydraulic leak',operatorName:'Dealer',createdAtIso:'2026-10-03T10:00:00Z',notedAtIso:null}];
      else window.problemItems=window.problemItems.map(item=>({...item,notedAtIso:'2026-10-03T11:00:00Z'}));
    }
    return {ok:true,json:async()=>({items:window.problemItems})};
  };
  window.fixtureRoot.render(React.createElement(require('components/leads/SharedProblems').default,{endpoint:'/api/test/problems',assetTitle:'2023 Toyota Hilux',canWrite:true,onClose:()=>{}}));
 });
 await click('Log a problem');await page.waitForSelector('textarea');await page.type('textarea','Hydraulic leak');await click('Save problem');
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Mark resolved'));
 await click('Mark resolved');await page.waitForFunction(()=>document.body.textContent.includes('Has this problem been fixed?'));
 assert.equal(await page.evaluate(()=>window.problemWrites.length),1,'Opening confirmation does not resolve');
 await click('Cancel');await click('Mark resolved');await click('Mark resolved');
 await page.waitForFunction(()=>window.problemWrites.length===2);
 assert(await page.evaluate(()=>window.problemWrites[1].confirmed===true));
 await page.screenshot({path:'/tmp/shared-problems-resolved.png'});
 // A closed lead only shows the problem tint. Opening reveals the owner-style notice.
 await page.evaluate(()=>{
  window.problemItems=[{id:'10000000-0000-4000-8000-000000000004',note:'Rear light is not working.',summary:'Issue reported',operatorName:'George',createdAtIso:'2026-10-03T10:00:00Z',notedAtIso:null}];
  const s=require('app/leads/page.module.css');
  function ProblemLeadFixture(){
   const [open,setOpen]=React.useState(false);
   return React.createElement('main',{className:s.leadsPage},React.createElement('article',{className:s.leadThread,'data-test-problem-lead':true},React.createElement('h3',null,'2023 Toyota Hilux'),React.createElement('button',{onClick:()=>setOpen(!open)},open?'Close lead':'Open lead'),React.createElement(require('components/leads/SharedProblems').default,{endpoint:'/api/test/problems',assetTitle:'2023 Toyota Hilux',notesOnly:true,detailsVisible:open})));
  }
  window.fixtureRoot.render(React.createElement(ProblemLeadFixture));
 });
 await page.waitForSelector('[data-open-problems]');
 assert.equal(await page.evaluate(()=>document.body.textContent.includes('Rear light is not working.')),false,'Closed lead hides problem details');
 assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Mark resolved')),false);
 const problemTint=await page.$eval('[data-test-problem-lead]',el=>getComputedStyle(el).backgroundImage);
 await click('Open lead');
 await page.waitForFunction(()=>document.body.textContent.includes('Open problems · 1'));
 assert(await page.evaluate(()=>document.body.textContent.includes('By George')));
 await page.screenshot({path:'/tmp/lead-problem-open.png'});
 await click('Mark resolved'); await page.waitForSelector('[role=dialog] textarea');
 await page.$$eval('[role=dialog] button',buttons=>buttons.find(button=>button.textContent.trim()==='Mark resolved').click());
 await page.waitForFunction(()=>!document.querySelector('[data-open-problems]'));
 assert.notEqual(await page.$eval('[data-test-problem-lead]',el=>getComputedStyle(el).backgroundImage),problemTint,'Resolving the last problem clears the red tint');
 // The normal update action starts with owner-style section cards; shortcuts bypass it.
 await page.evaluate(()=>{
  window.editorWrites=[];window.fetch=async(url,options)=>{if(options?.method==='POST')window.editorWrites.push(JSON.parse(options.body));return ({ok:true,json:async()=>String(url).endsWith('/documents')?{documents:[]}:({asset:{id:'asset',title:'2022 Test tractor',yearModel:2022,usageReading:1300,usageMetric:'hours',condition:'good'},permissions:{updateDetails:true,title:true,brand:true,model:true,note:true,serialNumber:true,replacementPrice:true,yearModel:true,usage:true,condition:true,addPhotos:true,addDocuments:true}})});};
  window.fixtureRoot.render(React.createElement(require('components/leads/SharedAssetWorkDialog').default,{endpoint:'/api/test',action:'details',assetTitle:'2022 Test tractor',onClose:()=>{}}));
 });
 await page.waitForSelector('[data-manage-action=details]');
 assert.deepEqual(await page.$$eval('[data-manage-actions] button strong',els=>els.map(el=>el.textContent)),['Details','Paperwork','Documents']);
 const menuRows=await page.$$eval('[data-manage-actions] > button',els=>els.map(el=>el.offsetTop));
 assert.equal(menuRows[0],menuRows[1]);
 assert.ok(menuRows[2]>menuRows[1],'Documents starts the second row');
 await page.screenshot({path:'/tmp/shared-update-menu.png'});
 await page.click('[data-manage-action=details]');await page.waitForSelector('[data-asset-detail-edit-target=year] input');
 const tops=await page.$$eval('[data-asset-detail-edit-target=year],[data-asset-detail-edit-target=usage],[data-asset-detail-edit-target=condition]',els=>els.map(el=>Math.round(el.getBoundingClientRect().top)));
 assert.equal(new Set(tops).size,1,'Year, usage and condition share the owner-style row');
 await page.screenshot({path:'/tmp/shared-update-details.png'});
 await page.$eval('input[maxlength="240"]',node=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,'Updated shared tractor');node.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.waitForFunction(()=>window.editorWrites?.some(write=>write.patch?.title==='Updated shared tractor'));
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Done'&&!b.disabled));
 assert.equal(await page.$eval('[role=dialog] h3',n=>n.textContent),'Updated shared tractor');

 await click('Done');await page.click('[data-manage-action=addPhotos]');await page.waitForSelector('input[type=file]',{visible:false});
 await page.screenshot({path:'/tmp/shared-owner-documents.png'});
 assert(await page.evaluate(()=>document.body.textContent.includes('no invoices')));
 await click('Add documents');await page.waitForSelector("#linked-asset-heading");await click("Next");await page.waitForSelector('[data-document-types] button');
 assert.match(await page.$eval('[data-document-types]',node=>node.innerText),/Insurance/i);
 await page.type('[aria-labelledby="document-type-title"] input[type="search"]','invoice');
 await page.waitForFunction(()=>document.querySelector('[data-document-types] button[title], [data-document-types] + [role=status]'));
 assert.equal(await page.$('[data-document-types] [title="Invoice / proof of purchase"]'),null);
 assert.equal(await page.$('[data-document-types] [title="Sales invoice"]'),null);
 await page.screenshot({path:'/tmp/shared-owner-document-upload.png'});
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 // Fact shortcuts keep all nine facts visible while enforcing edit permissions.
 await page.evaluate(()=>{
  window.fetch=async(url)=>({ok:true,json:async()=>String(url).endsWith('/paperwork')?{kind:'tractor',draft:{financeStatus:'no',insuranceStatus:'no',licenseStatus:'no'}}:String(url).endsWith('/location')?{location:{latitude:null,longitude:null,locationText:''}}:{asset:{id:'asset',title:'Test tractor',kind:'tractor',serialNumber:'ABC123',usage:'1 300 hours',replacementPriceExVat:475000,yearModel:2022,usageReading:1300,usageMetric:'hours',condition:'good'},permissions:{updateDetails:true,serialNumber:true,replacementPrice:true,yearModel:true,usage:true,condition:true}}});
  window.renderFacts=(permissions)=>window.fixtureRoot.render(React.createElement(require('components/leads/SharedAssetFacts').default,{assetTitle:'Test tractor',serial:'ABC123',year:2022,usage:'1 300 hours',condition:'Good',replacementPrice:475000,statuses:{finance:'No',insurance:'Yes',license:'Yes',location:'No'},permissions,endpoint:'/api/asset-leads/test',sourceId:'test'}));
  window.renderFacts({});
 });
 await page.waitForFunction(()=>document.body.textContent.includes('ABC123')&&document.body.textContent.includes('Mapped'));
 assert.equal(await page.$$eval('button[aria-label^="Edit "]',els=>els.length),0,'No permission means plain facts, not edit buttons');
 for(const label of ['Serial','Year','Usage','Condition','Replacement price','Financed','Insured','Licensed','Mapped'])assert(await page.evaluate(label=>document.body.textContent.includes(label),label));
 await page.evaluate(()=>window.renderFacts({serial:true,year:true,usage:true,condition:true,replacement:true,finance:true,insurance:true,license:true,location:true}));
 await page.waitForFunction(()=>document.querySelectorAll('button[aria-label^="Edit "]').length===9);
 await page.screenshot({path:'/tmp/shared-fact-shortcuts.png'});
 for(const field of ['year','usage','condition','serial']){
  await page.click(`button[aria-label="Edit ${field} for Test tractor"]`);
  await page.waitForFunction(field=>document.activeElement?.closest(`[data-asset-detail-edit-target="${field}"]`),{},field);
  assert.ok(await page.evaluate(()=>document.activeElement.matches('[data-register-pulse]') &&
    document.querySelectorAll('[data-register-pulse]').length===1),field+' shortcut pulses only its focused editor');
  await page.keyboard.press('Tab');
  assert.equal(await page.$('[data-register-pulse]'),null,'Keyboard input ends the shortcut pulse');
  await page.keyboard.press('Escape');await click('Exit');
 }
 for(const [label,heading] of [['replacement price','Replacement price'],['mapped','Asset location']]){
  await page.click(`button[aria-label="Edit ${label} for Test tractor"]`);
  await page.waitForFunction(heading=>Array.from(document.querySelectorAll('[role=dialog]')).some(dialog=>dialog.getClientRects().length && dialog.textContent.includes(heading)),{},heading);
  await page.waitForFunction(()=>document.activeElement?.closest('[data-register-pulse]'));
  await page.keyboard.press('Escape');
 }
 for(const [label,section] of [['financed','finance'],['insured','insurance'],['licensed','license']]){
  await page.click(`button[aria-label="Edit ${label} for Test tractor"]`);
  await page.waitForSelector('[data-paperwork-save]:enabled');
  assert.equal(await page.$('[data-paperwork-overview-back]'),null);
  assert(await page.evaluate(()=>document.querySelector('[role=dialog]')?.textContent.includes('Paperwork')));
  await page.keyboard.press('Escape');await click('Exit');
 }
 for (const [access,permissions,expected] of [['read-only',{},0],['active',{usage:true},1],['owner',{},9]]) {
  await page.evaluate(({access,permissions})=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{key:access,share:{includesPhotos:true,createdAt:'2026-10-04',assets:[{assetId:'10000000-0000-4000-8000-000000000001',title:'2022 Test tractor',yearModel:2022,usage:'1 300 hours',condition:'Good',serialNumber:'ABC123',photoUrls:['/photo-a','/photo-b'],valueExVat:327133,replacementPriceExVat:475000,financeStatus:'no',insuranceStatus:'yes',licenseStatus:'unknown',mapped:false}]},enquiry:{token:'a'.repeat(43),access,permissions,reports:[]}})),{access,permissions});
  await click('View details');
  await page.waitForFunction(()=>document.body.textContent.includes('Mapped'));
  await checkPhotoRail(page,access+' shared asset');
  assert.equal(await page.$$eval('button[aria-label^="Edit "]',els=>els.length),expected,`${access} card respects field permissions`);
  await page.click('button[aria-label="Include VAT in card value"][aria-pressed="false"]');
  await page.waitForFunction(()=>document.body.textContent.replace(/\s/g,' ').includes('376 203')&&document.body.textContent.replace(/\s/g,' ').includes('546 250'));
  assert.equal(await page.$$eval('button[aria-label^="Edit "]',els=>els.length),expected,'VAT display does not change permissions');
  await page.click('button[aria-label="Include VAT in card value"][aria-pressed="true"]');
  if(access==='owner'){await page.addStyleTag({content:'*{animation:none!important;transition:none!important}button,input{font-family:inherit}'});await page.screenshot({path:'/tmp/shared-card-shortcuts.png'});}
 }
 // Dealer cards prioritise service work and keep the ordinary asset view available.
 for(const width of [1440,390,768]){
  await page.setViewport({width,height:860});
  await page.evaluate(width=>{
   const token='d'.repeat(43),assetId='10000000-0000-4000-8000-000000000001';
   const viewing=width===768;
   const completedMaintenanceRecords=[{id:'a',title:'Next service',completedUsage:2600,completedAtIso:'2026-11-02'}];
   window.fetch=async()=>({ok:true,json:async()=>({ok:true,documents:[],items:[],assets:[{accessId:assetId,assetTitle:'John Deere',permissions:{canViewMaintenanceReports:true},
    completedMaintenanceRecords,maintenanceRecords:completedMaintenanceRecords,loggedProblems:[],usageMetric:'hours'}]})});
   const permissions={reports:true,allReports:true,maintenanceReports:true,loggedProblems:true,addMaintenance:true,addDocuments:true,updateDetails:true,addPhotos:true,location:true,addCosts:true,documents:true,suggestValue:true,marketPrice:true,replacementPrice:true};
   window.renderDealer=(service)=>ReactDOM.flushSync(()=>window.fixtureRoot.render(React.createElement(require('components/asset-register/SharedAssetCards').default,{
    key:'dealer'+width,shareToken:token,roleAccess:{readOnly:viewing,audience:'Dealer',actions:['upload'],showFiles:true,canDownload:true},senderName:'Vasbyt Pty Ltd',
    enquiry:{token,permissions,access:viewing?'read-only':'active',reports:[]},
    dealerDetails:{[assetId]:[['Category','Tractors'],['Last completed service','02 Nov 2026 · 2 600 machine hours'],...service,['Maintenance due',1],['Unresolved problems',2],['Location','George']]},
    share:{senderName:'Vasbyt Pty Ltd',includesPhotos:true,createdAt:'2026-12-14',assets:[{assetId,selectedMethod:'aim4price',title:'2022 John Deere 6135B',yearModel:2022,usage:'2 802 hours',condition:'Good',serialNumber:'123',photoUrls:['/photo-a','/photo-b'],valueExVat:831600,replacementPriceExVat:1400000,financeStatus:'yes',insuranceStatus:'yes',licenseStatus:'yes',mapped:true}]}
   })));
   window.renderDealer([]);
  },width);
  const service='article header strong[data-tone]';
  assert.doesNotMatch(await page.$eval('article',e=>e.innerText),/Until next service|Next service|831\s?600/);
  for(const [message,status,tone,label] of [
    ['Estimated · Next service in 900 km','Upcoming','success','900 km Estimated · Until next service'],
    ['Service overdue by 1 day','Overdue','danger','1 day Service overdue by'],
    ['Service due now','Due','danger','Due now Next service'],
    ['Next service in 48 machine hours','Due soon','warning','48 machine hours Until next service'],
  ]) {
    await page.evaluate((message,status)=>window.renderDealer([['Next service','2 850 machine hours'],['Service reminder',message],['Service status',status]]),message,status);
    assert.equal(await page.$eval(service,e=>e.querySelector('[data-detail-icon]').dataset.detailIcon),message.includes('day')?'clock':'usage');
    assert.deepEqual(await page.$eval(service,e=>[e.dataset.tone,e.parentElement.innerText.replace(/\s+/g,' ')]),[tone,label]);
  }
  assert.equal(await page.$eval(service, e=>e.parentElement.title),'Next service at 2 850 machine hours\nCurrent reading: 2 802 hours');
  const foldedDealer=await page.$eval('article',e=>e.innerText);
  assert.match(foldedDealer,/48 machine hours\s+Until next service/);
  assert.match(foldedDealer,/Owner\s+Vasbyt Pty Ltd/);
  assert.match(foldedDealer,/2 open problems/);
  assert.match(foldedDealer,/1 maintenance alert\b/);
  assert.doesNotMatch(foldedDealer,/831\s?600|Next service in/);
  await page.screenshot({path:'/tmp/folded-'+width+'.png',fullPage:true});
  await click('View details');await page.waitForSelector('[data-dealer-facts]');
  await checkPhotoRail(page,'Dealer');
  await page.$eval('[data-dealer-facts]',e=>e.scrollIntoView({block:'start'})); await new Promise(r=>setTimeout(r,350));
  await page.screenshot({path:'/tmp/dealer-'+width+'.png',fullPage:true});
  assert.match(await page.$eval('article',e=>e.innerText),/02 Nov 2026/);
  assert.equal(await page.$eval('[data-dealer-facts]',el=>el.scrollWidth<=el.clientWidth+1),true);
  await click('Service history');
  await page.waitForSelector('[aria-label="Completed maintenance"]');
  assert.match(await page.$eval('[aria-label="Completed maintenance"]',el=>el.textContent),/Service · 2\s600 machine hours/);
  await page.click('[aria-label="Close maintenance report"]');
  if(width===1440) await page.click('[data-tooltip="Hide photos"]');
  const changeView=async label=>{
    const selector='[role=group][aria-label^="Views for "] button[aria-pressed=false]';
    assert.equal(await page.$eval(selector,e=>e.textContent),label);
    await page.click(selector);
  };
  await changeView('Asset view');await page.waitForFunction(()=>!document.querySelector('[data-dealer-facts]'));
  if(width===1440) {
   await page.waitForSelector('[data-tooltip="Show photos"]',{visible:true});
   await page.click('[data-tooltip="Show photos"]');
  }
  assert.match(await page.$eval('article',e=>e.textContent),/Financed/);
  await changeView('Dealer view');await page.waitForSelector('[data-dealer-facts]');
  await click('Manage');await page.waitForSelector('[data-manage-actions]');
  if(width===768){
   assert.deepEqual(await page.$$eval('[data-manage-actions] [data-manage-action]',els=>els.map(e=>e.dataset.manageAction)),['maintenance','loggedProblems','addDocuments','reports']);
   await page.click('[data-manage-action="maintenance"]');
   await page.waitForSelector('[data-manage-action="scheduledWork"]');
   assert.equal(await page.$('[data-manage-action="addMaintenance"],[data-manage-action="maintenanceSchedules"]'),null,
     'Read-only maintenance reports allow viewing scheduled work without recording or scheduling services');
   continue;
  }
  assert.deepEqual(await page.$$eval('[data-manage-actions] [data-manage-action]',els=>els.map(e=>e.dataset.manageAction)),['details','maintenance','loggedProblems','addPhotos','location','addDocuments','addCosts','documents','reports','suggestValue']);
  await click('Update values');await page.waitForSelector('[data-manage-action="marketPrice"]');
 }
 console.log('PASS: shared dialogs, correction endpoint/stable asset ID, Escape return, report link, documents, verification gate and hidden permissions');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

