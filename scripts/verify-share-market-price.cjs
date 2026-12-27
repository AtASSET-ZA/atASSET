/* Facebook advert handoff with synthetic listing data; no external posts. */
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


add('components/asset-register/AssetAccessSettingsDialog');
add('components/asset-register/ShareHistory');
const react=fs.readFileSync(path.join(path.dirname(require.resolve('react/package.json')),'umd/react.production.min.js'),'utf8');
const reactDOM=fs.readFileSync(path.join(path.dirname(require.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'),'utf8');
const runtime='const sources='+JSON.stringify(modules)+',cache={};'+
 'function require(name){if(name==="react")return React;if(name==="next/dynamic")return ()=>()=>null;if(name==="react-dom")return ReactDOM;if(name==="next/link")return ({prefetch,...props})=>React.createElement("a",props);if(name==="next/navigation")return {useRouter:()=>({prefetch:()=>{},refresh:()=>{},push:()=>{}}),usePathname:()=>"/admin"};if(name==="react/jsx-runtime")return {jsx:(type,props,key)=>React.createElement(type,{...props,key}),jsxs:(type,props,key)=>React.createElement(type,{...props,key}),Fragment:React.Fragment};if(cache[name])return cache[name].exports;const module={exports:{}};cache[name]=module;if(!sources[name])throw Error("Missing module "+name);new Function("require","module","exports",sources[name])(require,module,module.exports);return module.exports;}';



(async()=>{
 const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'],headless:true,pipe:true});
 try {
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',request=>request.respond({status:200,contentType:'text/html',body:'<html></html>'}));
 await page.goto('https://fixture.example.test/');
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;font-family:Arial}'+sheets.join('\n')+'</style><div id="app"></div>');
 await page.addStyleTag({path:'public/app-theme.css'});
 await page.addScriptTag({content:react});await page.addScriptTag({content:reactDOM});
 await page.addScriptTag({content:runtime+`;const shares=Array.from({length:13},(_,i)=>({token:'test'+i,restore_tracking:true,protected:i===5,created_at:'2026-10-24T10:00:00Z',recipient_name:'Test recipient '+i,permissions:{}}));
 window.fetch=async(url,options={})=>{
   let data;
   if(url.endsWith('/messages') && options.method==='POST') {window.sent=JSON.parse(options.body);data={ok:true};}
   else if(url.includes('/messages?')) data={events:[{total:1,opened_at:'2026-10-24T10:00:00Z',first:'2026-10-24T10:00:00Z',latest:'2026-10-24T10:00:00Z'}]};
   else if(url.endsWith('/messages')) data={people:[
     {viewer_key:'dealer:one',account_id:'staff-account',person:'Sam',business:'Test Farm',last_opened_at:'2026-10-24T10:00:00Z',can_message:true},
     {viewer_key:'guest',account_id:null,person:'Guest opening',business:'',last_opened_at:'2026-10-24T10:00:00Z',can_message:false}
   ]};
   else if(options.method) {
     const {token}=JSON.parse(options.body);
     const index=shares.findIndex(row=>row.token===token);
     if(url.endsWith('/history')&&options.method==='DELETE') shares.splice(index,1);
     else shares[index].revoked_at=options.method==='POST'?null:new Date().toISOString();
     data={ok:true,revokedAt:shares[index]?.revoked_at};
   } else {
     const params=new URL(url,location.href).searchParams;
     const filter=params.get('filter');
     const matches=shares.filter(s=>filter==='all'||(filter==='revoked')===!!s.revoked_at);
     const offset=Number(params.get('start'))-1;
     matches.forEach((s,i)=>s.position=i+1);
     data={newest:shares[0]?.token,counts:{all:shares.length,active:shares.filter(s=>!s.revoked_at).length,revoked:shares.filter(s=>s.revoked_at).length},shares:structuredClone(matches.slice(offset,offset+5)),hasMore:shares.length>offset+5};
   }
   return {ok:true,json:async()=>data};
 };
 const root=ReactDOM.createRoot(document.getElementById('app'));
 root.render(React.createElement(require('components/asset-register/AssetAccessSettingsDialog').default,{shareLayout:true,title:'Sharing history',assetTitle:'Test umbrella',onClose:()=>{}},React.createElement(require('components/asset-register/ShareHistory').default,{assetIds:['test'],subject:'Test umbrella',onBack:()=>{}})));`});
 await page.waitForSelector('[data-share-history] article');
 const gap=await page.$eval('[data-share-history]',panel=>{const header=panel.closest('[role=dialog]').querySelector('h3').parentElement.parentElement;return panel.querySelector('[aria-label="Link status"]').getBoundingClientRect().top-header.getBoundingClientRect().bottom;});
 assert(gap>=0&&gap<24,'History header gap: '+gap);
 await page.screenshot({path:'/tmp/share-history-fixed.png'});
 const action=label=>page.evaluate(text=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent===text || b.getAttribute('aria-label')===text).click(),label);
 const go=async (label,number)=>{
   if (label.startsWith('Page ')) {
     await page.click('footer [aria-live] button');
     await page.keyboard.type(String(number));
     await page.keyboard.press('Enter');
   } else {
     const selector = 'footer nav button[aria-label="' + label + '"]:enabled';
     await page.waitForSelector(selector);
     await page.$eval(selector, button => button.click());
   }
   await page.waitForFunction(n=>document.querySelector('footer nav')?.dataset.page===String(n)&&document.querySelector('[aria-label="Shared links"]').ariaBusy==='false',{},number);
 };
 assert.equal(await page.$eval('footer [aria-live]',e=>e.textContent),'1–3 of 13 links');
 const fullHeight=await page.$eval('[role=dialog]',e=>e.offsetHeight);
 await go('Page 5',5);
 assert.equal(await page.$eval('footer [aria-live]',e=>e.textContent),'13 of 13 links');
 assert.equal(await page.$eval('article strong',e=>e.textContent),'Test recipient 12');
 assert(await page.$eval('[role=dialog]',e=>e.offsetHeight)<fullHeight-120,'Last page should collapse around its single card');
 assert(await page.$eval('[aria-label="Next page"]',e=>e.disabled));
 await go('Page 2',2);
 assert.equal(await page.$eval('article strong',e=>e.textContent),'Test recipient 3');
 await go('Page 1',1);
 await action('Revoked (0)');
 await page.waitForFunction(()=>document.body.innerText.includes('No revoked links.'));
 assert.equal(await page.$('footer nav'),null);
 await action('All links (13)');
 await page.waitForSelector('[aria-label="Previous page"]');
 for(const [width,height] of [[1152,680],[390,680],[320,568],[844,390],[667,375],[568,320],[1440,1000],[1024,600],[1280,720],[1920,1080]]){
   await page.setViewport({width,height});
   // ResizeObserver recalculates how many whole cards fit before navigation.
   await page.evaluate(async () => {
     let previous = '', stable = 0;
     for (let frame = 0; frame < 60; frame++) {
       await new Promise(resolve => requestAnimationFrame(resolve));
       const nav = document.querySelector('footer nav');
       const layout = [nav.dataset.pages, nav.innerText, nav.parentElement.offsetHeight].join('/');
       stable = layout === previous && !nav.querySelector('[aria-label="Next page"]').disabled ? stable + 1 : 0;
       if (stable >= 4) return;
       previous = layout;
     }
     throw Error('Sharing history did not settle after resize at ' + innerWidth);
   });
   const seen=[];
   let pages=0;
   do {
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
     const state=await page.$eval('[aria-label="Shared links"]',list=>{
       const rows=[...list.querySelectorAll('article')];
       const box=list.getBoundingClientRect(),footer=list.nextElementSibling.getBoundingClientRect();
       return {names:rows.map(row=>row.querySelector('strong').textContent),
         overflow:getComputedStyle(list).overflowY, bottom:box.bottom, footer:footer.bottom,
         last:rows.at(-1)?.getBoundingClientRect().bottom, wide:rows.some(row=>row.scrollWidth>row.clientWidth),
         gap:footer.top-rows.at(-1).getBoundingClientRect().bottom,
         footerWide:list.nextElementSibling.scrollWidth>list.nextElementSibling.clientWidth+1,
         next:!!list.nextElementSibling.querySelector('[aria-label="Next page"]:enabled')};
     });
     assert(state.gap<24 && !state.footerWide && state.overflow==='clip'&&state.last<=state.bottom+0.5&&state.footer<=height+0.5&&!state.wide,JSON.stringify({width,height,state}));
     seen.push(...state.names);
     pages++;
     if(!state.next) break;
     assert(seen.length<13);
     await go('Next page',pages+1);
     await page.waitForFunction(n=>document.querySelector('article strong').textContent==='Test recipient '+n,{},seen.length);
   } while(true);
   assert.deepEqual(seen,Array.from({length:13},(_,i)=>'Test recipient '+i));
   while(pages>1){
     await go('Previous page',--pages);
   }
 }
 await page.setViewport({width:1440,height:1000});
 const confirm=async label=>{
   await action(label);
   await page.waitForSelector('[data-confirm-share]');
   if(label==='Restore access'){
     assert.match(await page.$eval('[data-share-confirmation]',e=>e.textContent),/restore maintenance tracking, permissions and reminders/);
     assert.equal(await page.$('[data-share-confirmation] input, [data-share-confirmation] [role=switch]'),null);
   }
   assert(await page.$eval('[data-cancel]',b=>b===document.activeElement));
   for(const width of [390,1440]){
     await page.setViewport({width,height:width===390?720:900});
     const layout=await page.$eval('[data-share-confirmation]',content=>{
       const dialog=content.closest('[role=dialog]');
       const rect=dialog.getBoundingClientRect();
       const cancel=dialog.querySelector('[data-cancel]').getBoundingClientRect();
       const submit=dialog.querySelector('[data-confirm-share]').getBoundingClientRect();
       return {action:content.dataset.shareConfirmation,width:rect.width,
         inside:rect.left>=0&&rect.right<=innerWidth&&submit.bottom<=innerHeight&&content.scrollWidth<=content.clientWidth,
         gap:submit.left-cancel.right,hint:content.querySelector('strong').textContent};
     });
     assert(layout.inside,JSON.stringify(layout));
     assert.match(layout.hint,label==='Delete'?/can’t be undone/:label==='Restore access'?/revoke access again/:/restore access/);
     if(width===1440) assert(layout.width<=820&&layout.gap>0&&layout.gap<25,JSON.stringify(layout));
     await page.screenshot({path:'/tmp/confirmation-'+layout.action+'-'+width+'.png'});
   }
   await page.click('[data-confirm-share]');
   await page.waitForSelector('[data-confirm-share]',{hidden:true,timeout:3000});
 };
 await action('Revoke access');
 await page.waitForSelector('[data-cancel]');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[data-cancel]',{hidden:true});
 assert.equal(await page.$$eval('article',rows=>rows.filter(row=>row.textContent.includes('Active')).length),3);
 await confirm('Revoke access');
 await action('Revoked (1)');
 await page.waitForFunction(()=>document.querySelectorAll('article').length===1);
 await action('All links (13)');
 await page.waitForFunction(()=>document.querySelectorAll('article').length===3);
 await confirm('Restore access');
 await confirm('Revoke access');
 await action('Delete');
 await page.waitForSelector('[data-cancel]');
 assert(await page.evaluate(()=>document.body.textContent.includes('This can’t be undone.')));
 await page.click('[data-cancel]');
 assert.equal((await page.$$('article')).length,3);
 await confirm('Delete');
 await page.waitForFunction(()=>document.querySelector("article strong").textContent==="Test recipient 1"&&document.querySelectorAll("article").length===3);
 await action('Who opened it');
 await page.waitForFunction(()=>document.body.textContent.includes('Guest opening'));
 await page.click('[aria-label="Actions for Sam"]');
 for (const [width,height] of [[320,568],[390,680],[1440,900]]) {
   await page.setViewport({width,height});
   const visible=await page.$eval('[data-share-viewers]',panel=>{
     const bounds=panel.closest('[role=dialog]').getBoundingClientRect();
     return [...panel.querySelectorAll('button')].every(button=>{
       const rect=button.getBoundingClientRect();
       return rect.left>=bounds.left && rect.right<=bounds.right && rect.bottom<=bounds.bottom && button.scrollWidth<=button.clientWidth+1;
     });
   });
   assert(visible,'Viewer menu overflow at '+width);
 }
 await action('View opening history');
 await page.waitForFunction(()=>document.body.textContent.includes('1 recorded opening'));
 await action('Back');
 await page.waitForSelector('[aria-label="Actions for Sam"]');
 await page.click('[aria-label="Actions for Sam"]');
 await page.evaluate(()=>Array.from(document.querySelectorAll("[data-share-viewers] button")).find(b=>b.textContent==="Revoke access").click());
 await page.waitForFunction(()=>document.querySelector('[data-share-viewers]').innerText.includes('entire account'));
 await action('Cancel');
 await page.waitForSelector('[aria-label="Actions for Sam"]');
 await page.click('[aria-label="Actions for Sam"]');
 await action('Send message');
 await page.type('[data-share-viewers] textarea','Please confirm the tractor hours.');
 await action('Send message');
 await page.waitForFunction(()=>document.body.textContent.includes('Message sent to Test Farm.'));
 const sent=await page.evaluate(()=>window.sent);
 assert.equal(sent.recipient,'staff-account');assert.equal(sent.message,'Please confirm the tractor hours.');assert.match(sent.id,/^[0-9a-f-]{36}$/i);
 await action('Done');
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Settings').click());
 await page.waitForSelector('[aria-label="View only"]');
 await page.click('[aria-label="Allow updating"]');
 await page.waitForSelector('[data-share-permissions="allow-updating"]');
 await action('Continue');
 await page.waitForSelector('[data-link-password-choices]');
 assert.deepEqual(errors,[]);console.log('PASS sharing history and update access selection');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
