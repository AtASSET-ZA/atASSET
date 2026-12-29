const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, dependencies = {}) {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022},
  }).outputText;
  const exports = {};
  new Function('exports','require',output)(exports, name => dependencies[name] ?? require(name));
  return exports;
}
const nav = load('lib/workspace-navigation.ts', {
  './middleman-account':load('lib/middleman-account.ts'),
});

test('Manage highlights only the current disposed page, including within a selected register', () => {
  for (const query of ['', '?registerId=Farm%202']) {
    const links = ['/account', '/disposed-assets' + query, '/disposed-assets/documents' + query];
    for (const href of links) {
      const current = new URL(href, 'https://atasset.test');
      current.searchParams.set('filter', 'insurance');
      assert.deepEqual(links.filter(link => nav.isCurrentManagePage(link, current.pathname, current.searchParams)), [href]);
    }
  }
});

test('Manage distinguishes destinations that use the same path for different views', () => {
  const links = ['/fuel?view=slips', '/fuel?view=storage'];
  assert.deepEqual(links.filter(link => nav.isCurrentManagePage(link, '/fuel', new URLSearchParams('view=storage'))), [links[1]]);
});

test('each personal workspace has four ordered header links and role-specific cards', () => {
  for (const [role, second, third] of [
    ['owner', 'Asset Register', 'Workspace'],
    ['business', 'Shared Assets', 'Workspace'],
    ['middleman', 'Workspace', 'Marketplace'],
  ]) {
    assert.deepEqual(nav.workspaceHeader(role,'/business').map(item=>item.label), ['Home',second,third,'Value Asset']);
    const cards = nav.workspaceCards(role,false,'/leads');
    if (role !== 'middleman') {
      assert.deepEqual(cards.filter(card=>card.href.startsWith('/asset-register')).map(card=>[card.label,card.href]),
        [['Manage Asset Registers','/asset-registers']]);
    }
    assert.equal(cards.find(card=>card.key==='account').label, 'My Account');
    assert.equal(cards.find(card=>card.key==='marketplace').href,'/marketplace/browse');
    assert.ok(cards.some(card => card.href === '/asset-discovery' && !card.locked));
    assert.equal(new Set(cards.map(card=>card.href)).size,cards.length);
  }
  const owner = nav.workspaceCards('owner',false,'/leads');
  assert.deepEqual(owner.slice(-3).map(card=>card.href), ['/marketplace/browse','/asset-discovery','/account']);
  assert.equal(owner[0].href, '/asset-registers');
  assert.ok(owner.every(card => !['/annual-review','/asset-register'].includes(card.href)));
  assert.ok(owner.some(card=>card.href==='/fuel?view=slips'));
  assert.ok(owner.some(card=>card.href==='/budgets'));
});

test('Owner profiles always use the Owner workspace and have no received-assets entry', () => {
  for (const plan of ['free', 'desktop']) {
    const role = nav.workspaceRole('owner', 'farmer', plan);
    assert.equal(role, 'owner');
    const inbox = nav.receivedAssetsHref('owner', plan);
    const links = [...nav.workspaceHeader(role, inbox), ...nav.workspaceCards(role, plan === 'free', inbox)];
    assert.ok(links.every(item => item.href !== inbox && item.label !== 'Shared Assets'));
  }
});

test('both Business tiers keep the same inventory with their own inbox and personal tools', () => {
  const free = nav.workspaceCards('business',true,nav.receivedAssetsHref('business','free'));
  const paid = nav.workspaceCards('business',false,nav.receivedAssetsHref('dealer','desktop'));
  assert.equal(paid.length,13);
  assert.deepEqual(free.map(card=>card.key),paid.map(card=>card.key));
  assert.equal(free.find(card=>card.key==='shared').href,'/business');
  assert.equal(paid.find(card=>card.key==='shared').href,'/leads');
  assert.equal(free.find(card=>card.key==='parts').locked,false);
  assert.equal(paid.find(card=>card.key==='parts').label,'Parts & Stocklists');
  assert.ok(paid.every(card=>!card.locked));
  assert.ok(free.every(card=>!card.locked));
  for (const role of ['business','middleman']) {
    const links = nav.workspaceCards(role,false,'/leads').map(card=>card.href);
    assert.ok(links.includes('/ad-studio?mode=template') && links.includes('/ad-studio?mode=create'));
  }
});

const base = ['shared','value','registers','documents','account'];
const dealer = ['shared','value','registers','tracking','parts','businessCosts','documents','marketplace','discovery','showroom','advert','template','account'];
const expected = {
  'insurance-services': base, 'finance-services': base, contributor: base,
  'licensing-services': ['shared','documents','registers','value','account'],
  'accounting-services': ['shared','value','registers','businessCosts','documents','account'],
  'parts-supplier': ['shared','parts','registers','documents','marketplace','discovery','account'],
  'equipment-rental': ['shared','registers','value','tracking','businessCosts','documents','discovery','account'],
  'transport-logistics': ['shared','registers','tracking','businessCosts','documents','account'],
  'valuation-inspection': ['shared','value','documents','registers','account'],
  'fuel-supplier': ['shared','registers','businessCosts','documents','account'],
  'gps-telematics': ['shared','registers','tracking','documents','account'],
  'maintenance-services': ['shared','value','registers','tracking','parts','businessCosts','documents','account'],
  'machinery-dealer': dealer, 'motor-dealer': dealer,
  auctioneer: ['shared','value','registers','marketplace','discovery','showroom','template','advert','documents','account'],
};

test('signup offers nine business categories and existing businesses retain their workspace and inbox', () => {
  const services = load('lib/business-service-options.ts');
  const options = load('lib/account-type-options.ts', {
    './middleman-account':load('lib/middleman-account.ts'),
    './business-service-options':services,
    './retired-workspaces':load('lib/retired-workspaces.ts'),
  }).SIGNUP_ACCOUNT_SUBTYPE_OPTIONS.business;
  assert.deepEqual(options.map(o=>o.value), [
    'insurance-services','finance-services','licensing-services','accounting-services','maintenance-services',
    'machinery-dealer','motor-dealer','auctioneer','contributor',
  ]);
  for (const key of ['parts-supplier','equipment-rental','transport-logistics','valuation-inspection','fuel-supplier','gps-telematics']) {
    assert.ok(services.isBusinessService(key), key+' remains recognised for existing accounts');
  }
  for (const [subtype, keys] of Object.entries(expected)) {
    for (const [type, plan, inbox] of [['business','free','/business'],['dealer','free','/shared-enquiries'],['dealer','desktop','/leads']]) {
      const cards = nav.workspaceCards(nav.workspaceRole(type,subtype,plan), plan==='free', nav.receivedAssetsHref(type,plan),subtype);
      const hidden = cards.filter(c=>c.hiddenByDefault).map(c=>c.key);
      assert.deepEqual(nav.visibleWorkspaceCards(cards,hidden).map(c=>c.key), keys, subtype);
      assert.equal(cards[0].href,inbox);
      assert.deepEqual(cards.map(c=>c.key).sort(),[...dealer].sort());
      assert.deepEqual(nav.visibleWorkspaceCards(cards,[]),cards);
      assert.deepEqual(nav.visibleWorkspaceCards(cards,dealer),[]);
    }
  }
  for (const key of ['motor-dealer','machinery-dealer','auctioneer']) assert.equal(services.isBusinessService(key), false);
});

test('middleman remains separate even on free plans', () => {
  for (const plan of ['free','desktop']) {
    const role = nav.workspaceRole('dealer','equipment-middleman',plan);
    assert.equal(role,'middleman');
    const cards = nav.workspaceCards(role,plan==='free','/leads');
    assert.deepEqual(cards.map(c=>c.key),['marketplace','discovery','showroom','value','template','advert','account']);
    assert.ok(cards.every(c=>!c.hiddenByDefault));
  }
});

test('saved selections override defaults, including show all, until restored', () => {
  const storage = new Map();
  const original = global.window;
  global.window = {localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},dispatchEvent(){}};
  try {
    const {useWorkspaceVisibility} = load('lib/use-workspace-visibility.ts', {
      react:{useSyncExternalStore:(_,read)=>read()},
    });
    const state = (subtype='insurance-services') => useWorkspaceVisibility('u','business',nav.workspaceCards('business',true,'/business',subtype),subtype);
    const key = 'aim4price.workspace.hidden.u.business';
    assert.ok(state().hidden.includes('parts'));
    storage.set(key,JSON.stringify(['documents']));
    assert.deepEqual(state().hidden,['documents']);
    assert.ok(state('licensing-services').hidden.includes('parts'));
    assert.ok(!state('licensing-services').hidden.includes('marketplace'));
    assert.ok(!state('licensing-services').hidden.includes('registers'));
    storage.set(key,JSON.stringify({hidden:['registers','parts']}));
    assert.deepEqual(state().hidden,['parts']);
    storage.set(key,JSON.stringify({hidden:['register','registers']}));
    assert.deepEqual(state().hidden,['registers']);
    state().save(['registers']);
    assert.deepEqual(state().hidden,['registers']);
    state().save([]);
    assert.deepEqual(state().hidden,[]);
    state().restore();
    assert.ok(state().hidden.includes('parts'));
    assert.ok(state('licensing-services').hidden.includes('marketplace'));
    assert.equal(storage.has(key),false);
  } finally {global.window=original;}
});

test('disposed navigation survives Documents, Account, child pages and refresh without carrying page actions', () => {
  for (const selection of ['', 'registerId=Farm+%26+Co', 'scope=combined', 'scope=business']) {
    const params = new URLSearchParams(selection);
    params.set('assetId', 'selected');
    params.set('editUmbrella', 'group');
    const links = nav.disposedNavigation('/disposed-assets', params);
    const suffix = selection ? '?' + selection : '';
    assert.equal(links.assets, '/disposed-assets' + suffix);
    assert.equal(links.documents, '/disposed-assets/documents' + suffix);
    assert.equal(links.accountQuery, '?workspace=disposed' + (selection ? '&' + selection : ''));
    for (const path of [links.documents, '/account' + links.accountQuery, '/account/asset-transfers' + links.accountQuery]) {
      const url = new URL(path, 'https://atasset.test');
      assert.deepEqual(nav.disposedNavigation(url.pathname, url.searchParams), links);
    }
  }
});

test('normal account and unrelated pages stay in their own workspace', () => {
  assert.equal(nav.disposedNavigation('/account', new URLSearchParams('registerId=farm')), null);
  for (const path of ['/documents', '/accounting', '/asset-register']) {
    assert.equal(nav.disposedNavigation(path, new URLSearchParams('workspace=disposed')), null);
  }
});
