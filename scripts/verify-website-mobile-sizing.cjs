/* Isolated browser checks of the real SiteWorkspaceZoom component.
 * No Next server, database, authenticated account, or production traffic.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const root = path.resolve(__dirname, '..');
const compile = file => ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText;
const canvas = compile('lib/website-canvas.ts');
const host = compile('components/SiteWorkspaceZoom.tsx');
const pinch = compile('lib/fullscreen-pinch.ts');
const phone = compile('lib/website-phone.ts');
const prompts = compile('lib/phone-prompts.ts');
const install = compile('lib/web-app-install.ts');
const invite = compile('components/PhoneInstallInvite.tsx');
const background = compile('components/AppPatternBackground.tsx');
const output = path.join(root, '.next/mobile-sizing-validation');
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),args:chromium.args,headless:true});
  try {
    const page = await browser.newPage();
    const cdp=await page.createCDPSession();
    const setViewport=async ({width,height,deviceScaleFactor=1,isMobile=false,hasTouch=false})=>{
      // Direct CDP updates do not reload and discard this isolated fixture.
      await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:isMobile,screenWidth:width,screenHeight:height,screenOrientation:{type:height>width?'portraitPrimary':'landscapePrimary',angle:height>width?0:90}});
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:hasTouch,maxTouchPoints:5});
    };
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', request => request.url().endsWith('/fonts/montserrat-latin.woff')
      ? request.respond({status:200,contentType:'font/woff',body:fs.readFileSync(path.join(root,'public/fonts/montserrat-latin.woff'))})
      : request.url().endsWith('/icon-192.png')
      ? request.respond({status:200,contentType:'image/png',body:fs.readFileSync(path.join(root,'public/icon-192.png'))})
      : request.url().endsWith('/brand/atasset-wordmark.png')
      ? request.respond({status:200,contentType:'image/png',body:fs.readFileSync(path.join(root,'public/brand/atasset-wordmark.png'))})
      : request.respond({status:200,contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}.viewport{width:100%}.canvas{margin-inline:auto}.landscapeGate{position:fixed;inset:0;background:white;z-index:100}header{display:flex;gap:24px}button{padding:12px}</style><div id="app"></div>'}));
    await setViewport({width:1440,height:900,isMobile:false,hasTouch:false});
    await page.goto('https://canvas.test/');
    await page.addStyleTag({content:fs.readFileSync(path.join(root,'components/SiteWorkspaceZoom.module.css'),'utf8').replace(/:global\(([^)]+)\)/g,'$1')});
    let backgroundCss = fs.readFileSync(path.join(root,'components/AppPatternBackground.module.css'),'utf8');
    while (backgroundCss.includes(':global(')) {
      const start = backgroundCss.indexOf(':global(');
      let end = start + 8, depth = 1;
      for (; depth && end < backgroundCss.length; end++) {
        if (backgroundCss[end] === '(') depth++;
        else if (backgroundCss[end] === ')') depth--;
      }
      backgroundCss = backgroundCss.slice(0,start) + backgroundCss.slice(start+8,end-1) + backgroundCss.slice(end);
    }
    await page.addStyleTag({content:backgroundCss});
    await page.addScriptTag({content:fs.readFileSync(path.join(path.dirname(require.resolve('react')),'umd/react.development.js'),'utf8')});
    await page.addScriptTag({content:fs.readFileSync(path.join(path.dirname(require.resolve('react-dom')),'umd/react-dom.development.js'),'utf8')});
    await page.evaluate(({canvas,host,phone,background,pinch,prompts,install,invite}) => {
      Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>1440});
      localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
      localStorage.setItem('aim4price.website-canvas.v2',JSON.stringify({mode:'manual',scale:1.5}));
      const React=window.React;
      const modules={};
      const context=React.createContext(false);
      function require(name) {
        if(name==='react')return React;
        if(name==='react-dom')return window.ReactDOM;
        if(name==='next/navigation')return {usePathname:()=> window.fixturePath || '/'};
        if(name==='next/image')return {default:({priority,...props})=>React.createElement('img',props)};
        if(name==='./WebsitePortal')return {WebsiteCanvasContext:context};
        if(name.endsWith('.module.css'))return {default:new Proxy({},{get:(_,key)=>key})};
        if(name==='../lib/website-canvas'||name==='./website-canvas')return modules.canvas;
        if(name==='../lib/fullscreen-pinch')return modules.pinch;
        if(name==='../lib/website-phone')return modules.phone;
        if(name==='../lib/phone-prompts')return modules.prompts;
        if(name==='../lib/web-app-install')return modules.install;
        if(name==='./PhoneInstallInvite')return modules.invite;
        if(name==='./AppPatternBackground')return modules.background;
        throw Error('Unexpected module '+name);
      }
      function evaluate(source) {const module={exports:{}};new Function('require','module','exports','React',source)(require,module,module.exports,React);return module.exports;}
      modules.canvas=evaluate(canvas);
      modules.pinch=evaluate(pinch);
      modules.phone=evaluate(phone);
      modules.prompts=evaluate(prompts);
      modules.install=evaluate(install);
      new Function(modules.install.WEB_APP_INSTALL_SCRIPT)();
      modules.invite=evaluate(invite);
      modules.background=evaluate(background);
      const Host=evaluate(host).default;
      window.mount=()=> {
        window.fixtureRoot=ReactDOM.createRoot(document.getElementById('app'));
        window.renderRoute('/');
      };
      window.renderRoute=path=>{
        window.fixturePath=path;
        window.fixtureRoot.render(React.createElement(Host,{footer:React.createElement('footer',null,'Footer'),operational:null},
          React.createElement('header',null,React.createElement('a',{'aria-label':'Go to atASSET home',href:'/'},'atASSET'),React.createElement('div',{'data-website-zoom-host':''})),
          React.createElement('main',null,React.createElement('h1',null,'Home'))));
      };
      window.mount();
    },{canvas,host,phone,background,pinch,prompts,install,invite});
    const waitScale=async expected=>{try {await page.waitForFunction(value=>Math.abs(Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)-value)<.001,{},expected);} catch(error) {console.error('Scale mismatch',expected,await page.evaluate(()=>({scale:document.querySelector('[data-website-canvas]')?.dataset.websiteScale,width:document.documentElement.clientWidth,coarse:matchMedia('(hover: none) and (pointer: coarse)').matches})),errors);throw error;}};
    const waitPaint = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    async function pinchAtCentre(from,to) {
      const [x,y] = await page.evaluate(() => [visualViewport.width / 2, visualViewport.height / 2]);
      const touch = (type,d) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d ?
        [-1,1].map((sign,i)=>({x:x+sign*d,y,id:i+1})) : []});
      await touch('touchStart',from);
      for(let i=1;i<=7;i++) await touch('touchMove',from+(to-from)*i/7);
      await touch('touchEnd');
      await waitPaint();
    }
    const gate = '[data-mobile-landscape-entry]';
    const guide = '[data-pinch-guide]';
    const button = '[data-floating-fit]';
    const newVisit = async (fresh = false) => {
      await page.evaluate(clearDevice => {
        window.fixtureRoot.unmount();
        sessionStorage.clear();
        if (clearDevice) {
          localStorage.clear();
          localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
        }
        window.mount();
      }, fresh);
      await page.waitForSelector('[data-site-workspace-zoom-controls]');
      await waitPaint();
    };
    const expectNoEntry = async () => {
      await waitPaint();
      assert.equal(await page.$(gate), null);
      assert.equal(await page.$(guide), null);
    };
    await waitScale(1);
    await page.waitForSelector('[data-site-workspace-zoom-controls]');
    // CDP changes the mobile viewport while the browser's outer window stays 1440.
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await waitScale(390/1440);
    await page.waitForSelector('[data-mobile-landscape-entry]');
    assert.equal(await page.$eval('#aim4price-landscape-title', e => e.textContent), 'A wider view. Better insights.');
    assert.match(await page.$eval('#aim4price-landscape-description', e => e.textContent), /detailed asset information, tables and reports/);
    assert.equal(await page.$eval('[data-website-canvas]',e=>e.inert),true);
    assert.ok(await page.$eval('[data-website-canvas]',e=>e.getBoundingClientRect().width<=390.5));
    // Capture directly so Puppeteer doesn't reset the emulated phone viewport.
    const capturePhone = async name => {
      const {data} = await cdp.send('Page.captureScreenshot', {format:'png'});
      fs.writeFileSync(path.join(output,name), Buffer.from(data,'base64'));
    };
    await capturePhone('phone-entry.png');
    for (const [width, height] of [[280, 360], [320, 480], [360, 500], [360, 568], [390, 844]]) {
      await setViewport({width, height, hasTouch:true});
      await waitScale(width / 1440);
      const fits = await page.$eval('[data-mobile-landscape-entry]', gate => {
        const visible = [...gate.querySelectorAll('h2, p, button, img')].filter(el => el.getClientRects().length);
        const [rotate, portrait] = gate.querySelectorAll('button:not([data-modal-close])');
        if (portrait?.textContent.trim() !== 'Stay in portrait' ||
            portrait.getBoundingClientRect().top <= rotate.getBoundingClientRect().bottom) return false;
        return gate.scrollHeight <= gate.clientHeight + 1 && gate.scrollWidth <= gate.clientWidth + 1 &&
          visible.every(el => {
            const r = el.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1 &&
              (el.tagName !== 'BUTTON' || r.height >= 44 && r.width >= 44);
          });
      });
      assert.ok(fits, 'Rotation prompt and both buttons fit ' + width + 'x' + height);
    }
    console.log('PASS desktop-to-touch viewport fits 390px with outerWidth held at 1440');
    await setViewport({width:844,height:390,isMobile:false,hasTouch:true});
    await waitScale(844/1440);
    await page.waitForFunction(()=>!document.querySelector('[data-mobile-landscape-entry]'));
    await page.waitForFunction(()=>!document.querySelector('[data-website-canvas]').inert);
    await page.waitForSelector('[data-pinch-guide]');
    assert.equal(await page.$eval('[data-pinch-guide]', el => getComputedStyle(el).pointerEvents), 'none');
    await page.waitForSelector('[data-pinch-guide]', {hidden:true, timeout:6500});
    console.log('PASS rotation dismisses entry and refits landscape');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await waitScale(390/1440);
    await expectNoEntry();
    await page.evaluate(()=>{window.fixtureRoot.unmount();window.mount()});
    await waitScale(390/1440);
    await expectNoEntry();
    await newVisit();
    await page.waitForSelector(gate);
    await page.evaluate(() => {
      window.rotationCalls = [];
      let fullscreen = null;
      Object.defineProperty(document, 'fullscreenElement', {get: () => fullscreen, configurable: true});
      document.documentElement.requestFullscreen = async () => {
        window.rotationCalls.push('fullscreen');
        fullscreen = document.documentElement;
      };
      document.exitFullscreen = async () => { window.rotationCalls.push('exit'); fullscreen = null; };
      screen.orientation.lock = async mode => { window.rotationCalls.push(mode); throw Error('Denied'); };
    });
    const rotate = '[data-mobile-landscape-entry] .rotateButton';
    assert.equal(await page.$eval(rotate, e => e.textContent.trim()), 'Click here');
    await page.click(rotate);
    assert.deepEqual(await page.evaluate(() => window.rotationCalls), ['fullscreen', 'landscape', 'exit']);
    await page.evaluate(() => {
      screen.orientation.lock = async mode => window.rotationCalls.push(mode);
      screen.orientation.unlock = () => window.rotationCalls.push('unlock');
    });
    await page.click(rotate);
    assert.equal(await page.$eval(rotate, e=>e.getAttribute('aria-busy')), 'true', 'Resolved lock without a turn is pending');

    await setViewport({width:844,height:390,isMobile:false,hasTouch:true});
    await page.waitForFunction(()=>!document.querySelector('[data-mobile-landscape-entry]'));
    const dismissGuide = async () => {
      await page.waitForSelector(guide, {timeout:3000});
      await page.keyboard.press('Shift');
      await page.waitForSelector(guide, {hidden:true, timeout:1500});
    };
    await dismissGuide();
    const shortcut = '[data-floating-rotate]';
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to portrait"]');
    await page.click(shortcut);
    await page.waitForFunction(()=>window.rotationCalls.at(-1)==='portrait');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to landscape"]');
    await page.click(shortcut);
    await page.waitForFunction(()=>window.rotationCalls.at(-1)==='landscape');
    await setViewport({width:844,height:390,isMobile:false,hasTouch:true});
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to portrait"]');
    assert.deepEqual(await page.evaluate(() => window.rotationCalls), ['fullscreen', 'landscape', 'exit', 'fullscreen', 'landscape', 'portrait', 'landscape']);
    // No change event and a never-settled promise must not block the next tap.
    await page.evaluate(() => {
      screen.orientation.lock = mode => {
        window.rotationCalls.push(mode);
        return new Promise(resolve=>window.finishStale=resolve);
      };
    });
    await page.click(shortcut);
    await page.click(shortcut);
    await page.waitForFunction(()=>document.querySelector('[data-phone-actions]').textContent.includes('Turn your phone upright'),{timeout:5000});
    assert.deepEqual(await page.evaluate(()=>window.rotationCalls.slice(-4)),['landscape','portrait','unlock','exit']);
    await page.evaluate(()=>{
      document.documentElement.requestFullscreen=async()=>{throw Error('Fullscreen unavailable')};
      screen.orientation.lock=async mode=>window.rotationCalls.push(mode);
    });
    await page.click(shortcut);
    await page.evaluate(()=>window.finishStale());
    assert.equal(await page.$eval(shortcut, e=>e.getAttribute('aria-busy')), 'true');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to landscape"][aria-busy="false"]');
    assert.equal(await page.evaluate(()=>window.rotationCalls.at(-1)), 'portrait');
    await page.evaluate(() => {
      if (document.querySelector('[data-pinch-guide]')) throw Error('Guide repeated after rotation');
      delete document.fullscreenElement;
      delete document.documentElement.requestFullscreen;
      delete document.exitFullscreen;
      delete screen.orientation.lock;
      delete screen.orientation.unlock;
    });
    console.log('PASS bidirectional turns, no snapback, duplicate tap, stuck request recovery, late completion and denied fullscreen');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await waitScale(390/1440);
    await expectNoEntry();
    console.log('PASS each session gets a guide and same-session rotation stays uninterrupted');
    await newVisit();
    await page.waitForSelector(gate);
    await page.click('[data-mobile-landscape-entry] [data-modal-close]');
    await page.waitForFunction(()=>!document.querySelector('[data-mobile-landscape-entry]'));
    await dismissGuide();
    await waitScale(390/1440);
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
    await new Promise(resolve=>setTimeout(resolve,200));
    assert.ok(Math.abs(await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale))-390/1440)<.001);
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    console.log('PASS pinch magnification preserves canvas scale');
    await page.$eval('[aria-label="Zoom in"]',e=>e.click());
    await waitScale(.28);
    await page.evaluate(()=>{window.fixtureRoot.unmount();window.mount()});
    await waitScale(390/1440);
    await page.waitForSelector('[data-site-workspace-zoom-controls]');
    assert.equal(await page.$('[data-mobile-landscape-entry]'),null);
    await page.$eval('[data-site-workspace-zoom-controls] button:nth-child(2)',e=>e.click());
    await waitScale(390/1440);
    await page.waitForSelector('dialog[open]');
    await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'75');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
    await waitScale(.75);
    await page.screenshot({path:path.join(output,'zoom-slider.png')});
    await page.focus('#website-zoom-slider');
    await page.keyboard.press('ArrowRight');
    await waitScale(.76);
    await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'200');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
    await waitScale(2);
    assert.equal(await page.$eval('#website-zoom-slider',e=>e.max),'200');
    assert.equal(await page.$eval('[aria-label="Zoom in"]',e=>e.disabled),true);
    const backdrop = await page.$eval('[data-website-backdrop]',e=>{
      const rect=e.getBoundingClientRect();
      return {outsideCanvas:!e.closest('[data-website-canvas]'),left:rect.left,top:rect.top,width:rect.width};
    });
    assert.deepEqual(backdrop,{outsideCanvas:true,left:0,top:0,width:390});
    console.log('PASS 200% limit and unscaled viewport backdrop');
    await page.$$eval('dialog button',els=>els.find(e=>e.textContent==='Fit to screen').click());
    await waitScale(390/1440);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('dialog'));
    await page.$eval('[aria-label="Zoom in"]',e=>e.click());
    await waitScale(.28);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await waitScale(390/1440);
    console.log('PASS slider, Fit to screen, Escape, and automatic reset on remount/back-forward restore; portrait bypass retained');
    // Change pointer type with the same viewport to cover media-query change handling.
    await setViewport({width:390,height:844,isMobile:false,hasTouch:false});
    await waitScale(1);
    await setViewport({width:960,height:600,deviceScaleFactor:1.5,isMobile:false,hasTouch:false});
    await waitScale(1);
    console.log('PASS desktop pointer change and browser magnification retain outer-window sizing');
    // Fresh phone entry with actual mobile viewport semantics and device-width metadata.
    await setViewport({width:390,height:844,deviceScaleFactor:3,isMobile:true,hasTouch:true});
    await newVisit();
    await page.waitForSelector(gate);
    console.log('PASS close does not persist as a deliberate portrait preference');
    await newVisit(true);
    await waitScale(390/1440);
    await page.waitForSelector('[data-mobile-landscape-entry]');
    assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),390);
    console.log('PASS fresh mobile entry uses phone layout viewport and shows rotation prompt');
    await page.tap('.portraitButton');
    await page.waitForSelector('[data-pinch-guide]');
    assert.equal(await page.$('[data-mobile-landscape-entry]'), null);
    assert.equal(await page.$eval('[data-website-canvas]', el => el.inert), false);
    assert.equal(await page.evaluate(() => document.fullscreenElement), null);
    const guideFits = await page.$eval('[data-pinch-guide]', el => {
      const rect = el.getBoundingClientRect();
      return getComputedStyle(el).pointerEvents === 'none' &&
        Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 2 &&
        Math.abs(rect.top + rect.height / 2 - innerHeight / 2) < 2 &&
        rect.width < innerWidth && rect.height < innerHeight &&
        el.querySelector('svg').getBoundingClientRect().width >= innerWidth * .65;
    });
    assert.ok(guideFits, 'Portrait guide should be large and centred in the phone viewport');
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('[data-pinch-guide]')).opacity) > .95);
    await capturePhone('portrait-guide.png');
    const portraitFit = 390 / 1440;
    await page.$eval('main', el => el.style.height = '8400px');
    await pinchAtCentre(50,60);
    await waitScale(portraitFit * 1.2);
    await page.waitForSelector(guide, {hidden:true,timeout:1000});
    assert.equal(await page.$(button),null,'Small adjustments do not need a floating action');
    await pinchAtCentre(60,105);
    await waitScale(portraitFit * 2.1);
    await page.waitForSelector(button);
    const panX = () => page.$eval('[data-website-viewport]', el => el.scrollLeft);
    assert.ok(Math.abs(await panX() - 390 * 1.1 / 2) < 5, 'Portrait pinch keeps its horizontal focus');
    // Direct CDP metrics differ from Puppeteer's default 800x600 viewport.
    const tapVisible = async selector => {
      const [x,y] = await page.$eval(selector, el => {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (!el.contains(document.elementFromPoint(x,y))) throw Error('Button is obscured');
        return [x - visualViewport.offsetLeft, y - visualViewport.offsetTop];
      });
      await page.touchscreen.tap(x,y);
    };
    const checkFitPosition = async () => {
      const visible = await page.$eval(button, el => {
        const rect = el.getBoundingClientRect();
        const {offsetLeft, offsetTop, width, height} = visualViewport;
        const right = offsetLeft + width - rect.right;
        const bottom = offsetTop + height - rect.bottom;
        const rotate = document.querySelector('[data-floating-rotate]').getBoundingClientRect();
        return rotate.left >= offsetLeft && rotate.right < rect.left && rotate.height >= 44 && !el.closest('[data-website-canvas]') && rect.height >= 44 &&
          rect.left >= offsetLeft && rect.top >= offsetTop &&
          right >= 0 && bottom >= 0 && right < 32 && bottom < 32;
      });
      assert.ok(visible, 'Fit to screen must stay in the lower right outside the zoomed content');
    };
    await page.evaluate(() => scrollTo({top:950,behavior:'instant'}));
    await waitPaint();
    const pageCentre = () => page.evaluate(() =>
      (visualViewport.pageTop + visualViewport.height / 2) / Number(document.querySelector('[data-website-canvas]').dataset.websiteScale));
    const beforeFit = await pageCentre();
    await checkFitPosition();
    await capturePhone('portrait-fit.png');
    await tapVisible(button);
    await waitScale(portraitFit);
    assert.ok(Math.abs(beforeFit - await pageCentre()) < 5, 'Fit keeps the same part of a long page visible');
    assert.equal(await page.$(button),null);
    assert.equal(await page.evaluate(()=>scrollX),0);
    assert.equal(await panX(),0);
    await newVisit();
    await waitScale(portraitFit);
    await page.waitForSelector('.portraitButton');
    await page.tap('.portraitButton');
    await dismissGuide();
    console.log('PASS portrait choice and successful pinch do not suppress next-session guidance');
    await page.$eval('.zoomValue',el=>el.click());
    await page.waitForSelector('dialog[open] .replayGuide');
    await capturePhone('phone-page-size.png');
    await tapVisible('.replayGuide');
    await page.waitForSelector(guide);
    assert.equal(await page.$('dialog[open]'),null);
    await page.touchscreen.tap(195,422);
    await expectNoEntry();
    await page.evaluate(()=>{window.fixtureRoot.unmount();window.mount()});
    await expectNoEntry();
    console.log('PASS replay through Page size does not restart onboarding');
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(844/1440);
    await newVisit(true);
    await page.waitForSelector(guide);
    await page.touchscreen.tap(422,195);
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await waitScale(portraitFit);
    await expectNoEntry();
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(844/1440);
    await expectNoEntry();
    console.log('PASS a landscape-first visit can turn either way without prompting');
    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.setAttribute('data-website-overlay', '');
      dialog.style.cssText = 'width:min(54rem,var(--website-dialog-reference-width));max-height:calc(var(--website-visible-height) - 2rem);overflow:auto';
      dialog.innerHTML = '<form method="dialog"><label>Machine hours <input inputmode="numeric"></label><div style="height:850px"></div><button>Continue</button></form>';
      document.querySelector('[data-website-canvas]').append(dialog);
      dialog.showModal();
    });
    const dialogBounds = () => page.$eval('dialog[open]', d => ({width:d.clientWidth, height:d.clientHeight}));
    const beforePinch = await dialogBounds();
    await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor:2});
    await page.waitForFunction(() => visualViewport.scale > 1.9);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const enlarged = await dialogBounds();
    assert.ok(Math.abs(enlarged.width-beforePinch.width)<=1 && Math.abs(enlarged.height-beforePinch.height)<=1,
      'Pinch zoom must magnify the dialog without recomposing its contents');
    await page.focus('dialog input');
    await page.keyboard.type('4000');
    // Model the shorter viewport a soft keyboard leaves in landscape.
    await setViewport({width:844,height:250,isMobile:true,hasTouch:true});
    await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor:2});
    await page.waitForFunction(height => document.querySelector('dialog[open]').clientHeight < height - 50, {}, beforePinch.height);
    assert.equal((await dialogBounds()).width, beforePinch.width);
    await page.$eval('dialog button', b => b.scrollIntoView({block:'nearest',behavior:'instant'}));
    await page.focus('dialog button');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log('PASS landscape dialog retains its dimensions at 200% pinch and its form remains operable');
    // Send real multi-touch input. Overriding pageScaleFactor alone bypasses
    // Chromium's decision to suppress native pinch inside fullscreen.
    await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor:1});
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await waitScale(portraitFit);
    await newVisit(true);
    await page.evaluate(() => {
      // The browser is really fullscreen. Emulate only the OS rotation.
      screen.orientation.lock = async () => {};
    });
    await page.waitForSelector('.rotateButton');
    await page.click('.rotateButton');
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    const fit = 844 / 1440;
    await waitScale(fit);
    await page.waitForSelector('[data-pinch-guide]');
    const styles = ['app/globals.css','app/modal-scrollbars.css','components/AimWizardModal.module.css'];
    await page.addStyleTag({content:styles.map(file=>fs.readFileSync(path.join(root,file),'utf8')).join('\n').replace(/@import [^;]+;/g,'')});
    await page.evaluate(({canvas,keys,dialogs}) => {
      const exports = {};
      new Function('exports',canvas)(exports);
      for (const source of [keys,dialogs]) new Function('exports','require',source)(exports,()=>exports);
      exports.installPhoneDialogs();
      exports.installMobileKeyboard();
      document.querySelector('main').style.height = '2400px';
      scrollTo({left:0,top:0,behavior:'instant'});
    }, {canvas, keys:compile('lib/mobile-keyboard.ts'), dialogs:compile('lib/phone-dialogs.ts')});
    await pinchAtCentre(60,105);
    await waitScale(fit*1.75);
    assert.equal(await page.$('[data-pinch-guide]'), null);
    await checkFitPosition();
    assert.equal(await page.$eval('.zoomValue', node => node.textContent), '103%');
    const centre = await page.evaluate(()=>[scrollX,scrollY,visualViewport.scale]);
    assert.ok(Math.abs(centre[0]-316.5)<4 && Math.abs(centre[1]-146.25)<4 && centre[2]===1, JSON.stringify(centre));
    async function dragLeft() {
      const finger = (type,x) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:180,id:1}]:[]});
      await finger('touchStart',460);
      for (const x of [438,420,399,377,362,343,340,340]) {
        await finger('touchMove',x);
        await new Promise(resolve=>setTimeout(resolve,60));
      }
      await finger('touchEnd');
      await waitPaint();
    }
    await dragLeft();
    assert.ok(await page.evaluate(()=>scrollX) > centre[0]+30,'Zoomed page pans with one finger');
    await pinchAtCentre(60,180);
    await waitScale(2);
    await pinchAtCentre(160,47);
    await waitScale(fit);
    assert.equal(await page.$eval('[data-zoom-preference]',e=>e.dataset.zoomPreference),'auto');
    console.log('PASS fullscreen pinch during the guide, focal point, percentage and zoom out to Auto');
    await page.evaluate(() => {
      const overlay = document.createElement('div');
      overlay.setAttribute('data-website-overlay','');
      overlay.setAttribute('data-page-scroll-lock','');
      overlay.className='overlay';
      overlay.innerHTML='<section role="dialog" class="dialog"><header class="header"><h2>Update asset</h2></header><div class="body"><section class="panel"><div style="height:480px"></div><label>Cost<input id="price" type="number" style="width:260px;height:48px;font-size:16px"></label><label>Description<textarea id="note" style="width:300px;height:70px"></textarea></label><div style="height:120px"></div></section></div><footer class="footer"><button>Next</button></footer></section>';
      overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});
      document.getElementById('aim4price-website-overlays').append(overlay);
    });
    await waitPaint();
    const width = () => page.$eval('.dialog',el=>el.getBoundingClientRect().width);
    const baseWidth=await width();
    const baseHeight=await page.$eval('.dialog',el=>el.getBoundingClientRect().height);
    await pinchAtCentre(60,105);
    await waitScale(fit*1.75);
    assert.ok(Math.abs(await width()-baseWidth*1.75)<4);
    const pan = await page.$eval('.overlay',el=>[el.scrollLeft,el.scrollWidth,el.clientWidth,window.scrollY]);
    assert.ok(pan[0]>0 && pan[1]>pan[2] && pan[3]===0, 'Modal has its own pan range '+JSON.stringify(pan));
    await dragLeft();
    const afterPan = await page.$eval('.overlay',el=>[el.scrollLeft,window.scrollX]);
    assert.ok(afterPan[0]>pan[0]+20 && afterPan[1]===0,'Pan from inside the form must move only the overlay');
    await checkFitPosition();
    await tapVisible(button);
    await waitScale(fit);
    assert.equal(await page.$(button),null);
    assert.ok(await page.$('.overlay .dialog'),'Fitting keeps the active modal open');
    const fieldSize = id => page.$eval(id, el => {
      const {width,height} = el.getBoundingClientRect();
      return [width,height,getComputedStyle(el).fontSize];
    });
    const beforeEditing = {price:await fieldSize('#price'),note:await fieldSize('#note')};
    await page.focus('#price');
    await page.keyboard.type('2500');
    await setViewport({width:844,height:160,isMobile:true,hasTouch:true});
    await page.waitForSelector('[data-keyboard-open]');
    await waitPaint();
    assert.ok(Math.abs(await width()-baseWidth)<2);
    assert.ok(Math.abs(await page.$eval('.dialog',el=>el.getBoundingClientRect().height)-baseHeight)<2);
    const checkField = async (id, initial) => {
      const info = await page.$eval(id, el=>{
        const r=el.getBoundingClientRect();
        return [r.top,r.bottom,el.matches(':focus')];
      });
      assert.ok(info[0]>=-1 && info[1]<=161 && info[2], id+JSON.stringify(info));
      assert.deepEqual(await fieldSize(id),initial, id+' must retain its size and font on focus');
    };
    await checkField('#price',beforeEditing.price);
    await page.focus('#note');
    await page.keyboard.type('New tyres');
    await waitPaint();
    await checkField('#note',beforeEditing.note);
    assert.equal(await page.$eval('#price', el=>el.value), '2500');
    assert.ok(await page.$('[data-keyboard-open]'));
    assert.equal(await page.$('[data-mobile-landscape-entry]'),null);
    await page.touchscreen.tap(5,5);
    await waitPaint();
    assert.equal(await page.$eval('#note', el=>el.value),'New tyres');
    assert.equal(await page.$('[data-keyboard-open]'),null);
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitPaint();
    assert.ok(Math.abs(await width()-baseWidth)<2);
    // Mimic Back after a child editor replaced the scrolled parent.
    await page.evaluate(() => {
      const body = document.querySelector('.dialog .body');
      body.scrollTop=170;
    });
    await waitPaint();
    const savedTop = await page.$eval('.dialog .body', el=>el.scrollTop);
    assert.ok(savedTop>100);
    await page.evaluate(() => {
      const parent = document.querySelector('.overlay');
      window.previousScreen=parent.cloneNode(true);
      const child=document.createElement('div');
      child.setAttribute('role','dialog');
      child.innerHTML='<h2>Choose a category</h2>';
      parent.replaceWith(child);
    });
    await waitPaint();
    await page.evaluate(()=>document.querySelector('[role="dialog"]').replaceWith(window.previousScreen));
    await waitPaint();
    assert.ok(Math.abs(await page.$eval('.dialog .body', el=>el.scrollTop)-savedTop)<2);
    console.log('PASS parent modal scroll position on Back');
    await page.evaluate(()=>document.querySelector('.overlay').remove());
    await page.evaluate(()=>document.exitFullscreen());
    await waitPaint();
    console.log('PASS independent modal pan, keyboard resize, focus, field values and backdrop protection');
    // Exercise both owner and restricted menus with their actual cards.
    const tankStyles = await page.addStyleTag({content:['app/maintenance/page.module.css', 'components/CaptureChoiceModal.module.css',
      'components/MaintenanceDialog.module.css', 'app/fuel/page.module.css', 'components/WholeRowGrid.module.css']
      .map(file=>fs.readFileSync(path.join(root,file),'utf8')).join('\n')
      .replaceAll(':global([data-website-canvas])','[data-website-canvas]')});
    await page.evaluate(({grid, tank, transition}) => {
      const row = {}, fuel = {}, flow = {};
      const styles = {default:new Proxy({},{get:(_,key)=>key})};
      const require = name => {
        if (name === 'react') return window.React;
        if (name.endsWith('.module.css')) return styles;
        if (name === 'react-dom') return window.ReactDOM;
        if (name.endsWith('/useAssetFlowTransition')) return flow;
        if (name.endsWith('/WholeRowGrid')) return row;
        return {};
      };
      new Function('exports','require',grid)(row,require);
      new Function('exports','require',transition)(flow,require);
      new Function('exports','require',tank)(fuel,require);
      const host = document.createElement('div');
      host.id = 'tank-probe';
      document.querySelector('[data-website-canvas]').append(host);
      window.tankRoot = ReactDOM.createRoot(host);
      window.renderTank = menu => window.tankRoot.render(React.createElement(fuel.ManageFuelStorageChoiceModal, {
        menu,
        storage:{id:'test',name:'Main Diesel Tank',currentLitres:7000,capacityLitres:8000},
        fuelTypeLabel:'Diesel', onClose:()=>window.tankRoot.unmount(),
        onManage:()=>{}, onAdjust:()=>{}, onMissingEntry:()=>{}, onReport:()=>{},
      }));
      window.renderTank({reading:()=>{},qr:()=>{},pin:()=>{},archive:()=>{}});
    },{transition:compile('components/asset-register/useAssetFlowTransition.tsx'), grid:compile('components/WholeRowGrid.tsx'), tank:compile('app/fuel/missing-fuel-entry-modal.tsx')});
    await page.waitForSelector('#manage-storage-choice-title',{timeout:4000});
    await page.evaluate(()=>document.fonts.ready);
    // The shared scheduling stylesheet can load last in production.
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await waitScale(390/1440);
    const checkOwnerGrid = async () => {
      await waitPaint();
      const layout = await page.$eval('#tank-probe .ownerTankGrid', grid => {
        const cards = Array.from(grid.children);
        const body = grid.parentElement;
        return [cards.length, new Set(cards.map(card=>card.offsetLeft)).size,
          new Set(cards.map(card=>card.offsetTop)).size, body.scrollHeight-body.clientHeight,
          body.scrollWidth-body.clientWidth];
      });
      assert.deepEqual(layout,[6,3,2,0,0],'Owner tank actions must fit three across in two rows without scrolling');
    };
    await checkOwnerGrid();
    const lateSharedStyles = await page.addStyleTag({content:fs.readFileSync(path.join(root,'app/maintenance/page.module.css'),'utf8')});
    await checkOwnerGrid();
    await lateSharedStyles.evaluate(el=>el.remove());
    await page.evaluate(()=>window.renderTank());
    await page.waitForSelector('#tank-probe .modalFooter button',{timeout:4000});
    await page.evaluate(()=>{delete window.renderTank;});
    const tankMetrics = () => page.$eval('#tank-probe [data-website-overlay]',overlay=>{
      const panel=overlay.firstElementChild;
      const scale=Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
      const grid=panel.querySelector('.maintenanceChoiceGrid');
      const cards=Array.from(grid.children);
      const logicalWidth = el => Math.round(el.getBoundingClientRect().width/scale);
      return {width:logicalWidth(panel),height:Math.round(panel.getBoundingClientRect().height/scale),
        columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        cards:cards.map(logicalWidth), clipped:cards.filter(el=>el.scrollWidth>el.clientWidth+1).length,
        backdrop:getComputedStyle(overlay).backgroundColor,pan:overlay.scrollWidth-overlay.clientWidth,
        x:overlay.scrollLeft,y:overlay.scrollTop};
    });
    for (const [width,height] of [[390,844],[844,390]]) {
      await setViewport({width,height,isMobile:true,hasTouch:true});
      await waitScale(width/1440);
      await waitPaint();
      const initial=await tankMetrics();
      await capturePhone('tank-fit-'+width+'.png');
      await pinchAtCentre(40,134);
      await waitScale(width/1440 * 3.35);
      const enlarged=await tankMetrics();
      assert.equal(initial.width,992);
      assert.equal(initial.backdrop,'rgba(6, 20, 17, 0.72)');
      assert.equal(enlarged.backdrop,initial.backdrop);
      assert.equal(enlarged.columns,2);
      assert.equal(enlarged.clipped,0);
      assert.ok(Math.abs(enlarged.height - initial.height)<32,'Tank tiles must not grow into tall columns');
      assert.ok(Math.abs(enlarged.width-initial.width)<3 && enlarged.pan>0, JSON.stringify(enlarged));
      assert.ok(enlarged.cards.every((size,i)=>Math.abs(size-initial.cards[i])<5));
      assert.ok(enlarged.x>0 && enlarged.x<enlarged.pan,'Zoom keeps the midpoint between the two columns');
      await capturePhone('tank-'+width+'.png');
      // Pan to both extremes, including the footer under the floating controls.
      for (const [edge, selector] of [['top','.closeButton'],['bottom','.modalFooter button']]) {
        await page.$eval('#tank-probe '+selector,(el,edge)=>{
          el.scrollIntoView({block:edge==='top'?'start':'end',inline:'end',behavior:'instant'});
        },edge);
        await waitPaint();
        const hit=await page.$eval('#tank-probe '+selector,el=>{
          const r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        });
        assert.ok(hit,edge+' action should be tappable at '+width);
      }
      await tapVisible(button);
      await waitScale(width/1440);
      await waitPaint();
      assert.equal((await tankMetrics()).pan,0);
    }
    await tapVisible('#tank-probe .modalFooter button');
    await page.waitForSelector('#manage-storage-choice-title',{hidden:true,timeout:2000});
    await page.$eval('#tank-probe',el=>el.remove());
    console.log('PASS Main Diesel Tank two-column layout, dark backdrop, panning, close and cancel at 335%');
    await tankStyles.evaluate(el=>el.remove());
    await waitPaint();
    // Exercise the real entry styles inside the same mounted website shell.
    // Normalise by the page scale so a second, component-specific zoom fails.
    await page.addStyleTag({content:fs.readFileSync(path.join(root,'components/AssetPaperworkFields.module.css'),'utf8')});
    const cases = [
      ['app/fuel/page.module.css', 'accountFuelModal', 992],
      ['app/my-invoices/page.module.css', 'accountCostModal', 928],
      ['app/maintenance/page.module.css', 'schedulingDialog', 832],
      ['components/AssetQrDialog.module.css', 'qrDialog', 800],
      ['app/budgets/page.module.css', 'manageDialog', 1056],
      ['components/DateInput.module.css', 'dateDialog', 832],
    ];
    for (const [sheet, name, logicalWidth] of cases) {
      const styles = await page.addStyleTag({content:fs.readFileSync(path.join(root,sheet),'utf8')
        .replaceAll('.dialog[role=', '.qrDialog[role=')
        .replaceAll(':global([data-website-canvas])','[data-website-canvas]')
        .replaceAll(':global([data-website-viewport])','[data-website-viewport]')});
      await page.evaluate(name => {
        if (name === 'dateDialog') {
          const calendar = document.createElement('dialog');
          calendar.className = name;
          calendar.id = 'entry-probe';
          calendar.innerHTML = '<section class="calendar">Calendar</section>';
          document.body.append(calendar);
          calendar.showModal();
          return;
        }
        const host = document.createElement('div');
        host.className = 'page';
        host.dataset.costMenu = '';
        host.id = 'entry-probe';
        host.innerHTML = '<div data-website-overlay data-fuel-recording class="accountFuelBackdrop" style="position:fixed;inset:0;display:grid;place-items:safe center;padding:24px"><section role="dialog" aria-modal="true"><div class="financeTiles"><button>One</button><button>Two</button></div></section></div>';
        host.querySelector('section').className = name === 'manageDialog' ? 'dialog manageDialog' : name;
        if (name === 'schedulingDialog') {
          host.innerHTML = '<div class="modalBackdrop maintenanceChoiceBackdrop" data-website-overlay role="dialog" aria-modal="true"><section class="formModal schedulingDialog simpleScheduleDialog">Add maintenance</section></div>';
        }
        document.getElementById('aim4price-website-overlays').append(host);
      }, name);
      for (const [width,height] of [[390,844],[844,390]]) {
        await setViewport({width,height,isMobile:true,hasTouch:true});
        const auto = width/1440;
        await waitScale(auto);
        const check = async factor => {
          await waitScale(auto * factor);
          await waitPaint();
          const rect = await page.$eval('#entry-probe .'+name+',#entry-probe.'+name, el => {
            const r = el.getBoundingClientRect();
            return [r.width, getComputedStyle(el).getPropertyValue('--website-visible-height')];
          });
          assert.ok(Math.abs(rect[0]/auto/factor - logicalWidth) < 3, JSON.stringify({sheet,width,factor,rect,logicalWidth}));
          assert.equal(rect[1].trim(), '900px');
          if (name === 'schedulingDialog' || name === 'dateDialog') {
            const shade = await page.$eval('#entry-probe', el=>el.matches('dialog')
              ? getComputedStyle(el,'::backdrop').backgroundColor
              : getComputedStyle(el.querySelector('[data-website-overlay]')).backgroundColor);
            assert.equal(shade,'rgba(6, 20, 17, 0.72)');
          }
          if (name === 'accountFuelModal') {
            const columns = await page.$eval('#entry-probe .financeTiles', el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
            assert.equal(columns, 2, 'Paperwork cards keep the desktop column count');
          }
        };
        await check(1);
        await pinchAtCentre(40,76);
        await check(1.9);
        if (name === 'dateDialog') {
          const hit = await page.$eval('#entry-probe [data-floating-rotate]', el => {
            const r = el.getBoundingClientRect();
            return {height:r.height, x:r.left, y:r.top, active:el.contains(document.elementFromPoint(r.left+20,r.top+20))};
          });
          assert.ok(hit.active && Math.abs(hit.height-44)<1,JSON.stringify(hit));
          const left = () => page.$eval('#entry-probe', el => el.getBoundingClientRect().left);
          const before = await left();
          const finger = (type,x) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x ? [{x,y:height/2,id:1}] : []});
          await finger('touchStart',width/2);
          for (const dx of [20,40,60]) await finger('touchMove',width/2-dx);
          await finger('touchEnd');
          await waitPaint();
          assert.ok(await left() < before - 10,'Pan to the far side of the enlarged calendar');
        }
        await pinchAtCentre(76,40);
        await check(1);
      }
      await page.$eval('#entry-probe', el => el.remove());
      await styles.evaluate(el => el.remove());
      console.log('PASS canonical portrait, landscape and manual pinch sizing',name);
    }
    // Account uses different card classes for its two wizards and storage.
    // Exercise the actual cascade, including the global magnified overlay rules.
    const accountCss = await page.addStyleTag({content:fs.readFileSync(path.join(root,'app/account/page.module.css'),'utf8')
      .replaceAll(':global(body[data-website-phone])','body[data-website-phone]')});
    for (const [classes, expected] of [
      ['businessDetailsModalCard polishedSettingsModal', 832],
      ['partnerDirectoryModalCard polishedSettingsModal', 832],
      ['billingModal storageModal', 560],
    ]) {
      await page.evaluate(classes => {
        const overlay = document.createElement('div');
        overlay.id = 'account-probe';
        overlay.className = 'modalBackdrop';
        overlay.dataset.websiteOverlay = '';
        const storage = classes.includes('storageModal');
        overlay.innerHTML = `<section role="dialog" aria-modal="true" class="modalCard accountScrollableModalCard ${classes}">
          <div class="${storage ? 'billingScrollBody' : 'accountWizardBody'}"><div style="height:1100px">Account</div></div>
          <div class="${storage ? 'modalActions' : 'wizardActions'}"><button>Done</button></div>
        </section>`;
        document.getElementById('aim4price-website-overlays').append(overlay);
      }, classes);
      for (const [width,height] of [[390,844],[844,390]]) {
        await setViewport({width,height,isMobile:true,hasTouch:true});
        const checkAccount = async factor => {
          const scale = width / 1440 * factor;
          await waitScale(scale);
          await waitPaint();
          const rect = await page.$eval('#account-probe section',el=>el.getBoundingClientRect().toJSON());
          assert.ok(Math.abs(rect.width / scale - expected) < 3, classes + ' width ' + rect.width);
          if (factor === 1) {
            assert.ok(rect.top >= 0 && rect.bottom <= height, classes + ' must fit vertically');
            assert.ok(await page.$eval('#account-probe section > div:first-child', body => {
              body.scrollTop = 100;
              return body.scrollTop > 0;
            }), classes + ' long content must scroll');
          }
        };
        await checkAccount(1);
        await pinchAtCentre(40,76);
        await checkAccount(1.9);
        await pinchAtCentre(76,40);
        await checkAccount(1);
      }
      await page.$eval('#account-probe',el=>el.remove());
    }
    await accountCss.evaluate(el=>el.remove());
    console.log('PASS Account widths and landscape fit before and after zoom');
    await setViewport({width:390,height:844,isMobile:false,hasTouch:true});
    await newVisit(true);
    const closePrompt = gate + ' [data-modal-close]';
    await page.waitForSelector(closePrompt);
    await page.click(closePrompt);
    await dismissGuide();
    await page.evaluate(()=>window.renderRoute('/asset-register'));
    await expectNoEntry();
    await page.evaluate(()=>{
      const now = Date.now;
      Date.now = () => now() + 601000;
      window.renderRoute('/asset-register/detail');
    });
    await expectNoEntry();
    await page.evaluate(()=>window.renderRoute('/my-invoices'));
    await expectNoEntry();
    await page.evaluate(()=>{
      const now = Date.now;
      Date.now = () => now() + 601000;
      const modal=document.createElement('dialog');
      document.body.append(modal);
      modal.showModal();
      window.renderRoute('/maintenance');
    });
    await expectNoEntry();
    console.log('PASS portrait reminders respect dismissal, section changes and active dialogs');
    await page.evaluate(()=>{
      document.querySelector('dialog[open]').remove();
      document.querySelector('main').style.height='10000px';
      window.renderRoute('/asset-register');
    });
    await waitPaint();
    await waitScale(portraitFit);
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await page.evaluate(()=>scrollTo({top:630,behavior:'instant'}));
    await waitPaint();
    const doubleTap = async (x,y) => {
      await page.touchscreen.tap(x,y);
      await page.touchscreen.tap(x,y);
      await waitPaint();
    };
    const top = await page.evaluate(()=>scrollY);
    await doubleTap(150,280);
    await waitScale(portraitFit * 2);
    assert.ok(Math.abs(await panX()-150)<5,'Double tap centres on the touched column');
    await doubleTap(150,280);
    await waitScale(portraitFit);
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-top)<4,'Double tap returns to the same line');
    await page.evaluate(()=>{
      const el=document.createElement('button');
      el.id='probe-button';
      el.style.cssText='position:fixed;left:300px;top:480px;width:400px;height:200px';
      el.onclick=()=>window.actionCount++;
      window.actionCount=0;
      document.querySelector('main').append(el);
    });
    await doubleTap(136,162);
    assert.equal(await page.evaluate(()=>window.actionCount),2);
    await waitScale(portraitFit);
    await page.$eval('#probe-button',el=>el.remove());
    console.log('PASS single-finger double taps keep the reading point and preserve button actions');
    await pinchAtCentre(40,64);
    await waitScale(portraitFit * 1.6);
    const original = [await panX(), await page.evaluate(()=>scrollY)];
    await page.evaluate(()=>{
      const editor=document.createElement('div');
      editor.id='editor';
      editor.dataset.websiteOverlay='';
      editor.innerHTML='<section role="dialog" aria-modal="true" style="width:900px;height:700px">Edit asset</section>';
      editor.style.cssText='position:fixed;inset:0;overflow:auto';
      document.getElementById('aim4price-website-overlays').append(editor);
    });
    await waitPaint();
    await pinchAtCentre(40,60);
    await waitScale(portraitFit * 2.4);
    await page.evaluate(()=>{
      window.scrollTo({top:0,behavior:'instant'});
      document.querySelector('[data-website-viewport]').scrollLeft=0;
      document.querySelector('#editor').remove();
    });
    await waitPaint();
    await waitScale(portraitFit * 1.6);
    assert.ok(Math.abs(original[0]-await panX())<3 && Math.abs(original[1]-await page.evaluate(()=>scrollY))<3, 'Return to the original zoom, column and row after editing');
    await page.evaluate(()=>window.renderRoute('/my-invoices'));
    await waitScale(portraitFit);
    await pinchAtCentre(40,80);
    await waitScale(portraitFit*2);
    await page.waitForSelector('[data-floating-fit] .controlPulse');
    await page.evaluate(() => { window.previousRing = document.querySelector('[data-floating-rotate] .controlPulse'); });
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(fit*2);
    await page.waitForFunction(() => window.previousRing && !window.previousRing.isConnected &&
      document.querySelector('[data-floating-rotate] .controlPulse') && !document.querySelector('[data-floating-fit] .controlPulse'));
    await page.evaluate(()=>window.renderRoute('/asset-register'));
    await waitScale(fit*1.6);
    await page.evaluate(()=>window.renderRoute('/my-invoices'));
    await waitScale(fit*2);
    await tapVisible(button);
    await waitScale(fit);
    console.log('PASS editor return position, relative zoom on rotation and independent workspace zoom');
    await page.waitForFunction(()=>document.querySelector('[data-floating-rotate]').getBoundingClientRect().width <= 46,{timeout:6500});
    await page.evaluate(()=>{
      const modal=document.createElement('dialog');
      modal.id='rotate-in-modal';
      modal.innerHTML='<input value="1250">';
      document.body.append(modal);
      modal.showModal();
      modal.querySelector('input').blur();
      screen.orientation.lock=async mode=>{window.modalTurn=mode};
    });
    await page.waitForSelector('#rotate-in-modal [data-floating-rotate]');
    await waitPaint();
    await tapVisible(shortcut);
    await page.waitForFunction(()=>window.modalTurn==='portrait',{timeout:3500});
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await waitScale(portraitFit);
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to landscape"]');
    assert.equal(await page.$eval('dialog[open] input',el=>el.value),'1250');
    await tapVisible(shortcut);
    await page.waitForFunction(()=>window.modalTurn==='landscape',{timeout:3500});
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(fit);
    assert.equal(await page.$eval('dialog[open] input',el=>el.value),'1250');
    await page.$eval('#rotate-in-modal',el=>el.close());
    await waitPaint();
    await page.$eval('.zoomValue',el=>el.click());
    await page.waitForSelector('[data-follow-phone]');
    await tapVisible('[data-follow-phone]');
    await page.waitForFunction(()=>!document.fullscreenElement && !document.querySelector('dialog[open]'));
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await page.waitForSelector('[data-floating-rotate][aria-label="Rotate to landscape"]');
    await expectNoEntry();
    console.log('PASS use phone rotation releases fullscreen and follows physical turns');
    console.log('PASS compact shortcut works in both directions inside a native dialog and preserves its input');
    // Exercise real guide and invitation timers. Only the browser install events are simulated.
    const inviteCard = '[data-phone-install]';
    await page.evaluate(()=>{
      window.installClicks = 0;
      window.prepareInstall = (outcome='accepted') => {
        const action = new Event('beforeinstallprompt', {cancelable:true});
        action.prompt = async () => { window.installClicks++; };
        action.userChoice = Promise.resolve({outcome});
        window.dispatchEvent(action);
      };
      localStorage.setItem('aim4price.website-canvas.v2.next-install',String(Date.now()+30*86400000));
      localStorage.setItem('aim4price.website-canvas.v2.pinch-guide','learned');
      localStorage.setItem('aim4price.website-landscape-entry.v1',String(Date.now()));
      window.prepareInstall('dismissed');
    });
    const noInvite = async () => {
      await new Promise(resolve=>setTimeout(resolve,5300));
      assert.equal(await page.$(inviteCard),null);
    };
    const expectInvite = async () => {
      assert.equal(await page.$(inviteCard),null,'No invitation on arrival');
      await page.waitForSelector(inviteCard,{timeout:7000});
    };
    const newSession = async portrait => {
      await newVisit();
      if (portrait) {
        await page.waitForSelector('.portraitButton');
        assert.equal(await page.$(inviteCard),null);
        await page.tap('.portraitButton');
      }
      await page.waitForSelector(guide,{timeout:3000});
      assert.equal(await page.$(inviteCard),null);
      await dismissGuide();
    };
    await newSession(true);
    await page.evaluate(()=>window.renderRoute('/asset-register'));
    await setViewport({width:844,height:390,isMobile:true,hasTouch:true});
    await waitScale(fit);
    await expectNoEntry();
    await page.evaluate(()=>{
      const modal=document.createElement('dialog');
      modal.innerHTML='<button>Editing</button>';
      document.body.append(modal);
      modal.showModal();
    });
    await noInvite();
    await page.$eval('dialog[open]',el=>{el.close();el.remove()});
    await page.waitForSelector(inviteCard,{timeout:2000});
    assert.equal(await page.evaluate(()=>window.installClicks),0);
    await page.touchscreen.tap(25,160);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await new Promise(resolve=>setTimeout(resolve,15500));
    assert.ok(await page.$(inviteCard),'No timeout, outside click, visibility or Escape dismissal');
    await page.evaluate(()=>{
      const modal=document.createElement('dialog');
      document.body.append(modal);
      modal.showModal();
    });
    await page.waitForSelector(inviteCard,{hidden:true,timeout:2000});
    await page.$eval('dialog[open]',el=>{el.close();el.remove()});
    await page.waitForSelector(inviteCard,{timeout:2000});
    console.log('PASS unanswered invitation survives outside interaction, old timeout and dialog interruption');
    await capturePhone('app-invite-landscape.png');
    await tapVisible(inviteCard+' button:first-child');
    await page.waitForSelector(inviteCard,{hidden:true,timeout:2000});
    assert.equal(await page.evaluate(()=>window.installClicks),0);
    await page.evaluate(()=>{window.fixtureRoot.unmount();window.mount()});
    await expectNoEntry();
    await noInvite();
    console.log('PASS session prompts stay separate, wait for editors and respect Not now through reload');
    await newVisit();
    await page.waitForSelector(guide);
    await page.waitForSelector(guide,{hidden:true,timeout:7000});
    const ended = await page.evaluate(()=>performance.now());
    await page.keyboard.press('Shift');
    await expectInvite();
    const elapsed = await page.evaluate(()=>performance.now()) - ended;
    assert.ok(elapsed >= 4600 && elapsed < 6800,'Five seconds after guide completion, got '+elapsed);
    console.log('PASS invitation follows the finished zoom guide by five seconds');
    await tapVisible(inviteCard+' button:last-child');
    await page.waitForSelector(inviteCard,{hidden:true,timeout:2000});
    assert.equal(await page.evaluate(()=>window.installClicks),1);
    assert.equal(await page.evaluate(()=>!!window.atAssetInstallPrompt),false);
    await noInvite();
    await setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await waitScale(portraitFit);
    await page.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:'iPhone Safari'}) && true);
    await newSession(true);
    await expectInvite();
    await capturePhone('app-invite-portrait.png');
    await tapVisible(inviteCard+' button:last-child');
    await page.waitForSelector(inviteCard+' [role="status"]',{timeout:2000});
    assert.match(await page.$eval(inviteCard,el=>el.textContent),/Add to Home Screen/);
    await tapVisible(inviteCard+' button');
    await page.evaluate(()=>{delete navigator.userAgent;window.prepareInstall();});
    await newSession(true);
    await expectInvite();
    await tapVisible(inviteCard+' button:last-child');
    await page.waitForSelector(inviteCard,{hidden:true,timeout:2000});
    assert.equal(await page.evaluate(()=>window.installClicks),2);
    await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
    await newSession(true);
    await page.evaluate(()=>window.prepareInstall());
    await noInvite();
    console.log('PASS same-day sessions after decline and instructions, single-use install and installed-device suppression');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
