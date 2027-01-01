import assert from 'node:assert/strict';
import test from 'node:test';
import { read, typescript, websiteCanvas } from './helpers/site-layout-audit.mjs';
const source = typescript.transpileModule(await read('lib/website-phone.ts'), {
  compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
new Function('require', 'exports', source)(() => websiteCanvas, exports);
const { phoneOrientation, shouldShowPhoneLandscapeEntry: show, listenToMediaQuery } = exports;
const phone = { width: 390, height: 844, screenWidth: 390, screenHeight: 844, touch: true };

test('orientation survives keyboards, zoom, desktop mode and delayed viewport rotation', () => {
  assert.equal(show(phone), true);
  for (const orientation of ['portrait-primary', 'portrait-secondary']) {
    assert.equal(show({ ...phone, width: 980, height: 400, orientation }), true);
  }
  for (const orientation of ['landscape-primary', 'landscape-secondary']) {
    assert.equal(show({ ...phone, orientation }), false);
  }
  for (const legacyAngle of [0, 180, -180]) assert.equal(show({ ...phone, height: 200, legacyAngle }), true);
  for (const legacyAngle of [90, -90, 270]) assert.equal(show({ ...phone, legacyAngle }), false);
  assert.equal(show({ ...phone, width: 844, height: 390 }), false);
});
test('desktop and tablet touchscreens are excluded; missing screen uses layout viewport', () => {
  assert.equal(show({ ...phone, touch: false }), false);
  assert.equal(show({ ...phone, screenWidth: 768, screenHeight: 1024 }), false);
  assert.equal(show({ ...phone, screenWidth: 1920, screenHeight: 1080 }), false);
  assert.equal(show({ ...phone, screenWidth: 0, screenHeight: 0 }), true);
  assert.equal(show({ ...phone, screenWidth: 0, screenHeight: 0, width: NaN }), false);
});
test('modern and legacy media query subscriptions clean up the exact listener', () => {
  for (const modern of [true, false]) {
    const calls = [];
    const callback = () => {};
    const query = modern ? {
      addEventListener: (...args) => calls.push(args), removeEventListener: (...args) => calls.push(args),
    } : { addListener: (...args) => calls.push(args), removeListener: (...args) => calls.push(args) };
    const stop = listenToMediaQuery(query, callback);
    stop();
    assert.deepEqual(calls, modern ? [['change', callback], ['change', callback]] : [[callback], [callback]]);
  }
  assert.doesNotThrow(() => listenToMediaQuery({}, () => {})());
});

test('only valid phone geometry counts as an initial landscape visit', () => {
  assert.equal(phoneOrientation({...phone, orientation:'landscape-primary'}), 'landscape');
  assert.equal(phoneOrientation({...phone, legacyAngle:-90}), 'landscape');
  assert.equal(phoneOrientation({...phone, width:844, height:390}), 'landscape');
  assert.equal(phoneOrientation({...phone, touch:false}), null);
  assert.equal(phoneOrientation({...phone, width:390, height:390}), null);
  assert.equal(phoneOrientation({...phone, width:0, height:0}), null);
  assert.equal(phoneOrientation({...phone, screenWidth:1024, screenHeight:768, orientation:'landscape-primary'}), null);
});

test('phone entry defers short tasks and recognises data workspaces', () => {
  for (const path of ['/auth', '/reset-password', '/drop-invoice', '/contact-us', '/leads/messages', '/asset-register/photos']) {
    assert.equal(exports.isQuietPhoneRoute(path), true);
  }
  for (const section of ['asset-register','asset-registers','my-invoices','dealer-costs','fuel','maintenance','tracking','leads','shared-enquiries','asset-share','budgets','annual-review','valuations','parts']) {
    assert.equal(exports.isQuietPhoneRoute('/' + section), false);
    assert.equal(exports.phoneWorkspace('/' + section + '/detail'), section);
  }
  assert.equal(exports.phoneWorkspace('/auth'), null);
  for (const hash of ['#login', '#forgot']) assert.equal(exports.isQuietPhoneRoute('/auth', hash), true);
  for (const route of ['/auth', '/business/join', '/pending-payment']) {
    assert.equal(exports.isQuietPhoneRoute(route, '#signup'), false);
    assert.equal(exports.isQuietPhoneRoute(route, ''), false);
  }
  assert.equal(exports.isQuietPhoneRoute('/reset-password', '#signup'), true);
  assert.equal(exports.isQuietPhoneRoute('/auth', '', '?switchAccount=1'), true);
  assert.equal(exports.isQuietPhoneRoute('/auth', '', '?reauth=ai'), true);
});

const promptSource = typescript.transpileModule(await read('lib/phone-prompts.ts'), {
  compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022 },
}).outputText;
function promptDevice(sessionStorage) {
  const prompts = {};
  new Function('require','exports','sessionStorage',promptSource)(() => websiteCanvas,prompts,sessionStorage);
  return prompts;
}

test('each prompt runs independently once per session and resets even on same-day visits', () => {
  const values = new Map();
  const session = {getItem: key => values.get(key), setItem: (key,value) => values.set(key,value)};
  const p = promptDevice(session);
  for (let visit = 0; visit < 5; visit++) {
    values.clear();
    for (const key of ['rotation','guide','install']) {
      assert.equal(p.hasShown(key),false);
      p.markShown(key);
      assert.equal(p.hasShown(key),true);
      assert.equal(promptDevice(session).hasShown(key),true,'Reload keeps the current session');
    }
  }
});

test('blocked session storage keeps independent markers in memory', () => {
  const p = promptDevice({getItem() {throw Error('blocked')}, setItem() {throw Error('blocked')}});
  for (const key of ['rotation','guide','install']) {
    assert.equal(p.hasShown(key),false);
    p.markShown(key);
    assert.equal(p.hasShown(key),true);
  }
});

test('install invitation includes home and workspaces but skips sensitive pages', () => {
  const p = promptDevice();
  for (const route of ['/auth','/install','/asset-share/abc','/asset-register/photos','/fuel-scan','/admin']) {
    assert.equal(p.isInstallPage(route),false);
  }
  for (const route of ['/','/workspace','/asset-register','/fuel']) assert.equal(p.isInstallPage(route),true);
});

test('the installation deadline survives navigation until an explicit decision', () => {
  const values = new Map();
  const session = {getItem: key => values.get(key), setItem: (key,value) => values.set(key,value)};
  const p = promptDevice(session);
  p.noteGuideEnded(10000);
  assert.equal(p.installDelay(10000),5000);
  assert.equal(promptDevice(session).installDelay(14999),1);
  assert.equal(p.installDelay(15000),0);
  assert.equal(p.installDelay(45000),0);
  assert.equal(p.hasShown('install'),false);
  p.markShown('install');
  assert.equal(promptDevice(session).hasShown('install'),true);
});
