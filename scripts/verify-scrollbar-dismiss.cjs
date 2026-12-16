/* Exercise the production scrollbar guard against document-level dismissal. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const puppeteer = require('puppeteer-core');
const chromiumModule = require('@sparticuz/chromium');
const chromium = chromiumModule.default || chromiumModule;

async function verifyMenuPulse(page) {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const cues = ts.transpileModule(read('lib/scroll-cues.ts'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}}).outputText;
  const grid = ts.transpileModule(read('components/WholeRowGrid.tsx'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX},
  }).outputText;
  await page.mouse.move(600,450);
  await page.setContent(`<style>${read('app/modal-scrollbars.css')}
    ${read('components/WholeRowGrid.module.css')}
    body { margin:0 } .menu { display:grid; gap:12px; width:360px; max-height:220px; overflow:auto }
    .body { max-height:220px; overflow:auto } .body .menu { max-height:none; overflow:visible }
    button { height:80px }
  </style><div id="root"></div>`);
  for (const name of ['react','react-dom']) {
    await page.addScriptTag({path:path.join(path.dirname(require.resolve(name+'/package.json')), 'umd', name+'.production.min.js')});
  }
  await page.evaluate(({source,grid,cues}) => {
    const guard = {};
    new Function('exports',source)(guard);
    guard.installScrollbarInteractionGuard();
    new Function('exports',cues)(guard);
    window.stopCues = guard.installScrollCues();
    const exports = {};
    const modules = {react:React,'react/jsx-runtime':{jsx:React.createElement},'./WholeRowGrid.module.css':{default:{menu:'menu'}}};
    new Function('exports','require',grid)(exports,name=>modules[name]);
    const root = ReactDOM.createRoot(document.getElementById('root'));
    let id=0;
    window.show = (count=5,hidden=false,nested=false) => {
      const menu = React.createElement(exports.default,null,...Array.from({length:count},(_,i)=>React.createElement('button',{key:i},i)));
      ReactDOM.flushSync(()=>root.render(
      React.createElement('div',{role:'dialog',key:++id,'data-hide-scrollbars':hidden||undefined},
        nested ? React.createElement('div',{className:'body'},menu) : menu
        )));
    };
    window.pulsing = () => document.querySelector('.menu').getAnimations().length;
  },{source,grid,cues});
  const show = async (...args) => {
    await page.evaluate(args=>window.show(...args),args);
    await page.waitForSelector('[data-scroll-cue]');
  };
  const settle = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
  const count = () => page.evaluate(()=>window.pulsing());
  await page.evaluate(()=>window.show(2));
  await settle();
  assert.equal(await count(),0,'No pulse when all rows fit');
  await show();
  const box = await page.$eval('.menu',el=>{
    const animation=el.getAnimations()[0];
    animation.pause();
    animation.currentTime=500;
    return [el.offsetWidth,el.clientWidth,animation.effect.getComputedTiming().endTime];
  });
  assert.equal(box[2],6000);
  const thumb = async () => {
    const {PNG} = require('pngjs');
    const image=PNG.sync.read(await page.screenshot());
    const offset=4*(30*image.width+box[0]-9);
    return image.data.subarray(offset,offset+4).toString("hex");
  };
  const peaks = ['dc2626','dc2626','ea730c','ea730c','159454','159454'];
  const sample = beat => page.$eval('.menu',(el,time)=>{
    const animation=el.getAnimations()[0];
    animation.pause();
    animation.currentTime=time;
    return getComputedStyle(el).boxShadow;
  },500+1000*beat);
  for (const [beat,colour] of peaks.entries()) {
    await sample(beat);
    assert.equal(await thumb(),colour+'ff','Native thumb beat '+beat);
  }
  await page.mouse.click(box[0]-9,30);
  assert.equal(await count(),0,'A native scrollbar click stops the pulse');
  await page.mouse.move(500,400);
  assert.equal(await thumb(),'648e7dff','Thumb returns to its normal colour');
  // The fuel wizard hides other tracks, but its saved-asset list must use the native thumb.
  await page.evaluate(() => {
    document.getElementById('root').setAttribute('data-fuel-recording', '');
    window.show(2);
    document.querySelector('.menu').setAttribute('data-asset-choice-list', 'true');
  });
  await settle();
  assert.equal(await count(),0,'A short fuel asset list needs no pulse');
  await page.$eval('.menu', el => el.insertAdjacentHTML('beforeend','<button>Another asset</button>'));
  await page.waitForSelector('[data-asset-choice-list][data-scroll-cue]');
  assert.equal(await page.$eval('.menu',el=>el.offsetWidth-el.clientWidth),18,'The fuel asset list has a visible scrollbar');
  await sample(0);
  assert.equal(await thumb(),'dc2626ff','The fuel picker pulses its thumb');
  await page.mouse.click(box[0]-9,30);
  assert.equal(await count(),0,'Interacting with the fuel list stops the pulse');
  await show();
  assert.equal(await page.$eval('.menu',el=>el.offsetWidth-el.clientWidth),0,'Other fuel controls retain hidden tracks');
  await page.evaluate(()=>document.getElementById('root').removeAttribute('data-fuel-recording'));
  await show(5,false,true);
  assert.equal(await page.$eval('.body',el=>el.getAnimations().length),1,'Pulse the parent when it scrolls');
  assert.equal(await count(),0);
  await show(6,true);
  for (const [beat,colour] of peaks.entries()) {
    const rgb = 'rgb('+[...Buffer.from(colour,'hex')].join(', ')+')';
    assert.ok((await sample(beat)).includes(rgb),'Hidden scrollbar beat '+beat);
  }
  for (const type of ['pointerdown','wheel','touchstart','scroll','keydown','click']) {
    await show(6,true);
    assert.equal(await count(),1);
    await page.$eval('.menu', (el,type)=>el.dispatchEvent(new Event(type)),type);
    assert.equal(await count(),0,type);
  }
  await show();
  await page.waitForFunction(()=>!window.pulsing(),{timeout:8500});
  await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
  assert.equal(await count(),0,'No replay on resize');
  // Areas outside menus, including a horizontal table and an initially empty list.
  await page.evaluate(()=>{
    document.body.style.height='2000px';
    document.body.insertAdjacentHTML('beforeend', `
      <style>.pane {width:260px;height:90px;overflow:auto}</style>
      <div class="pane" data-website-viewport><div style="height:300px"></div></div>
      <div class="pane" id="table"><div style="width:800px;height:32px"></div></div>
      <div class="pane" id="list"></div>
      <div class="pane" id="later" style="position:absolute;top:1200px"><div style="height:300px"></div></div>
    `);
  });
  const cued = () => page.$$eval('[data-scroll-cue]',nodes=>nodes.map(el=>el.id));
  await page.waitForSelector('#table[data-scroll-cue]');
  assert.deepEqual(await cued(),['table'],'Exclude document, viewport, offscreen and empty panes');
  await page.$eval('#table',el=>{el.scrollLeft=100;});
  await page.waitForFunction(()=>!document.querySelector('#table[data-scroll-cue]'));
  await page.$eval('#list',el=>{el.innerHTML='<div style="height:300px"></div>';});
  await page.waitForSelector('#list[data-scroll-cue]');
  assert.deepEqual(await cued(),['list'],'Overflow added after mount');
  await page.$eval('#list',el=>el.replaceChildren());
  await page.waitForFunction(()=>!document.querySelector('#list[data-scroll-cue]'));
  await page.$eval('#later',el=>el.scrollIntoView());
  await page.waitForSelector('#later[data-scroll-cue]');
  assert.deepEqual(await cued(),['later'],'Wait for the pane to enter the viewport');
  await page.evaluate(()=>scrollTo(0,0));
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
  await page.evaluate(()=>window.show());
  await settle();
  assert.equal(await count(),0,'Reduced motion');
  await page.evaluate(()=>window.stopCues());
}
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/scrollbar-interaction.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
(async () => {
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(),
    args: chromium.args.filter(arg => arg !== '--hide-scrollbars'),
    ignoreDefaultArgs: ['--hide-scrollbars'], headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 650 });
    for (const zoom of [1, 1.25]) {
      await page.setContent(`<!doctype html><style>
        ::-webkit-scrollbar{width:18px;height:18px}::-webkit-scrollbar-thumb{background:#648e7d}
        body{margin:0;height:1800px;width:1200px}#scroller{position:fixed;left:40px;top:40px;width:400px;height:350px;overflow:auto;border:2px solid black;zoom:${zoom}}
        #card{background:white;height:900px;padding:20px}button{padding:20px}
        </style><div id="scroller"><div id="card"><button id="close">Close</button></div></div>`);
      await page.evaluate(code => {
        const exports = {}; new Function('exports', code)(exports);
        window.cleanup = exports.installScrollbarInteractionGuard();
        window.cardClosed = false;
        document.addEventListener('pointerdown', event => {
          if (!document.querySelector('#card').contains(event.target)) window.cardClosed = true;
        });
        document.querySelector('#scroller').addEventListener('click', event => {
          if (event.target === event.currentTarget) window.cardClosed = true;
        });
        document.querySelector('#close').onclick = () => { window.cardClosed = true; };
      }, source);
      // Native scrollbar hit testing uses the compositor's painted geometry.
      // setContent/layout alone can finish before the first frame is presented.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const points = await page.evaluate(() => {
        const el = document.querySelector('#scroller'), r = el.getBoundingClientRect();
        return { viewportX: innerWidth - 5, viewportY: innerHeight - 5,
          nestedX: r.right - 8, nestedY: r.top + 80, nestedBottom: r.bottom - 30,
          gutter: el.offsetWidth - el.clientWidth };
      });
      assert(points.gutter > 4, 'fixture must have a real native scrollbar');
      // Hold each native track press until it scrolls, then release. A zero-delay
      // down/up can be coalesced before Chromium processes a native scrollbar.
      async function pressTrack(x, y, hasScrolled) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        try { await page.waitForFunction(hasScrolled, { timeout: 3000 }); }
        finally {
          await page.mouse.up();
          // Let Chromium deliver the native release before another press.
          await new Promise(resolve => setTimeout(resolve, 150));
        }
      }
      // Native track clicks must still scroll, and never dismiss the card.
      await pressTrack(points.viewportX, 500, () => scrollY > 0);
      assert.equal(await page.evaluate(() => window.cardClosed), false);
      await pressTrack(700, points.viewportY, () => scrollX > 0);
      assert.equal(await page.evaluate(() => window.cardClosed), false);
      await pressTrack(points.nestedX, points.nestedBottom, () => document.querySelector('#scroller').scrollTop > 0);
      assert.equal(await page.evaluate(() => window.cardClosed), false);
      await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; });
      await page.mouse.move(points.nestedX - 60, points.nestedY);
      await page.mouse.wheel({ deltaY: 200 });
      await page.waitForFunction(() => document.querySelector('#scroller').scrollTop > 0, { timeout: 3000 });
      // Release/click can land outside the scrollbar after dragging off the thumb.
      await page.evaluate(({ nestedX, nestedY }) => {
        const el = document.querySelector('#scroller');
        const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: nestedX, clientY: nestedY });
        el.dispatchEvent(down);
        if (down.defaultPrevented) throw Error('Native scrolling must not be cancelled');
        document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 700, clientY: 200 }));
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 700, clientY: 200 }));
      }, points);
      assert.equal(await page.evaluate(() => window.cardClosed), false);
      // A subsequent genuine outside click must still dismiss.
      await page.mouse.click(750, 200);
      assert.equal(await page.evaluate(() => window.cardClosed), true);
      await page.evaluate(() => { window.cardClosed = false; document.querySelector('#scroller').scrollTop = 0; });
      await page.click('#close');
      assert.equal(await page.evaluate(() => window.cardClosed), true);
      await page.evaluate(() => window.cleanup());
    }
    await verifyMenuPulse(page);
    console.log('PASS: menu pulse, viewport and nested scrollbar scrolling, zoom, drag release, outside dismissal and close button');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
