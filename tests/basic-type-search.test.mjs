import { createBasicModelLookup, createBasicModelSearch } from '../lib/basic-model-search.ts';
import { basicBrandLookup } from '../lib/basic-brand-search.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { BASIC_USAGE_FAMILIES, getBasicUsageProfile } from '../lib/basic-usage-profiles.ts';
import { withBasicTypeNames } from '../lib/basic-type-names.ts';
import { basicCardDescription, createBasicPickerSearch, createBasicTypeSearch } from '../lib/basic-type-search.ts';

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

test('curated browse cards keep every family and search term across all Basic sectors', () => {
  for (const sector of ['agricultural', 'construction', 'industrial', 'motor']) {
    const find = picker(sector);
    const choices = find('');
    const titles = choices.map(row => row.label.toLowerCase());
    assert.equal(new Set(titles).size, titles.length, sector);
    for (const { option, label } of choices) {
      assert.ok(label && !label.includes('_'));
      assert.notEqual(basicCardDescription(label, option.familyLabel, 'Category', sector), label);
      assert.ok(option.basicType.label === label || label.toLowerCase() !== option.familyLabel.toLowerCase());
      assert.ok(find(label).some(row => row.option === option && row.label === label), label);
    }
    for (const family of families.filter(row => row.sectorKey === sector)) {
      const { label, aliases, displayAliases } = family.basicType;
      const cards = choices.filter(row => row.option === family);
      assert.equal(cards.length, 1 + displayAliases.length);
      assert.ok(cards.some(row => row.label === label));
      for (const name of displayAliases) assert.ok(aliases.includes(name), name);
      for (const term of aliases) {
        const matches = find(term).map(row => row.option);
        assert.ok(matches.includes(family), term);
        assert.equal(new Set(matches).size, matches.length, term);
      }
    }
  }
});

test('one result per type, including when several names match', () => {
  const find = picker('agricultural');
  for (const title of ['Voorlaaier', 'Trekker Voorlaaier', 'Trekkerlaaier', 'FEL']) {
    assert.equal(find(title)[0].label, title);
    assert.equal(find(title)[0].option.familyKey, 'tractor_front_loader');
  }
  const balers = find('').filter(row => row.option.familyKey === 'round_baler');
  assert.deepEqual(balers.map(row => row.label), ['Baler - Round', 'Rolbaler', 'Rondebaler']);
  for (const term of ['Round Baler', 'Round Bale Press', 'Rondebaler', 'Rolbaler']) {
    assert.equal(find(term)[0].option.familyKey, 'round_baler');
  }
  assert.equal(find('boord trekker')[0].label, 'Boordtrekker');
  assert.equal(find('baler').length, 4);
  assert.ok(find('trekker').slice(0, 5).every(row => row.label.startsWith('Tractor - ')));
  assert.equal(find('3pt').length, 15);
  assert.ok(!find('').some(row => /^(3pt|3 point|mounted|trailed|baler|trekker)$/i.test(row.label)));
  assert.equal(picker('construction')('excavator').length, 13);
  assert.equal(picker('industrial')('forklift').length, 9);
  assert.equal(picker('motor')('bakkie').length, 3);
  assert.equal(picker('construction')('padskraper')[0].option.familyKey, 'motor_grader');
  assert.equal(picker('industrial')('vurkhyser diesel')[0].option.familyKey, 'diesel_counterbalance_forklift');
  assert.equal(picker('motor')('dubbel kajuit')[0].option.familyKey, 'double_cab_bakkie');
});

test('two-line cards use the category when the English name repeats the title', () => {
  assert.equal(basicCardDescription('Baler - Round', 'Round Baler', 'Hay', 'Agricultural'), 'Round Baler');
  assert.equal(basicCardDescription('Hay Rake', 'Hay Rake', 'Hay', 'Agricultural'), 'Hay');
  assert.equal(basicCardDescription('Hay Rake', 'Hay Rake', '', 'Agricultural'), 'Agricultural');
});

test('manufacturers narrow the current sector without adding cards or mixing different brands', () => {
  const lookup = basicBrandLookup([
    { sector: 'agricultural', family: 'tractors', name: 'John Deere' },
    { sector: 'agricultural', family: 'balers', name: 'John Deere' },
    { sector: 'agricultural', family: 'round_baler', name: 'John Deere' },
    { sector: 'agricultural', family: 'tractors', name: 'New Holland' },
    { sector: 'motor', family: 'bakkies_ldvs', name: 'Ford' },
    { sector: 'motor', family: 'cars_suvs', name: 'Ford' },
    { sector: 'motor', family: 'light_commercial_vehicles', name: 'Ford' },
    { sector: 'motor', family: 'bakkies_ldvs', name: 'Toyota' },
    { sector: 'construction', family: 'tlbs_backhoes', name: 'JCB' },
    { sector: 'industrial', family: 'forklifts', name: 'Toyota' },
  ]);
  const searchSector = sector => createBasicPickerSearch(
    families.filter(row => row.sectorKey === sector),
    row => ({ ...row.basicType, brands: lookup(row.sectorKey, row.familyKey) }),
  );
  const ag = searchSector('agricultural');
  assert.deepEqual(ag(''), picker('agricultural')(''));
  assert.equal(ag('John Deere').length, 9);
  assert.equal(ag('JOHN-DEERE trekker').length, 5);
  assert.equal(ag('JohnDeere baler').length, 4);
  assert.equal(ag('rondebaler john dee')[0].option.familyKey, 'round_baler');
  assert.deepEqual(ag('John Holland'), []);
  assert.deepEqual(ag('Ford'), []);
  const motor = searchSector('motor');
  assert.equal(motor('Ford').length, 14);
  assert.equal(motor('ford bakkie').length, 3);
  assert.equal(motor('ford dubbelkajuit')[0].option.familyKey, 'double_cab_bakkie');
  assert.deepEqual(motor('ford tipper'), []);
  assert.deepEqual(motor('Toyota forklift'), []);
  assert.equal(searchSector('construction')('JCB')[0].option.familyKey, 'backhoe_loader');
  assert.equal(searchSector('industrial')('Toyota diesel')[0].option.familyKey, 'diesel_counterbalance_forklift');
  assert.deepEqual(lookup('agricultural', 'round_baler'), ['John Deere']);
  assert.deepEqual(lookup('agricultural', 'tractors'), ['John Deere', 'New Holland']);
});

test('model names, aliases and numbers stay with their own brand and classification', () => {
  const ag = createBasicModelSearch('agricultural', [
    { family: 'tractors', brand: 'John Deere', names: ['5090GN', 'JD 5090 GN'], types: ['orchard'] },
    { family: 'tractors', brand: 'Kubota', names: ['M-6090'], types: [] },
  ]);
  for (const query of ['5090GN', '5090 GN', 'John Deere 5090GN', 'john-deere 5090', 'JD5090GN']) {
    assert.deepEqual(ag(query), ['tractors', 'orchard_vineyard_tractor'], query);
  }
  assert.equal(ag('Kubota M6090').length, 6);
  assert.deepEqual(ag('John Deere 6090'), []);
  assert.deepEqual(ag('john deere'), []);
  const motor = createBasicModelSearch('motor', [
    { family: 'bakkies_ldvs', brand: 'Ford', names: ['Ranger', 'Wildtrak'], types: ['double_cab'] },
    { family: 'bakkies_ldvs', brand: 'Ford', names: ['Ranger'], types: ['single_cab', 'extended_cab'] },
    { family: 'cars_suvs', brand: 'Ford', names: ['Everest'], types: ['SUV'] },
  ]);
  const find = createBasicPickerSearch(families.filter(x => x.sectorKey === 'motor'),
    row => ({ ...row.basicType, familyKey: row.familyKey }));
  assert.equal(find('Ford Ranger', new Set(motor('Ford Ranger'))).length, 3);
  assert.equal(find('Wildtrak', new Set(motor('Wildtrak')))[0].option.familyKey, 'double_cab_bakkie');
  assert.equal(find('Everest', new Set(motor('Everest')))[0].option.familyKey, 'suv_crossover');
  assert.deepEqual(motor('Toyota Ranger'), []);
  assert.deepEqual(motor('Ranger Everest'), []);
  assert.deepEqual(find('Ranger', new Set()), []);
  assert.equal(find('bakkie', new Set(motor('Ranger'))).length, 3);
});

test('tractor specifications narrow and order candidates without assuming a price band', () => {
  const lookup = createBasicModelLookup('agricultural', [
    { family: 'tractors', brand: 'John Deere', model: '6155R', names: ['6155R'], power: 114, types: ['field'] },
    { family: 'tractors', brand: 'Massey Ferguson', model: 'MF 240', names: ['240'], power: 36, types: ['field'] },
    { family: 'tractors', brand: 'John Deere', model: '5090GN', names: ['5090GN'], power: 66, types: ['orchard'] },
  ]);
  for (const term of ['6155R', 'John Deer 6155R', 'JohnDeere 6155 R']) {
    const result = lookup(term);
    assert.deepEqual(result.families.slice(1), ['big_field_tractor', 'small_field_tractor']);
    assert.deepEqual(result.identities.big_field_tractor, { brand: 'John Deere', model: '6155R' });
  }
  assert.equal(lookup('Massey Fergusen 240').families[1], 'small_field_tractor');
  assert.deepEqual(lookup('5090GN').families.slice(1), ['orchard_vineyard_tractor']);
  assert.deepEqual(lookup('6156R').families, []);
  assert.equal(lookup('John Deere 615').identities.big_field_tractor.model, '');
});

test('cab, configuration and fuel distinguish records and ambiguous names remain manual', () => {
  const lookup = createBasicModelLookup('motor', [
    { family: 'bakkies_ldvs', brand: 'Ford', model: 'Ranger', names: ['Ranger'], types: ['single_cab','double_cab'] },
    { family: 'bakkies_ldvs', brand: 'Toyota', model: 'Hilux', names: ['Hilux 2.8 GD-6'], types: ['double_cab'] },
    { family: 'cars_suvs', brand: 'A', model: 'Series 10', names: ['Series 10'], types: ['suv'] },
    { family: 'cars_suvs', brand: 'B', model: 'Series 10', names: ['Series 10'], types: ['suv'] },
  ]);
  assert.deepEqual(lookup('Ford Ranger Double Cab').families.slice(1), ['double_cab_bakkie']);
  assert.deepEqual(lookup('Ford Ranger enkelkajuit').identities.single_cab_bakkie, {brand:'Ford',model:'Ranger'});
  assert.deepEqual(lookup('Toyota Hilux GD6').families, lookup('Toyota Hilux GD-6').families);
  assert.equal(lookup('Toyota Hilux GD6').identities.double_cab_bakkie.model, 'Hilux');
  assert.deepEqual(lookup('Series 10').identities, {});
  assert.deepEqual(lookup('Toyota Ranger').families, []);
  assert.deepEqual(lookup('Ford Rangre').families.slice(1), ['single_cab_bakkie','double_cab_bakkie']);
  for (const [sector,family,type,target] of [
    ['construction','excavators','tracked','tracked_excavator'],
    ['industrial','forklifts','diesel','diesel_counterbalance_forklift'],
  ]) {
    const find = createBasicModelLookup(sector,[{family,brand:'Example',model:'AB-123',names:['AB 123'],types:[type]}]);
    assert.deepEqual(find('AB123').families.slice(1), [target]);
    assert.deepEqual(find('Example AB-123').identities[target], {brand:'Example',model:'AB-123'});
  }
});

test('brand relevance, tolerant terms and model rank preserve plain browsing', () => {
  const rows = families.filter(row => row.sectorKey === 'agricultural');
  const find = createBasicPickerSearch(rows, row => ({ ...row.basicType, familyKey:row.familyKey, brands:['John Deere','Massey Ferguson'] }));
  for (const term of ['John Deere', 'JohnDeere', 'John Deer', 'Massey Fergusen']) {
    const matches = find(term);
    assert.ok(matches.slice(0,5).every(match => match.label.startsWith('Tractor - ')),term);
    assert.match(matches[5].label,/Harvester/);
  }
  assert.equal(find('tracotr')[0].label.startsWith('Tractor'), true);
  assert.equal(find('John Deere 6155R',new Set(['big_field_tractor','small_field_tractor']))[0].label,'Tractor - Large');
  assert.equal(find('')[0].label, 'Aartappelgrawer');
});
