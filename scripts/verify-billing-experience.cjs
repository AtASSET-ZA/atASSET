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
add('app/pending-payment/BusinessPending');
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
 key:'business-standard-'+interval,accountType:'business',enabled:true,version:15,dueDays:7,amountCents:interval==='monthly'?19900:199900,interval,
}));
const evidence=path.join(root,'.next/billing-experience-validation');fs.mkdirSync(evidence,{recursive:true});
(async()=>{
 const html=await report.buildBillingInvoiceHtml(invoice);
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),headless:true,pipe:true,ignoreDefaultArgs:["--hide-scrollbars"],args:["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
 try{
  const page=await browser.newPage();let verificationRequests=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  let signupFixture = null;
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
  const businessSignupCases = {
    'signup-business-free':'accountType=business&offer=free&service=insurance',
    'signup-business-software':'accountType=business&offer=business-standard-monthly&estimate=business-standard-monthly.self.self.none',
    'signup-business-package':'accountType=business&offer=business-standard-annual&estimate=business-standard-annual.assisted.2.host-3&service=insurance',
    'signup-business-invalid':'accountType=business&offer=business-standard-monthly&estimate=business-standard-annual.assisted.2.host-3',
  };
  const planImages=['/home/digital-hilux.webp','/home/business-individual.webp','/home/business-team.webp'];
  page.on('request',request=>{const url=request.url();
   if (planImages.some(src=>url==='https://billing.test'+src)) {
     return request.respond({contentType:'image/webp',body:fs.readFileSync(path.join(root,'public',new URL(url).pathname))});
   }
   if(signupFixture){
     if(new URL(url).pathname==='/pending-payment')return request.respond({contentType:'text/html',body:'<h1>Pending</h1>'});
     if(url.endsWith('/api/auth/get-session'))return request.respond({contentType:'application/json',body:JSON.stringify({
       user:signupFixture.user ?? {id:'fixture-user',email:signupFixture.signups[0]?.email,emailVerified:false},
     })});
     if(signupFixture.corrections && url.endsWith('/api/auth/change-email')){
       signupFixture.corrections.push(JSON.parse(request.postData()));
       return request.respond({contentType:'application/json',body:'{}'});
     }
     if(url.endsWith('/api/billing/plans')) return request.respond({contentType:'application/json',body:JSON.stringify({
       billingHeld:signupFixture.held, plans:[...offers,...businessPlans].map(plan=>plan.key==='owner-band-3-monthly'?{...plan,enabled:false}:plan), terms:{trial_days:signupFixture.trialDays,version:7,monthly_credits:500},
     })});
     if(url.endsWith('/api/auth/sign-up/email')){
       signupFixture.signups.push(JSON.parse(request.postData()));
       return request.respond({contentType:'application/json',body:'{"user":{"id":"fixture-user"}}'});
     }
     if(url.endsWith('/api/auth/send-verification-email')){
       signupFixture.verifications.push(JSON.parse(request.postData()));
       return request.respond({status:signupFixture.verifications.length===1?503:200,contentType:'application/json',body:'{}'});
     }
   }
   if(url.endsWith('/api/billing/plans'))return request.respond({status:503,contentType:'application/json',body:'{}'});if(url.endsWith('/api/auth/sign-up/email')){const payload=JSON.parse(request.postData());assert.equal(payload.accountType,'business');assert.equal(payload.accountSubtype,'contributor');assert.equal(payload.acceptedTerms,true);return request.respond({contentType:'application/json',body:'{"ok":true}'});}if(url.endsWith('/api/auth/send-verification-email'))return request.respond({status:++verificationRequests%2?503:200,contentType:'application/json',body:'{}'});if(url.endsWith('/api/guest-access'))return request.respond({contentType:'application/json',body:'{"ok":true}'});if(url.startsWith('https://billing.test/asset-share/'))return request.respond({contentType:'text/html',body:'<h1>Shared enquiry</h1>'});if(url.endsWith('/api/auth/sign-out')){assert.equal(request.method(),'POST');return request.respond({contentType:'application/json',body:'{}'});}if(url.endsWith('/api/auth/get-session'))return request.respond({contentType:'application/json',body:'null'});if(new URL(url).origin==='https://billing.test'&&new URL(url).pathname==='/auth')return request.respond({contentType:'text/html',body:'<h1>Login</h1>'});if(url.includes('/brand/invoice-drop-hero.webp'))return request.respond({contentType:'image/webp',body:fs.readFileSync(path.join(root,'public/brand/invoice-drop-hero.webp'))});if(url.includes('/brand/atasset-icon.png'))return request.respond({contentType:'image/png',body:fs.readFileSync(path.join(root,'public/brand/atasset-icon.png'))});if(url.includes('/api/billing/invoices/'))return request.respond({contentType:'text/html',body:html});if(url.includes('/api/billing/invoices?'))return request.respond({contentType:'application/json',body:JSON.stringify({invoices:Array.from({length:8},(_,i)=>({...invoice,id:invoice.id.slice(0,-1)+i,number:'A4P-2026-00000'+(i+1)})),total:8,preparing:false})});if(url.startsWith('data:'))return request.continue();if(url==='https://billing.test/')return request.respond({contentType:'text/html',body:'<html></html>'});return request.abort();});
  const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
  for(const width of [390,1440]){
   await page.setViewport({width,height:1000});
   for(const mode of ['tutorials','guest','pricing','business-join','business-register',...Object.keys(ownerSignupCases),...Object.keys(businessSignupCases),'trial-register','signup-business','switch','account','billing','suspended','suspended-unlinked','suspended-void','pending','business-verify','business-activation']){
    await page.goto('https://billing.test/');
    await page.setContent('<style>@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+')}*{box-sizing:border-box}body{margin:0;font:16px Montserrat,Arial,sans-serif;background:#f2f6f3;--website-design-vw:1vw;--website-design-vh:12px;--shell-narrow-width:min(calc(100% - 32px),1100px);--website-visible-height:100dvh;--text-strong:#173c32;--modal-backdrop-color:rgba(12,32,26,.58);--modal-backdrop-filter:blur(7px)}button,input,textarea{font:inherit}'+sheets.join('\n')+'</style><div id="app"></div>');
    await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
    if(mode==='business-verify'||mode==='business-activation'){
      const verified=mode==='business-activation';
      const corrected='corrected@example.test';
      const returnTo='/asset-share/'+'a'.repeat(43)+'?open=1&asset=11111111-2222-3333-4444-555555555555';
      const destination='/pending-payment?returnTo='+encodeURIComponent(returnTo);
      const props={userId:'fixture-user',businessName:'Test Workshop',verified,verificationFailed:!verified,
        email:verified?corrected:'typo@example.test',invoiceEmail:'accounts@example.test',returnTo,
        plan:businessPlans[0],held:true,hasInvoices:false};
      const user={id:props.userId,email:props.email,emailVerified:verified};
      signupFixture={signups:[],verifications:[],corrections:[],user};
      await page.addScriptTag({content:runtime+`
        ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(
          require("app/pending-payment/BusinessPending").default, ${JSON.stringify(props)}));
      `});
      await page.waitForSelector('[data-business-pending]');
      assert.equal(await page.$eval('h1',e=>e.textContent),verified?'Awaiting activation':'Check your email');
      assert.equal(await page.$eval('dl dd:last-child',e=>e.textContent),props.invoiceEmail);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:path.join(evidence,mode+'-'+width+'.png'),fullPage:true});
      const resend='button[aria-label="Resend verification email"]';
      if(verified){
        assert.equal(await page.$(resend),null);
        assert.equal(await page.$eval('dl dd',e=>e.textContent),corrected);
      }else{
        await page.waitForFunction(()=>document.body.innerText.includes('Change email'));
        await page.$$eval('button',buttons=>buttons.find(b=>b.textContent==='Change email').click());
        await page.waitForSelector('[name=newEmail]');
        await page.$eval('[name=newEmail]',e=>e.value='');
        await page.type('[name=newEmail]',corrected);
        await page.type('[name=confirmation]','CHANGE EMAIL');
        await page.click('button[type=submit]');
        await page.waitForSelector(resend+':enabled');
        await page.click(resend);
        await page.waitForSelector(resend+':enabled');
        assert.deepEqual(signupFixture.corrections,Array(2).fill({
          signupUserId:props.userId,newEmail:corrected,confirmation:'CHANGE EMAIL',
          callbackURL:destination.replace(/[%&+]/g,encodeURIComponent),
        }));
        assert.deepEqual(signupFixture.verifications,[]);
        assert.deepEqual(signupFixture.signups,[]);
        assert.equal(await page.$eval('dl dd',e=>e.textContent),props.invoiceEmail);
        user.email=corrected;
        user.emailVerified=true;
        await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
        await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Pending');
        assert.equal(page.url(),'https://billing.test'+destination);
      }
      assert.deepEqual(errors,[]);
      signupFixture=null;
      continue;
    }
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
    signupFixture = ['signup-business','business-join','business-register'].includes(mode) || Object.hasOwn(ownerSignupCases,mode) || Object.hasOwn(businessSignupCases,mode) ? {
      held:mode==='signup-owner-held',trialDays:mode==='signup-owner-no-trial'?0:21,signups:[],verifications:[]
    } : null;
    if(mode==='signup-owner' || mode==='signup-owner-paid')await page.evaluate(isDefault=>{
      document.documentElement.dataset.background='dark';
      if(isDefault)document.documentElement.dataset.backgroundDefault='true';
    },mode==='signup-owner');
    if(mode.startsWith('signup-'))await page.evaluate(query=>history.replaceState(null,'','/auth?'+query+'#signup'),ownerSignupCases[mode]??businessSignupCases[mode]??'');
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
     const checkChoices=async business=>{
       await page.$eval(choices,async surface=>{
        await document.fonts.ready;
        await Promise.all([...surface.querySelectorAll('img')].map(img=>img.decode()));
        await Promise.all(surface.parentElement.getAnimations({subtree:true}).map(a=>a.finished));
       });
       assert.equal(await page.$$eval(choices+' button img',images=>images.length),2);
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
         const rows=[title,description,price,caption,benefit];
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
           rows:rows.map(el=>{const r=el.getBoundingClientRect();return r.top+r.height/2;}),
         };
       }));
       assert.deepEqual(cards.map(card=>card.src),business ? planImages.slice(1) : [planImages[0],planImages[2]]);
       assert.ok(cards.every(card=>card.loaded),'Both subscription illustrations are visible');
       assert.deepEqual(cards.map(card=>card.label),business ? ['Free Business','Paid Business'] : ['Owner','Business']);
       assert.ok(cards.every(card=>card.fullCard),'Each card opens its own journey with no additional action row');
       assert.ok(cards.every(card=>card.fits),'Every plan fits its card');
       if (business) {
         assert.match(cards[0].text,/Single-user access 500 action credits per monthR0 \/ monthViewing uses no credits/);
         assert.match(cards[1].text,/Staff access included Unlimited actionsR199 \/ monthor R1 999 \/ year/);
       } else {
         assert.match(cards[0].text,/Manage assets you or your business own\.From R99 \/ month21-day free trial/);
         assert.match(cards[1].text,/clients’ assets.*Free plan available500 free action credits per month/i);
       }
       if(width===1440){
        assert.deepEqual(cards.map(card=>card.lines),[2,2],'Each desktop description has two lines');
        assert.ok(cards.every(card=>card.rows.every((centre,i)=>Math.abs(centre-cards[0].rows[i])<2)),'Titles, descriptions, prices, captions and benefits align across plans');
       }
       assert.doesNotMatch(await page.$eval('[data-subscriptions]',e=>e.textContent),/✓|per client|success fees|Partner earnings|No VAT|View Owner packages|See what[’']s included|View Business plans/);
       assert.equal(await page.$(choices+' :is([data-choice-arrow],[aria-haspopup])'),null,'Both cards open full pages');
       assert.ok(cards.every(card=>card.amountSize>=(card.label==='Business'?20:40)),'Subscription prices are prominent');

     };
     await checkChoices(false);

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
     await page.screenshot({path:path.join(evidence,`subscription-account-types-${width}.png`),fullPage:true});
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
     const businessPage=async (selector,audience)=>{
       await page.waitForSelector(selector,{visible:true});
       assert.equal(await page.$('[role="dialog"]'),null,'Business steps use full pages');
       assert.ok(await page.$('[data-journey-navigation] a[aria-label="Home"][href="/"]'));
       assert.ok(await page.$('[data-journey-navigation] button[aria-label^="Back"]'));
       if(audience)assert.equal(new URL(page.url()).searchParams.get('audience'),audience);
       assert.equal(await page.$eval(selector,e=>e.scrollWidth<=e.clientWidth+1),true,'Business content fits its page');
     };
     const openBusinessPicker=async key=>{
       await choose('[data-business-help="'+key+'"]');
       await page.waitForSelector('[role="dialog"] [data-business-options="'+key+'"]');
       assert.equal(await visibleContacts(),0,'No floating contact action over a selection');
       assert.ok(await page.$eval('[role="dialog"]',el=>{
         const r=el.getBoundingClientRect();
         return r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
       }),'Business dialog fits the viewport');
     };
     const businessChoice=async text=>{
       await page.$$eval('[data-business-options] button[aria-pressed]',(els,text)=>els.find(e=>e.textContent.includes(text)).click(),text);
       await choose('[data-business-apply]:enabled');
       await page.waitForSelector('[role="dialog"]',{hidden:true});
     };
     const businessSignup=()=>page.$eval('[data-business-signup]',e=>new URL(e.href).searchParams.get('estimate'));
     const businessTotal=()=>page.$eval('[data-business-total]',e=>e.innerText.replace(/\s+/g,' ').trim());
     const openPaid=async()=>{
       await choose('[data-business-option="paid"]');
       await businessPage('[data-business="paid"]','business');
     };
     await page.focus(choices+' > button:last-child');
     await page.keyboard.press('Enter');
     await businessPage('[data-business="compare"]','business-packages');
     await checkChoices(true);
     await checkContact(/Business/i);
     await page.screenshot({path:path.join(evidence,'business-comparison-'+width+'.png'),fullPage:true});
     await choose('[data-business-option="free"]');
     await businessPage('[data-free-business]','free-business');
     await checkContact(/Free Business/i);
     const terms=await page.$eval('[data-free-business]',e=>e.innerText.replace(/\s+/g,' '));
     assert.match(terms,/500 action credits per month.*1st/i);
     assert.match(terms,/open Manage.*save an entry.*download a report/i);
     assert.match(terms,/Always free.*View shared assets.*Send messages.*Share links/i);
     assert.match(terms,/1 credit per action.*view shared assets when you run out/i);
     assert.doesNotMatch(terms,/Invite an owner/);
     assert.ok(await page.$('[data-business-free][href="/auth?accountType=business&offer=free#signup"]'));
     await page.screenshot({path:path.join(evidence,'free-business-'+width+'.png'),fullPage:true});
     await choose('[data-business-compare]');
     await businessPage('[data-business="compare"]','business-packages');
     await openPaid();
     await checkContact(/Paid Business.*monthly/i);
     assert.ok(await page.$('[data-business-signup][href*="offer=business-standard-monthly"]'));
     assert.equal(await page.$('[data-business-total], [data-business-remove-admin]'),null);
     await openBusinessPicker('included');
     const included=await page.$eval('[data-business-options]',e=>e.innerText);
     assert.match(included,/staff/i);
     assert.match(included,/unlimited actions/i);
     await clickText('Back to package');
     await openBusinessPicker('billing');
     assert.match(await page.$eval('[data-business-period="monthly"]',e=>e.textContent),/R199 \/ month/);
     assert.match(await page.$eval('[data-business-period="annual"]',e=>e.textContent),/R1 999 \/ year.*Save R389 a year/);
     await choose('[data-business-period="annual"]');
     await page.keyboard.press('Escape');
     await page.waitForSelector('[role="dialog"]',{hidden:true});
     assert.ok(await page.$('[data-business-signup][href*="offer=business-standard-monthly"]'),'Cancel keeps monthly billing');
     await openBusinessPicker('admin');
     assert.ok(await page.$('[data-business-apply]:disabled'));
     await businessChoice('Up to 2 hours');
     await openBusinessPicker('setup');
     await page.screenshot({path:path.join(evidence,'dealer-setup-options-'+width+'.png')});
     await businessChoice('WhatsApp');
     assert.equal(await businessSignup(),'business-standard-monthly.assisted.2.none');
     assert.equal(await businessTotal(),'Monthly total R598 / month','One-off setup stays out of the monthly total');
     await choose('[data-business-help="hosting"]');
     await businessPage('[data-business="hosting"]');
     const bands=await page.$$eval('[data-business="hosting"] [data-band]',els=>els.map(e=>e.textContent));
     assert.equal(bands.length,4);
     for(const [index,band] of ['1–25','26–100','101–300','301+'].entries()){
       assert.ok(bands[index].includes(band),'All four asset ranges are available');
       assert.doesNotMatch(bands[index],/R\d/,'A combined hosting range has no fixed price');
     }
     await choose('[data-band="2"]');
     await page.screenshot({path:path.join(evidence,'dealer-hosting-'+width+'.png'),fullPage:true});
     await choose('[data-business-use-range]');
     await businessPage('[data-business="paid"]','business');
     assert.equal(await businessSignup(),'business-standard-monthly.assisted.2.host-2');
     assert.equal(await businessTotal(),'Monthly total R598 / month','Quoted hosting does not add a fixed fee');
     await openBusinessPicker('billing');
     await businessChoice('Yearly');
     assert.equal(await businessSignup(),'business-standard-annual.assisted.2.host-2');
     assert.equal(await businessTotal(),'Recurring costs R1 999 / year + R399 / month');
     await checkContact(/Paid Business.*yearly/i);
     await page.screenshot({path:path.join(evidence,'dealer-yearly-summary-'+width+'.png'),fullPage:true});
     await openBusinessPicker('included');
     assert.equal(await page.$eval('[data-business-options]',e=>e.innerText),included,'Monthly and yearly include identical services');
     await clickText('Back to package');
     await choose('[data-business-compare]');
     await businessPage('[data-business="compare"]','business-packages');
     await openPaid();
     assert.equal(await businessSignup(),'business-standard-annual.assisted.2.host-2','Comparing plans preserves optional help and hosting');
     await choose('[data-business-help="hosting"]');
     await choose('[data-business-no-hosting]');
     await businessPage('[data-business="paid"]','business');
     assert.equal(await businessSignup(),'business-standard-annual.assisted.2.none');
     await openBusinessPicker('admin');
     await businessChoice('More than 10');
     assert.equal(await businessSignup(),'business-standard-annual.assisted.custom.none');
     assert.equal(await page.$('[data-business-total]'),null,'No fixed total for quoted admin');
     await choose('[data-business-remove-admin]');
     assert.equal(await businessSignup(),'business-standard-annual.assisted.self.none');
     await choose('[data-business-help="fees"]');
     await page.waitForSelector('[role="dialog"] [data-service-fees]');
     assert.equal(await page.$$eval('[role="dialog"] details[open]',els=>els.length),0,'General service fees still start collapsed');
     await page.setViewport({width,height:1000});
     const feeSpacing=await page.$eval('[data-service-fees]',e=>{
      const cards=[...e.children].map(n=>n.getBoundingClientRect()),body=e.closest('[data-business-options]');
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
     for(const host of ['host','host-4']){
       const code='business-standard-annual.assisted.2.'+host;
       await page.evaluate(({offers,code})=>{
         history.replaceState(null,'','/pricing?resume='+code);
         fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
           key:code,signedIn:false,freeBusinessCredits:500,offers
         }));
       },{offers:businessPlans,code});
       await page.waitForFunction(expected=>document.querySelector('[data-business-signup]')?.href.includes('estimate='+expected+'#signup'),{},code);
       assert.equal(await businessTotal(),'Recurring costs R1 999 / year + R399 / month','Both saved and legacy package links restore billing and assistance');
     }
     await page.evaluate(offers=>{
       history.replaceState(null,'','/pricing?audience=free-business');
       fixturePricingRoot.render(React.createElement(require('app/pricing/pricing-content').default,{
         key:'signed-pricing',signedIn:true,initialAudience:'free-business',freeBusinessCredits:123,trialDays:30,
         offers:offers.map(plan=>({...plan,amountCents:plan.interval==='monthly'?23456:245600}))
       }));
     },businessPlans);
     await page.waitForSelector('[data-free-business]');
     assert.ok(await page.$('[data-free-business] a[href="/account"]'),'Existing users manage their account rather than create a duplicate');
     assert.equal(await page.$('[data-free-business] a[href="/auth?accountType=business&offer=free#signup"]'),null);
     await choose('[data-business-compare]');
     await page.waitForSelector('[data-business="compare"]');
     assert.equal(await page.$('a[href="/account"]'),null,'Account management stays inside the selected plan');
     assert.match(await page.$eval(choices,e=>e.textContent),/123 action credits per month.*R234\.56 \/ monthor R2 456 \/ year/,'Configured terms flow through to the Business choices');
     await openPaid();
     assert.equal(await page.$('[data-business-signup][href*="/auth"]'),null);
     await page.evaluate(()=>history.replaceState(null,'','/pricing?audience=owner'));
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
    if(mode==='guest'){
     assert.equal(await page.$$eval('main',els=>els.length),1,'Onboarding has one page landmark');
     assert.ok(await page.$('[aria-label="Authentication mode"]'),'Every onboarding screen shares the signup navigation');
     const frame=await page.$eval('h1',e=>e.closest('section').getBoundingClientRect().width);
     assert.ok(width===390?frame<=390:Math.abs(frame-640)<2,'Shared onboarding matches the login width');
    }
    if(mode.startsWith('signup-')||mode==='business-join'||mode==='business-register'){
     await page.addStyleTag({content:fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8')});
     await page.evaluate(()=>{
       const host=document.createElement('div');
       document.body.append(host);
       ReactDOM.createRoot(host).render(React.createElement(require('components/StepActionStyles').default));
     });
     const clickText=async text=>{assert.ok(await page.evaluate(t=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===t);e?.click();return !!e;},text),text);};
     const typeField=async(name,value)=>{const selector='input[name="'+name+'"]';await page.type(selector,value);assert.equal(await page.$eval(selector,e=>e.value),value,'Signup field '+name+' receives every character');};
     if(!Object.hasOwn(ownerSignupCases,mode)){
       const generic=mode==='signup-business',join=mode.startsWith('business-');
       if(generic){
         await page.click('#accountType-dropdown-button');
         await page.waitForSelector('[role=option]');
         assert.deepEqual(await page.$$eval('[role=option]',els=>els.map(e=>e.textContent)),['Owner','Business']);
         await page.keyboard.press('Escape');
         await page.waitForSelector('[role=listbox]',{hidden:true});
         await page.click('#accountType-dropdown-button');
         await page.waitForSelector('[role=option]');
         await page.$$eval('[role=option]',els=>els[1].click());
       }
       const params=new URLSearchParams(businessSignupCases[mode]);
       const form='[data-business-signup-form]',summary='[data-business-signup-summary]';
       const back='[data-journey-navigation] a[aria-label="Back to my package"]';
       await page.waitForSelector(form);
       assert.ok(await page.$('[data-journey-navigation] a[aria-label="Home"][href="/"]'));
       assert.equal(await page.$$eval('main',els=>els.length),1);
       if(mode==='signup-business-invalid'){
         await page.waitForSelector(summary+' [role="alert"]');
         assert.ok(await page.$(form+' [type="submit"]:disabled'),'Mismatched offer and estimate cannot create an account');
         assert.deepEqual(errors,[]);
         continue;
       }
       await page.waitForSelector(summary+' h2');
       assert.equal(await page.$eval('h1',e=>e.textContent),'Your business');
       assert.equal(await page.$(form+' [name="signupPlan"]'),null);
       assert.equal(await page.$(form+' [name=email]'),null);
       assert.ok(await page.evaluate((form,summary)=>{
         const a=document.querySelector(form).getBoundingClientRect(),b=document.querySelector(summary).getBoundingClientRect();
         return document.documentElement.scrollWidth<=innerWidth && b.width>0 &&
           (innerWidth>=1000 ? a.right<=b.left && a.top<b.bottom && b.top<a.bottom : a.bottom<=b.top || b.bottom<=a.top);
       },form,summary),'The isolated component fits without the production zoom wrapper');
       const details=await page.$eval(summary,e=>e.innerText.replace(/\s+/g,' '));
       const free=generic||join||params.get('offer')==='free';
       if(!generic&&!join){
         const edit=new URL(await page.$eval(back,e=>e.href));
         assert.equal(edit.searchParams.get('service'),params.get('service'));
         if(free)assert.equal(edit.searchParams.get('audience'),'free-business');
         else assert.equal(edit.searchParams.get('resume'),params.get('estimate'));
       }
       if(generic){
         await page.select('select[name=offer]','business-standard-monthly');
         await page.waitForSelector('aside button');
         await page.click('aside button');
         await page.waitForSelector('select[aria-label="Monthly admin"]');
         await page.select('select[aria-label="Monthly admin"]','5');
         await page.click('[data-signup-edit=package] button[type=submit]');
         await page.waitForSelector('[role=dialog]',{hidden:true});
         await page.select('select[name=offer]','business-standard-annual');
         assert.match(await page.$eval(summary,e=>e.textContent), /R1 999 \/ year.*R899 \/ month/);
         await page.select('select[name=offer]','free');
         await page.waitForFunction(()=>document.querySelector('aside h2').textContent==='Free Business');
       }
       if(free){
         assert.match(details,/Free Business.*500 action credits per month.*R0 \/ month/);
         assert.doesNotMatch(details,/invoice|Optional services/);
       }else{
         assert.match(details,/Paid Business.*Unlimited actions.*staff access.*We’ll email your invoices/);
         if(mode==='signup-business-software'){
           assert.match(details,/R199 \/ month/);
           assert.doesNotMatch(details,/Optional services|Separate quote/);
         }else{
           assert.match(details,/Optional services.*101–300 assets.*Separate quote/);
           assert.match(details,/R1 999 \/ year.*R399 \/ month.*R250 \/ hour/);
         }
       }
       await typeField('businessName','Example Business');
       await typeField('name','Example User');
       if(params.get('service')){
         await typeField('phone','abc');
         await clickText('Continue');
         await page.waitForSelector('input[name=phone][aria-invalid=true]:focus');
         assert.match(await page.$eval(form+' [role=alert]',e=>e.textContent),/valid contact number/);
         assert.equal(signupFixture.signups.length,0);
         await page.$eval('input[name=phone]',e=>e.select());
       }
       await typeField('phone','0820000000');
       if(!params.get('service')){
         await clickText('Continue');
         await page.waitForSelector('[role=alert]');
         assert.equal(signupFixture.signups.length,0);
         await page.click('#accountSubtype-dropdown-button');
         await page.waitForSelector('[role=option]');
         assert.equal(await page.$$eval('[role=option]',els=>els.length),9);
         await page.$$eval('[role=option]',els=>els.find(e=>e.textContent.includes('Insurance')).click());
         await page.waitForSelector('[role=listbox]',{hidden:true});
       }
       assert.equal(await page.$eval('[name=accountSubtype]',e=>e.value),'insurance-services');
       await clickText('Continue');
       await page.waitForSelector('[name=email]');
       await page.click('[data-journey-navigation] button');
       await page.waitForSelector('[name=businessName]');
       assert.equal(await page.$eval('[name=businessName]',e=>e.value),'Example Business');
       await clickText('Continue');
       await page.waitForSelector('#business-heading:focus');
       assert.equal(await page.$('input[name=confirmPassword]'),null);
       await typeField('email','business@example.test');
       await typeField('password','Example-123');
       await page.click('button[aria-label="Show password"]');
       assert.equal(await page.$eval('[name=password]',e=>e.type),'text');
       await page.click('button[aria-label="Hide password"]');
       await page.click('[name=terms]');
       const changes=mode==='signup-business-package';
       if(free){
         assert.equal(await page.$('[name=billingAddress], [name=billingAccepted]'),null);
       }else{
         await typeField('billingAddress','1 Example Road, George');
         assert.equal(await page.$eval(form,e=>e.checkValidity()),false);
         const consent=await page.$eval('[name=billingAccepted]',e=>e.labels[0].innerText);
         assert.match(consent,changes?/R1 999 per year for the software by invoice/:/R199 per month for the software by invoice/);
         assert.doesNotMatch(consent,/R399|hosting|setup/i);
         await page.click('[name=billingAccepted]');
         if(changes){
           await clickText('Change');
           await page.waitForSelector('[name=billingEmail]');
           assert.equal(await page.$eval('[name=billingName]',e=>e.value),'Example Business');
           await page.$eval('[name=billingEmail]',e=>e.value='accounts@example.test');
           await clickText('Save changes');
           await page.waitForSelector('[role=dialog]',{hidden:true});
           await clickText('Edit package');
           await page.waitForSelector('[name=interval]');
           await page.select('[name=interval]','monthly');
           await clickText('Cancel');
           await page.waitForSelector('[role=dialog]',{hidden:true});
           assert.equal(await page.$eval('[name=billingAccepted]',e=>e.checked),true);
           await clickText('Edit package');
           await page.waitForSelector('[name=interval]');
           assert.equal(await page.$eval('[name=interval]',e=>e.value),'annual');
           await page.select('[name=interval]','monthly');
           await clickText('Save changes');
           await page.waitForSelector('[role=dialog]',{hidden:true});
           assert.equal(await page.$eval('[name=billingAccepted]',e=>e.checked),false);
           assert.equal(await page.$eval('[name=terms]',e=>e.checked),true);
           assert.equal(await page.$eval('[name=password]',e=>e.value),'Example-123');
           assert.match(await page.$eval('[name=billingAccepted]',e=>e.labels[0].innerText),/R199 per month/);
           assert.match(await page.$eval(summary,e=>e.innerText.replace(/\s+/g,' ')),/R199 \/ month.*R399 \/ month/);
           await page.click('[name=billingAccepted]');
           await clickText('Edit package');
           await page.waitForSelector('[name=interval]');
           await page.select('select[aria-label="Monthly admin"]','5');
           await clickText('Save changes');
           await page.waitForSelector('[role=dialog]',{hidden:true});
           assert.equal(await page.$eval('[name=billingAccepted]',e=>e.checked),true,'Changing only a quote preserves software consent');
           assert.equal(new URL(page.url()).searchParams.get('estimate'),'business-standard-monthly.assisted.5.host-3');
         }
       }
       if(mode==='signup-business-free'||changes){
         await page.goBack();
         await page.waitForSelector('input[name=businessName]');
         assert.equal(await page.$eval('input[name=phone]',e=>e.value),'0820000000');
         assert.equal(await page.$eval('input[name=accountSubtype]',e=>e.value),'insurance-services');
         if(changes)assert.equal(new URL(page.url()).searchParams.get('estimate'),'business-standard-monthly.assisted.5.host-3');
         await page.goForward();
         await page.waitForSelector('input[name=email]');
         assert.equal(await page.$eval('input[name=email]',e=>e.value),'business@example.test');
         assert.equal(await page.$eval('input[name=password]',e=>e.type),'password');
         assert.doesNotMatch(await page.evaluate(()=>location.href+JSON.stringify(history.state)),/business@example|Example-123|Example Business|0820000000/);
         if(changes){
           assert.equal(await page.$eval('[name=billingAccepted]',e=>e.checked),true);
           assert.match(await page.$eval(form,e=>e.innerText),/accounts@example.test/);
         }
         assert.equal(signupFixture.signups.length,0);
       }
       await clickText('Create my account');
       await page.waitForSelector(form,{hidden:true});
       assert.equal(signupFixture.signups.length,1);
       const [body]=signupFixture.signups;
       assert.equal(body.accountType,'business');
       assert.equal(body.accountSubtype,'insurance-services');
       assert.equal(body.signupPlan,free?'free':'paid');
       assert.equal(body.acceptedTerms,true);
       assert.equal(body.partnerDirectoryEnabled,false);
       assert.equal(body.termsVersion,7);
       for(const key of ['estimate','ownerEstimate','admin','hosting','amountCents','price'])assert.ok(!(key in body));
       if(free){
         for(const key of ['planKey','billingAccepted','billingEmail','businessEstimate'])assert.ok(!(key in body));
         await page.waitForFunction(()=>document.body.innerText.includes('Please resend the verification email'));
         await clickText('Resend link');
         await page.waitForFunction(()=>document.body.innerText.includes('A new verification link has been sent.'));
         assert.equal(signupFixture.verifications.length,2);
         assert.equal(signupFixture.signups.length,1);
       }else{
         assert.equal(body.planKey,'business-standard-monthly');
         if(!changes)assert.ok(!('businessEstimate' in body));
         else assert.equal(body.businessEstimate,'business-standard-monthly.assisted.5.host-3');
         assert.equal(body.billingPlanVersion,15);
         assert.equal(body.billingAccepted,true);
         assert.equal(body.billingName,'Example Business');
         assert.equal(body.billingEmail,changes?'accounts@example.test':'business@example.test');
         assert.equal(body.email,'business@example.test');
         assert.equal(signupFixture.verifications[0].callbackURL,'/pending-payment');
         assert.equal(new URL(page.url()).pathname,'/pending-payment');
       }
       assert.deepEqual(errors,[]);
       continue;
     }
     if(signupFixture){
       if(mode==='signup-owner-direct'||mode==='signup-owner-no-trial'){
         await page.click('button[aria-label^="What would you like to use atASSET for?"]');
         await page.waitForSelector('[role="option"]');
         await page.click('[role="option"]');
       }
       await page.waitForSelector('[data-owner-signup-form]');
       if(mode==='signup-owner-invalid'||mode==='signup-owner-disabled'){
         await page.waitForSelector('form [role="alert"]');
         assert.equal(await page.$eval('form [type="submit"]',button=>button.disabled),true);
         assert.equal(signupFixture.signups.length,0,'Unmatched package cannot be silently substituted');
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
         assert.doesNotMatch(summary,/No payment today/);
         assert.match(summary,signupFixture.held?/We’ll email your invoices\./:/We’ll email your software invoice\. No automatic deductions\./);
         const consent=await page.$eval('[name="billingAccepted"]',input=>input.labels[0].innerText.replace(/\s+/g,' '));
         assert.match(consent,annual?/per year by invoice/:/per month by invoice/);
         assert.equal(consent.includes('when billing starts'),signupFixture.held);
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
       assert.equal(signupFixture.signups.length,1,'Email retry does not create a second owner');
       assert.equal(signupFixture.verifications.length,2);
       assert.ok(signupFixture.verifications.every(item=>item.callbackURL==='/asset-register'&&item.email==='owner@example.test'));
       const [body]=signupFixture.signups;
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
  console.log('PASS Owner and Business package choices, signup, invoice cards, suspension, invoice preview and responsive email design');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
