const setVat = require('../tests/helpers/vat-switch.cjs');
/* Render the actual Asset Register disposal JSX with local state; no API mutations. */
const applyGlobalCompositions = require('../tests/helpers/global-css-compositions.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/AppHeader':'module.exports=()=>null;'};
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
 applyGlobalCompositions(sheet, map, prefix);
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
add('app/asset-register/page.module.css');
add('app/asset-register/DisposedActions');
add('app/account/page.module.css');
add('components/WholeRowGrid');
add('components/MarketplaceOutcomeModal.module.css');
add('components/asset-register/AssetDisposal.module.css');
add('components/documents/PaperworkDocumentPicker');
add('components/asset-register/AssetCardDetails.module.css');
add('components/asset-register/ShareRecipientIcons');
add('lib/disposal-document-options');
add('lib/account-document-taxonomy');
add('components/DateInput');
add('components/VatPriceInput');add('components/PricingVatToggle');
add('components/asset-register/RegisterInteraction');
add('components/asset-register/DisposalIcon');
add('components/asset-register/DisposalConfirmation');
add('components/asset-register/AssetFlowProgress');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';
const client=fs.readFileSync(path.join(root,'app/asset-register/asset-register-client.tsx'),'utf8');
const modalStart=client.indexOf('aria-labelledby="disposal-title"');
assert(modalStart>=0,'Asset disposal modal must exist');
const start=client.lastIndexOf('<section ',modalStart);
const formEnd=client.indexOf('</form>',start);
assert(start>=0 && formEnd>modalStart,'Asset disposal section and form must exist');
const end=formEnd+7;
const jsx=client.slice(start,end)+'</section>';
const introStart=client.indexOf('{deleteCandidateAsset?.saved ? (');
const introEnd=client.indexOf(') : null}',introStart);
assert(introStart>=0 && introEnd>introStart,'Expected the disposal review and new outcome branches');
const intro=client.slice(introStart,introEnd+') : null}'.length);
const freshDraft=client.slice(client.indexOf('function createDisposalDraft()'),client.indexOf('const DISPOSAL_WIZARD_STEPS'));
const helpers=client.slice(client.indexOf('const DISPOSAL_WIZARD_STEPS'),client.indexOf('type PartnerDirectoryEntry'));
const next=client.slice(client.indexOf('  function flagDisposalField('),client.indexOf('  async function openAcquisitionDetails('));
const source=`
const {useRegisterExit}=require('components/asset-register/RegisterInteraction');
const {DisposalDetailsDialog}=require('app/asset-register/DisposedActions');
const WholeRowGrid=require('components/WholeRowGrid').default;
const disposalStyles=require('components/MarketplaceOutcomeModal.module.css'),disposalLayout=require('components/asset-register/AssetDisposal.module.css');
const PaperworkDocumentPicker=require('components/documents/PaperworkDocumentPicker').default;
const SavedDocumentPreviewButton=require('components/documents/SavedDocumentPreviewButton').default;
const PendingDocumentPreviewButton=require('components/documents/PendingDocumentPreviewButton').default;
const {DocumentIcon}=require('components/asset-register/ShareRecipientIcons');
const {disposalDocumentLabels}=require('lib/disposal-document-options');
const {getAccountDocumentTypeLabel}=require('lib/account-document-taxonomy');
const cardLayout=require('components/asset-register/AssetCardDetails.module.css');
const {DisposalFeedback}=require('components/asset-register/DisposalConfirmation');
const DisposalConfirmation=require('components/asset-register/DisposalConfirmation').default;
const DateInput=require('components/DateInput').default;
const PricingVatToggle=require('components/PricingVatToggle').default;
const VatPriceInput=require('components/VatPriceInput').default;
const DisposalIcon=require('components/asset-register/DisposalIcon').default;
const AssetFlowProgress=require('components/asset-register/AssetFlowProgress').default;
${helpers}
const styles=require('app/asset-register/page.module.css'),accountStyles=require('app/account/page.module.css');
const {requiresDisposalFeedback,amountForOutcome,disposalDateError,disposalDayLabel}=require('lib/disposal-rules');
const {outcomeLabel}=require('lib/disposal-summary');
const lifecycleToday=()=>'2026-10-26';
${freshDraft}
function Fixture({reason,editing,transfersBlocked}){
 const savedDisposal=editing ? {reason,transferStatus:editing==='pending'?'pending':null,day:'2026-10-26',influence:'yes',amount:5000,note:'Transferred to buyer'} : undefined;
 const [disposalEditError,setDisposalEditError]=React.useState('');
 const [deleteConfirmation,setDeleteConfirmation]=React.useState('');
 const replacingDisposalFile=React.useRef(null);
 const setDisposalUploadFiles=files=>{window.uploadFiles=files?.map(file=>file.name) ?? null;};
 const vaultDocumentsLoadingByAssetId={},vaultDocumentsErrorByAssetId={};
 const vaultDocumentsByAssetId={fixture:[
   {id:'receipt',fileName:'scrap-receipt.pdf',documentType:'accounting-record',disposalReason:'scrapped'},
   {id:'old-sale',fileName:'sale.pdf',documentType:'sales-invoice'},
   {id:'maintenance',fileName:'service.pdf',documentType:'service-record'},
 ]};
 const assetVaultDocumentDownloadUrl=()=>'/api/documents/receipt/download';
 const [showIntro,setShowIntro]=React.useState(!reason || editing);
 const [disposalWizardStep,setDisposalWizardStep]=React.useState(reason && !editing ? (reason==='mistake_duplicate' ? 2 : requiresDisposalFeedback(reason) ? 5 : 4) : 1);
 const [disposalDraft,setDisposalDraft]=React.useState(()=>reason ? {...createDisposalDraft(),reason,disposalAmountExVat:'5000',aim4priceOutcomeInfluence:'yes'} : createDisposalDraft());
 ${client.slice(client.indexOf('  const disposalTransaction ='),client.indexOf('  const disposalBodyRef ='))}
 window.disposalDraft=disposalDraft;
 const disposalBodyRef=React.useRef(null),disposalCandidateAsset={id:'fixture',title:'2022 John Deere 6135B',photo:'data:image/png;base64,${fs.readFileSync(path.join(root,'public/brand/Tractor.png')).toString('base64')}'},busyDeleteId=null;
 ${client.slice(client.indexOf('  const disposalDocuments = disposalCandidateAsset'), client.indexOf('  const editorVaultDocuments ='))}
 const disposalSaving=React.useRef(false);
 ${client.slice(client.indexOf('  const disposalDirty ='),client.indexOf('  const exitGuard ='))}
 const exitGuard=useRegisterExit(disposalDirty);
 ${client.slice(client.indexOf('  function requestDisposalExit()'),client.indexOf('  const isShareModalFocusOpen ='))}
 const setNotice=()=>{},setDisposalCandidateAsset=()=>setShowIntro(true);
 ${client.slice(client.indexOf('  function stageDisposalDocuments('),client.indexOf('  function openDisposalReview('))}
 window.stageFile=name=>ReactDOM.flushSync(()=>stageDisposalDocuments([{requestId:name,file:new File(['draft preview'],name,{type:'text/plain'}),documentType:'accounting-record'}]));
 function handleConfirmDisposal(event){event.preventDefault();window.saved={...disposalDraft};if(window.closeAfterSave) closeDisposalDraft();}
 ${next}
 const deleteCandidateAsset={...disposalCandidateAsset,summary:'2022 · Good · R 50 000',saved:savedDisposal},handleConfirmDeleteAsset=()=>setShowIntro(false),closeDeleteConfirmDialog=()=>{};
 if(showIntro)return <main className={styles.page}>${intro}</main>;
 return <div className={disposalStyles.backdrop}>${jsx}{exitGuard.dialog}</div>;
}
const root=ReactDOM.createRoot(document.getElementById('app'));window.renderFixture=(reason,editing=false,transfersBlocked=false)=>{window.saved=null;ReactDOM.flushSync(()=>root.render(<Fixture key={Math.random()} reason={reason} editing={editing} transfersBlocked={transfersBlocked}/>));};`;
const fixture=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'],pipe:true,headless:true});
 try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const theme=fs.readFileSync(path.join(root,'public/app-theme.css'),'utf8');
 const scrollbars=fs.readFileSync(path.join(root,'app/modal-scrollbars.css'),'utf8');
 const font=fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff')).toString('base64');
 await page.setContent('<style>@font-face{font-family:Montserrat;src:url(data:font/woff;base64,'+font+');font-weight:100 900}'+theme+scrollbars+'*{box-sizing:border-box}body{margin:0;font-family:Arial}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});await page.addScriptTag({content:runtime+fixture});
 assert.deepEqual(errors,[],'Fixture must initialise without browser errors');
 assert.equal(await page.evaluate(()=>typeof window.renderFixture),'function','Fixture renderer must be installed');
 async function click(text){await page.$$eval('button',(buttons,text)=>{const b=buttons.find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text);if(!b||b.disabled)throw Error('Unavailable '+text);b.click();},text);}
 async function checkProgress(step) {
   const bar = await page.$eval('header [role="progressbar"]', el => {
     const segments = [...el.children];
     const first = segments[0].getBoundingClientRect();
     return {
       step: Number(el.getAttribute('aria-valuenow')),
       label: el.getAttribute('aria-valuetext'),
       current: segments.findIndex(s => s.hasAttribute('data-current')) + 1,
       reviewed: segments.map(s => s.hasAttribute('data-reviewed')),
       slimRow: segments.every(s => {
         const rect = s.getBoundingClientRect();
         return rect.top === first.top && rect.height > 0 && rect.height <= 8 && Math.abs(rect.width - first.width) < 1;
       }),
     };
   });
   const labels = ['Outcome', 'Details', 'Documents', ...(await page.evaluate(()=>['sold','traded_in','scrapped'].includes(window.disposalDraft.reason)) ? ['Feedback'] : []), 'Information'];
   assert.deepEqual(bar, { step, label: labels[step - 1] + ', section ' + step + ' of ' + labels.length, current: step,
     reviewed: labels.map((_, i) => i < step - 1), slimRow: true });
 }
 for(const [width,height,themeName] of [[1440,660,'light'],[390,667,'light'],[1280,720,'dark']]){
   await page.setViewport({width,height});
   await page.evaluate(t=>{document.documentElement.dataset.appTheme=t;window.renderFixture('');},themeName);
   await page.waitForSelector('[role="alertdialog"]');
   const launch=await page.$eval('[role="alertdialog"] > :last-child button:last-child span',s=>{const cs=getComputedStyle(s.closest('button'));return [cs.backgroundColor,cs.backgroundImage,s.textContent];});
   assert.deepEqual(launch,['rgb(170, 48, 56)','none','Choose outcome']);
   await click('Choose outcome');
   const reasons='[aria-label="Reason for removing asset"] button:not([data-removal])';
   await page.waitForSelector(reasons);
   await checkProgress(1);
   const neutral=themeName==='light'?'rgb(255, 255, 255)':'rgb(32, 56, 47)';
   const initial=await page.$$eval(reasons,bs=>bs.map(b=>[b.getAttribute('aria-pressed'),getComputedStyle(b).backgroundColor,getComputedStyle(b).backgroundImage]));
   assert(initial.every(([pressed,bg,image])=>pressed==='false' && bg===neutral && image==='none'));
   await page.hover(reasons);
   assert.equal(await page.$eval(reasons,b=>getComputedStyle(b).backgroundColor),neutral);
   const selected = themeName === 'light' ? 'rgb(225, 239, 234)' : 'rgb(41, 67, 56)';
   async function checkChoiceColors(selector) {
     await page.waitForFunction((selector, selected, neutral) => {
       const buttons = [...document.querySelectorAll(selector)];
       return buttons.some(b => b.getAttribute('aria-pressed') === 'true') && buttons.every(b =>
         getComputedStyle(b).backgroundColor === (b.getAttribute('aria-pressed') === 'true' ? selected : neutral));
     }, {timeout: 3000}, selector, selected, neutral);
   }
   assert.equal(await page.$eval('#disposal-title',el=>el.textContent),'What happened to this asset?');
   assert.equal(await page.$eval('[data-removal]:last-child',el=>el.textContent),'Added by mistake');
   await click('Sold');
   assert(await page.$eval('[data-removal]', el => el.getBoundingClientRect().bottom <= document.querySelector('footer').getBoundingClientRect().top), 'All outcomes must fit above the footer');
   await page.screenshot({path:'/tmp/disposal-design-grid-'+width+'.png'});
   await checkChoiceColors(reasons);
   await click('Traded in');
   await checkChoiceColors(reasons);
   assert.equal(await page.$$eval(reasons+'[aria-pressed="true"]',bs=>bs.map(b=>b.textContent).join('')),'Traded in');
   await click('Next');await page.waitForSelector('#asset-disposal-amount');
   await checkProgress(2);
   const geometry=await page.evaluate(()=>{
     const input=document.querySelector('#asset-disposal-amount'),note=document.querySelector('[data-asset-outcome-dialog] textarea');
     const body=note.closest('section').parentElement, date=body.querySelector('input');
     return {bar:getComputedStyle(body).scrollbarWidth, inputFont:getComputedStyle(input).fontFamily,
       sideBySide:input.getBoundingClientRect().left>date.getBoundingClientRect().right-1,
       fits:body.scrollHeight<=body.clientHeight+1,barNote:getComputedStyle(note).scrollbarWidth};
   });
   assert.equal(geometry.bar,'none');assert.equal(geometry.barNote,'none');assert.match(geometry.inputFont,/Montserrat/);
   assert.equal(geometry.sideBySide,width>720);
   if(width>720)assert(geometry.fits,'Details should fit the desktop dialog');
   await setVat(page,'Amount VAT basis',false);
   await page.click('[aria-label="Open calendar"]');await page.waitForSelector('dialog[open]');
   assert.equal(await page.$eval('dialog[open]',b=>getComputedStyle(b).scrollbarWidth),'none');
   await page.keyboard.press('Escape');
   await click('Next');
   await checkProgress(3);
   assert.ok(await page.$('#asset-disposal-documents-title'));
   assert.equal(await page.$('#asset-disposal-amount'),null);
   await click('Back');
   await checkProgress(2);
   await click('Next');
   await click('Next');await checkProgress(4);
   assert.ok(await page.$('#disposal-feedback'));
   await page.screenshot({path:'/tmp/disposal-design-feedback-'+width+'.png'});
   assert(await page.$eval('footer button[type=submit]',b=>b.disabled));
   await page.$eval('form',form=>form.requestSubmit());
   await checkProgress(4);
   await click('Not sure');
   assert.equal(await page.$('#disposal-feedback[data-unanswered]'), null);
   await click('Next');await checkProgress(5);
   assert.equal(await page.$('dl + div svg'),null);
   await page.screenshot({path:'/tmp/disposal-design-confirm-'+width+'.png'});
   assert.equal(await page.$eval('[role="switch"]',b=>b.getAttribute('aria-checked')),'false');
   assert.equal(await page.$eval('#disposal-title',el=>el.textContent),'Confirm trade-in');
 }
 await page.evaluate(()=>{document.documentElement.dataset.appTheme='light';});
 for(const width of [1440,390]){
 await page.setViewport({width,height:900});
 for(const reason of ['sold','traded_in','scrapped','written_off','other','donated','stolen','transferred']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector('#asset-register-transfer-title');
 const hasFeedback=['sold','traded_in','scrapped'].includes(reason);
 assert.equal(await page.$('#disposal-feedback'),null);
 if(hasFeedback){await click('Back');assert.ok(await page.$('#disposal-feedback'));}
 await click('Back');await click('Back');await page.waitForSelector('#asset-disposal-amount');
 assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'5 000');
 await setVat(page,'Amount VAT basis',true);assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'5 750');
 await page.focus('#asset-disposal-amount');await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type('115.23');
 assert(Math.abs(Number(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat))-100.2)<0.000001);
 for(let i=0;i<3;i++){await setVat(page,'Amount VAT basis',false);assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'100.2');await setVat(page,'Amount VAT basis',true);assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'115.23');}
 assert(Math.abs(Number(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat))-100.2)<0.000001,'Toggling must not change the saved basis');
 assert(await page.$eval('#asset-disposal-amount',el=>el.getAttribute('aria-label').includes('including VAT')));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'VAT controls must fit mobile');
 assert.equal(await page.$eval('[aria-label="Amount VAT basis"] span',track=>getComputedStyle(track).backgroundColor),'rgb(25, 94, 71)');
 await page.screenshot({path:'/tmp/disposal-vat-'+reason+'-'+width+'.png'});
 await click('Next');await click('Next');
 if(hasFeedback)await click('Next');
 assert.match(await page.$$eval('dl > div',rows=>rows.find(row=>/amount$/i.test(row.querySelector('dt')?.textContent)).querySelector('dd').textContent),/^R 115[.,]23 incl[.] VAT$/,'Review must show a rounded amount and explicit VAT basis');
 if(hasFeedback)await click('Back');
 await click('Back');await click('Back');
 assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'115.23','Back navigation preserves amount and VAT basis');
 await page.focus('#asset-disposal-amount');await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.press('Backspace');
 await setVat(page,'Amount VAT basis',false);assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'');assert.equal(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat),'');
 if(reason==='written_off'){
   assert.equal(await page.$eval('label[for="asset-disposal-amount"]',el=>el.childNodes[0].textContent.trim()),'How much did you recover?');
   await page.focus('#asset-disposal-amount');await page.keyboard.type('0');
   assert.equal(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat),'0');
   await page.keyboard.press('Backspace');
   assert.equal(await page.evaluate(()=>window.disposalDraft.disposalAmountExVat),'');
 }
 }
 for(const label of ['Sold','Traded in','Scrapped']){
   await page.evaluate(()=>window.renderFixture());
   await click('Choose outcome');await click(label);
   await click('Next');await click('Next');await click('Next');
   await checkProgress(4);
   assert.equal(await page.$$eval('#disposal-feedback[data-unanswered] button',bs=>bs.length),3);
   assert(await page.$eval('footer button[type=submit]',b=>b.disabled));
   await click('No');await click('Next');await checkProgress(5);
   if(label==='Scrapped') assert.equal(await page.$('[role="switch"]'),null);
   // A successful save clears the draft, shrinking the flow from five steps to four.
   await page.evaluate(()=>{window.closeAfterSave=true;});
   await click(label==='Sold'?'Save sale':label==='Traded in'?'Save trade-in':'Save disposal');
   await page.evaluate(()=>{window.closeAfterSave=false;});
   assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'no');
   await click('Choose outcome');
   await checkProgress(1);
   assert.equal(await page.evaluate(()=>window.disposalDraft.reason),'');
 }
 for(const reason of ['sold','traded_in']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector('#asset-register-transfer-title');
 assert.equal(await page.$('#asset-disposal-information-title'),null);await checkProgress(5);assert.equal(await page.evaluate(()=>window.saved),null);await click('Back');
 const feedback='#disposal-feedback button';
 for (const [index,value] of [[0,'yes'],[1,'no'],[2,'unsure'],[0,'yes'],[1,'no']]) {
   await (await page.$$(feedback))[index].click();
   assert.equal(await page.evaluate(()=>window.disposalDraft.aim4priceOutcomeInfluence),value);
 }
 await click('Next');
 const save=reason==='sold'?'Save sale':'Save trade-in';
 assert.equal(await page.$eval('[role="switch"]',b=>b.getAttribute('aria-checked')),'false');
 assert.ok(await page.$('#asset-register-transfer-title'));
 await click('What gets transferred?');
 await page.waitForSelector('[aria-label="Back to confirmation"]');
 assert(await page.evaluate(()=>document.body.innerText.includes('Warranty documents')));
 await page.click('[aria-label="Back to confirmation"]');
 assert.equal(await page.evaluate(()=>window.saved),null);
 await page.screenshot({path:'/tmp/disposal-destination-'+reason+'-'+width+'.png'});
 await click(save);assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'no');assert.equal(await page.evaluate(()=>window.saved.transferAction),'archive');
 await page.click('[role="switch"]');
 await click('Back');await click('Next');
 assert.equal(await page.$eval('[role="switch"]',b=>b.getAttribute('aria-checked')),'true');
 await click('Save & generate code');assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'no');assert.equal(await page.evaluate(()=>window.saved.transferAction),'claim_code');
 await page.evaluate(reason=>window.renderFixture(reason,false,true),reason);
 await page.waitForSelector('#asset-register-transfer-title');
 assert.equal(await page.$('[role="switch"]'),null,'Support cannot generate a transfer code');
 await click(save);assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'yes');assert.equal(await page.evaluate(()=>window.saved.transferAction),'archive');
 }
 await page.evaluate(()=>window.renderFixture('sold'));
 await click('Back'); await click('Back'); await click('Back'); await click('Back');
 await click('Stolen'); await click('Next');
 assert.equal(await page.$eval('#asset-disposal-amount',el=>el.value),'','Sale amount must not become a recovery');
 const dateInput = '[data-asset-outcome-dialog] input[placeholder="DD/MM/YYYY"]';
 await page.focus(dateInput); await page.keyboard.down('Control'); await page.keyboard.press('A'); await page.keyboard.up('Control');
 await page.keyboard.type('31/12/2999'); await click('Next');
 assert.match(await page.$eval('[role="alert"]',el=>el.innerText),/future/);
 assert.equal(await page.evaluate(()=>window.saved),null);
 await page.evaluate(()=>window.renderFixture(''));
 const buttonAppearance = button => {
   const css = getComputedStyle(button);
   return [css.backgroundColor, css.backgroundImage, css.border, css.borderRadius, css.boxShadow, css.fontSize, css.fontWeight, css.minHeight, css.paddingInline];
 };
 const chooseAppearance = await page.$eval('[role="alertdialog"] > :last-child button:last-child',buttonAppearance);
 await click('Choose outcome');await click('Added by mistake');
 await page.waitForSelector('#asset-disposal-information-title');
 assert.equal(await page.$eval('#disposal-title',el=>el.textContent),'Delete asset?');
 assert(await page.$eval('footer button[type=submit]',button=>button.disabled));
 assert(await page.$eval('label input', el => parseFloat(getComputedStyle(el).paddingLeft) >= 12), 'DELETE needs space before the caret');
 await page.type('label input','DELETE');
 assert(!await page.$eval('footer button[type=submit]',button=>button.disabled));
 assert.deepEqual(await page.$eval('footer button[type=submit]',buttonAppearance),chooseAppearance);
 assert.match(await page.$eval('#asset-disposal-information-title',el=>el.textContent),/cannot restore it from Disposed Assets/);
 assert.equal(await page.$('[role="switch"]'),null);
 await click('Back');await page.waitForSelector('#asset-disposal-outcome-title');
 for(const reason of ['sold','traded_in']){
   await page.evaluate(r=>window.renderFixture(r,'pending'),reason);
   await click('Edit disposal details');
   assert(await page.$eval('button[aria-pressed="false"]',b=>b.disabled));
   await click('Next');await click('Next');await click('Next');
   const facts=await page.$eval('#asset-register-transfer-title',el=>el.textContent);
   assert(facts.includes(reason==='sold'?'Sale date':'Trade-in date'));
   assert(facts.includes('Disposal documents'));
   assert.equal(await page.$('[role="switch"]'),null);
   assert.match(await page.$eval('form',f=>f.textContent),/Transfer status · Pending/);
   await click('Save changes');
   assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'yes');
 }
 await page.evaluate(()=>window.renderFixture('sold',true));
 const aligned = await page.$eval('[role="dialog"]', dialog=>{
   const header=dialog.querySelector('header');
   const summary=header.nextElementSibling.firstElementChild;
   const title=summary.querySelector('strong').parentElement.getBoundingClientRect();
   const details=dialog.querySelector('dl').getBoundingClientRect();
   return !summary.querySelector('svg') && Math.abs(title.left-details.left)<1 && Math.abs(title.right-details.right)<1;
 });
 assert(aligned,'Disposal details should align with the text-only asset summary');
 const review=await page.$eval('[role="dialog"]',el=>el.innerText);
 for(const label of ['Asset disposal details','Disposed on 26 October 2026','Disposal method','Sold','R 5 000','Disposal notes','Transferred to buyer']) assert(review.includes(label),label);
 await click('Edit disposal details');
 await page.waitForSelector('#asset-disposal-outcome-title');
 assert.equal(await page.$eval('#disposal-title',el=>el.textContent),'What happened to this asset?');
 await click('Scrapped');await click('Next');
 assert.equal(await page.$('select'),null);
 assert(!await page.evaluate(()=>document.body.textContent.includes('Upload a document')));
 await click('Next');await page.waitForSelector('#asset-disposal-documents-title');assert.equal(await page.$('details,select'),null);await page.click('[aria-label="Choose disposal documents"] + span + span');
 assert.deepEqual(await page.evaluate(()=>window.uploadFiles),[]);
 await page.$eval('[aria-label="Choose disposal documents"]', input=>{
   const data=new DataTransfer();data.items.add(new File(['invoice'],'invoice.pdf',{type:'application/pdf'}));
   input.parentElement.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
 });
 assert.deepEqual(await page.evaluate(()=>window.uploadFiles),['invoice.pdf']);
 assert.deepEqual(await page.$$eval('[aria-label="Uploaded disposal documents"] strong', nodes=>nodes.map(n=>n.textContent)),['scrap-receipt.pdf','sale.pdf']);
 await page.evaluate(()=>window.stageFile('estimate.txt'));
 const pending='[aria-label="Documents ready to save"]';
 await page.waitForSelector(pending,{timeout:3000}).catch(e=>{throw Error(e.message+' '+JSON.stringify(errors));});
 assert.match(await page.$eval(pending, el=>el.textContent), /estimate.txt.*Ready to save/);
 await page.click('[aria-label="Preview estimate.txt"]');
 await page.waitForFunction(()=>document.querySelector('dialog[open] pre')?.textContent==='draft preview');
 await page.keyboard.press('Escape');
 await page.click('[aria-label="Replace estimate.txt"]');
 await page.evaluate(()=>window.stageFile('invoice.txt'));
 assert.equal(await page.$$eval(pending+' strong',xs=>xs.map(x=>x.textContent).join()),'invoice.txt');
 await page.evaluate(()=>window.stageFile('remove.txt'));
 await page.click('[aria-label="Remove remove.txt"]');
 assert.equal(await page.$('[aria-label="Preview remove.txt"]'),null);
 assert.equal(await page.evaluate(()=>window.saved),null);
 await click('Next');
 assert(await page.$('#asset-register-transfer-title'));
 assert(await page.$eval('#asset-register-transfer-title',title=>{
   const card=title.parentElement.parentElement;
   const facts=card.nextElementSibling.getBoundingClientRect();
   const bounds=card.getBoundingClientRect();
   const inset=parseFloat(getComputedStyle(card).paddingLeft)+parseFloat(getComputedStyle(card).borderLeftWidth);
   return Math.abs(facts.left-bounds.left-inset)<1 && Math.abs(bounds.right-facts.right-inset)<1;
 }), 'Confirmation facts should follow both asset card insets');
 assert.match(await page.$eval('form',el=>el.textContent),/Documents ready to save · invoice.txt/);
 assert(!await page.evaluate(()=>document.body.textContent.includes('Supporting invoice')));
 assert(await page.evaluate(()=>document.body.textContent.includes('This record is in Disposed Assets.')));
 await click('Save changes');
 assert.equal(await page.evaluate(()=>window.saved.reason),'scrapped');
 assert.equal(await page.evaluate(()=>window.saved.aim4priceOutcomeInfluence),'');
 assert.equal(await page.evaluate(()=>window.saved.documents.length),1);
 await page.evaluate(()=>window.renderFixture('sold'));
 await click('Back');
 await page.evaluate(()=>window.stageFile('discard.txt'));
 await page.click('[aria-label="Close disposal details"]');
 assert.equal(await page.evaluate(()=>window.disposalDraft.documents.length),1);
 await click('Keep editing');
 assert.equal(await page.evaluate(()=>window.disposalDraft.documents.length),1);
 await page.click('[aria-label="Close disposal details"]');
 await click('Discard changes');
 assert.equal(await page.evaluate(()=>window.disposalDraft.documents.length),0);
 assert.equal(await page.evaluate(()=>window.saved),null);
 for(const reason of ['scrapped','written_off','mistake_duplicate','other']){
 await page.evaluate(reason=>window.renderFixture(reason),reason);await page.waitForSelector(reason==='mistake_duplicate'?'#asset-disposal-information-title':'#asset-register-transfer-title');
 if(reason==='mistake_duplicate'){
   assert(await page.$eval('label input',el=>parseFloat(getComputedStyle(el).paddingInlineStart)>=12));
 assert(await page.$eval('label input', el => parseFloat(getComputedStyle(el).paddingLeft) >= 12), 'DELETE needs space before the caret');
   await page.type('label input','DELETE');
 }
 await click(reason==='mistake_duplicate'?'Delete asset':'Save disposal');assert.equal(await page.evaluate(()=>window.saved.reason),reason);
 }
 }
 assert.deepEqual(errors,[]);console.log('PASS VAT conversion, repeated toggles, blank amounts and back navigation; single confirmation and privacy explanation, dedicated optional Documents stage, preserved choices, save gating, non-transfer outcomes and desktop/mobile footer spacing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
