/* Saved fuel work browser checks with synthetic data; no real writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),postcss=require('postcss'),puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'..'),modules={},sheets=[];
let cssIndex=0;
const stubs={'components/DateInput':'module.exports=()=>null;'};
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


add('components/FuelWorkField');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:process.env.CANVAS_BROWSER_PATH?['--no-sandbox','--disable-dev-shm-usage']:chromium.args,headless:true,pipe:true});
 try {
  const page=await browser.newPage();await page.setViewport({width:430,height:900});
  if (process.env.FUEL_TEST_CPU_THROTTLE) await page.emulateCPUThrottling(Number(process.env.FUEL_TEST_CPU_THROTTLE));
  await page.setContent('<style>body{font-family:Arial;padding:20px;margin:0}*{box-sizing:border-box}'+sheets.join('\n')+'</style><div id="toolbar"></div><div id="app"></div><div id="footer"></div>');
  await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
  await page.addScriptTag({content:runtime+`
    crypto.randomUUID ??= ()=>'11111111-1111-4111-8111-111111111111';
    window.saved={choices:[{id:'planting',name:'Planting'},{id:'spraying',name:'Spraying'}],revision:0};
    window.fetch=async(url,options)=>{if(options?.method==='PUT'){const body=JSON.parse(options.body);window.saved={choices:body.choices,revision:body.revision+1};}return {ok:true,json:async()=>window.saved};};
    const {default:Field,ActivityToolbar,ActivityFooter}=require('components/FuelWorkField');
    function Fixture({readonly}){
      const [value,setValue]=React.useState(window.initialActivity ?? 'Existing historical description');
      const field=React.createElement(Field,{guided:window.guided,dropdown:window.dropdown,asset:window.activityAsset || {kind:'tractor'},value,onChange:setValue,choices:readonly?window.saved.choices:undefined});
      return window.slots ? React.createElement(ActivityToolbar.Provider,{value:document.querySelector('#toolbar')},
        React.createElement(ActivityFooter.Provider,{value:document.querySelector('#footer')},field)) : field;
    }
    const root=ReactDOM.createRoot(document.getElementById('app'));window.render=(readonly=false)=>root.render(React.createElement(Fixture,{key:String(readonly)+String(window.dropdown)+String(window.guided)+String(window.slots),readonly}));window.render();
  `});
  await page.waitForSelector('button[aria-label="Edit Planting"]');await page.click('summary');
  assert.equal(await page.$eval('[aria-label="Edit Planting"]', button=>button.dataset.tooltip), 'Edit');
  assert.equal(await page.$eval('[aria-label="Delete Spraying"]', button=>button.dataset.tooltip), 'Delete');
  assert.ok(await page.$('[data-tooltip="Add activity"]'), 'Add activity uses the shared asset-register hover labels');
  async function fill(selector,value){await page.waitForSelector(selector,{visible:true});await page.waitForFunction(selector=>!document.querySelector(selector)?.disabled,{},selector);await page.$eval(selector,(node,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));},value);}
  async function click(text){
    await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===text && !b.disabled && b.getClientRects().length),{},text);
    const button=await page.evaluateHandle(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text && !b.disabled && b.getClientRects().length),text);
    try {await button.asElement().click();} finally {await button.dispose();}
  }
  await click('Planting');assert.equal(await page.$eval('input[aria-label="Work activity"]',n=>n.value),'Planting');
  await page.click('[aria-label="Edit Planting"]');await fill('[aria-label="Work choice name"]','Plant maize');await click('Save activity');await page.waitForSelector('[aria-label="Edit Plant maize"]');
  assert.equal(await page.$eval('input[aria-label="Work activity"]',n=>n.value),'Planting','Renaming a saved choice does not rewrite the current entry');
  await page.click('[aria-label="Delete Spraying"]');assert.equal(await page.evaluate(()=>window.saved.choices.length),2);await click('Delete');await page.waitForFunction(()=>window.saved.choices.length===1);
  await click('Add activity');await fill('[aria-label="Work choice name"]','Irrigation');await click('Save activity');await page.waitForSelector('[aria-label="Edit Irrigation"]');
  assert.equal(await page.evaluate(()=>window.saved.revision),3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No mobile overflow');
  await page.screenshot({path:'/tmp/fuel-work-choices.png'});
  await page.evaluate(()=>window.render(true));await page.waitForFunction(()=>!document.querySelector('[aria-label="Edit Plant maize"]'));await page.click('summary');await click('Plant maize');
  assert.equal(await page.$eval('input[aria-label="Work activity"]',n=>n.value),'Plant maize');
  await fill('[aria-label="Work activity"]','Plant maize in Block 4');assert.equal(await page.$eval('input[aria-label="Work activity"]',n=>n.value),'Plant maize in Block 4');
  await page.evaluate(()=>{window.activityAsset={kind:'vehicle',equipmentFamilyKey:'sedan_fastback'};window.render(true);});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Delivery'));
  assert.ok(!(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Ploughing'))));
  await click('Delivery');assert.equal(await page.$eval('input[aria-label="Work activity"]',n=>n.value),'Delivery');
  await page.evaluate(()=>{
    window.dropdown=true;
    window.activityAsset={kind:'lighting tower'};
    window.saved.choices=['One','Two'].map(name=>({id:name,name}));
    window.render(false);
  });
  await page.waitForSelector('[aria-label="Actions for One"]');
  await page.click('summary');
  await page.waitForSelector('[popover]:popover-open');
  const measure=()=>page.$eval('[popover]',panel=>{
    const list=panel.querySelector('[aria-label="Actions for One"]').parentElement.parentElement;
    return [list.clientHeight,list.scrollHeight,list.firstElementChild.offsetHeight,panel.firstElementChild.offsetTop,panel.lastElementChild.offsetTop];
  });
  const five=await measure();
  assert.equal(five[0],5*five[2]);
  assert.equal(five[1],five[0]);
  await click('Add activity');
  await fill('[aria-label="Work choice name"]','Three');
  await click('Save activity');
  await page.waitForSelector('[aria-label="Actions for Three"]',{visible:true});
  const six=await measure();
  assert.equal(six[0],5*six[2]);
  assert.equal(six[1],6*six[2]);
  await page.$eval('[aria-label="Actions for One"]',b=>b.parentElement.parentElement.scrollTop=100);
  assert.deepEqual(await measure(),six);
  await page.click('[aria-label="Actions for Three"]');
  await page.click('[aria-label="Edit Three"]');
  assert.deepEqual(await measure(),six);
  await fill('[aria-label="Work choice name"]','Discarded');
  await page.click('[aria-label="Cancel edit"]');
  await page.click('[aria-label="Actions for Three"]');
  await page.click('[aria-label="Edit Three"]');
  await fill('[aria-label="Work choice name"]','Field maintenance');
  await page.click('[aria-label="Save activity"]');
  await page.waitForSelector('[aria-label="Actions for Field maintenance"]',{visible:true});
  assert.ok(await page.evaluate(()=>window.saved.choices.some(c=>c.name==='Field maintenance')));
  await click('Enter activity manually');
  await page.waitForSelector('[aria-label="Work activity"]',{visible:true});
  await page.evaluate(()=>Object.assign(document.querySelector('#app').style,{paddingTop:'550px',zoom:'1.2'}));
  await click('Use saved activity');
  await page.waitForSelector('[popover]:popover-open');
  assert.ok(await page.evaluate(()=>document.querySelector('[popover]').getBoundingClientRect().bottom < document.querySelector('summary').getBoundingClientRect().top));
  await page.click('[aria-label="Actions for One"]');
  await page.click('[aria-label="Edit One"]');
  assert.ok(await page.evaluate(()=>{
    const panel=document.querySelector('[popover]').getBoundingClientRect();
    const field=document.querySelector('summary').getBoundingClientRect();
    const editor=document.querySelector('[aria-label="Work choice name"]').parentElement.getBoundingClientRect();
    return Math.abs(panel.left-field.left)<1 && Math.abs(panel.width-field.width)<1 &&
      editor.top>=panel.top && editor.bottom<=panel.bottom && editor.right<=innerWidth;
  }),'Inline editor stays inside the aligned dropdown at 120% workspace zoom');
  await page.keyboard.press('Escape');
  await click('Night work lighting');
  await page.waitForFunction(()=>!document.querySelector('details').open && document.querySelector('summary').textContent==='Night work lighting');
  await page.evaluate(()=>{
    document.querySelector('#app').removeAttribute('style');
    window.guided=true;
    window.dropdown=false;
    window.saved.choices=['One','Two','Three','Four','Five','Six'].map(name=>({id:name,name:name==='Six'?'M'.repeat(120):name}));
    window.render();
  });
  await page.waitForSelector('[role="status"]');
  assert.match(await page.$eval('[role="status"]',n=>n.textContent),/Existing historical descriptionActivity selected/);
  await click('Change');
  await page.waitForSelector('#app button[aria-expanded="false"]');
  assert.ok(await page.$eval('button[title="One"]',btn=>{
    const row=btn.parentElement,list=row.parentElement;
    return list.clientWidth===row.offsetWidth && list.scrollHeight>list.clientHeight;
  }),'Single-column mobile picker scrolls for a long list');
  assert.equal(await page.$('[aria-label^="Actions for "], [aria-label^="Edit "], [aria-label^="Delete "]'),null);
  await page.addStyleTag({path:path.join(root,'public/app-theme.css')});
  await page.keyboard.press("Tab");
  for (const name of ['One','Five']) {
    const selector='button[title="'+name+'"]';
    await page.focus(selector);
    assert.ok(await page.$eval(selector,btn=>{
      const style=getComputedStyle(btn);
      return style.getPropertyValue('--action-hover-shadow').includes('inset') &&
        parseFloat(style.getPropertyValue('--action-hover-outline-offset'))<=-2 &&
        parseFloat(style.outlineOffset)<=-2;
    }), 'Activity hover and focus stay inside the scrollable list');
  }
  assert.ok(await page.$eval('button[title="One"]',btn=>{
    const panel=btn.parentElement.parentElement.parentElement,manual=panel.nextElementSibling;
    return manual.textContent==='Enter manually' && manual.offsetWidth>0 && manual.offsetHeight>=44;
  }));
  await click('Manage activities');
  await page.click('[aria-label^="Delete MMMM"]');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Long names wrap in the delete confirmation');
  await click('Cancel');
  await page.click('[aria-label="Edit One"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[aria-label="Edit One"]');
  assert.equal(await page.evaluate(()=>document.activeElement.title),'One');
  await page.click('[aria-label="Edit One"]');
  await fill('[aria-label="Work choice name"]','Renamed work');
  await page.click('[aria-label="Save activity"]');
  await click('Done');
  await click('Renamed work');
  assert.equal(await page.$eval('[aria-pressed="true"]',n=>n.textContent),'Renamed work');
  await click('Two');
  assert.equal(await page.$$eval('[aria-pressed="true"]',nodes=>nodes.length),1);
  assert.equal(await page.$eval('[aria-pressed="true"]',n=>n.textContent),'Two');
  await click('Manage activities');
  await page.click('[aria-label="Delete Renamed work"]');
  await click('Cancel');
  await page.click('[aria-label="Delete Renamed work"]');
  await click('Delete');
  await click('Done');
  assert.equal(await page.$('[title="Renamed work"]'),null);
  assert.equal(await page.$eval('[aria-pressed="true"]',n=>n.textContent),'Two');
  await click('Add activity');
  await fill('[aria-label="Work choice name"]','Evening shift');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[title="Evening shift"][aria-pressed="true"]');
  assert.equal(await page.evaluate(()=>document.activeElement.title),'Evening shift');
  await click('Enter manually');
  await page.waitForFunction(()=>document.activeElement.getAttribute('aria-label')==='Work activity');
  await page.keyboard.type('Collecting supplies');
  assert.equal(await page.$eval('[aria-label="Work activity"]',n=>n.value),'Collecting supplies');
  await click('Change');
  await click('Enter manually');
  assert.equal(await page.$eval('[aria-label="Work activity"]',n=>n.value),'Collecting supplies');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewport({width:1080,height:780});
  await page.evaluate(()=>{
    window.slots=true;
    window.initialActivity='';
    window.activityAsset={kind:'tractor'};
    window.saved.choices=require('lib/fuel-work-choice-options').DEFAULT_FUEL_WORK_CHOICES;
    window.render();
  });
  await page.waitForSelector('#toolbar button');
  assert.equal(await page.$eval('#toolbar button',n=>n.textContent),'Manage activities');
  assert.equal(await page.$eval('#footer button',n=>n.textContent),'Enter manually');
  assert.ok(await page.$eval('[title="Ploughing"]',button=>{
    const list=button.parentElement.parentElement, tiles=[...list.children];
    const positions=tiles.map(tile=>tile.getBoundingClientRect());
    return tiles.length===8 && new Set(positions.map(rect=>rect.top)).size===4 &&
      new Set(positions.map(rect=>rect.left)).size===2 && list.scrollHeight===list.clientHeight &&
      tiles[7].textContent==='Add activity' && getComputedStyle(tiles[7]).borderStyle==='dashed';
  }),'Seven tractor activities and the Add tile fit in two columns and four rows');
  await click('Add activity');
  await fill('[aria-label="Work choice name"]','Test activity');
  const actions=await page.$$eval('#app button',buttons=>buttons
    .filter(button=>button.textContent==='Cancel'||button.textContent==='Save activity')
    .map(button=>[button.textContent,button.offsetWidth,button.offsetHeight]));
  assert.deepEqual(actions,[['Cancel',140,48],['Save activity',192,48]],'Activity controls match the recording footer');
  await click('Cancel');
  await page.focus('[title="Ploughing"]');
  await page.keyboard.press('Space');
  await page.waitForSelector('[title="Ploughing"][aria-pressed="true"] svg');
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished)));
  await page.screenshot({path:'/tmp/fuel-work-guided.png'});
  await click('Manage activities');
  await page.click('[aria-label="Edit Ploughing"]');
  await fill('[aria-label="Work choice name"]','Ploughing a field');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[title="Ploughing a field"][aria-pressed="true"]');
  assert.equal(await page.$('[title="Ploughing"]'),null,'A renamed default does not appear twice');
  await click('Done');
  await page.evaluate(()=>window.render(true));
  await page.waitForFunction(()=>!document.querySelector('#toolbar button'));
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Add activity')),false);
  await click('Planting');
  await page.waitForSelector('[title="Planting"][aria-pressed="true"]');
  await click('Enter manually');
  await page.waitForFunction(()=>document.activeElement.getAttribute('aria-label')==='Work activity');
  console.log('PASS guided activity grid, mobile scrolling, management, keyboard, portal placement, read-only, manual focus and draft retention');
  console.log('PASS five-row dropdown, scroll, actions, manual entry, upward placement and selection');
  console.log('PASS asset-specific suggestions, saved work selection, editing, confirmed deletion, adding, draft preservation and read-only mobile entry');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
