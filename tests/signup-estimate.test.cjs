const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const load = require('./helpers/load-ts.cjs');
const { readEstimate } = load('lib/subscription-estimate.ts');
const hosting = load('lib/hosting-pricing.ts');

const component = {};
const source = readFileSync('app/auth/signup-estimate.tsx', 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
});
new Function('require', 'exports', outputText)(name => {
  if (name.endsWith('.css')) return { default: {} };
  if (name === 'next/link') return { default: 'a' };
  if (name === '../../lib/hosting-pricing') return hosting;
  return require(name);
}, component);

function render(code, plan) {
  const estimate = readEstimate(code, plan?.key ?? 'free');
  return renderToStaticMarkup(component.default({ estimate, plan, trialDays: 21, expanded: false }));
}

test('signup uses the current subscription price and itemises optional services separately', () => {
  const key = 'business-standard-monthly';
  const code = key + '.assisted.2.host';
  const html = render(code, { key, interval: 'monthly', amountCents: 21500, description: 'Paid Business' });
  assert.match(html, /R215\/month/);
  assert.match(html, /R399\/month/);
  assert.match(html, /Subscription \+ admin.*R614\/month/);
  assert.match(html, /R24\.75\/client\/month/);
  assert.match(html, /R250\/hour/);
  assert.ok(html.includes('/pricing?resume=' + code));
  assert.match(html, /Arrange optional services separately/);
});

test('signup keeps the Owner annual plan or trial separate from monthly admin', () => {
  const key = 'owner-band-2-annual';
  const code = key + '.visit.2.none';
  const annual = render(code, { key, interval: 'annual', amountCents: 199900, description: 'Owner' });
  const trial = render(code);
  assert.match(annual, /R1 999\/year/);
  assert.match(trial, /21-day free trial.*R0/);
  assert.doesNotMatch(trial, /R1 999/);
  for (const html of [annual, trial]) {
    assert.match(html, /R399\/month/);
    assert.match(html, /R450\/hour/);
    assert.doesNotMatch(html, /Subscription \+ admin/);
  }
});
