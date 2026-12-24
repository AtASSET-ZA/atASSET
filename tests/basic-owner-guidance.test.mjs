import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerGuidance, marketDifference, wearNotes, restoredSource } from '../lib/basic-owner-guidance.ts';
import { BASIC_USAGE_FAMILIES } from '../lib/basic-usage-profiles.ts';
import { getBasicConditionTemplate } from '../lib/basic-estimate.ts';

test('Every Basic family has three levels and five condition prompts', () => {
  for (const [sector, familyKey, familyLabel] of BASIC_USAGE_FAMILIES) {
    const template = getBasicConditionTemplate({familyKey, familyLabel});
    const { levels, questions } = ownerGuidance(familyKey, sector, familyLabel, template.mechanical === 'Structure / chassis');
    assert.equal(new Set(Object.values(levels)).size, 3);
    assert.equal(questions.length, 5);
    assert.ok(questions.every(q => q.length && !q.includes('undefined')));
  }
  assert.equal(Object.keys(wearNotes).length, 5);
});

test('Tractors, mounted equipment, vehicles and lifting equipment get distinct advice', () => {
  const tractor = ownerGuidance('small_field_tractor', 'agricultural', 'Tractor', false);
  assert.match(tractor.levels.premium, /Powershift/);
  assert.match(tractor.questions[2], /clutch/);
  assert.doesNotMatch(ownerGuidance('mounted_tractor_grader', 'agricultural', 'Grader', true).questions[0], /PTO/);
  assert.match(ownerGuidance('electric_counterbalance_forklift', 'industrial', 'Forklift', false).questions[2], /forks/);
  assert.match(ownerGuidance('mini_excavator', 'construction', 'Excavator', false).questions[2], /tracks/);
  assert.match(ownerGuidance('double_cab_bakkie', 'motor', 'Bakkie', false).levels.premium, /trim/);
});

test('Restoring a price never assigns a quotation or suggestion to unlabelled amounts', () => {
  for (const source of ['dealer', 'owner', 'suggested']) assert.equal(restoredSource(source), source);
  for (const value of [undefined, null, 'constructor', 'invalid']) assert.equal(restoredSource(value), 'existing');
});

test('Selling plan compares against Ideal Value in either direction and VAT basis', () => {
  assert.deepEqual(marketDifference(757620, 720000), {amount:37620, percent:'4.97', direction:'below'});
  assert.deepEqual(marketDifference(757620 * 1.15, 720000 * 1.15), {amount:43263, percent:'4.97', direction:'below'});
  assert.deepEqual(marketDifference(80000, 84000), {amount:4000, percent:'5.00', direction:'above'});
  assert.equal(marketDifference(50000, 50000).direction, 'equal');
  assert.equal(marketDifference(0, 1), null);
});
