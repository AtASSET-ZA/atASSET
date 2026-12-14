/* Browser checks for expanded asset detail styles and market-price actions. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/AppHeader':'module.exports=()=>null;'};
// The layout fixture exercises the real share rows and summary dialog. Editor
// bodies and uploads belong to their respective workflow tests.
for (const file of ['SharedAssetValueDialog','SharedAssetWorkDialog','SharedAssetLocationDialog','SharedMarketPriceEditor']) {
 stubs['components/leads/'+file]='module.exports=()=>null;';
}
stubs['app/documents/documents-client']='module.exports={};';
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


add('components/asset-register/AssetPhotoPanel');
add('components/asset-register/AssetMarketDetail');
add('components/leads/SharedAssetFacts');
add('components/asset-register/AssetDetailIcon');
add('app/asset-register/page.module.css');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';



(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'],headless:true,pipe:true});
 try {
 const page=await browser.newPage();
 const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
 await page.setContent('<style>@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+') format("woff");font-weight:100 900}*{box-sizing:border-box}body{margin:0;font-family:Montserrat,Arial,sans-serif}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.addScriptTag({content:runtime+`const h=React.createElement,s=require('app/asset-register/page.module.css'),c=require('components/asset-register/AssetCardDetails.module.css'),Icon=require('components/asset-register/AssetDetailIcon').default,Market=require('components/asset-register/AssetMarketDetail').default;window.opens=0;const root=ReactDOM.createRoot(document.getElementById('app'));window.render=(canvas,saved)=>{document.documentElement.toggleAttribute('data-test-canvas',canvas);root.render(h('div',canvas?{'data-website-canvas':true,style:{width:1440}}:{},h('div',{className:s.assetDetailsPanel,style:{width:canvas?750:'100%',maxWidth:750,margin:'auto',padding:16}},h('div',{className:s.assetDetailsGrid+' '+c.statusFacts},h('div',{className:s.assetPrimaryDetails},[['serial','Serial / VIN','SKB 19'],['registration','Registration','CAW 35092'],['year','Year','2023'],['usage','Usage','162 602 km'],['condition','Condition','Requires attention']].map(([kind,label,value])=>h('button',{className:s.assetDetailRow+' '+s.assetDetailRowButton,key:kind},h('span',{className:c.detailLabel},h(Icon,{kind}),label),h('strong',null,value)))),h('div',{className:s.assetStatusDetails},[['finance','Financed','No'],['insurance','Insured','Unknown'],['license','Licensed','Yes'],['location','Mapped','NotApplicable']].map(([kind,label,status])=>h('button',{className:s.assetStatusRow+' '+s.assetStatusRowButton,key:label},h('span',{className:c.detailLabel},h(Icon,{kind}),label),h('strong',{className:s.assetStatusMark+' '+s['statusMark'+status]},status==='Yes'?'✓':status==='No'?'×':status==='Unknown'?'?':'N/A'))))),h('div',{className:c.priceRow},h('span',{className:c.priceLabel},h(Icon,{kind:'replacement'}),'Replacement price'),h('span',{className:c.priceValue},h('strong',null,'R 12 345 678'),h('small',null,'Excl. VAT'))),h(Market,{saved:saved?{priceExVat:300000}:undefined,stale:saved,included:false,loading:false,error:false,canCalculate:true,onCalculate:()=>window.opens++}))));};window.render(false,false);`});
 await page.waitForSelector('[aria-label="Realistic Market Value"]');
 for(const width of [1440,900,390,320]){
  await page.setViewport({width,height:1000});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'native overflow '+width);
  assert(await page.$$eval('button',els=>els.every(e=>e.scrollWidth<=e.clientWidth+2)),'button overflow '+width);
  const serial=await page.$eval('[data-detail-icon="serial"]',e=>({height:e.parentElement.getBoundingClientRect().height,text:e.parentElement.textContent}));assert.equal(serial.text,'Serial / VIN');
  await page.screenshot({path:'/tmp/asset-polish-'+width+'.png'});
 }
 await page.evaluate(()=>document.fonts.ready);
 await page.setViewport({width:1280,height:900});
 await page.evaluate(()=>{
  const Panel=require('components/asset-register/AssetPhotoPanel').default;
  const fixture=document.createElement('div');
  fixture.id='photo-fixture';
  const app=document.createElement('div');
  app.className=s.page;
  fixture.append(app);
  document.body.prepend(fixture);
  const details=document.querySelector('[class*="assetDetailsPanel"]').innerHTML;
  function Card(){
   const [collapsed,setCollapsed]=React.useState(false);
   const body=h('div',{className:s.assetBody+' '+c.body,'data-photos-collapsed':collapsed},
    h(Panel,{collapsed,onToggle:()=>setCollapsed(!collapsed),galleryId:'gallery',galleryClassName:s.previewWrap},
     h('div',{className:s.previewStage+' '+s.previewStageClickable,role:'button'},'Photo 2'),
     h('div',{className:s.previewThumbRow},Array.from({length:10},(_,i)=>
      h('button',{key:i,className:s.previewThumbButton,id:i===1?'selected-photo':undefined,style:{height:68}},i+1)))),

    h('div',{className:s.assetDetailsPanel+' '+c.details,dangerouslySetInnerHTML:{__html:details}}));
   return h('div',{className:s.assetCardRow},
    h('article',{className:s.assetCard+' '+s.assetCardExpanded},
     h('div',{className:s.assetSideActions+' '+s.assetGroupMemberActions},
      h('button',{className:s.assetFlagButton},'⚐')),
     h('div',{className:s.assetHeader},'Tractor'),body));
  }
  ReactDOM.createRoot(app).render(h(Card));
 });
 // Headless Chromium reports no fine pointer. Exercise the desktop hover rules explicitly.
 const theme=fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8');
 const hoverTheme=await page.addStyleTag({content:theme.replaceAll(' and (hover: hover) and (pointer: fine)','')});
 const toggle='#photo-fixture [aria-controls="gallery"]';
 await page.waitForSelector(toggle);
 const galleryLeft=await page.$eval('#gallery',el=>el.getBoundingClientRect().left);
 await page.evaluate(()=>window.selectedPhoto=document.querySelector('#selected-photo'));
 assert.equal(await page.$eval(toggle,b=>b.dataset.tooltip),'Hide photos');
 for(const edge of ['first','last']){
  const thumb='#gallery [class*="previewThumbButton"]:'+edge+'-child';
  await page.$eval(thumb,el=>el.scrollIntoView({inline:'nearest',block:'nearest'}));
  await page.hover(thumb);
  await page.waitForFunction(selector=>getComputedStyle(document.querySelector(selector)).boxShadow!=='none',{},thumb);
  assert(await page.$eval(thumb,el=>{
   const bounds=el.getBoundingClientRect(),row=el.parentElement,box=row.getBoundingClientRect();
   return Math.min(bounds.left-box.left,box.right-bounds.right,bounds.top-box.top,
    box.top+row.clientHeight-bounds.bottom)>=8;
  }),edge+' thumbnail has space for the hover glow');
 }
 await hoverTheme.evaluate(el=>el.remove());
 await page.click(toggle);
 await page.waitForSelector('#gallery',{hidden:true});
 await page.$eval('#photo-fixture',node=>Promise.all(node.querySelector('[data-photos-collapsed]').getAnimations().map(animation=>animation.finished)));
 assert.equal(await page.$eval(toggle,b=>b.getAttribute('aria-expanded')),'false');
 assert.equal(await page.$eval(toggle,b=>b.dataset.tooltip),'Show photos');
 assert(await page.$eval(toggle,(b,left)=>{
  const rail=b.getBoundingClientRect(),icon=b.querySelector('svg').getBoundingClientRect();
  return Math.abs(rail.left-left)<1 && icon.left-rail.left>=3 && rail.right-icon.right>=3;
 },galleryLeft),'gallery aligns with the rail and chevrons have clearance on both sides');
 assert(await page.$eval(toggle,b=>{
  const rail=b.getBoundingClientRect();
  const flag=b.closest('article').querySelector('[class*="assetFlagButton"]').getBoundingClientRect();
  return Math.abs(rail.left+rail.width/2-flag.left-flag.width/2)<1;
 }),'collapsed photo rail is centred under the flag');

 assert(await page.$eval('#photo-fixture',node=>{
  const facts=node.querySelector('[class*="assetPrimaryDetails"]');
  const status=node.querySelector('[class*="assetStatusDetails"]');
  const cells=[...facts.children].map(cell=>cell.getBoundingClientRect());
  return cells[3].left>=cells[0].right && cells[3].top===cells[0].top &&
   Math.abs(status.offsetHeight-facts.offsetHeight)<=1 && node.scrollWidth<=node.clientWidth;
 }),'collapsed fact columns and status alignment');
 await page.setViewport({width:390,height:900});
 await page.waitForSelector('#gallery',{visible:true});
 await page.waitForSelector(toggle,{hidden:true});
 // A zoomed website keeps a desktop canvas even in a narrow viewport.
 await page.$eval('#photo-fixture',node=>{
  node.setAttribute('data-website-canvas','');
  node.style.width='1280px';
 });
 await page.waitForSelector(toggle,{visible:true});
 await page.waitForSelector('#gallery',{hidden:true});
 await page.setViewport({width:1280,height:900});
 await page.focus(toggle);
 await page.keyboard.press('Enter');
 await page.waitForSelector('#gallery',{visible:true});
 assert(await page.evaluate(()=>window.selectedPhoto===document.querySelector('#selected-photo')));
 await page.evaluate(()=>document.querySelector('#photo-fixture').remove());
 // Exercise the panel's available width independently of the browser width.
 await page.setViewport({width:1440,height:1000});
 for(const width of [750,570,540,530,480,390,320,260]) {
  for(const zoom of [1,1.06,1.25]) {
   const issues=await page.evaluate(({width,zoom})=>{
    const panel=document.querySelector('[class*="assetDetailsPanel"]');
    panel.style.width=width+'px';
    panel.style.zoom=zoom;
    const issues=[];
    const facts = panel.querySelector('[class*="assetPrimaryDetails"]').getBoundingClientRect();
    const statuses = panel.querySelector('[class*="assetStatusDetails"]').getBoundingClientRect();
    if (width >= 540 && (statuses.left < facts.right || Math.abs(statuses.top - facts.top) > 1)) {
      issues.push('status column moved below identifiers');
    }
    if (width <= 390 && statuses.top < facts.bottom - 1) issues.push('narrow status layout overlaps identifiers');
    function checkText(node,text,singleLine) {
      node.textContent=text;
      const range=document.createRange();
      range.selectNodeContents(node);
      const lines=[...range.getClientRects()];
      const cell=node.getBoundingClientRect();
      const row=node.closest('button, [class*="priceRow"]').getBoundingClientRect();
      const label=node.closest('button, [class*="priceRow"]').firstElementChild.getBoundingClientRect();
      if(singleLine && lines.length!==1) issues.push(text+' wraps');
      if(lines.some(line=>line.left<cell.left-1 || line.right>cell.right+1 || line.top<row.top-1 || line.bottom>row.bottom+1 ||
        (line.top<label.bottom-1 && line.bottom>label.top+1 && line.left<label.right-1))) issues.push(text+' crosses its cell');
    }
    const value=kind=>document.querySelector('[data-detail-icon="'+kind+'"]').parentElement.nextElementSibling;
    checkText(value('serial'),'SKB 19',true);
    checkText(value('registration'),'CAW35092',true);
    checkText(value('registration'),'CAW 35092',true);
    checkText(value('serial'),'1HGCM82633A004352',false);
    checkText(value('registration'),'CAW 35092 / GP 123456789',false);
    checkText(document.querySelector('[class*="priceValue"] > strong'),'R 12 345 678',true);
    for(const cell of panel.querySelectorAll('button, [class*="priceLabel"], [class*="priceValue"]')) {
      if(cell.scrollWidth>cell.clientWidth+2) issues.push(cell.textContent+' overflows');
    }
    return issues;
   },{width,zoom});
   assert.deepEqual(issues,[],'panel width '+width+' at zoom '+zoom);
  }
 }
 await page.click('[aria-label="Open Realistic Market Value"]');assert.equal(await page.evaluate(()=>window.opens),1);
 await page.evaluate(()=>window.render(true,true));await page.waitForSelector('[role=status]');
 assert(await page.$eval('[role=status]',e=>e.textContent==='Update needed'));
 await page.setViewport({width:1440,height:1000});await page.screenshot({path:'/tmp/asset-polish-canvas.png'});
 await page.evaluate(() => {
  const {default: SharedFacts, factStatusMark} = require('components/leads/SharedAssetFacts');
  const assessment = {priceExVat:369000, assessedAt:'2026-11-30', needsReview:false};
  window.fetch = async () => ({ok:true, json:async () => ({asset:{
   serialNumber:'SKB 19', yearModel:2022, usage:'1 400 hours', condition:'Good',
   replacementPriceExVat:477000, marketAssessment:assessment, financeStatus:'no', insuranceStatus:'yes', licenseStatus:'yes', mapped:true
  }})});
  window.renderShared = (endpoint, editable, showPricing = true) => {
   root.render(h('div',{'data-test-endpoint':endpoint,className:s.assetDetailsPanel,style:{width:'100%',padding:16}},h(SharedFacts,{
    key:endpoint, assetTitle:'Tractor', sourceId:'test', endpoint, serial:endpoint.includes('asset-leads')?'Loading':'SKB 19',
    year:2022, usage:'1 400 hours', condition:'Good', replacementPrice:showPricing?477000:null,
    marketAssessment:showPricing?assessment:undefined, permissions:{replacement:editable,market:editable},
    statuses:{finance:factStatusMark('no'),insurance:factStatusMark('yes'),license:factStatusMark('yes'),location:factStatusMark('yes')}
   })));
  };
 });
 for (const [endpoint, editable] of [['/api/asset-share-links/test',false],['/api/asset-leads/test',true]]) {
  await page.evaluate((endpoint, editable) => window.renderShared(endpoint,editable),endpoint,editable);
  await page.waitForFunction(endpoint => document.querySelector('[data-test-endpoint]')?.dataset.testEndpoint === endpoint &&
   document.querySelector('[data-shared-asset-facts]')?.textContent.includes('SKB 19'),{},endpoint);
  for (const width of [750,570,540,390,320]) {
   await page.setViewport({width,height:950});
   const result = await page.evaluate(() => {
    const facts = document.querySelector('[data-shared-asset-facts]');
    const rows = [...facts.parentNode.querySelectorAll('[class*="priceRow"]')];
    const problems = [];
    for (const row of rows) {
     const [label,value] = row.children;
     const [amount,vat] = value.children;
     const a = label.getBoundingClientRect(), b = amount.getBoundingClientRect(), v = vat.getBoundingClientRect();
     if (getComputedStyle(row).display !== 'grid' || (a.right>b.left+1 && a.bottom>b.top+1) || b.bottom>v.top+1) problems.push(row.textContent);
    }
    for (const cell of facts.parentNode.querySelectorAll('strong,button,[class*="priceLabel"],[class*="assetStatusRow"]')) {
     if (cell.scrollWidth>cell.clientWidth+2) problems.push(cell.textContent);
    }
    return {problems,values:rows.map(row=>row.lastElementChild.firstElementChild.textContent.replace(/\s/g,' ')),editable:rows[0].tagName==='BUTTON'};
   });
   assert.deepEqual(result,{problems:[],values:['R 477 000','R 369 000'],editable},'shared rows at '+width+' on '+endpoint);
  }
  await page.click('[aria-label="View saved realistic market value for Tractor"]');
  await page.waitForSelector('[role="dialog"]');
  assert.equal(await page.$eval('[role="dialog"]', dialog=>dialog.textContent.includes('Update market value')),editable);
  await page.click('[aria-label="Close market value"]');
 }
 await page.evaluate(()=>window.renderShared('/api/asset-share-links/empty',false,false));
 await page.waitForFunction(()=>!document.querySelector('[class*="priceRow"]'));
 console.log('PASS: photo folding and keyboard restore, native and canvas layouts, 24 panel width/zoom combinations, identifier visibility, calculation action, stale value status, and signed-in and external share pricing, layout and permissions.');
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
