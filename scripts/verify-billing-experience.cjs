/* Customer billing and email visual checks with synthetic data; no real email or account writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={
 'lib/sharing-foundation':'exports.sharingPlan=async()=>"desktop";',
 'lib/guest-enquiry-credits':'exports.guestCreditLimit=()=>null;',
 'lib/guest-business-access':'exports.getGuestViewer=async()=>null;',
 'components/AppHeader':'module.exports=()=>null;',
 'lib/account-access':'exports.getAccountAccess=async()=>({isActive:false,isAdmin:false});',
 'lib/account-profile':'exports.getAccountProfile=async()=>({accountType:"owner"});',
 'lib/auth-session':'exports.getAnyServerSession=async()=>globalThis.fixtureAnonymous?null:({user:{id:"test",email:"customer@example.test"}});',
 'lib/middleman-account':'exports.isMiddlemanAccountSubtype=()=>false;'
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

add('components/GuestEnquiryAccess');
add('app/pricing/pricing-content');
add('app/account/owner-trial/owner-subscription-options');
add('app/tutorials/tutorial-library');
add('app/business/join/page');
add('app/auth/page');
add('components/StepActionStyles');
add('app/account/account-invoices');
add('app/billing/billing-overview');
add('app/account/account-modal-scroller');
add('app/pending-payment/PendingAccessClient');
add('components/asset-register/TrialRegisterGuide');
add('components/AppPatternBackground');
add('components/AppFooter.module.css');
add('components/HoverLabels');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="react-dom")return ReactDOM;if(name==="next/image")return ({priority,unoptimized,...props})=>React.createElement("img",props);if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';

function loadNode(file,deps={}){const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const module={exports:{}};Function('require','module','exports',code)(id=>id in deps?deps[id]:require(id),module,module.exports);return module.exports;}
const shared=loadNode('lib/billing-shared.ts', {'./email-brand': loadNode('lib/email-brand.ts')});
const report=loadNode('lib/billing-report.ts',{'./billing-shared':shared,'./report-theme':loadNode('lib/report-theme.ts')});
const template=loadNode('lib/billing-email-template.ts',{'./billing-shared':shared,'./billing-report':report,'./email-brand':loadNode('lib/email-brand.ts')});
const publicOrigin = loadNode('lib/public-site-origin.ts', {'./public-site-url': loadNode('lib/public-site-url.ts')});
const resetEmail=loadNode('lib/email.ts',{'./public-site-origin':publicOrigin,'./sharing-foundation':{recordSharingUsage:async()=>{}},'./email-brand':loadNode('lib/email-brand.ts'),'./external-share-permissions':loadNode('lib/external-share-permissions.ts')});
const invoice={id:'10000000-0000-4000-8000-000000000001',userId:'owner',number:'A4P-2026-000001',status:'issued',customer:{name:'Example Customer',businessName:'Example Farming',email:'customer@example.test',address:'George'},lines:[{description:'Monthly account subscription',quantity:1,unitCents:39900,totalCents:39900}],totalCents:39900,paidCents:0,dueDate:'2026-09-27',issuedAt:'2026-09-26T10:00:00Z',note:'',version:2};
const offers = [[9900,99900],[20625,209900],[39900,399900]].flatMap((rates, i) =>
 ['monthly','annual'].map((interval, j) => ({
   key:'owner-band-'+(i+1)+'-'+interval, accountType:'owner', enabled:true, amountCents:rates[j], version:11+j, interval,
 })));
const businessPlans = ['monthly','annual'].map(interval => ({
 key:'business-standard-'+interval,accountType:'business',enabled:true,amountCents:interval==='monthly'?19900:199900,interval,
}));
const evidence=path.join(root,'.next/billing-experience-validation');fs.mkdirSync(evidence,{recursive:true});
(async()=>{
 const html=await report.buildBillingInvoiceHtml(invoice);
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),headless:true,pipe:true,ignoreDefaultArgs:["--hide-scrollbars"],args:["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
 try{
  const page=await browser.newPage();let verificationRequests=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  let ownerFixture = null;
  const ownerSignupCases = {
    'signup-owner': 'accountType=owner&offer=free',
    'signup-owner-software': 'accountType=owner&offer=owner-band-2-monthly&estimate=owner-band-2-monthly.self.self.none',
    'signup-owner-upload': 'accountType=owner&offer=owner-band-1-monthly&estimate=owner-band-1-monthly.assisted.self.none',
    'signup-owner-admin': 'accountType=owner&offer=owner-band-2-monthly&estimate=owner-band-2-monthly.self.10.none',
    'signup-owner-quote': 'accountType=owner&offer=owner-band-3-annual&estimate=owner-band-3-annual.self.custom.none',
    'signup-owner-paid': 'accountType=owner&offer=owner-band-1-monthly&estimate=owner-band-1-monthly.assisted.2.none',
    'signup-owner-held': 'accountType=owner&offer=owner-band-2-annual&estimate=owner-band-2-annual.visit.5.none',
    'signup-owner-invite': 'invite=example',
    'signup-owner-direct': '',
    'signup-owner-no-trial': '',
    'signup-owner-disabled': 'accountType=owner&offer=owner-band-3-monthly',
    'signup-owner-invalid': 'accountType=owner&offer=owner-band-1-monthly&estimate=owner-band-1-annual.assisted.2.none',
  };
  const planImages=['/home/digital-hilux.webp','/home/business-individual.webp','/home/business-team.webp'];
  page.on('request',request=>{const url=request.url();
   if (planImages.some(src=>url==='https://billing.test'+src)) {
     return request.respond({contentType:'image/webp',body:fs.readFileSync(path.join(root,'public',new URL(url).pathname))});
   }
   if(ownerFixture){
     if(url.endsWith('/api/billing/plans')) return request.respond({contentType:'application/json',body:JSON.stringify({
       billingHeld:ownerFixture.held, plans:offers.map(plan=>plan.key==='owner-band-3-monthly'?{...plan,enabled:false}:plan), terms:{trial_days:ownerFixture.trialDays,version:7,monthly_credits:500},
     })});
     if(url.endsWith('/api/auth/sign-up/email')){
       ownerFixture.signups.push(JSON.parse(request.postData()));
       return request.respond({contentType:'application/json',body:'{"ok":true}'});
     }
     if(url.endsWith('/api/auth/send-verification-email')){
       ownerFixture.verifications.push(JSON.parse(request.postData()));
       return request.respond({status:ownerFixture.verifications.length===1?503:200,contentType:'application/json',body:'{}'});
     }
   }
   if(url.endsWith('/api/billing/plans'))return request.respond({status:503,contentType:'application/json',body:'{}'});if(url.endsWith('/api/auth/sign-up/email')){const payload=JSON.parse(request.postData());assert.equal(payload.accountType,'business');assert.equal(payload.accountSubtype,'contributor');assert.equal(payload.acceptedTerms,true);return request.respond({contentType:'application/json',body:'{"ok":true}'});}if(url.endsWith('/api/auth/send-verification-email'))return request.respond({status:++verificationRequests%2?503:200,contentType:'application/json',body:'{}'});if(url.endsWith('/api/guest-access'))return request.respond({contentType:'application/json',body:'{"ok":true}'});if(url.startsWith('https://billing.test/asset-share/'))return request.respond({contentType:'text/html',body:'<h1>Shared enquiry</h1>'});if(url.endsWith('/api/auth/sign-out')){assert.equal(request.method(),'POST');return request.respond({contentType:'application/json',body:'{}'});}if(url.endsWith('/api/auth/get-session'))return request.respond({contentType:'application/json',body:'null'});if(new URL(url).origin==='https://billing.test'&&new URL(url).pathname==='/auth')return request.respond({contentType:'text/html',body:'<h1>Login</h1>'});if(url.includes('/brand/invoice-drop-hero.webp'))return request.respond({contentType:'image/webp',body:fs.readFileSync(path.join(root,'public/brand/invoice-drop-hero.webp'))});if(url.includes('/brand/atasset-icon.png'))return request.respond({contentType:'image/png',body:fs.readFileSync(path.join(root,'public/brand/atasset-icon.png'))});if(url.includes('/api/billing/invoices/'))return request.respond({contentType:'text/html',body:html});if(url.includes('/api/billing/invoices?'))return request.respond({contentType:'application/json',body:JSON.stringify({invoices:Array.from({length:8},(_,i)=>({...invoice,id:invoice.id.slice(0,-1)+i,number:'A4P-2026-00000'+(i+1)})),total:8,preparing:false})});if(url.startsWith('data:'))return request.continue();if(url==='https://billing.test/')return request.respond({contentType:'text/html',body:'<html></html>'});return request.abort();});
  const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
  for(const width of [390,1440]){
   await page.setViewport({width,height:1000});
   for(const mode of ['tutorials','guest','pricing','business-join','business-register',...Object.keys(ownerSignupCases),'trial-register','signup-business','switch','account','billing','suspended','suspended-unlinked','suspended-void','pending']){
    await page.goto('https://billing.test/');
    await page.setContent('<style>@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+')}*{box-sizing:border-box}body{margin:0;font:16px Montserrat,Arial,sans-serif;background:#f2f6f3;--website-design-vw:1vw;--website-design-vh:12px;--shell-narrow-width:min(calc(100% - 32px),1100px);--website-visible-height:100dvh;--text-strong:#173c32;--modal-backdrop-color:rgba(12,32,26,.58);--modal-backdrop-filter:blur(7px)}button,input,textarea{font:inherit}'+sheets.join('\n')+'</style><div id="app"></div>');
    await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
    if(mode==='trial-register'){
     await page.addScriptTag({content:runtime+`
       globalThis.actions=[];
       ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(
         require("components/asset-register/TrialRegisterGuide").default,
         {endsAt:"2031-01-31T12:00:00Z",onAdd:entry=>actions.push(entry)}));
     `});
     await page.waitForSelector('#trial-register-title');
     assert.match(await page.$eval('time',e=>e.textContent),/31 January 2031/);
     assert.equal(await page.$eval('a',e=>e.pathname),'/contact-us');
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
     for(const label of ['Add an asset','Upload a list','Type or paste a list']){
      await page.$$eval('button',(buttons,label)=>buttons.find(b=>b.textContent===label).click(),label);
     }
     assert.deepEqual(await page.evaluate(()=>globalThis.actions),['one','file','edit']);
     await page.screenshot({path:path.join(evidence,'trial-register-'+width+'.png')});
     assert.deepEqual(errors,[]);
     continue;
    }
    const account='const styles=require("app/account/page.module.css");const child=React.createElement(require("app/account/account-invoices").default);ReactDOM.createRoot(document.getElementById("app")).render(React.createElement("section",{className:[styles.modalCard,styles.accountActionModalCardNarrow,styles.accountScrollableModalCard,styles.passwordModalCard,styles.billingModal].join(" "),style:{width:"min(760px,calc(100% - 32px))",margin:"32px auto",maxHeight:"850px",background:"white",borderRadius:"12px",overflow:"hidden"}},React.createElement(require("app/account/account-modal-scroller").default,{label:"Invoice list"},React.createElement("div",{className:styles.modalHeader},React.createElement("h2",null,"Your invoices"),React.createElement("p",null,"View your invoices and recorded payments.")),child)));';
    const suspended='const footerStyles=require("components/AppFooter.module.css");ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(React.Fragment,null,React.createElement(require("components/AppPatternBackground").default,null,React.createElement(require("app/pending-payment/PendingAccessClient").default,'+JSON.stringify({email:'customer@example.test',statusLabel:mode==='pending'?'Pending approval':'Suspended',isSuspended:mode!=='pending',suspension:mode==='suspended-unlinked'||mode==='pending'?null:{reason:'Payment remains outstanding. Please settle the linked invoice and contact atASSET so we can review your access.',invoice:mode==='suspended-void'?{...invoice,status:'void'}:invoice}})+')),React.createElement("footer",{className:footerStyles.footer},React.createElement("div",{className:footerStyles.footerDock},"Footer"))));';
    const billing='ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(require("app/billing/billing-overview").default,'+JSON.stringify({invoices:[invoice,{...invoice,id:invoice.id.slice(0,-1)+'2',number:'A4P-2026-000002',paidCents:39900}],total:2,page:1,preparing:false})+'));';
    const switchPage='require("app/auth/page").default({}).then(view=>ReactDOM.createRoot(document.getElementById("app")).render(view));';
    ownerFixture = Object.hasOwn(ownerSignupCases,mode) ? {
      held:mode==='signup-owner-held',trialDays:mode==='signup-owner-no-trial'?0:21,signups:[],verifications:[]
    } : null;
    if(mode==='signup-owner' || mode==='signup-owner-paid')await page.evaluate(isDefault=>{
      document.documentElement.dataset.background='dark';
      if(isDefault)document.documentElement.dataset.backgroundDefault='true';
    },mode==='signup-owner');
    if(mode.startsWith('signup-'))await page.evaluate(query=>history.replaceState(null,'','/auth?'+query+'#signup'),ownerSignupCases[mode]??'accountType=business');
    await page.evaluate(anonymous=>{globalThis.fixtureAnonymous=anonymous;},mode==='business-join'||mode==='business-register');
    await page.addScriptTag({content:runtime+(mode==='tutorials'?'ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(require("app/tutorials/tutorial-library").default));':mode==='pricing'?'globalThis.fixturePricingRoot=ReactDOM.createRoot(document.getElementById("app"));fixturePricingRoot.render(React.createElement(require("app/pricing/pricing-content").default,{signedIn:false,initialAudience:null,freeBusinessCredits:500,trialDays:21,offers:'+JSON.stringify([...offers,...businessPlans])+'}));':mode==='business-join'||mode==='business-register'?'require("app/business/join/page").default('+JSON.stringify({searchParams:{mode:mode==='business-register'?'account':undefined,businessType:width===390?'insurance-services':undefined}})+').then(view=>ReactDOM.createRoot(document.getElementById("app")).render(view));':mode.startsWith('signup-')?'ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(require("app/auth/auth-client").default));':mode==='guest'?'ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(require("components/GuestEnquiryAccess").default,{returnTo:"/asset-share/'+ 't'*43 +'"}));':mode==='switch'?switchPage:mode==='account'?account:mode==='billing'?billing:suspended)});
    if(mode==='account'||mode==='suspended')await page.waitForFunction(()=>document.body.textContent.includes('A4P-2026-000001'));else await page.waitForSelector('h1');
    if(mode==='suspended-unlinked'||mode==='suspended-void'){assert.equal(await page.$('button[aria-label="Open invoice"]'),null);assert.equal(await page.$('iframe'),null);assert.match(await page.$eval('h1',e=>e.textContent),/temporarily paused/);}
    if(mode==='pending'){
     assert.equal(await page.$eval('h1',e=>e.textContent),'Pending approval');
     assert.equal(await page.$eval('a[href="/billing"]',e=>e.textContent.includes('View invoices')),true);
     assert.doesNotMatch(await page.$eval('main',e=>e.textContent),/Back to home|Contact atASSET/);
    }
    if(mode==='billing'){
     assert.equal(await page.$$eval('article',els=>els.length),2);
     await page.$$eval('button',els=>els.find(e=>e.textContent==='View invoice').click());
     await page.waitForSelector('dialog[open] a[download]');
     await page.keyboard.press('Escape');
    }
    if(mode==='account'){
     assert.equal(await page.$$eval('button[aria-expanded]',els=>els.length),8);
     assert.equal(await page.$$eval('button[aria-expanded]',els=>els.every(e=>e.getAttribute('aria-expanded')==='true')),true);
     await page.click('button[aria-expanded]');assert.equal(await page.$eval('button[aria-expanded]',e=>e.getAttribute('aria-expanded')),'false');
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Expand all').click());assert.equal(await page.$$eval('button[aria-expanded]',els=>els.every(e=>e.getAttribute('aria-expanded')==='true')),true);
     const scroll=await page.$eval('[aria-label="Invoice list"]',e=>({overflow:getComputedStyle(e).overflowY,scrollable:e.scrollHeight>e.clientHeight}));assert.equal(scroll.overflow,'auto');assert.equal(scroll.scrollable,true);
     await page.waitForFunction(()=>{const rail=document.querySelector('[class*="accountModalScrollRailVisible"]');return rail && Number(getComputedStyle(rail).opacity)>0});
     await page.screenshot({path:path.join(evidence,'account-expanded-'+width+'.png'),fullPage:true});
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Collapse all').click());
    }
    if(mode==='suspended'){assert.equal(await page.$('iframe'),null);await page.click('button[aria-label="Open invoice"]');await page.waitForSelector('dialog[open] a[download]');assert.equal(await page.$eval('iframe',e=>e.getAttribute('sandbox')),'');assert.match(await page.$eval('a[download]',e=>e.href),/10000000-0000-4000-8000-000000000001/);await page.$eval('iframe',e=>e.scrollIntoView());const frame=await (await page.$('iframe')).contentFrame();await frame.waitForSelector('.assetReportPage');await frame.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
    if(mode==='suspended'){await page.screenshot({path:path.join(evidence,'suspension-preview-'+width+'.png'),fullPage:true});await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Open invoice');}
    await page.evaluate(()=>document.fonts.ready);
    if(mode.startsWith('suspended')||mode==='pending'){
     const layout=await page.evaluate(()=>{const footer=document.querySelector('footer');const hero=document.querySelector('[data-account-access-page] > section');return {display:getComputedStyle(footer).display,footerTop:footer.getBoundingClientRect().top+scrollY,heroBottom:hero.getBoundingClientRect().bottom+scrollY,height:innerHeight};});
     assert.notEqual(layout.display,'none');
     assert.ok(Math.abs(layout.footerTop-layout.heroBottom)<1,'Footer must meet the hero without a gap');
     assert.ok(layout.footerTop>=layout.height-1,'Footer must sit below the initial viewport');
     await page.$eval('footer',e=>e.scrollIntoView());
     assert.ok(await page.$eval('footer',e=>e.getBoundingClientRect().top<innerHeight),'Footer remains reachable by scrolling');
     await page.evaluate(()=>scrollTo(0,0));
    }
    if(mode==='pending')assert.notEqual(await page.$eval('footer',e=>getComputedStyle(e).display),'none');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,mode+' fits '+width);
    await page.screenshot({path:path.join(evidence,mode+'-'+width+'.png'),fullPage:true});
    if(mode==='tutorials'){
     const features='nav[aria-label="Owner features"] button';
     assert.equal(await page.$$eval(features,els=>els.length),43);
     assert.equal(await page.$$eval(features,els=>els.some(e=>e.textContent.includes('Received assets'))),false);
     assert.equal(await page.$$eval(features,els=>els.some(e=>/invoice drop/i.test(e.textContent))),false);
     assert.equal(await page.$$eval(features,els=>els.some(e=>/Field Manager|atASSET Manager/.test(e.textContent))),false,'Retired app is not offered');
     assert.equal(await page.$$eval(features,els=>els.filter(e=>e.textContent.includes('Use atASSET on your phone')).length),1,'One guide to the shared mobile website');
     assert.equal(await page.$eval('#owner-feature-title',e=>e.textContent),'Welcome to atASSET.');
     if(width>=1000)assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('aside').getBoundingClientRect().height-document.querySelector('#owner-feature-panel').getBoundingClientRect().height)<2),'Welcome and list have equal heights');
     await page.screenshot({path:path.join(evidence,'owner-welcome-'+width+'.png'),fullPage:false});
     assert.ok(await page.$('[aria-label="Introduction video not yet available"]'));
     assert.deepEqual(await page.$$eval(features,els=>els.map(e=>Number(e.firstElementChild.textContent))),Array.from({length:43},(_,i)=>i+1));
     await page.$$eval(features,els=>els[0].click());
     assert.match(await page.$eval('#owner-feature-title',e=>e.textContent),/How do I start/);
     if(width>=1000)assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('aside').getBoundingClientRect().height-document.querySelector('#owner-feature-panel').getBoundingClientRect().height)<2),'Feature and list have equal heights');
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Welcome · Start here').click());
     assert.equal(await page.$eval('#owner-feature-title',e=>e.textContent),'Welcome to atASSET.');
     await page.$$eval(features,els=>els[0].click());
     assert.ok(await page.$('[aria-label="Video not yet available"]'));
     assert.equal(await page.$('video'),null,'No empty video players');
     const list=await page.$eval('nav[aria-label="Owner features"]',e=>({scrolls:e.scrollHeight>e.clientHeight,overflow:getComputedStyle(e).overflowY}));
     assert.ok(list.scrolls && list.overflow==='auto','Feature list scrolls independently');
     assert.ok(await page.$$eval(features,els=>els.every(e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.scrollWidth<=e.clientWidth)),'Feature labels fit on one line');
     await page.$$eval(features,els=>els[els.length-1].click());
     await page.click('[aria-controls="feature-guide"]');
     assert.equal(await page.$eval('#feature-guide',e=>e.hidden),false);
     await page.click('[aria-controls="feature-example"]');
     assert.equal(await page.$eval('#feature-guide',e=>e.hidden),true,'Only one explanation opens at a time');
     assert.equal(await page.$eval('#feature-example',e=>e.hidden),false);
     await page.screenshot({path:path.join(evidence,'owner-guide-'+width+'.png'),fullPage:false});
     await page.type('#tutorial-search','maintenance');
     const matches=await page.$$eval(features,els=>els.length);
     assert.ok(matches>0&&matches<43);
     await page.$eval('#tutorial-search',e=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,'no-such-guide-xyz');e.dispatchEvent(new Event('input',{bubbles:true}));});
     await page.waitForFunction(()=>document.body.textContent.includes('No matching features'));
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Show all features').click());
     assert.equal(await page.$$eval(features,els=>els.length),43);
     assert.equal(await page.$$eval(features,els=>els.some(e=>/Field Manager|atASSET Manager/.test(e.textContent))),false,'Retired app is not offered');
     assert.equal(await page.$$eval(features,els=>els.filter(e=>e.textContent.includes('Use atASSET on your phone')).length),1,'One guide to the shared mobile website');
     await page.click('[aria-label="Choose feature category"]');
     await page.$$eval('[role="option"]',els=>els.find(e=>e.textContent.includes('Getting started')).click());
     assert.equal(await page.$$eval(features,els=>els.length),3);
     await page.$$eval(features,els=>els[1].click());
     assert.equal(await page.$$eval(features,els=>els[1].getAttribute('aria-current')),'true');
     await page.click('[aria-label="Choose feature category"]');
     await page.$$eval('[role="option"]',els=>els.find(e=>e.textContent.includes('All features')).click());
     await page.$$eval(features,els=>els[0].click());
     await page.evaluate(()=>scrollTo(0,0));
     assert.doesNotMatch(await page.$eval('#app',e=>e.textContent),/[→↗←]/,'No decorative arrows');
     if(width>=1000)assert.ok(await page.$eval('#owner-feature-panel',e=>e.getBoundingClientRect().bottom<=innerHeight),'Collapsed panel fits desktop viewport');
     await page.screenshot({path:path.join(evidence,'owner-videos-'+width+'.png'),fullPage:false});
     await page.evaluate(()=>{require('app/tutorials/tutorial-content').ownerIntroduction.videoSrc='data:video/mp4;base64,';});
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Welcome · Start here').click());
     assert.deepEqual(await page.$eval('video',e=>({autoplay:e.autoplay,muted:e.muted,inline:e.playsInline,controls:e.controls})),{autoplay:true,muted:true,inline:true,controls:true});
     await page.$$eval(features,els=>els[0].click());
     assert.equal(await page.$('video'),null,'Selecting a feature unmounts the introduction');
     // Synthetic video URL exercises modal behaviour before real recordings exist.
     await page.evaluate(()=>{require('app/tutorials/tutorial-content').tutorials[0].videoSrc='data:video/mp4;base64,';});
     await page.$$eval(features,els=>els[1].click());
     await page.$$eval(features,els=>els[0].click());
     await page.click('button[aria-haspopup="dialog"]');
     await page.waitForSelector('dialog[open] video');
     await page.keyboard.press('Escape');
     await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
     assert.match(await page.evaluate(()=>document.activeElement.textContent),/Watch video/);
     await page.click('button[aria-haspopup="dialog"]');
     await page.$$eval('dialog button',els=>els.find(e=>e.textContent==='Close video').click());
     assert.equal(await page.$('dialog[open]'),null);

    }
    if(mode==='pricing'){
     await page.evaluate(() => ReactDOM.createRoot(document.body.appendChild(document.createElement('div')))
       .render(React.createElement(require('components/HoverLabels').default)));
     await page.waitForSelector('html[data-hover-labels]');
     // Include the production document lock: body-only locking leaves the
     // website's root scrollbar visible behind an open pricing dialog.
     await page.addStyleTag({content:'html{overflow:auto;scrollbar-gutter:stable}'+fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8')});
     await page.mouse.move(0,0);
     const choices='section[aria-label="Choose your account"]';
     await page.$eval('[data-subscriptions]',async surface=>{
      await document.fonts.ready;
      await Promise.all([...surface.querySelectorAll('img')].map(img=>img.decode()));
      await Promise.all(surface.getAnimations({subtree:true}).map(a=>a.finished));
     });
     assert.equal(await page.$$eval(choices+' button img',images=>images.length),3);
     if(width===1440){
      const offsets=await page.$eval(choices,section=>{
       const dots=section.previousElementSibling.querySelectorAll('circle:not(:first-child)');
       return [...section.querySelectorAll('button')].map((card,i)=>{
        const dot=dots[i].getBoundingClientRect(),rect=card.getBoundingClientRect();
        return Math.hypot(dot.x+dot.width/2-rect.x-rect.width/2,dot.y+dot.height/2-rect.y);
       });
      });
      assert.ok(offsets.every(offset=>offset<2),'Home branches connect to the centre of each plan');
     }
     const cards=await page.$$eval(choices+' > button',els=>els.map(card=>{
       const image=card.querySelector('img');
       const title=document.getElementById(card.getAttribute('aria-labelledby'));
       const [description,price,caption]=card.getAttribute('aria-describedby').split(/\s+/).map(id=>document.getElementById(id));
       const amount=price.querySelector('strong'),benefit=caption.querySelector('strong');
       const fields=[title,description,price,caption];
       const rows=[title,description,amount,caption,benefit];
       // Count rendered lines, including soft wraps within a line of copy.
       const lines=new Set(),range=document.createRange();
       const words=document.createTreeWalker(description,NodeFilter.SHOW_TEXT);
       while(words.nextNode()){
         range.selectNodeContents(words.currentNode);
         for(const rect of range.getClientRects())if(rect.width>0)lines.add(Math.round(rect.top));
       }
       return {
         text:card.textContent,
         label:title.textContent,
         fullCard:fields.every(field=>card.contains(field)) && card.lastElementChild===caption &&
           fields.map(field=>field.textContent).join('')===card.textContent,
         src:image.getAttribute('src'),
         loaded:image.complete && image.naturalWidth>0 && image.getBoundingClientRect().height>0,
         fits:card.scrollWidth<=card.clientWidth+1 && card.scrollHeight<=card.clientHeight+1,
         lines:lines.size,
         amountSize:parseFloat(getComputedStyle(amount).fontSize),
         rows:rows.map(el=>el.getBoundingClientRect().top),
       };
     }));
     assert.deepEqual(cards.map(card=>card.src),planImages);
     assert.ok(cards.every(card=>card.loaded),'All three subscription illustrations are visible');
     assert.deepEqual(cards.map(card=>card.label),['Owner','Free Business','Paid Business']);
     assert.ok(cards.every(card=>card.fullCard),'Each card opens its own journey with no additional action row');
     assert.ok(cards.every(card=>card.fits),'Every plan fits its card');
     assert.match(cards[0].text,/Manage assets you or your business own\. Track their value, costs and maintenance\.From R99 \/ monthR999 \/ year · 1–25 active assets21-day free trial/);
     assert.match(cards[1].text,/Work with assets your clients share with you, at no monthly cost\.R0 \/ month500 action credits per monthViewing uses no credits/);
     assert.match(cards[2].text,/Manage clients and stock with your team, without action limits\.R199 \/ monthR1 999 \/ yearStaff access included/);
     if(width===1440){
      assert.deepEqual(cards.map(card=>card.lines),[3,3,3],'Each desktop description has three lines');
      assert.ok(cards.every(card=>card.rows.every((top,i)=>Math.abs(top-cards[0].rows[i])<2)),'Titles, descriptions, prices, captions and benefits align across plans');
     }
     assert.doesNotMatch(await page.$eval('[data-subscriptions]',e=>e.textContent),/✓|per client|success fees|Partner earnings|No VAT|View Owner packages|See what[’']s included|View Business plans/);
     assert.equal(await page.$(choices+' [data-choice-arrow]'),null,'Subscription cards have no forward arrows');
     assert.ok(cards.every(card=>card.amountSize>=40),'Subscription prices are prominent');

     assert.equal(await page.$('details'),null,'Detailed terms stay inside the selected journey');
     assert.equal(await page.evaluate(()=>document.body.textContent.includes('Already have an account?')),false,'Account management does not repeat beneath pricing');
     assert.equal(await page.evaluate(()=>document.body.textContent.includes('Monthly or yearly?')),false);
     assert.equal(await page.$('[data-subscriptions] a[href="/contact-us"]'),null);

     // Inspect the destinations without opening either external app.
     const visibleContacts = () => page.$$eval('[data-contact-us] button[aria-expanded]', buttons =>
       buttons.filter(button => button.getBoundingClientRect().width > 0).length);
     const checkContactHint = async previous => {
       if (width !== 1440) return;
       await page.mouse.move(0, 0);
       await page.focus(previous);
       const button = await page.$('[data-contact-us] button[aria-expanded="false"]');
       const hint = '[role="tooltip"]';
       assert.equal(await page.$(hint), null, 'No contact label at rest');
       const box = await button.boundingBox();
       await button.hover();
       await page.waitForSelector(hint, {visible:true});
       assert.equal(await page.$eval(hint, el => el.textContent), 'Contact us');
       if (!await button.evaluate(el => el.closest('[data-contact-inline]') !== null)) {
         const right = await page.$eval(hint, el => el.getBoundingClientRect().right);
         assert.ok(Math.abs(right - box.x - box.width) < 1, 'Floating label stays flush with the icon, clear of the scrollbar');
       }
       assert.deepEqual(await button.boundingBox(), box, 'The label does not move or resize the button');
       assert.equal(await button.evaluate(el => el.getAttribute('aria-expanded')), 'false', 'Hover does not open the channels');
       await page.mouse.move(0, 0);
       await page.waitForSelector(hint, {hidden:true});
       await page.keyboard.press('Tab');
       await page.waitForSelector(hint, {visible:true});
       assert.ok(await button.evaluate(el => el.matches(':focus-visible')));
       assert.equal(await page.$eval(hint, el => el.textContent), 'Contact us', 'Tab reveals the same label');
     };
     const checkContact = async (topic, label = 'Contact us') => {
       const inDialog = await page.$('[role="dialog"]') !== null;
       const panel = inDialog ? '[role="dialog"] [data-contact-us]' : '[data-contact-us]';
       const trigger = panel + ' button[aria-expanded]';
       assert.equal(await visibleContacts(), 1, 'One contact action for the current view');
       assert.equal(await page.$('[data-subscriptions] a[href="/contact-us"], [role="dialog"] a[href="/contact-us"]'), null, 'No competing link that leaves the current plan');
       assert.equal(await page.$eval(trigger, el => el.getAttribute('aria-expanded')), 'false');
       if (label === 'Contact us') {
         assert.deepEqual(await page.$eval(trigger, el => [el.getAttribute('aria-label'), el.dataset.tooltip, el.innerText.trim()]), [label, label, '']);
         assert.ok(await page.$eval(trigger, el => {
           const {width, height} = el.getBoundingClientRect();
           return width >= 44 && height >= 44 && Math.abs(width - height) < 1;
         }), 'The contact icon has a square target at least 44px wide');
       } else {
         assert.equal(await page.$eval(trigger, el => el.innerText.trim()), label, 'Package-specific actions remain labelled');
       }
       // A descendant of the dialog can still float over the backdrop.
       // Check its rendered position and click the actual screen coordinates.
       const { x, y } = await page.$eval(trigger, async el => {
         const dialog = el.closest('[role="dialog"]');
         if (el.closest('[data-contact-inline]')) el.scrollIntoView({block:'nearest'});
         const rect = el.getBoundingClientRect();
         if (dialog) {
           const box = dialog.getBoundingClientRect();
           if (rect.left < box.left || rect.right > box.right || rect.top < box.top || rect.bottom > box.bottom)
             throw Error('Contact us is outside the active dialog');
         }
         return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
       });
       await page.mouse.click(x, y);
       await page.waitForSelector(panel + ' a[href]', {visible:true});
       assert.equal(await page.$eval(trigger, el => el.getAttribute('aria-expanded')), 'true');
       assert.equal(await page.$eval(trigger, el => el.hasAttribute('data-tooltip')), false, 'The open menu needs no hint');
       const links = await page.$$eval(panel + ' a[href]', els => els.map(el => [el.textContent.trim(), el.href]));
       assert.deepEqual(links.map(([label]) => label), ['WhatsApp us', 'Email us']);
       const whatsapp = new URL(links[0][1]), email = new URL(links[1][1]);
       assert.equal(whatsapp.origin + whatsapp.pathname, 'https://wa.me/27625721650');
       assert.equal(email.protocol + email.pathname, 'mailto:hello@atasset.co.za');
       const message = whatsapp.searchParams.get('text');
       assert.equal(email.searchParams.get('body'), message, 'Both channels use the same enquiry');
       if (topic) assert.match(message, topic);
       assert.doesNotMatch(links.map(([, link]) => decodeURIComponent(link)).join(' '), /estimate=|resume=|owner-band-|business-standard-/);
       await page.keyboard.press('Escape');
       assert.equal(await page.$eval(trigger, el => el.getAttribute('aria-expanded')), 'false', 'Escape closes only the contact options');
       assert.equal(await page.$(panel + ' a[href]'), null);
       if (inDialog) {
         await page.mouse.click(x, y);
         await page.waitForSelector(panel + ' a[href]', {visible:true});
         await page.mouse.click(3, 3);
         assert.equal(await page.$eval(trigger, el => el.getAttribute('aria-expanded')), 'false', 'Tapping outside preserves the selected plan');
       }
     };
     await checkContactHint(choices + ' > button:last-child');
     await checkContact();
     assert.equal(await page.evaluate(()=>document.body.textContent.includes('Middleman access')),false);
     await page.screenshot({path:path.join(evidence,`subscription-three-options-${width}.png`),fullPage:true});
     await page.focus('section[aria-label="Choose your account"] button');await page.keyboard.press('Enter');
     const choose = async selector => { await page.$eval(selector, e => e.click()); };
     const clickText = async text => { await page.$$eval('[role="dialog"] button', (els, text) => els.find(e => e.textContent.trim() === text).click(), text); };
     const ownerClick = async text => { await page.$$eval('[data-subscriptions] button', (els,text)=>els.find(e=>e.textContent.trim()===text).click(),text); };
     const selectOption = async text => { await page.$$eval('[data-owner-options] button[aria-pressed]',(els,text)=>els.find(e=>e.textContent.includes(text)).click(),text); };
     const openPicker = async key => {
       await choose('[data-owner-help="'+key+'"]');
       await page.waitForSelector('[data-owner-options="'+key+'"]');
       assert.equal(await visibleContacts(),0,'No floating contact action over the Owner picker');
       if(key==='admin'||key==='setup'){
         assert.deepEqual(await page.$$eval('[data-owner-options] footer button',buttons=>buttons.map(e=>e.textContent)),
           ['Back to package','Use this option']);
       }
     };
     const apply = async () => { await choose('[data-owner-apply]'); await page.waitForSelector('[role="dialog"]',{hidden:true}); };
     const signupHref = () => page.$eval('[data-owner-signup]',e=>e.getAttribute('href'));
     const total = () => page.$eval('[data-owner-total]',el=>el.innerText.replace(/\s+/g,' ').trim());
     const checkOwnerLayout = async selector => {
       assert.ok(await page.$('[data-contact-us]:not([data-contact-inline]) button[aria-expanded]'));
       if (width !== 1440) return;
       assert.ok(await page.$eval(selector, el => {
         const heading = document.querySelector('#owner-package-title').getBoundingClientRect();
         const action = el.getBoundingClientRect();
         const contact = document.querySelector('[data-contact-us] button[aria-expanded]').getBoundingClientRect();
         return Math.abs(action.left + action.width / 2 - heading.left - heading.width / 2) < 2 &&
           contact.left > action.right && contact.right > innerWidth * .9 && contact.bottom > innerHeight * .8;
       }), 'The primary action is centred and Contact us floats at the bottom right');
     };
     await page.waitForSelector('[data-owner-range]');
     assert.equal(await page.$('[role="dialog"]'),null,'Owner opens a standalone package page');
     assert.equal(await page.$eval('#owner-package-title',e=>e.textContent),'Owner Packages');
     await checkContactHint('[data-owner-trial]');
     await checkContact(/Owner/i);
     assert.equal(await page.$$eval('[data-owner-range]',els=>els.length),4);
     for (const [index,expected] of [/1–25 assets.*R99 \/ month.*R999 \/ year/,/26–100 assets.*R206.25 \/ month.*R2 099 \/ year/,/101–300 assets.*R399 \/ month.*R3 999 \/ year/,/301\+ assets.*Request a quote/].entries()) {
       assert.match(await page.$eval('[data-owner-range="'+index+'"]',e=>e.textContent),expected);
     }
     assert.ok(await page.$$eval('[data-owner-range]',els=>els.every(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight)),'All four package prices fit');
     assert.match(await page.$eval('[data-owner-trial]',e=>e.textContent),/21-day/);
     assert.ok(await page.$('[data-owner-trial][href="/auth?accountType=owner&offer=free#signup"]'));
     await checkOwnerLayout('[data-owner-trial]');
     await page.$eval('[data-owner-range]', card => Promise.allSettled(card.parentElement.getAnimations({subtree:true}).map(a=>a.finished)));
     await page.screenshot({path:path.join(evidence,`owner-asset-options-${width}.png`)});
     await choose('[data-owner-range="0"]');
     await page.waitForSelector('[data-owner-signup]');
     assert.equal(await page.$eval('#owner-package-title',e=>e.textContent),'Owner Essentials');
     assert.match(await signupHref(),/offer=owner-band-1-monthly&estimate=owner-band-1-monthly.self.self.none#signup/);
     await checkOwnerLayout('[data-owner-signup]');
     assert.equal(await page.$('[data-owner-trial], [data-owner-total], [data-owner-remove-admin]'), null);
     const essentials = await page.$eval('[data-subscriptions]',e=>e.textContent);
     assert.match(essentials,/Need help uploading\?.*I’ll upload my assets.*No extra cost.*Monthly admin.*I’ll manage it myself.*No extra cost/);
     assert.doesNotMatch(essentials,/Need help managing|software invoice|Try the software free/);
     await ownerClick('What’s included?');
     await page.waitForSelector('[data-owner-options="included"]');
     assert.equal(await visibleContacts(),0);
     assert.equal(await page.$eval('[data-owner-options] footer',e=>e.textContent),'Back to package');
     assert.match(await page.$eval('[role="dialog"]',e=>e.textContent),/Asset register.*Costs and fuel.*Maintenance.*Sharing and reports/);
     await clickText('Back to package');
     await openPicker('billing');
     assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden','Pricing modal locks background scrolling');
     await choose('[data-owner-period="annual"]');
     assert.match(await page.$eval('[data-owner-period="annual"]',e=>e.textContent),/Save R189 a year/);
     await page.keyboard.press('Escape');
     await page.waitForSelector('[role="dialog"]',{hidden:true});
     assert.match(await signupHref(),/monthly.self.self/,'Cancel must discard the proposed annual selection');
     await checkContact(/Essentials.*1–25.*monthly/i);
     await openPicker('admin');
     const adminDialog = await page.$eval('[role="dialog"]',e=>e.textContent);
     assert.match(adminDialog,/How much admin help do you need each month\?/);
     assert.doesNotMatch(adminDialog,/Help me choose|How it works|Unused hours|Continue without help/);
     const adminRows = '[data-owner-options] button[aria-pressed]';
     assert.deepEqual(await page.$$eval(adminRows,buttons=>buttons.map(e=>e.innerText.replace(/\s+/g,' ').trim())),
       ['Up to 2 hours R399 / month','Up to 5 hours R899 / month','Up to 10 hours R1 599 / month','More than 10 hours Custom quote']);
     assert.ok(await page.$$eval(adminRows,buttons=>buttons.every((e,i)=>!i || e.getBoundingClientRect().top>=buttons[i-1].getBoundingClientRect().bottom)),
       'Monthly help has one option per row');
     assert.equal(await page.$('[data-owner-options] [aria-pressed="true"]'),null);
     assert.ok(await page.$('[data-owner-apply]:disabled'));
     await selectOption('Up to 5 hours');
     assert.match(await page.$eval('[data-owner-options] [aria-pressed="true"]',e=>e.textContent),/5 hours/);
     await page.screenshot({path:path.join(evidence,`owner-admin-options-${width}.png`)});
     await apply();
     assert.equal(await total(),'Monthly total R998 / month');
     await openPicker('setup');
     assert.match(await page.$eval('[data-owner-options] [aria-pressed="true"]',e=>e.textContent),/I’ll upload my assets.*Included/);
     await selectOption('I’ll send my list via WhatsApp');
     assert.match(await page.$eval('[data-owner-options] [aria-pressed="true"]',e=>e.textContent),/We’ll add your assets and attach your photos.*R250 \/ hour/);
     assert.match(await page.$eval('[data-owner-options]',e=>e.textContent),/R450 \/ hour.*R7\.50 \/ km return travel/);
     await apply();
     assert.match(await signupHref(),/owner-band-1-monthly\.assisted\.5\.none#signup/);
     assert.match(await page.$eval('[data-subscriptions]',e=>e.textContent),/I’ll send my list via WhatsApp.*R250 \/ hour.*One-off setup/);
     assert.equal(await total(),'Monthly total R998 / month','Upload help is not a monthly fee');
     assert.equal(await page.$('[data-owner-trial]'),null);
     await page.screenshot({path:path.join(evidence,`owner-combined-${width}.png`),fullPage:true});
     await openPicker('billing');
     await choose('[data-owner-period="annual"]');
     await apply();
     assert.match(await signupHref(),/owner-band-1-annual\.assisted\.5\.none#signup/);
     assert.equal(await total(),'Recurring costs R999 / year + R899 / month','Yearly software and monthly retainers stay separate');
     assert.match(await page.$eval('[data-subscriptions]',e=>e.textContent),/Save R189 a year/);
     await checkContact(/Essentials.*1–25.*yearly/i);
     await page.screenshot({path:path.join(evidence,`owner-combined-yearly-${width}.png`),fullPage:true});
     await ownerClick('Change asset range');
     await choose('[data-owner-range="1"]');
     assert.match(await signupHref(),/owner-band-2-annual\.assisted\.5\.none/,'Changing the range preserves help and billing preferences');
     assert.equal(await total(),'Recurring costs R2 099 / year + R899 / month','The summary uses the new asset range and configured price');
     await checkContact(/Growth.*26–100.*yearly/i);
     await openPicker('admin');
     await selectOption('More than 10');
     await apply();
     assert.match(await signupHref(),/owner-band-2-annual.assisted.custom.none#signup/,'Custom admin does not block software signup');
     assert.match(await page.$eval('[data-subscriptions]',e=>e.textContent),/More than 10 hours.*Custom quote/);
     assert.equal(await page.$('[data-owner-total]'),null,'No fixed total for quoted admin');
     const resumeUrl=page.url();
     await ownerClick('Change asset range');
     await choose('[data-owner-range="3"]');
     assert.equal(await page.$('[data-owner-signup]'),null);
     assert.equal(await visibleContacts(), 0, 'The Enterprise quote has a dedicated enquiry flow');
     await choose('[data-owner-quote]');
     assert.equal(await page.$('[role="dialog"]'),null,'Quote requires an exact asset count');
     await page.type('[aria-label="Exact number of active assets"]','410');
     await choose('[data-owner-quote]');
     await page.waitForSelector('[data-owner-options="quote"]');
     assert.equal(await visibleContacts(), 0, 'No duplicate contact button beside the exact-count quote');
     assert.match(await page.$eval('[data-owner-options] a',e=>decodeURIComponent(e.href)),/wa.me.*410 active assets.*remote uploading.*10 hours/s);
     await clickText('Edit request');
     await ownerClick('Email');
     await choose('[data-owner-quote]');
     await page.waitForSelector('[data-owner-options="quote"]');
     assert.match(await page.$eval('[data-owner-options] a',e=>decodeURIComponent(e.href)),/^mailto:hello@atasset.co.za.*410 active assets/);
     await page.screenshot({path:path.join(evidence,`owner-enterprise-${width}.png`)});
     await clickText('Edit request');
     await page.evaluate(({offers,resumeUrl})=>{
       history.replaceState(null,'','/pricing?resume='+new URL(resumeUrl).searchParams.get('resume'));
       fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
         key:'owner-resume',signedIn:false,billingHeld:true,trialDays:21,freeBusinessCredits:500,offers
       }));
     },{offers:[...offers,...businessPlans],resumeUrl});
     await page.waitForSelector('[data-owner-signup]');
     assert.match(await signupHref(),/owner-band-2-annual.assisted.custom.none/,'Edit package restores selections');
     assert.doesNotMatch(await page.$eval('[data-subscriptions]',e=>e.textContent),/Billing is on hold|No invoice will be sent now/);
     await openPicker('admin');
     await selectOption('Up to 2 hours');
     await clickText('Back to package');
     assert.match(await signupHref(),/owner-band-2-annual\.assisted\.custom\.none/,'Back discards the unconfirmed admin choice');
     await choose('[data-owner-remove-admin]');
     assert.match(await signupHref(),/owner-band-2-annual.assisted.self.none/);
     assert.equal(await page.$('[data-owner-total], [data-owner-remove-admin]'),null);
     assert.match(await page.$eval('[data-owner-help="admin"]',e=>e.textContent),/I’ll manage it myself/);
     for (const height of [600,450]) {
       await page.setViewport({width,height});
       await openPicker('setup');
       await selectOption('Arrange an on-site visit');
       const fits = await page.$eval('[role="dialog"]',e=>{
         const r=e.getBoundingClientRect(),body=e.querySelector('[data-owner-options]').parentElement;
         return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth && body.scrollWidth<=body.clientWidth+1;
       });
       assert.ok(fits,'Dialog fits the visible screen and content does not overflow horizontally');
       await page.$eval('[data-owner-apply]',e=>e.scrollIntoView({block:'nearest'}));
       await page.click('[data-owner-apply]');
       await page.waitForSelector('[role="dialog"]',{hidden:true});
       assert.match(await signupHref(),/owner-band-2-annual.visit.self.none/);
     }
     await page.setViewport({width,height:1000});
     await ownerClick('Change asset range');
     await ownerClick('Back');
     await page.waitForSelector(choices);
     assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'auto','Document scrolling returns after closing pricing');
     await page.$$eval('button[aria-haspopup="dialog"]',els=>els.find(e=>e.textContent.startsWith('Paid Business')).click());
     await page.waitForSelector('[role="dialog"]');
     const checkComparison=async()=>{
       await page.waitForSelector('[data-business-comparison]');
       const table=await page.$eval('[data-business-comparison] table',el=>el.textContent);
       assert.match(table,/Free Business.*Paid Business.*R0 \/ month.*R199 \/ month.*R1 999 \/ year/);
       assert.match(table,/500 action credits per month.*Unlimited actions.*Staff access.*Not included.*Included/);
       assert.equal(await page.$eval('[data-business-comparison]',e=>e.parentElement.scrollWidth>e.parentElement.clientWidth+1),false);
     };
     await page.waitForSelector('[data-standard-business]');
     await checkContact(/Paid Business.*monthly/i);
     assert.equal(await page.$('[aria-label="Customer registers"]'),null,'Standard subscription needs no hosting decision');
     assert.match(await page.$eval('[data-business-period="monthly"]',e=>e.textContent),/R199 \/ month/);
     await choose('[data-business-period="annual"]');
     await clickText('Compare with Free');
     await checkComparison();
     await checkContact(/Free Business.*Paid Business/i);
     await page.screenshot({path:path.join(evidence,`business-comparison-${width}.png`)});
     await clickText('View Paid Business');
     await checkContact(/Paid Business.*yearly/i);
     assert.ok(await page.$('[data-business-period="annual"][aria-pressed="true"]'));
     await choose('[data-business-period="monthly"]');
     await clickText('Add optional services');
     assert.match(await page.$eval('[role="dialog"]',e=>e.textContent),/Will you host asset registers for clients/);
     const hostingRate=await page.$eval('[aria-label="Customer registers"] button:last-child',card=>{
       const rate=[...card.querySelectorAll('span')].find(el=>el.textContent==='R24.75 per client/month');
       const r=rate.getBoundingClientRect(),b=card.getBoundingClientRect();
       return {lines:rate.getClientRects().length,fits:r.left>=b.left&&r.right<=b.right};
     });
     assert.deepEqual(hostingRate,{lines:1,fits:true},'Hosted client rate stays on one line inside the paid journey');
     assert.match(await page.$eval('[data-dealer-journey]',e=>e.textContent),/Staff access and unlimited actions/);
     await page.screenshot({path:path.join(evidence,`dealer-client-options-${width}.png`)});
     await clickText('View client hosting rates');
     assert.match(await page.$eval('[role="dialog"]',e=>e.textContent),/R24.75\/month.*R249.75\/year/);
     await clickText('Back to choices');
     assert.ok(await page.$('[aria-label="Customer registers"]'),'Rate details return to the current question');
     await choose('[aria-label="Customer registers"] button:last-child');
     await clickText('Continue');
     await page.screenshot({path:path.join(evidence,`dealer-support-options-${width}.png`)});
     await page.$$eval('[aria-label="atASSET assistance"] button',els=>els.find(e=>e.textContent.startsWith('Monthly admin help')).click());
     await clickText('Continue');
     await choose('[aria-label="Admin package"] button');
     await clickText('See my package');
     assert.equal(await page.$eval('[data-dealer-package-price]',e=>e.textContent),'R598/month');
     assert.ok(await page.$('a[href*="offer=business-standard-monthly&estimate=business-standard-monthly.self.2.host#signup"]'));
     assert.doesNotMatch(await page.$eval('[role="dialog"]',e=>e.textContent),/month total|Partner earnings/);
     assert.match(await page.$eval('[role="dialog"]',e=>e.textContent),/Client hosting is additional/);
     await clickText('Yearly');
     assert.equal(await page.$eval('[data-dealer-package-price]',e=>e.textContent),'R1 999/year');
     assert.equal(await page.$eval('[data-recurring-admin]',e=>e.textContent),'+ R399/month admin');
     await page.screenshot({path:path.join(evidence,`dealer-yearly-summary-${width}.png`)});
     await page.click('[aria-label="Change setup"]');
     await page.$$eval('[aria-label="atASSET assistance"] button',els=>els.find(e=>e.textContent.startsWith('Help getting set up')).click());
     await clickText('Continue');
     await choose('[aria-label="Setup assistance"] button:first-child');
     assert.equal(await page.$$eval('[aria-label="Setup assistance"] button[aria-pressed="true"]',els=>els.length),1);
     await page.screenshot({path:path.join(evidence,`dealer-setup-options-${width}.png`)});
     await clickText('Update package');
     await clickText('Monthly');
     assert.equal(await page.$eval('[data-dealer-package-price]',e=>e.textContent),'R199/month','Editing assistance clears unselected monthly admin');
     assert.match(await page.$eval('[data-dealer-journey]',e=>e.textContent),/R250\/hour · once-off/);
     assert.equal(await page.$('[data-recurring-admin]'),null);
     await clickText('Start again');
     await page.waitForSelector('[data-standard-business]');
     await clickText('Add optional services');
     assert.equal(await page.$$eval('[aria-label="Customer registers"] button[aria-pressed="true"]',els=>els.length),0,'Restart clears customer selection');
     await choose('[aria-label="Customer registers"] button:first-child');
     await clickText('Continue');
     await choose('[aria-label="atASSET assistance"] button:first-child');
     await clickText('See my package');
     assert.equal(await page.$eval('[data-dealer-package-price]',e=>e.textContent),'R199/month');
     assert.match(await page.$eval('[data-dealer-journey]',e=>e.textContent),/No setup fee.*No client hosting fee.*No admin fee/);
     if(width===1440){
      await page.setViewport({width,height:700});
      assert.equal(await page.$eval('[data-pricing-content]',e=>e.scrollHeight>e.clientHeight+1),false,'Compact Dealer package fits without an inner scrollbar');
     }
     await page.screenshot({path:path.join(evidence,`dealer-compact-summary-${width}.png`)});
     await page.setViewport({width,height:1000});
     await page.keyboard.press('Escape');
     await page.$$eval('button[aria-haspopup="dialog"]',els=>els.find(e=>e.textContent.startsWith('Free Business')).click());
     await page.waitForSelector('[data-free-business]');
     await checkContact(/Free Business/i);
     const terms=await page.$eval('[data-free-business]',e=>e.textContent);
     assert.match(terms,/500 action credits per month.*allowance resets monthly/);
     assert.match(terms,/open Manage.*save an entry.*download a report.*one credit/);
     assert.match(terms,/Viewing records.*messaging.*sharing links use no credits/);
     assert.doesNotMatch(terms,/Invite an owner/);
     assert.match(terms,/3 credits.*At zero credits.*view shared assets/);
     assert.ok(await page.$('[data-free-business] a[href="/auth?accountType=business&offer=free#signup"]'),'Free Business uses the free signup route');
     assert.match(await page.$eval('[data-free-business]',e=>e.textContent),/Paid Business for staff access and unlimited actions/);
     for(const height of [1000,600]){
      await page.setViewport({width,height});
      const fit=await page.$eval('[data-free-business]',e=>{
       const body=e.parentElement,rect=e.closest('[role="dialog"]').getBoundingClientRect();
       return {scrolls:body.scrollHeight>body.clientHeight+1,horizontal:body.scrollWidth>body.clientWidth+1,top:rect.top,bottom:rect.bottom};
      });
      if(width===1440)assert.equal(fit.scrolls,false,'Free Business overview fits without a desktop scrollbar');
      assert.equal(fit.horizontal,false,'Free Business has no horizontal overflow');
      assert.ok(fit.top>=0&&fit.bottom<=height,'Free Business stays inside the viewport');
      await page.screenshot({path:path.join(evidence,`free-business-${width}-${height}.png`)});
     }
     await page.setViewport({width,height:1000});
     await clickText('Compare Paid Business');
     await checkComparison();
     await clickText('Back');
     await page.waitForSelector('[data-free-business]');
     await clickText('Compare Paid Business');
     await clickText('View Paid Business');
     await clickText('Add optional services');
     await page.waitForSelector('[aria-label="Customer registers"]');
     assert.equal(await page.$('[data-free-business]'),null,'Comparing switches to the Paid Business flow');
     await choose('[aria-label="Customer registers"] button:last-child');
     assert.doesNotMatch(await page.$eval('[role="dialog"]',e=>e.textContent),/Partner earnings/);
     await clickText('Back');
     await clickText('Services & fees');
     await page.waitForFunction(()=>document.querySelector('[role="dialog"] h2')?.textContent==='Success fees & services');
     assert.equal(await page.$$eval('[role="dialog"] details[open]',els=>els.length),0,'General service fees still start collapsed');
     await page.setViewport({width,height:1000});
     const feeSpacing=await page.$eval('[data-service-fees]',e=>{
      const cards=[...e.children].map(n=>n.getBoundingClientRect()),body=e.parentElement;
      return {gaps:cards.slice(1).map((r,i)=>r.top-cards[i].bottom),bottomPadding:parseFloat(getComputedStyle(body).paddingBottom),horizontal:body.scrollWidth>body.clientWidth+1};
     });
     assert.ok(feeSpacing.gaps.every(gap=>gap>=8),'Fee sections have separate card spacing');
     assert.ok(feeSpacing.bottomPadding>=20,'Fee list has space beneath the last card');
     assert.equal(feeSpacing.horizontal,false,'Fee list stays within the dialog width');
     await page.screenshot({path:path.join(evidence,`service-fees-overview-${width}.png`)});
     await page.click('[data-service-fees] > details:nth-child(4) > summary');
     assert.match(await page.$eval('[data-service-fees] details[open]',e=>e.textContent),/Partner earnings.*R180\/hour.*Travel payments.*No referral commission.*30 days.*R500/);
     await page.click('[data-service-fees] > details:first-child > summary');
     await page.mouse.move(0,0);
     await page.waitForFunction(()=>[...document.querySelectorAll('[data-service-fees] > details:not([open])')].every(e=>getComputedStyle(e).filter==='blur(1.25px)'));
     assert.equal(await page.$$eval('[data-service-fees] > details[open]',els=>els.length),1,'Only the selected fee section opens');
     assert.equal(await page.$eval('[data-service-fees] > details[open]',e=>getComputedStyle(e).filter),'none','Selected section stays sharp');
     await page.screenshot({path:path.join(evidence,`service-fees-focused-${width}.png`)});
     await page.focus('[data-service-fees] > details:nth-child(2) > summary');
     await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-service-fees] > details:nth-child(2)')).filter==='none');
     await page.keyboard.press('Enter');
     assert.equal(await page.$eval('[data-service-fees] > details:nth-child(2)',e=>e.open),true,'Keyboard selection opens another section');
     assert.equal(await page.$$eval('[data-service-fees] > details[open]',els=>els.length),1,'Switching sections closes the previous section');
     await page.click('[data-service-fees] > details:nth-child(3) > summary');
     assert.equal(await page.$eval('[data-service-fees] > details:nth-child(3)',e=>e.open),true,'Clicking a blurred section switches the selection');
     assert.equal(await page.$$eval('[data-service-fees] > details[open]',els=>els.length),1);
     await page.keyboard.press('Space');
     await page.waitForFunction(()=>[...document.querySelectorAll('[data-service-fees] > details')].every(e=>!e.open&&getComputedStyle(e).filter==='none'));
     await page.keyboard.press('Escape');
     await page.setViewport({width,height:1000});
     await page.evaluate(offers=>{
       history.replaceState(null,'','/pricing?resume=business-standard-annual.assisted.2.host');
       fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
         key:'resume-pricing',signedIn:false,freeBusinessCredits:500,offers
       }));
     },businessPlans);
     await page.waitForSelector('[data-recurring-admin]');
     await clickText('Start again');
     assert.equal(await page.evaluate(()=>new URL(location.href).searchParams.get('resume')),null);
     await clickText('Compare with Free');
     await clickText('View Paid Business');
     assert.ok(await page.$('[data-business-period="annual"][aria-pressed="true"]'),'Restart keeps the chosen period');
     assert.ok(await page.$('a[href="/auth?accountType=business&offer=business-standard-annual#signup"]'),'Comparison cannot restore discarded extras');
     assert.equal(await page.$('[data-recurring-admin]'),null);
     await page.keyboard.press('Escape');
     await page.evaluate(offers=>fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
       key:'signed-pricing',signedIn:true,initialAudience:'free-business',freeBusinessCredits:123,trialDays:30,
       offers:[...offers,{key:'business-standard-monthly',amountCents:23456},{key:'business-standard-annual',amountCents:245600}]
     })),offers);
     await page.waitForSelector('[data-free-business]');
     assert.ok(await page.$('[data-free-business] a[href="/account"]'),'Existing users manage their account rather than create a duplicate');
     assert.equal(await page.$('[data-free-business] a[href="/auth?accountType=business&offer=free#signup"]'),null);
     await page.keyboard.press('Escape');
     assert.equal(await page.$('a[href="/account"]'),null,'Account management stays inside the selected plan');
     assert.match(await page.$eval(choices,e=>e.textContent),/123 action credits per month.*R234.56 \/ monthR2 456 \/ year/,'Billing changes flow through to opening cards');
     await page.evaluate(offers=>fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
       key:'signed-owner',signedIn:true,initialAudience:'owner',trialDays:30,freeBusinessCredits:500,referralCredits:37,offers:offers.map((p,i)=>i===0?{...p,enabled:false}:p)
     })),offers);
     await page.waitForSelector('[data-owner-range]');
     assert.equal(await page.$('[data-owner-trial]'),null,'Signed-in members do not start a second trial');
     assert.doesNotMatch(await page.$eval('[data-owner-range="0"]',e=>e.textContent),/month/);
     // Exercise a fast contact activation in the same frame as the range change.
     assert.ok(await page.evaluate(async () => {
       ReactDOM.flushSync(() => document.querySelector('[data-owner-range="0"]').click());
       const trigger = document.querySelector('[data-subscriptions] [data-contact-us] button');
       ReactDOM.flushSync(() => trigger.click());
       await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
       return trigger.getAttribute('aria-expanded') === 'true' && trigger === document.activeElement;
     }), 'The selected package must not take focus back from its contact menu');
     await page.keyboard.press('Escape');
     assert.equal(await page.$('[data-owner-signup]'),null);
     await checkContact(/Essentials.*1–25.*yearly/i, 'Discuss my package');
     await openPicker('billing');
     assert.ok(await page.$('[data-owner-period="annual"][aria-pressed="true"]'),'The only published period is selected');
     assert.equal(await page.$('[data-owner-period="monthly"]'),null);
     await page.keyboard.press('Escape');

     await page.evaluate(offers=>fixturePricingRoot.render(React.createElement('form',null,
       React.createElement(require('app/account/owner-trial/owner-subscription-options').default,{held:true,expired:false,offers})
     )),offers);
     await page.waitForSelector('form [data-owner-range]');
     await choose('[data-owner-range="1"]');
     assert.equal(await page.$('[name="offer"]'),null,'Trial conversion requires an explicit period');
     await choose('[data-owner-period="monthly"]');
     assert.equal(await page.$eval('[name="offer"]',e=>e.value),'owner-band-2-monthly:11');
     assert.equal(await page.$eval('[name="reviewedHold"]',e=>e.value),'yes');
     assert.match(await page.$eval('form',e=>e.textContent),/No invoice or charge/);
     await choose('input[name="consent"]');
     await choose('[data-owner-period="annual"]');
     assert.equal(await page.$eval('[name="offer"]',e=>e.value),'owner-band-2-annual:12');
     assert.equal(await page.$eval('[name="consent"]',e=>e.checked),false,'Price changes require fresh consent');
     assert.match(await page.$eval('[data-owner-period="annual"]',e=>e.textContent),/Save R376 a year/);
     await page.screenshot({path:path.join(evidence,`owner-trial-${width}.png`),fullPage:true});
     await choose('form button');
     await choose('[data-owner-range="3"]');
     assert.equal(await page.$('form [name="offer"]'),null);
     assert.equal(await page.$('form [type="submit"]'),null,'Enterprise requires a quote');
     assert.ok(await page.$('form a[href="/contact-us"]'));
    }
    if(['guest','business-join','business-register'].includes(mode)){
     assert.equal(await page.$$eval('main',els=>els.length),1,'Onboarding has one page landmark');
     assert.ok(await page.$('[aria-label="Authentication mode"]'),'Every onboarding screen shares the signup navigation');
     const frame=await page.$eval('h1',e=>e.closest('section').getBoundingClientRect().width);
     assert.ok(width===390?frame<=390:Math.abs(frame-640)<2,'Shared onboarding matches the login width');
    }
    if(mode==='business-join'||mode==='business-register'){
     assert.equal(await page.$('a[href="/business/guest"]'),null);
     assert.equal(await page.$eval('h1',e=>e.textContent),'Create your Business account');
     await page.waitForSelector('input[name="password"]');
     for(const [name,value] of Object.entries({name:'Test Recipient',businessName:'Test Business',email:'recipient@example.test',password:'Synthetic-password-123'}))await page.type('input[name="'+name+'"]',value);
     await page.click('input[name="terms"]');await page.click('button[type="submit"]');
     await page.waitForFunction(()=>document.body.textContent.includes('verification email could not be sent'));
     assert.equal(await page.$('form'),null,'Verification retry cannot create a second account');
     await page.$$eval('button',els=>els.find(e=>e.textContent==='Resend verification email').click());
     await page.waitForFunction(()=>document.body.textContent.includes('Check your inbox and verify your email'));
    }
    if(mode.startsWith('signup-')){
     await page.addStyleTag({content:fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8')});
     await page.evaluate(()=>{
       const host=document.createElement('div');
       document.body.append(host);
       ReactDOM.createRoot(host).render(React.createElement(require('components/StepActionStyles').default));
     });
     const secondaryStyle=label=>page.evaluate(label=>{
       const button=[...document.querySelectorAll('form button, form a')].find(e=>e.textContent.trim()===label);
       const style=getComputedStyle(button);
       return [button.offsetWidth === button.parentElement.clientWidth,style.height,style.backgroundColor,style.color,style.border,style.borderRadius,style.fontWeight];
     },label);
     const clickText=async text=>{assert.ok(await page.evaluate(t=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===t);e?.click();return !!e;},text),text);};
     const settledStep=async id=>page.waitForFunction(id=>document.activeElement===document.querySelector('[aria-labelledby="'+id+'"]'),{},id);
     const typeField=async(name,value)=>{const selector='input[name="'+name+'"]';await page.type(selector,value);assert.equal(await page.$eval(selector,e=>e.value),value,'Signup field '+name+' receives every character');};
     if(ownerFixture){
       if(mode==='signup-owner-direct'||mode==='signup-owner-no-trial'){
         await page.click('button[aria-label^="What would you like to use atASSET for?"]');
         await page.waitForSelector('[role="option"]');
         await page.click('[role="option"]');
       }
       await page.waitForSelector('[data-owner-signup-form]');
       if(mode==='signup-owner-invalid'||mode==='signup-owner-disabled'){
         await page.waitForSelector('form [role="alert"]');
         assert.equal(await page.$eval('form [type="submit"]',button=>button.disabled),true);
         assert.equal(ownerFixture.signups.length,0,'Unmatched package cannot be silently substituted');
         continue;
       }
       const summaryText=()=>page.$eval('aside[data-owner-signup-summary]',e=>e.innerText.replace(/\s+/g,' ').trim());
       if(mode==='signup-owner-no-trial'){
         await page.waitForSelector('select[name="offer"]:enabled',{visible:true});
         assert.equal(await page.$eval('[name="offer"]',e=>e.selectedOptions[0].textContent),'Choose a package');
         assert.ok(await page.$('form [type="submit"]:disabled'),'No paid plan is chosen by default when the trial is disabled');
         await page.select('[name="offer"]','owner-band-1-monthly');
         await page.waitForSelector('form [type="submit"]:enabled');
         assert.match(await summaryText(),/Owner Essentials.*R99 \/ month/);
         assert.ok(await page.$('[name="billingAccepted"]:required:not(:checked)'));
         assert.deepEqual(errors,[]);
         continue;
       }
       await page.waitForSelector('[data-owner-signup-form] button[type="submit"]:enabled');
       assert.equal(await page.$('input[name="accountSubtype"], input[name="province"], input[name="phone"], input[name="confirmPassword"], [name="billingAddress"]'),null);
       const params=new URLSearchParams(ownerSignupCases[mode]);
       const paid=params.has('estimate'), annual=params.get('offer')?.endsWith('-annual');
       const hasHelp=paid && mode!=='signup-owner-software';
       assert.equal(await page.$eval('h1',e=>e.textContent),'Create your Owner account');
       if(mode==='signup-owner'||mode==='signup-owner-paid'){
         assert.equal(await page.evaluate(()=>document.documentElement.dataset.background),paid?'dark':'light',
           'Owner signup starts light and respects an explicit dark preference');
       }
       assert.ok(await page.$('button[aria-label="Show password"] svg'));
       const summary=await summaryText();
       assert.ok(await page.evaluate(()=>{
         const panel=document.querySelector('[data-owner-signup-summary]').getBoundingClientRect();
         const form=document.querySelector('[data-owner-signup-form]').getBoundingClientRect();
         if(!panel.width||!panel.height||panel.left<0||panel.right>innerWidth) return false;
         return innerWidth>=1000
           ? form.right<=panel.left && form.top<panel.bottom && panel.top<form.bottom && Math.max(form.bottom,panel.bottom)<=innerHeight
           : form.bottom<=panel.top || panel.bottom<=form.top;
       }),mode+' shows the summary beside the form on desktop and stacked on narrow screens');
       if(hasHelp){
         assert.match(summary,/Optional help.*approve.*separately/);
         assert.doesNotMatch(summary,/What’s included/);
       }else{
         assert.match(summary,/What’s included.*Unlimited asset registers.*Cost and fuel tracking.*Maintenance reminders.*Asset sharing and reports/);
         assert.doesNotMatch(summary,/Optional help|Monthly total|WhatsApp upload/);
       }
       if(paid){
         assert.ok(await page.$('aside[data-signup-estimate]'));
         assert.match(summary,ownerFixture.held?/No payment today\. We’ll email your invoices\./:/We’ll email your software invoice\. No automatic deductions\./);
         const consent=await page.$eval('[name="billingAccepted"]',input=>input.labels[0].innerText.replace(/\s+/g,' '));
         assert.match(consent,annual?/per year by invoice/:/per month by invoice/);
         assert.equal(consent.includes('when billing starts'),ownerFixture.held);
         if(mode==='signup-owner-held'){
           assert.match(summary,/Owner Growth.*R2 099 \/ year.*R899 \/ month/);
           assert.match(summary,/Recurring costs.*R2 099 \/ year \+ R899 \/ month/);
           assert.match(summary,/On-site visit.*R450 \/ hour.*R7\.50 \/ km/);
           assert.doesNotMatch(summary,/Monthly total/);
         }else if(mode==='signup-owner-quote'){
           assert.match(summary,/Owner Professional.*R3 999 \/ year.*Custom quote/);
           assert.doesNotMatch(summary,/Recurring costs|Monthly total|WhatsApp upload/);
         }else if(mode==='signup-owner-admin'){
           assert.match(summary,/Admin · up to 10 hours.*R1 599 \/ month.*Monthly total with admin.*R1 805\.25 \/ month/);
           assert.doesNotMatch(summary,/WhatsApp upload|One-off setup/);
         }else if(mode==='signup-owner-software'){
           assert.match(summary,/Owner Growth.*26–100 active assets.*R206\.25 \/ month/);
         }else{
           assert.match(summary,/WhatsApp upload.*R250 \/ hour/);
           if(mode==='signup-owner-paid'){
             assert.match(summary,/Admin · up to 2 hours.*R399 \/ month.*Monthly total with admin.*R498 \/ month/);
             assert.match(consent,/R99 per month/,'Only the software is authorised at signup');
           }else assert.doesNotMatch(summary,/Monthly total|Admin/);
         }
         const back=await page.$$eval('main a[href*="resume="]',links=>links.map(e=>e.href));
         assert.equal(back.length,1,'Only one way back to the selected package');
         assert.equal(new URL(back[0]).searchParams.get('resume'),params.get('estimate'));
         assert.equal(await page.$('[name="billingEmail"]'),null);
         assert.equal(await page.$eval('button[name="separateEmail"]',e=>e.innerText),'Use a different billing email');
         await page.click('[name="separateEmail"]');
         assert.equal(await page.$eval('[name="billingEmail"]',e=>e.required),true);
         await typeField('billingEmail','accounts@example.test');
         if(mode!=='signup-owner-paid'){
           await page.click('[name="separateEmail"]');
           assert.equal(await page.$('[name="billingEmail"]'),null);
         }
       }else{
         assert.match(summary,/21 days free\. No payment details required\./);
         assert.equal(await page.$eval('[data-owner-signup-form] button[type="submit"]',e=>e.textContent),'Start my free trial');
         assert.equal(await page.$('[name="separateEmail"], [name="billingAccepted"]'),null);
         if(mode==='signup-owner-direct'){
           await page.click('details summary');
           await page.select('[name="offer"]','owner-band-1-monthly');
           assert.match(await summaryText(),/Owner Essentials.*R99 \/ month/);
           await page.click('[name="billingAccepted"]');
           await page.select('[name="offer"]','owner-band-2-annual');
           assert.match(await summaryText(),/Owner Growth.*R2 099 \/ year/);
           assert.equal(await page.$eval('[name="billingAccepted"]',e=>e.checked),false,'Consent resets when the plan changes');
           await page.select('[name="offer"]','free');
           assert.match(await summaryText(),/21 days free/);
           assert.equal(await page.$('[name="billingAccepted"], [name="separateEmail"]'),null);
         }
       }
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Owner signup fits the viewport');
       await page.screenshot({path:path.join(evidence,mode+'-form-'+width+'.png'),fullPage:true});
       await typeField('name','Example Owner');
       await typeField('email','owner@example.test');
       await typeField('password','Example-123');
       await page.click('button[aria-label="Show password"]');
       assert.equal(await page.$eval('[name="password"]',input=>input.type),'text');
       await page.click('button[aria-label="Hide password"]');
       await page.click('[name="acceptTerms"]');
       if(paid){
         assert.equal(await page.$eval('form',form=>form.checkValidity()),false,'Paid consent is required');
         await page.click('[name="billingAccepted"]');
       }
       await page.click('form button[type="submit"]');
       await page.waitForFunction(()=>document.body.textContent.includes('verification email could not be sent'));
       assert.equal(await page.$('form'),null);
       await clickText('Resend verification email');
       await page.waitForFunction(()=>document.body.textContent.includes('We sent a verification link'));
       assert.equal(ownerFixture.signups.length,1,'Email retry does not create a second owner');
       assert.equal(ownerFixture.verifications.length,2);
       assert.ok(ownerFixture.verifications.every(item=>item.callbackURL==='/asset-register'&&item.email==='owner@example.test'));
       const [body]=ownerFixture.signups;
       assert.equal(body.accountType,'owner');
       assert.equal(body.ownerQuickSignup,true);
       assert.equal(body.signupPlan,paid?'paid':'free');
       assert.equal(body.acceptedTerms,true);
       assert.equal(body.termsVersion,7);
       assert.equal(body.ownerInvite,mode==='signup-owner-invite'?'example':null);
       for(const key of ['amountCents','billingAddress','price','services'])assert.ok(!(key in body));
       if(paid){
         assert.equal(body.billingAccepted,true);
         assert.equal(body.billingEmail,mode==='signup-owner-paid'?'accounts@example.test':'owner@example.test');
         assert.equal(body.billingPlanVersion,annual?12:11);
         assert.equal(body.ownerEstimate,params.get('estimate'));
         assert.equal(body.planKey,params.get('offer'));
         assert.equal(await page.$eval('main',e=>e.innerText.includes('Our team will contact you')),hasHelp);
       }else{
         assert.equal(body.accountAccess,'trial');
         for(const key of ['ownerEstimate','planKey','billingAccepted','billingEmail'])assert.ok(!(key in body));
       }
       assert.deepEqual(errors,[]);
       continue;
     }
     await page.waitForFunction(type=>document.querySelector('input[name="accountType"]')?.value===type,{},mode.slice(7));
     await page.click('button[aria-label^="What would you like to use atASSET for?"]');
     await page.waitForSelector('[role="option"]');
     assert.deepEqual(await page.$$eval('[role="option"]',els=>els.map(e=>e.querySelector('span').textContent)),['Owner','Business']);
     assert.equal(await page.$eval('[role="option"][aria-selected="true"] span',e=>e.textContent),'Business');
     await page.waitForFunction(()=>getComputedStyle(document.querySelector('h1').parentElement).filter.includes('blur'));
     await page.keyboard.press('Escape');
     await page.waitForFunction(()=>document.activeElement?.id==='accountType-dropdown-button' && getComputedStyle(document.querySelector('h1').parentElement).filter==='none');
     assert.doesNotMatch(await page.$eval('main', e=>e.textContent), /Create enquiry account/);
     assert.equal(await page.$eval('form', form=>form.dataset.guide), 'industry');
     assert.equal(await page.$eval('#accountSubtype-dropdown-button', button=>getComputedStyle(button,'::after').animationIterationCount), '2');
     await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
     assert.equal(await page.$eval('#accountSubtype-dropdown-button', button=>getComputedStyle(button,'::after').animationName), 'none');
     await page.emulateMediaFeatures([]);
     await page.click('#accountSubtype-dropdown-button');await page.waitForSelector('[role="option"]');
     const options=await page.$$eval('[role="option"]',els=>els.map(e=>e.textContent));
     assert.ok(await page.$$eval('[role="option"]', rows => rows.every(row => {
       const style = getComputedStyle(row);
       return parseFloat(style.getPropertyValue('--action-hover-outline-offset')) <= -2
         && style.getPropertyValue('--action-hover-shadow').trim().startsWith('inset');
     })), 'Dropdown hover stays inside each option at scroll boundaries');
     assert.ok(options.includes('Other Business'));
     assert.ok(options.includes('Finance & Banking'));
     assert.equal(await page.$('[role="option"][aria-selected="true"]'),null);
     await page.click('[role="option"]');
     await page.waitForSelector('form[data-guide="plan"]');
     await page.click('input[name="signupPlan"]');
     await page.waitForSelector('form[data-guide="submit"]');
     assert.equal(options.length,9);
     const progress = () => page.$$eval('[role="progressbar"] span[data-active="true"]', bars=>bars.length);
     assert.equal(await progress(),1);
     const cancelStyle=await secondaryStyle('Cancel');
     assert.ok(cancelStyle[0], 'Cancel fills the footer regardless of the page scrollbar');
     await clickText('Next');await page.waitForSelector('input[name="name"]');await settledStep('signup-step-details');
     assert.ok(await page.$('#signup-step-details'),'Business signup advances to the details step');
     await page.screenshot({path:path.join(evidence,mode+'-step2-'+width+'.png'),fullPage:true});
     assert.deepEqual(await secondaryStyle('Back'),cancelStyle);
     assert.equal(await progress(),2);
     await clickText('Next');
     await page.waitForSelector('#signup-error-name');
     assert.ok(await page.$('#signup-error-province'));
     await typeField('businessName','Example Business');
     await typeField('name','Example User');await typeField('phone','0820000000');
     assert.equal(await page.$('#signup-error-name'),null);
     assert.ok(await page.$('#signup-error-province'));
     for(const name of ['introducedByOption','province']){
       await page.click('#'+name+'-dropdown-button');
       await page.waitForSelector('[role="option"]');
       await page.click('[role="option"]');
       await page.waitForSelector('[role="listbox"]',{hidden:true});
     }
     await typeField('townCity','George');
     await clickText('Next');await settledStep('signup-step-account');
     assert.deepEqual(await secondaryStyle('Back'),cancelStyle);
     assert.equal(await progress(),3);
     await typeField('password','Example-123');
     await typeField('confirmPassword','Example-12');
     await clickText('Create my account');
     await page.waitForSelector('#signup-error-confirmPassword');
     assert.equal(await page.$('[aria-label="Passwords match"]'),null);
     await page.type('input[name="confirmPassword"]','3');
     await page.waitForSelector('[aria-label="Passwords match"]');
     assert.equal(await page.$('#signup-error-confirmPassword'),null);
     await clickText('Back');await settledStep('signup-step-details');
     assert.equal(await page.$eval('input[name="townCity"]',input=>input.value),'George');
     await clickText('Back');await settledStep('signup-step-workspace');
     assert.equal(await page.$eval('input[name="signupPlan"]',input=>input.checked),true);
     continue;
    }
    if(mode==='guest'){
     await page.type('input[type="email"]','guest@example.test');await page.click('form button');
     await page.waitForSelector('input[autocomplete="one-time-code"]');
     await page.screenshot({path:path.join(evidence,'guest-code-'+width+'.png'),fullPage:true});
     await page.type('input[autocomplete="one-time-code"]','123456');await page.click('form button');
     await page.waitForFunction(()=>location.pathname.startsWith('/asset-share/'));
    }
    if(mode==='switch'){
     assert.equal(await page.$eval('h1',e=>e.textContent),'Switch account');
     assert.equal(await page.$eval('button',e=>e.textContent),'Sign out and continue');
     await page.click('button');
     await page.waitForFunction(()=>location.pathname==='/auth'&&location.hash==='#login');
    }
    if(mode==='pending'||mode.startsWith('suspended')){
     assert.equal(await page.$$eval('button',els=>els.some(e=>e.textContent==='Sign in to another account')),false,'Account switching stays in the header/login flow');
    }
    assert.deepEqual(errors,[]);
   }
   const email=template.buildBillingEmail({...invoice,issuer:shared.BILLING_ISSUER},'https://aim4price.test/billing');
   await page.goto('https://billing.test/');await page.setContent(email.html);
   await page.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'email fits '+width);
   await page.screenshot({path:path.join(evidence,'email-'+width+'.png'),fullPage:true});
   const brandHeader=await page.$eval('.email-brand',e=>e.textContent.trim().replace(/\s+/g,' '));
   const reset=resetEmail.buildAim4priceResetPasswordEmail({to:'customer@example.test',name:'Example Customer',resetUrl:'https://billing.test/reset-password?token=synthetic-test-token-only'});
   await page.goto('https://billing.test/');await page.setContent(reset.html);
   await page.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));
   assert.equal(await page.$eval('.email-brand',e=>e.textContent.trim().replace(/\s+/g,' ')),brandHeader);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'reset email fits '+width);
   assert.equal(await page.$eval('.email-button a',e=>e.href),'https://billing.test/reset-password?token=synthetic-test-token-only');
   await page.screenshot({path:path.join(evidence,'reset-email-'+width+'.png'),fullPage:true});
  }
  console.log('PASS customer invoice cards, suspension reason and on-demand invoice preview, and responsive email design');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
