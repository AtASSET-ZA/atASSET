const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const load = require('./helpers/load-ts.cjs');

function render(file, props = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return { default: {} };
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id + '.ts'));
    return require(id);
  }, exports);
  return renderToStaticMarkup(React.createElement(exports.default, props));
}

const guide = render('app/home-feature-guides.tsx');
const schema = render('components/PublicPageSchema.tsx', { path: '/' });
const graph = JSON.parse(schema.match(/<script[^>]*>(.*)<\/script>/s)[1])['@graph'];
const application = graph.find(entry => entry['@type'] === 'SoftwareApplication');

test('the public HTML includes a readable summary and one link per real tour slide', () => {
  assert.match(readFileSync('app/page.tsx', 'utf8'), /<HomeFeatureGuides\s*\/>/);
  const groups = [...guide.matchAll(/<details\b[^>]*>(.*?)<\/details>/gs)];
  const roles = ['owner', 'dealer', 'insurance', 'licensing', 'finance', 'accounting'];
  assert.equal(groups.length, roles.length);
  for (const role of roles) {
    const file = 'app/home-' + role + '-tour.' + (role === 'owner' ? 'tsx' : 'ts');
    const slugs = [...readFileSync(file, 'utf8').matchAll(/slug: '([^']+)'/g)].map(match => match[1]);
    const group = groups.find(([, html]) => html.includes('href="/#' + role + '-'));
    assert.ok(group, role);
    const links = [...group[1].matchAll(/<a href="\/#([^"]+)">[^<]+<\/a><p>[^<]+<\/p>/g)];
    assert.deepEqual(links.map(match => match[1]), slugs);
  }
  assert.doesNotMatch(guide, /href="(?!\/#)|tourAsset=|\bHilux\b|\bR\d/);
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
