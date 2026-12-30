import assert from 'node:assert/strict';
import test from 'node:test';
import loadTs from './helpers/load-ts.cjs';
import { PGlite } from '@electric-sql/pglite';
const designApi = loadTs('lib/ad-custom-design.ts');
const { normalizeAdCustomDesign, createAdCustomDesign, createAdDesignElement, resizeAdDesign, customDesignPhotoCount } = designApi;
const brandApi = loadTs('lib/ad-studio.ts');
const { renderCustomAd, customElementText } = loadTs('lib/ad-custom-renderer.ts');
function example() {
  return { ...createAdCustomDesign(), elements: [createAdDesignElement('photo'), createAdDesignElement('text', 'price')] };
}
test('custom designs survive saved snapshots and JSON round trips; old templates stay standard', () => {
  const customDesign = example();
  const kit = brandApi.sanitizeAdBrandKitInput({ name: 'My design', customDesign });
  const snapshot = brandApi.toAdBrandSnapshot({ ...kit, id: 'kit' });
  assert.deepEqual(brandApi.normalizeAdBrandSnapshot(JSON.parse(JSON.stringify(snapshot))).customDesign, customDesign);
  assert.equal(brandApi.normalizeAdBrandSnapshot({ templateId: 'classic' }).customDesign, null);
  assert.equal(normalizeAdCustomDesign({ version: 99, elements: [] }), null);
});
test('untrusted designs have bounded dimensions, counts, text, images and safe fields', () => {
  const raw = { ...example(), size: '__proto__', background: 'url(evil)', elements: Array.from({ length: 70 }, () => ({ ...createAdDesignElement('text'), id: 'duplicate', x: Infinity, y: -80, width: 99999, height: -1, fontSize: NaN, field: '__proto__', text: 'a'.repeat(4000), image: 'https://evil.test/image.svg' })) };
  const d = normalizeAdCustomDesign(raw);
  assert.equal(d.elements.length, 40); assert.equal(d.size, 'landscape'); assert.equal(d.background, '#ffffff');
  assert.equal(new Set(d.elements.map(e => e.id)).size, 40);
  for (const e of d.elements) { assert.ok(e.width <= 1600 && e.height >= 24 && e.y >= 0); assert.equal(e.field, undefined); assert.equal(e.image, ''); assert.equal(e.text.length, 1000); }
});
test('resize preserves proportions and required photo slots exclude uploaded artwork', () => {
  const d = example(); d.elements[0].photoIndex = 3;
  assert.equal(customDesignPhotoCount(d), 4);
  const resized = resizeAdDesign(d, 'portrait');
  assert.equal(resized.size, 'portrait');
  assert.equal(resized.elements[0].x, d.elements[0].x * 1080 / 1600);
  d.elements[0].image = 'data:image/png;base64,AAAA'; assert.equal(customDesignPhotoCount(d), 0);
});
test('renderer uses design dimensions, field bindings and rejects missing required asset photos', async () => {
  const calls = [];
  const ctx = { fillRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, measureText: text => ({ width: text.length * 8 }), fillText: text => calls.push(text), drawImage() {} };
  const canvas = { getContext: () => ctx, width: 0, height: 0 };
  const customDesign = { ...example(), size: 'portrait' };
  const content = { title: 'John Deere 5090E', askingPriceExVat: 465000, imageUrls: [], brand: { ...brandApi.sanitizeAdBrandKitInput({}), customDesign } };
  assert.match(customElementText(customDesign.elements[1], content), /465.*VAT/);
  await assert.rejects(renderCustomAd(canvas, content, async () => null, { requireImages: true }), /photo/);
  await renderCustomAd(canvas, content, async () => null, {});
  assert.equal(canvas.width, 1080); assert.equal(canvas.height, 1350); assert.ok(calls.some(text => text.includes('465')));
});
test('database creates, updates and reloads designs while enforcing account ownership', async () => {
  const pg = new PGlite();
  await pg.exec('create table asset_register_items (id text); create table account_profiles(user_id text primary key,account_type text);');
  const client = { query: async (sql, values) => {
    if (sql.includes('pg_advisory_xact_lock')) return { rows: [] };
    if (!values && sql.includes('create table')) { await pg.exec(sql); return { rows: [] }; }
    return pg.query(sql, values);
  }, release() {} };
  const db = { ...client, connect: async () => client };
  const api = loadTs('lib/ad-studio-db.ts', { './db': { getDb: () => db } });
  try {
    const original = await api.saveAdBrandKit('owner-a', { name: 'Custom', customDesign: example() });
    assert.deepEqual((await api.listAdBrandKits('owner-a'))[0].customDesign, original.customDesign);
    assert.equal((await api.listAdBrandKits('owner-b')).length, 0);
    await assert.rejects(api.saveAdBrandKit('owner-b', { id: original.id, name: 'Hijack', customDesign: example() }));
    const updated = await api.saveAdBrandKit('owner-a', { ...original, customDesign: resizeAdDesign(original.customDesign, 'square') });
    assert.equal(updated.customDesign.size, 'square');
    assert.equal((await api.getAdBrandKitForUser('owner-a', original.id)).customDesign.size, 'square');
    assert.equal(await api.getAdBrandKitForUser('owner-b', original.id), null);
    const standard = await api.saveAdBrandKit('owner-a', { ...updated, customDesign: null });
    assert.equal(standard.customDesign, null);
  } finally { await pg.close(); }
});
test('starter layouts stay editable and bound fields resolve per asset', () => {
  const d = designApi.createStarterAdDesign('#223344', '#ffeedd');
  assert.deepEqual(normalizeAdCustomDesign(d), d);
  assert.equal(d.elements[0].color, '#223344');
  const title = d.elements.find(e => e.field === 'title');
  const brand = brandApi.sanitizeAdBrandKitInput({});
  assert.equal(customElementText(title, { title: 'Tractor A', brand }), 'Tractor A');
  assert.equal(customElementText(title, { title: 'Tractor B', brand }), 'Tractor B');
});

test('all resize corners keep the opposite corner fixed and respect canvas bounds', () => {
  const source = { ...createAdDesignElement('photo'), x: 100, y: 80, width: 200, height: 120 };
  const expected = { se: [100,80,230,140], sw: [130,80,170,140], ne: [100,100,230,100], nw: [130,100,170,100] };
  for (const corner of ['se','sw','ne','nw']) {
    const result = designApi.resizeAdElementFromCorner(source, corner, 30, 20, 1600, 900);
    assert.deepEqual([result.x,result.y,result.width,result.height], expected[corner]);
    for (const delta of [-10000,10000]) {
      const bounded = designApi.resizeAdElementFromCorner(source, corner, delta, delta, 1600, 900);
      assert.ok(bounded.x >= 0 && bounded.y >= 0 && bounded.width >= 24 && bounded.height >= 24);
      assert.ok(bounded.x + bounded.width <= 1600 && bounded.y + bounded.height <= 900);
      assert.equal(corner.endsWith('w') ? bounded.x + bounded.width : bounded.x, corner.endsWith('w') ? 300 : 100);
      assert.equal(corner.startsWith('n') ? bounded.y + bounded.height : bounded.y, corner.startsWith('n') ? 200 : 80);
    }
  }
  assert.deepEqual([source.x,source.y,source.width,source.height], [100,80,200,120]);
});

test('each template opens as editable fields with the intended number of live photo slots', () => {
  const { editableLayout } = loadTs('lib/ad-template-tools.ts');
  for (const { id, photoCount } of brandApi.AD_TEMPLATE_OPTIONS) {
    const brand = brandApi.sanitizeAdBrandKitInput({ templateId: id });
    const design = editableLayout({ ...brand, logoUrl: '/sample.png' });
    const saved = normalizeAdCustomDesign(design);
    assert.equal(customDesignPhotoCount(saved), photoCount, id);
    assert.deepEqual(saved.elements.map(e => [e.x, e.y, e.width, e.height]),
      design.elements.map(e => [e.x, e.y, e.width, e.height]), id);
    for (const field of ['title','business','price','contact','phone']) {
      assert.ok(saved.elements.some(e => e.field === field), id + ' ' + field);
    }
    assert.ok(saved.elements.some(e => e.kind === 'logo'));
    assert.ok(saved.elements.every(e => !e.image));
    assert.deepEqual(saved.elements.filter(e => e.text).map(e => e.text), ['Powered by atASSET']);
    assert.equal(saved.elements.find(e => e.text)?.y, 858);
  }
});

test('logo suggestions ignore transparency and white space and support a single ink', () => {
  const { logoPalette } = loadTs('lib/ad-template-tools.ts');
  const pixels = (...rgba) => logoPalette(new Uint8ClampedArray(rgba.flat()));
  assert.equal(pixels([255,255,255,255], [255,0,0,0]), null);
  const palette = pixels([255,255,255,255], [20,80,60,255], [20,80,60,255], [250,190,20,255]);
  assert.equal(palette.primaryColor, '#14503c');
  assert.equal(palette.accentColor, '#fabe14');
  assert.equal(new Set(Object.values(pixels([0,0,0,255]))).size, 3);
});

test('editable gallery fields keep price groups, tax labels and phone numbers intact at narrow widths', async () => {
  const { editableLayout } = loadTs('lib/ad-template-tools.ts');
  const brand = brandApi.sanitizeAdBrandKitInput({
    templateId: 'gallery-three', phone: '+27 82 000 1234', vatLabel: 'vat-included', language: 'af',
  });
  const design = editableLayout(brand);
  const elements = design.elements.filter(e => ['price', 'phone'].includes(e.field));
  const calls = [];
  const ctx = {
    fillRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    measureText(text) { return { width: text.length * parseFloat(this.font.split(' ')[1]) * .55 }; },
    fillText(text, x, y, maxWidth) { calls.push({ text, x, y, maxWidth }); },
  };
  const content = { askingPriceExVat: 12_345_678, brand: { ...brand, customDesign: { ...design, elements } } };
  await renderCustomAd({ getContext: () => ctx }, content, async () => null, {});
  assert.deepEqual(calls.map(call => call.text), ['R 14 197 530', 'BTW ingesluit', brand.phone]);
  assert.equal(calls[0].x, calls[1].x);
  assert.equal(calls[2].maxWidth, elements[1].width - 12);
});
