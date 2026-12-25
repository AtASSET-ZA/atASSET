/* Exercise fuel report navigation with synthetic data and a stub download. */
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


add('components/ReportDownloadFlow');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:chromium.args,headless:true,pipe:true});
 try {
  for (const [width,height,fontSize] of [[1280,700,20],[390,844,16],[768,700,18]]) {
   const page=await browser.newPage();await page.setViewport({width,height});
   await page.setContent('<style>html{font-size:'+fontSize+'px}body{font-family:Arial;margin:0;height:2000px}*{box-sizing:border-box}'+sheets.join('\n')+'</style><div id="app"></div>');
   await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
   await page.addScriptTag({content:runtime+`
    const Flow=require('components/ReportDownloadFlow').default;
    const root=ReactDOM.createRoot(document.getElementById('app'));let sequence=0;
    window.render=(storage=false,tank=false,pdfOnly=false)=>{
     window.calls=[];window.closeCount=0;window.fail=false;
     const capture={key:'capture',initial:'all',options:['all','manual','automatic','needs_review'].map(value=>({value,label:value}))};
     const source={key:'source',initial:'all_storage_units',options:['all_storage_units','North','South'].map(value=>({value,label:value}))};
     ReactDOM.flushSync(()=>root.render(React.createElement(Flow,{key:++sequence,title:storage?'Fuel storage reports':'Fuel slip reports',
      scopeKind:storage?'fuelStorage':'fuelSlips',allLabel:storage?'All storage records':'All fuel slips',assets:[{id:'a',title:'Tractor'}],
      pdfOnly,instantDownload:true,compactTimeline:true,fields:tank?[]:[storage?source:capture],
      onDownload:async selection=>{window.calls.push(selection);if(window.fail)throw Error('Please try again');},onClose:()=>window.closeCount++})));
    };
   `});
   page.setDefaultTimeout(6000);
   const press=async selector=>{await page.waitForSelector(selector);await page.click(selector);};
   const pick=value=>press('[data-choice="'+value+'"]');
   const action=async label=>{await page.waitForFunction(t=>[...document.querySelectorAll('footer button')].some(b=>b.textContent===t&&!b.disabled),{},label);
    await page.evaluate(t=>[...document.querySelectorAll('footer button')].find(b=>b.textContent===t).click(),label);};
   const checkLayout=async()=>{
    const bounds=await page.$eval('[role=dialog]',d=>({right:d.getBoundingClientRect().right,bottom:d.querySelector('footer').getBoundingClientRect().bottom,overflow:d.scrollWidth-d.clientWidth}));
    assert.ok(bounds.right<=width+1&&bounds.bottom<=height+1&&bounds.overflow<=1,JSON.stringify(bounds));
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow),'hidden');
    assert.equal(await page.$$eval('footer button',bs=>bs.some(b=>/Next|Apply filters/.test(b.textContent))),false);
   };
   for(const storage of [false,true]) for(const specific of [false,true]){
    await page.evaluate(s=>window.render(s),storage);
    await press('[data-scope-choice][data-tone="'+(specific?'blue':'green')+'"]');
    if(specific)await press('[data-asset-choice-row]');
    const source=storage?(specific?'single_unit':'all_storage_units'):(specific?'automatic':'manual');
    await page.waitForSelector('[data-choice="'+source+'"]');
    await checkLayout();
    if(storage){
     assert.deepEqual(await page.$$eval('[data-choice]',bs=>bs.map(b=>b.dataset.choice)),['all_storage_units','single_unit']);
     assert.equal(await page.$eval('[data-choice=all_storage_units]',b=>b.getAttribute('aria-pressed')),'true');
     assert.ok(await page.$$eval('[data-choice]',bs=>bs.every(b=>b.offsetWidth>b.parentElement.clientWidth*0.45)));
    }
    await pick(source);
    if(storage&&specific){
     await page.waitForSelector('input[type=search]');
     await page.type('input[type=search]','South');
     await page.waitForFunction(()=>!document.body.innerText.includes('North'));
     await press('[role=group] button');
    }
    await pick('custom');await page.waitForSelector('input[placeholder=YYYY]');
    await page.type('input[placeholder=YYYY]','1999');
    await page.waitForSelector('footer button:last-child:disabled');
    await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
    await page.keyboard.type('2024');await action('Next');
    await page.waitForSelector('[data-choice="12"]');await checkLayout();
    await pick('9');await press('[data-export-back]');
    await page.waitForSelector('[data-choice="9"][aria-pressed="true"]');
    await action('Back');await page.waitForSelector('input[placeholder=YYYY]');
    assert.equal(await page.$eval('input[placeholder=YYYY]',i=>i.value),'2024');
    await action('Next');await pick('9');
    await page.waitForSelector('[data-export-formats]');
    await checkLayout();
    if (!storage) {
      const description = await page.$eval('[data-download-header] p', el => el.textContent);
      assert.ok(description.includes('September 2024') && description.includes(source), description);
    }
    assert.equal(await page.$eval('h2',el=>el.textContent),storage?'Download fuel storage report':'Download fuel slip report');
    assert.deepEqual(await page.$$eval('[data-export-formats] button',bs=>bs.map(b=>[b.dataset.tone,b.getAttribute('aria-pressed')])),[['red',null],['green',null]]);
    await press('[data-export-formats] [data-tone="'+(specific?'green':'red')+'"]');
    await page.waitForFunction(()=>window.calls.length===1&&window.closeCount===1);
    assert.deepEqual(await page.evaluate(()=>window.calls[0]),{assetId:specific?'a':'all',format:specific?'xlsx':'pdf',year:'2024',month:'9',fields:storage?{source:specific?'South':source}:{capture:source}});
   }
   await page.evaluate(()=>window.render(false));
   await press('[data-scope-choice][data-tone=green]');await pick('needs_review');
   await pick('custom');await page.waitForSelector('input[placeholder=YYYY]');
   await page.type('input[placeholder=YYYY]','2020');await action('Next');await pick('11');
   await press('[data-export-back]');await page.waitForSelector('[data-choice="11"]');await action('Back');
   await page.waitForSelector('input[placeholder=YYYY]');await press('[data-choice]:nth-child(2)');
   await page.waitForSelector('[data-choice="12"]');
   assert.equal(await page.$eval('[data-choice="11"]',b=>b.getAttribute('aria-pressed')),'false');
   await action('Back');await pick('all');await press('[data-export-formats] button');
   await page.waitForFunction(()=>window.calls.length===1);
   assert.deepEqual(await page.evaluate(()=>window.calls[0]),{assetId:'all',format:'pdf',year:'all',month:'all',fields:{capture:'needs_review'}});
   await page.evaluate(()=>window.render(true,true,true));
   await press('[data-scope-choice][data-tone=green]');
   await pick('all');await press('[data-export-back]');await pick('all');
   await page.waitForSelector('[data-export-formats]');
   assert.equal(await page.$$eval('[data-export-formats] button',bs=>bs.length),1);
   await page.evaluate(()=>window.fail=true);await press('[data-export-formats] button');await page.waitForSelector('[role=alert]');
   assert.equal(await page.evaluate(()=>window.closeCount),0);
   assert.equal(await page.evaluate(()=>window.calls[0].month),'all');
   await page.evaluate(()=>window.render(false));
   await press('[data-scope-choice][data-tone=green]');await pick('manual');
   await action('Cancel');await page.waitForFunction(()=>window.closeCount===1);
   assert.equal(await page.evaluate(()=>window.calls.length),0);
   await page.close();console.log('PASS staged fuel downloads '+width+'px');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
