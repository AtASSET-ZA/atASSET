/* Shared-link/Leads dialog checks with synthetic data; no real writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;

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


add('lib/use-ledger-card-focus');
add('components/MaintenanceDetailsCard');
add('components/LedgerCardFocus.module.css');
add('components/MaintenanceEmailStatus');
add('components/MaintenanceScheduleFooter');
add('app/maintenance/ScheduleFields');
add('components/MaintenanceTriggerChoices');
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
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';


(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:process.env.CANVAS_BROWSER_PATH?['--no-sandbox','--disable-dev-shm-usage']:chromium.args,headless:true,pipe:true});
 try {
 const page=await browser.newPage(); await page.setViewport({width:1440,height:1000});
 page.on('pageerror',error=>{throw error;});
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;background:#dce7e0;font-family:Arial;--modal-backdrop-color:rgba(12,24,35,.42);--modal-backdrop-filter:blur(12px)}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.evaluate(()=>{if(!crypto.randomUUID)crypto.randomUUID=()=> '10000000-0000-4000-8000-000000000002';window.requests=[];window.fetch=async(url,opts)=>{window.requests.push({url,body:opts?.body});if(String(url).endsWith('/details'))return {ok:true,json:async()=>({asset:{id:'10000000-0000-4000-8000-000000000001',title:'John Deere 6155M',serialNumber:'OLD-123',replacementPriceExVat:900000,kind:'tractor'},permissions:{serialNumber:true,replacementPrice:true}})};return {ok:true,json:async()=>({correction:{id:'correction',status:'pending',serialNumberChanged:true,proposedSerialNumber:'NEW-456'}})}}});
 await page.addScriptTag({content:runtime+'window.fixtureRoot=ReactDOM.createRoot(document.getElementById("app"));'});
 for(const width of [390,1280]){
   await page.setViewport({width,height:810});
   await page.evaluate(()=>{
     const Card=require('components/MaintenanceDetailsCard').default;
     const focus=require('components/LedgerCardFocus.module.css');
     function Cards(){
       const [open,setOpen]=require('lib/use-ledger-card-focus').useLedgerCardFocus('maintenance');
       return ['one','two'].map(id=>React.createElement(Card,{
         key:id,'data-ledger-card':'maintenance:'+id,expanded:open===id,
         className:open&&open!==id?focus.muted:'',onToggle:()=>setOpen(id)
       },React.createElement('button',{'aria-expanded':open===id,onClick:()=>setOpen(id)},'View details'),
         open===id&&React.createElement('div',{style:{height:150}},'Details')));
     }
     fixtureRoot.render(React.createElement(Cards));
   });
   const card=id=>'[data-ledger-card="maintenance:'+id+'"] button';
   await page.waitForSelector(card('one'));
   for(const id of ['one','two','one']){
     await page.click(card(id));
     await page.waitForSelector(card(id)+'[aria-expanded=true]',{timeout:2500});
   }
   await page.keyboard.press('Escape');
   await page.waitForSelector(card('one')+'[aria-expanded=false]');
   for(const work of ['checkup','service']){
     await page.evaluate(work=>fixtureRoot.render(React.createElement(require('components/MaintenanceEntryChoice').default,{
       key:work,step:'completion',work,assetTitle:'Test asset',onQuick:()=>{},onDetails:()=>{},onClose:()=>{}
     })),work);
     await page.waitForFunction(work=>document.body.innerText.includes('Record '+work+' details'),{},work);
     assert.equal(await page.evaluate(()=>document.body.innerText.includes('Skips individual check results.')),work==='checkup');
   }
 }
 // Entry choices and Back act immediately. Extra clicks in the same
 // double-click must not advance a second time. Keyboard events have detail 0.
 assert.deepEqual(await page.evaluate(()=>{
   const calls=[];
   ReactDOM.flushSync(()=>fixtureRoot.render(React.createElement(require('components/MaintenanceEntryChoice').default,{
     step:'timing',assetTitle:'Test asset',onClose:()=>{},onDone:()=>calls.push('done'),
     onUpcoming:()=>calls.push('upcoming'),onBack:()=>calls.push('back')
   })));
   const [done,upcoming,back]=document.querySelectorAll('[role=dialog] button[data-tone], [role=dialog] footer button');
   for(const button of [done,back])for(const detail of [1,2]){
     button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail}));
   }
   upcoming.click();
   return calls;
 }),['done','back','upcoming']);
 await page.setViewport({width:1440,height:1000});
 await page.evaluate(()=>{
   window.originalFetch=window.fetch;
   window.fetch=async url=>String(url).includes('restricted')?{ok:false,status:403}:
     {ok:true,json:async()=>({recipient:'Owner account',failed:false,pending:true,next:'Due now'})};
   fixtureRoot.render(React.createElement('div',null,...['pending','restricted'].map(id=>
     React.createElement(require('components/MaintenanceEmailStatus').default,{key:id,id,workshop:true}))));
 });
 await page.waitForFunction(()=>document.body.innerText.includes('Waiting to send') && document.body.innerText.includes('Ask the asset owner'));
 await page.evaluate(()=>{window.fetch=window.originalFetch});
 console.log('PASS single-click maintenance switching, pending and restricted reminders');
 const props={token:'a'.repeat(43),assetId:'10000000-0000-4000-8000-000000000001',assetIndex:0,assetTitle:'John Deere 6155M',serialNumber:'OLD-123',replacementPrice:900000,permissions:{serialNumber:true,replacementPrice:true,documents:true,reports:true},access:'active',reports:[{id:'report-1',label:'Asset valuation'}]};
 await page.addScriptTag({content:'window.SharedManageFixture=({props})=>{const [suspended,setSuspended]=React.useState(false);return React.createElement(require("components/leads/LeadManageDialog").default,{suspended,title:props.assetTitle,description:"Year Model: 2022 • Usage: 1 300 hours • Condition: Good",onClose:()=>{}},React.createElement(require("components/asset-register/ExternalLeadActions").default,{...props,onDialogChange:setSuspended,assetSubtitle:"Year Model: 2022 • Usage: 1 300 hours • Condition: Good"}));};window.renderFixture=(props)=>{window.fixtureRoot??=ReactDOM.createRoot(document.getElementById("app"));window.fixtureRoot.render(React.createElement(window.SharedManageFixture,{key:props.access+JSON.stringify(props.permissions),props}));};window.renderFixture('+JSON.stringify(props)+');'});
 async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(node=>(text==='Details'?node.querySelector('strong')?.textContent==='Details':node.textContent.includes(text))),{},text);await page.evaluate(text=>{const button=[...document.querySelectorAll('button')].find(node=>(text==='Details'?node.querySelector('strong')?.textContent==='Details':node.textContent.includes(text)));if(!button)throw Error('Missing button '+text);button.click();},text);}
 // Shared maintenance has one entry, owner typography, and owner-controlled choices and editable dealer contributions.
 await page.evaluate(p=>{
   window.parityParts=[{id:'part-1',itemKey:'oil_filter',itemLabel:'Oil filter',name:'Oil filter',partNumber:'OF-001',brand:'Brand',notes:'',addedBy:'Test Workshop',addedByRole:'Dealer or supplier',createdAt:'2026-10-12',revision:0,canEdit:true}];
   window.parityChoices=[{id:'oil_filter',label:'Oil filter'}];
   window.fetch=async(url,options)=>{if(options?.method==='POST'){const data=JSON.parse(options.body);window.requests.push({url,body:options.body});if(data.action==='edit')window.parityParts=window.parityParts.map(part=>({...part,...data,revision:part.revision+1}));if(data.action==='delete')window.parityParts=[];if(data.action==='renameChoice')window.parityChoices=[{id:'oil_filter',label:data.name}];if(data.action==='deleteChoice')window.parityChoices=[];return{ok:true,json:async()=>({ok:true})};}return{ok:true,json:async()=>({parts:window.parityParts,suggestions:window.parityChoices,canView:true,canAdd:true,canManageChoices:false,maintenance:[]})};};
   window.renderFixture({...p,permissions:{viewParts:true,addParts:true,addMaintenance:true,maintenanceSchedules:true}});
 },props);
 await page.waitForSelector('[data-manage-action=maintenance]');
 assert.deepEqual(await page.$$eval('[data-manage-actions] > button',nodes=>nodes.map(node=>node.dataset.manageAction)),['maintenance']);
 const typography=await page.$eval('[data-manage-action=maintenance]',node=>({title:getComputedStyle(node.querySelector('strong')).fontSize,description:getComputedStyle(node.querySelector('small')).fontSize}));
 assert.equal(typography.title,'16px');assert.equal(typography.description,'14.08px');
 await page.click('[data-manage-action=maintenance]');await page.waitForSelector('[data-manage-action=viewParts]');
 await page.waitForFunction(()=>[...document.querySelectorAll('[role=dialog]')].filter(node=>node.getClientRects().length).length===1);
 assert.deepEqual(await page.$$eval('[data-manage-actions] > button',nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>node.dataset.manageAction)),['addMaintenance','viewParts','maintenanceSchedules','scheduledWork']);
 const menuTone=action=>page.$eval('[data-manage-action="'+action+'"]',node=>getComputedStyle(node).getPropertyValue('--action-colour').trim());
 assert.equal(await menuTone('viewParts'),'#347bc4');
 assert.equal(await menuTone('addMaintenance'),'#c47b23');
 assert.equal(await menuTone('maintenanceSchedules'),'#c47b23');
 await page.screenshot({path:'/tmp/shared-maintenance-menu.png'});
 await page.evaluate(()=>{
   const original=window.fetch;
   window.fetch=async(url,options)=>String(url).endsWith('000000000001') ? {ok:true,json:async()=>({asset:{
     permissions:{canCreateMaintenanceSchedules:true,canAddMaintenance:true},
     openMaintenanceRecords:[{id:'scheduled',title:'Oil change',triggerType:'usage',dueDate:'2026-12-22',calendarLimit:{months:12},dateLeads:true,
       dueUsage:350,usageMetric:'hours',maintenanceType:'service',computedStatus:'due',assignedName:'Peter'},
       {id:'hidden',title:'Inspection',triggerType:'usage',dueDate:'2027-01-01',calendarLimit:{months:6},
       dueUsage:null,maintenanceType:'checkup',computedStatusLabel:'Upcoming'}]
   }})} : original(url,options);
 });
 await page.click('[data-manage-action=scheduledWork]');
 await page.waitForFunction(()=>document.body.textContent.includes('Assigned to Peter'),{timeout:4000});
 const scheduleText=await page.evaluate(()=>document.body.textContent);
 assert.match(scheduleText,/Due today · 350 hours or 22 December 2026, whichever comes first/);
 assert.match(scheduleText,/Upcoming · 1 January 2027/);
 assert.doesNotMatch(scheduleText,/Usage-based|2026-12-22/);
 assert.ok(await page.evaluate(()=>['Edit','Record service'].every(text=>[...document.querySelectorAll('button')].some(b=>b.textContent===text))));
 await page.keyboard.press('Escape');
 await page.waitForSelector('[data-manage-action=viewParts]',{timeout:4000});
 await page.click('[data-manage-action=viewParts]');
 await page.waitForSelector('[aria-label="Manage parts"]');
 await page.click('[aria-label="Manage parts"]');
 await page.waitForSelector('[aria-label="Actions for Oil filter"]');
 assert.equal(await page.$eval('table[aria-label="Saved parts"] tbody td:nth-child(5)',e=>e.innerText),'Test Workshop');
 await page.click('button[aria-label="Actions for Oil filter"]');
 await page.click('button[aria-label="Edit Oil filter"]');await page.waitForSelector('form input');
 await page.$eval('form input',node=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,'Primary filter');node.dispatchEvent(new Event('input',{bubbles:true}));});await click('Save changes');await page.waitForSelector('[aria-label="Actions for Primary filter"]');
 await page.click('button[aria-label="Actions for Primary filter"]');
 await page.click('button[aria-label="Delete Primary filter"]');await click('Delete');await page.waitForFunction(()=>document.body.textContent.includes('No parts saved yet'));
 await click('+ Add your first part');
 await page.click('[aria-label="Add single part"]');
 await page.waitForFunction(()=>document.body.textContent.includes('Oil filter'));
 assert.equal(await page.$('button[aria-label="Actions for Oil filter"]'),null);
 await page.setViewport({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Shared parts fit mobile');await page.screenshot({path:'/tmp/shared-parts-icons-mobile.png'});
 await page.click('button[aria-label="Back to previous step"]');await page.click('button[aria-label="Back to maintenance"]');await page.waitForSelector('[data-manage-action=viewParts]');
 // Manage stays mounted but hidden while a child dialog is open. Wait for
 // React's onDialogChange effect to restore it before checking visible dialogs.
 await page.keyboard.press('Escape');
 await page.waitForSelector('[data-manage-action=maintenance]', {visible:true});
 assert.equal(await page.$$eval('[role=dialog]',nodes=>nodes.filter(node=>node.getClientRects().length).length),1);
 await page.setViewport({width:1440,height:1000});
 for (const [timing,scheduledTypes,expected] of [
   ['upcoming',['service'],[true,false,false]],['upcoming',['checkup'],[false,true,false]],
   ['upcoming',['service','checkup'],[true,true,false]],['done',['service','checkup'],[false,false,false]]
 ]) {
   const disabled=await page.evaluate(async (timing,scheduledTypes)=>{
     fixtureRoot.render(React.createElement(require('components/MaintenanceEntryChoice').default,
       {assetTitle:'Test tractor',step:'type',timing,scheduledTypes,onClose:()=>{},onType:()=>{},onRepair:()=>{}}));
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     return [...document.querySelectorAll('button[data-tone]')].map(button=>button.disabled);
   },timing,scheduledTypes);
   assert.deepEqual(await page.$$eval('button[data-tone] strong',labels=>labels.map(label=>label.textContent)),['Service','Checkup','Repair']);
   assert.deepEqual(disabled,expected,'Duplicate routine jobs are blocked, one-off repairs stay available');
 }
 // Use the actual scheduling controls with the shared Next validation.
 await page.evaluate(()=>{
   const h=React.createElement;
   function Fields(){
     const validation=require('components/MaintenanceFeedback').useMaintenanceFields();
     const [draft,setDraft]=React.useState({maintenanceType:'checkup',triggerType:'usage',combined:true,
       usageMetric:'percentage',dueUsage:'',dueDate:'',alertBeforeValue:'5'});
     const [email,setEmail]=React.useState('');
     return h('section',{id:'validation'},
       h(require('app/maintenance/ScheduleFields').ScheduleFields,{
         draft,step:0,current:70,update:change=>setDraft(d=>({...d,...change}))
       }),
       h('input',{type:'email',required:true,value:email,onChange:e=>setEmail(e.target.value)}),
       validation.feedback,
       h('button',{onClick:e=>validation.validate(e.currentTarget.closest('section'))},'Validate step'));
   }
   fixtureRoot.render(h(Fields));
 });
 await page.waitForSelector('#validation');
 assert.equal(await page.$('#validation [role=alert]'),null);
 for(const [field,value] of [['[aria-label="Due date"]','01022027'],['[aria-label="Due usage"]','80'],['[type=email]','person@example.com']]){
   await click('Validate step');
   await page.waitForSelector('#validation input'+field+':focus[aria-invalid=true]');
   const feedback=await page.evaluate(()=>{
     const input=document.activeElement;
     const box=input.closest('[data-maintenance-box]')||input;
     const alert=document.getElementById(input.getAttribute('aria-describedby').split(' ').at(-1));
     return [getComputedStyle(box).outlineStyle,Number(getComputedStyle(alert).fontWeight),alert.textContent];
   });
   assert.equal(feedback[0],'solid');
   assert.ok(feedback[1]>=700 && feedback[2].length>0);
   await page.keyboard.type(value);
   if(value==='01022027') assert.equal(await page.$eval('#validation input'+field,e=>e.value),'01/02/2027');
   await page.waitForSelector('#validation [role=alert]',{hidden:true});
   await page.waitForSelector('#validation [aria-invalid=true]',{hidden:true});
 }
 // The card footer must work with a keyboard or touch and never turn a skip into a completion.
 await page.evaluate(()=>{
   window.events=[];
   window.drawSchedule=(maintenanceType,warning,overrides={},owner=true,access={})=>ReactDOM.flushSync(()=>fixtureRoot.render(React.createElement('article',
    {style:{padding:'1.3rem 1.38rem',background:'white',borderRadius:'1.58rem',margin:'12px'}},
    React.createElement('h2',{},'2022 John Deere 6135B'),
    React.createElement(require('components/MaintenanceScheduleFooter').default,{
     key:maintenanceType,assetId:'tractor',assetTitle:'2022 John Deere 6135B',
     record:{id:'job',assetKind:'tractor',maintenanceType,updatedAtIso:'version1',status:'upcoming',triggerType:'usage',
      recurringEnabled:true,recurringIntervalValue:250,recurringIntervalUnit:'hours',usageMetric:'hours',
      dueUsage:2850,currentUsage:5000,readingWarning:warning,...overrides},
     onBatch:async batch=>events.push(batch),onComplete:()=>events.push('complete'),
     onReading:owner ? async()=>{events.push('reading');window.drawSchedule(maintenanceType,undefined,{currentUsage:5250});} : undefined,onAdvance:async plan=>events.push(plan),...access
    }))));
 });
 const choiceStyles=()=>page.$eval('[role=dialog]',dialog=>{
   const card='button[data-tone=blue]';
   const nodes=[dialog,...['section','header','h2','header p','header button',card,
     card+' > span',card+' svg',card+' strong',card+' small'
   ].map(selector=>dialog.querySelector(selector))];
   return nodes.map(node=>{
     const css=getComputedStyle(node);
     return [css.fontFamily,css.fontWeight,css.fontSize,css.lineHeight,css.color,css.letterSpacing,
       css.padding,css.gap,css.borderRadius,css.background,css.backdropFilter,css.minHeight,css.alignSelf];
   });
 });
 for(const [right,expected] of [
   ['onBatch',['Record one service','Restart schedule']],
   ['onComplete',['Restart schedule']],
   ['onAdvance',[]]
 ]){
   await page.evaluate(right=>drawSchedule('service',undefined,{},false,{[right]:undefined}),right);
   if(!expected.length){
     assert.equal(await page.$('[data-kind=intervals] button'),null);
     continue;
   }
   await click('Review schedule');
   await page.waitForSelector('[role=dialog] button[data-tone]');
   assert.deepEqual(await page.$$eval('button[data-tone] strong',els=>els.map(e=>e.textContent)),expected);
   await page.click('[aria-label="Close maintenance"]');
   await page.waitForSelector('[role=dialog]',{hidden:true});
   assert.deepEqual(await page.evaluate(()=>events),[]);
 }
 for(const [width,work] of [[1280,'service'],[390,'checkup'],[1280,'checkup'],[390,'service']]){
   await page.setViewport({width,height:810});
   await page.evaluate(()=>fixtureRoot.render(React.createElement(require('components/MaintenanceEntryChoice').default,{
     step:'timing',assetTitle:'2022 John Deere 6135B',onClose:()=>{},onDone:()=>{},onUpcoming:()=>{},onBack:()=>{}
   })));
   await page.waitForSelector('[role=dialog] button[data-tone]:first-child');
   await page.mouse.move(0,0);
   const reference=await choiceStyles();
   const referenceWidth=await page.$eval('[role=dialog] section',el=>el.offsetWidth);
   await page.evaluate(work=>{
     fixtureRoot.render(React.createElement('section',{className:require('app/maintenance/page.module.css').schedulingDialog},React.createElement(require('components/MaintenanceTriggerChoices').default,{
       maintenanceType:work,usageMetric:'percentage',onChoose:(type,combined)=>events.push([type,combined])
     })));
   },work);
   await page.waitForSelector('button[data-tone=purple]');
   if(width>1000){
     const tops=await page.$$eval('button[data-tone] > span',icons=>icons.map(i=>i.getBoundingClientRect().top));
     assert.equal(tops.length,3);
     assert.ok(Math.max(...tops)-Math.min(...tops)<1,'All three trigger icons align');
   }
   await click('Date & usage');
   assert.deepEqual(await page.evaluate(()=>events.splice(0)),[['usage',true]]);
   await page.evaluate(work=>{
     const css=require('app/maintenance/page.module.css');
     fixtureRoot.render(React.createElement('section',{className:[css.ownerSchedule,css.simpleScheduleDialog,css.schedulingDialog].join(' ')},
       React.createElement('div',{className:css.scheduleQuestion},
         React.createElement(require('app/maintenance/ScheduleFields').ScheduleFields,{
           draft:{maintenanceType:work,triggerType:'usage',combined:true,usageMetric:'percentage',dueUsage:'80',dueDate:'',alertBeforeValue:'5'},
           step:0,current:70,update:()=>{}
         }))));
   },work);
   await page.waitForSelector('[data-combined] input[aria-label="Due date"]');
   const fields=await page.$eval('[data-combined]',pair=>{
     const date=pair.querySelector('input[aria-label="Due date"]');
     const usage=pair.querySelector('input[type=number]').parentElement;
     return [date,usage].map(el=>{const {top,height}=el.getBoundingClientRect();return {top,height};});
   });
   assert.equal(fields[0].height,fields[1].height);
   if(width===1280)assert.equal(fields[0].top,fields[1].top);
   await page.evaluate(work=>{
     const css=require('app/maintenance/page.module.css');
     function Edit(){
       const [draft,setDraft]=React.useState({maintenanceType:work,triggerType:'usage',usageMetric:'hours',dueUsage:'3250',dueDate:'',alertBeforeValue:'50'});
       return React.createElement('section',{className:css.ownerSchedule},
         React.createElement('div',{className:css.scheduleQuestion},
           React.createElement(require('app/maintenance/ScheduleFields').ScheduleFields,{
             draft,step:0,editing:true,current:3200,update:change=>setDraft({...draft,...change})
           })));
     }
     fixtureRoot.render(React.createElement(Edit));
   },work);
   const toggle='[role=switch][aria-label="Include a due date"]';
   await page.waitForSelector(toggle);
   assert.equal(await page.$('[aria-label="Open calendar"]'),null);
   assert.ok(await page.$eval(toggle,b=>b.offsetWidth>b.offsetHeight));
   await page.click(toggle);
   await page.waitForSelector('input[aria-label="Due date"][required]');
   await page.click('[aria-label="Open calendar"]');
   await page.waitForSelector('dialog[open] [data-date]');
   await page.click('dialog[open] [data-date]');
   await click('Confirm date');
   await page.waitForFunction(()=>/^\d{2}\/\d{2}\/\d{4}$/.test(document.querySelector('input[aria-label="Due date"]').value));
   await page.click(toggle);
   await page.waitForSelector('[aria-label="Open calendar"]',{hidden:true});
   await page.evaluate(work=>{
     window.fetch=async(url,options)=>{
       if(!url.endsWith('/reading')||JSON.parse(options.body).reading!==5250)throw Error('Unexpected reading');
       return {ok:true};
     };
     drawSchedule(work,'Last reading date unknown.',{currentUsage:3200,dueUsage:3250});
   },work);
   await page.waitForSelector('article h2');
   assert.equal(await page.$('[data-kind]'),null);
   await page.evaluate(work=>drawSchedule(work,'Last confirmed reading was 30 days ago.',{},false),work);
   await click('Review schedule');
   await page.waitForSelector('[role=dialog] button[data-tone]');
   assert.deepEqual(await page.$$eval('button[data-tone] strong',els=>els.map(e=>e.textContent)),
     ['Record one '+work,'Restart schedule'],'A stale meter cannot be used to record multiple intervals');
   await click('Restart schedule');
   await page.waitForFunction(()=>document.body.innerText.includes('Ask the owner to confirm current usage before'));
   assert.equal(await page.$('[role=dialog] input'),null);
   await click('Back');
   await page.click('[aria-label="Close maintenance"]');
   await page.evaluate(work=>drawSchedule(work,'Last reading date unknown.'),work);
   await click('Review schedule');
   await page.waitForSelector('[role=dialog]');
   const dialogWidth=await page.$eval('[role=dialog] section',el=>el.offsetWidth);
   assert.equal(dialogWidth,referenceWidth);
   await page.mouse.move(0,0);
   assert.deepEqual(await choiceStyles(),reference);
   await click('Restart schedule');
   await page.waitForSelector('input[type=number]');
   assert.equal(await page.evaluate(()=>document.body.innerText.includes('Restart schedule')),false);
   await page.type('input[type=number]','5250');
   await click('Confirm reading');
   await page.waitForFunction(()=>document.body.innerText.includes('5 500 hours'));
   assert.deepEqual(await page.evaluate(()=>events.splice(0)),['reading']);
   await click('Back');
   await page.click('[aria-label="Close maintenance"]');
   await page.evaluate(work=>drawSchedule(work),work);
   await page.waitForSelector('[data-kind=intervals]');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelectorAll('[data-kind=intervals] button'),b=>b.textContent)),['Review schedule']);
   await page.waitForFunction(work=>document.body.innerText.includes('9 scheduled '+work+'s have passed'),{},work);
   await click('Review schedule');
   await page.waitForSelector('[role=dialog]');
   const dialog=await page.$eval('[role=dialog]',el=>el.innerText);
   assert.equal(await page.$eval('[role=dialog] h2',el=>el.textContent),'Review '+work+' schedule');
   const cards=await page.$$eval('[role=dialog] button[data-tone]',buttons=>buttons.map(button=>{
     const {left,right,top,bottom,width}=button.getBoundingClientRect();
     const title=button.querySelector('strong');
     return {label:title.textContent,tone:button.dataset.tone,left,right,top,bottom,width,titleTop:title.getBoundingClientRect().top,
       iconTop:button.querySelector('svg').getBoundingClientRect().top};
   }));
   const single='Record one '+work, multiple='Record multiple '+work+'s';
   assert.deepEqual(cards.map(card=>card.label),[single,multiple,'Restart schedule']);
   assert.deepEqual(cards.map(card=>card.tone),['blue','green','red']);
   cards.forEach((card,index)=>{
     assert.ok(card.left>=0 && card.right<=width && Math.abs(card.width-cards[0].width)<1);
     if(!index)return;
     const previous=cards[index-1];
     if(width===1280){
       assert.ok(previous.top===card.top && previous.right<card.left);
       assert.ok(Math.abs(previous.iconTop-card.iconTop)<1 && Math.abs(previous.titleTop-card.titleTop)<1);
     }else assert.ok(previous.bottom<card.top && previous.left===card.left);
   });
   assert.ok(dialog.includes('Restart from the current reading'));
   assert.ok(dialog.includes('No '+work+' will be recorded.'));
   assert.ok(dialog.includes('Select completed intervals and confirm their dates.'));
   const readable=prefix=>page.$$eval('[role=dialog] p',(items,start)=>items.some(el=>
     el.innerText.startsWith(start) && Number(getComputedStyle(el).fontWeight)>=600),prefix);
   assert.ok(await readable('First due'));
   await click(multiple);
   await page.waitForSelector('[role=dialog] input[type=checkbox]');
   await click('Back');
   await page.waitForSelector('[role=dialog] button[data-tone=red]');
   assert.deepEqual(await page.evaluate(()=>events),[]);
   await click(multiple);
   await page.waitForSelector('[role=dialog] input[type=checkbox]');
   assert.ok(await readable('Select only work'));
   assert.equal(await page.$eval('[role=dialog]',el=>getComputedStyle(el).overflowY),'hidden');
   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden');
   const checks=await page.$$('[role=dialog] input[type=checkbox]');
   assert.equal(checks.length,9);
   assert.equal(await page.$('[role=dialog] input:checked'),null);
   await checks[0].click();
   assert.equal(await page.$('[aria-invalid=true]'),null);
   await click('Save selected (1)');
   await page.waitForSelector('input[aria-invalid=true]');
   assert.ok(await page.evaluate(()=>document.activeElement.matches('input[aria-invalid=true]') && !events.length));
   await page.type('input[aria-label^="Completion date for"]','01/01/2024');
   await page.waitForSelector('[aria-invalid=true]',{hidden:true});
   await click('Save selected (1)');
   await page.waitForFunction(()=>events.length===1 && !document.querySelector('[role=dialog]'));
   const [batch]=await page.evaluate(()=>events.splice(0));
   assert.deepEqual(batch.entries,[{index:0,date:'2024-01-01',reading:2850}]);
   await click('Review schedule');
   await click(single);
   await page.waitForFunction(()=>events[0]==='complete' && !document.querySelector('[role=dialog]'));
   await click('Review schedule');
   await page.waitForSelector('[role=dialog] button[data-tone=blue]:enabled');
   await click('Restart schedule');
   await page.waitForSelector('[role=dialog] input[type=number]:enabled');
   const footerButton = async label=>{
     const handle=await page.waitForFunction(label=>Array.from(document.querySelectorAll('[role=dialog] footer button:enabled'))
       .find(button=>button.textContent.trim()===label),{},label);
     await handle.asElement().evaluate(button=>button.click());
   };
   await footerButton('Back');
   await page.waitForSelector('[role=dialog] button[data-tone=red]:enabled');
   await page.click('[aria-label="Close maintenance"]');
   await page.waitForSelector('[role=dialog]',{hidden:true});
   assert.deepEqual(await page.evaluate(()=>events.splice(0)),['complete']);
   await click('Review schedule');
   await click('Restart schedule');
   await page.waitForSelector('[role=dialog] footer button:enabled');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(await page.$eval('[role=dialog] output',el=>el.innerText),'5 250 hours');
   assert.ok(await page.evaluate(work=>document.body.innerText.includes('9 '+work+' intervals will be skipped'),work));
   assert.ok(await page.$eval('[role=dialog] label input',input=>{
     const unit=document.createRange();
     unit.selectNodeContents(input.parentElement.lastChild);
     return unit.getClientRects().length===1 && input.parentElement.getBoundingClientRect().right<=input.closest("label").getBoundingClientRect().right+1;
   }));
   await page.click('[role=dialog] input[type=number]',{clickCount:3});
   await page.keyboard.type('300');
   await page.waitForFunction(()=>document.body.innerText.includes('5 300 hours'));
   await click('Restart schedule');
   await page.waitForFunction(()=>events.length===1);
   const [plan]=await page.evaluate(()=>events.splice(0));
   assert.equal(plan.count,9);
   assert.equal(plan.restart.value,300);
 }
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 await page.evaluate(()=>drawSchedule('service',undefined,{
   triggerType:'date',dueDate:'2020-01-01',recurringIntervalValue:1,recurringIntervalUnit:'months',
   dueUsage:null,currentUsage:null,usageMetric:null
 }));
 await page.waitForFunction(()=>document.body.innerText.includes('scheduled services have passed'));
 assert.equal(await page.$eval('[data-kind=intervals] button',button=>getComputedStyle(button).animationName),'none');
 await click('Review schedule');
 await page.waitForFunction(()=>document.body.innerText.includes('Service every 1 month'));
 const dates=await page.$eval('[role=dialog]',el=>el.innerText);
 assert.ok(dates.includes('Restart from today'));
 await click('Restart schedule');
 await page.waitForFunction(()=>document.body.innerText.includes('Next service due'));
 await click('Back');
 await page.click('[aria-label="Close maintenance"]');
 assert.deepEqual(await page.evaluate(()=>events.splice(0)),[]);
 await page.waitForSelector('[role=dialog]',{hidden:true});
 for(const [metric,reading,due,interval,expected] of [
   ['percentage',70,40,10,'80%'],['km',5000,2850,250,'5 250 km']
 ]){
   await page.evaluate(({metric,reading,due,interval})=>drawSchedule('checkup',undefined,{
     recurringIntervalUnit:metric,usageMetric:metric,currentUsage:reading,dueUsage:due,recurringIntervalValue:interval,
     ...(metric==='km'?{calendarLimit:{months:6},dueDate:'2025-01-01'}:{})
   }),{metric,reading,due,interval});
   await click('Review schedule');
   await click('Restart schedule');
   await page.waitForSelector('[role=dialog] output');
   const outputs=await page.$$eval('[role=dialog] output',nodes=>nodes.map(n=>n.textContent));
   assert.equal(outputs[0],expected);
   if(metric==='km')assert.match(outputs[1],/^\d{1,2} [A-Za-z]+ \d{4}$/);
   assert.ok(await page.$eval('[role=dialog] section',el=>el.scrollWidth<=el.clientWidth));
   await click('Back');
   await page.click('[aria-label="Close maintenance"]');
   await page.waitForSelector('[role=dialog]',{hidden:true});
 }
 // Compare rendered pixels, since offsetWidth ignores an ancestor's zoom.
 await page.setViewport({width:1920,height:1080});
 await page.evaluate(()=>{
   const canvas=document.getElementById('app').parentElement.insertBefore(document.createElement('div'),document.getElementById('app'));
   canvas.dataset.websiteCanvas='';
   canvas.style.zoom='1.2';
   const overlays=document.createElement('div');
   overlays.id=require('lib/website-canvas').WEBSITE_OVERLAY_ROOT_ID;
   canvas.append(document.getElementById('app'),overlays);
   const {WebsiteCanvasContext}=require('components/WebsitePortal');
   const render=fixtureRoot.render.bind(fixtureRoot);
   fixtureRoot.render=child=>render(React.createElement(WebsiteCanvasContext.Provider,{value:true},child));
   fixtureRoot.render(React.createElement(require('components/MaintenanceEntryChoice').default,{
     step:'type',timing:'done',assetTitle:'2022 John Deere 6135B',onClose:()=>{},onType:()=>{},onRepair:()=>{}
   }));
 });
 const dimensions=()=>page.$eval('[role=dialog]',el=>['section','header h2','header button','button[data-tone]:first-child'].map((selector,i)=>{
   const rect=el.querySelector(selector).getBoundingClientRect();
   return Math.round(i===1 ? rect.height : rect.width);
 }));
 await page.waitForSelector('[role=dialog] button[data-tone]:first-child');
 const scaled=await dimensions();
 for(const work of ['service','checkup']){
   await page.evaluate(work=>drawSchedule(work),work);
   await click('Review schedule');
   await page.waitForSelector('[role=dialog] button[data-tone]:first-child');
   assert.deepEqual(await dimensions(),scaled,work+' review follows website zoom');
   await page.$eval('[aria-label="Close maintenance"]',button=>button.click());
   await page.waitForSelector('[role=dialog]',{hidden:true});
 }
 console.log('PASS service and checkup banners, previews, completion, cancellation and explicit review');
 console.log('PASS shared maintenance grouping, owner typography, parts editing/deletion and back navigation');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
