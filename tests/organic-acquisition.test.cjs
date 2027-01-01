const test = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');

test('search acquisition excludes lookalikes, ad clicks, and private landing URLs', () => {
  const { discoverySource, parseDiscovery } = load('lib/discovery.ts');
  assert.equal(discoverySource('https://www.google.co.za/search?q=tractor'), 'google');
  assert.equal(discoverySource('https://google.com.other.test'), undefined);
  for (const params of ['gclid=private','utm_medium=cpc','wbraid=private']) {
    assert.equal(discoverySource('https://google.com', null, new URLSearchParams(params)), undefined);
  }
  const visit = { source: 'google', landing: '/marketplace/browse', metric: 'visit' };
  assert.deepEqual(parseDiscovery({...visit, rawUrl:'discard'}), visit);
  assert.equal(parseDiscovery({...visit, landing: '/marketplace/browse?listing=123'}), null);
});

test('sitemap only returns eligible public adverts, and rechecks publication on each request', async () => {
  const item = { id:'a&b', title:'2018 Tractor', publishedBy:'asset-register', askingPriceExVat:100 };
  let inventory = [item, {...item,id:'seed',publishedBy:'seed'}, {...item,id:'demo',title:'TEST QA'},
    {...item,id:'missing-price',askingPriceExVat:0}];
  const { GET } = load('app/marketplace-sitemap.xml/route.ts', {
    '../../lib/marketplace-db': { listPublishedMarketplaceAssetListings: async args => {
      assert.deepEqual(args,{viewerUserId:null,exposeContact:false});
      return inventory;
    } },
  });
  const response = await GET();
  assert.equal(response.headers.get('cache-control'),'no-store');
  const xml = await response.text();
  assert.equal(xml.match(/<loc>/g).length,1);
  assert.match(xml,/browse\?listing=a%26b<\/loc>/);
  inventory = [];
  assert.doesNotMatch(await (await GET()).text(),/<loc>/);
});

test('signups are idempotent, requests are distinct from payments and deletion unlinks accounts', async t => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec(`
    create table "user"(id text primary key);
    insert into "user" values ('one'),('two');
    create table aim4price_billing_invoices(user_id text,status text,paid_cents int);
    insert into aim4price_billing_invoices values ('one','void',500),('two','issued',0);
  `);
  const { recordSignupSource, acquisitionReport } = load('lib/discovery-report.ts',{'./db':{getDb:()=>db}});
  const source = { source:'google', landing:'/features/asset-register' };
  await recordSignupSource('one', source, true);
  await recordSignupSource('one', source, true);
  await recordSignupSource('two', source, false);
  await recordSignupSource('two', {...source,landing:'/private'}, true);
  assert.deepEqual(await acquisitionReport(30),[{...source,visits:0,starts:0,results:0,registrations:2,requests:1,paying:0}]);
  await db.exec("insert into aim4price_billing_invoices values ('one','issued',20),('one','issued',30)");
  assert.equal((await acquisitionReport(30))[0].paying,1);
  await db.exec("delete from \"user\" where id='one'");
  assert.equal((await acquisitionReport(30))[0].paying,0);
  assert.equal((await acquisitionReport(30))[0].registrations,2);
});

test('search titles omit placeholders and standalone usage like the public advert heading', () => {
  const { listingDisplayTitle } = load('lib/marketplace-share.ts', {
    './marketplace-db': {}, './marketplace': { seedMarketplaceListings: [] }, './tractor-logic': {},
  });
  for (const title of ['Scoop · Year not set · 60%', 'Year Unknown Scoop', 'Scoop · Usage not set']) {
    assert.equal(listingDisplayTitle({title}), 'Scoop');
  }
  assert.equal(listingDisplayTitle({title: '2015 Tractor · 4WD · Good'}), '2015 Tractor · 4WD');
});
