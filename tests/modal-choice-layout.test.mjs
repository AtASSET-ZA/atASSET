import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const costClient = read('app/my-invoices/my-invoices-client.tsx');
const costStyles = read('components/CaptureChoiceModal.module.css');
const fuelClient = read('app/fuel/fuel-client.tsx');
const fuelStyles = read('app/fuel/page.module.css');

function ruleBody(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `Expected a CSS rule for ${selector}`);
  return match[1];
}

test('owner cost choices have three equal columns and stack on narrow screens', () => {
  assert.match(costClient, /<CaptureChoiceModal\s+kind="cost"/);
  assert.match(ruleBody(costStyles, '.captureDialog[data-three-choices] .cards.cards'), /repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(costStyles, /@media \(max-width: 900px\)[\s\S]*grid-template-columns: 1fr/);
});

test('Fuel slip menu retains vertical rows while Add fuel slip uses shared cards', () => {
  assert.match(fuelClient, /<CaptureChoiceModal\s+kind="slip"/);
  assert.match(fuelClient, /styles\.fuelSlipMenuModal/);
  assert.match(
    ruleBody(fuelStyles, '.fuelSlipFlowBackdrop .fuelSlipChoiceModal .sourceChoiceGrid'),
    /grid-template-columns:\s*minmax\(0,\s*1fr\)/,
  );
});
