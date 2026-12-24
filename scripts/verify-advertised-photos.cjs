/* Real Discovery client, synthetic read-only APIs; no deployment credentials needed. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={
 'components/useWebsiteStyles':'exports.useWebsiteStyles=(native,website)=>window.compact?native:website;',
 'components/WebsitePortal':'exports.createPortal=(children)=>ReactDOM.createPortal(children,document.getElementById("aim4price-website-overlays"));',
 'components/DropdownOverlay':'exports.default=()=>null;',
 'components/WorkspacePrimitives':'exports.workspaceStyles={};exports.WorkspaceTitlePanel=({title,children})=>React.createElement("header",null,React.createElement("h1",null,title),children);',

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
const entry='app/asset-discovery/recently-advertised-client';add(entry);
const fontCSS="@font-face{font-family:DiscoveryFixture;src:url(data:font/woff;base64,"+fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64')+") format('woff');font-weight:100 900;} :root{--font-body:DiscoveryFixture;--font-heading:DiscoveryFixture} body{font-family:DiscoveryFixture,Arial,sans-serif!important}";
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const appCode='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}'+
 'const Component=require('+JSON.stringify(entry)+').default;ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(Component,{compactAppMode:window.compact}));';

const archivedTrailer = {
  id: 'trailer', pinned: false, title: '3 Ton Tip Trailer', type: 'Equipment', province: 'Western Cape',
  advertiserName: 'Skimmelkrans Boerdery', publishedAtIso: '2026-07-26T12:00:00Z',
  priceExVat: 15000, status: 'ended', statusLabel: 'Advert ended', contactEligible: false,
  year: '', usage: '', condition: '', description: '', imageUrls: [], marketplaceHref: null,
};

(async()=>{const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});try{const page=await browser.newPage();await page.setCacheEnabled(false);const errors=[];let failPhoto=false;page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);let consent=false;
let pinned = false, archiveFailure = false;
page.on('request',r=>{
if(r.url().endsWith('/api/asset-discovery/pins')) {
  const body = JSON.parse(r.postData());
  assert.equal(body.tab,'adverts');
  pinned = body.pinned;
  return r.respond({contentType:'application/json',body:'{"ok":true}'});
}
if(archiveFailure && r.url().includes('archiveId=trailer')) return r.respond({status:503,body:'Unavailable'});
if(r.url().includes('archiveId=trailer')) return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,archive:consent?{
  imageUrls:['/original.png','/second.png'],phone:'082 123 4567',number:'27821234567',email:'sales@example.com',
}:null})});
if(r.url().includes('/api/'))return r.respond({contentType:'application/json',body:JSON.stringify({ok:true,access:{authenticated:true,canContact:true,identityVisible:true,reason:'allowed'},adverts:[{id:'a',pinned,title:'Year Unknown Valley 3-Tower + Overhang · 2022 · 14 056 hours · Used',year:'2022',usage:'14\u00a0056 hours',priceExVat:275000,marketplaceHref:'/marketplace/browse?listing=valley',description:'Valley 4 Tower + Overhang. Maintenance completed.',condition:'used',status:'available',imageUrls:['/one.png','/two.png'],publishedAtIso:'2026-01-01',contactEligible:false},archivedTrailer],pagination:{totalItems:2,totalPages:1,page:1,rangeStart:1,rangeEnd:2},summary:{allCount:2,activeCount:1,historicalCount:1,years:[2026],totalAdverts:2,advertiserCount:1,provinceCount:1}})});if(r.url().endsWith('.png'))return failPhoto?r.respond({status:503,body:'Unavailable'}):r.respond({headers:{'Cache-Control':'no-store'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#528c68"/></svg>'});return r.respond({contentType:'text/html',body:'<html><body></body></html>'})});for(const width of [1440,390,320]){await page.setViewport({width,height:950});await page.goto('https://discovery.test/');await page.evaluate(()=>history.replaceState(null,''));await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial}#app{padding:24px}'+fontCSS+fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8')+sheets.join('\n')+'</style><div id="app"></div><div id="aim4price-website-overlays"></div>');if(width===1440){
  const lead=JSON.parse(modules['app/leads/page.module.css'].slice('module.exports='.length));
  await page.$eval('#app',(el,styles)=>el.classList.add(...styles),[lead.leadsPage,lead.dealerOwnerParity,JSON.parse(modules['app/asset-discovery/page.module.css'].slice('module.exports='.length)).shell]);
}
await page.evaluate(v=>window.compact=v,width<500);await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:appCode});await page.waitForSelector('button[aria-controls="recent-advert-a"]');const rowText=await page.$eval('[data-discovery-card]',e=>e.textContent);
await page.waitForSelector('[data-discovery-card]');
const modal='dialog[open][aria-labelledby="discovery-criteria"]';
await page.click('button[aria-label="Filters"]');
await page.waitForSelector(modal,{visible:true,timeout:3000});
await page.type(modal+' input[aria-label$="VAT) maximum"]','45000');
const priceFilter=page.waitForResponse(r=>r.url().includes('maxPrice=45000'),{timeout:5000});
await page.click(modal+' button[type="submit"]');
await priceFilter;
const cleared=page.waitForResponse(r=>r.url().includes('/api/asset-discovery/recently-advertised')&&!r.url().includes('maxPrice'),{timeout:5000});
await page.click('aria/Clear all[role="button"]');
await cleared;
await page.waitForSelector('[data-discovery-card]');
for (const state of [true, false]) {
  await page.click('[data-discovery-card] button[aria-pressed]');
  await page.waitForSelector('[data-discovery-card][data-pinned="'+state+'"] button[aria-controls="recent-advert-a"]');
  assert.equal(await page.$('#recent-advert-a'), null);
  if (state) assert.equal(await page.$eval('[data-discovery-card]', el => getComputedStyle(el).backgroundColor),'rgb(255, 235, 235)');
}
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Advert list fits '+width);
const cards='section[aria-label="Advert status filters"] button';
assert.equal(await page.$$eval(cards,buttons=>buttons.length),3);
assert.deepEqual(await page.$$eval('[data-discovery-card] [data-active]',els=>els.map(el=>el.innerText)),['Active','Ended']);
await page.screenshot({path:"/tmp/adlist-"+width+".png",fullPage:true});
assert(rowText.includes('Used'));
assert(!rowText.includes('Year Unknown'));
// Open during the debounce window. The matching result must stay open.
const searchComplete = page.waitForResponse(r => r.url().includes('search=Valley'));
await page.evaluate(() => {
  const field = document.querySelector('input[type="search"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Valley');
  field.dispatchEvent(new Event('input', {bubbles:true}));
  document.querySelector('button[aria-controls="recent-advert-a"]').click();
});
await page.waitForSelector('button[aria-label="Next photo"]');
await searchComplete;
await page.waitForSelector('section[aria-label="Advertised assets"][aria-busy="false"]');
assert(await page.$('#recent-advert-a'), 'Search refresh must keep the matching advert open');
const panel = '#recent-advert-a';
const layout = await page.$eval(panel, dialog => {
  const bounds = dialog.getBoundingClientRect();
  const listing = dialog.querySelector('a[href*="listing=valley"]').getBoundingClientRect();
  const photo = dialog.querySelector('img').getBoundingClientRect();
  return {
    title: dialog.querySelector('h2').textContent,
    facts: [...dialog.querySelectorAll('dl dd')].map(value => value.textContent),
    fits: dialog.scrollWidth <= dialog.clientWidth && bounds.right <= innerWidth + 1,
    listingVisible: listing.top >= bounds.top && listing.bottom <= Math.min(innerHeight, bounds.bottom),
    listingAbovePhoto: listing.bottom <= photo.top,
  };
});
assert.equal(layout.title, 'Valley 3-Tower + Overhang');
assert.deepEqual(layout.facts, ['2022','14\u00a0056 hours','Used']);
assert.ok(layout.fits && layout.listingVisible, 'Listing action is visible at '+width);
if(width<500) assert.ok(layout.listingAbovePhoto, 'Offer and listing action precede the mobile gallery');
assert((await page.$eval('#recent-advert-a',e=>e.textContent)).includes('The title says 3 and the advert description says 4.'));
await page.click('button[aria-label="Next photo"]');assert((await page.$eval('#recent-advert-a img',e=>e.src)).endsWith('/two.png'));await page.click('button[aria-label="Open Valley 3-Tower + Overhang photo 2"]');await page.waitForSelector('button[aria-label="Close asset photos"]');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));assert(await page.$('#recent-advert-a'));failPhoto=true;
await page.click('button[aria-label="Previous photo"]');
await page.waitForFunction(()=>document.querySelector('#recent-advert-a')?.textContent.includes('Photo unavailable'));
assert.equal(await page.$$eval('#recent-advert-a button',buttons=>buttons.some(button=>button.textContent==='Open photo'&&!button.disabled)),false);
assert(await page.$eval('#recent-advert-a [role="status"]',e=>{const stage=e.parentElement.getBoundingClientRect(), retry=e.querySelector('button').getBoundingClientRect();return retry.top>=stage.top&&retry.bottom<=stage.bottom&&e.scrollHeight<=e.clientHeight;}),'Photo error and Retry photo fit inside the visible stage');
await page.screenshot({path:'/tmp/recent-unavailable-'+width+'.png',fullPage:true});
failPhoto=false;
await page.evaluate(()=>[...document.querySelectorAll('#recent-advert-a button')].find(e=>e.textContent==='Retry photo').click());
await page.waitForFunction(()=>{const image=document.querySelector('#recent-advert-a img');return image?.complete&&image.naturalWidth>0});
await page.click('button[aria-label="Open Valley 3-Tower + Overhang photo 1"]');
await page.waitForSelector('button[aria-label="Close asset photos"]');
await page.keyboard.press('Escape');
await page.waitForFunction(()=>!document.querySelector('button[aria-label="Close asset photos"]'));
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('#recent-advert-a'));
await page.click('button[aria-controls="recent-advert-trailer"]');
await page.waitForSelector('#recent-advert-trailer');
const archived = await page.$eval('#recent-advert-trailer', dialog => ({
  text: dialog.textContent,
  date: dialog.querySelector('time')?.dateTime,
  hasMedia: !!dialog.querySelector('img, [aria-label="Next photo"]') || dialog.textContent.includes('No photos available'),
  hasListing: !!dialog.querySelector('a[href*="listing="]'),
  fits: dialog.scrollWidth <= dialog.clientWidth && dialog.getBoundingClientRect().right <= innerWidth + 1,
}));
assert(archived.text.includes('Advertised price') && archived.text.includes('Advert ended'));
assert(archived.text.includes('Skimmelkrans Boerdery') && archived.text.includes('Western Cape'));
assert.equal(archived.date, '2026-07-26T12:00:00Z');
assert(archived.fits && !archived.hasMedia && !archived.hasListing);
await page.keyboard.press('Escape');
await page.waitForSelector('#recent-advert-trailer',{hidden:true});
consent=true;
archiveFailure=true;
await page.click('button[aria-controls="recent-advert-trailer"]');
const archivePanel='#recent-advert-trailer';
await page.waitForSelector(archivePanel+' [role="status"] button');
assert.equal(await page.$(archivePanel+' a[href^="tel:"]'),null);
archiveFailure=false;
await page.click(archivePanel+' [role="status"] button');
await page.waitForSelector(archivePanel+' a[href="tel:+27821234567"]');
assert(await page.$(archivePanel+' a[href="mailto:sales@example.com"]'));
assert(await page.$(archivePanel+' a[href^="https://wa.me/27821234567?"]'));
assert(await page.$eval(archivePanel,el=>el.scrollWidth<=el.clientWidth+1));
await page.waitForSelector(archivePanel+' img[src="/original.png"]');
await page.screenshot({path:'/tmp/historical-'+width+'.png'});
await page.click(archivePanel+' button[aria-label="Next photo"]');
await page.waitForSelector(archivePanel+' img[src="/second.png"]');
await page.keyboard.press('Escape');
await page.waitForSelector(archivePanel,{hidden:true});
consent=false;
await Promise.all([page.waitForResponse(r=>r.url().includes('archiveId=trailer')),page.click('button[aria-controls="recent-advert-trailer"]')]);
await page.waitForSelector(archivePanel);
assert.equal(await page.$(archivePanel+' img, '+archivePanel+' a[href^="tel:"]'),null);
await page.keyboard.press('Escape');
await page.waitForSelector(archivePanel,{hidden:true});
async function filter(click,query){
  await page.waitForSelector(click,{visible:true});
  const loaded=page.waitForResponse(r=>r.url().includes('/recently-advertised?') && r.url().includes(query));
  await Promise.all([loaded,page.click(click)]);
  await page.waitForSelector('[aria-busy="false"] [data-discovery-card]');
}
await filter(cards+':last-child','status=historical');
assert.equal(await page.$eval('[aria-haspopup="listbox"]',el=>el.textContent.trim()),'Historical adverts');
await page.click('aria/Date advertised[role="button"]');
await filter('aria/Last 30 days[role="option"]','status=historical&period=30');
await page.click('aria/Advert status[role="button"]');
await filter('aria/Active adverts[role="option"]','status=available&period=30');
assert(await page.$(cards+':nth-child(2)[aria-pressed="true"]'));
await page.waitForFunction(()=>history.state?.['discovery:adverts']?.filters.status==='available');
await page.evaluate(()=>{ document.getElementById('app').replaceWith(Object.assign(document.createElement('div'),{id:'app'})); });
await Promise.all([
  page.waitForResponse(r=>r.url().includes('status=available&period=30')),
  page.addScriptTag({content:'(()=>{'+appCode+'})()'}),
]);
await page.waitForSelector(cards+':nth-child(2)[aria-pressed="true"]');
assert.equal(await page.$eval('aria/Date advertised[role="button"]',el=>el.textContent.trim()),'Last 30 days');
}assert.deepEqual(errors,[]);console.log('PASS Advertised assets status cards, date filters, capitalized condition, multiple photos, navigation and modal Escape and failure/retry at 1440, 390 and 320.');}finally{await browser.close()}})();
