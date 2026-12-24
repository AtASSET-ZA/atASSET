import assert from 'node:assert/strict';
import test from 'node:test';
import { BASIC_USAGE_FAMILIES, getBasicUsageProfile } from '../lib/basic-usage-profiles.ts';
import { withBasicTypeNames } from '../lib/basic-type-names.ts';
import { createBasicPickerSearch, createBasicTypeSearch } from '../lib/basic-type-search.ts';

const families = BASIC_USAGE_FAMILIES.map(([sectorKey, familyKey, familyLabel]) => {
  const optionId = `basic/${sectorKey}/${familyKey}`;
  const basicCatalogue = { familyKey, familyLabel, usageProfile: getBasicUsageProfile(sectorKey, familyKey) };
  return withBasicTypeNames({ sectorKey, familyKey, familyLabel, optionId, basicCatalogue });
});
const search = rows => createBasicTypeSearch(rows, row => row.basicType);
const agriculture = search(families.filter(row => row.sectorKey === 'agricultural'));

test('all Basic names and aliases resolve to the original options without duplicate choices', () => {
  assert.equal(families.length, 713);
  for (const sector of new Set(families.map(f => f.sectorKey))) {
    const rows = families.filter(row => row.sectorKey === sector);
    const find = search(rows);
    assert.equal(new Set(find('').map(f => f.basicType.label)).size, rows.length);
    assert.equal(find('').length, rows.length);
    for (const row of rows) {
      const { label, aliases } = row.basicType;
      assert.equal(label.trim(), label);
      assert.equal(find(label)[0], row, label);
      assert.equal(find(row.familyLabel)[0], row, row.familyLabel);
      assert.ok(aliases.some(a => a !== row.familyKey && a !== row.familyLabel), row.familyKey);
      for (const alias of aliases) {
        assert.ok(alias.trim() && find(alias).includes(row), row.familyKey + ' / ' + alias);
      }
      assert.equal(row.familyLabel, row.basicCatalogue.familyLabel);
      assert.equal(row.familyKey, row.basicCatalogue.usageProfile.familyKey);
    }
  }
});

test('tractor queries rank all five tractors ahead of attachments and exclude extractors', () => {
  const expected = ['Tractor - Articulated', 'Tractor - Compact', 'Tractor - Large', 'Tractor - Orchard & Vineyard', 'Tractor - Small'];
  for (const query of ['tractor', 'TRACTORS', 'trekker', 'trekkers']) {
    const results = agriculture(query);
    assert.deepEqual(results.slice(0, 5).map(f => f.basicType.label), expected);
    assert.ok(!results.some(f => f.familyKey === 'grain_bag_extractor'));
  }
  for (const query of ['boordtrekker', 'boord trekker', 'wingerd-trekker', 'Tractor - Orchard', 'vineyard tractor']) {
    assert.deepEqual(agriculture(query).map(f => f.familyKey), ['orchard_vineyard_tractor'], query);
  }
  for (const query of ['small tractor', 'small_field_tractor', 'klein trekker', 'trekker small']) {
    assert.equal(agriculture(query)[0].familyKey, 'small_field_tractor');
  }
});

test('ghrop, tine harrow, rotary tiller and ripper stay distinct', () => {
  for (const query of ['ghrop', 'grop', 'TINE tiller', 'tyne-tiller', 'tandbewerker', 'field cultivator']) {
    const matches = agriculture(query);
    assert.deepEqual(matches.map(row => row.optionId), ['basic/agricultural/field_cultivator'], query);
    assert.equal(matches[0].basicCatalogue.usageProfile.primaryMetric, 'percent');
  }
  assert.equal(agriculture('tandeg')[0].familyKey, 'tine_harrow');
  assert.equal(agriculture('rotavator')[0].familyKey, 'rotary_tiller');
  assert.equal(agriculture('skeurploeg')[0].familyKey, 'ripper_subsoiler');
  assert.equal(agriculture('skotteleg')[0].familyKey, 'disc_harrow');
  assert.equal(agriculture('skottelploeg')[0].familyKey, 'plough');
  assert.equal(agriculture('mielietafel')[0].familyKey, 'maize_header');
  assert.equal(agriculture('tapkar')[0].familyKey, 'grain_cart');
  assert.equal(agriculture('spilpunt')[0].familyKey, 'centre_pivot_irrigator');
  assert.equal(agriculture('graandroer')[0].familyKey, 'grain_dryer');
  assert.equal(agriculture('boordspuit').length, 2);
  assert.equal(agriculture('driepunt boordspuit')[0].familyKey, 'mounted_orchard_sprayer');
  assert.equal(agriculture('boordspuit gesleep')[0].familyKey, 'trailed_orchard_sprayer');
});

test('local names, compounds, plurals and initials work across the other sectors', () => {
  const motor = search(families.filter(row => row.sectorKey === 'motor'));
  for (const query of ['dubbelkajuit', 'dubbel kajuit', 'bakkie double cab', 'D/C', 'double cab pick-up']) {
    assert.equal(motor(query)[0].familyKey, 'double_cab_bakkie', query);
  }
  for (const query of ['bakkies', 'LDV', 'pickups']) assert.equal(motor(query).length, 3);
  assert.equal(motor('mechanical horse')[0].familyKey, 'truck_tractor');
  const construction = search(families.filter(row => row.sectorKey === 'construction'));
  assert.equal(construction('mini graafmasjien')[0].familyKey, 'mini_excavator');
  assert.equal(construction('T.L.B.')[0].familyKey, 'backhoe_loader');
  assert.equal(construction('padskraper')[0].familyKey, 'motor_grader');
  const industrial = search(families.filter(row => row.sectorKey === 'industrial'));
  assert.equal(industrial('vurkhyser diesel')[0].familyKey, 'diesel_counterbalance_forklift');
  assert.equal(industrial('kragopwekker diesel')[0].familyKey, 'diesel_generator_set');
  assert.equal(industrial('hoedrukreiniger').length, 2);
});

test('admin overrides, legacy Basic and custom names retain their identities and category search', () => {
  const custom = withBasicTypeNames({ sectorKey: 'agricultural', familyKey: 'custom_123', familyLabel: 'Rooikat 250' });
  const managed = withBasicTypeNames({ ...agriculture('ghrop')[0], managedOption: true, familyLabel: 'Spring Tine Implement' });
  const legacy = withBasicTypeNames({ sectorKey: 'agricultural', familyKey: 'tillage_implements', familyLabel: 'Tillage Implements' });
  assert.equal(managed.basicType.label, 'Spring Tine Implement');
  assert.equal(search([managed])('ghrop')[0], managed);
  assert.equal(search([legacy])('ghrop')[0].basicType.label, 'Tillage Implements');
  const find = createBasicTypeSearch([custom, managed], row => ({ ...row.basicType, group: 'Soil Preparation' }));
  assert.deepEqual(find('soil prep ghrop'), [managed]);
  assert.deepEqual(find('rooikat'), [custom]);
  assert.deepEqual(find('custom_123'), []);
  assert.deepEqual(find('   '), [custom, managed]);
});

const picker = sector => createBasicPickerSearch(
  families.filter(row => row.sectorKey === sector), row => row.basicType,
);

test('every readable Basic name has its own choice bound to its original option', () => {
  for (const sector of ['agricultural', 'construction', 'industrial', 'motor']) {
    const choices = picker(sector)('');
    const titles = choices.map(row => row.label.toLowerCase());
    const cards = choices.map(({ label, option }) => [label, option.familyLabel].join('|').toLowerCase());
    assert.equal(new Set(cards).size, cards.length, sector);
    assert.ok(titles.every(title => !title.includes('_')));
    for (const family of families.filter(row => row.sectorKey === sector)) {
      const names = choices.filter(row => row.option === family).map(row => row.label.toLowerCase());
      const { label, aliases } = family.basicType;
      for (const raw of [label, ...aliases]) {
        if (raw.includes('_')) continue;
        const name = raw.trim().replace(/\s+/g, ' ').toLowerCase();
        assert.ok(names.includes(name), raw);
      }
    }
  }
});

test('alias titles rank independently, including compound and shared names', () => {
  const find = picker('agricultural');
  for (const title of ['Voorlaaier', 'Trekker Voorlaaier', 'Trekkerlaaier', 'Tractor Front Loader', 'FEL']) {
    assert.equal(find(title)[0].label, title);
    assert.equal(find(title)[0].option.familyKey, 'tractor_front_loader');
  }
  for (const title of ['Baler - Round', 'Round Baler', 'Rondebaler', 'Rolbaler']) {
    assert.equal(find(title)[0].label, title);
    assert.equal(find(title)[0].option.familyKey, 'round_baler');
  }
  assert.equal(find('boord trekker')[0].label, 'Boordtrekker');
  const tractors = find('trekker').filter(row => row.label === 'Trekker');
  assert.equal(new Set(tractors.map(row => row.option.optionId)).size, 5);
  assert.equal(new Set(tractors.map(row => row.option.familyLabel)).size, 5);
  assert.equal(picker('construction')('padskraper')[0].option.familyKey, 'motor_grader');
  assert.equal(picker('industrial')('vurkhyser diesel')[0].option.familyKey, 'diesel_counterbalance_forklift');
  assert.equal(picker('motor')('dubbel kajuit')[0].option.familyKey, 'double_cab_bakkie');
});
