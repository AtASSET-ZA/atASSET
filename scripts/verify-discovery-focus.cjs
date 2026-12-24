/* Real Discovery client, synthetic read-only APIs; no deployment credentials needed. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={
 'components/useWebsiteStyles':'exports.useWebsiteStyles=(native,website)=>window.compact?native:website;',
 'components/WebsitePortal':'exports.createPortal=(children)=>ReactDOM.createPortal(children,document.getElementById("aim4price-website-overlays"));',
 'components/DropdownOverlay':'exports.default=()=>null;',

};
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
 return map;
}
function add(file){
 if(Object.hasOwn(modules,file))return;
 if(file.endsWith('.css')){cssModule(file);return;}
 if(stubs[file]){modules[file]=stubs[file];return;}
 const filename=['.tsx','.ts',''].map(ext=>path.join(root,file+ext)).find(fs.existsSync);
 if(!filename)throw Error('Missing module '+file);
 modules[file]='';
 const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 modules[file]=code.replace(/require\(["']([^"']+)["']\)/g,(match,name)=>{
  if(!name.startsWith('.'))return match;
  const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),name));add(resolved);
  return 'require('+JSON.stringify(resolved)+')';
 });
}
const entry='app/asset-discovery/asset-discovery-client';add(entry);
const leadStyles=JSON.parse(modules['app/leads/page.module.css'].slice('module.exports='.length));
const canvasStyles=cssModule('components/SiteWorkspaceZoom.module.css');
const fontCSS="@font-face{font-family:DiscoveryFixture;src:url(data:font/woff;base64,"+fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64')+") format('woff');font-weight:100 900;} :root{--font-body:DiscoveryFixture;--font-heading:DiscoveryFixture} body{font-family:DiscoveryFixture,Arial,sans-serif!important}";
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const appCode='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="react-dom")return ReactDOM;if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}'+
 'const Component=require('+JSON.stringify(entry)+').default;ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(Component,{dealerAppMode:window.compact&&!window.ownerApp,ownerAppMode:window.ownerApp,allowManagement:window.manage}));';
const asset={id:'fixture-1',type:'Bakkies / LDVs',brand:'Toyota',model:'Hilux',year:'2023',usage:'140 676 km',condition:'Good',province:'Western Cape',renewalWindow:'',renewalTiming:null,enquiryId:null,enquiryStatus:null,requestAgainAtIso:null,approvedAtIso:null};
const evidence=path.join(root,'.next/discovery-focus-validation');
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let noPhotos=false, accountType='dealer', participationEnabled=true;
  let management = false;
  const listings = [
    {...asset,id:'1',brand:'Berti',model:'EKR/S 220 mulcher',year:'',usage:'50% worked',condition:'Fair',visible:true,interests:['Hire','Contracting']},
    {...asset,id:'2',visible:false,interests:[]},
    {...asset,id:'3',brand:'Deutz',model:'85kW Genset',year:'2000',usage:'50% worked',visible:true,interests:['Hire','Purchase offers']},
    {...asset,id:'4',brand:'2M',model:'Slasher',year:'',usage:'80% worked',visible:false,interests:[]},
  ];
  let pagedResults = false, pinned = false;
  const access = () => ({
    accountType, canBrowse: accountType !== 'owner' || participationEnabled, canContact: accountType !== 'public',
    participationEnabled, reason: participationEnabled ? 'allowed' : 'participation_disabled',
  });
  let dealerShare=false,approved=false,fail=false,requested=false,denied=false,failedPhoto=false;
  const submissions = [];
  let reviewed=false;
  let rejectNextEnquiry = false;
  const state = () => approved ? 'approved' : denied ? 'temporarily_denied' : requested ? 'pending' : null;
  await page.setRequestInterception(true);
  page.on('request',request=>{
   const url=request.url(),respond=body=>request.respond({contentType:'application/json',body:JSON.stringify(body)});
   if(url.endsWith('/api/asset-discovery/pins')){
    const body = JSON.parse(request.postData());
    assert.equal(body.tab,'assets');
    pinned = body.pinned;
    return respond({ok:true});
   }
   if(url.endsWith('/enquiries/pending') && request.method()==='PATCH'){
    assert.equal(JSON.parse(request.postData()).decision,'approve');
    reviewed=true;
    return respond({ok:true});
   }
   if(new URL(url).pathname === '/api/asset-discovery/manage'){
    if(request.method()==='PATCH'){
      const {ids,interestChanges,...changes}=JSON.parse(request.postData());
      listings.filter(a=>ids.includes(a.id)).forEach(a=>{
        Object.assign(a,changes);
        const options=new Set(a.interests);
        for(const [name,on] of Object.entries(interestChanges??{})) {
          if(on) options.add(name); else options.delete(name);
        }
        a.interests=[...options];
      });
      return respond({ok:true});
    }
    const enquiries = [{id:'pending',asset,requesterAccountType:'dealer',createdAtIso:'2026-10-18',requesterMessage:'Hire: Could I hire this for two weeks? '+ 'Long message. '.repeat(38)},
     {id:'other',asset,requesterAccountType:'dealer',createdAtIso:'2026-10-17',requesterMessage:'Second request'}].slice(reviewed?1:0);
    if(url.endsWith('?inbox=1')) return respond({enquiries});
    // Simulate an enquiry arriving after the initial dashboard load.
    return respond({assets:listings,participationEnabled,owner:accountType==='owner',enquiries:reviewed?enquiries:[]});
   }
   if(url.includes('/recently-advertised'))return respond({ok:true,canContactAdvertisers:true,adverts:[{...asset,id:'advert-1',title:'Toyota Hilux',area:'George, Western Cape',advertiserName:'Test advertiser',advertiserType:'business',status:'available',statusLabel:'Available',publishedAtIso:'2026-10-18T00:00:00Z',priceExVat:275000,imageUrl:'',imageUrls:[],marketplaceHref:null,contactEligible:false,description:'Saved advert details'}]});
   if(url.endsWith('/api/asset-discovery/participation') && request.method()==='PATCH'){
    participationEnabled=JSON.parse(request.postData()).enabled;
    return respond({ok:true,access:access()});
   }
   if(url.endsWith('/api/asset-discovery') && request.method()==='POST'){
    submissions.push(JSON.parse(request.postData()));
    if (rejectNextEnquiry) {
      rejectNextEnquiry = false;
      return request.respond({status: 503, contentType: 'application/json', body: JSON.stringify({ok: false, error: 'Please try again.'})});
    }
    requested=true;return respond({ok:true,enquiry:{id:'enquiry-1',status:'pending'}});
   }
   if(url.includes('/enquiries/') && request.method()==='DELETE'){
    requested=false;return respond({ok:true});
   }
   if (pagedResults && new URL(url).pathname === '/api/asset-discovery') {
    const params = new URL(url).searchParams;
    const page = Number(params.get('page')), pageSize = Number(params.get('pageSize'));
    const totalItems = params.get("interest") === "Hire" ? 1 : 65, offset = (page - 1) * pageSize;
    const listings = Array.from({ length: Math.min(pageSize, totalItems - offset) }, (_, i) => ({
     ...asset, pinned: i===0 && pinned, interests: i===1 ? [] : ['Hire','Purchase offers','Contracting','General enquiries'], id: String(offset + i + 1), model: 'Hilux ' + (offset + i + 1), year: i ? '2023' : 'Unknown',
    }));
    return respond({ok: true, access: access(), assets: listings, provinceOptions:[{value:'Western Cape',label:'Western Cape'}], summary:{totalAssets:totalItems,typeCount:1,provinceCount:1},
     pagination: {page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize), rangeStart: offset + 1, rangeEnd: offset + listings.length}});
   }
   if(url.includes('/api/asset-discovery')&&!url.includes('/assets/'))return respond({ok:true,access:access(),assets:[{...asset,approvedAtIso:approved?'2026-12-01T12:00:00Z':null,enquiryId:state()?'enquiry-1':null,enquiryStatus:state(),requestAgainAtIso:denied?'2099-01-01T12:00:00Z':null}],pagination:{page:1,pageSize:10,totalItems:1,totalPages:1,rangeStart:1,rangeEnd:1},summary:{totalAssets:1,typeCount:1,provinceCount:1}});
   if(url.includes('/assets/'))return fail?request.respond({status:500,contentType:'application/json',body:'{"ok":false,"error":"Fixture details unavailable"}'}):respond({ok:true,details:{asset,enquiryStatus:state(),enquiryId:state()?'enquiry-1':null,photosUnlocked:approved||dealerShare,contactUnlocked:approved,photoUrls:!noPhotos&&(approved||dealerShare)?[...(failedPhoto?['https://discovery.test/unavailable.jpg']:[]),'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="green"/></svg>']:[],ownerContact:approved?{businessName:'Test equipment owner',phone:'0123456789',email:'owner@example.test',location:'George, Western Cape'}:null,accessSource:approved?'approved_enquiry':dealerShare?'dealer_share':null}});
   if(url.startsWith('data:'))return request.continue();
   if(url==='https://discovery.test/')return request.respond({contentType:'text/html',body:'<html><body></body></html>'});
   return request.abort();
  });
  async function open(width,compact=false,zoom=1){
   await page.setViewport({width,height:900});await page.goto('https://discovery.test/');
   // Isolate viewport fixtures. Same-URL reloads preserve browser history.
   await page.evaluate(() => history.replaceState(null, ''));
   const host = '<div id="app"></div><div id="aim4price-website-overlays"></div>';
   const layout = compact ? host : `<div data-website-canvas class="${canvasStyles.canvas}" style="zoom:${zoom}">${host}</div>`;
   await page.setContent('<style>*{box-sizing:border-box}:root{--modal-backdrop-color:rgba(0,20,15,.55);--website-visible-height:100vh;--website-design-vw:1vw}body{margin:0;font-family:Arial,sans-serif;background:#eef5f0}#app{padding:24px}button{font:inherit}'+fontCSS+fs.readFileSync(path.join(root,'app/modal-close.css'),'utf8')+fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8')+sheets.join('\n')+'</style>'+layout);
   await page.evaluate((compact,ownerApp)=>{window.compact=compact;window.ownerApp=ownerApp;},compact,compact&&accountType==='owner');
   if(!compact)await page.$eval('#app',(el,styles)=>el.classList.add(styles.leadsPage,styles.dealerOwnerParity),leadStyles);
   await page.evaluate(value=>{window.manage=value},management);
   await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:appCode});
   await page.waitForSelector(access().canBrowse ? '[data-discovery-card] button[aria-expanded]' : '#discovery-opt-in-title');
  }
  async function choose(label,option){
    await page.click('aria/'+label+'[role="button"]');
    const menu=await page.waitForSelector('[role="listbox"]',{visible:true});
    const rect=await menu.boundingBox();
    assert(rect.x>=-1 && rect.x+rect.width<=page.viewport().width+1,'Dropdown fits '+label);
    await page.click('aria/'+option+'[role="option"]');
    await page.waitForSelector('[role="listbox"]',{hidden:true});
  }
  const globalSettings='button[aria-label="Discovery settings"]';
  const editor='[role="dialog"][aria-labelledby="discovery-participation-modal-title"]';
  management=true;
  accountType='owner';
  for(const [width,compact] of [[1440,false],[390,true],[320,true]]){
    reviewed=false;
    await open(width,compact);
    await page.click('nav[aria-label="Discovery views"] button:last-child');
    const settings='button[aria-label="Settings for Toyota Hilux"]';
    await page.waitForSelector(settings);
    await page.click(globalSettings);
    await page.waitForSelector(editor);
    assert(await page.$eval(editor,el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1));
    await page.screenshot({path:path.join(evidence,'participation-'+width+'.png')});
    await page.keyboard.press('Escape');
    await page.waitForSelector(editor,{hidden:true});
    assert(await page.$eval(globalSettings,b=>document.activeElement===b));
    await page.screenshot({path:path.join(evidence,'manage-'+width+'.png'),fullPage:true});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Management fits '+width);
    assert.equal(await page.$('[aria-label="View recent Marketplace adverts"]'), null);
    const metrics='section[aria-label="Discovery visibility and enquiries"] button';
    await page.evaluate(()=>window.dispatchEvent(new Event('discovery-inbox-changed')));
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent==='2',{},metrics+':last-child strong');
    assert.deepEqual(await page.$$eval(metrics+' strong',els=>els.map(el=>el.textContent)),['2','2','2']);
    const bulk='aria/Bulk actions[role="button"]';
    assert(await page.$eval(bulk,el=>el.disabled));
    const selectAll='input[type="checkbox"]:not([aria-label])';
    await page.evaluate(()=>document.documentElement.dataset.background='dark');
    assert.equal(await page.$eval(selectAll,el=>getComputedStyle(el.parentElement).color),'rgb(255, 255, 255)');
    await page.evaluate(()=>delete document.documentElement.dataset.background);
    await page.click(selectAll);
    await page.click(bulk);
    await page.waitForSelector('dialog[open]');
    assert(await page.$eval('dialog',el=>el.textContent.includes('4 assets selected') && el.scrollWidth<=el.clientWidth+1));
    assert(await page.$('dialog [aria-label="Show in Discovery"][aria-checked="mixed"]'));
    const saveSettings='dialog footer button:last-child';
    assert(await page.$(saveSettings+':disabled'));
    const hire='dialog label:first-child input';
    assert(await page.$(hire+':indeterminate'));
    for(const state of [':checked',':not(:checked)',':indeterminate']){
      await page.click(hire);
      assert(await page.$(hire+state));
    }
    assert(await page.$(saveSettings+':disabled'));
    await page.click('dialog label:last-child input');
    await page.screenshot({path:path.join(evidence,'bulk-'+width+'.png')});
    const before=structuredClone(listings);
    await page.click(saveSettings);
    await page.waitForSelector("dialog[open]",{hidden:true});
    await page.waitForSelector(settings);
    assert.deepEqual(listings,before.map(a=>({...a,interests:[...a.interests,'General enquiries']})));
    await page.click(selectAll);
    await page.click(bulk);
    await page.click('dialog label:last-child input');
    await page.click(saveSettings);
    await page.waitForSelector("dialog[open]",{hidden:true});
    await page.waitForSelector(settings);
    assert.deepEqual(listings,before);
    await choose('Discovery visibility','Visible');
    assert.equal(await page.$(settings),null);
    await page.click(metrics+':nth-child(2)');
    await page.waitForSelector(settings);
    assert.equal(await page.$$eval('[role="switch"]',els=>els.length),2);
    await choose('Discovery visibility','All visibility');
    assert.equal(await page.$$eval('[role="switch"]',els=>els.length),4);
    await page.click(metrics+':last-child');
    await page.waitForSelector('dialog[open] section');
    assert.ok(await page.$eval('dialog[open] section', el=>el.textContent.includes('Could I hire this for two weeks?') &&
      el.textContent.includes('Business') && el.textContent.includes('18 Oct 2026') &&
      el.textContent.includes('Hire enquiry') && !el.textContent.includes('Second request') &&
      el.querySelectorAll('footer button').length===2 && el.querySelector('[data-modal-close]') &&
      el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:path.join(evidence,'single-enquiry-'+width+'.png')});
    await page.click('dialog[open] footer button:last-child');
    await page.waitForSelector('dialog[open]',{hidden:true});
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent==='1',{},metrics+':last-child strong');
    assert.equal(await page.$('dialog[open]'),null);
    await page.click(metrics+':last-child');
    await page.waitForSelector('dialog[open] section');
    assert.ok(await page.$eval('dialog[open] section',el=>el.textContent.includes('Second request')));
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[open]',{hidden:true});
    await page.click('[aria-label="Add options for Toyota Hilux"]');
    await page.waitForSelector('dialog[open]');
    assert(await page.$eval('dialog [aria-label="Allow public preview"]',el=>el.disabled));
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[open]',{hidden:true});
    await page.click(settings);
    await page.waitForSelector('dialog[open]');
    await page.click('dialog [role="switch"]');
    await page.click('dialog [aria-label="Allow public preview"]');
    await page.screenshot({path:path.join(evidence,'settings-'+width+'.png')});
    assert(await page.$eval('dialog',el=>el.scrollWidth<=el.clientWidth+1));
    if(!compact) assert(await page.$eval('dialog',el=>el.clientWidth>el.clientHeight*2));
    await page.click('dialog input[type="checkbox"]');
    await page.click('dialog footer button:last-child');
    await page.waitForSelector('[aria-label="Discovery visibility for Toyota Hilux"][aria-checked="true"]');
    assert.deepEqual(listings[1].interests,['Hire']);
    assert.equal(listings[1].publicPreview,true);
    await page.click('[aria-label="Edit options for Toyota Hilux"]');
    await page.waitForSelector('dialog[open]');
    await page.click('dialog footer button:first-of-type');
    listings[1].publicPreview=false;
    await page.type('[aria-label="Search my assets"]','Hilux');
    await page.click('input[type="checkbox"]:not([aria-label])');
    await page.click(bulk);
    await page.click('dialog [aria-label="Show in Discovery"]');
    await page.waitForSelector('dialog[open]');
    await page.click('dialog footer button:last-child');
    await page.waitForSelector('[aria-label="Discovery visibility for Toyota Hilux"][aria-checked="false"]');
    assert(listings[0].visible);
    const tab = 'nav[aria-label="Discovery views"] button';
    await page.click(tab+':first-child');
    await page.waitForSelector('[data-discovery-card]');
    await page.click(tab+':last-child');
    await page.waitForSelector(settings);
    assert.equal(await page.$eval('[aria-label="Search my assets"]', el=>el.value),'Hilux');
    assert.equal(await page.$$eval('article input[type=checkbox]',els=>els.length),1);
    assert(await page.$eval(bulk,el=>el.disabled),'Selections must not persist');
    await page.click(settings);
    await page.waitForSelector('dialog[open]');
    await page.mouse.click(2,2);
    await page.waitForSelector('dialog[open]',{hidden:true});
    listings[1].interests=[];
    console.log('PASS Discovery management at '+width);
  }
  listings[0].interests=[];
  await open(1440);
  await page.click('nav[aria-label="Discovery views"] button:last-child');
  await page.waitForSelector('aside[aria-label="Open to preferences"]');
  await page.click('aria/Review assets[role="button"]');
  assert.equal(await page.$$eval('article input[type=checkbox]',els=>els.length),1);
  await page.click('aria/Set options for 1[role="button"]');
  await page.waitForSelector('dialog[open]');
  await page.click('dialog label:first-child input');
  await page.click('dialog footer button:last-child');
  await page.waitForSelector('dialog[open]',{hidden:true});
  assert.deepEqual(listings.map(a=>a.interests),[['Hire'],[],['Hire','Purchase offers'],[]]);
  console.log('PASS Open to review only edits visible assets without preferences');
  management=false;
  accountType='dealer';
  pagedResults = true;
  const pager = 'nav[aria-label="Asset Discovery pagination"]';
  for (const [width, compact] of [[1440, false], [320, true]]) {
   await open(width, compact);
   const cards = 'section[aria-label="Asset Discovery assets"] article[data-discovery-card]';
   assert.equal(await page.$('section[aria-label="Asset Discovery assets"] table'), null);
   assert.equal(await page.$$eval(cards, elements => elements.length), 10);
   for (const state of [true, false]) {
    await page.click(cards+' button[aria-pressed]');
    await page.waitForSelector(cards+'[data-pinned="'+state+'"] button[aria-pressed="'+state+'"]');
    assert.equal(await page.$('[role="dialog"]'), null);
    if (state) assert.equal(await page.$eval(cards, el => getComputedStyle(el).backgroundColor),'rgb(255, 235, 235)');
   }
   assert.equal(await page.$('button[aria-label="Filters"]'),null);
   assert.equal(await page.$('aria/Pinned only[role="button"]'),null);
   const change=page.waitForResponse(r=>!r.url().includes('pinned=') && new URL(r.url()).searchParams.get('province')==='Western Cape',{timeout:5000});
   await choose('Province','Western Cape');
   await change;
   await page.waitForSelector(cards);
   const cleared = page.waitForResponse(r => new URL(r.url()).pathname === '/api/asset-discovery'
     && !r.url().includes('pinned=') && !r.url().includes('province='), {timeout:5000});
   await page.click('aria/Clear all[role="button"]');
   await cleared;
   await page.waitForSelector(pager+' button[aria-label="Page 7"]:enabled');
   await page.waitForSelector(cards);
   console.log('PASS inline province and clear filters at '+width);
   const control = label => pager + ' button[aria-label="' + label + '"]';
   const activeColour = 'rgb(20, 102, 77)';
   for (const label of ['Page 1', 'Show 10 per page']) {
    assert.equal(await page.$eval(control(label), el => getComputedStyle(el).backgroundColor), activeColour);
   }
   assert.equal(await page.$eval(control('Previous page'), el => el.disabled), true);
   await page.click(control('Page 7'));
   await page.waitForSelector(control('Page 7') + '[aria-current="page"]');
   assert.equal(await page.$eval(control('Next page'), el => el.disabled), true);
   assert.equal(await page.$eval(cards + ' :is(h2,h3)', el => el.textContent), 'Toyota Hilux 61');
   await page.click(control('Previous page'));
   await page.waitForSelector(control('Page 6') + '[aria-current="page"]');
   await page.click(control('Next page'));
   await page.waitForSelector(control('Page 7') + '[aria-current="page"]');
   await choose('Filter by open to','Hire');
   await page.waitForFunction(selector=>document.querySelectorAll(selector).length===1,{},cards);
   assert.equal(await page.$eval(cards+' :is(h2,h3)', el=>el.textContent),'Toyota Hilux 1');
   await choose('Filter by open to','Open to');
   await page.waitForSelector(control('Page 1')+'[aria-current="page"]');
   assert.equal(await page.$(cards+' :is(input,[role="switch"])'),null);
   if(!compact){
     await page.evaluate(()=>{document.documentElement.dataset.background='dark';document.body.style.background='#1a352b'});
     assert.equal(await page.$eval('[class*="browseHead"]',el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
   }
   await page.screenshot({path:path.join(evidence,'browse-'+width+'.png')});
   for (const size of [25, 50, 10]) {
    await page.click(control('Show ' + size + ' per page'));
    await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count, {}, cards, size);
    assert.equal(await page.$eval(control('Page 1'), el => el.getAttribute('aria-current')), 'page');
    await page.waitForFunction((selector, colour) => {
     const button = document.querySelector(selector);
     return button?.getAttribute('aria-pressed') === 'true' && getComputedStyle(button).backgroundColor === colour;
    }, {}, control('Show ' + size + ' per page'), activeColour);
   }
   if (compact) {
     await page.setViewport({width:844,height:390});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Landscape fits');
   }
   await page.click(control('Page 2'));
   await page.waitForSelector(control('Page 2')+'[aria-current="page"]');
   await page.evaluate(()=>window.scrollTo(0,240));
   await page.waitForFunction(()=>history.state?.['discovery:assets']?.scroll===240);
   await page.reload();
   await page.setContent('<style>article{height:170px}</style><div id="app"></div><div id="aim4price-website-overlays"></div>');
   await page.evaluate(c=>{window.compact=c;},compact);
   await page.addScriptTag({content:react}); await page.addScriptTag({content:reactDOM}); await page.addScriptTag({content:appCode});
   await page.waitForSelector(control('Page 2')+'[aria-current="page"]');
   await page.waitForFunction(()=>window.scrollY===240);
   console.log('PASS Discovery cards and button pagination at ' + width);
  }
  pagedResults = false;
  for (const [width, compact] of [[1920,false],[1440,false],[390,true]]) {
    accountType='owner';
    participationEnabled=false;
    await open(width,compact,width===1920 ? 1.325 : 1);
    const panel=await page.$('section[aria-labelledby="discovery-opt-in-title"]');
    assert.match(await panel.$eval('p strong',el=>el.innerText),/Only assets marked visible in Manage my assets/);
    const box=await panel.boundingBox();
    assert(box.x>=0 && box.x+box.width<=width+1, 'Opt-in card fits viewport');
    if (!compact) {
      const header=await page.$('[aria-label="Discovery participation required"] > section:first-child');
      const headerBox=await header.boundingBox();
      assert(Math.abs(box.x-headerBox.x)<1 && Math.abs(box.x+box.width-headerBox.x-headerBox.width)<1,
        'Opt-in card aligns with both edges of the Discover Assets header at '+width);
    }
    const toggle=await panel.$('[aria-controls="discovery-participation-exclusions"]');
    const exclusions='#discovery-participation-exclusions';
    assert.equal(await page.$eval(exclusions,el=>el.hidden),true);
    await page.screenshot({path:path.join(evidence,'owner-opt-in-'+width+'.png')});
    await toggle.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector(exclusions,{visible:true});
    assert.equal(await page.$$eval(exclusions+' li',items=>items.length),4);
    await toggle.click();
    assert.equal(await toggle.evaluate(el=>el.getAttribute('aria-expanded')),'false');
    assert.equal(participationEnabled,false);
    const enable=await panel.$('button:not([aria-controls])');
    assert.equal(await enable.evaluate(el=>el.innerText),'Turn on Discovery');
    await enable.click();
    await page.waitForSelector('[data-discovery-card] button[aria-expanded]');
    assert.equal(participationEnabled,true);
    participationEnabled=false;
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await page.waitForSelector('#discovery-opt-in-title');
    console.log('PASS owner opt-in, exclusions and browsing at '+width);
  }
  participationEnabled=true;
  management=true;
  for (const role of ['owner', 'dealer']) {
   accountType = role;
   await open(1440, false);
   assert.equal(await page.$(globalSettings),null);
   assert.equal(await page.$('a[href*="account#discovery-settings"]'),null);
   await page.click('nav[aria-label="Discovery views"] button:last-child');
   await page.waitForSelector(globalSettings);
   const url=page.url();
   await page.type('[aria-label="Search my assets"]','Hilux');
   await choose('Discovery visibility','Hidden');
   const toggle=editor+' [role="switch"]', submit=editor+' button[type="submit"]';
   await page.click(globalSettings);
   await page.waitForSelector(toggle);
   await page.click(toggle);
   await page.click(submit);
   await page.waitForSelector('#discovery-off-warning');
   assert.equal(participationEnabled,true);
   assert.equal(await page.$eval('#discovery-off-warning',el=>el.textContent.includes('other owners')),role==='owner');
   await page.screenshot({path:path.join(evidence,'confirm-off-'+role+'.png')});
   await page.click('aria/Back[role="button"]');
   await page.keyboard.press('Escape');
   await page.waitForSelector(editor,{hidden:true});
   assert.equal(participationEnabled,true);
   await page.click(globalSettings);
   await page.waitForSelector(toggle+'[aria-checked="true"]');
   await page.click(toggle);
   await page.click(submit);
   await page.waitForSelector('#discovery-off-warning');
   await page.click(submit);
   await page.waitForSelector(editor,{hidden:true});
   assert.equal(participationEnabled,false);
   assert.equal(await page.$eval('[aria-label="Search my assets"]',el=>el.value),'Hilux');
   assert.equal(await page.$eval('button[aria-haspopup="listbox"]',el=>el.textContent.trim()),'Hidden');
   await page.click(globalSettings);
   await page.waitForSelector(toggle+'[aria-checked="false"]');
   await page.click(toggle);
   await page.click(submit);
   await page.waitForSelector(editor,{hidden:true});
   assert.equal(participationEnabled,true);
   assert.equal(page.url(),url);
   console.log('PASS inline Discovery settings, confirmation and filter retention for '+role);
  }
  management=false;
  async function accessMessageLines() {
   await page.evaluate(() => document.fonts.ready.then(() => true));
   return page.$eval('[role="dialog"] [aria-label="Owner access"] p', paragraph => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
   });
  }
  async function verifyInterests(selector, expected) {
   const tags = selector+' [aria-label="Open to"]';
   assert.deepEqual(await page.$$eval(tags+' > span',els=>els.map(el=>el.textContent)),expected);
   if (!expected.length) {
    assert.equal(await page.$(tags),null);
    return;
   }
   assert(await page.$eval(tags,el=>{
    const panel=el.closest('[role="dialog"]');
    const contact=panel.querySelector('[aria-label="Owner access"],[aria-label="Owner contact"]');
    return el.previousElementSibling.textContent==='Open to' &&
      panel.querySelector('dl').getBoundingClientRect().bottom <= el.getBoundingClientRect().top &&
      el.getBoundingClientRect().bottom <= contact.getBoundingClientRect().top &&
      el.scrollWidth <= el.clientWidth+1;
   }));
  }
  asset.interests=['Hire','Contracting'];
  const requestPanelWidths = new Map();
  for(const [width,compact] of [[1920,false],[1440,false],[768,false],[390,true],[320,true]]){
   approved=false;fail=false;await open(width,compact,width===1920 ? 1.325 : 1);
   if(compact) assert.equal(await page.$(globalSettings), null);
   if(compact) await page.screenshot({path:path.join(evidence,'browse-'+width+'.png')});
   const trigger='button[aria-label="Open Toyota Hilux details"]';
   await page.click('[data-discovery-card] h2, [data-discovery-card] h3');
   const dialog = '#discovery-details-fixture-1';
   await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('Enquire to request access to photos and contact details'), {}, dialog);
   if(!compact) assert.ok(await accessMessageLines() <= 3,'Approval message fits the details column at '+width);
   const summary = await page.$eval(dialog, panel => {
    const header = panel.querySelector('header');
    const title = header.querySelector('h2').getBoundingClientRect();
    const labels = [...panel.querySelectorAll('dt')];
    const facts = panel.querySelector('dl').getBoundingClientRect();
    const notice = panel.querySelector('[aria-label="Owner access"]');
    const lock = [...panel.querySelectorAll('strong')].find(el => el.textContent === 'Private photos').parentElement.getBoundingClientRect();
    const copy = notice.querySelector('h3').getBoundingClientRect();
    const stacked = lock.top >= facts.bottom;
    const actions = [...notice.querySelectorAll('button')];
    const enquire = actions.at(-1).getBoundingClientRect();
    const close = header.querySelector('button[data-modal-close]');
    return { width: panel.clientWidth, facts: labels.map(label => label.textContent.trim()),
     ordered: facts.top > title.bottom && copy.top > facts.bottom && enquire.top > copy.bottom,
     stacked, approvedRequired: header.textContent.includes('Approval required'),
     aligned: Math.abs(lock.left - title.left) < 2 && Math.abs(enquire.right - facts.right) < 2 &&
       (stacked ? Math.abs(facts.left - lock.left) < 2 && lock.top > enquire.bottom
         : lock.right < facts.left && Math.abs(lock.top - facts.top) < 2 && Math.abs(lock.bottom - enquire.bottom) < 2),
     actions: actions.map(button => button.textContent.trim()),
     closeText: close.textContent.trim(), closeWidth: close.getBoundingClientRect().width };
   });
   assert.deepEqual(summary.facts, ['Year', 'Usage', 'Condition']);
   assert.ok(summary.closeText === '×' && summary.closeWidth >= 44);
   assert.deepEqual(summary.actions, ['Enquire']);
   assert.ok(summary.ordered && summary.aligned, 'Asset details and actions share the design grid at '+width);
   assert.ok(summary.approvedRequired);
   await verifyInterests(dialog,asset.interests);
   if (width >= 1440) assert.ok(!summary.stacked && summary.width >= 900 && summary.width <= 1050);
   if (compact) assert.ok(summary.stacked);
   requestPanelWidths.set(width, summary.width);
   assert.equal(await page.$$eval('[role="dialog"]', nodes => nodes.length), 1);
   assert.equal(await page.$eval(dialog, e => e.closest('[data-discovery-card]')), null);
   assert(await page.$eval('#app', e => e.inert));
   assert(await page.$eval(dialog, e => {
     const r = e.getBoundingClientRect();
     return Math.abs(r.left - (innerWidth - r.right)) < 2 && r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth;
   }), 'Detail dialog fits and is centered');
   assert.equal(await page.$(dialog + ' img'), null);
   assert.equal(await page.$(dialog + ' a[href^="tel:"], '+dialog+' a[href^="mailto:"], '+dialog+' a[href*="wa.me"]'), null);
   const scroll = await page.evaluate(() => window.scrollY);
   await page.screenshot({path:path.join(evidence,'discovery-'+width+'.png')});
   await page.click('button[aria-label="Close asset details"]');
   assert.equal(await page.$(dialog), null);
   assert.equal(await page.$eval(trigger, e => e === document.activeElement), true);
   assert.equal(await page.evaluate(() => window.scrollY), scroll);
   assert.equal((await page.$$('[inert]')).length, 0);
   console.log('PASS centered Discovery dialog, locked media and focus restoration at '+width);
  }
  asset.interests=[];
  const details = '#discovery-details-fixture-1';
  const openHilux = 'button[aria-label="Open Toyota Hilux details"]';
  await open(1440);
  await page.click(openHilux);
  async function clickAction(label) {
   await page.waitForFunction((selector,text) => [...document.querySelectorAll(selector+' button')].some(button => button.textContent.trim()===text && !button.disabled), {}, details, label);
   await page.evaluate((selector,text) => [...document.querySelectorAll(selector+' button')].find(button => button.textContent.trim()===text).click(), details, label);
  }
  await clickAction('Enquire');
  await verifyInterests(details,[]);
  assert.equal(await page.$eval(details+' textarea',el=>el.required),false);
  assert.equal(await page.$eval(details+' [type="submit"]',el=>el.disabled),false);
  await clickAction('Send enquiry');
  await page.waitForFunction(() => document.querySelector('[data-discovery-card]').textContent.includes('Awaiting approval'));
  assert.deepEqual(submissions.at(-1), {assetId:asset.id, message:'', showMessageBeforeApproval:false});
  assert.ok(await accessMessageLines() <= 2,'Pending message fits the details column');
  await clickAction('Retract request');
  await page.waitForFunction(() => document.querySelector('[data-discovery-card]').textContent.includes('Approval required'));
  await page.keyboard.press('Escape');
  for (const [width, compact] of [[1440, false], [390, true]]) {
   await open(width, compact);
   await page.click(openHilux);
   await clickAction('Enquire');
   const field = details + ' textarea';
   assert.equal(await page.$eval(field, el => el === document.activeElement && el.maxLength === 600), true);
   await page.type(field, 'Would you ');
   assert.equal(await page.$$eval('[role="dialog"]',els=>els.length),1);
   assert.equal(await page.$(details+' [aria-label="Owner access"]'), null);
   assert(await page.$eval(details,el=>el.scrollWidth<=el.clientWidth+1));
   await page.screenshot({path:path.join(evidence,'send-enquiry-'+width+'.png')});
   assert.equal(await page.$eval(details + ' [type="submit"]', el => el.disabled), false);
   await clickAction('Back');
   await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Enquire');
   await clickAction('Enquire');
   assert.equal(await page.$eval(field, el => el.value), 'Would you ');
   const message = 'Would you consider selling this asset?';
   await page.type(field, message.slice('Would you '.length));
   rejectNextEnquiry = true;
   await clickAction('Send enquiry');
   await page.waitForSelector(details + ' [role="alert"]');
   assert.equal(await page.$eval(field, el => el.value), message);
   await clickAction('Send enquiry');
   await page.waitForFunction(() => document.querySelector('[data-discovery-card]').textContent.includes('Awaiting approval'));
   assert.deepEqual(submissions.at(-1), {assetId: asset.id, message, showMessageBeforeApproval:true});
   assert.equal(await page.$(field), null);
   assert.equal(await page.$(details + ' a[href^="tel:"]'), null);
   await clickAction('Retract request');
   await page.keyboard.press('Escape');
   console.log('PASS enquiry message, retry and retraction at '+width);
  }
  accountType = 'public';
  await open(1440);
  await page.click(openHilux);
  const signIn = await page.waitForSelector(details+' a[href^="/auth?"]');
  assert.equal(await signIn.evaluate(el => new URL(el.href).searchParams.get('returnTo')), '/asset-discovery?openAsset='+asset.id);
  assert.equal(await page.$(details+' textarea'), null);
  accountType = 'dealer';
  denied = true;
  for (const [width, compact, zoom] of [[1920, false, 1.325], [1440, false, 1], [320, true, 1]]) {
   await open(width, compact, zoom);
   assert.equal(await page.$eval('[data-discovery-card]', card => {
    const badge = [...card.querySelectorAll('span')].find(el => el.textContent === 'Access declined');
    return badge && getComputedStyle(badge).backgroundColor;
   }), 'rgb(254, 226, 226)');
   await page.click(openHilux);
   await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('2099'), {}, details);
   const layout = await page.$eval(details, dialog => {
    const facts = [...dialog.querySelectorAll('dt')].map(node => node.getBoundingClientRect().top);
    const bounds = dialog.getBoundingClientRect();
    return {
     width: dialog.clientWidth,
     horizontalFacts: facts.length === 3 && facts.every(top => Math.abs(top - facts[0]) < 2),
     fits: bounds.left >= 0 && bounds.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth,
     heading: dialog.querySelector('[aria-label="Owner access"] h3')?.textContent,
     privateData: Boolean(dialog.querySelector('img, a[href^="tel:"], a[href^="mailto:"]')),
     canRequest: [...dialog.querySelectorAll('button')].some(button => button.textContent.trim() === 'Enquire'),
    };
   });
   assert.ok(layout.fits && !layout.privateData && !layout.canRequest);
   assert.equal(layout.width, requestPanelWidths.get(width), 'Request and declined dialogs use the same width');
   assert.equal(layout.heading, 'Access declined');
   if (!compact) assert.ok(layout.width >= 700 && layout.horizontalFacts, 'Declined asset uses the desktop layout on the website canvas');
   await page.screenshot({path:path.join(evidence,'declined-discovery-'+width+'.png')});
   await page.keyboard.press('Escape');
  }
  denied=false;
  // A direct share unlocks the gallery without granting contact access.
  dealerShare=true;
  await open(1440);
  await page.click(openHilux);
  await page.waitForSelector(details+' button[aria-label="Open Toyota Hilux photo 1"]');
  assert.equal(await page.$eval(details, el=>!!el.querySelector('a[href^="tel:"], a[href^="mailto:"], a[href*="wa.me"]')),false);
  await page.keyboard.press('Escape');
  dealerShare=false;
  approved=true;await open(390,true);await page.click('button[aria-label="Open Toyota Hilux details"]');await page.waitForSelector('button[aria-label="Open Toyota Hilux photo 1"]');await page.click('button[aria-label="Open Toyota Hilux photo 1"]');await page.waitForSelector('button[aria-label="Close asset photos"]');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));assert.ok(await page.$('#discovery-details-fixture-1'));await page.click('button[aria-label="Close asset details"]');
  approved=true;await open(1440);await page.click('button[aria-label="Open Toyota Hilux details"]');
  await page.waitForSelector('button[aria-label="Open Toyota Hilux photo 1"]');
  await page.click('button[aria-label="Open Toyota Hilux photo 1"]');await page.waitForSelector('button[aria-label="Close asset photos"]');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));
  assert.ok(await page.$('#discovery-details-fixture-1'),'closing photos keeps asset details open');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('#discovery-details-fixture-1'),null);
  noPhotos=true;
  for (const [width,compact] of [[1440,false],[390,true]]) {
   await open(width,compact);
   await page.click(openHilux);
   await page.waitForSelector(details+' [aria-label="Owner contact"]');
   assert(await page.$eval(details,el=>el.textContent.includes('No photos available') &&
    el.textContent.includes('The owner hasn’t added any photos yet.') && !el.querySelector('img') && el.scrollWidth<=el.clientWidth+1));
   await page.screenshot({path:path.join(evidence,'no-photo-'+width+'.png')});
   await page.keyboard.press('Escape');
  }
  noPhotos=false;
  // The approved detail view must fit the normal desktop canvas and narrow app widths.
  asset.interests=['Hire','Contracting','Purchase offers','General enquiries'];
  failedPhoto=true;
  for (const width of [1440, 390, 320]) {
   await open(width, width < 700);
   if (width === 1440) await page.setViewport({width,height:650});
   await page.click(openHilux);
   await page.waitForFunction(selector => document.querySelector(selector)?.innerText.includes('Photo unavailable'), {}, details);
   await verifyInterests(details,asset.interests);
   const measurement=await page.$eval(details, dialog => {
    const body=dialog.querySelector('header + div');
    const facts=[...dialog.querySelectorAll('dl dt')].map(label=>label.getBoundingClientRect());
    return {fitsWidth:body.scrollWidth<=body.clientWidth, fitsHeight:body.scrollHeight<=body.clientHeight+1,
     aligned:facts.length === 3 && facts.every(label=>Math.abs(label.top-facts[0].top)<2)};
   });
   assert.ok(measurement.fitsWidth, 'No horizontal overflow at '+width);
   if(width===1440) assert.ok(measurement.fitsHeight && measurement.aligned, 'Facts align and desktop content fits at 650px height');
   assert.ok(await page.$eval(details+' header', el=>el.textContent.includes('Access approved')));
   assert.ok(await page.$(details+' a[href="tel:0123456789"]'));
   assert.ok(await page.$(details+' a[href="mailto:owner@example.test"]'));
   await clickAction('Enquire');
   await choose('Enquiry purpose','Contracting');
   await page.type(details+' textarea','Is it available?');
   assert(await page.$eval(details+' a[href*="wa.me"]', el=>new URL(el.href).searchParams.get('text').includes('Contracting: Is it available?')));
   await clickAction('Back');
   await page.screenshot({path:path.join(evidence,'approved-discovery-'+width+'.png')});
   await page.click(details+' button[aria-label="Next photo"]');
   await page.waitForSelector(details+' button[aria-label="Open Toyota Hilux photo 2"]:not([disabled])');
   await page.screenshot({path:path.join(evidence,'gallery-'+width+'.png')});
   await page.keyboard.press('Escape');
  }
  failedPhoto=false;
  await open(390,true);await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText==='Advertised assets').click());await page.waitForSelector('button[aria-label="Open Toyota Hilux advert details"]');await page.click('button[aria-label="Open Toyota Hilux advert details"]');await page.waitForSelector('#recent-advert-advert-1');await page.screenshot({path:path.join(evidence,'recent-advert-390.png')});await page.click('button[aria-label="Close asset details"]');assert.equal(await page.$('#recent-advert-advert-1'),null);
  fail=true;await open(1440);await page.click('button[aria-label="Open Toyota Hilux details"]');
  await page.waitForFunction(()=>document.querySelector('#discovery-details-fixture-1')?.textContent.includes('Fixture details unavailable'));
  await page.click('button[aria-label="Close asset details"]');assert.equal(await page.$('#discovery-details-fixture-1'),null);
  fail=false;approved=true;asset.brand='New Holland';asset.model='TT4.90 4WD Openstation';
  await open(390,true);await page.setViewport({width:390,height:700});
  await page.click('[data-discovery-card] button[aria-expanded]');
  await page.waitForSelector('[aria-label="Owner contact"]');
  await clickAction('Enquire');
  assert(await page.$(details + ' a[href^="https://wa.me/"]'));
  await clickAction('Back');
  assert(await page.$(details + ' a[href^="tel:"]'));
  assert(await page.$(details + ' a[href^="mailto:"]'));
  assert(await page.$eval('[role="dialog"]',e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&e.scrollWidth<=e.clientWidth;}),'Long title fits on a short phone');
  await page.screenshot({path:path.join(evidence,'long-title-390.png')});
  await page.$eval('#discovery-details-fixture-1 [class*="scroll"]',e=>e.scrollTop=e.scrollHeight);
  await page.screenshot({path:path.join(evidence,'contact-390.png')});
  await page.click('button[aria-label="Close asset details"]');
  assert.deepEqual(errors,[]);console.log('PASS nested photos, Escape and dismissible failed details');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
