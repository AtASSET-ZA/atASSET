const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const load = require('./helpers/load-ts.cjs');
const money = load('lib/grouped-currency.ts');

test('whole amounts and cents survive common Rand formats and reopening the editor', () => {
  for (const text of ['R 115,000.55', 'R 115 000.55', 'R 115 000,55', 'ZAR\u00a0115\u202f000,55', '115.000,55', '115000.55']) {
    assert.equal(money.normalizeCurrencyInput(text), '115000.55', text);
    assert.equal(money.formatCurrencyInput(text), '115 000.55');
    assert.equal(money.parseCurrencyInput(money.formatCurrencyInput(text)), 115000.55);
  }
  assert.equal(money.normalizeCurrencyInput('R 115,000'), '115000');
  assert.equal(money.normalizeCurrencyInput('1,234,567.80'), '1234567.80');
  assert.equal(money.normalizeCurrencyInput('115,00'), '115.00');
  assert.equal(money.normalizeCurrencyInput('0,00'), '0.00');
  assert.equal(money.parseCurrencyInput('0'), 0);
});

test('currency editing allows unfinished decimals but never truncates extra digits or joins multiple values', () => {
  assert.equal(money.normalizeCurrencyInput(''), '');
  assert.equal(money.formatCurrencyInput(','), '0.');
  assert.equal(money.formatCurrencyInput('12,'), '12.');
  assert.equal(money.formatCurrencyInput('12.0'), '12.0');
  for (const text of ['12.345', '0,005', '100.3333', '1,23.45', 'R 12 34', '12..3', '1,23,456', '-250', '2e5', '2\n300', '100\t200']) {
    assert.equal(money.normalizeCurrencyInput(text), null, text);
    assert.equal(money.parseCurrencyInput(text), null, text);
  }
});

test('a paste replaces the selection, rejects invalid or clipped amounts and leaves the last valid value intact', () => {
  const component = {};
  const code = ts.transpileModule(fs.readFileSync('components/GroupedCurrencyInput.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('exports','require',code)(component, name => name === 'react/jsx-runtime' ? {jsx: (_, props) => props} : money);
  const changes = [];
  const input = {
    value:'1 000', selectionStart:0, selectionEnd:5, maxLength:19, error:'',
    setCustomValidity(message) { this.error = message; }, reportValidity() { return !this.error; }
  };
  const props = component.default({value:'1000', onValueChange: value => changes.push(value)});
  const paste = text => {
    const event = {currentTarget:input, clipboardData:{getData: () => text}, preventDefault() {this.defaultPrevented = true;}};
    props.onPaste(event);
    assert.equal(event.defaultPrevented, true);
  };
  paste('R 115,000.55');
  assert.deepEqual(changes, ['115000.55']);
  for (const text of ['1,12,345', '12\n34', '12345678901234567890.99', '0.009', '']) {
    paste(text);
    assert.ok(input.error);
    assert.equal(changes.length, 1);
  }
  input.selectionStart = 2;
  paste('250');
  assert.equal(input.error, '');
  assert.equal(changes.at(-1), '1250');
  input.value = '1 2500';
  props.onChange({currentTarget:input});
  assert.equal(changes.at(-1), '12500');
});
