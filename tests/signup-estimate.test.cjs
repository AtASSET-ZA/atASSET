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
  if (name === '../pricing/pricing-icon') return { default: 'svg' };
  if (name === '../../lib/hosting-pricing') return hosting;
  return require(name);
}, component);

function render(props) {
  return renderToStaticMarkup(component.default({ credits: 475, held: true, ...props }));
}

test('Free Business reflects the published credits and never shows billing or paid extras', () => {
  const html = render({ estimate: readEstimate('business-standard-monthly.assisted.2.host') });
  assert.match(html, /Free Business.*475 action credits per month.*R0 \/ month/);
  assert.doesNotMatch(html, /invoice|Optional services|Client hosting|Admin help|R250/);
});

test('Paid Business separates the subscription, optional admin, a hosting quote and setup', () => {
  const key = 'business-standard-monthly';
  const estimate = readEstimate(key + '.assisted.2.host-2');
  const html = render({ estimate, plan: { key, interval: 'monthly', amountCents: 21500 } });
  assert.match(html, /Paid Business.*R215 \/ month.*We’ll email your invoices/);
  assert.match(html, /approve these services separately/);
  assert.match(html, /R399 \/ month/);
  assert.doesNotMatch(html, /R614|Monthly total/);
  assert.match(html, /Client hosting · 26–100 assets.*Separate quote/);
  assert.match(html, /WhatsApp upload.*R250 \/ hour.*One-off setup/);
  assert.doesNotMatch(html, /No payment today|R24\.75/);
});

test('Yearly Business keeps admin monthly and drops stale estimates', () => {
  const key = 'business-standard-annual';
  const plan = { key, interval: 'annual', amountCents: 199900, dueDays: 7 };
  const html = render({ plan, estimate: readEstimate(key + '.custom.5.none'), held: false });
  assert.match(html, /R1 999 \/ year.*Optional services.*R899 \/ month/);
  assert.match(html, /Setup help.*Separate quote/);
  assert.match(html, /Payment is due within 7 days/);
  const different = render({ plan, estimate: readEstimate('business-standard-monthly.assisted.10.host-1') });
  assert.match(different, /What’s included/);
  assert.doesNotMatch(different, /Optional services|R250|Client hosting/);
});

test('unavailable or loading plans never masquerade as Free Business', () => {
  for (const html of [render({ error: 'Unavailable' }), render({ loading: true })]) {
    assert.doesNotMatch(html, /Free Business|Paid Business|R0/);
    assert.match(html, /Unavailable|Loading your package/);
  }
});
