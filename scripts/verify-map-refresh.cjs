/* Real map/editor components, fixture APIs and a deterministic Leaflet adapter. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/map-refresh-validation');
async function main() {
 let server, browser;
 try {
  await fs.mkdir(fixture);
  await fs.writeFile(path.join(fixture, 'page.tsx'), "import Map from '../asset-map/asset-map-client'; export default Map;");
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next','dev','-p','3045'], {cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'fixture',PGPASSWORD:'fixture-only',PGDATABASE:'fixture',BETTER_AUTH_SECRET:'fixture-map-validation'},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',d=>{if(d.toString().includes('Ready')){clearTimeout(timeout);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));server.once('exit',code=>{clearTimeout(timeout);reject(Error('Next exited '+code));});});
  browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await require('@sparticuz/chromium').executablePath(),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],headless:true});
  const page=await browser.newPage(), errors=[];let requests=0, fail=false, held=null, hold=false;
  const asset={id:'map-fixture',registerId:'register-fixture',registerName:'Fixture farm',registerLabel:'Fixture farm',title:'2019 Toyota Hilux',kind:'vehicle',assetTypeLabel:'Vehicles',plateLabel:'',publicAssetCode:'MAP-001',qrStatus:'active',condition:'fair',financeStatus:'unknown',insuranceStatus:'unknown',licenseStatus:'unknown',licenseRegistrationNumber:'',value:10000,selectedMethod:'manual',replacementPriceExVat:null,hours:0,lifeWorkedPercent:null,usageMetric:'km',usageDisplay:'0 km',fuelPercent:null,serialNumber:'',brandName:'Toyota',modelName:'Hilux',typedModelName:'',yearModel:2019,lastScannedAtIso:null,lastKnownLat:-34.02,lastKnownLng:22.38,lastKnownLocationText:'Farm',updatedAtIso:'2026-11-15T10:00:00Z',photos:["/brand/home-asset-hilux.webp","/brand/home-asset-hilux-thumb-side.webp"]};
  const tracker={trackingStatus:'Offline',lastTrackedAtIso:'2026-11-18T20:39:00Z',lastTrackingContactAtIso:'2026-11-18T20:41:00Z'};
  const siteContext = {siteProfile:'parked', siteFixed:'no', siteAllowsNoBase:'yes', assetSite:'', savedSite:'Farm'};
  const currentWrites = [];
  let trailerSite = '';
  let movementConfirmed = false;
  const unmapped={...asset,id:'trailer',title:'Year Unknown Farm trailer',registerId:'yard',registerName:'Yard',registerLabel:'Yard',publicAssetCode:'MAP-004',lastKnownLat:null,lastKnownLng:null,lastKnownLocationText:'',serialNumber:'TR-004'};
  const land={...asset,id:'farm-land',publicAssetCode:'MAP-003',kind:'property',title:'Farm land',fixedLocation:true,hasSavedPins:true,hasPastRoutes:true,brandName:'',modelName:'',lastKnownLng:22.44,photos:[]};
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  const response=()=>({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{ok:false,error:'Fixture refresh failed'}:{ok:true,assets:[{...asset,...tracker,serialNumber:'1PY5075EXNB123456',lastKnownLat:-34.02-requests/1000},{...asset,id:"pump",publicAssetCode:"MAP-002",title:"Pump station",fixedLocation:true,lastKnownLng:22.41,brandName:"",modelName:"",photos:[]},land,{...unmapped,usualSite:trailerSite}],registerFilters:[{id:'all',currentValueInclVat:46000},{id:'register-fixture',label:'Fixture farm',currentValueInclVat:34500},{id:'yard',label:'Yard',currentValueInclVat:11500}]})});
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/api/asset-map'){requests++;if(hold){held=r;return;}return r.respond(response());}if(u.pathname==='/api/asset-register/trailer/tracking') {
    assert.equal(r.method(),'GET','Setup only saves on final submission');
    const item={fixedLocation:false,lastKnownLat:null,lastKnownLng:null,lastKnownLocationText:''};
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({...item,item,confirmed:movementConfirmed,hasTracker:false})});
  }
  if(u.pathname==='/api/asset-register/trailer/usual-site') {
    assert.equal(r.method(),'GET','No separate usual site write during setup');
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({siteProfile:'kept',assetSite:trailerSite})});
  }
  if(u.pathname==='/api/asset-register/location') {
    const value=JSON.parse(r.postData());
    if (value.mapSetup) {
      trailerSite=value.mapSetup.usualSite || '';
      movementConfirmed=true;
    }
    currentWrites.push(value);
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,item:{lastKnownLat:value.latitude,lastKnownLng:value.longitude,lastKnownLocationText:value.locationText,updatedAtIso:new Date().toISOString()}})});
  }
  if(u.pathname.endsWith('/tracking') && u.searchParams.get('view')==='movement')
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({fixedLocation:u.pathname.includes('/pump/'),confirmed:true,hasTracker:false})});
  if (u.pathname === '/api/asset-register/farm-land/usual-site' || u.pathname === '/api/asset-register/pump/usual-site') {
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({siteProfile:'fixedSite',siteFixed:'yes',siteAllowsNoBase:'no'})});
  }
  if (u.pathname === '/api/asset-register/map-fixture/usual-site') {
    if (r.method() === 'PUT') {
      const update = JSON.parse(r.postData());
      assert.equal(update.expected, siteContext.assetSite);
      siteContext.assetSite = update.site;
    }
    return r.respond({status:200, contentType:'application/json', body:JSON.stringify(siteContext)});
  }
  if(u.pathname.endsWith('/locations') && r.method()==='GET'){
    const items=Array.from({length:15},(_,i)=>({
      id:String(i),latitude:i===2?-34:-34+i,longitude:22,recordedAt:'2026-12-22T21:55:00Z',
      actor:'Fixture owner',source:'Device GPS',accuracy:190,note:''
    }));
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({items})});
  }
  if(u.pathname.startsWith('/api/'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[],user:null})});if(u.hostname!=='127.0.0.1')return r.abort();return r.continue();});
  await page.evaluateOnNewDocument(()=>{
   Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>innerWidth});localStorage.setItem('aim4price.website-canvas.v2.intro','seen');window.tileRedraws=0;
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.lastCopied=text;}}});
   const layers=new Set();
   window.L={control:{zoom:options=>({addTo(){const controls=document.createElement('div');controls.className='leaflet-bar leaflet-control-zoom';controls.style.cssText='position:absolute;left:.88rem;'+(options.position==='bottomleft'?'bottom':'top')+':.88rem';controls.innerHTML=`<a class="leaflet-control-zoom-in" title="Zoom in" aria-label="Zoom in" href="#">${options.zoomInText}</a><a class="leaflet-control-zoom-out" title="Zoom out" aria-label="Zoom out" href="#">${options.zoomOutText}</a>`;window.fixtureMapElement.append(controls);}})},divIcon:o=>o,layerGroup:()=>({addTo(){return this;},clearLayers(){window.fixtureMapElement.querySelectorAll("[data-test-marker]").forEach(el=>el.remove());}}),
    map:element=>(element.getAttribute('aria-label')==='Choose asset location on map' ? window.pickerElement=element : element.getAttribute('aria-label')==='Recorded asset locations' ? window.historyMap=element : window.fixtureMapElement=element,{setView(center,zoom){if(element===window.fixtureMapElement)window.mapZoom=zoom;if(element===window.pickerElement)window.pickerView={center,zoom};return this;},on(event,handler){if(element===window.fixtureMapElement&&event==="zoomend")window.zoomMap=handler;if(element===window.pickerElement && event==='click') window.placePin=handler;return this;},off(){return this;},fitBounds(){},getZoom:()=>13,getSize:()=>({y:700}),project:p=>({x:p[1]*(window.scale||10000),y:p[0]*(window.scale||10000),add:()=>p}),unproject:p=>p,panTo(point){window.lastPan=point.join(',');},hasLayer:l=>layers.has(l),removeLayer:l=>layers.delete(l),invalidateSize(){},remove(){}}),
    tileLayer:()=>({addTo(){layers.add(this);return this;},on(){return this;},off(){return this;},redraw(){window.tileRedraws++;}}),
    marker:(point, options)=>{
      const pin=document.createElement('button');
      pin.dataset.testMarker=options.title;
      pin.dataset.point=point.join(',');
      pin.style.cssText='position:absolute;left:50%;top:50%';
      return {
        addTo(){((options.alt?.startsWith('Location ')||options.alt?.includes('saved locations nearby')) ? window.historyMap : options.draggable ? window.pickerElement : window.fixtureMapElement).append(pin);return this;},
        setLatLng(next){point=next;return this;},
        on(event, handler){pin.addEventListener(event,handler);return this;},
        bindTooltip(content, settings){if(settings.permanent) pin.append(content);return this;},
        remove(){pin.remove();},
        getElement:()=>pin,
        setZIndexOffset(offset){pin.style.zIndex=String(offset);},
        openTooltip(){pin.dataset.preview='open';},
        closeTooltip(){delete pin.dataset.preview;},
        getLatLng:()=>point
      };
    }};
  });
  async function click(text){await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text),{},text);await page.$$eval('button',(buttons,text)=>buttons.find(b=>b.textContent.trim()===text||b.querySelector('strong')?.textContent===text).click(),text);}
  await page.setViewport({width:1440,height:1000});
  await page.goto('http://127.0.0.1:3045/map-refresh-validation?assetId=map-fixture',{waitUntil:'networkidle0',timeout:120000});
  if(errors.length) throw Error(errors.join('; '));
  await page.waitForSelector('[data-tooltip="Reload the latest asset locations and map tiles."]');
  async function checkWhiteDialog(selector) {
    await page.waitForSelector(selector, {visible:true});
    const fills = await page.$eval(selector, node => {
      const dialog = node.closest('[role="dialog"]');
      const panel = dialog.querySelector(':scope > form') || dialog;
      return [panel, ...panel.querySelectorAll('footer, [data-access-footer], [data-download-footer]')].map(el => {
        const {backgroundColor, backgroundImage} = getComputedStyle(el);
        return [backgroundColor, backgroundImage];
      });
    });
    const white = 'rgb(255, 255, 255)';
    assert.deepEqual(fills[0], [white, 'none'], 'Solid white map dialog at ' + selector);
    for (const [color, image] of fills.slice(1)) {
      assert.equal(image, 'none', 'No footer gradient at ' + selector);
      assert([white, 'rgba(0, 0, 0, 0)'].includes(color), 'Footer blends into the white panel at ' + selector);
    }
  }
  const refresh='[data-tooltip="Reload the latest asset locations and map tiles."]';
  const pane='article[class*=selectedAssetCard]';
  const closePane='button[aria-label="Close selected asset card"]';
  const geometry=()=>page.$eval(pane,card=>{
    const shell=document.querySelector('[class*=assetMapShell]');
    const a=card.getBoundingClientRect(), b=shell.getBoundingClientRect();
    const photo=card.querySelector('[class*=selectedPhotoFrame]').getBoundingClientRect();
    return {separate:a.right<=b.left,aligned:Math.abs(a.top-b.top)<2 && Math.abs(a.bottom-b.bottom)<2,
      cardOverflow:card.scrollWidth>card.clientWidth+1, photoFullWidth:photo.width/a.width>.95,
      fits:card.scrollHeight<=card.clientHeight+1};
  });
  await page.waitForSelector(pane);
  const switchSelector='[aria-label="Map location view"]';
  const animation=()=>page.$eval(switchSelector,node=>getComputedStyle(node,'::after').animationName);
  assert.match(await animation(),/registerFieldPulse/);
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  assert.equal(await animation(),'none');
  await page.emulateMediaFeatures([]);
  const iconSizes=await page.$$eval('[data-location-row] > svg:first-child, article dt [data-detail-icon="usage"]',icons=>icons.map(icon=>[icon.getBoundingClientRect().width,icon.getBoundingClientRect().height,getComputedStyle(icon).strokeWidth]));
  assert.equal(iconSizes.length,3);
  assert.deepEqual(iconSizes[2],iconSizes[0]);
  for(const [width,height] of [[1440,1000],[390,844]]){
    await page.setViewport({width,height});
    await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] img')?.naturalWidth>0);
    await page.waitForSelector('[data-tooltip="Fit all currently shown asset locations into view."]');
    const row = await page.$eval('[class*=assetMapShell]', shell => {
      const bounds = selector => shell.querySelector(selector).getBoundingClientRect().toJSON();
      return {
        search:bounds('[role="search"]'),
        refresh:bounds('[class*=refreshMapButton]'),
        toggle:bounds('[aria-label="Map location view"]'),
        fit:bounds('[data-tooltip="Fit all currently shown asset locations into view."]'),
        map:shell.getBoundingClientRect().toJSON()
      };
    });
    const {search:searchBox,refresh:reload,toggle:switchBox,fit,map}=row;
    assert(switchBox.top > searchBox.bottom && reload.right < switchBox.left && switchBox.right < fit.left &&
      Math.abs(reload.top-switchBox.top)<1 && Math.abs(switchBox.bottom-fit.bottom)<1 &&
      fit.right <= map.right && reload.left >= map.left,'Map actions aligned at '+width+': '+JSON.stringify(row));
    const layout=await geometry();
    assert(layout.separate && layout.aligned && layout.photoFullWidth && !layout.cardOverflow && layout.fits,'Photo and controls fit beside map at '+width+': '+JSON.stringify(layout));
  }
  await page.screenshot({path:'/tmp/map-pane-phone.png'});
  await page.setViewport({width:1440,height:1000});
  const trackerButton=pane+' button:has([data-tracker-state="offline"])';
  await page.waitForSelector(trackerButton);
  assert.match(await page.$eval(trackerButton,b=>b.textContent),/TrackerLast contact.*Offline/);
  assert(!await page.$eval('[data-location-row="current"]',b=>b.textContent.includes('Offline')));
  await page.click(trackerButton);
  await page.waitForSelector('[aria-label="Close Asset tracking"]');
  await checkWhiteDialog('[aria-label="Close Asset tracking"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  const copySerial=pane+' [aria-label="Copy serial number"]';
  assert.equal(await page.$eval(pane+' dl',node=>node.textContent.includes('Fair')),false);
  await page.click(copySerial);
  await page.waitForFunction(()=>window.lastCopied==='1PY5075EXNB123456');
  await page.click('[aria-label="Show next photo"]');
  assert.equal(await page.$eval('[aria-label="Show photo 2"]',e=>e.getAttribute('aria-pressed')),'true');
  await page.click('[aria-label="Show photo 1"]');
  await page.click('[aria-label^="Open photos of"]');
  await page.waitForSelector('[role="dialog"]');
  await checkWhiteDialog('[role="dialog"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.click(closePane);
  await page.waitForSelector(pane,{hidden:true});
  await page.waitForFunction(()=>document.activeElement?.textContent.includes('Toyota Hilux'));
  const hiluxCard='button[class*=assetCardButton]:has([class*=assetSerial])';
  const hiluxMarker='[data-test-marker="2019 Toyota Hilux"]';
  assert.equal(await page.$$eval('[class*=assetList] [data-tracker-state]',items=>items.length),1);
  assert(await page.$(hiluxCard+' [data-tracker-state="offline"]'));
  await page.hover(hiluxCard);
  await page.waitForSelector(hiluxMarker+'.aim4priceMapMarker--active[data-preview="open"]');
  assert.match(await page.$eval(hiluxCard,node=>node.textContent),/2019.*0 km.*Fair.*Serial 1PY5075EXNB123456/i);
  assert.equal(await page.$(copySerial),null);
  await page.screenshot({path:'/tmp/sidebar-compact.png'});
  await page.hover('[aria-label="Close asset list"]');
  await page.waitForSelector(hiluxMarker+'.aim4priceMapMarker--active',{hidden:true});
  await page.click('[aria-label="Close asset list"]');
  await page.$eval('[data-test-marker="Pump station"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard]')?.textContent.includes('Fixed location'));
  assert.equal(await page.$(copySerial),null,'No copy button without a serial');
  assert(await page.$eval(pane,e=>e.querySelector('[data-photo-notice] strong')?.innerText==='No photos available' && !!e.querySelector('[data-photo-notice] svg') && !e.querySelector('a[href*="maps"]') && e.textContent.includes('History')));
  await click('Update location');
  await page.waitForSelector('[aria-label="Change asset movement"]');
  assert.match(await page.$eval('[role="dialog"]',dialog=>dialog.textContent), /Pump station.*Fixed location/s);
  assert(await page.$('[data-location-action="base"]'),'Fixed equipment can review its storage details');
  assert(!await page.$eval('[role="dialog"]',dialog=>dialog.textContent.includes('One pin sets both')));
  await page.screenshot({path:'/tmp/map-fixed-settings.png'});
  assert.equal(await page.$('[data-location-action="tracking"]'),null);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.$eval('[data-test-marker="Farm land"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] h2')?.textContent==='Farm land');
  assert(!await page.$eval(pane,card=>card.textContent.includes('Tracking')));
  for(const [width,height] of [[1920,1080],[1024,768],[390,844]]){
    await page.setViewport({width,height});
    const fits=await page.$eval(pane,card=>{
      const actions=card.querySelector('[class*=primaryRow]');
      const bounds=actions.getBoundingClientRect();
      return [...actions.children].every(button=>{
        const box=button.getBoundingClientRect();
        if(box.left<bounds.left-1 || box.right>bounds.right+1 || button.scrollWidth>button.clientWidth+1) return false;
        if(button.dataset.tooltip==='More') return true;
        const walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
          if(!walker.currentNode.textContent.trim()) continue;
          const range=document.createRange();
          range.selectNodeContents(walker.currentNode);
          const lines=[...range.getClientRects()].filter(rect=>rect.width>0);
          if(lines.length!==1 || lines[0].right>box.right+1) return false;
        }
        return true;
      });
    });
    assert(fits,'Card actions have single-line labels and stay inside the panel at '+width);
  }
  await page.setViewport({width:1440,height:1000});
  await click('Update location');
  await page.waitForSelector('[data-location-view="methods"]');
  assert.equal(await page.$('[aria-label="Change asset movement"], [data-location-action="tracking"]'),null);
  async function checkLocationCards(selector, count) {
    await page.waitForSelector(selector);
    const fits = await page.$$eval(selector, (buttons, count) => {
      const grid = buttons[0].parentElement.getBoundingClientRect();
      const first = buttons[0].getBoundingClientRect();
      return buttons.length === count && buttons.every(button => {
        const box = button.getBoundingClientRect();
        const icon = button.querySelector('svg').getBoundingClientRect();
        const label = button.querySelector('strong').getBoundingClientRect();
        return Math.abs(box.width-first.width)<1 && Math.abs(box.top-first.top)<1 &&
          Math.abs(icon.left+icon.width/2-box.left-box.width/2)<2 && icon.bottom<=label.top &&
          button.scrollWidth<=button.clientWidth+1;
      }) && Math.abs(buttons.at(-1).getBoundingClientRect().right-grid.right)<2;
    }, count);
    assert(fits, 'Location options fill the row with centred icons above labels');
  }
  async function checkPickerFit(name) {
    for(const [width,height] of [[1920,870],[1440,650],[1366,620],[1280,720],[390,844],[844,390]]) {
      await page.setViewport({width,height});
      await page.waitForFunction(() => {
        const map = document.querySelector('[aria-label="Choose asset location on map"]');
        const dialog = map.closest('[role="dialog"]');
        const field = dialog.querySelector('label').getBoundingClientRect();
        const bounds = dialog.getBoundingClientRect();
        const buttons = [...dialog.querySelectorAll('footer button')];
        for (let el = map.parentElement; el !== dialog.parentElement; el = el.parentElement) {
          if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return false;
        }
        return Math.abs(field.top - map.getBoundingClientRect().top) < 3 &&
          bounds.top >= 0 && bounds.bottom <= window.innerHeight + 1 &&
          buttons.length === 2 && buttons.every(button => button.getBoundingClientRect().bottom < bounds.bottom);
      });
      if (width === 1920) await page.screenshot({path:'/tmp/'+name+'-fit-'+width+'.png'});
    }
    await page.setViewport({width:1440,height:1000});
  }
  assert.equal(await page.$('[data-location-action="base"]'),null,'Fixed assets have a single location');
  await checkLocationCards('[data-location-view="methods"] [data-location-action]', 3);
  await checkWhiteDialog('[data-location-view="methods"]');
  assert(await page.$('[data-location-action="manual"]'),'Land can still be pinned manually');
  await page.click('[data-location-action="map"]');
  await page.waitForSelector('[aria-label="Map style"] button:enabled');
  await checkPickerFit('asset');
  for (const [width,height] of [[1440,1000],[1280,720],[390,844]]) {
    await page.setViewport({width,height});
    await page.waitForFunction(()=>{
      const view = document.querySelector('[data-location-view="map"]');
      const [lat,lng] = [...view.querySelectorAll('input')].map(input=>input.getBoundingClientRect());
      return lng.top >= lat.bottom && lng.right <= view.getBoundingClientRect().right+1 && lat.width>0;
    });
    await page.screenshot({path:'/tmp/asset-picker-'+width+'.png'});
  }
  await page.setViewport({width:1440,height:1000});
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  const dots = await page.$$eval('[data-tooltip="More"] circle', circles => circles.map(c => [c.cx.baseVal.value, c.cy.baseVal.value]));
  assert.equal(dots.length, 3);
  assert.equal(new Set(dots.map(([x]) => x)).size, 1, 'More dots share a vertical axis');
  assert.equal(new Set(dots.map(([, y]) => y)).size, 3);
  await click('More');
  await checkLocationCards('[data-location-options] > *', 2);
  assert(await page.$('[data-location-options] a[href*="google.com/maps"]'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await click('History');
  await page.waitForSelector('[data-location-history] [data-point="-20,22"]');
  await checkWhiteDialog('[data-location-history]');
  for(const [width,height] of [[1440,900],[390,844],[844,390],[1366,620]]){
    await page.setViewport({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const scrollers=await page.$eval('[data-location-history]',el=>{
      const dialog=el.closest('[role="dialog"]');
      return [dialog.parentElement,dialog,...dialog.querySelectorAll('*')].filter(n=>/auto|scroll/.test(getComputedStyle(n).overflowY)&&n.scrollHeight>n.clientHeight+2).map(n=>n.className);
    });
    assert.equal(scrollers.length,1, JSON.stringify({width,height,scrollers}));
  }
  await page.setViewport({width:1440,height:1000});
  assert(!await page.$eval('[data-location-history]',el=>el.textContent.includes('190 m')));
  await page.$eval('[data-test-marker^="2 saved locations nearby"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelectorAll('[data-location-history] ol li').length===2);
  await click('Show all');
  await page.waitForFunction(()=>document.querySelectorAll('[data-location-history] ol li').length===15);
  await page.$eval('[aria-label^="Show location 2 on map"]',button=>button.click());
  await page.waitForFunction(()=>window.lastPan==='-33,22');
  const mapTop=await page.evaluate(()=>window.historyMap.getBoundingClientRect().top);
  await page.$eval('[data-location-history] [data-point="-20,22"]',pin=>pin.click());
  await page.waitForSelector('[aria-label="Location record 15"][data-selected=true]');
  await page.waitForFunction(()=>document.querySelector('[data-location-history] ol').parentElement.scrollTop>0);
  assert.equal(await page.evaluate(()=>window.historyMap.getBoundingClientRect().top),mapTop);

  assert(!await page.$eval('[data-location-history]',history=>[...history.querySelectorAll('button')].some(b=>/movement|route/i.test(b.textContent))));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.$eval('[data-test-marker="2019 Toyota Hilux"]',pin=>pin.click());
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] h2')?.textContent==='2019 Toyota Hilux');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[aria-label="Open asset list"]',{visible:true});
  await page.click('[aria-label="Open asset list"]');
  await click('2019 Toyota Hilux');
  for (const [width,height] of [[390,844],[1440,900]]) {
    await page.setViewport({width,height});
    await page.click('[data-tooltip="More"]');
    await checkLocationCards('[data-location-options] > a', 2);
    await checkDialogTargets('[data-location-options] > a', 2);
    const href = await page.$eval('[data-location-options] a:last-child', link=>link.href);
    const target = new URL(href);
    assert.equal(target.pathname,'/asset-register');
    assert.equal(target.searchParams.get('registerId'),asset.registerId);
    assert.equal(target.searchParams.get('assetId'),asset.id);
    await page.screenshot({path:'/tmp/location-options-'+width+'.png'});
    await page.click('[data-location-options] + footer button');
    await page.waitForSelector('[role="dialog"]',{hidden:true});
  }
  await page.setViewport({width:1440,height:1000});
  for(const action of ['History','Tracking']){
    await click(action);
    await page.waitForSelector('[role="dialog"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[role="dialog"]',{hidden:true});
  }
  for(const name of ['Zoom in','Zoom out']) {
    const selector=`.leaflet-control-zoom a[aria-label="${name}"]`;
    assert.equal(await page.$eval(selector,e=>e.hasAttribute('title')),false,'Remove competing native tooltip');
    await page.hover(selector);await page.waitForSelector('[role="tooltip"]',{visible:true});
    const icon=await page.$eval(selector,e=>{const svg=e.querySelector('svg'),path=svg?.querySelector('path');if(!svg||!path)return null;const rect=svg.getBoundingClientRect(),style=getComputedStyle(svg);return {width:rect.width,height:rect.height,display:style.display,visibility:style.visibility,stroke:style.stroke,path:path.getAttribute('d'),tooltipLayer:document.documentElement.dataset.hoverLabels};});
    assert(icon && icon.width>10 && icon.height>10 && icon.display!=='none' && icon.visibility==='visible' && icon.stroke!=='none','Zoom symbol stays visible with shared hover labels');
    assert.equal(icon.tooltipLayer,'true');
    assert.equal(icon.path,name==='Zoom in'?'M5 12h14M12 5v14':'M5 12h14','Correct plus/minus symbol');
    assert.equal(await page.$eval('[role="tooltip"]',e=>e.textContent),name);
    assert.equal(await page.$eval('[role="tooltip"]',e=>Boolean(e.closest('[data-website-canvas]'))),false,'Tooltip escapes the map and canvas stacking contexts');
    assert.equal(await page.$eval('[role="tooltip"]',e=>getComputedStyle(e).zIndex),'2147483647');
    await page.screenshot({path:`/tmp/map-${name.replace(' ','-')}-tooltip.png`});
  }
  await page.mouse.move(1,1);
  await page.type('input[placeholder="Search name, serial or registration"]','Toyota');
  hold=true;await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[aria-busy="true"]'));
  const count=requests;await page.click(refresh);assert.equal(requests,count,'Busy control cannot duplicate a request');
  // A second click stays disabled while a manual request is pending.
  assert(held,'Manual refresh requested fresh data');hold=false;await held.respond(response());held=null;
  await page.waitForFunction(()=>document.querySelector('[class*=refreshStatus][role="status"]')?.textContent==='Map refreshed.');
  assert.equal(await page.$eval('input[placeholder="Search name, serial or registration"]',e=>e.value),'Toyota');
  assert.equal(await page.$eval('article[class*=selectedAssetCard] h2', e=>e.textContent),'2019 Toyota Hilux','Refresh retains the selected asset');
  assert.equal(await page.evaluate(()=>window.tileRedraws),3,'Refresh redraws the map layers');
  fail=true;await page.click(refresh);await page.waitForFunction(()=>document.body.textContent.includes('Fixture refresh failed'));assert.equal(await page.$eval(refresh,e=>e.disabled),false,'Failure allows retry');
  fail=false;await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[class*=refreshStatus][role="status"]')?.textContent==='Map refreshed.');
  for (const [metric, text] of [['percentage','42,5%'],['km','Usage unknown'],['not_applicable','']]) {
    asset.usageMetric=metric;asset.usageDisplay=text;
    await page.click(refresh);await page.waitForFunction(()=>document.querySelector('[class*=refreshStatus][role="status"]')?.textContent==='Map refreshed.');
    const shown=await page.$eval('article[class*=selectedAssetCard]',e=>e.textContent);
    if(text && text !== 'Usage unknown') assert(shown.includes(text));
    else assert.equal(await page.$$eval('article[class*=selectedAssetCard] dt',nodes=>nodes.filter(n=>n.textContent==="Usage").length),0,'Missing or inapplicable usage has no badge');
    assert(!shown.includes('0 km'),'Stale meter is not shown');
  }
  for(const [status,tone] of [['Moving','online'],['No recent GPS','delayed']]) {
    tracker.trackingStatus=status;
    await page.evaluate(()=>window.dispatchEvent(new Event('aim4price:asset-register-updated')));
    await page.waitForSelector(pane+' [data-tracker-state="'+tone+'"]');
  }
  for(const key of Object.keys(tracker)) delete tracker[key];
  asset.usageMetric='km';asset.usageDisplay='120 572 km';
  await page.evaluate(()=>window.dispatchEvent(new Event('aim4price:asset-register-updated')));
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard]')?.textContent.includes('120 572 km'));
  await page.screenshot({path:'/tmp/map-refresh-desktop.png'});
  assert.equal(await page.$(pane+' [data-tracker-state]'),null);
  await click('History');
  await page.waitForSelector('[aria-label="History type"]');
  await page.$eval('[aria-label="History type"] button:last-child',b=>b.click());
  await page.waitForSelector('[class*=setupTracking]');
  assert.equal(await page.$('[aria-label="Delete all tracking history"]'),null);
  await click('Set up tracking');
  await page.waitForSelector('[aria-label="Close Asset tracking"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  const usualRow='[data-location-row="usual"]:enabled';
  const originalPosition=await page.$eval('[data-location-row="current"]',el=>el.textContent);
  await page.click(usualRow);
  await page.waitForSelector('[data-site-option="none"]');
  assert.equal(await page.$('[data-location-view]'),null,'Sidebar bypasses the location menu');
  await page.click('[data-site-option="none"]');
  const confirmation='[role="dialog"]:has([aria-label="Close location choice"])';
  await page.waitForSelector(confirmation);
  await checkWhiteDialog(confirmation);
  assert.match(await page.$eval(confirmation,d=>d.textContent),/Confirm usual location.*2019 Toyota Hilux.*No usual base.*current map pin won’t change/s);
  await page.screenshot({path:'/tmp/map-no-base.png'});
  await page.setViewport({width:390,height:844});
  await page.waitForFunction(selector=>{
    const dialog=document.querySelector(selector);
    return dialog && dialog.scrollWidth<=dialog.clientWidth+1 && dialog.getBoundingClientRect().right<=innerWidth+1;
  },{},confirmation);
  await page.screenshot({path:'/tmp/map-no-base-phone.png'});
  await page.setViewport({width:1440,height:1000});
  await page.click(confirmation+' footer button:first-child');
  assert.equal(siteContext.assetSite,'');
  await page.click('[data-site-option="none"]');
  await click('Confirm no usual base');
  await page.waitForFunction(()=>document.querySelector('[data-location-row="usual"]')?.textContent.includes('No usual base'));
  await page.click(usualRow);
  await page.waitForSelector('[data-site-option="clear"]');
  await page.screenshot({path:'/tmp/direct-usual.png'});
  await page.click('[data-site-option="clear"]');
  await click('Clear location');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  assert.equal(siteContext.assetSite,'');
  assert.equal(await page.$eval('[data-location-row="current"]',el=>el.textContent),originalPosition);
  assert.equal(currentWrites.length,0);
  await click('Update location');await page.waitForSelector('[data-location-view="choice"]');
  assert(await page.$('[role="dialog"] h3 + p'));
  for(const width of [390,1440]){
    await page.setViewport({width,height:width===390?844:1000});
    await page.waitForFunction(()=>{
      const button=document.querySelector('[aria-label="Change asset movement"]');
      const header=button.closest('[role="dialog"]').querySelector('h3').parentElement.parentElement;
      const centre=el=>{const r=el.getBoundingClientRect();return r.y+r.height/2;};
      const close=header.querySelector('[data-modal-close]');
      return header.contains(button) && header.textContent.includes('Can move') &&
        Math.abs(centre(close)-centre(button))<1 && Math.abs(centre(button.previousElementSibling)-centre(button))<1;
    });
  }
  const metrics=await page.evaluate(()=>{const editor=document.querySelector('[data-location-view]'),dialog=editor.closest('[role="dialog"]');return {width:parseFloat(getComputedStyle(dialog).width),weight:getComputedStyle(editor.querySelector('[data-location-action] strong')).fontWeight,overflow:editor.scrollWidth>editor.clientWidth+1};});
  assert(metrics.width>=950,'Location chooser has the umbrella-style 60rem layout');assert.equal(metrics.weight,'800');assert.equal(metrics.overflow,false);
  await checkLocationCards('[data-location-view="choice"] [data-location-action]', 3);
  assert.deepEqual(await page.$$eval('[data-location-action] strong',items=>items.map(item=>item.textContent)),['Current location','Usual location','Live tracking']);
  await page.screenshot({path:'/tmp/map-location-choices.png'});
  const siteGroup = '[role="group"][aria-label="Where is it usually stored?"]';
  await page.waitForSelector('[data-location-action="base"]:enabled');
  await page.click('[data-location-action="base"]');

  const siteDialog = '[role="dialog"]:has([aria-label="Close location choice"])';
  await click('Enter a site or address');
  await page.waitForSelector('input[placeholder="e.g. Main shed, Riverside Farm"]');
  await page.screenshot({path:'/tmp/site-manual.png'});
  await page.click(siteDialog + ' footer button:first-child');
  await click('Choose on map');
  await page.waitForFunction(()=>typeof window.placePin==='function');
  await page.evaluate(()=>window.placePin({latlng:{lat:-33.951886,lng:22.471244}}));
  await page.waitForFunction(()=>document.querySelector('dl[aria-live] dd')?.textContent==='-33.951886');
  assert.deepEqual(await page.$$eval('dl[aria-live] dd', items=>items.map(item=>item.textContent)),['-33.951886','22.471244']);
  await checkPickerFit('site');
  await page.click(siteDialog + ' footer button:first-child');
  await page.click('[aria-label="Close Where is it usually stored? choices"]');
  await page.click('[data-location-action="base"]');
  await page.waitForSelector(siteGroup);
  const descriptions = await page.$$eval(siteGroup + ' button', choices => choices.map(choice => choice.querySelector('small')?.innerText.trim()));
  assert.equal(descriptions.length, 4);
  assert(descriptions.every(Boolean), 'Every storage option has a visible subheader');
  for (const width of [1920, 1440, 390]) {
    await page.setViewport({width, height:900});
    await page.waitForFunction(selector => {
      const captions = [...document.querySelectorAll(selector + ' small')];
      return captions.length && captions.every(caption => {
        const text = document.createRange();
        text.selectNodeContents(caption);
        return text.getClientRects().length === 1 && caption.scrollWidth <= caption.clientWidth + 1;
      });
    }, {}, siteGroup);
    const methods = siteGroup + ' [class*=mapCards] button';
    await checkLocationCards(methods,3);
    assert.deepEqual(await page.$$eval(methods,buttons=>buttons.map(b=>b.dataset.siteOption)),['pin','map','manual']);
  }
  await page.setViewport({width:1440, height:1000});
  await click('Enter a site or address');
  await page.type('[role="dialog"] input[maxlength="2000"]', 'North shed');
  await click('Save location');
  await page.waitForFunction(() => document.querySelector('[data-location-action="base"] small')?.textContent === 'North shed');
  await page.click('[aria-label="Close Update location"]');
  await click('Update location');
  await page.waitForSelector('[data-location-action="base"] [data-saved-site]');
  assert.equal(await page.$eval('[data-location-action="base"] small', el => el.textContent), 'North shed');

  await page.click('[data-location-action="position"]');
  const methods = '[data-location-view="methods"]';
  await page.waitForSelector(methods);
  for (const width of [1440, 390]) {
    await page.setViewport({width,height:900});
    await page.waitForFunction(selector => {
      const view = document.querySelector(selector);
      const cards = [...view.querySelectorAll('[data-location-action]')].map(card => card.getBoundingClientRect());
      const back = view.querySelector('footer button').getBoundingClientRect();
      return back.top >= Math.max(...cards.map(card => card.bottom)) && Math.abs(back.right - Math.max(...cards.map(card => card.right))) < 3;
    }, {}, methods);
  }
  await page.setViewport({width:1440,height:1000});
  await click('Back');
  await page.click('[data-location-action="position"]');
  await click('Enter coordinates');assert.equal(await page.$eval('[data-location-view] input',e=>getComputedStyle(e).fontWeight),'500');await page.screenshot({path:'/tmp/map-location-coordinates.png'});
  await page.setViewport({width:390,height:844});await page.screenshot({path:'/tmp/map-location-phone.png'});
  assert(await page.$eval('[role="dialog"]',e=>e.scrollWidth<=e.clientWidth+1),'No dialog horizontal overflow on phone');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  // A button under the backdrop can still receive a programmatic click.
  async function checkDialogTargets(selector, count) {
    await page.waitForFunction((selector,count) => {
      const buttons = [...document.querySelectorAll(selector)];
      return buttons.length === count && buttons.every(button => {
        // Asset results scroll independently of the fixed header and footer.
        if (button.hasAttribute('data-asset-choice-row')) {
          button.scrollIntoView({block:'nearest',behavior:'instant'});
        }
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && button.contains(
          document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2)
        );
      });
    }, {timeout:5000}, selector, count);
    if (selector === '[data-asset-choice-row]') {
      await page.$eval('[data-asset-choice-list]',list=>{list.scrollTop=0;});
    }
  }
  const manage = '[data-tooltip="Add a map pin or manage an existing location."]';
  const registers = '[data-tooltip="Choose which asset register to show on the map."]';
  const registerRows = '#asset-map-register-dialog [aria-pressed]';
  await page.click(manage);
  await checkDialogTargets('[data-map-group]', 2);
  await checkWhiteDialog('[data-map-group]');
  await page.screenshot({path:'/tmp/map-management-phone.png'});
  await page.click('[data-map-group="mapped"]');
  await checkDialogTargets('[data-asset-choice-row]', 3);
  await checkWhiteDialog('[data-asset-choice-row]');
  await page.click('[aria-label="Close asset picker"]');
  await page.click(registers);
  await checkDialogTargets(registerRows, 3);
  await checkWhiteDialog('#asset-map-register-dialog');
  await page.screenshot({path:'/tmp/map-register-picker-phone.png'});
  await page.click('#asset-map-register-dialog [aria-pressed="true"]');
  await page.waitForSelector('#asset-map-register-dialog',{hidden:true});
  await page.setViewport({width:1440,height:900});
  await click('Download');
  await checkWhiteDialog('[data-download-dialog]');
  await page.click('[aria-label="Close download options"]');
  await page.waitForSelector('[data-download-dialog]',{hidden:true});
  await page.click(manage);
  await checkDialogTargets('[data-map-group]', 2);
  await checkLocationCards('[data-map-group]', 2);
  const counts = () => page.$$eval('[data-map-group] small:last-child', items=>items.map(item=>item.textContent));
  assert.deepEqual(await counts(), ['1 asset','3 assets']);
  await page.screenshot({path:'/tmp/map-management.png'});
  await page.click('[data-map-group="unmapped"]');
  await checkDialogTargets('[data-asset-choice-row]', 1);
  await checkWhiteDialog('[data-asset-choice-row]');
  const titles = () => page.$$eval('[data-asset-choice-row] strong', items=>items.map(item=>item.textContent));
  assert.deepEqual(await titles(),['Farm trailer']);
  await page.type('[aria-label="Search assets"]','TR-004');
  assert.deepEqual(await titles(),['Farm trailer']);
  await page.click('[data-asset-choice-footer] button');
  await page.click('[data-map-group="mapped"]');
  await checkDialogTargets('[data-asset-choice-row]', 3);
  assert.deepEqual(await titles(),['2019 Toyota Hilux','Farm land','Pump station']);
  await page.screenshot({path:'/tmp/map-management-list.png'});
  await click('Farm land');
  await page.waitForSelector('[aria-label="Close Update location"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  await page.click(registers);
  await checkDialogTargets(registerRows, 3);
  await click('Add Register');
  await checkWhiteDialog('[aria-label="Close add asset register modal"]');
  await page.click('[aria-label="Close add asset register modal"]');
  await checkDialogTargets(registerRows, 3);
  const rows=await page.$$eval('#asset-map-register-dialog [aria-pressed]',nodes=>nodes.map(n=>n.textContent.replace(/[\s,]/g,'')));
  assert.match(rows[0],/Allregisters4assets·3mappedRegistervalue·includingVATR46000/);
  assert.match(rows[2],/Yard1asset·0mappedRegistervalue·includingVATR11500/);
  await page.screenshot({path:'/tmp/map-register-picker.png'});
  await (await page.$$(registerRows))[2].click();
  await click('Manage map assets');
  assert.deepEqual(await counts(),['1 asset','0 assets']);
  await click('Manage mapped assets');
  await page.waitForFunction(()=>document.body.textContent.includes('No assets mapped yet.'));
  await click('Back');
  await click('Map unmapped assets');
  await click('Farm trailer');
  await page.waitForSelector('[aria-label="Close Set location"]');
  await click('Yes, it can move');
  await page.waitForFunction(()=>document.body.textContent.includes('Where is the asset now?'));
  await checkWhiteDialog('[data-location-view="methods"]');
  await click('Choose on map');
  const advance='[data-location-view="map"] [data-keyboard-action]';
  await page.waitForSelector(advance+':disabled');
  const fields=await page.$$('[data-location-view="map"] input');
  await fields[0].type('-33');
  assert(await page.$(advance+':disabled'));
  await fields[1].type('21');
  await page.waitForSelector(advance+':enabled');
  await click('Back');
  async function coordinates(lat,lng,label) {
    await click('Enter coordinates');
    const inputs=await page.$$('[data-location-view="manual"] input');
    await inputs[0].type(lat);await inputs[1].type(lng);
    await click(label);
  }
  const trailerPin='[data-test-marker="Farm trailer"]';
  const toggle = async label=>page.$$eval('[aria-label="Map location view"] button',(buttons,label)=>buttons.find(b=>b.textContent===label).click(),label);
  await click('Enter coordinates');await click('Next');
  await page.waitForSelector('[data-setup] [data-primary]:disabled');
  await click('No');await click('Next');
  await page.waitForFunction(()=>document.body.textContent.includes('Where is the asset usually kept overnight?'));
  await page.screenshot({path:'/tmp/stage-usual.png'});
  await click('Back');await click('Back');
  assert.equal(await page.$eval('[data-location-view="manual"] input',el=>el.value),'-33');
  await click('Next');await click('Yes');
  await page.screenshot({path:'/tmp/stage-confirm.png'});
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role="dialog"]',{hidden:true});
  assert.equal(currentWrites.length,0);
  assert.equal(trailerSite,'');
  assert.equal(movementConfirmed,false);
  async function startSetup(fixed=false) {
    await click('Manage map assets');await click('Map unmapped assets');await click('Farm trailer');
    await page.waitForSelector('[data-location-view="methods"]');
    if (fixed) {
      await page.click('[aria-label="Change asset movement"]');
      await click('No, it stays put');
    }
  }
  unmapped.defaultFixed=false;
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForSelector(refresh);
  await startSetup();
  await coordinates('-33','21','Next');
  await click('Yes');await click('Save location');
  await page.waitForSelector(trailerPin);
  assert.equal(currentWrites[0].latitude,-33);
  assert.equal(currentWrites[0].mapSetup.fixed,false);
  assert.equal(trailerSite,'GPS -33.000000, 21.000000');
  await page.screenshot({path:'/tmp/stage-current.png'});
  await click('Update location');
  await page.waitForSelector('[data-location-action="position"]');
  await page.click('[data-location-action="position"]');
  await click('Enter coordinates');
  const latField=await page.$('[data-location-view="manual"] input');
  await latField.click({clickCount:3});await latField.type('-31');
  await click('Save location');
  await page.waitForSelector(trailerPin+'[data-point="-31,21"]');
  const centre = async (layer,point) => {
    await page.evaluate(()=>{window.lastPan=null;});
    await page.click('[data-location-row="'+layer+'"]');
    await page.waitForFunction(expected=>window.lastPan===expected,{},point);
    await page.waitForSelector(trailerPin+'[data-point="'+point+'"]');
    assert.equal(await page.$eval(pane+' h2',node=>node.textContent),'Farm trailer');
  };
  await centre('usual','-33,21');
  await centre('usual','-33,21');
  assert.equal(currentWrites.length,2);
  assert.equal(trailerSite,'GPS -33.000000, 21.000000');
  await centre('current','-31,21');
  await click('Update location');
  await page.waitForSelector('[data-location-action="position"]');
  await page.click('[data-location-action="position"]');
  await click('Use usual location');
  await page.waitForSelector(trailerPin+'[data-point="-33,21"]');
  for (const answer of ['different','skip','address','fixed']) {
    trailerSite=''; movementConfirmed=false;
    await page.reload({waitUntil:'networkidle0'});
    await page.waitForSelector(refresh);
    await startSetup(answer==='fixed');
    const before=currentWrites.length;
    if (answer==='fixed') await coordinates('-33','21','Save location');
    else {
      await coordinates('-33','21','Next');
      await click('No');await click('Next');
      assert.equal(currentWrites.length,before);
      if (answer==='different') {
        await click('Choose on map');
        await page.waitForFunction(()=>window.placePin&&window.pickerView?.center[0]===-33);
        assert.deepEqual(await page.evaluate(()=>window.pickerView),{center:[-33,21],zoom:15});
        assert(await page.$eval('[role="dialog"]',d=>[...d.querySelectorAll('button')].some(b=>b.textContent==='Save location'&&b.disabled)));
        await page.evaluate(()=>window.placePin({latlng:{lat:-32,lng:22}}));
        await click('Save location');
      } else if(answer==='address'){
        await click('Enter a site or address');
        await page.type('[data-location-view="address"] input','Riverside Farm');
        await click('Save location');
      } else await click('Save current location only');
    }
    await page.waitForSelector(trailerPin+'[data-point="-33,21"]');
    if (answer==='address'||answer==='skip') {
      const row=await page.waitForSelector(usualRow);
      assert.equal(await row.evaluate(node=>node.textContent),answer==='address'?'Usual locationRiverside Farm · Address only':'Usual location+ Set usual location');
      await page.click(usualRow);
      await page.waitForSelector('[data-site-option="manual"]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[role="dialog"]',{hidden:true});
    }
    assert.equal(currentWrites.length,before+1);
    assert.equal(currentWrites.at(-1).mapSetup.fixed,answer==='fixed');
    assert.equal(trailerSite,answer==='different'?'GPS -32.000000, 22.000000':answer==='address'?'Riverside Farm':'');
    await toggle('Usual location');
    if (answer==='skip'||answer==='address') await page.waitForSelector(trailerPin,{hidden:true});
    else await page.waitForSelector(trailerPin+'[data-point="'+(answer==='different'?'-32,22':'-33,21')+'"]');
    await page.waitForSelector('[data-test-marker="Pump station"]');
    if (answer==='skip'||answer==='address') {
      assert(await page.$('article[class*=selectedAssetCard] [data-location-row=usual]'));
      await page.keyboard.press('Escape');
      await page.type('input[placeholder="Search name, serial or registration"]','TR-004');
      await page.waitForFunction(()=>document.body.textContent.includes('Farm trailer'));
      assert(!await page.$(trailerPin));
      assert(!await page.evaluate(()=>document.body.innerText.includes('No mapped assets match')));
      const result=await page.waitForSelector('#asset-map-asset-list details[open] button');
      assert.match(await result.evaluate(b=>b.textContent),answer==='skip'?/Set usual location/:/Riverside Farm · Address only/);
      await page.screenshot({path:'/tmp/storage-'+answer+'.png'});
      await result.click();
      await page.waitForSelector('[data-site-option="manual"]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[role="dialog"]',{hidden:true});
      await page.click('[aria-label="Clear search"]');
      assert.equal(currentWrites.length,before+1);
    }
    await click('Manage map assets');
    assert.deepEqual(await counts(),['0 assets','4 assets'],'Manage lists include pins from either map view');
    await click('Manage mapped assets');
    assert((await titles()).includes('Farm trailer'));
    await page.keyboard.press('Escape');
  }
  assert.equal(currentWrites.length,7);
  await toggle('Current location');
  await page.waitForSelector('[data-test-marker="2019 Toyota Hilux"]');
  await page.evaluate(()=>{window.scale=1;window.zoomMap();});
  const group='[data-test-marker^="4 assets nearby"]';
  await page.waitForSelector(group);
  await page.$eval(group,b=>b.click());
  const choiceRows = '[data-asset-choice-row]';
  await page.waitForSelector(choiceRows);
  assert.equal(await page.$$eval(choiceRows, items => items.length), 4);
  assert.equal(await page.$(choiceRows + ' > b'), null);
  await click('Back');
  await page.waitForSelector('[data-asset-choice-modal]', {hidden:true});
  await page.$eval(group, b => b.click());
  await page.waitForSelector('[aria-label="Search nearby assets"]');
  await page.type('[aria-label="Search nearby assets"]', 'Pump');
  await page.waitForFunction(selector => document.querySelectorAll(selector).length === 1, {}, choiceRows);
  await click('Pump station');
  await page.waitForFunction(()=>document.querySelector('article[class*=selectedAssetCard] h2')?.textContent==='Pump station');
  assert.equal(await page.evaluate(()=>window.mapZoom),19);
  await page.evaluate(()=>{window.scale=10000;window.zoomMap();});
  await page.waitForSelector('[data-test-marker="Pump station"]');
  assert.deepEqual(errors,[]);console.log('PASS staged setup, both map views, map pane layout, gallery, pin and list selection, History, Tracking, refresh request, duplicate guard, register update invalidation, usage modes, failure/retry, retained search, tile redraw, storage options and location footer layout');
 } finally {
  if(browser)await browser.close();if(server&&server.exitCode===null){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}
  await fs.rm(fixture,{recursive:true,force:true});await fs.rm(path.join(root,'.next/types/app/map-refresh-validation'),{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
