const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');

const source = fs.readFileSync(path.join(__dirname, '../public/app-offline/keyboard-navigation.mjs'), 'utf8');
const script = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;

test('site keyboard navigation in a touch landscape viewport', async t => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: ['--no-sandbox'], headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">');
  await page.addScriptTag({ content: '{const exports = {}; ' + script + '; exports.installKeyboardNavigation(document);}' });
  const mount = html => page.evaluate(markup => {
    document.body.innerHTML = markup;
    window.actions = [];
    for (const form of document.forms) form.onsubmit = event => {
      event.preventDefault();
      window.actions.push(event.submitter?.id || form.id);
    };
  }, html);
  const enter = () => page.keyboard.press('Enter');
  const active = () => page.evaluate(() => document.activeElement.id);
  const hint = id => page.$eval('#' + id, input => input.enterKeyHint);
  const actions = () => page.evaluate(() => window.actions);

  await t.test('Next traverses visible fields, Go validates and submits once', async () => {
    await mount('<form><input id="email" type="email" required><input readonly><input disabled><input style="display:none"><input id="password" type="password" required><button id="login">Log in</button></form>');
    await page.tap('#email');
    assert.equal(await hint('email'), 'next');
    await enter();
    assert.equal(await active(), 'email');
    await page.type('#email', 'owner@example.org');
    await enter();
    assert.equal(await active(), 'password');
    assert.equal(await hint('password'), 'go');
    await enter();
    assert.deepEqual(await actions(), []);
    await page.type('#password', 'example');
    await enter();
    assert.deepEqual(await actions(), ['login']);
  });

  await t.test('an external wizard footer uses the latest input and honours a disabled action', async () => {
    await mount('<div role="dialog"><form id="asset"><input id="usage" inputmode="decimal"></form><button id="next" type="button" form="asset" data-keyboard-action disabled>Continue</button></div>');
    await page.focus('#usage');
    await enter();
    assert.deepEqual(await actions(), []);
    await page.evaluate(() => {
      const btn = document.querySelector('#next');
      document.querySelector('#usage').onblur = () => window.actions.push('committed');
      btn.disabled = false;
      btn.onclick = () => window.actions.push(document.querySelector('#usage').value);
    });
    await page.type('#usage', '4000');
    await enter();
    assert.deepEqual(await actions(), ['committed', '4000']);
  });

  await t.test('nested editors advance locally and support keyboards sending a line-break input event', async () => {
    await mount('<form><input id="outer"><div data-keyboard-flow><input id="part"><input id="brand"><button type="button" data-keyboard-action onclick="actions.push(1)">Add part</button></div><button id="save">Save service</button></form>');
    await page.focus('#part');
    await enter();
    assert.equal(await active(), 'brand');
    await page.$eval('#brand', el => el.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true, inputType: 'insertLineBreak',
    })));
    assert.deepEqual(await actions(), [1]);
  });

  await t.test('multiline notes, search and existing key handlers keep their behaviour', async () => {
    await mount('<form><input id="lookup" role="combobox"><textarea id="note"></textarea><button id="save">Save</button></form><form><input id="search" data-search-input><button id="find">Find</button><input aria-label="Optional map link"></form>');
    await page.$eval('#lookup', el => el.onkeydown = e => { e.preventDefault(); window.actions.push('choose'); });
    await page.focus('#lookup');
    await enter();
    await page.focus('#note');
    await page.keyboard.type('line one\nline two');
    assert.equal(await page.$eval('#note', el => el.value), 'line one\nline two');
    await page.focus('#search');
    await enter();
    assert.deepEqual(await actions(), ['choose', 'find']);
  });

  await t.test('newly opened dialogs respect explicit Go, composition, and repeated key events', async () => {
    await mount('<dialog open><form><input id="meter" enterkeyhint="go"><input id="optional"><button id="go">Continue</button></form></dialog>');
    await page.focus('#meter');
    await page.$eval('#meter', el => {
      for (const options of [{ isComposing: true }, { repeat: true }, { ctrlKey: true }]) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...options }));
      }
    });
    assert.deepEqual(await actions(), []);
    await enter();
    assert.deepEqual(await actions(), ['go']);
  });

  await t.test('password confirmation advances to the form submit in the shared website', async () => {
    await mount('<form><input id="password" type="password" enterkeyhint="next"><input id="confirm" type="password" enterkeyhint="go"><button id="save">Save</button></form>');
    await page.type('#password', 'fixture-password');
    await enter();
    assert.equal(await active(), 'confirm');
    await page.type('#confirm', 'fixture-password');
    await enter();
    assert.deepEqual(await actions(), ['save']);
  });

  await t.test('multiple competing actions and neighbouring editors are isolated', async () => {
    await mount('<section><input id="amount"><button onclick="actions.push(1)">Delete</button></section><section><input id="other"><button onclick="actions.push(2)">Continue</button></section><form><input id="ambiguous"><button id="approve">Approve</button><button id="reject">Reject</button></form>');
    await page.focus('#amount');
    await enter();
    await page.focus('#ambiguous');
    await enter();
    assert.deepEqual(await actions(), []);
  });
});

test('mobile fuel wizard keeps the active label and value above a simulated keyboard', async t => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: ['--no-sandbox'], headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true});
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
    <style>${['app/globals.css','app/modal-scrollbars.css','components/AimWizardModal.module.css','app/fuel/page.module.css'].map(read).join('\n')}</style>
    <div data-website-canvas data-website-scale="0.6" style="zoom:.6;width:1440px;--website-design-vw:14.4px;--website-dialog-reference-width:1392px">
      <div data-website-overlay data-page-scroll-lock data-fuel-recording class="overlay fuelSlipFlowBackdrop accountFuelBackdrop">
        <form class="dialog formModal accountFuelModal manualFuelSlipModal" role="dialog">
          <div class="header modalHeader"><h2>Review fuel slip</h2></div>
          <div class="body formModalScrollBody"><section class="panel fuelSlipWizardPanel">
            <h3>What were the fuel levels before and after filling?</h3>
            <label>Fuel level before filling (%)<span class="pastInput"><input id="before" inputmode="numeric"></span></label>
            <label>Fuel level after filling (%)<span class="pastInput"><input id="after" inputmode="numeric"></span></label>
          </section></div>
          <div class="footer modalFooter"><button type="button">Next</button></div>
        </form>
      </div>
    </div>`);
  const compile = name => ts.transpileModule(read(name), {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  await page.addScriptTag({content: `{
    const exports = {};
    ${compile('lib/website-canvas.ts')}
    const require = () => exports;
    ${compile('lib/mobile-keyboard.ts')}
    exports.installMobileKeyboard();
  }`});
  const resize = (height, top) => page.evaluate(async (h, y) => {
    Object.defineProperties(visualViewport, {height: {configurable:true, value:h}, offsetTop: {configurable:true, value:y}});
    document.querySelector('[data-website-canvas]').style.setProperty('--website-visible-height', h / .6 + 'px');
    visualViewport.dispatchEvent(new Event('resize'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, height, top);
  await page.focus('#before');
  await resize(145, 0);
  for (const id of ['before','after']) {
    if (id === 'before') await resize(145, 35);
    // Move to the next field without a browser scroll or another viewport resize.
    await page.$eval('#' + id, el => el.focus({preventScroll:true}));
    await page.keyboard.type('50');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    const result = await page.$eval('#' + id, input => {
      const r = input.closest('label').getBoundingClientRect();
      const form = input.form.getBoundingClientRect();
      return {top:r.top, bottom:r.bottom, formTop:form.top, formBottom:form.bottom, value:input.value};
    });
    assert.equal(result.value, '50');
    assert.ok(result.top >= Math.max(35, result.formTop) && result.bottom <= Math.min(180, result.formBottom), JSON.stringify(result));
  }
  await resize(390, 0);
  assert.equal(await page.$('[data-keyboard-open]'), null);
  assert.equal(await page.$eval('#before', el => el.value), '50');
  await resize(140, 0);
  assert.ok(await page.$('[data-keyboard-open]'));
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  assert.equal(await page.$('[data-keyboard-open]'), null);
});

test('a short inline label keeps the original field visible above the keyboard', async t => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: chromium.args, headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({width:800,height:360,isMobile:true,hasTouch:true,isLandscape:true});
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  const css = ['app/globals.css','app/modal-scrollbars.css','app/dealer/dealer.module.css'].map(read).join('\n');
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
    <style>${css}</style>
    <div role="dialog" class="editListingOverlay">
      <button data-download-shade onclick="this.parentElement.remove()" style="position:absolute;inset:0"></button>
      <section class="editListingModal" style="position:relative">
        <h2>Update asset</h2>
        <div style="overflow-y:auto;min-height:0">
          <div style="height:450px"></div>
          <label>Amount<input id="value" inputmode="decimal" style="width:220px;height:46px;font-size:15px"></label>
          <div style="height:160px"></div>
        </div>
        <button>Next</button>
      </section>
    </div>`);
  const modules = ['lib/website-canvas.ts','lib/mobile-keyboard.ts','lib/phone-dialogs.ts'].map(file =>
    ts.transpileModule(read(file), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
  await page.evaluate(sources => {
    const api = {};
    for (const source of sources) new Function('exports','require',source)(api,()=>api);
    api.installMobileKeyboard();
    api.installPhoneDialogs();
  }, modules);
  await page.focus('#value');
  await page.keyboard.type('204.5');
  await page.evaluate(() => {
    Object.defineProperty(visualViewport,'height',{value:147,configurable:true});
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await page.waitForSelector('[data-keyboard-open]');
  const field = await page.$eval('#value', input => {
    const r=input.getBoundingClientRect();
    return {top:r.top,bottom:r.bottom,size:parseFloat(getComputedStyle(input).fontSize)};
  });
  assert.ok(field.top>=0 && field.bottom<=147 && field.size===15, JSON.stringify(field));
  await page.touchscreen.tap(4,4);
  assert.equal(await page.$eval('#value', el=>el.value),'204.5');
  await page.waitForSelector('[data-keyboard-open]', {hidden:true});
  await page.touchscreen.tap(4,4);
  await page.waitForSelector('[role=dialog]', {hidden:true,timeout:2000});
});

test('storage QR PIN stays visible outside the scaled page as the keyboard and content move', async t => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: ['--no-sandbox'], headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({width: 800, height: 370, isMobile: true, hasTouch: true, isLandscape: true});
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
    <style>${read('app/globals.css')} ${read('components/TankScanPanel.module.css')}</style>
    <div data-website-canvas data-website-scale=".55" style="zoom:.55"></div>
    <div class="overlay" data-tank-access data-website-overlay role="dialog">
      <section class="panel"><header style="height:100px">Enter fuel PIN</header>
        <input id="tank-pin" type="password" inputmode="numeric"><footer style="height:100px"></footer>
      </section>
    </div>`);
  const compile = name => ts.transpileModule(read(name), {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  await page.addScriptTag({content: `{
    const exports = {};
    ${compile('lib/website-canvas.ts')}
    const require = () => exports;
    ${compile('lib/mobile-keyboard.ts')}
    exports.installMobileKeyboard();
  }`});
  await page.focus('#tank-pin');
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {height: {configurable:true, value:130}, offsetTop: {configurable:true, value:25}});
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await page.waitForSelector('[data-keyboard-open]');
  assert.equal(await page.$eval('.overlay', el => el.getBoundingClientRect().height), 130);
  await page.$eval('header', el => { el.style.height = '240px'; });
  await page.keyboard.type('42');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  const pin = await page.$eval('#tank-pin', input => {
    const {top, bottom} = input.getBoundingClientRect();
    return {top, bottom, value: input.value};
  });
  assert.equal(pin.value, '42');
  assert.ok(pin.top >= 25 && pin.bottom <= 155, JSON.stringify(pin));
});
