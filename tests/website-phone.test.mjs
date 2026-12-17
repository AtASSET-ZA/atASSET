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

test('portrait reminders respect cooldowns and section boundaries', () => {
  const {shouldRemindRotation: remind, ROTATION_COOLDOWN_MS: cooldown} = exports;
  const now = 2000000;
  assert.equal(cooldown, 600000);
  assert.equal(remind('/', null, 0, now), true);
  assert.equal(remind('/', null, now - 1, now), false);
  assert.equal(remind('/', null, now - cooldown, now), true);
  for (const section of ['asset-register','asset-registers','my-invoices','dealer-costs','fuel','maintenance','tracking','leads','shared-enquiries','asset-share']) {
    const route = '/' + section;
    assert.equal(remind(route, '/', now - cooldown, now), true);
    assert.equal(remind(route, '/', now - cooldown + 1, now), false);
    assert.equal(remind(route + '/detail', route, 0, now), false);
  }
  assert.equal(remind('/account', '/maintenance', 0, now), false);
  assert.equal(remind('/maintenance-reminder', '/', 0, now), false);
});

test('phone reminders skip short tasks and include reporting workspaces', () => {
  const {shouldRemindRotation: remind, phoneWorkspace} = exports;
  for (const path of ['/auth', '/reset-password', '/drop-invoice', '/contact-us', '/leads/messages', '/asset-register/photos']) {
    assert.equal(exports.isQuietPhoneRoute(path), true);
    assert.equal(remind(path, null, 0, 1000), false);
    assert.equal(remind(path, '/workspace', 0, 1000), false);
  }
  for (const section of ['budgets','annual-review','valuations','parts']) {
    assert.equal(remind('/' + section, '/workspace', 0, 1000), true);
    assert.equal(phoneWorkspace('/' + section + '/details'), section);
  }
  assert.equal(phoneWorkspace('/auth'), null);
});

const promptSource = typescript.transpileModule(await read('lib/phone-prompts.ts'), {
  compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022 },
}).outputText;
function promptDevice(blocked = false) {
  const prompts = {};
  let now = 1800000000000;
  const storage = () => {
    const entries = new Map();
    return {getItem: key => {
      if (blocked) throw Error('Storage blocked');
      return entries.get(key) ?? null;
    },setItem:(key,value)=>entries.set(key,value), clear:()=>entries.clear()};
  };
  const device = storage();
  const session = storage();
  new Function('require','exports','localStorage','sessionStorage','Date',promptSource)(
    () => websiteCanvas,prompts,device,session,{now:()=>now},
  );
  return {...prompts, device, nextVisit(days) { session.clear(); now += days * 86400000; }};
}

test('new visitors learn zoom first, with spaced refreshers only on wide pages', () => {
  const p = promptDevice();
  p.notePhoneVisit();
  assert.equal(p.canInviteInstall(),false);
  assert.equal(p.allowZoomGuide('/'),true);
  assert.equal(p.allowZoomGuide('/asset-register'),false);
  p.nextVisit(.5);
  assert.equal(p.allowZoomGuide('/maintenance'),false);
  p.nextVisit(.5);
  assert.equal(p.allowZoomGuide('/'),false);
  assert.equal(p.allowZoomGuide('/asset-register'),true);
  assert.equal(p.canInviteInstall(),false);
  p.nextVisit(0);
  assert.equal(p.canInviteInstall(),false, 'A new tab keeps the quiet period');
  p.nextVisit(6);
  assert.equal(p.allowZoomGuide('/fuel'),false);
  p.nextVisit(1);
  assert.equal(p.allowZoomGuide('/my-invoices'),true);
  p.nextVisit(40);
  assert.equal(p.allowZoomGuide('/asset-register'),false);
  assert.equal(p.allowZoomGuide('/asset-register',true),true);
});

test('previous guide history migrates and successful zoom stops reminders, preserving replay', () => {
  const p = promptDevice();
  p.device.setItem(websiteCanvas.WEBSITE_PREFERENCE_KEY + '.pinch-guide','seen');
  assert.equal(p.allowZoomGuide('/'),false);
  assert.equal(p.allowZoomGuide('/asset-register'),true);
  p.noteZoomUsed();
  p.nextVisit(40);
  assert.equal(p.allowZoomGuide('/asset-register'),false);
  assert.equal(p.allowZoomGuide('/asset-register',true),true);
  p.nextVisit(40);
  assert.equal(p.allowZoomGuide('/asset-register'),false);
});

test('install invitations avoid sensitive pages and pause for 14 days or 30 after dismissal', () => {
  const p=promptDevice();
  for (const route of ['/auth','/install','/asset-share/abc','/asset-register/photos','/fuel-scan','/admin']) {
    assert.equal(p.isInstallPage(route),false);
  }
  assert.equal(p.isInstallPage('/workspace'),true);
  p.notePhoneVisit();
  p.nextVisit(1);
  assert.equal(p.canInviteInstall(),true);
  p.recordInstallInvite();
  p.nextVisit(0);
  assert.equal(p.allowZoomGuide('/asset-register'),false);
  p.nextVisit(13);
  assert.equal(p.canInviteInstall(),false);
  p.nextVisit(1);
  assert.equal(p.canInviteInstall(),true);
  p.recordInstallInvite(true);
  p.nextVisit(29);
  assert.equal(p.canInviteInstall(),false);
  p.nextVisit(1);
  assert.equal(p.canInviteInstall(),true);
  assert.equal(promptDevice(true).canInviteInstall(),false);
});
