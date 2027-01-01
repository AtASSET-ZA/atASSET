const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const load = require('./helpers/load-ts.cjs');

function render(file, props = {}, component = "default") {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return { default: {} };
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id + '.ts'));
    return require(id);
  }, exports);
  return renderToStaticMarkup(React.createElement(exports[component], props));
}

const { publicFeatures, featureHref } = load('lib/public-features.ts');
const guide = render('app/home-feature-guides.tsx');
const schema = render('components/PublicPageSchema.tsx', { path: '/' });
const graph = JSON.parse(schema.match(/<script[^>]*>(.*)<\/script>/s)[1])['@graph'];
const application = graph.find(entry => entry['@type'] === 'SoftwareApplication');

test('the public HTML includes a readable summary and one link per real tour slide', () => {
  assert.match(readFileSync('app/page.tsx', 'utf8'), /<HomeFeatureGuides\s*\/>/);
  assert.match(guide, /<details data-quick-guide="true">\s*<summary>Quick guide<\/summary>/);
  const groups = [...guide.matchAll(/<details(?![^>]*data-quick-guide)\b[^>]*>(.*?)<\/details>/gs)];
  const roles = ['owner', 'dealer', 'insurance', 'licensing', 'finance', 'accounting'];
  assert.equal(groups.length, roles.length);
  for (const role of roles) {
    const file = 'app/home-' + role + '-tour.' + (role === 'owner' ? 'tsx' : 'ts');
    const slugs = [...readFileSync(file, 'utf8').matchAll(/slug: '([^']+)'/g)].map(match => match[1]);
    const group = groups.find(([, html]) => html.includes('href="' + featureHref(slugs[0]) + '"'));
    assert.ok(group, role);
    const links = [...group[1].matchAll(/<a href="([^"]+)">[^<]+<\/a><p>[^<]+<\/p>/g)];
    assert.deepEqual(links.map(match => match[1]), slugs.map(featureHref));
  }
  assert.doesNotMatch(guide, /href="(?!\/(?:#|features\/))|tourAsset=|\bHilux\b|\bR\d/);
});

test('homepage structured data reflects the same audiences and features visitors see', () => {
  const page = graph.find(entry => entry['@type'] === 'WebPage');
  assert.equal(page.url, 'https://www.atasset.co.za/');
  assert.equal(page.mainEntity['@id'], application['@id']);
  assert.equal(page.description, application.description);
  assert.match(page.description, /digital asset register/);
  assert.equal(application.inLanguage, 'en-ZA');
  const labels = [...guide.matchAll(/<summary><strong>([^<]+)<\/strong>/g)].map(match => match[1]);
  assert.deepEqual(application.audience.map(entry => entry.audienceType), labels);
  const names = [...guide.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map(match => match[1]);
  assert.deepEqual(application.featureList, names);
  assert.equal(new Set(names).size, names.length);
  assert.doesNotMatch(render('components/PublicPageSchema.tsx', { path: '/about-us' }), /featureList/);
});

test('only the selected owner cards receive permanent URLs, sitemap entries and individual breadcrumbs', () => {
  const mapping = {
    'asset-register': 'owner-asset-register',
    'asset-values': 'owner-asset-values',
    'cost-management': 'owner-costs-budgets',
    'fuel-management': 'owner-fuel',
    maintenance: 'owner-maintenance',
    'asset-sharing': 'owner-asset-sharing',
    integrations: 'owner-integrations',
    ai: 'owner-artificial-intelligence',
  };
  const urls = load('app/sitemap.ts').default().map(entry => entry.url);
  const base = 'https://www.atasset.co.za';
  assert.equal(publicFeatures.length, 8);
  assert.equal(new Set(publicFeatures.map(f => f.title)).size, 8);
  assert.equal(new Set(publicFeatures.map(f => f.description)).size, 8);
  assert.equal(new Set(urls).size, urls.length);
  assert.deepEqual(urls.filter(url => url.startsWith(base + '/features/')).sort(),
    Object.keys(mapping).map(key => base + '/features/' + key).sort());
  assert.equal(featureHref('owner-paperwork'), '/#owner-paperwork');
  for (const feature of publicFeatures) {
    const url = base + feature.path;
    assert.equal(mapping[feature.path.split('/').pop()], feature.step);
    assert.equal(featureHref(feature.step), feature.path);
    assert.equal(guide.split('href="' + feature.path + '"').length, 2);
    const html = render('components/PublicPageSchema.tsx', { feature }, 'FeatureSchema');
    const [page] = JSON.parse(html.match(/<script[^>]*>(.*)<\/script>/s)[1])['@graph'];
    assert.equal(page.url, url);
    assert.equal(page.about['@id'], application['@id']);
    assert.equal(page.description, feature.description);
    assert.deepEqual(page.breadcrumb.itemListElement.map(item => item.item), [base + '/', url]);
  }
});

test('the homepage identifies the same eight cards and links the valuation guide to the calculator', () => {
  const page = graph.find(entry => entry['@type'] === 'WebPage');
  assert.deepEqual(page.hasPart.map(item => new URL(item.url).pathname), publicFeatures.map(item => item.path));
  for (const feature of publicFeatures) {
    const html = render('components/PublicPageSchema.tsx', { feature }, 'FeatureSchema');
    const [card, publisher, site] = JSON.parse(html.match(/<script[^>]*>(.*)<\/script>/s)[1])['@graph'];
    assert.equal(card.publisher['@id'], publisher['@id']);
    assert.equal(card.isPartOf['@id'], site['@id']);
    assert.ok(application.featureList.includes(card.about.featureList));
    if (feature.step === 'owner-asset-values') assert.equal(card.relatedLink, 'https://www.atasset.co.za/valuation');
  }
});

test('discovery accepts only known sources, public destinations and fixed milestones', () => {
  const { discoverySource, parseDiscovery } = load('lib/discovery.ts');
  assert.equal(discoverySource('https://www.perplexity.ai/search?q=private'), 'perplexity');
  assert.equal(discoverySource('', 'chatgpt.com'), 'chatgpt');
  assert.equal(discoverySource('https://chatgpt.com.example.org'), undefined);
  assert.equal(discoverySource('https://www.google.com'), 'google');
  const event = { source: 'claude', landing: '/features/fuel-management', metric: 'visit' };
  assert.deepEqual(parseDiscovery({ ...event, email: 'discard' }), event);
  for (const invalid of [{ landing: '/account' }, { landing: '/valuation?id=1' }, { source: 'other' }, { metric: 'paid' }]) {
    assert.equal(parseDiscovery({ ...event, ...invalid }), null);
  }
});
